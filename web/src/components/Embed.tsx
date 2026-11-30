import { mediaSrc, type ArticleEmbed, type Embed as EmbedData, type LinkEmbed, type MediaItem, type QuoteEmbed } from "../api.ts";

const QuoteIcon = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M17 1l4 4-4 4" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <path d="M7 23l-4-4 4-4" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </svg>
);

const ArticleIcon = () => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
  </svg>
);

const ratio = (m: MediaItem) => (m.width && m.height ? `${m.width} / ${m.height}` : undefined);

/** The embed's picture, keeping its shape (capped in CSS so tall ones don't take over). */
const Picture = ({ m, badge }: { m: MediaItem; badge?: string }) => (
  <div class="embed-pic" style={{ aspectRatio: ratio(m) }}>
    <img src={mediaSrc(m)} loading="lazy" decoding="async" alt="" />
    {badge && <span class="badge">{badge}</span>}
  </div>
);

/** Only the first quoted media is shown: mark videos/GIFs, or how many more there are. */
function mediaBadge(media: MediaItem[]) {
  if (media[0].type === "gif") return "GIF";
  if (media[0].type === "video") return "▶";
  return media.length > 1 ? `+${media.length - 1}` : undefined;
}

function Quote({ e }: { e: QuoteEmbed }) {
  if (e.unavailable)
    return (
      <a class="embed quote unavailable" href={e.url} target="_blank" rel="noreferrer" title="Open the quoted tweet on X">
        <span class="embed-kind"><QuoteIcon /> Quote</span>
        <span class="muted">Quoted tweet from @{e.author} is unavailable</span>
      </a>
    );
  const first = e.media[0];
  return (
    <a class="embed quote" href={e.url} target="_blank" rel="noreferrer" title="Open the quoted tweet on X">
      <span class="embed-kind">
        <QuoteIcon /> <b>{e.authorName || e.author}</b> <span>@{e.author}</span>
      </span>
      {e.text && <span class="embed-text">{e.text}</span>}
      {first && <Picture m={first} badge={mediaBadge(e.media)} />}
    </a>
  );
}

const Article = ({ e }: { e: ArticleEmbed }) => (
  <a class="embed article" href={e.url} target="_blank" rel="noreferrer" title="Read the article on X">
    {e.cover && <Picture m={e.cover} />}
    <span class="embed-body">
      <span class="embed-kind"><ArticleIcon /> Article</span>
      <span class="embed-title">{e.title}</span>
      {e.preview && <span class="embed-desc">{e.preview}</span>}
    </span>
  </a>
);

function Link({ e }: { e: LinkEmbed }) {
  // Wide images go on top (like X's large cards); square-ish ones become a thumbnail.
  const wide = !!e.image?.width && !!e.image.height && e.image.width / e.image.height > 1.3;
  return (
    <a class={`embed link ${wide ? "" : "compact"}`} href={e.url} target="_blank" rel="noreferrer" title={e.url}>
      {e.image && (wide ? <Picture m={e.image} /> : <img class="embed-thumb" src={mediaSrc(e.image)} loading="lazy" alt="" />)}
      <span class="embed-body">
        {e.domain && <span class="embed-kind">{e.domain}</span>}
        <span class="embed-title">{e.title}</span>
        {e.description && <span class="embed-desc">{e.description}</span>}
      </span>
    </a>
  );
}

/** Quoted tweet, X article or link card, shown as a box inside the card. */
export function Embed({ embed }: { embed: EmbedData }) {
  if (embed.kind === "quote") return <Quote e={embed} />;
  if (embed.kind === "article") return <Article e={embed} />;
  return <Link e={embed} />;
}
