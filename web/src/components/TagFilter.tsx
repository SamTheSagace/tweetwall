import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { UNTAGGED } from "../filters.ts";

/**
 * Tag chips: click to show only a tag, shift-click to hide the tweets that have
 * it. Cut to two lines until "show more"; the controls always stay visible.
 */
export function TagFilter(props: {
  tags: [string, number][];
  untaggedCount: number;
  selected: string[];
  excluded: string[];
  matchAll: boolean;
  onToggle: (name: string, exclude: boolean) => void;
  onMatchAll: (v: boolean) => void;
  onClear: () => void;
  /** Extra chips, always visible after the other controls. */
  children?: ComponentChildren;
}) {
  const { selected, excluded } = props;
  const box = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [cut, setCut] = useState(false);

  // Re-check when the tags or the controls change (they share the second line)
  // and when the width changes.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || expanded) return;
    const check = () => setCut(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [props.tags, props.untaggedCount, selected, excluded, props.children, expanded]);

  const chip = (name: string, label: string, n: number) => {
    const on = selected.includes(name);
    const off = excluded.includes(name);
    return (
      <button
        key={name}
        class={`chip ${on ? "on" : ""} ${off ? "excluded" : ""}`}
        aria-pressed={on || off}
        aria-label={off ? `Hiding ${label}` : undefined}
        title={off ? "Hidden. Click to show again" : "Shift-click to hide"}
        // Shift-click would otherwise select the page's text.
        onMouseDown={(e) => e.shiftKey && e.preventDefault()}
        onClick={(e) => props.onToggle(name, e.shiftKey)}
      >
        <span class="chip-name">{label}</span> <small>{n}</small>
      </button>
    );
  };
  return (
    <div class={`filters ${expanded ? "expanded" : ""}`} ref={box}>
      {/* First in the markup so it can float at the end of the second line. */}
      <div class="filter-controls">
        {selected.length > 1 && (
          <button class="chip mode" onClick={() => props.onMatchAll(!props.matchAll)} title="How selected tags combine">
            match {props.matchAll ? "all" : "any"}
          </button>
        )}
        {selected.length + excluded.length > 0 && (
          <button class="chip clear" onClick={props.onClear}>
            clear
          </button>
        )}
        {(cut || expanded) && (
          <button class="chip more-tags" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            {expanded ? "show less" : "show more"}
          </button>
        )}
        {props.children}
      </div>
      {chip(UNTAGGED, "untagged", props.untaggedCount)}
      {props.tags.map(([name, n]) => chip(name, name, n))}
    </div>
  );
}
