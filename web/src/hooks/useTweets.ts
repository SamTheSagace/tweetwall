import { useEffect, useState } from "preact/hooks";
import { addTagToMany, fetchTweets, removeTagFromMany, saveTags, type Tweet } from "../api.ts";

/** The last tag change, kept so it can be undone (one step only). */
export type Change =
  | { kind: "set"; id: string; prev: string[]; label: string }
  | { kind: "bulk"; tag: string; ids: string[]; label: string };

const byName = (a: string, b: string) => a.localeCompare(b);

/** Describe a single-tweet change for the undo message. */
function describe(prev: string[], next: string[]) {
  const added = next.filter((g) => !prev.includes(g));
  const removed = prev.filter((g) => !next.includes(g));
  if (added.length === 1 && !removed.length) return `Added "${added[0]}"`;
  if (removed.length === 1 && !added.length) return `Removed "${removed[0]}"`;
  return "Changed tags";
}

/** Loads all tweets and exposes tag updates (single tweet and bulk) with one-step undo. */
export function useTweets() {
  const [tweets, setTweets] = useState<Tweet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<Change | null>(null);

  useEffect(() => {
    fetchTweets().then(setTweets, (e) => setError(String(e)));
  }, []);

  const setLocalTags = (id: string, tags: string[]) =>
    setTweets((ts) => ts!.map((t) => (t.id === id ? { ...t, tags } : t)));

  /** Optimistically replace one tweet's tags; rolls back if saving fails. */
  const writeTags = async (id: string, next: string[]) => {
    const prev = tweets!.find((t) => t.id === id)!.tags;
    setLocalTags(id, next);
    try {
      setLocalTags(id, await saveTags(id, next));
      return true;
    } catch (e) {
      setLocalTags(id, prev);
      alert(String(e));
      return false;
    }
  };

  const updateTags = async (id: string, next: string[]) => {
    const prev = tweets!.find((t) => t.id === id)!.tags;
    if (await writeTags(id, next)) setLast({ kind: "set", id, prev, label: describe(prev, next) });
  };

  /** Add a tag to every given tweet. Resolves to how many tweets gained it. */
  const bulkAddTag = async (name: string, ids: string[]) => {
    const { tag, added } = await addTagToMany(name, ids);
    const set = new Set(added);
    setTweets((ts) => ts!.map((t) => (set.has(t.id) ? { ...t, tags: [...t.tags, tag].sort(byName) } : t)));
    if (added.length) setLast({ kind: "bulk", tag, ids: added, label: `Added "${tag}" to ${added.length} tweets` });
    return added.length;
  };

  /** Revert the last change. Resolves to its label, or null if there was nothing to undo. */
  const undo = async () => {
    const change = last;
    if (!change) return null;
    setLast(null);
    if (change.kind === "set") {
      // writeTags already reported the error; keep the change so it can be retried.
      if (!(await writeTags(change.id, change.prev))) {
        setLast(change);
        return null;
      }
    } else {
      try {
        await removeTagFromMany(change.tag, change.ids);
      } catch (e) {
        setLast(change);
        alert(String(e));
        return null;
      }
      const set = new Set(change.ids);
      setTweets((ts) =>
        ts!.map((t) => (set.has(t.id) ? { ...t, tags: t.tags.filter((g) => g !== change.tag) } : t)),
      );
    }
    return change.label;
  };

  return { tweets, error, updateTags, bulkAddTag, last, undo };
}
