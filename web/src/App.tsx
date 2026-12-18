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
  const [excluded, setExcluded] = useState<string[]>([]);
  const [matchAll, setMatchAll] = useState(true);
  const [query, setQuery] = useState("");
  const [match, setMatch] = useState<"contains" | "exact">("contains");
  const [sort, setSort] = useState<Sort>("saved");
  const [kind, setKind] = useState<Kind>("all");
  const [bulkTag, setBulkTag] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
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
    () => applyFilters(tweets ?? [], { query, exact: match === "exact", selected, matchAll, excluded, kind, sort, trash: showTrash }),
    [tweets, query, match, selected, matchAll, excluded, kind, sort, showTrash],
  );

  useEffect(() => setShown(PAGE), [selected, matchAll, excluded, query, match, sort, kind, showTrash]);

  // Cards can be picked by hand while a bulk tag is chosen. Only picked cards the
  // filters still show count, so hidden tweets are never tagged.
  const canBulkTag = !showTrash;
  const picking = canBulkTag && bulkTag.trim() !== "";
  const pickedIds = picking ? filtered.filter((t) => picked.has(t.id)).map((t) => t.id) : [];
  const bulkIds = pickedIds.length ? pickedIds : filtered.map((t) => t.id);

  useEffect(() => {
    if (!canBulkTag) setBulkTag("");
  }, [canBulkTag]);
  useEffect(() => {
    if (!picking) setPicked(new Set());
  }, [picking]);

  const togglePick = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  // Drop filters on tags that no longer exist (e.g. removed from their last tweet).
  useEffect(() => {
    // Keep the same array when nothing changes: a new one would count as a filter
    // change and reset infinite scroll back to the first page.
    const prune = (s: string[]) => {
      const kept = s.filter((x) => x === UNTAGGED || tagNames.includes(x));
      return kept.length === s.length ? s : kept;
    };
    setSelected(prune);
    setExcluded(prune);
  }, [tagNames]);

  // "untagged" and real tags can never match together, so picking one clears the other.
  // Shift-click excludes a tag (also a selected one); any click on an excluded tag resets it.
  const toggle = (name: string, exclude: boolean) => {
    if (excluded.includes(name)) return setExcluded(excluded.filter((x) => x !== name));
    if (exclude) {
      setSelected(selected.filter((x) => x !== name));
      return setExcluded([...excluded, name]);
    }
    setSelected((s) => {
      if (s.includes(name)) return s.filter((x) => x !== name);
      if (name === UNTAGGED) return [UNTAGGED];
      return [...s.filter((x) => x !== UNTAGGED), name];
    });
  };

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
              excluded={excluded}
              matchAll={matchAll}
              onToggle={toggle}
              onMatchAll={setMatchAll}
              onClear={() => {
                setSelected([]);
                setExcluded([]);
              }}
            >
              <button class={`chip ${showTrash ? "on" : ""}`} aria-pressed={showTrash} onClick={() => setShowTrash(!showTrash)}>
                {showTrash ? "← back to tweets" : "trash"} <small>{trashCount}</small>
              </button>
            </TagFilter>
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
              {canBulkTag && (
                <BulkTag
                  value={bulkTag}
                  onValue={setBulkTag}
                  count={bulkIds.length}
                  picking={pickedIds.length > 0}
                  tagNames={tagNames}
                  onApply={(tag) => bulkAddTag(tag, bulkIds)}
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
          </div>
        </div>
      </header>
      <Masonry
        tweets={filtered.slice(0, shown)}
        tagNames={tagNames}
        onTags={updateTags}
        onTrash={trash}
        picked={picking ? picked : null}
        onPick={togglePick}
        onEnd={() => setShown((n) => (n < filtered.length ? n + PAGE : n))}
      />
      {!filtered.length && <div class="empty">{showTrash && !trashCount ? "The trash is empty." : "Nothing matches."}</div>}
      <UndoToast last={last} undo={undo} />
      <SettingsPanel settings={settings} onChange={updateSettings} />
    </SettingsContext.Provider>
  );
}
