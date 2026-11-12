import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Tweet } from "../api.ts";
import { Card } from "./Card.tsx";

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

export function Masonry(props: {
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
        {columns.map((col, i) => (
          // Columns have no identity beyond their position.
          <div class="col" key={i}>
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
