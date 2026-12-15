"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { IScannerControls } from "@zxing/browser";
import {
  Star,
  Heart,
  Plus,
  X,
  ScanLine,
  Search,
  Sparkles,
  Trash2,
  PencilLine,
  LogOut,
} from "lucide-react";
import { Book, ReadingLog, UserSettings, FamilyMember, GENRES, COVER_COLORS, EMOJIS } from "@/lib/types";
import {
  addBook,
  updateBook,
  updateBookDetails,
  deleteBook,
  addComment,
  signOut,
  logRead,
  updateAnnualGoal,
  addFamilyMember,
  deleteFamilyMember,
  NewBookInput,
} from "@/app/library/actions";
import StatsModal from "@/components/StatsModal";
import RecommendedBooks from "@/components/RecommendedBooks";
import ShareModal from "@/components/ShareModal";
import FamilyModal from "@/components/FamilyModal";
import RelatedBooks from "@/components/RelatedBooks";
import { buildRakutenBookLink, buildRakutenKoboLink, buildAmazonBookLink } from "@/lib/affiliate";
import { getLevelInfo } from "@/lib/gamification";
import { generateShareImage, generateBookShareImage } from "@/lib/shareImage";
import { trackEvent } from "@/lib/analytics";
import { BarChart3, Share2, Users } from "lucide-react";

// 本の登録数がこの数に達したときだけ、控えめにシェアを促す
const SHARE_MILESTONES = [1, 10, 30, 50, 100, 200, 300];

// 本が0冊のときのオンボーディングで見せる「完成イメージ」の見本（CSSの背表紙）
const SAMPLE_SPINES: { title: string; color: string; height: number; width: number }[] = [
  { title: "はらぺこあおむし", color: "#7EC98C", height: 148, width: 48 },
  { title: "ぐりとぐら", color: "#FFC94A", height: 132, width: 44 },
  { title: "おおきなかぶ", color: "#FF8FA0", height: 142, width: 46 },
  { title: "いないいないばあ", color: "#7FB8E0", height: 126, width: 44 },
  { title: "ねないこ だれだ", color: "#B9A6E0", height: 150, width: 46 },
  { title: "もこ もこもこ", color: "#F5A97F", height: 136, width: 44 },
];

// v28: 本0冊のオンボーディングで、タップだけで登録できる定番絵本10冊。
// 実データで実際に登録されていた本から選定。ISBN・著者・出版社は
// 国会図書館／CiNii／OpenBDで確認済み（2026-12-15）。
// cover は Open Library の書影が存在確認できたものだけ付け、
// ないものは背表紙風の色＋絵文字で表示する。
const CLASSIC_BOOKS: {
  title: string;
  author: string;
  publisher: string;
  isbn: string;
  color: string;
  emoji: string;
  cover: string | null;
}[] = [
  { title: "いないいないばあ", author: "松谷みよ子・瀬川康男", publisher: "童心社", isbn: "9784494001019", color: "#7FB8E0", emoji: "🐻", cover: "https://covers.openlibrary.org/b/isbn/9784494001019-M.jpg?default=false" },
  { title: "じゃあじゃあびりびり", author: "松井紀子", publisher: "偕成社", isbn: "9784031025102", color: "#FFC94A", emoji: "🚗", cover: null },
  { title: "もこ もこもこ", author: "谷川俊太郎・元永定正", publisher: "文研出版", isbn: "9784580813953", color: "#F5A97F", emoji: "🌈", cover: null },
  { title: "がたん ごとん がたん ごとん", author: "安西水丸", publisher: "福音館書店", isbn: "9784834002720", color: "#7ED6C4", emoji: "🚂", cover: "https://covers.openlibrary.org/b/isbn/9784834002720-M.jpg?default=false" },
  { title: "ねないこ だれだ", author: "せなけいこ", publisher: "福音館書店", isbn: "9784834002188", color: "#B9A6E0", emoji: "🦉", cover: "https://covers.openlibrary.org/b/isbn/9784834002188-M.jpg?default=false" },
  { title: "はらぺこあおむし", author: "エリック・カール／もりひさし訳", publisher: "偕成社", isbn: "9784033280110", color: "#7EC98C", emoji: "🐛", cover: null },
  { title: "ぐりとぐら", author: "中川李枝子・大村百合子", publisher: "福音館書店", isbn: "9784834000825", color: "#FFC94A", emoji: "🐭", cover: "https://covers.openlibrary.org/b/isbn/9784834000825-M.jpg?default=false" },
  { title: "おおきなかぶ", author: "内田莉莎子訳・佐藤忠良", publisher: "福音館書店", isbn: "9784834000627", color: "#FF8FA0", emoji: "🌱", cover: "https://covers.openlibrary.org/b/isbn/9784834000627-M.jpg?default=false" },
  { title: "はじめてのおつかい", author: "筒井頼子・林明子", publisher: "福音館書店", isbn: "9784834005257", color: "#F27F7F", emoji: "🥛", cover: null },
  { title: "あさえとちいさいいもうと", author: "筒井頼子・林明子", publisher: "福音館書店", isbn: "9784834008746", color: "#7FB8E0", emoji: "🌸", cover: "https://covers.openlibrary.org/b/isbn/9784834008746-M.jpg?default=false" },
];

// v24: 保護者の悩み調査を反映した機能群（今夜の○冊／再読の肯定／重複警告／手放し候補／今日選ぶ人）
// ローカル日付キー（YYYY-MM-DD）。寝る前のキューや「今日選ぶ人」は家庭の生活日で判定する
function localDateKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// 重複判定用にタイトルを正規化する（空白・大小文字のゆれを吸収）
function normalizeTitle(t: string): string {
  return t.replace(/[\s　]+/g, "").toLowerCase();
}

type TonightQueue = {
  date: string; // localDateKey
  bookIds: string[];
  doneIds: string[];
};

