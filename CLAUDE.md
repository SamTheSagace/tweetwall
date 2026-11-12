# tweetwall: notes for Claude

## GitHub access (cloud sessions)
- Repo: `SamTheSagace/tweetwall` (private). The Claude GitHub App is granted access to **this repo only**.
- `gh` CLI is not logged in inside cloud sandboxes; use the `add_repo` tool (access: push) to attach the repo, then push with git.
- For any other/new repo: the owner must first add it under GitHub → Settings → Applications → Claude → Configure → Repository access (or via https://claude.ai/connect-github). Ask before assuming access.

## Project
- Local-only personal app; never commit anything in `data/` except `bookmarks.sample.json` (private bookmarks, DB, media).
- Stack: Hono + node:sqlite (built-in, no native deps) (`server/`), Vite + Preact (`web/`), scripts in `scripts/` (import, enrich).
- `npm run typecheck` before committing.
- Roadmap: v2 LLM tag suggestions + yes/no review page; later a "save to tweetwall" browser extension.
- Idea, if the tag list gets long: replace the tag chip row (`web/src/components/TagFilter.tsx`) with a searchable multi-select dropdown (an "untagged" entry, matching any of the selected tags). The chips are fine for now.
