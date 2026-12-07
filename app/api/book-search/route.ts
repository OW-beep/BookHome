import { NextRequest, NextResponse } from "next/server";
import { lookupOpenBD, lookupGoogleBooksByIsbn } from "@/lib/bookLookup";

type SearchResult = {
  isbn: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  cover_image_url: string | null;
};

type NdlItem = {
  title: string;
  isbn: string | null;
};

function parseNdlOpenSearch(xml: string): NdlItem[] {
  const items: NdlItem[] = [];
  const itemBlocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];

  for (const block of itemBlocks) {
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
    if (!titleMatch) continue;
    const title = titleMatch[1]
      .replace(/<!\[CDATA\[/g, "")
      .replace(/\]\]>/g, "")
      .trim();
    if (!title) continue;

    // description の先頭付近に "巻,出版社,年,ISBN" のような形式で入っていることが多い。
    // ISBNはハイフンあり/なし両方のパターンに対応する
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/);
    const descText = descMatch ? descMatch[1] : "";
    const isbnMatch = descText.match(/97[89][\d-]{10,17}|(\d{9}[\dXx])/);
    const isbn = isbnMatch ? isbnMatch[0].replace(/-/g, "").toUpperCase() : null;

    items.push({ title, isbn });
  }

  return items;
}

async function searchNdl(query: string): Promise<NdlItem[]> {
  try {
    const res = await fetch(
      `https://ndlsearch.ndl.go.jp/api/opensearch?title=${encodeURIComponent(
        query
      )}&cnt=20`,
      { cache: "no-store" }
    );
    if (!res.ok) return [];
    const xml = await res.text();
    return parseNdlOpenSearch(xml);
  } catch {
    return [];
  }
}

// ok=false は Google Books が上限エラー等で使えない合図。
// その場合は後段の補完でも Google を呼ばず、OpenBD / NDL だけで返す。
async function searchGoogleBooks(
  query: string
): Promise<{ results: SearchResult[]; ok: boolean }> {
  try {
    const res = await fetch(
      `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
        query
      )}&maxResults=8&country=JP`,
      { cache: "no-store" }
    );
    if (!res.ok) return { results: [], ok: false };
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];

    return {
      ok: true,
      results: items
        .filter((item: any) => item?.volumeInfo?.title)
        .map((item: any) => {
          const info = item.volumeInfo;
          const isbn13 = info.industryIdentifiers?.find(
            (id: any) => id.type === "ISBN_13"
          )?.identifier;
          return {
            isbn: isbn13 || null,
            title: info.title,
            author: Array.isArray(info.authors) ? info.authors.join(", ") : null,
            publisher: info.publisher || null,
            cover_image_url: info.imageLinks?.thumbnail || null,
          };
        }),
    };
  } catch {
    return { results: [], ok: false };
  }
}

async function enrichByTitle(title: string): Promise<Partial<SearchResult> | null> {
  try {
    const res = await fetch(
      `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
        `intitle:"${title}"`
      )}&maxResults=1&country=JP`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const item = data?.items?.[0];
    if (!item?.volumeInfo) return null;
    const info = item.volumeInfo;
    return {
      author: Array.isArray(info.authors) ? info.authors.join(", ") : null,
      publisher: info.publisher || null,
      cover_image_url: info.imageLinks?.thumbnail || null,
    };
  } catch {
    return null;
  }
}

function normalizeTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\s　]/g, "")
    .replace(/[・:：!！?？「」『』【】()（）―-]/g, "");
}

// クエリとの一致度で並べ替えるためのスコア（小さいほど上位）
function matchScore(queryNorm: string, title: string): number {
  const t = normalizeTitle(title);
  if (t === queryNorm) return 0;
  if (t.startsWith(queryNorm)) return 1;
  if (t.includes(queryNorm)) return 2;
  return 3;
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim();

  if (!q) {
    return NextResponse.json({ error: "検索キーワードが必要です" }, { status: 400 });
  }

  const queryNorm = normalizeTitle(q);

  // NDLとGoogle Booksを並行して検索し、結果を統合する。
  // 以前はNDLが1件でもヒットするとGoogle Booksを探しに行かなかったため、
  // 絵本そのものではなく関連書（図録・研究書）ばかりが返る問題があった。
  const [ndlItems, google] = await Promise.all([
    searchNdl(q),
    searchGoogleBooks(q),
  ]);
  const googleResults = google.results;
  const googleOk = google.ok;

  let ndlResults: SearchResult[] = [];
  if (ndlItems.length > 0) {
    // v11の弱点: NDLの返却順のまま先頭6件だけを切り取ってから並べ替えていたため、
    // 本命の絵本が7件目以降にいると切り捨てられていた。
    // v13では先にクエリとの一致度で絞り込み・並べ替えてから上位8件を取る。
    // タイトルにクエリを含まない関連書はここで落とす（Google側の結果は別に残る）。
    const top = ndlItems
      .filter((item) => normalizeTitle(item.title).includes(queryNorm))
      .sort(
        (a, b) =>
          matchScore(queryNorm, a.title) - matchScore(queryNorm, b.title)
      )
      .slice(0, 8);

    const enriched = await Promise.all(
      top.map(async (item): Promise<SearchResult> => {
        if (item.isbn) {
          // OpenBD（上限なし）を先に使い、Google が使えるときだけ ISBN で補完する。
          // Google が上限エラーの時間帯でも、OpenBD 経由なら著者・表紙が付く。
          const looked =
            (await lookupOpenBD(item.isbn)) ??
            (googleOk
              ? await lookupGoogleBooksByIsbn(item.isbn)
              : null);
          if (looked) {
            return {
              isbn: item.isbn,
              title: looked.title || item.title,
              author: looked.author,
              publisher: looked.publisher,
              cover_image_url: looked.cover_image_url,
            };
          }
        }

        // ISBNが取れなかった、またはISBNからの詳細取得に失敗した場合は
        // タイトルでの補完検索を試みる（著者・表紙だけでも拾えることがある）。
        // Google が使えない時間帯は呼ばず、NDLのタイトルだけでも返す。
        const supplement = googleOk
          ? await enrichByTitle(item.title)
          : null;
        return {
          isbn: item.isbn,
          title: item.title,
          author: supplement?.author ?? null,
          publisher: supplement?.publisher ?? null,
          cover_image_url: supplement?.cover_image_url ?? null,
        };
      })
    );

    ndlResults = enriched;
  }

  // 両方の結果を統合し、タイトルの重複を除去（表紙・ISBNがある方を優先）
  const byTitle = new Map<string, SearchResult>();
  for (const r of [...googleResults, ...ndlResults]) {
    const key = normalizeTitle(r.title);
    const existing = byTitle.get(key);
    if (!existing) {
      byTitle.set(key, r);
      continue;
    }
    const existingRich = (existing.cover_image_url ? 1 : 0) + (existing.isbn ? 1 : 0);
    const newRich = (r.cover_image_url ? 1 : 0) + (r.isbn ? 1 : 0);
    if (newRich > existingRich) byTitle.set(key, r);
  }

  // クエリに一致するタイトルを上位に並べ替える（本命の本が埋もれないように）
  const merged = [...byTitle.values()].sort((a, b) => {
    const diff = matchScore(queryNorm, a.title) - matchScore(queryNorm, b.title);
    if (diff !== 0) return diff;
    const richDiff =
      (b.cover_image_url ? 1 : 0) + (b.isbn ? 1 : 0) - ((a.cover_image_url ? 1 : 0) + (a.isbn ? 1 : 0));
    return richDiff;
  });

  return NextResponse.json({ results: merged.slice(0, 10) });
}
