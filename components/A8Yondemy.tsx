// A8.net「ヨンデミー」の広告バナー（300×250）。
// 記事の frontmatter に a8: "yondemy" と書くと記事末尾に表示され、
// さらに a8Mid: true の記事では中盤（アプリ登録CTAの直後）にも表示される。
// 配置は記事内のみ。トップページには出さない。
const A8_HREF = "https://px.a8.net/svt/ejp?a8mat=4BGWQB+EMBBEI+5JTC+5Z6WX";
const A8_IMG =
  "https://www20.a8.net/svt/bgt?aid=261129395959&wid=006&eno=01&mid=s00000025896001004000&mc=1";
const A8_PIXEL = "https://www18.a8.net/0.gif?a8mat=4BGWQB+EMBBEI+5JTC+5Z6WX";

export default function A8Yondemy({ variant = "full" }: { variant?: "full" | "compact" }) {
  if (variant === "compact") {
    return (
      <div style={{ marginTop: 40, textAlign: "center" }}>
        <div style={{ fontSize: 11, color: "#7A88A3", marginBottom: 6 }}>広告</div>
        <a href={A8_HREF} rel="nofollow sponsored noopener noreferrer" target="_blank">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={A8_IMG}
            width={300}
            height={250}
            alt="ヨンデミー（読書にハマるオンライン習い事）30日間無料体験"
            style={{ maxWidth: "100%", height: "auto", borderRadius: 12 }}
          />
        </a>
        <div style={{ fontSize: 12, color: "#7A88A3", marginTop: 8 }}>
          読む本選びに迷ったら、AI先生がおすすめしてくれる「ヨンデミー」という選択肢もあります
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={A8_PIXEL} width={1} height={1} alt="" style={{ border: 0 }} />
      </div>
    );
  }

  return (
    <div
      style={{
        background: "#FFFBF3",
        border: "2px solid #FFE1B8",
        borderRadius: 18,
        padding: 22,
        textAlign: "center",
        marginTop: 40,
      }}
    >
      <div style={{ fontSize: 11, color: "#7A88A3" }}>広告</div>
      <div
        style={{
          fontFamily: "'Zen Maru Gothic', sans-serif",
          fontWeight: 700,
          fontSize: 15,
          marginTop: 6,
        }}
      >
        📖 読書にハマるオンライン習い事「ヨンデミー」
      </div>
      <div style={{ fontSize: 12, color: "#7A88A3", marginTop: 6, lineHeight: 1.7 }}>
        AI先生が、子どものレベルと好みに合う本をおすすめ。
        <br />
        最初の30日間は無料で、カード登録なしで始められます。
      </div>
      <div style={{ marginTop: 14 }}>
        <a href={A8_HREF} rel="nofollow sponsored noopener noreferrer" target="_blank">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={A8_IMG}
            width={300}
            height={250}
            alt="ヨンデミー（読書にハマるオンライン習い事）30日間無料体験"
            style={{ maxWidth: "100%", height: "auto", borderRadius: 12 }}
          />
        </a>
      </div>
      <a
        href={A8_HREF}
        rel="nofollow sponsored noopener noreferrer"
        target="_blank"
        style={{
          display: "inline-block",
          marginTop: 14,
          background: "#FF9F45",
          color: "#fff",
          textDecoration: "none",
          fontFamily: "'Zen Maru Gothic', sans-serif",
          fontWeight: 700,
          fontSize: 14,
          padding: "12px 26px",
          borderRadius: 999,
          boxShadow: "0 4px 0 #E07F24",
        }}
      >
        ヨンデミーを30日間無料で体験する
      </a>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={A8_PIXEL} width={1} height={1} alt="" style={{ border: 0 }} />
    </div>
  );
}
