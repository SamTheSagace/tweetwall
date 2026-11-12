// Usage: npm run enrich [-- --retry-errors] [-- --limit 100]
// Fetches text + media for every pending tweet and downloads images to data/media.
// Resumable: stop it anytime (Ctrl+C), re-run and it continues where it left off.
//
// Sources (no API key needed, both unofficial so they may break someday):
//   1. cdn.syndication.twimg.com  (what embedded tweets use)
//   2. api.fxtwitter.com          (fallback)
import { writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { db, MEDIA_DIR, type MediaItem } from "../server/db.ts";

const DELAY_MS = 1000;
const args = process.argv.slice(2);
const retryErrors = args.includes("--retry-errors");
const limitIdx = args.indexOf("--limit");
const limit = limitIdx >= 0 ? Number(args[limitIdx + 1]) : Infinity;

type Tweet = { text: string; authorName: string; createdAt: string; media: MediaItem[] };
class Unavailable extends Error {}
class RateLimited extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const UA = { "user-agent": "Mozilla/5.0 (tweetwall; personal bookmarks viewer)" };

/** Remove the trailing t.co link X appends for attached media (trim() eats the space before it). */
const cleanText = (text: string, hasMedia: boolean) =>
  (hasMedia ? text.trim().replace(/https:\/\/t\.co\/\w+$/, "") : text).trim();

/** Map either source's media type ("animated_gif" / "gif" / "video" / "photo") to ours. */
function toMediaType(raw: string): MediaItem["type"] {
  if (raw === "video") return "video";
  if (raw === "gif" || raw === "animated_gif") return "gif";
  return "photo";
}

async function fromSyndication(id: string): Promise<Tweet> {
  const token = ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
  const res = await fetch(
    `https://cdn.syndication.twimg.com/tweet-result?id=${id}&lang=en&token=${token}`,
    { headers: UA },
  );
  if (res.status === 404) throw new Unavailable("not found");
  if (res.status === 429) throw new RateLimited();
  if (!res.ok) throw new Error(`syndication HTTP ${res.status}`);
  const body = await res.text();
  if (!body) throw new Unavailable("empty response");
  const t = JSON.parse(body);
  if (t.__typename === "TweetTombstone") throw new Unavailable(t.tombstone?.text?.text ?? "tombstone");

  const media: MediaItem[] = (t.mediaDetails ?? []).map((m: any) => {
    const type = toMediaType(m.type);
    const mp4 = (m.video_info?.variants ?? [])
      .filter((v: any) => v.content_type === "video/mp4")
      .sort((a: any, b: any) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0]?.url;
    return {
      type,
      file: null,
      remote: m.media_url_https,
      video: mp4,
      width: m.original_info?.width,
      height: m.original_info?.height,
    };
  });
  return {
    text: cleanText(t.text ?? "", media.length > 0),
    authorName: t.user?.name ?? "",
    createdAt: t.created_at ?? "",
    media,
  };
}

async function fromFxTwitter(id: string, author: string): Promise<Tweet> {
  const res = await fetch(`https://api.fxtwitter.com/${author || "i"}/status/${id}`, { headers: UA });
  if (res.status === 404) throw new Unavailable("not found");
  if (res.status === 429) throw new RateLimited();
  if (!res.ok) throw new Error(`fxtwitter HTTP ${res.status}`);
  const { tweet: t } = await res.json();
  if (!t) throw new Unavailable("no tweet in response");

  const media: MediaItem[] = (t.media?.all ?? []).map((m: any) => {
    const isVideo = m.type === "video" || m.type === "gif";
    return {
      type: toMediaType(m.type),
      file: null,
      remote: isVideo ? m.thumbnail_url : m.url,
      video: isVideo ? m.url : undefined,
      width: m.width,
      height: m.height,
    };
  });
  return {
    text: cleanText(t.text ?? "", false),
    authorName: t.author?.name ?? "",
    createdAt: t.created_at ? new Date(t.created_at).toISOString() : "",
    media,
  };
}

/** Download a pbs.twimg.com image at "medium" size (≤1200px), falling back to the raw URL. */
async function download(url: string, dest: string) {
  const sized = url.includes("pbs.twimg.com") ? `${url.split("?")[0]}?name=medium` : url;
  for (const u of [sized, url]) {
    const res = await fetch(u, { headers: UA });
    if (res.ok) {
      writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
      return;
    }
  }
  throw new Error(`image download failed: ${url}`);
}

async function enrich(id: string, author: string): Promise<Tweet> {
  let tweet: Tweet;
  try {
    tweet = await fromSyndication(id);
  } catch (e) {
    if (e instanceof RateLimited) throw e;
    // Syndication sometimes 404s on tweets that still exist (e.g. age-restricted); ask fxtwitter.
    tweet = await fromFxTwitter(id, author);
  }
  for (const [i, m] of tweet.media.entries()) {
    if (!m.remote) continue;
    const ext = /\.(jpe?g|png|webp|gif)$/i.exec(m.remote.split("?")[0])?.[1] ?? "jpg";
    const file = `${id}_${i}.${ext}`;
    try {
      // Sequential on purpose: one download at a time is gentler on the CDN.
      if (!existsSync(join(MEDIA_DIR, file))) await download(m.remote, join(MEDIA_DIR, file)); // NOSONAR
      m.file = file;
    } catch (e) {
      console.warn(`  ${(e as Error).message} (will use remote URL)`);
    }
  }
  return tweet;
}

const statuses = retryErrors ? ["pending", "error"] : ["pending"];
const todo = db
  .prepare(
    `SELECT id, author FROM tweets WHERE status IN (${statuses.map(() => "?").join(",")}) AND deleted_at IS NULL ORDER BY position`,
  )
  .all(...statuses)
  .slice(0, limit) as { id: string; author: string }[];

const save = db.prepare(`
  UPDATE tweets SET status = 'ok', error = NULL, text = @text, author_name = @authorName,
    created_at = @createdAt, media = @media, fetched_at = datetime('now') WHERE id = @id
`);
const fail = db.prepare(
  "UPDATE tweets SET status = ?, error = ?, fetched_at = datetime('now') WHERE id = ?",
);

console.log(`${todo.length} tweets to enrich (~${Math.ceil((todo.length * DELAY_MS) / 60000)} min)`);
let ok = 0, gone = 0, failed = 0, streak = 0;

for (let i = 0; i < todo.length; i++) {
  const { id, author } = todo[i];
  const prefix = `[${i + 1}/${todo.length}] ${id}`;
  try {
    const t = await enrich(id, author);
    save.run({ id, text: t.text, authorName: t.authorName, createdAt: t.createdAt, media: JSON.stringify(t.media) });
    ok++;
    streak = 0;
    console.log(`${prefix} ok (${t.media.length} media)`);
  } catch (e) {
    if (e instanceof RateLimited) {
      console.log(`${prefix} rate limited, waiting 5 min…`);
      await sleep(5 * 60_000);
      i--;
      continue;
    }
    const unavailable = e instanceof Unavailable;
    fail.run(unavailable ? "unavailable" : "error", (e as Error).message, id);
    unavailable ? gone++ : failed++;
    streak = unavailable ? 0 : streak + 1;
    console.log(`${prefix} ${unavailable ? "unavailable" : "error"}: ${(e as Error).message}`);
    if (streak >= 10) {
      console.log("\n10 errors in a row, stopping (network down? endpoints changed?).");
      break;
    }
  }
  // Sequential on purpose: one tweet per DELAY_MS to stay under the unofficial endpoints' rate limits.
  await sleep(DELAY_MS); // NOSONAR
}

console.log(`\nDone: ${ok} ok, ${gone} unavailable, ${failed} errors.`);
if (failed) console.log("Re-run with: npm run enrich -- --retry-errors");
