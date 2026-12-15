import { NextRequest, NextResponse} from "next/server";
import {
googleBooksKeyParam,
lookupGoogleBooksByIsbn,
lookupOpenBDBatch,
lookupOpenLibraryCover,
} from "@/lib/bookLookup";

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
author: string | null;
publisher: string | null;
};

// ---------- ISBN の抽出・検証 ----------
// NDL の description には年・巻数など数字が多く、単純な正規表現だと
// 誤抽出しやすい。候補を拾ったうえでチェックディジットで検証する。

function isValidIsbn13(digits: string): boolean {
if (!/^97[89]\d{10}$/.test(digits)) return false;
let sum = 0;
for (let i = 0; i < 12; i++) {
sum += Number(digits[i]) * (i % 2 === 0? 1: 3);
}
return (10 - (sum % 10)) % 10 === Number(digits[12]);
}

function isValidIsbn10(digits: string): boolean {
if (!/^\d{9}[\dX]$/.test(digits)) return false;
let sum = 0;
for (let i = 0; i < 10; i++) {
const d = digits[i] === "X"? 10: Number(digits[i]);
sum += d * (10 - i);
}
return sum % 11 === 0;
}

// ISBN-10 は OpenBD 等で扱いやすい ISBN-13 に変換して返す
function isbn10To13(digits10: string): string {
const core = `978${digits10.slice(0, 9)}`;
let sum = 0;
for (let i = 0; i < 12; i++) {
sum += Number(core[i]) * (i % 2 === 0? 1: 3);
}
return core + String((10 - (sum % 10)) % 10);
}

// テキスト中から有効な ISBN を探し、ISBN-13（ハイフンなし）で返す
function extractIsbn(text: string): string | null {
if (!text) return null;

// ISBN-13（978/979 始まり、ハイフン・空白区切り可）を優先
const candidates13 = text.match(/97[89](?:[-\s]?\d){10}/g)?? [];
for (const candidate of candidates13) {
const digits = candidate.replace(/[-\s]/g, "");
if (isValidIsbn13(digits)) return digits;
}

// ISBN-10（前後が数字でないものだけ。長い数字列の一部を拾わない）
const candidates10 =
text.match(/(?<![\d-])\d(?:[-\s]?\d){8}[-\s]?[\dXx](?![\dXx-])/g)?? [];
for (const candidate of candidates10) {
const digits = candidate.replace(/[-\s]/g, "").toUpperCase();
if (isValidIsbn10(digits)) return isbn10To13(digits);
}

return null;
}

// ---------- NDL OpenSearch のパース ----------

function decodeXml(text: string): string {
return text
.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
.replace(/&lt;/g, "<")
.replace(/&gt;/g, ">")
.replace(/&quot;/g, '"')
.replace(/&apos;/g, "'")
.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
String.fromCodePoint(parseInt(hex, 16))
)
.replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
.replace(/&amp;/g, "&")
.trim();
}

