// Usage: npm run enrich [-- --retry-errors] [-- --refresh] [-- --limit 100] [-- --only id1,id2]
// Fetches text + media for every pending tweet and downloads images to data/media.
// --refresh also re-fetches tweets saved by an older version of this script
// (e.g. before quotes, articles and link cards were kept).
// Resumable: stop it anytime (Ctrl+C), re-run and it continues where it left off.
//
// Sources (no API key needed, both unofficial so they may break someday):
//   1. cdn.syndication.twimg.com  (what embedded tweets use)
//   2. api.fxtwitter.com          (fallback)
import { writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { db, ENRICH_VERSION, MEDIA_DIR, type Embed, type LinkEmbed, type MediaItem } from "../server/db.ts";

const DELAY_MS = 1000;
const args = process.argv.slice(2);
// `npm run enrich --refresh` (no `--`) keeps the flag for npm, which only exposes
// it as npm_config_refresh: accept that form too.
const flag = (name: string) => args.includes(`--${name}`) || process.env[`npm_config_${name.replaceAll("-", "_")}`] === "true";
const retryErrors = flag("retry-errors");
const refresh = flag("refresh");
const limitIdx = args.indexOf("--limit");
const limit = limitIdx >= 0 ? Number(args[limitIdx + 1]) : Infinity;
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0 ? (args[onlyIdx + 1] ?? "").split(",").filter(Boolean) : null;

type Tweet = {
  text: string;
  authorName: string;
  createdAt: string;
  media: MediaItem[];
  embed: Embed | null;
  /** Long tweet cut at ~280 characters: no free source has the rest. */
  truncated: boolean;
};
/** A t.co link in a tweet's text, with what it points to and its short readable form. */
type Link = { tco: string; expanded: string; display: string };
/** What a source returns before the text is cleaned up around the embed. */
type Raw = Omit<Tweet, "text"> & { text: string; links: Link[] };

class Unavailable extends Error {}
class RateLimited extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const UA = { "user-agent": "Mozilla/5.0 (tweetwall; personal bookmarks viewer)" };
const STATUS_URL = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w+)\/status\/(\d+)/;

/**
 * Remove the links `drop` picks (the ones shown as an embed), show the others in
 * their readable form, and drop the trailing t.co link X appends for attached media.
 */
function rewriteLinks(text: string, links: Link[], hasMedia: boolean, drop: (l: Link) => boolean = () => false) {
  let out = text;
  for (const l of links) out = out.replaceAll(l.tco, drop(l) ? "" : l.display || l.expanded);
  out = out.trim();
  return (hasMedia ? out.replace(/https:\/\/t\.co\/\w+$/, "") : out).trim();
}

/** Map either source's media type ("animated_gif" / "gif" / "video" / "photo") to ours. */
function toMediaType(raw: string): MediaItem["type"] {
  if (raw === "video") return "video";
  if (raw === "gif" || raw === "animated_gif") return "gif";
  return "photo";
}

const photo = (remote: string | undefined, width?: number, height?: number): MediaItem | undefined =>
  remote ? { type: "photo", file: null, remote, width, height } : undefined;

// ---- syndication -----------------------------------------------------------

function syndMedia(list: any[] | undefined): MediaItem[] {
  return (list ?? []).map((m: any) => {
    const mp4 = (m.video_info?.variants ?? [])
      .filter((v: any) => v.content_type === "video/mp4")
      .sort((a: any, b: any) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0]?.url;
    return {
      type: toMediaType(m.type),
      file: null,
      remote: m.media_url_https,
      video: mp4,
      width: m.original_info?.width,
      height: m.original_info?.height,
    };
  });
}

const syndLinks = (t: any): Link[] =>
  (t.entities?.urls ?? []).map((u: any) => ({ tco: u.url, expanded: u.expanded_url ?? u.url, display: u.display_url ?? "" }));

