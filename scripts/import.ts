// Usage: npm run import [path/to/bookmarks.json]   (default: data/bookmarks.json)
// Upserts tweets by id; safe to re-run as your list grows. Never touches tags.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db, DATA_DIR } from "../server/db.ts";

type Entry = { id: string; url: string; author: string };

const file = process.argv[2] ?? join(DATA_DIR, "bookmarks.json");
const entries = JSON.parse(readFileSync(file, "utf8")) as Entry[];

const upsert = db.prepare(`
  INSERT INTO tweets (id, url, author, position) VALUES (@id, @url, @author, @position)
  ON CONFLICT(id) DO UPDATE SET url = excluded.url, author = excluded.author, position = excluded.position
`);

const before = db.prepare("SELECT COUNT(*) FROM tweets").pluck().get() as number;
db.transaction(() => {
  entries.forEach((e, position) => {
    if (!e?.id) return console.warn("skipping entry without id:", e);
    upsert.run({ id: String(e.id), url: e.url, author: e.author, position });
  });
})();
const after = db.prepare("SELECT COUNT(*) FROM tweets").pluck().get() as number;

console.log(`${entries.length} entries read, ${after - before} new, ${after} tweets total.`);
console.log("Next: npm run enrich");
