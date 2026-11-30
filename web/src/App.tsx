import { useEffect, useMemo, useState } from "preact/hooks";
import { BulkTag } from "./components/BulkTag.tsx";
import { Masonry } from "./components/Masonry.tsx";
import { Segmented } from "./components/Segmented.tsx";
import { SettingsPanel } from "./components/SettingsPanel.tsx";
import { TagFilter } from "./components/TagFilter.tsx";
import { UndoToast } from "./components/UndoToast.tsx";
import { applyFilters, countTags, KINDS, MATCHES, SORTS, UNTAGGED, type Kind, type Sort } from "./filters.ts";
import { useTweets } from "./hooks/useTweets.ts";
import { SettingsContext, usePersistedSettings } from "./settings.ts";

const PAGE = 60;

export function App() {
  const { tweets, error, updateTags, bulkAddTag, trash, trashMany, last, undo } = useTweets();
  const [showTrash, setShowTrash] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [matchAll, setMatchAll] = useState(true);
  const [query, setQuery] = useState("");
  const [match, setMatch] = useState<"contains" | "exact">("contains");
  const [sort, setSort] = useState<Sort>("saved");
  const [kind, setKind] = useState<Kind>("all");
  const [shown, setShown] = useState(PAGE);
  const [settings, updateSettings] = usePersistedSettings();

  // Tag counts and totals only consider tweets that aren't in the trash.
  const live = useMemo(() => (tweets ?? []).filter((t) => !t.deleted_at), [tweets]);
  const trashCount = (tweets?.length ?? 0) - live.length;
  // Tweets that could not be fetched: deleted/protected ("unavailable") or failing ("error").
  const broken = useMemo(() => live.filter((t) => t.status === "unavailable" || t.status === "error"), [live]);

  const cleanUp = () => {
    const n = broken.length;
    if (confirm(`Move ${n} tweet${n === 1 ? "" : "s"} that can't be loaded to the trash? You can restore them from there.`))
      void trashMany(broken.map((t) => t.id), true);
  };
  const allTags = useMemo(() => countTags(live), [live]);
  const tagNames = useMemo(() => allTags.map(([n]) => n), [allTags]);
  const untaggedCount = useMemo(() => live.filter((t) => !t.tags.length).length, [live]);

  const filtered = useMemo(
    () => applyFilters(tweets ?? [], { query, exact: match === "exact", selected, matchAll, kind, sort, trash: showTrash }),
    [tweets, query, match, selected, matchAll, kind, sort, showTrash],
  );

  useEffect(() => setShown(PAGE), [selected, matchAll, query, match, sort, kind, showTrash]);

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
    <SettingsContext.Provider value={settings}>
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
              {filtering && !showTrash && (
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
                {filtered.length} / {showTrash ? `${trashCount} in trash` : `${live.length} tweets`}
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
            {broken.length > 0 && !showTrash && (
              <button class="chip trash-toggle" onClick={cleanUp} title="Unavailable or failing tweets">
                clean up {broken.length} broken
              </button>
            )}
            <button
              class={`chip trash-toggle ${showTrash ? "on" : ""}`}
              aria-pressed={showTrash}
              onClick={() => setShowTrash(!showTrash)}
            >
              {showTrash ? "← back to tweets" : "trash"} <small>{trashCount}</small>
            </button>
          </div>
        </div>
      </header>
      <Masonry
        tweets={filtered.slice(0, shown)}
        tagNames={tagNames}
        onTags={updateTags}
        onTrash={trash}
        onEnd={() => setShown((n) => (n < filtered.length ? n + PAGE : n))}
      />
      {!filtered.length && <div class="empty">{showTrash && !trashCount ? "The trash is empty." : "Nothing matches."}</div>}
      <UndoToast last={last} undo={undo} />
      <SettingsPanel settings={settings} onChange={updateSettings} />
    </SettingsContext.Provider>
  );
}
