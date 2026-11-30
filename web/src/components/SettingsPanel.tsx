import { useEffect, useRef, useState } from "preact/hooks";
import { DEFAULTS, TAG_MATCHES, TAG_ORDERS, type Settings } from "../settings.ts";
import { Segmented } from "./Segmented.tsx";

const Gear = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

/** Gear button fixed at the bottom left, opening the settings panel. */
export function SettingsPanel({ settings, onChange }: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const limited = settings.tagLimit !== null;

  // Close on Escape or a click outside the panel.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div class="settings" ref={root}>
      {open && (
        <section class="settings-panel" aria-label="Settings">
          <h2>Tag suggestions</h2>
          <div class="setting">
            <span class="view-label">Show</span>
            <label class="setting-limit">
              <input
                type="checkbox"
                checked={limited}
                onChange={(e) => onChange({ tagLimit: e.currentTarget.checked ? DEFAULTS.tagLimit : null })}
              />
              <span>at most</span>
            </label>
            <input
              type="number"
              min={1}
              aria-label="Maximum number of tag suggestions"
              disabled={!limited}
              value={settings.tagLimit ?? ""}
              onInput={(e) => {
                const n = Math.floor(Number(e.currentTarget.value));
                if (n >= 1) onChange({ tagLimit: n });
              }}
            />
            <span class="muted">{limited ? "tags" : "all tags"}</span>
          </div>
          <div class="setting">
            <span class="view-label">Match</span>
            <Segmented label="How typed text matches tags" value={settings.tagMatch} options={TAG_MATCHES} onChange={(tagMatch) => onChange({ tagMatch })} />
          </div>
          <div class="setting">
            <span class="view-label">Order</span>
            <Segmented label="Order of tag suggestions" value={settings.tagOrder} options={TAG_ORDERS} onChange={(tagOrder) => onChange({ tagOrder })} />
          </div>
        </section>
      )}
      <button
        class={`settings-gear ${open ? "on" : ""}`}
        aria-label="Settings"
        aria-expanded={open}
        title="Settings"
        onClick={() => setOpen(!open)}
      >
        <Gear />
      </button>
    </div>
  );
}
