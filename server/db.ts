import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export const DATA_DIR = join(import.meta.dirname, "..", "data");
export const MEDIA_DIR = join(DATA_DIR, "media");
mkdirSync(MEDIA_DIR, { recursive: true });

export type MediaItem = {
  type: "photo" | "video" | "gif";
  /** Local file under data/media (photo, or poster for video/gif). */
  file: string | null;
  /** Remote URL, used when the local file is missing. */
  remote: string;
  /** Remote mp4 for video/gif. */
  video?: string;
  width?: number;
  height?: number;
};

export type TweetStatus = "pending" | "ok" | "unavailable" | "error";

export const db = new DatabaseSync(join(DATA_DIR, "tweetwall.db"));
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

/** Run fn inside a transaction (node:sqlite has no built-in helper). */
export function transaction<T>(fn: () => T): T {
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS tweets (
    id          TEXT PRIMARY KEY,
    url         TEXT NOT NULL,
    author      TEXT NOT NULL,
    position    INTEGER NOT NULL DEFAULT 0,
    status      TEXT NOT NULL DEFAULT 'pending',
    error       TEXT,
    text        TEXT,
    author_name TEXT,
    created_at  TEXT,
    media       TEXT NOT NULL DEFAULT '[]',
    fetched_at  TEXT,
    deleted_at  TEXT
  );
  CREATE TABLE IF NOT EXISTS tags (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE
  );
  CREATE TABLE IF NOT EXISTS tweet_tags (
    tweet_id TEXT NOT NULL REFERENCES tweets(id) ON DELETE CASCADE,
    tag_id   INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (tweet_id, tag_id)
  );
`);

// Migration for databases created before soft delete existed.
const tweetColumns = db.prepare("PRAGMA table_info(tweets)").all() as { name: string }[];
if (!tweetColumns.some((c) => c.name === "deleted_at")) {
  // Trashed tweets keep their row (so a re-import can't bring them back); this marks them.
  db.exec("ALTER TABLE tweets ADD COLUMN deleted_at TEXT");
}
