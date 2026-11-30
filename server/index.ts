import { Hono, type Context } from "hono";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { relative } from "node:path";
import { db, MEDIA_DIR, transaction } from "./db.ts";

const app = new Hono();

app.get("/api/tweets", (c) => {
  const rows = db
    .prepare(
      `SELECT t.*, (
         SELECT json_group_array(g.name) FROM tweet_tags tt
         JOIN tags g ON g.id = tt.tag_id WHERE tt.tweet_id = t.id
       ) AS tags
       FROM tweets t ORDER BY t.position`,
    )
    .all() as Record<string, string>[];
  return c.json(
    rows.map((r) => ({
      ...r,
      media: JSON.parse(r.media),
      embed: r.embed ? JSON.parse(r.embed) : null,
      truncated: Boolean(r.truncated),
      tags: (JSON.parse(r.tags) as string[]).sort((a, b) => a.localeCompare(b)),
    })),
  );
});

app.get("/api/tags", (c) =>
  c.json(
    db
      .prepare(
        `SELECT g.name, COUNT(tt.tweet_id) AS count FROM tags g
         LEFT JOIN tweet_tags tt ON tt.tag_id = g.id
         GROUP BY g.id ORDER BY count DESC, g.name`,
      )
      .all(),
  ),
);

const insertTag = db.prepare("INSERT OR IGNORE INTO tags (name) VALUES (?)");
const tagId = db.prepare("SELECT id FROM tags WHERE name = ?");
const linkTag = db.prepare("INSERT OR IGNORE INTO tweet_tags (tweet_id, tag_id) VALUES (?, ?)");

/** Replace a tweet's tags. New names create tags; unused tags are dropped. */
const setTags = (tweetId: string, names: string[]) =>
  transaction(() => {
    db.prepare("DELETE FROM tweet_tags WHERE tweet_id = ?").run(tweetId);
    for (const name of names) {
      insertTag.run(name);
      linkTag.run(tweetId, (tagId.get(name) as { id: number }).id);
    }
    db.exec("DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM tweet_tags)");
  });

app.put("/api/tweets/:id/tags", async (c) => {
  const id = c.req.param("id");
  if (!db.prepare("SELECT 1 FROM tweets WHERE id = ?").get(id)) return c.notFound();
  const body = await c.req.json<{ tags: unknown }>();
  if (!Array.isArray(body.tags)) return c.json({ error: "tags must be an array" }, 400);
  const names = [...new Set(body.tags.map((t) => String(t).trim()).filter(Boolean))];
  setTags(id, names);
  const tags = db
    .prepare(
      "SELECT g.name FROM tweet_tags tt JOIN tags g ON g.id = tt.tag_id WHERE tt.tweet_id = ? ORDER BY g.name",
    )
    .all(id)
    .map((r) => r.name);
  return c.json({ tags });
});

/**
 * Move tweets to the trash or restore them. Trashed tweets keep their row (so a
 * re-import can't bring them back), they're only marked with deleted_at.
 */
app.post("/api/tweets/trash", async (c) => {
  const body = await c.req.json<{ ids: unknown; trashed: unknown }>();
  if (!Array.isArray(body.ids) || typeof body.trashed !== "boolean")
    return c.json({ error: "need an ids array and a trashed boolean" }, 400);
  const mark = db.prepare(
    `UPDATE tweets SET deleted_at = CASE WHEN ? THEN datetime('now') ELSE NULL END
     WHERE id = ? RETURNING deleted_at`,
  );
  const flag = body.trashed ? 1 : 0;
  const ids = body.ids.map(String);
  const deleted_at = transaction(() => {
    let stamp: string | null = null;
    for (const id of ids) stamp = (mark.get(flag, id) as { deleted_at: string | null } | undefined)?.deleted_at ?? stamp;
    return stamp;
  });
  return c.json({ deleted_at });
});

/** Parse a `{ tag, ids }` body shared by the bulk routes. */
async function readBulkBody(c: Context) {
  const body = await c.req.json<{ tag: unknown; ids: unknown }>();
  const name = typeof body.tag === "string" ? body.tag.trim() : "";
  if (!name || !Array.isArray(body.ids)) return null;
  return { name, ids: body.ids.map(String) };
}

/**
 * Add one tag to many tweets at once, keeping their existing tags.
 * Returns the ids that actually gained it, so the change can be undone exactly.
 */
app.post("/api/tags/bulk", async (c) => {
  const body = await readBulkBody(c);
  if (!body) return c.json({ error: "need a tag and an ids array" }, 400);
  const exists = db.prepare("SELECT 1 FROM tweets WHERE id = ?");
  const added = transaction(() => {
    insertTag.run(body.name);
    const id = (tagId.get(body.name) as { id: number }).id;
    return body.ids.filter((tweetId) => exists.get(tweetId) && linkTag.run(tweetId, id).changes);
  });
  // The stored spelling wins when the name only differs by case.
  const tag = (db.prepare("SELECT name FROM tags WHERE name = ?").get(body.name) as { name: string }).name;
  return c.json({ tag, added });
});

/** Remove one tag from many tweets (used to undo a bulk add). Unused tags are dropped. */
app.post("/api/tags/bulk-remove", async (c) => {
  const body = await readBulkBody(c);
  if (!body) return c.json({ error: "need a tag and an ids array" }, 400);
  const row = tagId.get(body.name) as { id: number } | undefined;
  if (!row) return c.json({ removed: 0 });
  const unlink = db.prepare("DELETE FROM tweet_tags WHERE tweet_id = ? AND tag_id = ?");
  const removed = transaction(() => {
    let n = 0;
    for (const tweetId of body.ids) n += Number(unlink.run(tweetId, row.id).changes);
    db.exec("DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM tweet_tags)");
    return n;
  });
  return c.json({ removed });
});

app.use(
  "/media/*",
  serveStatic({
    // serveStatic wants a relative path with forward slashes, even on Windows.
    root: relative(process.cwd(), MEDIA_DIR).replaceAll("\\", "/"),
    rewriteRequestPath: (p) => p.replace(/^\/media/, ""),
  }),
);

const port = 3001;
// 127.0.0.1 only: never reachable from other devices on your network.
serve({ fetch: app.fetch, port, hostname: "127.0.0.1" });
console.log(`api on http://127.0.0.1:${port}`);