function syndCard(card: any, links: Link[]): LinkEmbed | null {
  const v = (k: string) => card.binding_values?.[k];
  const title = v("title")?.string_value;
  if (!title) return null; // polls, players and other card types: nothing useful to show
  const tco = v("card_url")?.string_value ?? card.url;
  const img = (v("photo_image_full_size_large") ?? v("summary_photo_image_large") ?? v("thumbnail_image_large"))?.image_value;
  return {
    kind: "link",
    url: links.find((l) => l.tco === tco)?.expanded ?? tco,
    title,
    description: v("description")?.string_value,
    domain: v("domain")?.string_value ?? v("vanity_url")?.string_value,
    image: photo(img?.url, img?.width, img?.height),
  };
}

function syndEmbed(t: any, links: Link[]): Embed | null {
  const q = t.quoted_tweet;
  if (q?.user && q.__typename !== "TweetTombstone") {
    const media = syndMedia(q.mediaDetails);
    return {
      kind: "quote",
      url: `https://x.com/${q.user.screen_name}/status/${q.id_str}`,
      id: q.id_str,
      author: q.user.screen_name,
      authorName: q.user.name,
      text: rewriteLinks(q.text ?? "", syndLinks(q), media.length > 0),
      createdAt: q.created_at,
      media,
    };
  }
  const a = t.article;
  if (a?.title) {
    const info = a.cover_media?.media_info;
    return {
      kind: "article",
      url: links.find((l) => l.expanded.includes(`/article/${a.rest_id}`))?.expanded ?? `https://x.com/i/article/${a.rest_id}`,
      title: a.title,
      preview: a.preview_text,
      cover: photo(info?.original_img_url, info?.original_img_width, info?.original_img_height),
    };
  }
  return t.card ? syndCard(t.card, links) : null;
}

async function fromSyndication(id: string): Promise<Raw> {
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

  const links = syndLinks(t);
  // Long ("note") tweets only come with their first ~280 characters plus a link to
  // the full post; keep the visible part (the range counts code points, not UTF-16).
  const truncated = Boolean(t.note_tweet);
  const end = t.display_text_range?.[1];
  const text: string = t.text ?? "";
  return {
    text: truncated && end ? Array.from(text).slice(0, end).join("") : text,
    truncated,
    links,
    authorName: t.user?.name ?? "",
    createdAt: t.created_at ?? "",
    media: syndMedia(t.mediaDetails),
    embed: syndEmbed(t, links),
  };
}

// ---- fxtwitter -------------------------------------------------------------