function firstTagText(block: string, tag: string): string | null {
const match = block.match(
new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`)
);
if (!match) return null;
const text = decodeXml(match[1]);
return text || null;
}

function parseNdlOpenSearch(xml: string): NdlItem[] {
const items: NdlItem[] = [];
const itemBlocks = xml.match(/<item>[\s\S]*?<\/item>/g)?? [];

for (const block of itemBlocks) {
const title = firstTagText(block, "title");
if (!title) continue;

// ISBN は dc:identifier（xsi:type="dcndl:ISBN" 等）を最優先で拾う。
// v20 までは description 内の正規表現のみで、本番では全件抽出に失敗していた。
let isbn: string | null = null;
const identifiers = [
...block.matchAll(/<dc:identifier([^>]*)>([\s\S]*?)<\/dc:identifier>/g),
].map((m) => ({ attrs: m[1], text: decodeXml(m[2])}));
// ISBN と明示されたものを先に、次に種別不明のものを見る
// （JPNO・NDLBibID・ISSN 等は ISBN の形をしていないので検証で弾かれる）
const ordered = [
...identifiers.filter((id) => /ISBN/i.test(id.attrs)),
...identifiers.filter((id) =>!/ISBN/i.test(id.attrs)),
];
for (const id of ordered) {
isbn = extractIsbn(id.text);
if (isbn) break;
}

// dc:identifier で取れなければ description からも探す（従来経路）
if (!isbn) {
const desc = firstTagText(block, "description");
if (desc) isbn = extractIsbn(desc);
}

// 著者・出版社は NDL 側にも入っていることが多いので、
// OpenBD / Google で補完できなかったときの受け皿として持っておく
const author = firstTagText(block, "dc:creator");
const publisher = firstTagText(block, "dc:publisher");

items.push({ title, isbn, author, publisher});
}

return items;
}

async function fetchNdlOnce(query: string, cnt: number): Promise<NdlItem[] | null> {
try {
const res = await fetch(
`https://ndlsearch.ndl.go.jp/api/opensearch?title=${encodeURIComponent(
query
)}&cnt=${cnt}`,
// 検索結果はキャッシュして NDL への連打（429 の原因）を避ける。
// タイムアウトを付け、遅い応答で全体を止めない。
{ next: { revalidate: 3600 }, signal: AbortSignal.timeout(8000) }
);
if (!res.ok) return null;
const xml = await res.text();
return parseNdlOpenSearch(xml);
} catch {
return null;
}
}

async function searchNdl(query: string): Promise<NdlItem[]> {
// cnt=20 だと「ぐりとぐら」の本命（27件目付近）が外に出てしまう。
// 一方 cnt=100 は重く、NDL のレート制限（429）を招いて 0 件になることがあった。
// 50 件を基本にし、失敗したら少し待って 1 回だけ再試行する。
const first = await fetchNdlOnce(query, 50);
if (first && first.length > 0) return first;
await new Promise((resolve) => setTimeout(resolve, 1000));
const second = await fetchNdlOnce(query, 50);
return second ?? first ?? [];
}

// ok=false は Google Books が上限エラー等で使えない合図。
// その場合は後段の補完でも Google を呼ばず、OpenBD / NDL だけで返す。
async function searchGoogleBooks(
query: string
): Promise<{ results: SearchResult[]; ok: boolean}> {
try {
const res = await fetch(
`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
query
)}&maxResults=8&country=JP${googleBooksKeyParam()}`,
{ next: { revalidate: 3600 }, signal: AbortSignal.timeout(6000) }
);
if (!res.ok) return { results: [], ok: false};
const data = await res.json();
const items = Array.isArray(data?.items)? data.items: [];

return {
ok: true,
results: items
.filter((item: any) => item?.volumeInfo?.title)
.map((item: any) => {
const info = item.volumeInfo;
const identifiers = Array.isArray(info.industryIdentifiers)
? info.industryIdentifiers
: [];
const isbn13 = identifiers.find(
(id: any) => id.type === "ISBN_13"
)?.identifier;
const isbn10 = identifiers.find(
(id: any) => id.type === "ISBN_10"
)?.identifier;
const isbn =
(isbn13 && extractIsbn(String(isbn13))) ||
(isbn10 && extractIsbn(String(isbn10))) ||
null;
return {
isbn,
title: info.title,
author: Array.isArray(info.authors)? info.authors.join(", "): null,
publisher: info.publisher || null,
cover_image_url: info.imageLinks?.thumbnail || null,
};
}),
};
} catch {
return { results: [], ok: false};
}
}

async function enrichByTitle(title: string): Promise<Partial<SearchResult> | null> {
try {
const res = await fetch(
`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
`intitle:"${title}"`
)}&maxResults=1&country=JP${googleBooksKeyParam()}`,
{ next: { revalidate: 86400 }, signal: AbortSignal.timeout(4000) }
);
if (!res.ok) return null;
const data = await res.json();
const item = data?.items?.[0];
if (!item?.volumeInfo) return null;
const info = item.volumeInfo;
return {
author: Array.isArray(info.authors)? info.authors.join(", "): null,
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
.replace(/[・:：!！?？「」『』()（）―-]/g, "");
}

// クエリとの一致度で並べ替えるためのスコア（小さいほど上位）
function matchScore(queryNorm: string, title: string): number {
const t = normalizeTitle(title);
if (t === queryNorm) return 0;
if (t.startsWith(queryNorm)) return 1;
if (t.includes(queryNorm)) return 2;
return 3;
}


// 重複除去：同じ ISBN は 1 件にまとめる。ISBN がないものは
// タイトル＋著者でまとめる。NDL の副題付きタイトルが補完で本命タイトルに
// 置き換わると、同じ ISBN が複数並ぶことがあった（v26 本番で確認）。
// 情報が多い方（表紙・著者・出版社）を残し、並び順は最初の出現位置を保つ。
function richness(r: SearchResult): number {
return (
(r.cover_image_url ? 1 : 0) +
(r.author ? 1 : 0) +
(r.publisher ? 1 : 0) +
(r.isbn ? 1 : 0)
);
}

function dedupeResults(results: SearchResult[]): SearchResult[] {
const byKey = new Map<string, SearchResult>();
for (const r of results) {
const key = r.isbn
? `isbn:${r.isbn.replace(/-/g, "")}`
: `title:${normalizeTitle(r.title)}|${normalizeTitle(r.author ?? "")}`;
const existing = byKey.get(key);
if (!existing) {
byKey.set(key, r);
continue;
}
if (richness(r) > richness(existing)) {
// 位置は最初の出現のまま、中身だけ情報の多い方に差し替える
byKey.set(key, {
...r,
author: r.author ?? existing.author,
publisher: r.publisher ?? existing.publisher,
cover_image_url: r.cover_image_url ?? existing.cover_image_url,
});
} else {
byKey.set(key, {
...existing,
author: existing.author ?? r.author,
publisher: existing.publisher ?? r.publisher,
cover_image_url: existing.cover_image_url ?? r.cover_image_url,
});
}
}
const deduped = [...byKey.values()];
// ISBN がある同じタイトルの本がある場合、ISBN なしの同名項目は
// 著者表記ゆれ（漢字／かな）で残った重複や映像資料のことが多いので落とす
const titlesWithIsbn = new Set(
deduped.filter((r) => r.isbn).map((r) => normalizeTitle(r.title))
);
return deduped.filter(
(r) => r.isbn || !titlesWithIsbn.has(normalizeTitle(r.title))
);
}

// 表紙が未設定で ISBN がある結果に、Open Library の書影を補う。
// 表紙は付加情報なので、取得に失敗しても結果自体はそのまま返す。
async function fillCovers(results: SearchResult[]): Promise<SearchResult[]> {
return Promise.all(
results.map(async (r) => {
if (r.cover_image_url || !r.isbn) return r;
const cover = await lookupOpenLibraryCover(r.isbn);
return cover ? { ...r, cover_image_url: cover } : r;
})
);
}

// NDL がレート制限（429）で、Google Books も上限のときの受け皿。
// CiNii Books の OpenSearch はキー不要で、ISBN も返してくれる。
async function searchCiNii(query: string): Promise<SearchResult[]> {
try {
const res = await fetch(
`https://ci.nii.ac.jp/books/opensearch/search?title=${encodeURIComponent(
query
)}&format=json&count=20`,
{ next: { revalidate: 3600 }, signal: AbortSignal.timeout(6000) }
);
if (!res.ok) return [];
const data = await res.json();
const items = data?.["@graph"]?.[0]?.items;
if (!Array.isArray(items)) return [];
return items
.filter((item: any) => item?.title)
.map((item: any): SearchResult => {
const parts = Array.isArray(item["dcterms:hasPart"])
? item["dcterms:hasPart"]
: [];
let isbn: string | null = null;
for (const part of parts) {
const id = typeof part?.["@id"] === "string" ? part["@id"] : "";
isbn = extractIsbn(id.replace(/^urn:isbn:/i, ""));
if (isbn) break;
}
const publisher = Array.isArray(item["dc:publisher"])
? item["dc:publisher"][0] ?? null
: item["dc:publisher"] ?? null;
return {
isbn,
title: item.title,
author: item["dc:creator"] ?? null,
publisher,
cover_image_url: null,
};
})
.sort(
(a, b) =>
matchScore(normalizeTitle(query), a.title) -
matchScore(normalizeTitle(query), b.title)
);
} catch {
return [];
}
}

export async function GET(request: NextRequest) {
const q = request.nextUrl.searchParams.get("q")?.trim();

if (!q) {
return NextResponse.json({ error: "検索キーワードが必要です"}, { status: 400});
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
// クエリとの一致度で絞り込み・並べ替えてから上位を取る。
// タイトルにクエリを含まない関連書はここで落とす（Google側の結果は別に残る）。
// 同点の場合は ISBN があるもの、タイトルが短いもの（本命は短いことが多い）を優先。
const filtered = ndlItems.filter((item) =>
normalizeTitle(item.title).includes(queryNorm)
);
// 絞り込みで空になったら、関連書でも返す（0 件を避けるフォールバック）
const candidates = (filtered.length > 0 ? filtered : ndlItems)
.sort((a, b) => {
const scoreDiff =
matchScore(queryNorm, a.title) - matchScore(queryNorm, b.title);
if (scoreDiff!== 0) return scoreDiff;
const isbnDiff = (b.isbn? 1: 0) - (a.isbn? 1: 0);
if (isbnDiff!== 0) return isbnDiff;
return a.title.length - b.title.length;
});

// 同じタイトルの版違いで上位が埋まらないよう、正規化タイトルで重複除去
// （ISBN がある方を優先。並び順は維持する）
const byTitle = new Map<string, NdlItem>();
for (const item of candidates) {
// 同じ ISBN の副題違いで上位枠を埋めない。ISBN がなければ
// 同じタイトルの版違いをまとめる（従来どおり）
const key = item.isbn
? `isbn:${item.isbn}`
: `title:${normalizeTitle(item.title)}`;
const existing = byTitle.get(key);
if (!existing || (!existing.isbn && item.isbn)) {
byTitle.set(key, item);
}
}
const top = [...byTitle.values()].slice(0, 10);

// ISBN が取れたものは OpenBD（上限なし）で一括補完する。
// Google が上限エラーの時間帯でも、OpenBD 経由なら著者・出版社・表紙が付く。
const openBd = await lookupOpenBDBatch(
top.map((item) => item.isbn).filter((isbn): isbn is string => Boolean(isbn))
);

ndlResults = await Promise.all(
top.map(async (item): Promise<SearchResult> => {
if (item.isbn) {
const looked =
openBd.get(item.isbn)??
(googleOk? await lookupGoogleBooksByIsbn(item.isbn): null);
if (looked) {
// OpenBD の表紙は古い絵本で空のことが多い。Google が使える
// 時間帯なら表紙だけでも拾いに行く（最終的には Open Library で補う）
let cover = looked.cover_image_url;
if (!cover && googleOk) {
const g = await lookupGoogleBooksByIsbn(item.isbn);
cover = g?.cover_image_url ?? null;
}
return {
isbn: item.isbn,
title: looked.title || item.title,
author: looked.author?? item.author,
publisher: looked.publisher?? item.publisher,
cover_image_url: cover,
};
}
}

// ISBNが取れなかった、またはISBNからの詳細取得に失敗した場合は
// タイトルでの補完検索を試みる（著者・表紙だけでも拾えることがある）。
// Google が使えない時間帯は呼ばず、NDLの情報だけでも返す。
const supplement = googleOk? await enrichByTitle(item.title): null;
return {
isbn: item.isbn,
title: item.title,
author: supplement?.author?? item.author,
publisher: supplement?.publisher?? item.publisher,
cover_image_url: supplement?.cover_image_url?? null,
};
})
);
}

// 両方の結果を統合し、重複を除去する（同じ ISBN は 1 件、
// ISBN なしはタイトル＋著者。補完後のタイトル置換で生じた重複もここで消える）
const deduped = dedupeResults([...ndlResults, ...googleResults]);

// クエリに一致するタイトルを上位に並べ替える（本命の本が埋もれないように）
const compareResults = (a: SearchResult, b: SearchResult) => {
const diff = matchScore(queryNorm, a.title) - matchScore(queryNorm, b.title);
if (diff!== 0) return diff;
// 同じ一致度なら、ISBN があるもの、表紙があるものを先に
const isbnDiff = (b.isbn? 1: 0) - (a.isbn? 1: 0);
if (isbnDiff!== 0) return isbnDiff;
const coverDiff =
(b.cover_image_url? 1: 0) - (a.cover_image_url? 1: 0);
if (coverDiff!== 0) return coverDiff;
return a.title.length - b.title.length;
};
const merged = deduped.sort(compareResults);

// 両方の外部APIが失敗して空になった場合は、Google にタイトル限定で
// もう一度だけ聞く（0 件のまま返さないための最後のフォールバック）
if (merged.length === 0) {
const cinii = await searchCiNii(q);
if (cinii.length > 0) {
// ISBN があるものは OpenBD で表紙・著者を補完する
const openBd = await lookupOpenBDBatch(
cinii.map((r) => r.isbn).filter((isbn): isbn is string => Boolean(isbn))
);
const enriched = cinii.map((r) => {
const looked = r.isbn ? openBd.get(r.isbn) : undefined;
return looked
? {
...r,
author: looked.author ?? r.author,
publisher: looked.publisher ?? r.publisher,
cover_image_url: looked.cover_image_url,
}
: r;
});
return NextResponse.json({
results: await fillCovers(dedupeResults(enriched).slice(0, 10)),
});
}
const retry = await searchGoogleBooks(`intitle:${q}`);
if (retry.results.length > 0) {
return NextResponse.json({
results: await fillCovers(dedupeResults(retry.results).slice(0, 10)),
});
}
}

return NextResponse.json({
// 表紙を補ってから並べ直す（表紙がある本命を先頭に寄せる）
results: (await fillCovers(merged)).sort(compareResults).slice(0, 10),
});
}
