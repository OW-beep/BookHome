export type BookShareParams = {
  familyName: string;
  title: string;
  author: string | null;
  genre: string;
  rating: number;
  coverColor: string;
  coverEmoji: string;
  comment: string | null;
};

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const chars = text.split("");
  let line = "";
  let curY = y;
  for (let i = 0; i < chars.length; i++) {
    const testLine = line + chars[i];
    if (ctx.measureText(testLine).width > maxWidth && line !== "") {
      ctx.fillText(line, x, curY);
      line = chars[i];
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line, x, curY);
  return curY + lineHeight;
}

export function generateBookShareImage(params: BookShareParams): string {
  const canvas = document.createElement("canvas");
  const size = 600;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const bgGrad = ctx.createLinearGradient(0, 0, 0, size);
  bgGrad.addColorStop(0, "#EAF4FB");
  bgGrad.addColorStop(1, "#F3F8FC");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.shadowColor = "rgba(51,65,92,0.15)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = "#FFFBF3";
  roundedRect(ctx, 40, 50, size - 80, size - 140, 32);
  ctx.fill();
  ctx.restore();

  const centerX = size / 2;

  // ヘッダー
  ctx.font = "bold 16px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#7A88A3";
  ctx.textAlign = "center";
  ctx.fillText(
    `${params.familyName ? params.familyName + "が" : ""}読んだ本 📚`,
    centerX,
    100
  );

  // 表紙（色＋絵文字の円）
  ctx.fillStyle = params.coverColor;
  ctx.beginPath();
  ctx.arc(centerX, 210, 80, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = "72px sans-serif";
  ctx.fillText(params.coverEmoji, centerX, 236);

  // タイトル
  ctx.font = "bold 28px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#33415C";
  const titleY = wrapText(ctx, params.title, centerX, 340, size - 140, 36);

  // 著者
  if (params.author) {
    ctx.font = "16px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.fillStyle = "#7A88A3";
    ctx.fillText(params.author, centerX, titleY + 6);
  }

  // 星評価
  const starsY = titleY + 50;
  const stars =
    "★".repeat(Math.max(0, params.rating)) +
    "☆".repeat(Math.max(0, 5 - params.rating));
  ctx.font = "28px sans-serif";
  ctx.fillStyle = "#FFC94A";
  ctx.fillText(stars, centerX, starsY);

  // コメント
  if (params.comment) {
    ctx.font = "15px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.fillStyle = "#33415C";
    const trimmed =
      params.comment.length > 40
        ? params.comment.slice(0, 40) + "…"
        : params.comment;
    wrapText(ctx, `「${trimmed}」`, centerX, starsY + 40, size - 140, 22);
  }

  // フッター
  ctx.font = "bold 14px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#B0BBCC";
  ctx.fillText("📚🏠 ブックホーム", centerX, size - 70);

  return canvas.toDataURL("image/png");
}

export type ShareImageParams = {
  familyName: string;
  monthCount: number;
  totalBooks: number;
  level: number;
  levelTitle: string;
};

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function generateShareImage(params: ShareImageParams): string {
  const canvas = document.createElement("canvas");
  const size = 600;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // 背景
  const bgGrad = ctx.createLinearGradient(0, 0, 0, size);
  bgGrad.addColorStop(0, "#EAF4FB");
  bgGrad.addColorStop(1, "#F3F8FC");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  // カード
  ctx.fillStyle = "#FFFBF3";
  roundedRect(ctx, 40, 60, size - 80, size - 160, 32);
  ctx.fill();
  ctx.save();
  ctx.shadowColor = "rgba(51,65,92,0.15)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = "#FFFBF3";
  roundedRect(ctx, 40, 60, size - 80, size - 160, 32);
  ctx.fill();
  ctx.restore();

  const centerX = size / 2;

  // ロゴ絵文字
  ctx.font = "56px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("📚🏠", centerX, 160);

  // アプリ名
  ctx.font = "bold 22px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#33415C";
  ctx.fillText("ブックホーム", centerX, 200);

  // メインメッセージ
  const heading = params.familyName
    ? `${params.familyName}の今月`
    : "今月";
  ctx.font = "bold 30px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#33415C";
  ctx.fillText(heading, centerX, 270);

  ctx.font = "bold 64px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#FF8FA0";
  ctx.fillText(`${params.monthCount}冊`, centerX, 350);

  ctx.font = "bold 28px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#33415C";
  ctx.fillText("読みました！", centerX, 400);

  // レベル称号バッジ
  ctx.font = "bold 16px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#7A88A3";
  ctx.fillText(
    `としょかん Lv.${params.level}（${params.levelTitle}）・蔵書 ${params.totalBooks}冊`,
    centerX,
    460
  );

  // 本のアイコン列
  const bookCount = Math.min(10, Math.max(1, params.monthCount));
  const emojiRow = "📗".repeat(bookCount);
  ctx.font = "26px sans-serif";
  ctx.fillText(emojiRow, centerX, 510);

  return canvas.toDataURL("image/png");
}

export type MonthlyShareParams = {
  year: number;
  month: number; // 1-12
  count: number; // 読んだ回数
  bookKinds: number; // 読んだ本の種類
  topBooks: { title: string; count: number }[]; // よく読んだ本（最大3冊）
  memberCounts: { name: string; emoji: string; count: number }[] | null; // null なら名前を入れない
};

// 月次ふりかえり共有画像（今月のまとめカード）
// 子どもの名前は memberCounts を渡したときだけ入る（呼び出し側で既定OFF）
export function generateMonthlyShareImage(params: MonthlyShareParams): string {
  const canvas = document.createElement("canvas");
  const size = 600;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const bgGrad = ctx.createLinearGradient(0, 0, 0, size);
  bgGrad.addColorStop(0, "#EAF4FB");
  bgGrad.addColorStop(1, "#F3F8FC");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.shadowColor = "rgba(51,65,92,0.15)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = "#FFFBF3";
  roundedRect(ctx, 40, 40, size - 80, size - 110, 32);
  ctx.fill();
  ctx.restore();

  const centerX = size / 2;
  ctx.textAlign = "center";

  ctx.font = "bold 16px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#7A88A3";
  ctx.fillText("📚🏠 ブックホーム・今月のまとめ", centerX, 88);

  ctx.font = "bold 34px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#33415C";
  ctx.fillText(`${params.year}年${params.month}月`, centerX, 138);

  ctx.font = "bold 58px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#FF8FA0";
  ctx.fillText(`${params.count}回`, centerX, 208);

  ctx.font = "bold 20px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#33415C";
  ctx.fillText(`読みました（${params.bookKinds}さつの絵本）`, centerX, 244);

  let y = 292;
  if (params.topBooks.length > 0) {
    ctx.font = "bold 15px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.fillStyle = "#7A88A3";
    ctx.fillText("よく読んだ本", centerX, y);
    y += 30;
    params.topBooks.slice(0, 3).forEach((b, i) => {
      const medal = ["🥇", "🥈", "🥉"][i] ?? "";
      const title =
        b.title.length > 18 ? b.title.slice(0, 18) + "…" : b.title;
      ctx.font = "bold 19px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
      ctx.fillStyle = "#33415C";
      ctx.fillText(`${medal}『${title}』${b.count}回`, centerX, y);
      y += 32;
    });
    y += 6;
  }

  if (params.memberCounts && params.memberCounts.length > 0) {
    ctx.font = "bold 15px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.fillStyle = "#7A88A3";
    ctx.fillText("メンバー別", centerX, y);
    y += 30;
    ctx.font = "bold 18px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
    ctx.fillStyle = "#33415C";
    const line = params.memberCounts
      .slice(0, 4)
      .map((m) => `${m.emoji}${m.name} ${m.count}回`)
      .join("　");
    ctx.fillText(line, centerX, y);
    y += 34;
  }

  ctx.font = "26px sans-serif";
  const bookCount = Math.min(10, Math.max(1, params.count));
  ctx.fillText("📗".repeat(bookCount), centerX, Math.max(y + 16, 478));

  ctx.font = "bold 14px 'Hiragino Maru Gothic ProN', 'Yu Gothic', sans-serif";
  ctx.fillStyle = "#B0BBCC";
  ctx.fillText("家族の本棚アプリ「ブックホーム」", centerX, size - 44);

  return canvas.toDataURL("image/png");
}
