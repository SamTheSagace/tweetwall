import { useEffect, useRef, useState } from "preact/hooks";
import { suggestTags, useSettings } from "../settings.ts";

/**
 * Tag picker + "tag all N": adds one tag to every tweet the current filters
 * show, or only to the hand-picked ones when some cards are selected.
 */
export function BulkTag({ value, onValue: setValue, count, picking, tagNames, onApply }: {
  value: string;
  onValue: (value: string) => void;
  count: number;
  /** True when `count` is the number of hand-picked cards rather than all results. */
  picking: boolean;
  tagNames: string[];
  onApply: (tag: string) => Promise<number>;
}) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const [busy, setBusy] = useState(false);

  // Reuse an existing tag's spelling when it only differs by case.
  const raw = value.trim();
  const tag = tagNames.find((g) => g.toLowerCase() === raw.toLowerCase()) ?? raw;
  const options = suggestTags(tagNames, raw, (g) => g === tag, useSettings());
  const plural = (n: number) => (n === 1 ? "" : "s");
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => setHi(-1), [value]);
  // The list scrolls: keep the keyboard-highlighted option visible.
  useEffect(() => list.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" }), [hi]);

  const pick = (name: string) => {
    setValue(name);
    setOpen(false);
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!tag || !count || !confirm(`Add the tag "${tag}" to ${count} ${picking ? "selected " : ""}tweet${plural(count)}?`)) return;
    setBusy(true);
    try {
      const added = await onApply(tag);
      // Success shows in the undo message; only explain when nothing changed.
      if (!added) alert(`Every one of these tweets already has "${tag}".`);
      setValue("");
    } catch (err) {
      alert(String(err));
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setOpen(true);
        setHi((h) => Math.min(h + 1, options.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setHi((h) => Math.max(h - 1, 0));
        break;
      case "Enter":
        // Enter on a highlighted suggestion picks it; otherwise it submits the form.
        if (open && options[hi]) {
          e.preventDefault();
          pick(options[hi]);
        }
        break;
      case "Escape":
        if (open) setOpen(false);
        else setValue("");
        break;
    }
  };

  const showList = open && options.length > 0;

  return (
    <form class="bulk-form" onSubmit={submit}>
      <div class="bulk-picker">
        <input
          value={value}
          placeholder="tag…"
          aria-label="Tag to add to the results or selected tweets"
          role="combobox"
          aria-expanded={showList}
          aria-controls="bulk-tag-list"
          autocomplete="off"
          disabled={busy}
          onInput={(e) => {
            setValue(e.currentTarget.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          // Delay so a click on a suggestion lands before the list disappears.
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        {value && !busy && (
          <button type="button" class="bulk-clear" aria-label="Clear tag" onClick={() => setValue("")}>
            ×
          </button>
        )}
        {showList && (
          <ul class="suggest bulk-suggest" id="bulk-tag-list" role="listbox" ref={list}>
            {options.map((o, j) => (
              <li
                key={o}
                role="option"
                aria-selected={j === hi}
                class={j === hi ? "on" : ""}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
              >
                {o}
              </li>
            ))}
          </ul>
        )}
      </div>
      <button class="chip bulk" type="submit" disabled={busy || !tag || !count}>
        + tag all {picking && "selected "}{count}
      </button>
    </form>
  );
}
