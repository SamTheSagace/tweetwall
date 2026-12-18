import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Tweet } from "../api.ts";
import { Card } from "./Card.tsx";

const GAP = 8; // px, matches .col gap in style.css

/** Rough card height in "column-width units", for cards not rendered yet. */
function estimate(t: Tweet) {
  const m = t.media[0];
  const text = (t.text?.length ?? 40) / 300;
  if (!m) return Math.min(text, 3) + 0.25;
  const ratio = m.height && m.width ? m.height / m.width : 1;
  return ratio + Math.min(text, 0.4) + 0.25;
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

export function Masonry(props: {
  tweets: Tweet[];
  tagNames: string[];
  onTags: (id: string, tags: string[]) => void;
  onTrash: (id: string, trashed: boolean) => void;
  /** Ids of the hand-picked tweets, or null when cards aren't selectable. */
  picked: Set<string> | null;
  onPick: (id: string) => void;
  onEnd: () => void;
}) {
  const n = useColumns();
  const colEls = useRef<(HTMLDivElement | null)[]>([]);
  // Which column each tweet was placed in. Placed cards never move.
  const assigned = useRef(new Map<string, number>());
  const prev = useRef<{ ids: string[]; n: number }>({ ids: [], n });

  // Greedy "shortest column" placement. When more tweets are appended (infinite
  // scroll), start from the columns' real rendered heights rather than summed
  // estimates, so estimation errors don't pile up and neighbours stay close in
  // the order. Any other change (filters, sort, a tweet leaving the list,
  // resize) lays everything out again.
  const columns = useMemo(() => {
    const ids = props.tweets.map((t) => t.id);
    const old = prev.current;
    const appended = old.n === n && old.ids.length <= ids.length && old.ids.every((id, i) => ids[i] === id);
    if (!appended) assigned.current = new Map();
    prev.current = { ids, n };

    const width = colEls.current[0]?.offsetWidth || 300;
    const heights = Array.from({ length: n }, (_, i) => (appended ? colEls.current[i]?.offsetHeight ?? 0 : 0));
    for (const t of props.tweets) {
      if (assigned.current.has(t.id)) continue;
      const i = heights.indexOf(Math.min(...heights));
      assigned.current.set(t.id, i);
      heights[i] += estimate(t) * width + GAP;
    }

    // Columns have no identity beyond their position, hence the positional key.
    const cols = Array.from({ length: n }, (_, i) => ({ key: `col-${i}`, tweets: [] as Tweet[] }));
    for (const t of props.tweets) cols[assigned.current.get(t.id)!].tweets.push(t);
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

  const card = (t: Tweet) => (
    <Card
      key={t.id}
      tweet={t}
      tagNames={props.tagNames}
      onTags={props.onTags}
      onTrash={props.onTrash}
      selectable={props.picked !== null}
      picked={props.picked?.has(t.id) ?? false}
      onPick={props.onPick}
    />
  );

  return (
    <main>
      <div class="grid">
        {columns.map((col, i) => (
          <div
            class="col"
            key={col.key}
            ref={(el) => {
              colEls.current[i] = el;
            }}
          >
            {col.tweets.map(card)}
          </div>
        ))}
      </div>
      <div ref={sentinel} />
    </main>
  );
}
