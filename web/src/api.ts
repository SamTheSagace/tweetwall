export type MediaItem = {
  type: "photo" | "video" | "gif";
  file: string | null;
  remote: string;
  video?: string;
  width?: number;
  height?: number;
};

export type Tweet = {
  id: string;
  url: string;
  author: string;
  status: "pending" | "ok" | "unavailable" | "error";
  text: string | null;
  author_name: string | null;
  created_at: string | null;
  media: MediaItem[];
  tags: string[];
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

export const mediaSrc = (m: MediaItem) => (m.file ? `/media/${m.file}` : m.remote);
