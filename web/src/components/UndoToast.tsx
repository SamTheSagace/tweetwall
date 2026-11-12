import { useEffect, useState } from "preact/hooks";
import type { Change } from "../hooks/useTweets.ts";

const SHOW_MS = 6000;

/** True when a keypress should go to a text field (keep its native text undo). */
const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

/**
 * Ctrl/Cmd+Z undoes the last tag change, plus a short-lived message with an
 * Undo button after each change.
 */
export function UndoToast({ last, undo }: { last: Change | null; undo: () => Promise<string | null> }) {
  // An object, not a string: repeating the same text must still restart the timer.
  const [message, setMessage] = useState<{ text: string } | null>(null);
  const [canUndo, setCanUndo] = useState(false);

  const flash = (text: string, undoable: boolean) => {
    setMessage({ text });
    setCanUndo(undoable);
  };

  // A new change shows its message.
  useEffect(() => {
    if (last) flash(last.label, true);
  }, [last]);

  // Hide after a while; every new message restarts the timer.
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [message]);

  const runUndo = async () => {
    const label = await undo();
    if (label) flash(`Undone: ${label}`, false);
  };

  // No deps on purpose: re-subscribing each render keeps `runUndo` current, and it's cheap.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !isTyping(e.target)) {
        e.preventDefault();
        void runUndo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!message) return null;
  return (
    <output class="toast">
      <span>{message.text}</span>
      {canUndo && last && (
        <button onClick={runUndo}>
          Undo <kbd>Ctrl+Z</kbd>
        </button>
      )}
    </output>
  );
}
