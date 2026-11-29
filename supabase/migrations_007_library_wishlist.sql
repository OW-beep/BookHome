-- Book Home: 図書館サポート＋読みたい本リスト（v6）
-- SQL Editorで実行してください（既存データは消えません）
--
-- 追加する列:
--   status    : 'owned'（本棚＝持っている本） / 'want'（読みたい本リスト）
--   borrowed  : 図書館で借りている本かどうか
--   due_date  : 図書館への返却日（borrowed = true のとき使う）

alter table public.books
  add column if not exists status text not null default 'owned';

alter table public.books
  add column if not exists borrowed boolean not null default false;

alter table public.books
  add column if not exists due_date date;

-- 既存の本はすべて「本棚（持っている）」として扱われます（default 'owned'）。
-- RLSポリシーは books テーブル既存のものをそのまま使います（列追加のみのため変更不要）。
