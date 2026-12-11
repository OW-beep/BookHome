"use client";

import { useMemo, useState } from "react";
import { X, TrendingUp } from "lucide-react";
import { Book, ReadingLog, FamilyMember } from "@/lib/types";
import { computeBadges, buildCalendarData, computeCurrentStreak } from "@/lib/gamification";
import { generateMonthlyShareImage } from "@/lib/shareImage";
import { trackEvent } from "@/lib/analytics";

function csvCell(value: string | number | null | undefined): string {
  const s = value == null ? "" : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const body = rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  // Excelで文字化けしないようBOM付きUTF-8
  const blob = new Blob(["\uFEFF" + body], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function yen(n: number) {
  return `¥${Math.round(n).toLocaleString("ja-JP")}`;
}

function calendarColor(count: number) {
  if (count === 0) return "#E3ECF3";
  if (count === 1) return "#B9E3C6";
  if (count <= 3) return "#7EC98C";
  return "#3F9457";
}

export default function StatsModal({
  books,
  readingLogs,
  familyMembers,
  annualGoal,
  onSaveGoal,
  onClose,
}: {
  books: Book[];
  readingLogs: ReadingLog[];
  familyMembers: FamilyMember[];
  annualGoal: number | null;
  onSaveGoal: (goal: number | null) => void;
  onClose: () => void;
}) {
  const [goalInput, setGoalInput] = useState(annualGoal != null ? String(annualGoal) : "");
  const [editingGoal, setEditingGoal] = useState(annualGoal == null);
  const [tab, setTab] = useState<"stats" | "achievements" | "review">("stats");
  const [monthOffset, setMonthOffset] = useState(0);
  // 月次まとめ共有画像：プレビューと、メンバー名を入れるかどうか（既定OFF）
  const [monthlyImage, setMonthlyImage] = useState<string | null>(null);
  const [includeNames, setIncludeNames] = useState(false);

  const badges = useMemo(() => computeBadges(books, readingLogs), [books, readingLogs]);
  const calendarDays = useMemo(() => buildCalendarData(readingLogs), [readingLogs]);
  const streak = useMemo(() => computeCurrentStreak(readingLogs), [readingLogs]);

  const familyRanking = useMemo(() => {
    const counts = new Map<string, number>();
    familyMembers.forEach((m) => counts.set(m.name, 0));
    readingLogs.forEach((l) => {
      (l.readers ?? []).forEach((name) => {
        if (counts.has(name)) {
          counts.set(name, (counts.get(name) ?? 0) + 1);
        }
      });
    });
    return familyMembers
      .map((m) => ({ member: m, count: counts.get(m.name) ?? 0 }))
      .sort((a, b) => b.count - a.count);
  }, [familyMembers, readingLogs]);
  const stats = useMemo(() => {
    const now = new Date();
    const thisMonth = now.getMonth();
    const thisYear = now.getFullYear();

    const totalBooks = books.length;

    const pricedBooks = books.filter(
      (b) => b.list_price !== null && b.list_price !== undefined
    );
    const totalListPrice = pricedBooks.reduce(
      (s, b) => s + (b.list_price ?? 0),
      0
    );
    const avgListPrice =
      pricedBooks.length > 0 ? totalListPrice / pricedBooks.length : 0;

    const readThisMonth = readingLogs.filter((l) => {
      const d = new Date(l.read_at);
      return d.getMonth() === thisMonth && d.getFullYear() === thisYear;
    }).length;

    const readThisYear = readingLogs.filter((l) => {
      const d = new Date(l.read_at);
      return d.getFullYear() === thisYear;
    }).length;

    const totalMinutes = readingLogs.reduce(
      (s, l) => s + (l.minutes ?? 0),
      0
    );

    const completedBookIds = new Set(
      readingLogs.filter((l) => l.completed).map((l) => l.book_id)
    );
    const readBooks = books.filter((b) => completedBookIds.has(b.id)).length;
    const completionRate =
      totalBooks > 0 ? Math.round((readBooks / totalBooks) * 100) : 0;

    const genreCounts = new Map<string, number>();
    books.forEach((b) => {
      genreCounts.set(b.genre, (genreCounts.get(b.genre) ?? 0) + 1);
    });
    const genreBreakdown = Array.from(genreCounts.entries())
      .map(([genre, count]) => ({
        genre,
        count,
        pct: totalBooks > 0 ? Math.round((count / totalBooks) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    const authorScores = new Map<string, number>();
    books.forEach((b) => {
      if (!b.author) return;
      authorScores.set(
        b.author,
        (authorScores.get(b.author) ?? 0) + b.read_count
      );
    });
    const topAuthors = Array.from(authorScores.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);

    const publisherScores = new Map<string, number>();
    books.forEach((b) => {
      if (!b.publisher) return;
      publisherScores.set(
        b.publisher,
        (publisherScores.get(b.publisher) ?? 0) + b.read_count
      );
    });
    const topPublishers = Array.from(publisherScores.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);

    return {
      totalBooks,
      totalListPrice,
      avgListPrice,
      readThisMonth,
      readThisYear,
      totalMinutes,
      completionRate,
      genreBreakdown,
      topAuthors,
      topPublishers,
    };
  }, [books, readingLogs]);

  const hours = Math.floor(stats.totalMinutes / 60);
  const mins = stats.totalMinutes % 60;

  // ふりかえりタブ用：表示中の月（monthOffset か月前）の集計
  const monthly = useMemo(() => {
    const base = new Date();
    base.setDate(1);
    base.setMonth(base.getMonth() + monthOffset);
    const y = base.getFullYear();
    const m = base.getMonth();

    const inMonth = (l: ReadingLog, yy: number, mm: number) => {
      const d = new Date(l.read_at);
      return d.getFullYear() === yy && d.getMonth() === mm;
    };
    const logs = readingLogs.filter((l) => inMonth(l, y, m));
    const prev = new Date(y, m - 1, 1);
    const prevLogs = readingLogs.filter((l) =>
      inMonth(l, prev.getFullYear(), prev.getMonth())
    );

    const byDay = new Map<number, number>();
    logs.forEach((l) => {
      const day = new Date(l.read_at).getDate();
      byDay.set(day, (byDay.get(day) ?? 0) + 1);
    });

    const bookCount = new Set(logs.map((l) => l.book_id)).size;
    const minutes = logs.reduce((s, l) => s + (l.minutes ?? 0), 0);

    const memberCounts = familyMembers
      .map((member) => ({
        member,
        count: logs.filter((l) => (l.readers ?? []).includes(member.name))
          .length,
      }))
      .sort((a, b) => b.count - a.count);

    const perBook = new Map<string, number>();
    logs.forEach((l) => perBook.set(l.book_id, (perBook.get(l.book_id) ?? 0) + 1));
    const topBooks = Array.from(perBook.entries())
      .map(([bookId, count]) => ({
        title: books.find((b) => b.id === bookId)?.title ?? "（削除された本）",
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    return {
      y,
      m,
      count: logs.length,
      prevCount: prevLogs.length,
      byDay,
      bookCount,
      minutes,
      memberCounts,
      topBooks,
      daysInMonth: new Date(y, m + 1, 0).getDate(),
      firstDow: new Date(y, m, 1).getDay(),
      isCurrentMonth: monthOffset === 0,
      today: new Date().getDate(),
    };
  }, [readingLogs, familyMembers, monthOffset, books]);

  function makeMonthlyImage(withNames: boolean) {
    const url = generateMonthlyShareImage({
      year: monthly.y,
      month: monthly.m + 1,
      count: monthly.count,
      bookKinds: monthly.bookCount,
      topBooks: monthly.topBooks,
      memberCounts: withNames
        ? monthly.memberCounts
            .filter(({ count }) => count > 0)
            .map(({ member, count }) => ({
              name: member.name,
              emoji: member.emoji,
              count,
            }))
        : null,
    });
    setMonthlyImage(url);
    trackEvent("monthly_share_image_created", { with_names: withNames });
  }

  async function shareMonthlyImage() {
    if (!monthlyImage) return;
    try {
      const res = await fetch(monthlyImage);
      const blob = await res.blob();
      const file = new File([blob], "bookhome-monthly.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "今月の読み聞かせまとめ",
          text: `${monthly.y}年${monthly.m + 1}月は${monthly.count}回読みました📚 #ブックホーム`,
        });
        return;
      }
    } catch {
      // 共有が使えない場合はダウンロードにフォールバック
    }
    const a = document.createElement("a");
    a.href = monthlyImage;
    a.download = `bookhome-${monthly.y}-${String(monthly.m + 1).padStart(2, "0")}.png`;
    a.click();
  }

  function exportBooksCsv() {
    const rows: (string | number | null | undefined)[][] = [
      ["タイトル", "著者", "出版社", "ISBN", "ジャンル", "状態", "借りている", "返却日", "読んだ回数", "お気に入り", "評価", "登録日"],
      ...books.map((b) => [
        b.title,
        b.author,
        b.publisher,
        b.isbn,
        b.genre,
        (b.status ?? "owned") === "want" ? "読みたい" : "本棚",
        b.borrowed ? "はい" : "",
        b.due_date,
        b.read_count,
        b.favorite ? "はい" : "",
        b.rating || "",
        b.created_at?.slice(0, 10),
      ]),
    ];
    downloadCsv("bookhome-books.csv", rows);
    trackEvent("csv_exported", { kind: "books" });
  }

  function exportLogsCsv() {
    const titleOf = (id: string) =>
      books.find((b) => b.id === id)?.title ?? "（削除された本）";
    const rows: (string | number | null | undefined)[][] = [
      ["日付", "本のタイトル", "読み方", "一緒に読んだ子", "時間（分）", "さいごまで読んだ"],
      ...[...readingLogs]
        .sort((a, b) => a.read_at.localeCompare(b.read_at))
        .map((l) => [
          l.read_at.slice(0, 10),
          titleOf(l.book_id),
          l.reading_type === "read_aloud" ? "読み聞かせ" : "一人読み",
          (l.readers ?? []).join("・"),
          l.minutes,
          l.completed ? "はい" : "",
        ]),
    ];
    downloadCsv("bookhome-reading-logs.csv", rows);
    trackEvent("csv_exported", { kind: "logs" });
  }

  const monthHours = Math.floor(monthly.minutes / 60);
  const monthMins = monthly.minutes % 60;

  return (
    <div className="stats-backdrop" onClick={onClose}>
      <style>{`
        .stats-backdrop { position: fixed; inset: 0; background: rgba(51,65,92,0.35); display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 60; }
        .stats-modal { background: #FFFBF3; border-radius: 24px; max-width: 480px; width: 100%; max-height: 88vh; overflow-y: auto; padding: 24px; position: relative; box-shadow: 0 20px 40px rgba(0,0,0,0.2); }
        .stats-close { position: absolute; top: 16px; right: 16px; background: #EAF4FB; border: none; border-radius: 999px; width: 30px; height: 30px; display: flex; align-items: center; justify-content: center; cursor: pointer; color: #33415C; }
        .stats-title { font-family: 'Zen Maru Gothic', sans-serif; font-weight: 900; font-size: 19px; margin-bottom: 16px; display: flex; align-items: center; gap: 8px; color: #33415C; }
        .stats-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 20px; }
        .stats-card { background: #EAF4FB; border-radius: 14px; padding: 12px 14px; }
        .stats-label { font-size: 11px; color: #7A88A3; font-weight: 700; margin-bottom: 4px; }
        .stats-value { font-family: 'Zen Maru Gothic', sans-serif; font-weight: 900; font-size: 18px; color: #33415C; }
        .stats-section-title { font-size: 12px; font-weight: 700; color: #7A88A3; margin: 18px 0 8px; }
        .stats-genre-row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 12px; }
        .stats-genre-name { width: 76px; flex-shrink: 0; color: #33415C; font-weight: 700; }
        .stats-genre-track { flex: 1; height: 8px; background: #E3ECF3; border-radius: 999px; overflow: hidden; }
        .stats-genre-fill { height: 100%; background: linear-gradient(90deg, #7FB8E0, #B9A6E0); border-radius: 999px; }
        .stats-genre-pct { width: 34px; text-align: right; color: #7A88A3; }
        .stats-rank-list { display: flex; flex-direction: column; gap: 6px; }
        .stats-rank-item { display: flex; justify-content: space-between; background: #fff; border-radius: 10px; padding: 8px 12px; font-size: 13px; }
        .stats-rank-name { color: #33415C; font-weight: 700; }
        .stats-rank-score { color: #7A88A3; font-size: 11px; }
        .stats-empty { font-size: 12px; color: #B0BBCC; }
        .stats-family-note { background: #FFF4E5; border-radius: 12px; padding: 10px 14px; font-size: 12px; color: #9A7B3F; margin-top: 6px; }
        .stats-badge-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
        .stats-badge { text-align: center; background: #fff; border-radius: 12px; padding: 10px 6px; opacity: 0.4; }
        .stats-badge.unlocked { opacity: 1; background: #FFFDF3; box-shadow: 0 2px 0 rgba(255,201,74,0.4); }
        .stats-badge-emoji { font-size: 22px; }
        .stats-badge-label { font-size: 10px; font-weight: 700; color: #33415C; margin-top: 4px; line-height: 1.3; }
        .stats-badge-progress { font-size: 9px; color: #B0BBCC; margin-top: 2px; }
        .stats-goal-card { background: #EAF4FB; border-radius: 14px; padding: 14px; }
        .stats-goal-track { height: 14px; background: #E3ECF3; border-radius: 999px; overflow: hidden; margin-top: 8px; }
        .stats-goal-fill { height: 100%; background: linear-gradient(90deg, #7EC98C, #7FB8E0); border-radius: 999px; transition: width 0.4s ease; }
        .stats-goal-label { display: flex; justify-content: space-between; font-size: 12px; font-weight: 700; color: #33415C; }
        .stats-goal-edit { display: flex; gap: 6px; margin-top: 8px; }
        .stats-goal-edit input { flex: 1; border: 2px solid #E3ECF3; border-radius: 10px; padding: 7px 10px; font-family: inherit; font-size: 13px; outline: none; }
        .stats-goal-edit button { background: #33415C; color: #fff; border: none; border-radius: 10px; padding: 0 14px; font-weight: 700; cursor: pointer; }
        .stats-goal-edit-link { background: none; border: none; color: #7A88A3; font-size: 11px; cursor: pointer; margin-top: 6px; text-decoration: underline; }
        .stats-calendar { display: grid; grid-template-rows: repeat(7, 12px); grid-auto-flow: column; grid-auto-columns: 12px; gap: 3px; overflow-x: auto; padding: 2px; }
        .stats-calendar-cell { width: 12px; height: 12px; border-radius: 3px; }
        .stats-streak-line { font-size: 12px; color: #7A88A3; margin-top: 8px; }
        .stats-tabbar { display: flex; gap: 6px; margin-bottom: 18px; background: #EAF4FB; padding: 4px; border-radius: 14px; }
        .stats-tab { flex: 1; border: none; background: transparent; padding: 9px 8px; border-radius: 10px; font-family: inherit; font-weight: 700; font-size: 13px; color: #7A88A3; cursor: pointer; }
        .stats-tab.active { background: #fff; color: #33415C; box-shadow: 0 2px 0 rgba(51,65,92,0.08); }
        .stats-month-nav { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
        .stats-month-title { font-family: 'Zen Maru Gothic', sans-serif; font-weight: 900; font-size: 16px; color: #33415C; }
        .stats-month-btn { background: #fff; border: none; border-radius: 999px; width: 32px; height: 32px; font-size: 14px; color: #33415C; cursor: pointer; box-shadow: 0 2px 0 rgba(51,65,92,0.08); }
        .stats-month-btn:disabled { opacity: 0.3; cursor: default; }
        .stats-month-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
        .stats-month-dow { text-align: center; font-size: 10px; font-weight: 700; color: #B0BBCC; padding: 2px 0; }
        .stats-month-cell { aspect-ratio: 1; border-radius: 8px; display: flex; flex-direction: column; align-items: center; justify-content: center; font-size: 11px; color: #33415C; position: relative; }
        .stats-month-cell.today { outline: 2px solid #FF8FA0; outline-offset: -2px; font-weight: 900; }
        .stats-month-count { font-size: 9px; font-weight: 900; color: #3F9457; line-height: 1; }
      `}</style>
      <div className="stats-modal" onClick={(e) => e.stopPropagation()}>
        <button className="stats-close" onClick={onClose}>
          <X size={16} />
        </button>
        <div className="stats-title">
          <TrendingUp size={18} color="#7EC98C" /> としょかんの統計
        </div>

        <div className="stats-tabbar">
          <button type="button" className={`stats-tab ${tab === "stats" ? "active" : ""}`} onClick={() => setTab("stats")}>
            📊 統計
          </button>
          <button type="button" className={`stats-tab ${tab === "achievements" ? "active" : ""}`} onClick={() => setTab("achievements")}>
            🏆 実績・目標
          </button>
          <button type="button" className={`stats-tab ${tab === "review" ? "active" : ""}`} onClick={() => setTab("review")}>
            📅 ふりかえり
          </button>
        </div>

        {tab === "achievements" && (
          <>
            <div className="stats-section-title" style={{ marginTop: 0 }}>実績バッジ</div>
            <div className="stats-badge-grid">
              {badges.map((b) => (
                <div className={`stats-badge ${b.unlocked ? "unlocked" : ""}`} key={b.id}>
                  <div className="stats-badge-emoji">{b.emoji}</div>
                  <div className="stats-badge-label">{b.label}</div>
                  <div className="stats-badge-progress">{b.progressText}</div>
                </div>
              ))}
            </div>

            <div className="stats-section-title">年間目標</div>
            <div className="stats-goal-card">
              {editingGoal ? (
                <div className="stats-goal-edit">
                  <input
                    type="number"
                    min="1"
                    placeholder="例：100"
                    value={goalInput}
                    onChange={(e) => setGoalInput(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const n = Number(goalInput);
                      if (n > 0) {
                        onSaveGoal(n);
                        setEditingGoal(false);
                      }
                    }}
                  >
                    設定
                  </button>
                </div>
              ) : (
                <>
                  <div className="stats-goal-label">
                    <span>今年 {stats.readThisYear}冊</span>
                    <span>目標 {annualGoal}冊</span>
                  </div>
                  <div className="stats-goal-track">
                    <div
                      className="stats-goal-fill"
                      style={{
                        width: `${Math.min(100, annualGoal ? (stats.readThisYear / annualGoal) * 100 : 0)}%`,
                      }}
                    />
                  </div>
                  <button className="stats-goal-edit-link" onClick={() => setEditingGoal(true)}>
                    目標を変更する
                  </button>
                </>
              )}
            </div>

            <div className="stats-section-title">読書カレンダー（直近12週間）</div>
            <div className="stats-calendar">
              {calendarDays.map((d) => (
                <div
                  key={d.date}
                  className="stats-calendar-cell"
                  style={{ background: calendarColor(d.count) }}
                  title={`${d.date}：${d.count}回`}
                />
              ))}
            </div>
            <div className="stats-streak-line">🔥 現在 {streak}日連続で記録中</div>

            <div className="stats-section-title">家族ランキング</div>
            {familyMembers.length === 0 ? (
              <div className="stats-family-note">
                「👪 家族」ボタンから家族メンバーを登録すると、読んだ回数のランキングがここに表示されます。
              </div>
            ) : (
              <div className="stats-rank-list">
                {familyRanking.map(({ member, count }, i) => (
                  <div className="stats-rank-item" key={member.id}>
                    <span className="stats-rank-name">
                      {i === 0 && count > 0 ? "🥇 " : i === 1 && count > 0 ? "🥈 " : i === 2 && count > 0 ? "🥉 " : ""}
                      {member.emoji} {member.name}
                    </span>
                    <span className="stats-rank-score">{count}回よんだ</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === "review" && (
          <>
            <div className="stats-month-nav">
              <button type="button" className="stats-month-btn" onClick={() => { setMonthOffset((o) => o - 1); setMonthlyImage(null); }} aria-label="前の月">◀</button>
              <div className="stats-month-title">{monthly.y}年{monthly.m + 1}月</div>
              <button type="button" className="stats-month-btn" disabled={monthly.isCurrentMonth} onClick={() => { setMonthOffset((o) => Math.min(0, o + 1)); setMonthlyImage(null); }} aria-label="次の月">▶</button>
            </div>

            <div className="stats-grid">
              <div className="stats-card">
                <div className="stats-label">読んだ回数</div>
                <div className="stats-value">{monthly.count} 回</div>
                <div style={{ fontSize: 11, color: "#7A88A3", marginTop: 2 }}>
                  先月は {monthly.prevCount} 回
                  {monthly.count - monthly.prevCount > 0
                    ? `（+${monthly.count - monthly.prevCount}）`
                    : monthly.count - monthly.prevCount < 0
                      ? `（${monthly.count - monthly.prevCount}）`
                      : "（同じ）"}
                </div>
              </div>
              <div className="stats-card">
                <div className="stats-label">読んだ本の種類</div>
                <div className="stats-value">{monthly.bookCount} さつ</div>
              </div>
              <div className="stats-card" style={{ gridColumn: "span 2" }}>
                <div className="stats-label">合計読書時間（記録した回のみ）</div>
                <div className="stats-value">
                  {monthHours > 0 ? `${monthHours}時間` : ""}{monthMins}分
                </div>
              </div>
            </div>

            <div className="stats-month-grid">
              {["日", "月", "火", "水", "木", "金", "土"].map((d) => (
                <div key={d} className="stats-month-dow">{d}</div>
              ))}
              {Array.from({ length: monthly.firstDow }).map((_, i) => (
                <div key={`blank-${i}`} />
              ))}
              {Array.from({ length: monthly.daysInMonth }).map((_, i) => {
                const day = i + 1;
                const count = monthly.byDay.get(day) ?? 0;
                return (
                  <div
                    key={day}
                    className={`stats-month-cell ${monthly.isCurrentMonth && day === monthly.today ? "today" : ""}`}
                    style={{ background: calendarColor(count) }}
                    title={`${monthly.m + 1}/${day}：${count}回`}
                  >
                    <span>{day}</span>
                    {count > 0 && <span className="stats-month-count">{count}回</span>}
                  </div>
                );
              })}
            </div>

            <div className="stats-section-title">メンバー別（この月）</div>
            {familyMembers.length === 0 ? (
              <div className="stats-family-note">
                「👪 家族」ボタンから家族メンバーを登録すると、月ごとの読んだ回数がここに表示されます。
              </div>
            ) : (
              <div className="stats-rank-list">
                {monthly.memberCounts.map(({ member, count }) => (
                  <div className="stats-rank-item" key={member.id}>
                    <span className="stats-rank-name">{member.emoji} {member.name}</span>
                    <span className="stats-rank-score">{count}回よんだ</span>
                  </div>
                ))}
              </div>
            )}

            <div className="stats-section-title">この月のまとめ画像</div>
            {monthly.count === 0 ? (
              <div className="stats-empty">この月の記録がまだありません</div>
            ) : (
              <>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#33415C", cursor: "pointer", marginBottom: 8 }}>
                  <input
                    type="checkbox"
                    checked={includeNames}
                    onChange={(e) => {
                      setIncludeNames(e.target.checked);
                      if (monthlyImage) makeMonthlyImage(e.target.checked);
                    }}
                  />
                  メンバー名を画像に入れる（既定は入れません）
                </label>
                {!monthlyImage ? (
                  <button
                    type="button"
                    onClick={() => makeMonthlyImage(includeNames)}
                    style={{ width: "100%", background: "#FF8FA0", color: "#fff", border: "none", borderRadius: 14, padding: "11px 0", fontFamily: "inherit", fontWeight: 700, fontSize: 14, cursor: "pointer" }}
                  >
                    🖼️ まとめ画像を作る
                  </button>
                ) : (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={monthlyImage} alt="今月のまとめ画像" style={{ width: "100%", borderRadius: 16, display: "block" }} />
                    <div style={{ fontSize: 11, color: "#7A88A3", margin: "6px 0" }}>
                      内容を確認してから共有・保存してください。
                    </div>
                    <button
                      type="button"
                      onClick={shareMonthlyImage}
                      style={{ width: "100%", background: "#33415C", color: "#fff", border: "none", borderRadius: 14, padding: "11px 0", fontFamily: "inherit", fontWeight: 700, fontSize: 14, cursor: "pointer" }}
                    >
                      共有・保存する
                    </button>
                  </>
                )}
              </>
            )}
          </>
        )}

        {tab === "stats" && (
          <>
            <div className="stats-grid" style={{ marginTop: 0 }}>
              <div className="stats-card">
                <div className="stats-label">蔵書数</div>
                <div className="stats-value">{stats.totalBooks} さつ</div>
              </div>
              <div className="stats-card">
                <div className="stats-label">読了率</div>
                <div className="stats-value">{stats.completionRate}%</div>
              </div>
              <div className="stats-card">
                <div className="stats-label">定価の合計</div>
                <div className="stats-value">{yen(stats.totalListPrice)}</div>
              </div>
              <div className="stats-card">
                <div className="stats-label">平均定価</div>
                <div className="stats-value">{yen(stats.avgListPrice)}</div>
              </div>
              <div className="stats-card">
                <div className="stats-label">今月よんだ回数</div>
                <div className="stats-value">{stats.readThisMonth} 回</div>
              </div>
              <div className="stats-card">
                <div className="stats-label">今年よんだ回数</div>
                <div className="stats-value">{stats.readThisYear} 回</div>
              </div>
              <div className="stats-card" style={{ gridColumn: "span 2" }}>
                <div className="stats-label">合計読書時間（記録した回のみ）</div>
                <div className="stats-value">
                  {hours > 0 ? `${hours}時間` : ""}
                  {mins}分
                </div>
              </div>
            </div>

            <div className="stats-section-title">ジャンル割合</div>
            {stats.genreBreakdown.length === 0 ? (
              <div className="stats-empty">まだ本がありません</div>
            ) : (
              stats.genreBreakdown.map((g) => (
                <div className="stats-genre-row" key={g.genre}>
                  <div className="stats-genre-name">{g.genre}</div>
                  <div className="stats-genre-track">
                    <div
                      className="stats-genre-fill"
                      style={{ width: `${g.pct}%` }}
                    />
                  </div>
                  <div className="stats-genre-pct">{g.pct}%</div>
                </div>
              ))
            )}

            <div className="stats-section-title">人気作者（よく読まれている順）</div>
            {stats.topAuthors.length === 0 ? (
              <div className="stats-empty">データがまだありません</div>
            ) : (
              <div className="stats-rank-list">
                {stats.topAuthors.map(([author, score]) => (
                  <div className="stats-rank-item" key={author}>
                    <span className="stats-rank-name">{author}</span>
                    <span className="stats-rank-score">{score}回よまれた</span>
                  </div>
                ))}
              </div>
            )}

            <div className="stats-section-title">人気出版社</div>
            {stats.topPublishers.length === 0 ? (
              <div className="stats-empty">
                出版社が登録された本がまだありません
              </div>
            ) : (
              <div className="stats-rank-list">
                {stats.topPublishers.map(([publisher, score]) => (
                  <div className="stats-rank-item" key={publisher}>
                    <span className="stats-rank-name">{publisher}</span>
                    <span className="stats-rank-score">{score}回よまれた</span>
                  </div>
                ))}
              </div>
            )}

            <div className="stats-section-title">データの持ち出し（CSV）</div>
            <div style={{ fontSize: 11, color: "#7A88A3", marginBottom: 8 }}>
              本棚と読み聞かせ記録はいつでもCSVでダウンロードできます。Excel等で開けます。
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                onClick={exportBooksCsv}
                style={{ flex: 1, background: "#fff", color: "#33415C", border: "2px solid #7FB8E0", borderRadius: 12, padding: "10px 0", fontFamily: "inherit", fontWeight: 700, fontSize: 13, cursor: "pointer" }}
              >
                📚 本棚CSV
              </button>
              <button
                type="button"
                onClick={exportLogsCsv}
                style={{ flex: 1, background: "#fff", color: "#33415C", border: "2px solid #7EC98C", borderRadius: 12, padding: "10px 0", fontFamily: "inherit", fontWeight: 700, fontSize: 13, cursor: "pointer" }}
              >
                📖 記録CSV
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
