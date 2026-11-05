import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { fetchTweets, mediaSrc, saveTags, type Tweet } from "./api.ts";

const UNTAGGED = "__untagged__";
const PAGE = 60;

export function App() {
  const [tweets, setTweets] = useState<Tweet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [matchAll, setMatchAll] = useState(true);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    fetchTweets().then(setTweets, (e) => setError(String(e)));
  }, []);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of tweets ?? []) for (const g of t.tags) counts.set(g, (counts.get(g) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [tweets]);
  const tagNames = useMemo(() => allTags.map(([n]) => n), [allTags]);
  const untaggedCount = useMemo(() => (tweets ?? []).filter((t) => !t.tags.length).length, [tweets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const tags = selected.filter((s) => s !== UNTAGGED);
    return (tweets ?? []).filter((t) => {
      if (selected.includes(UNTAGGED) && t.tags.length) return false;
      if (tags.length) {
        const has = (g: string) => t.tags.includes(g);
        if (matchAll ? !tags.every(has) : !tags.some(has)) return false;
      }
      if (q) {
        const hay = `${t.text ?? ""} ${t.author} ${t.author_name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tweets, selected, matchAll, query]);

  useEffect(() => setShown(PAGE), [selected, matchAll, query]);

  // Drop filters on tags that no longer exist (e.g. removed from their last tweet).
  useEffect(() => {
    setSelected((s) => s.filter((x) => x === UNTAGGED || tagNames.includes(x)));
  }, [tagNames]);

  const toggle = (name: string) =>
    setSelected((s) => (s.includes(name) ? s.filter((x) => x !== name) : [...s, name]));

  const updateTags = async (id: string, next: string[]) => {
    const prev = tweets!.find((t) => t.id === id)!.tags;
    const apply = (tags: string[]) =>
      setTweets((ts) => ts!.map((t) => (t.id === id ? { ...t, tags } : t)));
    apply(next);
    try {
      apply(await saveTags(id, next));
    } catch (e) {
      apply(prev);
      alert(String(e));
    }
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
    <>
      <header>
        <div class="bar">
          <h1>tweetwall</h1>
          <input
            class="search"
            type="search"
            placeholder="Search text or author…"
            value={query}
            onInput={(e) => setQuery(e.currentTarget.value)}
          />
          <span class="count">
            {filtered.length} / {tweets.length}
          </span>
        </div>
        <div class="filters">
          <button
            class={`chip ${selected.includes(UNTAGGED) ? "on" : ""}`}
            onClick={() => toggle(UNTAGGED)}
          >
            untagged <small>{untaggedCount}</small>
          </button>
          {allTags.map(([name, n]) => (
            <button class={`chip ${selected.includes(name) ? "on" : ""}`} onClick={() => toggle(name)}>
              {name} <small>{n}</small>
            </button>
          ))}
          {selected.length > 1 && (
            <button class="chip mode" onClick={() => setMatchAll(!matchAll)} title="How selected tags combine">
              match {matchAll ? "all" : "any"}
            </button>
          )}
          {selected.length > 0 && (
            <button class="chip clear" onClick={() => setSelected([])}>
              clear
            </button>
          )}
        </div>
      </header>
      <Masonry
        tweets={filtered.slice(0, shown)}
        tagNames={tagNames}
        onTags={updateTags}
        onEnd={() => setShown((n) => (n < filtered.length ? n + PAGE : n))}
      />
      {!filtered.length && <div class="empty">Nothing matches.</div>}
    </>
  );
}

/** Rough card height in "column-width units", used to balance columns. */
function estimate(t: Tweet) {
  const m = t.media[0];
  const media = m ? (m.height && m.width ? m.height / m.width : 1) : 0;
  const text = (t.text?.length ?? 40) / 300;
  return media + Math.min(text, m ? 0.4 : 3) + 0.25;
}

function useColumns() {
  const calc = () => Math.max(1, Math.floor((window.innerWidth - 16) / 300));
  const [n, setN] = useState(calc);
  useEffect(() => {
    const on = () => setN(calc());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return n;
}

function Masonry(props: {
  tweets: Tweet[];
  tagNames: string[];
  onTags: (id: string, tags: string[]) => void;
  onEnd: () => void;
}) {
  const n = useColumns();
  // Greedy "shortest column" placement: stable when more items are appended.
  const columns = useMemo(() => {
    const cols: Tweet[][] = Array.from({ length: n }, () => []);
    const heights = new Array(n).fill(0);
    for (const t of props.tweets) {
      const i = heights.indexOf(Math.min(...heights));
      cols[i].push(t);
      heights[i] += estimate(t);
    }
    return cols;
  }, [props.tweets, n]);

  const sentinel = useRef<HTMLDivElement>(null);
  const onEnd = useRef(props.onEnd);
  onEnd.current = props.onEnd;
  useEffect(() => {
    const io = new IntersectionObserver((e) => e[0].isIntersecting && onEnd.current(), {
      rootMargin: "1500px",
    });
    io.observe(sentinel.current!);
    return () => io.disconnect();
  }, []);

  return (
    <main>
      <div class="grid">
        {columns.map((col) => (
          <div class="col">
            {col.map((t) => (
              <Card key={t.id} tweet={t} tagNames={props.tagNames} onTags={props.onTags} />
            ))}
          </div>
        ))}
      </div>
      <div ref={sentinel} />
    </main>
  );
}

function Card({ tweet: t, tagNames, onTags }: {
  tweet: Tweet;
  tagNames: string[];
  onTags: (id: string, tags: string[]) => void;
}) {
  const date = t.created_at ? new Date(t.created_at).toLocaleDateString() : null;
  return (
    <article class={`card ${t.media.length ? "" : "text-only"} ${t.status !== "ok" ? "dim" : ""}`}>
      {t.media.length > 0 && <Media tweet={t} />}
      {t.status === "ok" ? (
        t.text && <p class="text">{t.text}</p>
      ) : (
        <p class="text muted">
          {t.status === "pending" ? "Not fetched yet (npm run enrich)" : `Tweet ${t.status}`}
        </p>
      )}
      <footer>
        <a href={t.url} target="_blank" rel="noreferrer" title="Open on X">
          <b>{t.author_name || t.author}</b> <span class="muted">@{t.author}</span>
        </a>
        {date && <span class="muted">{date}</span>}
      </footer>
      <TagEditor tags={t.tags} all={tagNames} onChange={(tags) => onTags(t.id, tags)} />
    </article>
  );
}

function Media({ tweet: t }: { tweet: Tweet }) {
  const [i, setI] = useState(0);
  const m = t.media[i];
  const ratio = m.width && m.height ? `${m.width} / ${m.height}` : undefined;
  const isMotion = m.type !== "photo" && m.video;
  return (
    <div class="media" style={{ aspectRatio: ratio }}>
      <a class="media-link" href={t.url} target="_blank" rel="noreferrer" title="Open on X">
        {isMotion ? (
          <video
            src={m.video}
            poster={mediaSrc(m)}
            muted
            loop
            playsInline
            preload="none"
            onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
            onMouseLeave={(e) => e.currentTarget.pause()}
          />
        ) : (
          <img src={mediaSrc(m)} loading="lazy" decoding="async" alt="" />
        )}
      </a>
      {m.type !== "photo" && <span class="badge">{m.type === "gif" ? "GIF" : "▶"}</span>}
      {t.media.length > 1 && (
        <div class="dots">
          {t.media.map((_, j) => (
            <button class={j === i ? "on" : ""} onClick={() => setI(j)} aria-label={`Media ${j + 1}`} />
          ))}
        </div>
      )}
    </div>
  );
}

function TagEditor({ tags, all, onChange }: {
  tags: string[];
  all: string[];
  onChange: (tags: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [hi, setHi] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const v = value.trim();
  const suggestions = all
    .filter((g) => !tags.includes(g) && g.toLowerCase().includes(v.toLowerCase()))
    .slice(0, 8);
  const exact = all.find((g) => g.toLowerCase() === v.toLowerCase());
  const options = [...suggestions, ...(v && !exact ? [`+ ${v}`] : [])];

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => setHi(0), [value]);

  const add = (name: string) => {
    name = name.startsWith("+ ") ? name.slice(2) : name;
    // Reuse an existing tag's spelling when it only differs by case.
    name = all.find((g) => g.toLowerCase() === name.toLowerCase()) ?? name;
    if (!tags.includes(name)) onChange([...tags, name]);
    setValue("");
  };

  return (
    <div class="tags">
      {tags.map((g) => (
        <span class="tag">
          {g}
          <button onClick={() => onChange(tags.filter((x) => x !== g))} aria-label={`Remove ${g}`}>
            ×
          </button>
        </span>
      ))}
      {open ? (
        <div class="tag-input">
          <input
            ref={input}
            value={value}
            placeholder="tag…"
            onInput={(e) => setValue(e.currentTarget.value)}
            onBlur={() => setTimeout(() => (setOpen(false), setValue("")), 120)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") (e.preventDefault(), setHi((h) => Math.min(h + 1, options.length - 1)));
              else if (e.key === "ArrowUp") (e.preventDefault(), setHi((h) => Math.max(h - 1, 0)));
              else if (e.key === "Enter" && options[hi]) (e.preventDefault(), add(options[hi]));
              else if (e.key === "Escape") (setOpen(false), setValue(""));
              else if (e.key === "Backspace" && !value && tags.length) onChange(tags.slice(0, -1));
            }}
          />
          {options.length > 0 && (
            <ul class="suggest">
              {options.map((o, j) => (
                <li class={j === hi ? "on" : ""} onMouseDown={(e) => (e.preventDefault(), add(o))}>
                  {o}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <button class="tag add" onClick={() => setOpen(true)}>
          + tag
        </button>
      )}
    </div>
  );
}
