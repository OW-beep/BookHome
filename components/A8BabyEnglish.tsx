// A8.net「Baby English Labo（英語絵本の配本プログラム）」の広告バナー（300×250）。
// 記事の frontmatter に a8: "babyenglish" と書くと記事末尾に表示され、
// さらに a8Mid: true の記事では中盤（BEL紹介セクションの後）にも表示される。
// 配置は記事内のみ。トップページには出さない。
const A8_HREF = "https://px.a8.net/svt/ejp?a8mat=4BGWQB+FJNLA2+5XNO+BXIYP";
const A8_IMG =
  "https://www21.a8.net/svt/bgt?aid=261129395940&wid=006&eno=01&mid=s00000027690002004000&mc=1";
const A8_PIXEL = "https://www17.a8.net/0.gif?a8mat=4BGWQB+FJNLA2+5XNO+BXIYP";

export default function A8BabyEnglish({ variant = "full" }: { variant?: "full" | "compact" }) {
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
            alt="Baby English Labo（0〜2歳向け英語絵本の配本プログラム）"
            style={{ maxWidth: "100%", height: "auto", borderRadius: 12 }}
          />
        </a>
        <div style={{ fontSize: 12, color: "#7A88A3", marginTop: 8 }}>
          英語絵本と音声CDが毎月届く、0〜2歳向けの配本プログラム「Baby English Labo」という選択肢もあります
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
        🌍 英語絵本が毎月届く「Baby English Labo」
      </div>
      <div style={{ fontSize: 12, color: "#7A88A3", marginTop: 6, lineHeight: 1.7 }}>
        0〜2歳向けに作られた配本プログラム。英語絵本（ボードブック）と音声CD、
        <br />
        保護者向けガイドブックが、毎月1回・全6回届きます。
        <br />
        全6回セット26,400円（税込）・送料無料。
      </div>
      <div style={{ marginTop: 14 }}>
        <a href={A8_HREF} rel="nofollow sponsored noopener noreferrer" target="_blank">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={A8_IMG}
            width={300}
            height={250}
            alt="Baby English Labo（0〜2歳向け英語絵本の配本プログラム）"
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
        Baby English Laboを公式サイトで見る
      </a>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={A8_PIXEL} width={1} height={1} alt="" style={{ border: 0 }} />
    </div>
  );
}
