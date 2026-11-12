import type { Tweet } from "../api.ts";
import { Media } from "./Media.tsx";
import { TagEditor } from "./TagEditor.tsx";

function statusText(status: Tweet["status"]) {
  return status === "pending" ? "Not fetched yet (npm run enrich)" : `Tweet ${status}`;
}

export function Card({ tweet: t, tagNames, onTags }: {
  tweet: Tweet;
  tagNames: string[];
  onTags: (id: string, tags: string[]) => void;
}) {
  const date = t.created_at ? new Date(t.created_at).toLocaleDateString() : null;
  const ok = t.status === "ok";
  return (
    <article class={`card ${t.media.length ? "" : "text-only"} ${ok ? "" : "dim"}`}>
      {t.media.length > 0 && <Media tweet={t} />}
      {ok && t.text && <p class="text">{t.text}</p>}
      {!ok && <p class="text muted">{statusText(t.status)}</p>}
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
