export type MediaItem = {
  type: "photo" | "video" | "gif";
  file: string | null;
  remote: string;
  video?: string;
  width?: number;
  height?: number;
};

/** A quoted tweet. `unavailable` when it was deleted/protected and only its link is known. */
export type QuoteEmbed = {
  kind: "quote";
  url: string;
  id?: string;
  author: string;
  authorName?: string;
  text?: string;
  createdAt?: string;
  media: MediaItem[];
  unavailable?: boolean;
};
export type ArticleEmbed = { kind: "article"; url: string; title: string; preview?: string; cover?: MediaItem };
export type LinkEmbed = { kind: "link"; url: string; title: string; description?: string; domain?: string; image?: MediaItem };
export type Embed = QuoteEmbed | ArticleEmbed | LinkEmbed;

export type Tweet = {
  id: string;
  url: string;
  author: string;
  status: "pending" | "ok" | "unavailable" | "error";
  text: string | null;
  author_name: string | null;
  created_at: string | null;
  media: MediaItem[];
  /** Quoted tweet, X article or link card (null before `npm run enrich -- --refresh`). */
  embed: Embed | null;
  /** Long tweet whose text stops at ~280 characters (the rest is only on X). */
  truncated: boolean;
  tags: string[];
  /** Set when the tweet is in the trash (kept in the DB so re-imports skip it). */
  deleted_at: string | null;
};

export async function fetchTweets(): Promise<Tweet[]> {
  const res = await fetch("/api/tweets");
  if (!res.ok) throw new Error(`API answered HTTP ${res.status}`);
  return res.json();
}

export async function saveTags(id: string, tags: string[]): Promise<string[]> {
  const res = await fetch(`/api/tweets/${id}/tags`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tags }),
  });
  if (!res.ok) throw new Error(`saving tags failed (${res.status})`);
  return (await res.json()).tags;
}

async function postJson<T>(url: string, body: unknown, what: string): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${what} failed (${res.status})`);
  return res.json();
}

/** Add one tag to many tweets. Returns the stored tag name and the ids that gained it. */
export const addTagToMany = (tag: string, ids: string[]) =>
  postJson<{ tag: string; added: string[] }>("/api/tags/bulk", { tag, ids }, "bulk tagging");

/** Remove one tag from many tweets. */
export const removeTagFromMany = (tag: string, ids: string[]) =>
  postJson<{ removed: number }>("/api/tags/bulk-remove", { tag, ids }, "bulk untagging");

/** Move tweets to the trash (true) or restore them (false). Resolves to the stored timestamp. */
export const setTrashed = async (ids: string[], trashed: boolean) =>
  (await postJson<{ deleted_at: string | null }>("/api/tweets/trash", { ids, trashed }, trashed ? "trashing" : "restoring"))
    .deleted_at;

export const mediaSrc = (m: MediaItem) => (m.file ? `/media/${m.file}` : m.remote);
