# Nestfeed — YouTube Organize

Browser extension (Chrome, Firefox, Safari/iOS) that organizes YouTube channels into groups. Built with [Plasmo](https://docs.plasmo.com/), React 19, Tailwind CSS v4 and TanStack Query. [Bun](https://bun.sh) is the package manager, script runner and test runner.

## Getting started

```bash
cp .env.example .env   # set PLASMO_PUBLIC_GROUPIFY_URL
bun install
bun run dev            # Chrome MV3 → load build/chrome-mv3-dev
bun run dev:firefox    # Firefox MV2
```

`bun run dev` runs the Tailwind watcher and `plasmo dev` together.

## Scripts

| Command | What it does |
| --- | --- |
| `bun run build:chrome` | Production build for Chrome (`build/chrome-mv3-prod`) |
| `bun run build:firefox` | Production build for Firefox (`build/firefox-mv2-prod`) |
| `bun run release:chrome` | Chrome build + manifest checks + `build/nestfeed-chrome-<version>.zip` (upload to the Chrome Web Store) |
| `bun run release:firefox` | Firefox build + `web-ext lint` + `build/nestfeed-firefox-<version>.zip` (upload to AMO) + `build/nestfeed-source-<version>.zip` (source for AMO review) |
| `bun run build:ios` | Safari build + sync to the Xcode project |
| `bun run package` | Zip the last build for store upload |
| `bun test` | Unit tests (happy-dom + Testing Library) |
| `bun run test:coverage` | Tests with coverage |
| `bun run typecheck` | `tsc --noEmit` |

## Project layout

- `src/sidepanel.tsx`, `src/options.tsx` — extension pages
- `src/contents/*` — content scripts injected into YouTube (every file here is an entrypoint; put helpers in `src/components/content/`)
- `src/components/ui/*` — shared UI primitives
- `hooks/*` — API client, queries and mutations
- `src/styles/globals.css` — Tailwind source. It is compiled to `src/style.css` (gitignored) by `bun run css`, because Plasmo's bundled Parcel cannot load `@tailwindcss/postcss`. PostCSS then only converts `rem` → `px` so injected UI is not affected by YouTube's root font size.
- `scripts/*` — build helpers (manifest patching per target, Xcode sync)

## CI and store submission

- `.github/workflows/ci.yml` — typecheck, tests and Chrome/Firefox builds on every PR and push to `main`.
- `.github/workflows/submit.yml` — manual workflow that builds and submits to the stores via [bpp](https://bpp.browser.market). Requires the `SUBMIT_KEYS` secret and the `PLASMO_PUBLIC_GROUPIFY_URL` repository variable (`CRX_ID`/`CRX_KEY` secrets optional).
