export type BookLookupResult = {
  isbn: string;
  title: string;
  author: string | null;
  publisher: string | null;
  cover_image_url: string | null;
};

// Google Books はキーなしだと共有クォータで 429 になりやすい。
// Vercel の環境変数 GOOGLE_BOOKS_API_KEY が設定されていれば付与する
// （未設定時は従来どおりキーなしで呼ぶ）。
export function googleBooksKeyParam(): string {
  const key = process.env.GOOGLE_BOOKS_API_KEY?.trim();
  return key ? `&key=${encodeURIComponent(key)}` : "";
}

function openBdItemToResult(
  isbn: string,
  item: any
): BookLookupResult | null {
  if (!item || !item.summary) return null;
  const s = item.summary;
  if (!s.title) return null;
  return {
    isbn,
    title: s.title,
    author: s.author || null,
    publisher: s.publisher || null,
    cover_image_url: s.cover || null,
  };
}

export async function lookupOpenBD(
  isbn: string
): Promise<BookLookupResult | null> {
  try {
    const res = await fetch(
      `https://api.openbd.jp/v1/get?isbn=${encodeURIComponent(isbn)}`,
      { next: { revalidate: 86400 }, signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const item = Array.isArray(data) ? data[0] : null;
    return openBdItemToResult(isbn, item);
  } catch {
    return null;
  }
}

// OpenBD は ISBN をカンマ区切りで複数渡せる。検索結果の補完では
// 1件ずつ叩かず、まとめて1リクエストで取得する。
// 戻り値は ISBN（ハイフンなし）→ 結果 の Map。見つからない ISBN は含まれない。
export async function lookupOpenBDBatch(
  isbns: string[]
): Promise<Map<string, BookLookupResult>> {
  const results = new Map<string, BookLookupResult>();
  const unique = [...new Set(isbns.map((s) => s.replace(/-/g, "")))].filter(
    Boolean
  );
  if (unique.length === 0) return results;

  try {
    const res = await fetch(
      `https://api.openbd.jp/v1/get?isbn=${encodeURIComponent(
        unique.join(",")
      )}`,
      { next: { revalidate: 86400 }, signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return results;
    const data = await res.json();
    if (!Array.isArray(data)) return results;

    data.forEach((item: any, index: number) => {
      // レスポンスはリクエスト順に並ぶが、summary.isbn があればそちらを正とする
      const summaryIsbn =
        typeof item?.summary?.isbn === "string"
          ? item.summary.isbn.replace(/-/g, "")
          : null;
      const isbn = summaryIsbn || unique[index];
      if (!isbn) return;
      const result = openBdItemToResult(isbn, item);
      if (result) results.set(isbn, result);
    });
  } catch {
    // 補完に失敗しても検索自体は成立させる
  }
  return results;
}

export async function lookupGoogleBooksByIsbn(
  isbn: string
): Promise<BookLookupResult | null> {
  try {
    const res = await fetch(
      `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(
        isbn
      )}&country=JP${googleBooksKeyParam()}`,
      { next: { revalidate: 86400 }, signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const item = data?.items?.[0];
    if (!item?.volumeInfo?.title) return null;

    const info = item.volumeInfo;
    return {
      isbn,
      title: info.title,
      author: Array.isArray(info.authors) ? info.authors.join(", ") : null,
      publisher: info.publisher || null,
      cover_image_url: info.imageLinks?.thumbnail || null,
    };
  } catch {
    return null;
  }
}
