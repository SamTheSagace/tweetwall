import { useEffect, useMemo, useState } from "preact/hooks";
import { BulkTag } from "./components/BulkTag.tsx";
import { Masonry } from "./components/Masonry.tsx";
import { Segmented } from "./components/Segmented.tsx";
import { TagFilter } from "./components/TagFilter.tsx";
import { UndoToast } from "./components/UndoToast.tsx";
import { applyFilters, countTags, KINDS, MATCHES, SORTS, UNTAGGED, type Kind, type Sort } from "./filters.ts";
import { useTweets } from "./hooks/useTweets.ts";

const PAGE = 60;

export function App() {
  const { tweets, error, updateTags, bulkAddTag, last, undo } = useTweets();
  const [selected, setSelected] = useState<string[]>([]);
  const [matchAll, setMatchAll] = useState(true);
  const [query, setQuery] = useState("");
  const [match, setMatch] = useState<"contains" | "exact">("contains");
  const [sort, setSort] = useState<Sort>("saved");
  const [kind, setKind] = useState<Kind>("all");
  const [shown, setShown] = useState(PAGE);

  const allTags = useMemo(() => countTags(tweets ?? []), [tweets]);
  const tagNames = useMemo(() => allTags.map(([n]) => n), [allTags]);
  const untaggedCount = useMemo(() => (tweets ?? []).filter((t) => !t.tags.length).length, [tweets]);

  const filtered = useMemo(
    () => applyFilters(tweets ?? [], { query, exact: match === "exact", selected, matchAll, kind, sort }),
    [tweets, query, match, selected, matchAll, kind, sort],
  );

  useEffect(() => setShown(PAGE), [selected, matchAll, query, match, sort, kind]);

  const filtering = query.trim() !== "" || selected.length > 0 || kind !== "all";

  // Drop filters on tags that no longer exist (e.g. removed from their last tweet).
  useEffect(() => {
    // Keep the same array when nothing changes: a new one would count as a filter
    // change and reset infinite scroll back to the first page.
    setSelected((s) => {
      const kept = s.filter((x) => x === UNTAGGED || tagNames.includes(x));
      return kept.length === s.length ? s : kept;
    });
  }, [tagNames]);

  // "untagged" and real tags can never match together, so picking one clears the other.
  const toggle = (name: string) =>
    setSelected((s) => {
      if (s.includes(name)) return s.filter((x) => x !== name);
      if (name === UNTAGGED) return [UNTAGGED];
      return [...s.filter((x) => x !== UNTAGGED), name];
    });

  if (error)
    return (
      <div class="empty">
        Can't reach the API ({error}).<br />
        Check the <code>[api]</code> lines in the terminal running <code>npm run dev</code>.
      </div>
    );
  if (!tweets) return <div class="empty">Loading…</div>;
  if (!tweets.length)
    return (
      <div class="empty">
        No tweets yet. Run <code>npm run import</code> then <code>npm run enrich</code>.
      </div>
    );

  return (
    <>
      <header>
        <div class="bar">
          <div class="side">
            <h1>tweetwall</h1>
            <TagFilter
              tags={allTags}
              untaggedCount={untaggedCount}
              selected={selected}
              matchAll={matchAll}
              onToggle={toggle}
              onMatchAll={setMatchAll}
              onClear={() => setSelected([])}
            />
          </div>
          <search class="search-panel">
            <div class="search-row">
              <input
                class="search"
                type="search"
                aria-label="Search tweets"
                placeholder="Search… (commas = any of: malfoid, draco)"
                value={query}
                onInput={(e) => setQuery(e.currentTarget.value)}
              />
              {filtering && (
                <BulkTag
                  count={filtered.length}
                  tagNames={tagNames}
                  onApply={(tag) => bulkAddTag(tag, filtered.map((t) => t.id))}
                />
              )}
              <Segmented label="Search match" value={match} options={MATCHES} onChange={setMatch} />
            </div>
            <div class="search-meta">
              <span class="count">
                {filtered.length} / {tweets.length} tweets
              </span>
            </div>
          </search>
          <div class="view">
            <div class="view-group">
              <span class="view-label">Sort</span>
              <Segmented label="Sort by post date" value={sort} options={SORTS} onChange={setSort} />
            </div>
            <div class="view-group">
              <span class="view-label">Show</span>
              <Segmented label="Content" value={kind} options={KINDS} onChange={setKind} />
            </div>
          </div>
        </div>
      </header>
      <Masonry
        tweets={filtered.slice(0, shown)}
        tagNames={tagNames}
        onTags={updateTags}
        onEnd={() => setShown((n) => (n < filtered.length ? n + PAGE : n))}
      />
      {!filtered.length && <div class="empty">Nothing matches.</div>}
      <UndoToast last={last} undo={undo} />
    </>
  );
}