function fxMedia(t: any): MediaItem[] {
  return (t.media?.all ?? []).map((m: any) => {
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
}

/** fxtwitter's `text` already has links expanded; raw_text keeps the t.co ones plus facets. */
function fxText(t: any): { text: string; links: Link[] } {
  if (!t.raw_text?.text) return { text: t.text ?? "", links: [] };
  const links = (t.raw_text.facets ?? [])
    .filter((f: any) => f.type === "url" && f.original)
    .map((f: any) => ({ tco: f.original, expanded: f.replacement ?? f.original, display: f.display ?? "" }));
  return { text: t.raw_text.text, links };
}

const fxDate = (d: string | undefined) => (d ? new Date(d).toISOString() : undefined);

function fxEmbed(t: any, links: Link[]): Embed | null {
  const q = t.quote;
  if (q?.author) {
    const media = fxMedia(q);
    const { text, links: qLinks } = fxText(q);
    return {
      kind: "quote",
      url: q.url ?? `https://x.com/${q.author.screen_name}/status/${q.id}`,
      id: q.id,
      author: q.author.screen_name,
      authorName: q.author.name,
      text: rewriteLinks(text, qLinks, media.length > 0),
      createdAt: fxDate(q.created_at),
      media,
    };
  }
  const a = t.article;
  if (a?.title) {
    const info = a.cover_media?.media_info;
    return {
      kind: "article",
      url: links.find((l) => l.expanded.includes(`/article/${a.id}`))?.expanded ?? `https://x.com/i/article/${a.id}`,
      title: a.title,
      preview: a.preview_text,
      cover: photo(info?.original_img_url, info?.original_img_width, info?.original_img_height),
    };
  }
  const c = t.card;
  if (c?.title && c.url) {
    return {
      kind: "link",
      url: c.url,
      title: c.title,
      description: c.description,
      domain: c.domain,
      image: photo(c.image?.url, c.image?.width, c.image?.height),
    };
  }
  return null;
}

async function fromFxTwitter(id: string, author: string): Promise<Raw> {
  const res = await fetch(`https://api.fxtwitter.com/${author || "i"}/status/${id}`, { headers: UA });
  if (res.status === 404) throw new Unavailable("not found");
  if (res.status === 429) throw new RateLimited();
  if (!res.ok) throw new Error(`fxtwitter HTTP ${res.status}`);
  const { tweet: t } = await res.json();
  if (!t) throw new Unavailable("no tweet in response");

  const { text, links } = fxText(t);
  return {
    text,
    // fxtwitter doesn't say reliably; only syndication marks long tweets.
    truncated: false,
    links,
    authorName: t.author?.name ?? "",
    createdAt: fxDate(t.created_at) ?? "",
    media: fxMedia(t),
    embed: fxEmbed(t, links),
  };
}

// ---- shared ----------------------------------------------------------------

/**
 * Clean the text around the embed: its link is dropped (the card shows it). When
 * there's no embed but the text ends with a link to a tweet, that's a quote whose
 * tweet is gone: keep it as an "unavailable" quote so the card can say so.
 */
function finish(raw: Raw): Tweet {
  let embed = raw.embed;
  // Ignore the media link X appends after everything else.
  const trimmed = raw.text.trim();
  const text = raw.media.length ? trimmed.replace(/https:\/\/t\.co\/\w+$/, "").trim() : trimmed;
  if (!embed) {
    const last = raw.links.find((l) => text.endsWith(l.tco));
    const m = last && STATUS_URL.exec(last.expanded);
    if (m) embed = { kind: "quote", url: last.expanded, id: m[2], author: m[1], media: [], unavailable: true };
  }
  const e = embed;
  const drop = (l: Link) =>
    !!e && (l.expanded === e.url || l.tco === e.url || (e.kind === "quote" && !!e.id && l.expanded.includes(`/status/${e.id}`)));
  return {
    text: rewriteLinks(raw.text, raw.links, raw.media.length > 0, drop),
    authorName: raw.authorName,
    createdAt: raw.createdAt,
    media: raw.media,
    embed,
    truncated: raw.truncated,
  };
}

/** Download a pbs.twimg.com image at "medium" size (≤1200px), falling back to the raw URL. */
async function download(url: string, dest: string) {
  const sized = url.includes("pbs.twimg.com/media/") ? `${url.split("?")[0]}?name=medium` : url;
  for (const u of [sized, url]) {
    const res = await fetch(u, { headers: UA });
    if (res.ok) {
      writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
      return;
    }
  }
  throw new Error(`image download failed: ${url}`);
}

/** Save one image under data/media as `name`.<ext>; on failure the remote URL is used instead. */
async function store(m: MediaItem, name: string) {
  if (!m.remote) return;
  const ext = /\.(jpe?g|png|webp|gif)$/i.exec(m.remote.split("?")[0])?.[1] ?? "jpg";
  const file = `${name}.${ext}`;
  try {
    // Sequential on purpose: one download at a time is gentler on the CDN.
    if (!existsSync(join(MEDIA_DIR, file))) await download(m.remote, join(MEDIA_DIR, file)); // NOSONAR
    m.file = file;
  } catch (e) {
    console.warn(`  ${(e as Error).message} (will use remote URL)`);
  }
}

async function enrich(id: string, author: string): Promise<Tweet> {
  let raw: Raw;
  try {
    raw = await fromSyndication(id);
  } catch (e) {
    if (e instanceof RateLimited) throw e;
    // Syndication sometimes 404s on tweets that still exist (e.g. age-restricted); ask fxtwitter.
    raw = await fromFxTwitter(id, author);
  }
  const tweet = finish(raw);
  for (const [i, m] of tweet.media.entries()) await store(m, `${id}_${i}`); // NOSONAR
  const e = tweet.embed;
  if (e?.kind === "quote") for (const [i, m] of e.media.entries()) await store(m, `${id}_q${i}`); // NOSONAR
  if (e?.kind === "article" && e.cover) await store(e.cover, `${id}_cover`);
  if (e?.kind === "link" && e.image) await store(e.image, `${id}_card`);
  return tweet;
}

type Todo = { id: string; author: string; status: string };
const statuses = retryErrors ? ["pending", "error"] : ["pending"];
function selectTodo(): Todo[] {
  // --only id1,id2: re-fetch exactly these, whatever their state.
  if (only) {
    const byId = db.prepare("SELECT id, author, status FROM tweets WHERE id = ?");
    return only.map((id) => byId.get(id)).filter(Boolean) as Todo[];
  }
  const stale = refresh ? "OR (status = 'ok' AND enrich_version < ?)" : "";
  const params = refresh ? [...statuses, ENRICH_VERSION] : statuses;
  return db
    .prepare(
      `SELECT id, author, status FROM tweets
       WHERE (status IN (${statuses.map(() => "?").join(",")}) ${stale})
         AND deleted_at IS NULL ORDER BY position`,
    )
    .all(...params) as Todo[];
}
const todo = selectTodo().slice(0, limit);

const save = db.prepare(`
  UPDATE tweets SET status = 'ok', error = NULL, text = @text, author_name = @authorName,
    created_at = @createdAt, media = @media, embed = @embed, truncated = @truncated, enrich_version = @version,
    fetched_at = datetime('now') WHERE id = @id
`);
const fail = db.prepare(
  "UPDATE tweets SET status = ?, error = ?, fetched_at = datetime('now') WHERE id = ?",
);
// A refreshed tweet that's gone now keeps what was saved before; just don't retry it.
const skip = db.prepare("UPDATE tweets SET enrich_version = ? WHERE id = ?");

/** "2 media, quote" for the progress log. */
function describe(t: Tweet) {
  const parts = [`${t.media.length} media`];
  if (t.embed?.kind === "quote" && t.embed.unavailable) parts.push("quote (gone)");
  else if (t.embed) parts.push(t.embed.kind);
  return parts.join(", ");
}

console.log(`${todo.length} tweets to enrich (~${Math.ceil((todo.length * DELAY_MS) / 60000)} min)`);
let ok = 0, gone = 0, failed = 0, streak = 0;

for (let i = 0; i < todo.length; i++) {
  const { id, author, status } = todo[i];
  const prefix = `[${i + 1}/${todo.length}] ${id}`;
  try {
    const t = await enrich(id, author);
    save.run({
      id,
      text: t.text,
      authorName: t.authorName,
      createdAt: t.createdAt,
      media: JSON.stringify(t.media),
      embed: t.embed ? JSON.stringify(t.embed) : null,
      truncated: t.truncated ? 1 : 0,
      version: ENRICH_VERSION,
    });
    ok++;
    streak = 0;
    console.log(`${prefix} ok (${describe(t)})`);
  } catch (e) {
    if (e instanceof RateLimited) {
      console.log(`${prefix} rate limited, waiting 5 min…`);
      await sleep(5 * 60_000);
      i--;
      continue;
    }
    const unavailable = e instanceof Unavailable;
    if (status !== "ok") fail.run(unavailable ? "unavailable" : "error", (e as Error).message, id);
    else if (unavailable) skip.run(ENRICH_VERSION, id);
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
if (failed) console.log(`Re-run with: npm run enrich -- ${refresh ? "--refresh" : "--retry-errors"}`);
const { n: stale } = db
  .prepare("SELECT COUNT(*) AS n FROM tweets WHERE status = 'ok' AND enrich_version < ? AND deleted_at IS NULL")
  .get(ENRICH_VERSION) as { n: number };
if (stale && !refresh)
  console.log(
    `${stale} tweets were saved by an older version (before quotes, articles, link cards and long-tweet marks).\n` +
      `Fetch them again with: npm run enrich:refresh (~${Math.ceil((stale * DELAY_MS) / 60000)} min, resumable)`,
  );
