import { createContext } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";

export type TagMatch = "contains" | "starts" | "words";
export type TagOrder = "usage" | "alpha";

export type Settings = {
  /** Max tag suggestions shown in a picker; null = no limit. */
  tagLimit: number | null;
  tagMatch: TagMatch;
  tagOrder: TagOrder;
};

export const TAG_MATCHES: [TagMatch, string][] = [["contains", "contains"], ["starts", "starts with"], ["words", "word start"]];
export const TAG_ORDERS: [TagOrder, string][] = [["usage", "most used"], ["alpha", "A–Z"]];

export const DEFAULTS: Settings = { tagLimit: 8, tagMatch: "contains", tagOrder: "usage" };

const KEY = "tweetwall.settings";

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

/** Settings kept in this browser's localStorage. */
export function usePersistedSettings() {
  const [settings, setSettings] = useState(load);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // Storage blocked or full: settings still work for this session.
    }
  }, [settings]);
  const update = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }));
  return [settings, update] as const;
}

export const SettingsContext = createContext<Settings>(DEFAULTS);
export const useSettings = () => useContext(SettingsContext);

function matchesTag(name: string, query: string, mode: TagMatch) {
  if (!query) return true;
  const n = name.toLowerCase();
  if (mode === "starts") return n.startsWith(query);
  // Start of the name or of any word inside it ("potter" matches "harry potter").
  if (mode === "words") return n.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(query));
  return n.includes(query);
}

/**
 * Tag suggestions for a picker. `all` comes most-used first; `exclude` drops
 * tags that shouldn't be offered (e.g. already on the card).
 */
export function suggestTags(all: string[], query: string, exclude: (name: string) => boolean, s: Settings) {
  const q = query.trim().toLowerCase();
  let list = all.filter((g) => !exclude(g) && matchesTag(g, q, s.tagMatch));
  if (s.tagOrder === "alpha") list = [...list].sort((a, b) => a.localeCompare(b));
  return s.tagLimit === null ? list : list.slice(0, s.tagLimit);
}
