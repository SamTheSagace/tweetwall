import { useEffect, useId, useRef, useState } from "preact/hooks";
import { suggestTags, useSettings } from "../settings.ts";

export function TagEditor({ tags, all, onChange }: {
  tags: string[];
  all: string[];
  onChange: (tags: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [hi, setHi] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const list = useRef<HTMLUListElement>(null);
  const settings = useSettings();

  const v = value.trim();
  const suggestions = suggestTags(all, v, (g) => tags.includes(g), settings);
  const exact = all.some((g) => g.toLowerCase() === v.toLowerCase());
  const options = [...suggestions, ...(v && !exact ? [`+ ${v}`] : [])];

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => setHi(0), [value]);
  // The list scrolls: keep the keyboard-highlighted option visible.
  useEffect(() => list.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" }), [hi]);

  const close = () => {
    setOpen(false);
    setValue("");
  };

  const add = (name: string) => {
    name = name.startsWith("+ ") ? name.slice(2) : name;
    // Reuse an existing tag's spelling when it only differs by case.
    name = all.find((g) => g.toLowerCase() === name.toLowerCase()) ?? name;
    if (!tags.includes(name)) onChange([...tags, name]);
    setValue("");
  };

  const onKeyDown = (e: KeyboardEvent) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setHi((h) => Math.min(h + 1, options.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setHi((h) => Math.max(h - 1, 0));
        break;
      case "Enter":
        if (options[hi]) {
          e.preventDefault();
          add(options[hi]);
        }
        break;
      case "Escape":
        close();
        break;
    }
  };

  return (
    <div class="tags">
      {tags.map((g) => (
        <span class="tag" key={g}>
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
            role="combobox"
            aria-expanded={options.length > 0}
            aria-controls={listId}
            onInput={(e) => setValue(e.currentTarget.value)}
            // Delay so a click on a suggestion lands before the list disappears.
            onBlur={() => setTimeout(close, 120)}
            onKeyDown={onKeyDown}
          />
          {options.length > 0 && (
            <ul class="suggest" id={listId} role="listbox" ref={list}>
              {options.map((o, j) => (
                <li
                  key={o}
                  role="option"
                  aria-selected={j === hi}
                  class={j === hi ? "on" : ""}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    add(o);
                  }}
                >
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