type ScanStatus =
  | "idle"
  | "camera"
  | "looking_up"
  | "found"
  | "not_found"
  | "camera_error";

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// 返却日までの日数（今日=0、過ぎていれば負の数）
function daysUntil(dateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${dateStr}T00:00:00`);
  return Math.round((due.getTime() - today.getTime()) / 86400000);
}

function dueLabel(book: Book): string | null {
  if (!book.borrowed || !book.due_date) return null;
  const d = daysUntil(book.due_date);
  if (d < 0) return `返却日を${-d}日すぎています`;
  if (d === 0) return "今日が返却日です";
  return `あと${d}日`;
}

function formatDueDate(dateStr: string): string {
  const [, m, d] = dateStr.split("-");
  return `${Number(m)}/${Number(d)}`;
}

export default function BookShelfClient({
  initialBooks,
  initialReadingLogs,
  initialSettings,
  initialFamilyMembers,
  userEmail,
}: {
  initialBooks: Book[];
  initialReadingLogs: ReadingLog[];
  initialSettings: UserSettings;
  initialFamilyMembers: FamilyMember[];
  userEmail: string;
}) {
  const [books, setBooks] = useState<Book[]>(
    initialBooks.map((b) => ({
      ...b,
      status: b.status ?? "owned",
      borrowed: b.borrowed ?? false,
      due_date: b.due_date ?? null,
    }))
  );
  const [readingLogs, setReadingLogs] =
    useState<ReadingLog[]>(initialReadingLogs);
  const [settings, setSettings] = useState<UserSettings>(initialSettings);
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>(initialFamilyMembers);
  const [isPending, startTransition] = useTransition();
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [milestoneToast, setMilestoneToast] = useState<number | null>(null);

  // v28: 定番絵本タップ登録中は二重登録を防ぐ
  const [addingClassicIsbn, setAddingClassicIsbn] = useState<string | null>(null);

  function addClassicBook(book: (typeof CLASSIC_BOOKS)[number]) {
    if (addingClassicIsbn) return;
    setAddingClassicIsbn(book.isbn);
    const tempId = `temp-classic-${book.isbn}`;
    // 楽観的に本棚へ入れて、そのまま通常の本棚表示に移る
    setBooks((prev) => [
      {
        id: tempId,
        user_id: "",
        title: book.title,
        author: book.author,
        genre: "えほん",
        cover_color: book.color,
        cover_emoji: book.emoji,
        rating: 0,
        favorite: false,
        read_count: 0,
        publisher: book.publisher,
        list_price: null,
        purchase_price: null,
        isbn: book.isbn,
        cover_image_url: book.cover,
        status: "owned" as const,
        borrowed: false,
        due_date: null,
        created_at: new Date().toISOString(),
        book_comments: [],
      },
      ...prev,
    ]);
    setShelfTab("shelf");
    trackEvent("book_added", { first_book: true, via_scan: false });
    runAction(
      async () => {
        await addBook({
          title: book.title,
          author: book.author,
          genre: "えほん",
          cover_color: book.color,
          cover_emoji: book.emoji,
          publisher: book.publisher,
          isbn: book.isbn,
          cover_image_url: book.cover,
          status: "owned",
          borrowed: false,
          due_date: null,
        });
        setAddingClassicIsbn(null);
      },
      () => {
        setBooks((prev) => prev.filter((b) => b.id !== tempId));
        setAddingClassicIsbn(null);
      }
    );
  }

  function runAction(fn: () => Promise<void>, onError?: () => void) {
    startTransition(async () => {
      try {
        await fn();
      } catch (e) {
        onError?.();
        setErrorToast(
          e instanceof Error
            ? `保存に失敗しました：${e.message}`
            : "保存に失敗しました。もう一度お試しください。"
        );
        setTimeout(() => setErrorToast(null), 5000);
      }
    });
  }

  const [showStats, setShowStats] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [shareBookId, setShareBookId] = useState<string | null>(null);
  const [showFamily, setShowFamily] = useState(false);
  const [readMinutes, setReadMinutes] = useState("");
  const [readDate, setReadDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [readingType, setReadingType] = useState<"self_read" | "read_aloud">("self_read");
  const [readersList, setReadersList] = useState<string[]>([]);
  const [readerInput, setReaderInput] = useState("");

  // きょうだい同時記録：前回選んだ「一緒に読んだ子」を初期値として復元する
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("bookhome:last-readers");
      if (saved) {
        const names = JSON.parse(saved) as string[];
        if (Array.isArray(names)) {
          setReadersList(
            names.filter((n) =>
              initialFamilyMembers.some((m) => m.name === n)
            )
          );
        }
      }
    } catch {
      // localStorage が使えない環境では何もしない
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [readCompleted, setReadCompleted] = useState(true);

  // v24: 今夜の○冊キューを復元する（今日の分だけ。昨日の残りは静かにリセット）
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("bookhome:tonight-queue");
      if (saved) {
        const q = JSON.parse(saved) as TonightQueue;
        if (q && q.date === localDateKey() && Array.isArray(q.bookIds)) {
          setTonightQueue({
            date: q.date,
            bookIds: q.bookIds,
            doneIds: Array.isArray(q.doneIds) ? q.doneIds : [],
          });
        }
      }
    } catch {
      // localStorage が使えない環境では何もしない
    }
  }, []);

  function saveTonightQueue(q: TonightQueue | null) {
    setTonightQueue(q);
    try {
      if (q) {
        window.localStorage.setItem("bookhome:tonight-queue", JSON.stringify(q));
      } else {
        window.localStorage.removeItem("bookhome:tonight-queue");
      }
    } catch {
      // 保存できなくても表示自体は続ける
    }
  }

  const [showAddModal, setShowAddModal] = useState(false);
  const [addMode, setAddMode] = useState<"barcode" | "title">("barcode");
  const [scanStatus, setScanStatus] = useState<ScanStatus>("idle");
  const [scannedBadge, setScannedBadge] = useState(false);
  const [scannedIsbn, setScannedIsbn] = useState<string | null>(null);
  const [scannedCoverUrl, setScannedCoverUrl] = useState<string | null>(null);
  const [titleQuery, setTitleQuery] = useState("");
  const [titleResults, setTitleResults] = useState<
    { isbn: string | null; title: string; author: string | null; publisher: string | null; cover_image_url: string | null }[]
  >([]);
  const [titleSearching, setTitleSearching] = useState(false);
  const [titleSearched, setTitleSearched] = useState(false);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const scanLockRef = useRef(false);
  // バーコード連続登録：「登録して、続けてスキャン」で押されたかどうか
  const continueScanRef = useRef(false);
  const [justAdded, setJustAdded] = useState<{ title: string; count: number } | null>(null);
  const [form, setForm] = useState<NewBookInput>({
    title: "",
    author: "",
    genre: GENRES[0],
    cover_color: COVER_COLORS[0],
    cover_emoji: EMOJIS[0],
  });
  const [publisherInput, setPublisherInput] = useState("");
  const [listPriceInput, setListPriceInput] = useState("");
  const [purchasePriceInput, setPurchasePriceInput] = useState("");
  const [statusInput, setStatusInput] = useState<"owned" | "want">("owned");
  const [borrowedInput, setBorrowedInput] = useState(false);
  const [dueDateInput, setDueDateInput] = useState("");
  const [quickDueDate, setQuickDueDate] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  // 表紙未設定の登録済みの本は、詳細表示時に ISBN から書影を補う（v27）。
  // 取得できなかった本の id を覚えて、絵文字表示に戻す
  const [coverFailedId, setCoverFailedId] = useState<string | null>(null);
  const [shelfTab, setShelfTab] = useState<"shelf" | "want">("shelf");
  const [genreFilter, setGenreFilter] = useState("すべて");
  const [query, setQuery] = useState("");
  const [newComment, setNewComment] = useState("");
  // v24: 今夜の○冊キュー（localStorage保持・日付が変わったらリセット）
  const [tonightQueue, setTonightQueue] = useState<TonightQueue | null>(null);
  const [showTonightPicker, setShowTonightPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickerSelection, setPickerSelection] = useState<string[]>([]);
  // v24: 手放し候補リスト
  const [showDeclutter, setShowDeclutter] = useState(false);
  const [declutterDays, setDeclutterDays] = useState(180);

  const selectedBook = books.find((b) => b.id === selectedId) || null;

  const ownedBooks = books.filter((b) => (b.status ?? "owned") === "owned");
  const wantBooks = books.filter((b) => b.status === "want");
  const borrowedBooks = ownedBooks
    .filter((b) => b.borrowed)
    .sort((a, b) =>
      (a.due_date ?? "9999-99-99").localeCompare(b.due_date ?? "9999-99-99")
    );
  const totalBooks = ownedBooks.length;
  const totalReads = books.reduce((s, b) => s + b.read_count, 0);
  const totalFavorites = books.filter((b) => b.favorite).length;
  const levelInfo = getLevelInfo(totalReads);
  const level = levelInfo.level;
  const levelProgress = levelInfo.progress * 100;

  const isBrandNew = books.length === 0;
  const hasNoReadingRecord =
    totalBooks > 0 && readingLogs.length === 0 && totalReads === 0;

  const hasReadToday = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    return readingLogs.some((l) => l.read_at.slice(0, 10) === todayKey);
  }, [readingLogs]);

  // v24: 今夜の○冊（削除済みの本は除いて表示する）
  const tonightBooks = useMemo(() => {
    if (!tonightQueue) return [];
    return tonightQueue.bookIds
      .map((id) => books.find((b) => b.id === id))
      .filter((b): b is Book => !!b);
  }, [tonightQueue, books]);
  const tonightDoneCount = tonightBooks.filter((b) =>
    tonightQueue?.doneIds.includes(b.id)
  ).length;
  const tonightRemaining = tonightBooks.length - tonightDoneCount;

  // v24: きょうだいの「今日、本を選ぶ人」（日替わりで順番に回す）
  const todayChooser = useMemo(() => {
    if (familyMembers.length < 2) return null;
    const now = new Date();
    const dayNumber = Math.floor(
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() /
        86400000
    );
    return familyMembers[dayNumber % familyMembers.length];
  }, [familyMembers]);

  // v24: 重複登録の警告（ISBN一致、またはタイトル一致。登録自体は止めない）
  const duplicateBooks = useMemo(() => {
    if (editingBookId) return [];
    const isbnDigits = (scannedIsbn ?? "").replace(/[^0-9]/g, "");
    const titleKey = normalizeTitle(form.title);
    if (!isbnDigits && titleKey.length < 2) return [];
    return books.filter((b) => {
      const sameIsbn =
        isbnDigits.length >= 10 &&
        (b.isbn ?? "").replace(/[^0-9]/g, "") === isbnDigits;
      const sameTitle =
        titleKey.length >= 2 && normalizeTitle(b.title) === titleKey;
      return sameIsbn || sameTitle;
    });
  }, [books, editingBookId, scannedIsbn, form.title]);

  // v24: 手放し候補（長く読まれていない本。お気に入りと借りている本は除く）
  const declutterCandidates = useMemo(() => {
    const cutoff = Date.now() - declutterDays * 86400000;
    const lastReadAt = new Map<string, number>();
    for (const log of readingLogs) {
      const t = new Date(log.read_at).getTime();
      if (!Number.isNaN(t) && t > (lastReadAt.get(log.book_id) ?? 0)) {
        lastReadAt.set(log.book_id, t);
      }
    }
    return ownedBooks
      .filter((b) => !b.borrowed && !b.favorite)
      .map((b) => ({ book: b, lastRead: lastReadAt.get(b.id) ?? null }))
      .filter(({ book, lastRead }) => {
        if (lastRead !== null) return lastRead < cutoff;
        // 記録がない本は、登録から期間が過ぎていて一度も読まれていないものだけ
        return (
          book.read_count === 0 &&
          new Date(book.created_at).getTime() < cutoff
        );
      })
      .sort((a, b) => (a.lastRead ?? 0) - (b.lastRead ?? 0));
  }, [ownedBooks, readingLogs, declutterDays]);

  const filtered = useMemo(() => {
    return books.filter((b) => {
      const matchTab =
        shelfTab === "shelf"
          ? (b.status ?? "owned") === "owned"
          : b.status === "want";
      const matchGenre = genreFilter === "すべて" || b.genre === genreFilter;
      const matchQuery = (b.title + (b.author ?? ""))
        .toLowerCase()
        .includes(query.toLowerCase());
      return matchTab && matchGenre && matchQuery;
    });
  }, [books, shelfTab, genreFilter, query]);

  const rows = chunk(filtered, 6);

  function resetForm() {
    setForm({
      title: "",
      author: "",
      genre: GENRES[0],
      cover_color: COVER_COLORS[0],
      cover_emoji: EMOJIS[0],
    });
    setPublisherInput("");
    setListPriceInput("");
    setPurchasePriceInput("");
    setStatusInput("owned");
    setBorrowedInput(false);
    setDueDateInput("");
    setScannedBadge(false);
    setScannedIsbn(null);
    setScannedCoverUrl(null);
    setScanStatus("idle");
    setAddMode("barcode");
    setTitleQuery("");
    setTitleResults([]);
    setTitleSearched(false);
    setEditingBookId(null);
  }

  function stopCameraScan() {
    controlsRef.current?.stop();
    controlsRef.current = null;
  }

  function openAddModal() {
    resetForm();
    setJustAdded(null);
    setShowAddModal(true);
  }

  function openAddModalWithMode(mode: "barcode" | "title") {
    resetForm();
    setJustAdded(null);
    setAddMode(mode);
    setShowAddModal(true);
  }

  function openEditModal(book: Book) {
    resetForm();
    setEditingBookId(book.id);
    setForm({
      title: book.title,
      author: book.author ?? "",
      genre: book.genre,
      cover_color: book.cover_color,
      cover_emoji: book.cover_emoji,
    });
    setPublisherInput(book.publisher ?? "");
    setListPriceInput(book.list_price != null ? String(book.list_price) : "");
    setPurchasePriceInput(book.purchase_price != null ? String(book.purchase_price) : "");
    setStatusInput(book.status ?? "owned");
    setBorrowedInput(book.borrowed ?? false);
    setDueDateInput(book.due_date ?? "");
    setScannedIsbn(book.isbn ?? null);
    setScannedCoverUrl(book.cover_image_url ?? null);
    setShowAddModal(true);
  }

  function closeAddModal() {
    stopCameraScan();
    setJustAdded(null);
    setShowAddModal(false);
  }

  useEffect(() => {
    return () => stopCameraScan();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("login") === "1") {
      trackEvent("login_success", { method: "magic_link" });
      params.delete("login");
      const newUrl =
        window.location.pathname +
        (params.toString() ? `?${params.toString()}` : "");
      window.history.replaceState({}, "", newUrl);
    }
  }, []);

  async function startCameraScan() {
    setScanStatus("camera");
    scanLockRef.current = false;
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const reader = new BrowserMultiFormatReader();
      if (!videoRef.current) return;
      const controls = await reader.decodeFromVideoDevice(
        undefined,
        videoRef.current,
        (result) => {
          if (result && !scanLockRef.current) {
            scanLockRef.current = true;
            handleBarcodeDetected(result.getText());
          }
        }
      );
      controlsRef.current = controls;
    } catch (err) {
      setScanStatus("camera_error");
    }
  }

  async function handleBarcodeDetected(text: string) {
    const digits = text.replace(/[^0-9]/g, "");
    const isBookBarcode =
      digits.length === 13 &&
      (digits.startsWith("978") || digits.startsWith("979"));

    if (!isBookBarcode) {
      scanLockRef.current = false;
      return;
    }

    stopCameraScan();
    setScanStatus("looking_up");

    try {
      const res = await fetch(`/api/isbn?isbn=${digits}`);
      if (!res.ok) {
        setScanStatus("not_found");
        return;
      }
      const data = await res.json();
      setForm((f) => ({
        ...f,
        title: data.title ?? f.title,
        author: data.author ?? "",
      }));
      setPublisherInput(data.publisher ?? "");
      setScannedIsbn(digits);
      setScannedCoverUrl(data.cover_image_url ?? null);
      setScanStatus("found");
      setScannedBadge(true);
      trackEvent("barcode_scanned", { success: true });
    } catch {
      setScanStatus("not_found");
    }
  }

  async function handleTitleSearch() {
    if (!titleQuery.trim()) return;
    setTitleSearching(true);
    setTitleSearched(false);
    try {
      const res = await fetch(`/api/book-search?q=${encodeURIComponent(titleQuery.trim())}`);
      const data = await res.json();
      setTitleResults(data.results ?? []);
    } catch {
      setTitleResults([]);
    } finally {
      setTitleSearching(false);
      setTitleSearched(true);
    }
  }

  function handleSelectTitleResult(result: {
    isbn: string | null;
    title: string;
    author: string | null;
    publisher: string | null;
    cover_image_url: string | null;
  }) {
    setForm((f) => ({ ...f, title: result.title, author: result.author ?? "" }));
    setPublisherInput(result.publisher ?? "");
    setScannedIsbn(result.isbn);
    setScannedCoverUrl(result.cover_image_url);
    setScannedBadge(true);
    setTitleResults([]);
  }

  function submitBook(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    const continueScan = continueScanRef.current && !editingBookId;
    continueScanRef.current = false;
    if (!continueScan) setShowAddModal(false);
    const payload: NewBookInput = {
      ...form,
      publisher: publisherInput.trim() || undefined,
      list_price: listPriceInput ? Number(listPriceInput) : null,
      purchase_price: purchasePriceInput ? Number(purchasePriceInput) : null,
      isbn: scannedIsbn,
      cover_image_url: scannedCoverUrl,
      status: statusInput,
      borrowed: statusInput === "owned" ? borrowedInput : false,
      due_date:
        statusInput === "owned" && borrowedInput && dueDateInput
          ? dueDateInput
          : null,
    };

    if (editingBookId) {
      const id = editingBookId;
      const previous = books.find((b) => b.id === id);
      optimisticPatch(id, {
        title: payload.title,
        author: payload.author || null,
        genre: payload.genre,
        cover_color: payload.cover_color,
        cover_emoji: payload.cover_emoji,
        publisher: payload.publisher ?? null,
        list_price: payload.list_price ?? null,
        purchase_price: payload.purchase_price ?? null,
        isbn: payload.isbn ?? null,
        cover_image_url: payload.cover_image_url ?? null,
        status: payload.status ?? "owned",
        borrowed: payload.borrowed ?? false,
        due_date: payload.due_date ?? null,
      });
      runAction(
        async () => {
          await updateBookDetails(id, payload);
        },
        () => {
          if (previous) optimisticPatch(id, previous);
        }
      );
    } else {
      const isFirstBook = totalBooks === 0;
      const newCount = totalBooks + 1;
      runAction(async () => {
        await addBook(payload);
      });
      // 登録した本が表示されるタブへ切り替える
      setShelfTab(payload.status === "want" ? "want" : "shelf");
      trackEvent("book_added", {
        first_book: isFirstBook,
        via_scan: !!scannedIsbn,
      });
      if (continueScan) {
        // モーダルを閉じずにフォームを空にして、次のスキャンへ進む
        setJustAdded((prev) => ({
          title: payload.title,
          count: (prev?.count ?? 0) + 1,
        }));
        resetForm();
        setTimeout(() => {
          startCameraScan();
        }, 80);
      }
      // 節目の冊数のときだけ、控えめにシェアを促す（毎回だとうるさいため）
      if (SHARE_MILESTONES.includes(newCount)) {
        setTimeout(() => {
          setMilestoneToast(newCount);
          trackEvent("share_prompt_shown", { milestone: newCount });
          setTimeout(() => setMilestoneToast((cur) => (cur === newCount ? null : cur)), 8000);
        }, 700);
      }
    }
  }

  function optimisticPatch(id: string, patch: Partial<Book>) {
    setBooks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, ...patch } : b))
    );
  }

  function addReaderChip() {
    const name = readerInput.trim();
    if (name && !readersList.includes(name)) {
      setReadersList((prev) => [...prev, name]);
    }
    setReaderInput("");
  }

  function removeReaderChip(name: string) {
    setReadersList((prev) => prev.filter((n) => n !== name));
  }

  function handleAddRead(book: Book) {
    const next = book.read_count + 1;
    const minutes = readMinutes ? Number(readMinutes) : null;
    const readAtIso = new Date(`${readDate}T12:00:00`).toISOString();
    const readers = readerInput.trim()
      ? [...readersList, readerInput.trim()]
      : readersList;
    const tempLogId = `temp-${Date.now()}`;

    optimisticPatch(book.id, { read_count: next });
    setReadingLogs((prev) => [
      ...prev,
      {
        id: tempLogId,
        book_id: book.id,
        minutes,
        reading_type: readingType,
        readers: readers.length > 0 ? readers : null,
        completed: readCompleted,
        read_at: readAtIso,
      },
    ]);

    runAction(
      async () => {
        await logRead(book.id, book.read_count, {
          minutes,
          read_at: readAtIso,
          reading_type: readingType,
          readers,
          completed: readCompleted,
        });
      },
      () => {
        optimisticPatch(book.id, { read_count: book.read_count });
        setReadingLogs((prev) => prev.filter((l) => l.id !== tempLogId));
      }
    );

    // v24: 今夜の○冊に入っている本なら、記録と連動してチェックを付ける
    if (
      tonightQueue &&
      tonightQueue.date === localDateKey() &&
      tonightQueue.bookIds.includes(book.id) &&
      !tonightQueue.doneIds.includes(book.id)
    ) {
      saveTonightQueue({
        ...tonightQueue,
        doneIds: [...tonightQueue.doneIds, book.id],
      });
    }

    setReadMinutes("");
    // 同時記録の選択は次回もそのまま使う（きょうだいで聞く家庭の手間を減らす）
    setReadersList(readers);
    try {
      window.localStorage.setItem(
        "bookhome:last-readers",
        JSON.stringify(readers)
      );
    } catch {
      // 保存できなくても記録自体には影響しない
    }
    setReaderInput("");
    setReadCompleted(true);
    setReadDate(new Date().toISOString().slice(0, 10));
  }

  function handleSetRating(book: Book, rating: number) {
    const previousRating = book.rating;
    optimisticPatch(book.id, { rating });
    runAction(
      async () => {
        await updateBook(book.id, { rating });
      },
      () => optimisticPatch(book.id, { rating: previousRating })
    );
  }

  function handleToggleFavorite(book: Book) {
    const favorite = !book.favorite;
    optimisticPatch(book.id, { favorite });
    runAction(
      async () => {
        await updateBook(book.id, { favorite });
      },
      () => optimisticPatch(book.id, { favorite: !favorite })
    );
  }

  function handleReturnBook(book: Book) {
    optimisticPatch(book.id, { borrowed: false, due_date: null });
    runAction(
      async () => {
        await updateBook(book.id, { borrowed: false, due_date: null });
      },
      () =>
        optimisticPatch(book.id, {
          borrowed: book.borrowed ?? false,
          due_date: book.due_date ?? null,
        })
    );
  }

  function handleSetBorrowed(book: Book) {
    const due = quickDueDate || null;
    optimisticPatch(book.id, { borrowed: true, due_date: due });
    runAction(
      async () => {
        await updateBook(book.id, { borrowed: true, due_date: due });
      },
      () =>
        optimisticPatch(book.id, {
          borrowed: book.borrowed ?? false,
          due_date: book.due_date ?? null,
        })
    );
    setQuickDueDate("");
  }

  function handleMoveToShelf(book: Book) {
    optimisticPatch(book.id, { status: "owned" });
    runAction(
      async () => {
        await updateBook(book.id, { status: "owned" });
      },
      () => optimisticPatch(book.id, { status: book.status ?? "want" })
    );
    setShelfTab("shelf");
  }

  function handleAddComment(bookId: string) {
    if (!newComment.trim()) return;
    const text = newComment.trim();
    setNewComment("");
    runAction(async () => {
      await addComment(bookId, text);
    });
  }

  function handleDelete(id: string) {
    const previous = books.find((b) => b.id === id);
    const previousIndex = books.findIndex((b) => b.id === id);
    setBooks((prev) => prev.filter((b) => b.id !== id));
    setSelectedId(null);
    runAction(
      async () => {
        await deleteBook(id);
      },
      () => {
        if (previous) {
          setBooks((prev) => {
            const next = [...prev];
            next.splice(previousIndex, 0, previous);
            return next;
          });
        }
      }
    );
  }

  return (
    <div className="bh-app">
      <style>{`
        .bh-app { font-family: 'M PLUS Rounded 1c', sans-serif; background: linear-gradient(180deg, #EAF4FB 0%, #F3F8FC 320px, #F3F8FC 100%); min-height: 100vh; color: #33415C; padding-bottom: 80px; }
        .bh-header { padding: 24px 20px 18px; text-align: center; position: relative; }
        .bh-toolbar { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin-bottom: 10px; }
        .bh-signout { display: flex; align-items: center; gap: 4px; background: #fff; border: none; border-radius: 999px; padding: 6px 12px; font-size: 11px; color: #7A88A3; cursor: pointer; box-shadow: 0 2px 0 rgba(51,65,92,0.06); }
        .bh-logo-row { display: flex; align-items: center; justify-content: center; gap: 10px; }
        .bh-logo-title { font-family: 'Zen Maru Gothic', sans-serif; font-weight: 900; font-size: 28px; color: #33415C; }
        .bh-tagline { margin-top: 6px; font-size: 12px; color: #7A88A3; font-weight: 500; }
        .bh-stats { display: flex; gap: 10px; max-width: 640px; margin: 16px auto 0; padding: 0 16px; flex-wrap: wrap; justify-content: center; }
        .bh-stat-chip { background: #FFFBF3; border-radius: 18px; padding: 10px 16px; box-shadow: 0 3px 0 rgba(51,65,92,0.08); display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; min-width: 92px; justify-content: center; }
        .bh-stat-num { font-family: 'Zen Maru Gothic', sans-serif; font-size: 18px; }
        .bh-level-bar-wrap { max-width: 420px; margin: 14px auto 0; padding: 0 20px; }
        .bh-level-label { font-size: 12px; font-weight: 700; color: #7A88A3; margin-bottom: 4px; display: flex; justify-content: space-between; }
        .bh-level-track { height: 10px; background: #E3ECF3; border-radius: 999px; overflow: hidden; }
        .bh-level-fill { height: 100%; background: linear-gradient(90deg, #FFC94A, #FF8FA0); border-radius: 999px; transition: width 0.5s ease; }
        .bh-controls { max-width: 900px; margin: 24px auto 8px; padding: 0 20px; display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
        .bh-nudge { max-width: 900px; margin: 0 auto; padding: 0 20px; }
        .bh-nudge-inner { background: #FFF4E5; border-radius: 14px; padding: 10px 16px; font-size: 12px; color: #9A7B3F; text-align: center; }
        .bh-error-toast { position: fixed; bottom: 90px; left: 50%; transform: translateX(-50%); background: #33415C; color: #fff; padding: 12px 20px; border-radius: 999px; font-size: 13px; font-weight: 700; box-shadow: 0 6px 16px rgba(0,0,0,0.2); z-index: 100; max-width: 90vw; text-align: center; }
        .bh-milestone-toast { position: fixed; bottom: 90px; left: 50%; transform: translateX(-50%); background: #FF8FA0; color: #fff; padding: 10px 10px 10px 18px; border-radius: 999px; font-size: 13px; font-weight: 700; box-shadow: 0 6px 16px rgba(255,143,160,0.4); z-index: 100; max-width: 92vw; display: flex; align-items: center; gap: 10px; }
        .bh-milestone-toast button { background: #fff; color: #FF8FA0; border: none; border-radius: 999px; padding: 7px 14px; font-weight: 900; font-size: 12px; cursor: pointer; white-space: nowrap; }
        .bh-milestone-toast .bh-milestone-close { background: transparent; color: #fff; opacity: 0.8; padding: 4px; font-size: 14px; }
        .bh-search { display: flex; align-items: center; gap: 8px; background: #fff; border-radius: 14px; padding: 8px 14px; box-shadow: 0 2px 0 rgba(51,65,92,0.06); flex: 1; min-width: 160px; }
        .bh-search input { border: none; outline: none; font-family: inherit; font-size: 14px; width: 100%; background: transparent; color: #33415C; }
        .bh-genre-chips { display: flex; gap: 6px; flex-wrap: wrap; }
        .bh-chip { border: none; background: #fff; padding: 7px 14px; border-radius: 999px; font-size: 12px; font-weight: 700; color: #7A88A3; cursor: pointer; box-shadow: 0 2px 0 rgba(51,65,92,0.06); }
        .bh-chip.active { background: #33415C; color: #fff; }
        .bh-shelf-area { max-width: 900px; margin: 20px auto 0; padding: 0 20px; }
        .bh-shelf-row { position: relative; margin-bottom: 44px; }
        .bh-spines { display: flex; align-items: flex-end; gap: 3px; min-height: 150px; padding: 10px 6px 0; flex-wrap: wrap; }
        .bh-plank { height: 16px; background: linear-gradient(180deg, #C98A54 0%, #A66A3D 100%); border-radius: 4px; box-shadow: 0 6px 0 rgba(0,0,0,0.08), 0 8px 10px rgba(166,106,61,0.25); margin-top: -4px; }
        .bh-spine { border: none; cursor: pointer; border-radius: 6px 6px 3px 3px; height: 148px; width: 46px; display: flex; align-items: flex-start; justify-content: center; padding: 10px 4px; box-shadow: inset -3px 0 0 rgba(0,0,0,0.08), 0 3px 4px rgba(0,0,0,0.12); position: relative; transition: transform 0.15s ease; }
        .bh-spine:hover { transform: translateY(-6px); }
        .bh-spine-text { writing-mode: vertical-rl; font-family: 'Zen Maru Gothic', sans-serif; font-weight: 700; font-size: 12px; color: rgba(0,0,0,0.65); max-height: 128px; overflow: hidden; white-space: nowrap; }
        .bh-spine-fav { position: absolute; top: 4px; right: 2px; font-size: 11px; }
        .bh-empty { text-align: center; padding: 60px 20px; color: #7A88A3; }
        .bh-empty-title { font-family: 'Zen Maru Gothic', sans-serif; font-weight: 700; font-size: 16px; color: #33415C; margin-top: 10px; }
        .bh-onboard { background: #FFFBF3; border-radius: 24px; padding: 28px 22px 24px; box-shadow: 0 4px 0 rgba(51,65,92,0.08); text-align: center; max-width: 640px; margin: 0 auto; }
        .bh-onboard-title { font-family: 'Zen Maru Gothic', sans-serif; font-weight: 900; font-size: 21px; color: #33415C; }
        .bh-onboard-sub { margin-top: 8px; font-size: 13px; color: #7A88A3; line-height: 1.7; }
        .bh-sample-shelf { max-width: 420px; margin: 20px auto 0; }
        .bh-sample-spines { display: flex; align-items: flex-end; justify-content: center; gap: 3px; padding: 0 6px; }
        .bh-sample-spine { border-radius: 6px 6px 3px 3px; display: flex; align-items: flex-start; justify-content: center; padding: 10px 4px; box-shadow: inset -3px 0 0 rgba(0,0,0,0.08), 0 3px 4px rgba(0,0,0,0.12); opacity: 0.92; }
        .bh-sample-caption { margin-top: 10px; font-size: 11px; color: #B0BBCC; font-weight: 700; }
        .bh-onboard-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; max-width: 480px; margin: 20px auto 0; }
        .bh-onboard-step { background: #EAF4FB; border-radius: 14px; padding: 12px 6px 10px; font-size: 12px; font-weight: 700; color: #33415C; line-height: 1.5; }
        .bh-onboard-step-num { display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; margin: 0 auto 6px; border-radius: 50%; background: #7FB8E0; color: #fff; font-family: 'Zen Maru Gothic', sans-serif; font-weight: 900; font-size: 12px; }
        .bh-onboard-cta { margin-top: 22px; background: #FF8FA0; color: #fff; border: none; border-radius: 999px; padding: 16px 30px; font-family: 'Zen Maru Gothic', sans-serif; font-weight: 900; font-size: 16px; display: inline-flex; align-items: center; gap: 8px; box-shadow: 0 6px 0 #E06B7D, 0 8px 16px rgba(255,143,160,0.4); cursor: pointer; max-width: 100%; }
        .bh-onboard-cta:active { transform: translateY(4px); box-shadow: 0 2px 0 #E06B7D; }
        .bh-onboard-sub-cta { margin-top: 14px; background: none; border: none; color: #5C93BD; font-family: inherit; font-weight: 700; font-size: 13px; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
        .bh-onboard-note { margin-top: 10px; font-size: 11px; color: #B0BBCC; line-height: 1.6; }
        .bh-classic { margin-top: 24px; text-align: left; }
        .bh-classic-title { font-family: 'Zen Maru Gothic', sans-serif; font-weight: 900; font-size: 15px; color: #33415C; text-align: center; }
        .bh-classic-sub { margin-top: 6px; font-size: 12px; color: #7A88A3; line-height: 1.6; text-align: center; }
        .bh-classic-grid { margin-top: 14px; display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
        .bh-classic-card { display: flex; align-items: center; gap: 10px; background: #fff; border: 2px solid #EEF2F8; border-radius: 16px; padding: 10px; cursor: pointer; text-align: left; font-family: inherit; width: 100%; }
        .bh-classic-card:active { transform: scale(0.98); }
        .bh-classic-card:disabled { opacity: 0.55; cursor: default; }
        .bh-classic-cover { flex: 0 0 auto; width: 44px; height: 56px; border-radius: 6px; object-fit: cover; background: #EEF2F8; }
        .bh-classic-spine { flex: 0 0 auto; width: 44px; height: 56px; border-radius: 6px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 18px; }
        .bh-classic-book-title { font-size: 13px; font-weight: 800; color: #33415C; line-height: 1.4; }
        .bh-classic-book-author { margin-top: 2px; font-size: 11px; color: #7A88A3; line-height: 1.4; }
        @media (max-width: 420px) { .bh-classic-grid { grid-template-columns: 1fr; } }
        .bh-first-record-guide { background: #E8F7EC; border-radius: 14px; padding: 12px 16px; font-size: 12px; color: #3F6B4C; text-align: center; line-height: 1.7; margin-bottom: 16px; }
        .bh-tonight { max-width: 900px; margin: 16px auto 0; padding: 0 20px; }
        .bh-tonight-inner { background: #2E3A5C; color: #F3F0FF; border-radius: 18px; padding: 16px 18px; box-shadow: 0 4px 0 rgba(51,65,92,0.18); }
        .bh-tonight-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
        .bh-tonight-title { font-family: 'Zen Maru Gothic', sans-serif; font-weight: 900; font-size: 16px; }
        .bh-tonight-remaining { background: #FFC94A; color: #5C4300; font-weight: 900; font-size: 12px; padding: 4px 12px; border-radius: 999px; }
        .bh-tonight-chooser { margin-top: 8px; font-size: 12px; color: #C9D4F2; font-weight: 700; }
        .bh-tonight-sub { margin-top: 6px; font-size: 12px; color: #C9D4F2; line-height: 1.7; }
        .bh-tonight-list { margin-top: 12px; display: flex; flex-direction: column; gap: 6px; }
        .bh-tonight-item { display: flex; align-items: center; gap: 10px; background: rgba(255,255,255,0.08); border-radius: 12px; padding: 8px 12px; }
        .bh-tonight-check { flex-shrink: 0; width: 28px; height: 28px; border-radius: 50%; border: 2px solid #8FA3CC; background: transparent; color: #fff; font-size: 14px; font-weight: 900; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; }
        .bh-tonight-check.done { background: #7EC98C; border-color: #7EC98C; }
        .bh-tonight-book-title { flex: 1; text-align: left; background: none; border: none; color: inherit; font-family: inherit; font-size: 14px; font-weight: 700; cursor: pointer; padding: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .bh-tonight-book-title.done { opacity: 0.55; text-decoration: line-through; }
        .bh-tonight-actions { margin-top: 12px; display: flex; gap: 8px; flex-wrap: wrap; }
        .bh-tonight-btn { background: #FFC94A; color: #5C4300; border: none; border-radius: 999px; padding: 9px 18px; font-family: inherit; font-weight: 900; font-size: 13px; cursor: pointer; }
        .bh-tonight-btn-sub { background: transparent; color: #C9D4F2; border: 1px solid #5A6B94; border-radius: 999px; padding: 8px 14px; font-family: inherit; font-weight: 700; font-size: 12px; cursor: pointer; }
        .bh-duplicate-warn { background: #FFF4E5; color: #9A7B3F; border-radius: 12px; padding: 10px 14px; font-size: 12px; line-height: 1.7; margin-bottom: 12px; }
        .bh-reread-note { margin-top: 8px; background: #FFF4E5; color: #9A7B3F; border-radius: 12px; padding: 10px 14px; font-size: 12px; line-height: 1.7; font-weight: 700; }
        .bh-declutter { max-width: 900px; margin: 28px auto 0; padding: 0 20px; }
        .bh-declutter-toggle { background: #fff; border: none; border-radius: 999px; padding: 10px 18px; font-family: inherit; font-weight: 700; font-size: 13px; color: #7A88A3; cursor: pointer; box-shadow: 0 2px 0 rgba(51,65,92,0.06); }
        .bh-declutter-inner { margin-top: 12px; background: #FFFBF3; border-radius: 18px; padding: 16px 18px; box-shadow: 0 3px 0 rgba(51,65,92,0.08); }
        .bh-declutter-item { display: flex; align-items: center; gap: 10px; width: 100%; background: #fff; border: none; border-radius: 12px; padding: 10px 14px; margin-top: 6px; cursor: pointer; font-family: inherit; text-align: left; box-sizing: border-box; }
        .bh-picker-item { display: flex; align-items: center; gap: 10px; width: 100%; background: #fff; border: 2px solid #E3ECF3; border-radius: 12px; padding: 10px 14px; cursor: pointer; font-family: inherit; text-align: left; box-sizing: border-box; }
        .bh-picker-item.selected { border-color: #FFC94A; background: #FFF9EA; }
        .bh-picker-order { flex-shrink: 0; width: 26px; height: 26px; border-radius: 50%; background: #EAF4FB; color: #7A88A3; font-weight: 900; font-size: 12px; display: flex; align-items: center; justify-content: center; }
        .bh-picker-item.selected .bh-picker-order { background: #FFC94A; color: #5C4300; }
        .bh-fab { position: fixed; bottom: 22px; right: 22px; background: #FF8FA0; color: #fff; border: none; border-radius: 999px; padding: 14px 22px; font-family: 'Zen Maru Gothic', sans-serif; font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 6px; box-shadow: 0 6px 0 #E06B7D, 0 8px 16px rgba(255,143,160,0.4); cursor: pointer; }
        .bh-fab:active { transform: translateY(4px); box-shadow: 0 2px 0 #E06B7D; }
        .bh-modal-backdrop { position: fixed; inset: 0; background: rgba(51,65,92,0.35); display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 50; }
        .bh-modal { background: #FFFBF3; border-radius: 24px; max-width: 440px; width: 100%; max-height: 88vh; overflow-y: auto; padding: 22px; position: relative; box-shadow: 0 20px 40px rgba(0,0,0,0.2); }
        .bh-modal-close { position: absolute; top: 16px; right: 16px; background: #EAF4FB; border: none; border-radius: 999px; width: 30px; height: 30px; display: flex; align-items: center; justify-content: center; cursor: pointer; color: #33415C; }
        .bh-modal-title { font-family: 'Zen Maru Gothic', sans-serif; font-weight: 900; font-size: 19px; margin-bottom: 14px; display: flex; align-items: center; gap: 8px; }
        .bh-scan-box { border: 2px dashed #B9CBDD; border-radius: 16px; padding: 28px 16px; text-align: center; margin-bottom: 14px; }
        .bh-tabbar { display: flex; gap: 6px; margin-bottom: 14px; background: #EAF4FB; padding: 4px; border-radius: 14px; }
        .bh-tab { flex: 1; border: none; background: transparent; padding: 9px 8px; border-radius: 10px; font-family: inherit; font-weight: 700; font-size: 13px; color: #7A88A3; cursor: pointer; }
        .bh-tab.active { background: #fff; color: #33415C; box-shadow: 0 2px 0 rgba(51,65,92,0.08); }
        .bh-scan-btn { margin-top: 12px; background: #7FB8E0; color: #fff; border: none; border-radius: 12px; padding: 10px 20px; font-weight: 700; font-family: inherit; font-size: 13px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 4px 0 #5C93BD; }
        .bh-scan-pulse { width: 46px; height: 46px; border-radius: 50%; background: #7FB8E0; margin: 0 auto; animation: bh-pulse 0.9s ease-in-out infinite; }
        @keyframes bh-pulse { 0%, 100% { transform: scale(0.9); opacity: 0.7; } 50% { transform: scale(1.2); opacity: 1; } }
        .bh-field { margin-bottom: 12px; }
        .bh-field label { display: block; font-size: 12px; font-weight: 700; color: #7A88A3; margin-bottom: 5px; }
        .bh-field input, .bh-field select { width: 100%; border: 2px solid #E3ECF3; border-radius: 10px; padding: 9px 12px; font-family: inherit; font-size: 14px; color: #33415C; outline: none; box-sizing: border-box; }
        .bh-swatches { display: flex; gap: 8px; flex-wrap: wrap; }
        .bh-swatch { width: 28px; height: 28px; border-radius: 50%; border: 3px solid transparent; cursor: pointer; }
        .bh-swatch.selected { border-color: #33415C; }
        .bh-emoji-row { display: flex; gap: 6px; flex-wrap: wrap; }
        .bh-emoji-btn { font-size: 18px; background: #EAF4FB; border: 2px solid transparent; border-radius: 8px; padding: 4px 7px; cursor: pointer; }
        .bh-emoji-btn.selected { border-color: #33415C; }
        .bh-scanned-badge { display: inline-flex; align-items: center; gap: 4px; background: #E8F7EC; color: #3F9457; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; margin-bottom: 10px; }
        .bh-submit-btn { width: 100%; background: #33415C; color: #fff; border: none; border-radius: 12px; padding: 12px; font-family: 'Zen Maru Gothic', sans-serif; font-weight: 700; font-size: 14px; cursor: pointer; margin-top: 6px; }
        .bh-detail-cover { width: 88px; height: 88px; border-radius: 18px; display: flex; align-items: center; justify-content: center; font-size: 38px; margin: 0 auto 12px; box-shadow: 0 6px 14px rgba(0,0,0,0.15); }
        .bh-detail-title { font-family: 'Zen Maru Gothic', sans-serif; font-weight: 900; font-size: 18px; text-align: center; }
        .bh-detail-author { text-align: center; font-size: 13px; color: #7A88A3; margin-top: 4px; }
        .bh-genre-tag { display: block; text-align: center; margin: 8px auto 14px; font-size: 11px; font-weight: 700; color: #33415C; background: #EAF4FB; border-radius: 999px; padding: 3px 12px; width: fit-content; }
        .bh-affiliate-wrap { text-align: center; margin-bottom: 16px; }
        .bh-affiliate-btn { display: inline-flex; align-items: center; gap: 6px; background: #fff; border: 2px solid #FFC94A; color: #33415C; text-decoration: none; font-weight: 700; font-size: 13px; padding: 8px 16px; border-radius: 999px; }
        .bh-pr-badge { background: #FFC94A; color: #7A5A00; font-size: 9px; font-weight: 900; padding: 1px 6px; border-radius: 999px; }
        .bh-affiliate-note { font-size: 10px; color: #B0BBCC; margin-top: 6px; }
        .bh-row-actions { display: flex; justify-content: center; gap: 14px; margin-bottom: 16px; }
        .bh-icon-btn { background: #fff; border: none; border-radius: 999px; width: 42px; height: 42px; display: flex; align-items: center; justify-content: center; cursor: pointer; box-shadow: 0 3px 0 rgba(51,65,92,0.08); color: #B9CBDD; }
        .bh-icon-btn.on { color: #FF8FA0; }
        .bh-stars { display: flex; justify-content: center; gap: 4px; margin-bottom: 16px; }
        .bh-read-section { background: #EAF4FB; border-radius: 14px; padding: 12px 14px; margin-bottom: 16px; }
        .bh-read-type-row { display: flex; gap: 6px; justify-content: center; margin: 10px 0 8px; }
        .bh-type-btn { border: none; background: #fff; padding: 7px 14px; border-radius: 999px; font-size: 12px; font-weight: 700; color: #7A88A3; cursor: pointer; }
        .bh-type-btn.active { background: #7FB8E0; color: #fff; }
        .bh-read-row { display: flex; gap: 6px; justify-content: center; align-items: center; flex-wrap: wrap; margin-top: 8px; }
        .bh-read-date-input { border: 2px solid #E3ECF3; border-radius: 10px; padding: 6px 10px; font-family: inherit; font-size: 12px; outline: none; }
        .bh-readers-row { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; margin-top: 8px; }
        .bh-reader-chip { background: #fff; border-radius: 999px; padding: 4px 10px; font-size: 11px; font-weight: 700; color: #33415C; display: inline-flex; align-items: center; gap: 4px; }
        .bh-reader-chip button { border: none; background: none; color: #B0BBCC; cursor: pointer; font-size: 12px; line-height: 1; padding: 0; }
        .bh-reader-input { border: 2px solid #E3ECF3; border-radius: 10px; padding: 6px 10px; font-family: inherit; font-size: 12px; outline: none; width: 110px; }
        .bh-completed-row { display: flex; align-items: center; justify-content: center; gap: 6px; margin-top: 8px; font-size: 12px; color: #33415C; font-weight: 700; }
        .bh-log-history { margin: 4px 0 16px; }
        .bh-log-item { display: flex; align-items: center; gap: 8px; background: #fff; border-radius: 10px; padding: 8px 12px; font-size: 12px; margin-bottom: 6px; color: #33415C; }
        .bh-log-badge { font-size: 10px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #EAF4FB; color: #33415C; flex-shrink: 0; }
        .bh-log-date { color: #7A88A3; font-size: 11px; flex-shrink: 0; }
        .bh-log-readers { color: #7A88A3; font-size: 11px; }
        .bh-comments-title { font-size: 12px; font-weight: 700; color: #7A88A3; margin-bottom: 8px; }
        .bh-read-count { font-family: 'Zen Maru Gothic', sans-serif; font-weight: 900; font-size: 22px; color: #33415C; }
        .bh-read-btn { margin-top: 8px; background: #7EC98C; color: #fff; border: none; border-radius: 10px; padding: 8px 16px; font-weight: 700; font-family: inherit; font-size: 13px; cursor: pointer; box-shadow: 0 3px 0 #58A466; }
        .bh-comments-title { font-size: 12px; font-weight: 700; color: #7A88A3; margin-bottom: 8px; }
        .bh-comment { background: #fff; border-radius: 10px; padding: 8px 12px; font-size: 13px; margin-bottom: 6px; }
        .bh-comment-date { font-size: 10px; color: #B0BBCC; margin-top: 2px; }
        .bh-comment-add { display: flex; gap: 6px; margin-top: 8px; }
        .bh-comment-add input { flex: 1; border: 2px solid #E3ECF3; border-radius: 10px; padding: 8px 12px; font-family: inherit; font-size: 13px; outline: none; }
        .bh-comment-add button { background: #33415C; color: #fff; border: none; border-radius: 10px; padding: 0 14px; cursor: pointer; font-weight: 700; }
        .bh-delete-row { text-align: center; margin-top: 16px; }
        .bh-delete-link { background: none; border: none; color: #D98A8A; font-size: 12px; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; font-family: inherit; }
      `}</style>

      <div className="bh-header">
        <div className="bh-toolbar">
          <button className="bh-signout" onClick={() => setShowStats(true)}>
            <BarChart3 size={12} /> 統計
          </button>
          <button className="bh-signout" onClick={() => setShowShare(true)}>
            <Share2 size={12} /> シェア
          </button>
          <button className="bh-signout" onClick={() => setShowFamily(true)}>
            <Users size={12} /> 家族
          </button>
          <button
            className="bh-signout"
            title={userEmail}
            onClick={() => {
              if (window.confirm("ログアウトしますか？次にログインするには、もう一度メールでの認証が必要です。")) {
                startTransition(async () => await signOut());
              }
            }}
          >
            <LogOut size={12} /> ログアウト
          </button>
        </div>
        <div className="bh-logo-row">
          <svg width="32" height="32" viewBox="0 0 64 64" fill="none">
            <path d="M32 10L54 20V52C54 52 44 46 32 46C20 46 10 52 10 52V20L32 10Z" fill="#FFC94A" stroke="#33415C" strokeWidth="3" strokeLinejoin="round"/>
            <path d="M32 10V46" stroke="#33415C" strokeWidth="3"/>
          </svg>
          <span className="bh-logo-title">ブックホーム</span>
        </div>
        <div className="bh-tagline">家族みんなでも、こども専用でも。</div>

        <div className="bh-level-bar-wrap">
          <div className="bh-level-label">
            <span>としょかん Lv.{level}（{levelInfo.title}）</span>
            <span>{totalReads} さつ よんだ</span>
          </div>
          <div className="bh-level-track">
            <div className="bh-level-fill" style={{ width: `${levelProgress}%` }} />
          </div>
        </div>

        <div className="bh-stats">
          <div className="bh-stat-chip"><span className="bh-stat-num">{totalBooks}</span>さつ蔵書</div>
          <div className="bh-stat-chip"><span className="bh-stat-num">{totalReads}</span>回よんだ</div>
          <div className="bh-stat-chip"><span className="bh-stat-num">{totalFavorites}</span>おきにいり</div>
          <div className="bh-stat-chip"><span className="bh-stat-num">{wantBooks.length}</span>読みたい</div>
        </div>
      </div>

      {books.length > 0 && !hasReadToday && !hasNoReadingRecord && (
        <div className="bh-nudge">
          <div className="bh-nudge-inner">
            📖 きょうはまだ記録がありません。1冊読んで記録をつけてみませんか？
          </div>
        </div>
      )}

      {borrowedBooks.length > 0 && (
        <div className="bh-nudge" style={{ marginTop: 8 }}>
          <div className="bh-nudge-inner" style={{ background: "#EAF4FB", color: "#33415C", textAlign: "left" }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>
              📚 図書館で借りている本（{borrowedBooks.length}冊）
            </div>
            {(() => {
              const urgentCount = borrowedBooks.filter(
                (b) => b.due_date && daysUntil(b.due_date) <= 3
              ).length;
              return urgentCount > 0 ? (
                <div style={{ fontWeight: 700, color: "#D9534F", marginBottom: 4 }}>
                  ⏰ 返却日が3日以内・過ぎている本が{urgentCount}冊あります
                </div>
              ) : null;
            })()}
            {borrowedBooks.map((b) => {
              const label = dueLabel(b);
              const urgent = b.due_date ? daysUntil(b.due_date) <= 3 : false;
              return (
                <div key={b.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "2px 6px", borderRadius: 8, background: urgent ? "#FFF1F1" : "transparent" }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>『{b.title}』</span>
                  <span style={{ flexShrink: 0, fontWeight: 700, color: urgent ? "#D9534F" : "#33415C" }}>
                    {b.due_date ? `返却日 ${formatDueDate(b.due_date)}` : "返却日 未設定"}
                    {label ? `（${label}）` : ""}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {totalBooks > 0 && (
        <div className="bh-tonight">
          <div className="bh-tonight-inner">
            <div className="bh-tonight-head">
              <span className="bh-tonight-title">
                🌙 今夜の{tonightBooks.length > 0 ? `${tonightBooks.length}冊` : "○冊"}
              </span>
              {tonightBooks.length > 0 &&
                (tonightRemaining > 0 ? (
                  <span className="bh-tonight-remaining">あと{tonightRemaining}冊</span>
                ) : (
                  <span className="bh-tonight-remaining">おしまい🌙</span>
                ))}
            </div>
            {todayChooser && (
              <div className="bh-tonight-chooser">
                🎲 今日、本を選ぶ人は {todayChooser.emoji} {todayChooser.name} さん
              </div>
            )}
            {tonightBooks.length === 0 ? (
              <>
                <div className="bh-tonight-sub">
                  寝る前に読む本を、先に選んで並べておけます。
                  「あと◯冊」で終わりが見えるので、終わりの約束がしやすくなります。
                </div>
                <div className="bh-tonight-actions">
                  <button
                    type="button"
                    className="bh-tonight-btn"
                    onClick={() => {
                      setPickerSelection([]);
                      setPickerQuery("");
                      setShowTonightPicker(true);
                    }}
                  >
                    今夜読む本を選ぶ
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="bh-tonight-list">
                  {tonightBooks.map((b) => {
                    const done = tonightQueue?.doneIds.includes(b.id) ?? false;
                    return (
                      <div className="bh-tonight-item" key={b.id}>
                        <button
                          type="button"
                          className={`bh-tonight-check ${done ? "done" : ""}`}
                          aria-label={done ? "読んだチェックを外す" : "読んだらチェック"}
                          onClick={() => {
                            if (!tonightQueue) return;
                            saveTonightQueue({
                              ...tonightQueue,
                              doneIds: done
                                ? tonightQueue.doneIds.filter((id) => id !== b.id)
                                : [...tonightQueue.doneIds, b.id],
                            });
                          }}
                        >
                          {done ? "✓" : ""}
                        </button>
                        <button
                          type="button"
                          className={`bh-tonight-book-title ${done ? "done" : ""}`}
                          onClick={() => setSelectedId(b.id)}
                        >
                          {b.cover_emoji} 『{b.title}』
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="bh-tonight-sub">
                  {tonightRemaining > 0
                    ? "タイトルをタップして記録すると、自動でチェックが付きます。"
                    : "今夜の分は全部読めました。おやすみなさい🌙"}
                </div>
                <div className="bh-tonight-actions">
                  <button
                    type="button"
                    className="bh-tonight-btn-sub"
                    onClick={() => {
                      setPickerSelection(tonightQueue?.bookIds ?? []);
                      setPickerQuery("");
                      setShowTonightPicker(true);
                    }}
                  >
                    選び直す
                  </button>
                  <button
                    type="button"
                    className="bh-tonight-btn-sub"
                    onClick={() => saveTonightQueue(null)}
                  >
                    クリア
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {!isBrandNew && (
      <>
      <div style={{ maxWidth: 900, margin: "20px auto 0", padding: "0 20px" }}>
        <div className="bh-tabbar" style={{ maxWidth: 380, marginBottom: 0 }}>
          <button type="button" className={`bh-tab ${shelfTab === "shelf" ? "active" : ""}`} onClick={() => setShelfTab("shelf")}>
            📚 本棚（{totalBooks}）
          </button>
          <button type="button" className={`bh-tab ${shelfTab === "want" ? "active" : ""}`} onClick={() => setShelfTab("want")}>
            💭 読みたい本（{wantBooks.length}）
          </button>
        </div>
      </div>

      <div className="bh-controls">
        <div className="bh-search">
          <Search size={16} color="#B0BBCC" />
          <input placeholder="タイトル・作者でさがす" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="bh-genre-chips">
          {["すべて", ...GENRES].map((g) => (
            <button key={g} className={`bh-chip ${genreFilter === g ? "active" : ""}`} onClick={() => setGenreFilter(g)}>
              {g}
            </button>
          ))}
        </div>
      </div>
      </>
      )}

      <div className="bh-shelf-area">
        {shelfTab === "shelf" && hasNoReadingRecord && (
          <div className="bh-first-record-guide">
            🌱 <strong>読んだら、記録してみよう</strong>
            <br />
            本の背表紙をタップして「この内容で記録する +1」を押すだけです。
            あとからまとめてでも大丈夫です。
          </div>
        )}
        {shelfTab === "shelf" && totalBooks === 0 ? (
          <div className="bh-onboard">
            <div className="bh-onboard-title">最初の1冊を登録しよう 📚</div>
            <div className="bh-onboard-sub">
              おうちにある本があったら、タップで登録できます。
              <br />
              あなたの家の本棚が、スマホの中にできあがります。
            </div>

            <div className="bh-sample-shelf" aria-hidden="true">
              <div className="bh-sample-spines">
                {SAMPLE_SPINES.map((spine) => (
                  <div
                    key={spine.title}
                    className="bh-sample-spine"
                    style={{ background: spine.color, height: spine.height, width: spine.width }}
                  >
                    <span className="bh-spine-text">{spine.title}</span>
                  </div>
                ))}
              </div>
              <div className="bh-plank" />
              <div className="bh-sample-caption">こんな本棚になります（見本）</div>
            </div>

            <div className="bh-onboard-steps">
              <div className="bh-onboard-step">
                <span className="bh-onboard-step-num">1</span>
                バーコードを
                <br />
                ピッと読む
              </div>
              <div className="bh-onboard-step">
                <span className="bh-onboard-step-num">2</span>
                本棚に
                <br />
                並ぶ
              </div>
              <div className="bh-onboard-step">
                <span className="bh-onboard-step-num">3</span>
                読んだら
                <br />
                記録する
              </div>
            </div>

            <div className="bh-classic">
              <div className="bh-classic-title">定番絵本から選ぶ</div>
              <div className="bh-classic-sub">
                おうちにある本があったら、タップで登録できます。
                まずは1冊だけで大丈夫です。
              </div>
              <div className="bh-classic-grid">
                {CLASSIC_BOOKS.map((book) => (
                  <button
                    key={book.isbn}
                    type="button"
                    className="bh-classic-card"
                    disabled={addingClassicIsbn !== null}
                    onClick={() => addClassicBook(book)}
                  >
                    {book.cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        className="bh-classic-cover"
                        src={book.cover}
                        alt=""
                        loading="lazy"
                      />
                    ) : (
                      <span
                        className="bh-classic-spine"
                        style={{ background: book.color }}
                        aria-hidden="true"
                      >
                        {book.emoji}
                      </span>
                    )}
                    <span>
                      <span className="bh-classic-book-title">{book.title}</span>
                      <span className="bh-classic-book-author" style={{ display: "block" }}>
                        {book.author}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="bh-onboard-cta"
              onClick={() => openAddModalWithMode("barcode")}
            >
              <ScanLine size={20} /> バーコードで最初の1冊を登録
            </button>
            <div>
              <button
                type="button"
                className="bh-onboard-sub-cta"
                onClick={() => openAddModalWithMode("title")}
              >
                🔍 バーコードがない本は、タイトルで検索して登録
              </button>
            </div>
            <div className="bh-onboard-note">
              カメラが使えない場合も、タイトル検索や手入力で登録できます。
              まずは1冊だけで大丈夫です。
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bh-empty">
            <div style={{ fontSize: 44 }}>{shelfTab === "shelf" ? "🦉📚" : "💭📚"}</div>
            <div className="bh-empty-title">
              {shelfTab === "want" && wantBooks.length === 0
                ? "読みたい本はまだありません"
                : "見つかりませんでした"}
            </div>
            <div>
              {shelfTab === "want" && wantBooks.length === 0
                ? "「ほんをふやす」から、気になる本を読みたい本に登録できます"
                : "検索の言葉やジャンルを変えてみてください"}
            </div>
          </div>
        ) : (
          rows.map((row, ri) => (
            <div className="bh-shelf-row" key={ri}>
              <div className="bh-spines">
                {row.map((b) => (
                  <button
                    key={b.id}
                    className="bh-spine"
                    style={{ background: b.cover_color }}
                    onClick={() => setSelectedId(b.id)}
                    title={b.title}
                  >
                    {b.favorite && <span className="bh-spine-fav">❤️</span>}
                    {b.status === "want" && (
                      <span className="bh-spine-fav" style={{ top: "auto", bottom: 4 }}>💭</span>
                    )}
                    {b.borrowed && (
                      <span className="bh-spine-fav" style={{ top: "auto", bottom: 4, right: "auto", left: 4 }}>📚</span>
                    )}
                    <span className="bh-spine-text">{b.title}</span>
                  </button>
                ))}
              </div>
              <div className="bh-plank" />
            </div>
          ))
        )}
      </div>

      {shelfTab === "shelf" && totalBooks > 0 && (
        <div className="bh-declutter">
          <button
            type="button"
            className="bh-declutter-toggle"
            onClick={() => setShowDeclutter((v) => !v)}
          >
            🧺 本棚の見直し（しばらく読んでいない本）
            {declutterCandidates.length > 0 ? ` ${declutterCandidates.length}冊` : ""}{" "}
            {showDeclutter ? "▲" : "▼"}
          </button>
          {showDeclutter && (
            <div className="bh-declutter-inner">
              <div style={{ fontSize: 12, color: "#7A88A3", lineHeight: 1.7 }}>
                しばらく読んでいない本の一覧です。手放す・譲る・しまっておく、どれもOK。
                本棚の見直しの参考にどうぞ（お気に入りと、借りている本は除いています）。
              </div>
              <div className="bh-genre-chips" style={{ marginTop: 10 }}>
                {[
                  { days: 90, label: "3か月" },
                  { days: 180, label: "6か月" },
                  { days: 365, label: "1年" },
                ].map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    className={`bh-chip ${declutterDays === opt.days ? "active" : ""}`}
                    onClick={() => setDeclutterDays(opt.days)}
                  >
                    {opt.label}以上
                  </button>
                ))}
              </div>
              {declutterCandidates.length === 0 ? (
                <div style={{ fontSize: 13, color: "#7A88A3", marginTop: 14 }}>
                  この期間で当てはまる本はありませんでした。
                </div>
              ) : (
                declutterCandidates.map(({ book, lastRead }) => (
                  <button
                    key={book.id}
                    type="button"
                    className="bh-declutter-item"
                    onClick={() => setSelectedId(book.id)}
                  >
                    <span style={{ fontSize: 18 }}>{book.cover_emoji}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontWeight: 700, fontSize: 13, color: "#33415C", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        『{book.title}』
                      </span>
                      <span style={{ display: "block", fontSize: 11, color: "#7A88A3", marginTop: 2 }}>
                        {lastRead
                          ? `最後に読んだ日 ${localDateKey(new Date(lastRead)).replace(/-/g, "/")}`
                          : "まだ記録がありません"}
                        {" ／ "}これまでに{book.read_count}回
                      </span>
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {!isBrandNew && <RecommendedBooks />}

      {!(shelfTab === "shelf" && totalBooks === 0) && (
        <button className="bh-fab" onClick={openAddModal}>
          <Plus size={18} /> ほんをふやす
        </button>
      )}

      {showAddModal && (
        <div className="bh-modal-backdrop" onClick={closeAddModal}>
          <div className="bh-modal" onClick={(e) => e.stopPropagation()}>
            <button className="bh-modal-close" onClick={closeAddModal}><X size={16} /></button>
            <div className="bh-modal-title">
              <Sparkles size={18} color="#FFC94A" /> {editingBookId ? "本を編集する" : "本を登録する"}
            </div>

            {justAdded && (
              <div style={{ background: "#E7F6EC", color: "#2E7D4F", borderRadius: 12, padding: "10px 14px", fontSize: 13, fontWeight: 700, marginBottom: 12 }}>
                ✅ 『{justAdded.title}』を登録しました（続けて{justAdded.count}冊目）
                <div style={{ fontWeight: 400, fontSize: 12, marginTop: 2 }}>
                  次の本のバーコードを映してください。終わるときは右上の×で閉じます。
                </div>
              </div>
            )}

            {!editingBookId && (
              <>
                <div className="bh-tabbar">
                  <button type="button" className={`bh-tab ${addMode === "barcode" ? "active" : ""}`} onClick={() => setAddMode("barcode")}>
                    📷 バーコード
                  </button>
                  <button type="button" className={`bh-tab ${addMode === "title" ? "active" : ""}`} onClick={() => setAddMode("title")}>
                    🔍 タイトルで検索
                  </button>
                </div>

                {addMode === "barcode" && (
                  <>
                    {scanStatus === "idle" && (
                      <div className="bh-scan-box">
                        <ScanLine size={30} color="#7FB8E0" style={{ margin: "0 auto", display: "block" }} />
                        <div style={{ marginTop: 8, fontSize: 12, color: "#7A88A3" }}>本のバーコード（ISBN）をカメラで読み取ります</div>
                        <button className="bh-scan-btn" type="button" onClick={startCameraScan}>
                          <ScanLine size={14} /> カメラでスキャンする
                        </button>
                      </div>
                    )}

                    {scanStatus === "camera" && (
                      <div className="bh-scan-box" style={{ padding: 12 }}>
                        <video ref={videoRef} muted playsInline autoPlay style={{ width: "100%", borderRadius: 12, display: "block" }} />
                        <div style={{ marginTop: 8, fontSize: 12, color: "#7A88A3" }}>裏表紙のバーコードを枠内に映してください</div>
                        <button
                          className="bh-scan-btn"
                          type="button"
                          style={{ background: "#B0BBCC", boxShadow: "0 4px 0 #8B97A8" }}
                          onClick={() => { stopCameraScan(); setScanStatus("idle"); }}
                        >
                          キャンセル
                        </button>
                      </div>
                    )}

                    {scanStatus === "looking_up" && (
                      <div className="bh-scan-box">
                        <div className="bh-scan-pulse" />
                        <div style={{ marginTop: 10, fontSize: 13, color: "#7A88A3" }}>書籍情報を検索中...</div>
                      </div>
                    )}

                    {scanStatus === "not_found" && (
                      <div className="bh-scan-box">
                        <div style={{ fontSize: 13, color: "#D98A8A", marginBottom: 10 }}>😢 見つかりませんでした。「タイトルで検索」タブか、下のフォームに手入力してください</div>
                        <button className="bh-scan-btn" type="button" onClick={startCameraScan}>
                          <ScanLine size={14} /> もう一度スキャン
                        </button>
                      </div>
                    )}

                    {scanStatus === "camera_error" && (
                      <div className="bh-scan-box">
                        <div style={{ fontSize: 13, color: "#D98A8A" }}>カメラを起動できませんでした。ブラウザのカメラ許可設定をご確認いただくか、下のフォームに手入力してください。</div>
                      </div>
                    )}

                    {scanStatus === "found" && scannedCoverUrl && (
                      <div style={{ textAlign: "center", marginBottom: 10 }}>
                        <img src={scannedCoverUrl} alt="表紙" style={{ height: 90, borderRadius: 8, boxShadow: "0 4px 10px rgba(0,0,0,0.15)" }} />
                      </div>
                    )}
                  </>
                )}

                {addMode === "title" && (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 12, color: "#7A88A3", marginBottom: 8 }}>
                      図書館で借りた本など、バーコードが手元にない場合はタイトルで探せます
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        placeholder="本のタイトルを入力"
                        value={titleQuery}
                        onChange={(e) => setTitleQuery(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleTitleSearch())}
                        style={{ flex: 1, border: "2px solid #E3ECF3", borderRadius: 10, padding: "9px 12px", fontFamily: "inherit", fontSize: 14, outline: "none" }}
                      />
                      <button type="button" className="bh-scan-btn" style={{ marginTop: 0 }} onClick={handleTitleSearch}>
                        <Search size={14} /> 検索
                      </button>
                    </div>

                    {titleSearching && (
                      <div style={{ fontSize: 12, color: "#7A88A3", marginTop: 10 }}>検索中...</div>
                    )}

                    {!titleSearching && titleSearched && titleResults.length === 0 && (
                      <div style={{ fontSize: 12, color: "#D98A8A", marginTop: 10 }}>見つかりませんでした。下のフォームに手入力してください</div>
                    )}

                    {titleResults.length > 0 && (
                      <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6, maxHeight: 200, overflowY: "auto" }}>
                        {titleResults.map((r, i) => (
                          <button
                            type="button"
                            key={i}
                            onClick={() => handleSelectTitleResult(r)}
                            style={{ display: "flex", gap: 10, alignItems: "center", background: "#fff", border: "none", borderRadius: 10, padding: 8, textAlign: "left", cursor: "pointer" }}
                          >
                            {r.cover_image_url ? (
                              <img src={r.cover_image_url} alt="" style={{ width: 32, height: 44, objectFit: "cover", borderRadius: 4, flexShrink: 0 }} />
                            ) : (
                              <div style={{ width: 32, height: 44, background: "#EAF4FB", borderRadius: 4, flexShrink: 0 }} />
                            )}
                            <div style={{ fontSize: 12 }}>
                              <div style={{ fontWeight: 700, color: "#33415C" }}>{r.title}</div>
                              <div style={{ color: "#7A88A3", fontSize: 11 }}>{r.author}{r.publisher ? ` / ${r.publisher}` : ""}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {scannedBadge && <span className="bh-scanned-badge">📷 自動入力されました（内容は下で編集できます）</span>}

            <form onSubmit={submitBook}>
              <div className="bh-field">
                <label>タイトル</label>
                <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="例：ぐりとぐら" />
              </div>
              <div className="bh-field">
                <label>作者</label>
                <input value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} placeholder="例：なかがわ りえこ" />
              </div>
              <div className="bh-field">
                <label>ジャンル</label>
                <select value={form.genre} onChange={(e) => setForm({ ...form, genre: e.target.value })}>
                  {GENRES.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div className="bh-field">
                <label>出版社（任意）</label>
                <input value={publisherInput} onChange={(e) => setPublisherInput(e.target.value)} placeholder="例：福音館書店" />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <div className="bh-field" style={{ flex: 1 }}>
                  <label>定価（円・任意）</label>
                  <input type="number" min="0" value={listPriceInput} onChange={(e) => setListPriceInput(e.target.value)} placeholder="1200" />
                </div>
                <div className="bh-field" style={{ flex: 1 }}>
                  <label>購入価格（円・任意）</label>
                  <input type="number" min="0" value={purchasePriceInput} onChange={(e) => setPurchasePriceInput(e.target.value)} placeholder="980" />
                </div>
              </div>
              <div className="bh-field">
                <label>登録先</label>
                <div className="bh-read-type-row" style={{ justifyContent: "flex-start", margin: 0 }}>
                  <button
                    type="button"
                    className={`bh-type-btn ${statusInput === "owned" ? "active" : ""}`}
                    onClick={() => setStatusInput("owned")}
                  >
                    📚 本棚（持っている）
                  </button>
                  <button
                    type="button"
                    className={`bh-type-btn ${statusInput === "want" ? "active" : ""}`}
                    onClick={() => setStatusInput("want")}
                  >
                    💭 読みたい本
                  </button>
                </div>
              </div>
              {statusInput === "owned" && (
                <div className="bh-field">
                  <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={borrowedInput}
                      onChange={(e) => setBorrowedInput(e.target.checked)}
                      style={{ width: "auto" }}
                    />
                    図書館で借りている本
                  </label>
                  {borrowedInput && (
                    <div style={{ marginTop: 6 }}>
                      <label>返却日</label>
                      <input
                        type="date"
                        value={dueDateInput}
                        onChange={(e) => setDueDateInput(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              )}
              <div className="bh-field">
                <label>表紙の色</label>
                <div className="bh-swatches">
                  {COVER_COLORS.map((c) => (
                    <div key={c} className={`bh-swatch ${form.cover_color === c ? "selected" : ""}`} style={{ background: c }} onClick={() => setForm({ ...form, cover_color: c })} />
                  ))}
                </div>
              </div>
              <div className="bh-field">
                <label>アイコン</label>
                <div className="bh-emoji-row">
                  {EMOJIS.map((em) => (
                    <button type="button" key={em} className={`bh-emoji-btn ${form.cover_emoji === em ? "selected" : ""}`} onClick={() => setForm({ ...form, cover_emoji: em })}>{em}</button>
                  ))}
                </div>
              </div>
              {duplicateBooks.length > 0 && (
                <div className="bh-duplicate-warn">
                  📚 『{duplicateBooks[0].title}』は
                  {duplicateBooks[0].status === "want"
                    ? "読みたい本リスト"
                    : "すでに本棚"}
                  にあります
                  {duplicateBooks.length > 1 ? `（${duplicateBooks.length}冊）` : ""}。
                  きょうだい用など、2冊目として登録することもできます。
                </div>
              )}
              <button className="bh-submit-btn" type="submit" disabled={isPending}>
                {isPending ? "保存中..." : editingBookId ? "この内容で保存する" : "この内容で登録する"}
              </button>
              {!editingBookId && (
                <button
                  type="submit"
                  disabled={isPending}
                  onClick={() => {
                    continueScanRef.current = true;
                  }}
                  style={{
                    width: "100%",
                    marginTop: 8,
                    background: "#fff",
                    color: "#33415C",
                    border: "2px solid #7FB8E0",
                    borderRadius: 14,
                    padding: "11px 0",
                    fontFamily: "inherit",
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: "pointer",
                  }}
                >
                  📷 登録して、続けて次の本をスキャン
                </button>
              )}
            </form>
          </div>
        </div>
      )}

      {selectedBook && (
        <div className="bh-modal-backdrop" onClick={() => setSelectedId(null)}>
          <div className="bh-modal" onClick={(e) => e.stopPropagation()}>
            <button className="bh-modal-close" onClick={() => setSelectedId(null)}><X size={16} /></button>

            {(() => {
              const detailCover =
                selectedBook.cover_image_url ??
                (selectedBook.isbn && coverFailedId !== selectedBook.id
                  ? `https://covers.openlibrary.org/b/isbn/${selectedBook.isbn.replace(/-/g, "")}-M.jpg?default=false`
                  : null);
              return (
                <div
                  className="bh-detail-cover"
                  style={{
                    background: detailCover ? "#fff" : selectedBook.cover_color,
                    overflow: "hidden",
                    padding: 0,
                  }}
                >
                  {detailCover ? (
                    <img
                      src={detailCover}
                      alt={selectedBook.title}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      onError={() => setCoverFailedId(selectedBook.id)}
                    />
                  ) : (
                    selectedBook.cover_emoji
                  )}
                </div>
              );
            })()}
            <div className="bh-detail-title">{selectedBook.title}</div>
            <div className="bh-detail-author">{selectedBook.author}</div>
            <div className="bh-genre-tag">{selectedBook.genre}</div>

            {selectedBook.status === "want" && (
              <div className="bh-read-section" style={{ textAlign: "center" }}>
                <div style={{ fontSize: 12, color: "#7A88A3", fontWeight: 700 }}>
                  💭 読みたい本リストの本です
                </div>
                <div style={{ fontSize: 12, color: "#7A88A3", marginTop: 4 }}>
                  買った・借りた・もらったら、本棚へ移して記録をはじめましょう
                </div>
                <button className="bh-read-btn" onClick={() => handleMoveToShelf(selectedBook)}>
                  📚 本棚へ移す
                </button>
              </div>
            )}

            {selectedBook.status !== "want" && selectedBook.borrowed && (
              <div className="bh-read-section" style={{ textAlign: "center" }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#33415C" }}>
                  📚 図書館で借りている本です
                </div>
                <div style={{ fontSize: 12, color: "#7A88A3", marginTop: 4 }}>
                  {selectedBook.due_date
                    ? `返却日：${selectedBook.due_date.replace(/-/g, "/")}（${dueLabel(selectedBook)}）`
                    : "返却日は未設定です"}
                </div>
                <button
                  className="bh-read-btn"
                  style={{ background: "#7FB8E0", boxShadow: "0 3px 0 #5C93BD" }}
                  onClick={() => handleReturnBook(selectedBook)}
                >
                  返却した
                </button>
              </div>
            )}

            {selectedBook.status !== "want" && !selectedBook.borrowed && (
              <div style={{ textAlign: "center", marginBottom: 16 }}>
                <div style={{ fontSize: 11, color: "#B0BBCC" }}>
                  図書館で借りた本なら、返却日を登録できます
                </div>
                <div style={{ display: "flex", gap: 6, justifyContent: "center", marginTop: 6, flexWrap: "wrap" }}>
                  <input
                    type="date"
                    className="bh-read-date-input"
                    value={quickDueDate}
                    onChange={(e) => setQuickDueDate(e.target.value)}
                  />
                  <button
                    type="button"
                    className="bh-type-btn"
                    style={{ background: "#7FB8E0", color: "#fff" }}
                    onClick={() => handleSetBorrowed(selectedBook)}
                  >
                    借りている本にする
                  </button>
                </div>
              </div>
            )}

            <div className="bh-affiliate-wrap">
              <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                <a
                  className="bh-affiliate-btn"
                  href={buildRakutenBookLink({ isbn: selectedBook.isbn, title: selectedBook.title })}
                  target="_blank"
                  rel="noopener noreferrer nofollow sponsored"
                  onClick={() => trackEvent("affiliate_click", { channel: "rakuten_books", placement: "book_detail", title: selectedBook.title })}
                >
                  🛒 楽天ブックスで探す <span className="bh-pr-badge">PR</span>
                </a>
                <a
                  className="bh-affiliate-btn"
                  href={buildRakutenKoboLink({ title: selectedBook.title })}
                  target="_blank"
                  rel="noopener noreferrer nofollow sponsored"
                  onClick={() => trackEvent("affiliate_click", { channel: "rakuten_kobo", placement: "book_detail", title: selectedBook.title })}
                >
                  📱 Koboで電子書籍を探す <span className="bh-pr-badge">PR</span>
                </a>
                <a
                  className="bh-affiliate-btn"
                  href={buildAmazonBookLink({ isbn: selectedBook.isbn, title: selectedBook.title })}
                  target="_blank"
                  rel="noopener noreferrer nofollow sponsored"
                  onClick={() => trackEvent("affiliate_click", { channel: "amazon", placement: "book_detail", title: selectedBook.title })}
                >
                  📦 Amazonで探す <span className="bh-pr-badge">PR</span>
                </a>
              </div>
              <div className="bh-affiliate-note">
                このリンクから購入すると、運営者に紹介料が入ることがあります
              </div>
            </div>

            <div className="bh-row-actions">
              <button className={`bh-icon-btn ${selectedBook.favorite ? "on" : ""}`} onClick={() => handleToggleFavorite(selectedBook)}>
                <Heart size={18} fill={selectedBook.favorite ? "#FF8FA0" : "none"} />
              </button>
              <button className="bh-icon-btn" onClick={() => { setSelectedId(null); openEditModal(selectedBook); }}>
                <PencilLine size={16} />
              </button>
              <button className="bh-icon-btn" onClick={() => { setSelectedId(null); setShareBookId(selectedBook.id); }}>
                <Share2 size={16} />
              </button>
            </div>

            {selectedBook.status !== "want" && (
            <div className="bh-stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => handleSetRating(selectedBook, n)} style={{ background: "none", border: "none", cursor: "pointer" }}>
                  <Star size={22} fill={n <= selectedBook.rating ? "#FFC94A" : "none"} color={n <= selectedBook.rating ? "#FFC94A" : "#D8DFE8"} />
                </button>
              ))}
            </div>
            )}

            {selectedBook.status !== "want" && (
            <div className="bh-read-section" style={{ textAlign: "center" }}>
              <div style={{ fontSize: 12, color: "#7A88A3", fontWeight: 700 }}>よんだ回数</div>
              <div className="bh-read-count">{selectedBook.read_count} 回</div>
              {(() => {
                const logCount = readingLogs.filter(
                  (l) => l.book_id === selectedBook.id
                ).length;
                const times = Math.max(selectedBook.read_count, logCount);
                if (times >= 5) {
                  return (
                    <div className="bh-reread-note">
                      🔁 これまでに{times}回読んだよ。大のお気に入りだね。
                      同じ本を何度も読むのは、言葉とお話が体にしみ込む大切な時間です。
                    </div>
                  );
                }
                if (times >= 2) {
                  return (
                    <div className="bh-reread-note">
                      🔁 これまでに{times}回読んだよ。
                      同じ本ばかりでも大丈夫。繰り返し読むことで、言葉の響きやお話の流れが少しずつ自分のものになっていきます。
                    </div>
                  );
                }
                if (times === 1) {
                  return (
                    <div className="bh-reread-note">
                      🌱 はじめて読んだ1冊。気に入ったら、また読んであげてくださいね。
                    </div>
                  );
                }
                return null;
              })()}

              <div className="bh-read-type-row">
                <button
                  type="button"
                  className={`bh-type-btn ${readingType === "self_read" ? "active" : ""}`}
                  onClick={() => setReadingType("self_read")}
                >
                  📗 一人読み
                </button>
                <button
                  type="button"
                  className={`bh-type-btn ${readingType === "read_aloud" ? "active" : ""}`}
                  onClick={() => setReadingType("read_aloud")}
                >
                  📖 読み聞かせ
                </button>
              </div>

              <div className="bh-read-row">
                <input
                  type="date"
                  className="bh-read-date-input"
                  value={readDate}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setReadDate(e.target.value)}
                />
                <input
                  type="number"
                  min="0"
                  placeholder="分（任意）"
                  value={readMinutes}
                  onChange={(e) => setReadMinutes(e.target.value)}
                  style={{ width: 80, border: "2px solid #E3ECF3", borderRadius: 10, padding: "6px 10px", fontFamily: "inherit", fontSize: 12, outline: "none" }}
                />
              </div>

              {familyMembers.length > 0 && (
                <div style={{ fontSize: 11, color: "#7A88A3", fontWeight: 700, marginTop: 10 }}>
                  一緒に読んだ子（きょうだい同時に選べます）
                </div>
              )}
              {familyMembers.length > 0 && (
                <div className="bh-readers-row" style={{ marginTop: 6 }}>
                  {familyMembers.map((m) => {
                    const selected = readersList.includes(m.name);
                    return (
                      <button
                        type="button"
                        key={m.id}
                        className="bh-reader-chip"
                        style={{
                          background: selected ? "#33415C" : "#fff",
                          color: selected ? "#fff" : "#33415C",
                          cursor: "pointer",
                          border: "none",
                        }}
                        onClick={() => {
                          setReadersList((prev) =>
                            selected
                              ? prev.filter((n) => n !== m.name)
                              : [...prev, m.name]
                          );
                        }}
                      >
                        {m.emoji} {m.name}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="bh-readers-row">
                {readersList
                  .filter((name) => !familyMembers.some((m) => m.name === name))
                  .map((name) => (
                    <span className="bh-reader-chip" key={name}>
                      {name}
                      <button type="button" onClick={() => removeReaderChip(name)}><X size={10} /></button>
                    </span>
                  ))}
                <input
                  className="bh-reader-input"
                  placeholder="その他の名前を追加"
                  value={readerInput}
                  onChange={(e) => setReaderInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addReaderChip();
                    }
                  }}
                  onBlur={addReaderChip}
                />
              </div>

              <label className="bh-completed-row">
                <input
                  type="checkbox"
                  checked={readCompleted}
                  onChange={(e) => setReadCompleted(e.target.checked)}
                />
                さいごまで読んだ（読了）
              </label>

              <button className="bh-read-btn" style={{ marginTop: 12 }} onClick={() => handleAddRead(selectedBook)}>
                この内容で記録する +1
              </button>
            </div>
            )}

            {selectedBook.status !== "want" && (
            <>
            <div className="bh-comments-title">読書記録</div>
            <div className="bh-log-history">
              {readingLogs.filter((l) => l.book_id === selectedBook.id).length === 0 ? (
                <div style={{ fontSize: 12, color: "#B0BBCC", marginBottom: 8 }}>まだ記録がありません</div>
              ) : (
                readingLogs
                  .filter((l) => l.book_id === selectedBook.id)
                  .sort((a, b) => b.read_at.localeCompare(a.read_at))
                  .slice(0, 8)
                  .map((log) => (
                    <div className="bh-log-item" key={log.id}>
                      <span className="bh-log-date">{log.read_at.slice(0, 10)}</span>
                      <span className="bh-log-badge">
                        {log.reading_type === "read_aloud" ? "📖 読み聞かせ" : "📗 一人読み"}
                      </span>
                      {log.minutes ? <span className="bh-log-badge">{log.minutes}分</span> : null}
                      {!log.completed && <span className="bh-log-badge">途中</span>}
                      {log.readers && log.readers.length > 0 && (
                        <span className="bh-log-readers">{log.readers.join("・")}</span>
                      )}
                    </div>
                  ))
              )}
            </div>
            </>
            )}

            <div className="bh-comments-title">おもいで・コメント</div>
            {selectedBook.book_comments.length === 0 && (
              <div style={{ fontSize: 12, color: "#B0BBCC", marginBottom: 8 }}>まだコメントがありません</div>
            )}
            {selectedBook.book_comments.map((c) => (
              <div className="bh-comment" key={c.id}>
                {c.text}
                <div className="bh-comment-date">{c.created_at.slice(0, 10)}</div>
              </div>
            ))}
            <div className="bh-comment-add">
              <input placeholder="かんそうを書く..." value={newComment} onChange={(e) => setNewComment(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleAddComment(selectedBook.id)} />
              <button onClick={() => handleAddComment(selectedBook.id)}><PencilLine size={14} /></button>
            </div>

            <RelatedBooks
              author={selectedBook.author}
              genre={selectedBook.genre}
              currentTitle={selectedBook.title}
            />

            <div className="bh-delete-row">
              <button className="bh-delete-link" onClick={() => handleDelete(selectedBook.id)}>
                <Trash2 size={12} /> この本を削除する
              </button>
            </div>
          </div>
        </div>
      )}
      {showTonightPicker && (
        <div className="bh-modal-backdrop" onClick={() => setShowTonightPicker(false)}>
          <div className="bh-modal" onClick={(e) => e.stopPropagation()}>
            <button className="bh-modal-close" onClick={() => setShowTonightPicker(false)}><X size={16} /></button>
            <div className="bh-modal-title">🌙 今夜読む本を選ぶ</div>
            <div style={{ fontSize: 12, color: "#7A88A3", lineHeight: 1.7, marginBottom: 12 }}>
              読む順にタップして選んでください（最大10冊）。
              {todayChooser
                ? `今日選ぶ人は ${todayChooser.emoji} ${todayChooser.name} さんです。`
                : ""}
            </div>
            <div className="bh-search" style={{ marginBottom: 12 }}>
              <Search size={16} color="#B0BBCC" />
              <input
                placeholder="タイトル・作者でさがす"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: "46vh", overflowY: "auto" }}>
              {ownedBooks
                .filter((b) =>
                  (b.title + (b.author ?? ""))
                    .toLowerCase()
                    .includes(pickerQuery.toLowerCase())
                )
                .map((b) => {
                  const order = pickerSelection.indexOf(b.id);
                  const selected = order >= 0;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      className={`bh-picker-item ${selected ? "selected" : ""}`}
                      onClick={() =>
                        setPickerSelection((prev) =>
                          selected
                            ? prev.filter((id) => id !== b.id)
                            : prev.length >= 10
                              ? prev
                              : [...prev, b.id]
                        )
                      }
                    >
                      <span className="bh-picker-order">{selected ? order + 1 : "＋"}</span>
                      <span style={{ fontSize: 18 }}>{b.cover_emoji}</span>
                      <span style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 13, color: "#33415C", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        『{b.title}』
                      </span>
                      {b.borrowed && (
                        <span style={{ fontSize: 10, color: "#7A88A3", flexShrink: 0 }}>図書館</span>
                      )}
                    </button>
                  );
                })}
            </div>
            <button
              type="button"
              className="bh-submit-btn"
              disabled={pickerSelection.length === 0}
              style={pickerSelection.length === 0 ? { opacity: 0.5 } : undefined}
              onClick={() => {
                saveTonightQueue({
                  date: localDateKey(),
                  bookIds: pickerSelection,
                  doneIds: (tonightQueue?.doneIds ?? []).filter((id) =>
                    pickerSelection.includes(id)
                  ),
                });
                setShowTonightPicker(false);
                trackEvent("tonight_queue_set", { count: pickerSelection.length });
              }}
            >
              {pickerSelection.length > 0
                ? `今夜の${pickerSelection.length}冊に決める`
                : "本を選んでください"}
            </button>
          </div>
        </div>
      )}

      {showFamily && (
        <FamilyModal
          members={familyMembers}
          onAdd={(name, emoji) => {
            const temp: FamilyMember = { id: `temp-${Date.now()}`, name, emoji };
            setFamilyMembers((prev) => [...prev, temp]);
            runAction(
              async () => {
                await addFamilyMember(name, emoji);
              },
              () => setFamilyMembers((prev) => prev.filter((m) => m.id !== temp.id))
            );
          }}
          onDelete={(id) => {
            const previous = familyMembers.find((m) => m.id === id);
            setFamilyMembers((prev) => prev.filter((m) => m.id !== id));
            runAction(
              async () => {
                await deleteFamilyMember(id);
              },
              () => {
                if (previous) setFamilyMembers((prev) => [...prev, previous]);
              }
            );
          }}
          onClose={() => setShowFamily(false)}
        />
      )}

      {showShare && (
        <ShareModal
          heading="実績をシェアする"
          buildShareText={(familyName) => {
            const monthCount = readingLogs.filter((l) => {
              const d = new Date(l.read_at);
              const now = new Date();
              return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
            }).length;
            return `${familyName ? familyName + "の" : ""}今月${monthCount}冊読みました📚 #ブックホーム\nhttps://bookhome.jp/go/share-monthly`;
          }}
          buildImage={(familyName) => {
            const monthCount = readingLogs.filter((l) => {
              const d = new Date(l.read_at);
              const now = new Date();
              return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
            }).length;
            return generateShareImage({
              familyName,
              monthCount,
              totalBooks,
              level,
              levelTitle: levelInfo.title,
            });
          }}
          onClose={() => setShowShare(false)}
        />
      )}

      {shareBookId && (() => {
        const book = books.find((b) => b.id === shareBookId);
        if (!book) return null;
        const latestComment = book.book_comments[book.book_comments.length - 1]?.text ?? null;
        return (
          <ShareModal
            heading="この本をシェアする"
            buildShareText={(familyName) =>
              `${familyName ? familyName + "が" : ""}「${book.title}」を読みました📚 #ブックホーム\nhttps://bookhome.jp/go/share-book`
            }
            buildImage={(familyName) =>
              generateBookShareImage({
                familyName,
                title: book.title,
                author: book.author,
                genre: book.genre,
                rating: book.rating,
                coverColor: book.cover_color,
                coverEmoji: book.cover_emoji,
                comment: latestComment,
              })
            }
            onClose={() => setShareBookId(null)}
          />
        );
      })()}

      {showStats && (
        <StatsModal
          books={ownedBooks}
          readingLogs={readingLogs}
          familyMembers={familyMembers}
          annualGoal={settings.annual_goal}
          onSaveGoal={(goal) => {
            const previous = settings.annual_goal;
            setSettings({ annual_goal: goal });
            runAction(
              async () => {
                await updateAnnualGoal(goal);
              },
              () => setSettings({ annual_goal: previous })
            );
          }}
          onClose={() => setShowStats(false)}
        />
      )}

      {errorToast && <div className="bh-error-toast">⚠️ {errorToast}</div>}
      {milestoneToast !== null && (
        <div className="bh-milestone-toast">
          <span>
            {milestoneToast === 1
              ? "🎉 はじめての1冊、登録できました！"
              : `🎉 ${milestoneToast}冊、登録できました！`}
          </span>
          <button
            onClick={() => {
              setMilestoneToast(null);
              setShowShare(true);
              trackEvent("share_prompt_clicked", { milestone: milestoneToast });
            }}
          >
            シェアする
          </button>
          <button
            className="bh-milestone-close"
            onClick={() => setMilestoneToast(null)}
            aria-label="閉じる"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
