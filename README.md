# tweetwall

A full-screen grid of my X bookmarks, with manual tags and tag filtering. It runs locally only.

## Setup

```bash
npm install   # needs Node >= 22.13 (see .nvmrc)
```

Put your list in `data/bookmarks.json` (see `data/bookmarks.sample.json` for the format).
Everything in `data/` except the sample is gitignored, so your list, the database and the media never get committed.

## Usage

```bash
npm run import    # load data/bookmarks.json into the local DB (safe to re-run, it upserts by id)
npm run enrich    # fetch text + images for new tweets (~1 tweet/s, resumable, safe to stop with Ctrl+C)
npm run dev       # http://localhost:5173
```

`npm run enrich -- --retry-errors` retries failed tweets. `npm run enrich -- --limit 50` does a small batch.

## How it works

- `server/`: Hono + built-in `node:sqlite` (`data/tweetwall.db`). Serves `/api` and `/media`.
- `scripts/`: `import` reads the JSON into the DB. `enrich` fetches text and media from X's embed endpoint, with fxtwitter as a fallback, and saves images to `data/media/`.
- `web/`: a Vite + Preact masonry grid. Tags are free strings: typing a tag reuses an existing one (case-insensitive) or creates a new one. A tag is deleted once no tweet uses it.

## Backup

Tags live in `data/tweetwall.db`. Copy that file somewhere safe from time to time.
