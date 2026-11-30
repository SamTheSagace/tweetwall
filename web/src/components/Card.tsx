import type { Tweet } from "../api.ts";
import { Embed } from "./Embed.tsx";
import { Media } from "./Media.tsx";
import { TagEditor } from "./TagEditor.tsx";
import { TweetText } from "./TweetText.tsx";

function statusText(status: Tweet["status"]) {
  return status === "pending" ? "Not fetched yet (npm run enrich)" : `Tweet ${status}`;
}

const TrashIcon = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" />
  </svg>
);

export function Card({ tweet: t, tagNames, onTags, onTrash }: {
  tweet: Tweet;
  tagNames: string[];
  onTags: (id: string, tags: string[]) => void;
  onTrash: (id: string, trashed: boolean) => void;
}) {
  const trashed = Boolean(t.deleted_at);
  const date = t.created_at ? new Date(t.created_at).toLocaleDateString() : null;
  const ok = t.status === "ok";
  return (
    <article class={`card ${t.media.length || t.embed ? "" : "text-only"} ${ok ? "" : "dim"}`}>
      {t.media.length > 0 && <Media tweet={t} />}
      <button
        class={`trash-btn ${trashed ? "restore" : ""}`}
        onClick={() => onTrash(t.id, !trashed)}
        title={trashed ? "Restore" : "Move to trash"}
        aria-label={trashed ? "Restore" : "Move to trash"}
      >
        {trashed ? "restore" : <TrashIcon />}
      </button>
      {ok && t.text && <TweetText text={t.text} truncated={t.truncated} url={t.url} />}
      {!ok && <p class="text muted">{statusText(t.status)}</p>}
      {t.embed && <Embed embed={t.embed} />}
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
