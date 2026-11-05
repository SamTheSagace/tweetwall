import { Hono } from "hono";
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
      tags: (JSON.parse(r.tags) as string[]).sort(),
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
