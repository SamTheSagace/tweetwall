import { useLayoutEffect, useRef, useState } from "preact/hooks";

/**
 * Tweet text clamped to a few lines. When it's cut off, "show more" keeps the
 * same height but lets the text scroll, so the masonry layout doesn't jump.
 */
export function TweetText({ text, truncated, url }: { text: string; truncated: boolean; url: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);
  const [height, setHeight] = useState<number | null>(null);
  const expanded = height !== null;

  // Re-check when the card width changes (column count, window resize).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const check = () => setCut(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, expanded]);

  const toggle = () => setHeight(expanded ? null : (ref.current?.clientHeight ?? null));

  return (
    <>
      <p ref={ref} class={`text ${expanded ? "scroll" : ""}`} style={expanded ? { maxHeight: `${height}px` } : undefined}>
        {truncated ? `${text}…` : text}
      </p>
      {(cut || expanded || truncated) && (
        <div class="more-row">
          {(cut || expanded) && !truncated && (
            <button class="more" onClick={toggle} aria-expanded={expanded}>
              {expanded ? "show less" : "show more"}
            </button>
          )}
          {/* X only gives the first ~280 characters of long posts. */}
          {truncated && (
            <a class="more" href={url} target="_blank" rel="noreferrer" title="X only shares the start of long posts">
              read the full post on X ↗
            </a>
          )}
        </div>
      )}
    </>
  );
}
