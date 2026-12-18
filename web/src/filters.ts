import type { Tweet } from "./api.ts";

export const UNTAGGED = "__untagged__";

export type Sort = "saved" | "newest" | "oldest";
export type Kind = "all" | "text" | "media";

// "saved" is the bookmark export order (when you saved them), not the post date.
export const SORTS: [Sort, string][] = [["saved", "saved"], ["newest", "newest"], ["oldest", "oldest"]];
export const MATCHES: ["contains" | "exact", string][] = [["contains", "contains"], ["exact", "exact"]];
export const KINDS: [Kind, string][] = [["all", "all"], ["text", "text only"], ["media", "with media"]];

export type Filters = {
  query: string;
  /** Match whole words only, instead of any substring. */
  exact: boolean;
  selected: string[];
  matchAll: boolean;
  /** Hide tweets that have any of these tags, whatever `matchAll` says. */
  excluded: string[];
  kind: Kind;
  sort: Sort;
  /** Show only trashed tweets instead of only live ones. */
  trash: boolean;
};

function matchesKind(t: Tweet, kind: Kind) {
  if (kind === "text") return !t.media.length;
  if (kind === "media") return t.media.length > 0;
  return true;
}

function matchesTags(t: Tweet, selected: string[], matchAll: boolean) {
  if (selected.includes(UNTAGGED) && t.tags.length) return false;
  const tags = selected.filter((s) => s !== UNTAGGED);
  if (!tags.length) return true;
  const has = (g: string) => t.tags.includes(g);
  return matchAll ? tags.every(has) : tags.some(has);
}

const isExcluded = (t: Tweet, excluded: string[]) =>
  excluded.some((g) => (g === UNTAGGED ? !t.tags.length : t.tags.includes(g)));

const escapeRe = (s: string) => s.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

/**
 * Build a matcher from a comma-separated query: a tweet matches if it contains
 * any of the terms. Returns null when the query is empty.
 */
function buildMatcher(query: string, exact: boolean): ((t: Tweet) => boolean) | null {
  const terms = query.split(",").map((s) => s.trim()).filter(Boolean);
  if (!terms.length) return null;
  // A pasted tweet link or id finds that tweet.
  const ids = terms.map((s) => (/^\d{8,}$/.test(s) ? s : /\/status\/(\d+)/.exec(s)?.[1])).filter(Boolean);
  if (ids.length === terms.length) return (t) => ids.includes(t.id);
  const alt = terms.map(escapeRe).join("|");
  // "Word" = letters/digits in any script, so "#malfoid" matches "malfoid" exactly.
  const re = exact
    ? new RegExp(String.raw`(?<![\p{L}\p{N}_])(?:${alt})(?![\p{L}\p{N}_])`, "iu")
    : new RegExp(alt, "iu");
  return (t) => re.test(`${t.text ?? ""} ${t.author} ${t.author_name ?? ""} ${embedText(t)}`);
}

/** Searchable text of a quote, article or link card. */
function embedText({ embed: e }: Tweet) {
  if (!e) return "";
  if (e.kind === "quote") return `${e.text ?? ""} ${e.author} ${e.authorName ?? ""}`;
  if (e.kind === "article") return `${e.title} ${e.preview ?? ""}`;
  return `${e.title} ${e.description ?? ""} ${e.domain ?? ""}`;
}

const time = (t: Tweet) => (t.created_at ? Date.parse(t.created_at) : Number.NaN);

/** Sort by post date; tweets without a known date always go last. */
function sortByDate(list: Tweet[], sort: Sort) {
  if (sort === "saved") return list;
  const dir = sort === "newest" ? -1 : 1;
  return list.sort((a, b) => {
    const ta = time(a);
    const tb = time(b);
    const na = Number.isNaN(ta);
    const nb = Number.isNaN(tb);
    if (na || nb) return Number(na) - Number(nb);
    return (ta - tb) * dir;
  });
}

export function applyFilters(tweets: Tweet[], f: Filters) {
  const matches = buildMatcher(f.query, f.exact);
  const list = tweets.filter(
    (t) =>
      Boolean(t.deleted_at) === f.trash &&
      matchesKind(t, f.kind) &&
      matchesTags(t, f.selected, f.matchAll) &&
      !isExcluded(t, f.excluded) &&
      (!matches || matches(t)),
  );
  return sortByDate(list, f.sort);
}

/** Tag names with their usage count, most used first. */
export function countTags(tweets: Tweet[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const t of tweets) for (const g of t.tags) counts.set(g, (counts.get(g) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
