import { useState } from "preact/hooks";
import { mediaSrc, type Tweet } from "../api.ts";

export function Media({ tweet: t }: { tweet: Tweet }) {
  const [i, setI] = useState(0);
  const m = t.media[i];
  const ratio = m.width && m.height ? `${m.width} / ${m.height}` : undefined;
  const isMotion = m.type !== "photo" && m.video;
  return (
    <div class="media" style={{ aspectRatio: ratio }}>
      <a class="media-link" href={t.url} target="_blank" rel="noreferrer" title="Open on X">
        {isMotion ? (
          <video
            src={m.video}
            poster={mediaSrc(m)}
            muted
            loop
            playsInline
            preload="none"
            onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
            onMouseLeave={(e) => e.currentTarget.pause()}
          />
        ) : (
          <img src={mediaSrc(m)} loading="lazy" decoding="async" alt="" />
        )}
      </a>
      {m.type !== "photo" && <span class="badge">{m.type === "gif" ? "GIF" : "▶"}</span>}
      {t.media.length > 1 && (
        <div class="dots">
          {t.media.map((item, j) => (
            <button
              key={item.remote}
              class={j === i ? "on" : ""}
              onClick={() => setI(j)}
              aria-label={`Media ${j + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
