import Database from "better-sqlite3";

export const db = new Database(process.env.DB_PATH ?? "data.db");
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY,
  token       TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);

-- 한 사용자당 한 줄. locked_until 전에는 수정 불가 (서버에서 강제)
CREATE TABLE IF NOT EXISTS settings (
  user_id            TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  interval_hours     REAL    NOT NULL,  -- 이 시간 동안 안 올리면 알림
  active_start_hour  INTEGER NOT NULL,  -- 확인 시작 시각 (0-23, 한국시간)
  active_end_hour    INTEGER NOT NULL,  -- 확인 종료 시각 (1-24)
  rules              TEXT    NOT NULL,  -- 금지 규칙 (자유 서술)
  updated_at         INTEGER NOT NULL,
  locked_until       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS contacts (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name     TEXT NOT NULL,
  phone    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meals (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  photo_path   TEXT NOT NULL,
  note         TEXT,
  foods        TEXT NOT NULL,        -- JSON 배열
  description  TEXT NOT NULL,
  calories     INTEGER,
  verdict      TEXT NOT NULL,        -- ok | violation | unknown
  reason       TEXT NOT NULL,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS alerts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL,       -- missed | violation
  contact_name  TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  message       TEXT NOT NULL,
  status        TEXT NOT NULL,       -- sent | logged | failed
  meal_id       INTEGER,
  created_at    INTEGER NOT NULL
);
`);

export const LOCK_MS = 7 * 24 * 60 * 60 * 1000;

export type User = { id: string; token: string; name: string; created_at: number };
export type Settings = {
  user_id: string;
  interval_hours: number;
  active_start_hour: number;
  active_end_hour: number;
  rules: string;
  updated_at: number;
  locked_until: number;
};
export type Contact = { id: number; user_id: string; name: string; phone: string };
