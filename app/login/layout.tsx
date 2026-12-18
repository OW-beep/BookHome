import type { Metadata } from "next";

// ログインページは検索結果に載せる必要がなく、ブランド検索（bookhome／ブックホーム）の
// クリックをトップページと取り合っていたため、noindex にする。
// metadata の robots 指定のみで、ログイン機能自体には影響しない。
export const metadata: Metadata = {
  title: "ログイン｜ブックホーム",
  description: "ブックホームへのログイン画面です。",
  robots: { index: false, follow: true },
};

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
