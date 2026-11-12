import { UNTAGGED } from "../filters.ts";

export function TagFilter(props: {
  tags: [string, number][];
  untaggedCount: number;
  selected: string[];
  matchAll: boolean;
  onToggle: (name: string) => void;
  onMatchAll: (v: boolean) => void;
  onClear: () => void;
}) {
  const { selected } = props;
  const chip = (name: string, label: string, n: number) => (
    <button key={name} class={`chip ${selected.includes(name) ? "on" : ""}`} onClick={() => props.onToggle(name)}>
      {label} <small>{n}</small>
    </button>
  );
  return (
    <div class="filters">
      {chip(UNTAGGED, "untagged", props.untaggedCount)}
      {props.tags.map(([name, n]) => chip(name, name, n))}
      {selected.length > 1 && (
        <button class="chip mode" onClick={() => props.onMatchAll(!props.matchAll)} title="How selected tags combine">
          match {props.matchAll ? "all" : "any"}
        </button>
      )}
      {selected.length > 0 && (
        <button class="chip clear" onClick={props.onClear}>
          clear
        </button>
      )}
    </div>
  );
}
