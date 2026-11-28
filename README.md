# DexTracker

A personal Pokémon living-dex collection tracker — a PWA rebuild of `DexTracker.xlsx`,
built to the functional spec in [`SPEC.md`](SPEC.md).

## What it does

- **Box View** — HOME-style 6×5 box grid; pick any dex (National, Shiny, per-game, Forms),
  toggle Regional/National numbering, "Only Present", search, and a "next to catch" panel.
  Record catches by entering OT/TID — ownership, origin, marks and stats recompute live.
- **Stats** — National/Shiny/Form completion, per-game dex %, and a by-origin breakdown.
- **OT Registry** — the (OT, TID) → origin game / isMine / isGo lookup that resolves origins.
- **Hall of Fame** and **Switch Profiles** (credentials masked).
- **Tools** — a per-game hub of small utilities: Legends Z-A's **Donut Maker** (berry-cooking
  planner) and **Hyperspace Wild Zone Searcher**, Gen 4's **Pal Park Pokéfinder**, and Legends:
  Arceus's **Hisui Pokédex Research** tracker.
- **Challenges** — Pokémon HOME challenges and per-game research tasks, with completion checklists.
- **News** — the Pokémon HOME news page, embedded.
- **Data menu** — **Import** / **Export** the savefile, **Sync** it between devices over an
  encrypted peer-to-peer connection (QR / link, no server), start a **New** one, or **Restore
  previous** to undo a mistaken import, sync or New.
- **Dev** — a reference-data editor that only appears when the savefile sets `meta.dev_mode`.

## Data model

- **Reference data** is app-managed seed data shipped with the app, one JSON file per area
  under `public/data/`: `reference_data.json` (species, forms, types, games, dex mappings,
  sprite-source templates), `tools_data.json` (the Tools tab's listing), `cooking_data.json`,
  `hyperspace_wild_zone.json`, `palpark_data.json`, `pla_research_data.json`,
  `challenge_data.json`, `reasearch_task_data.json` (sic) and `about.json`. `npm run validate`
  cross-checks all of them.
- **Savefile** is *your* data (ownership, OT registry, Hall of Fame, profiles, recipes, progress).
  It is **never bundled**. The app keeps it in this browser's `localStorage` and lets you
  **Import** / **Export** a `savefile.json`, or start a **New** empty one. `savefile.json` is
  git-ignored so credentials never get committed. Keep any local copy outside `public/`
  (e.g. `local/savefile.json`); the build fails if a `savefile*.json` is found under `public/`.
  Import refuses files that are not savefiles or that come from a newer app version.
- **Credentials are stored in plain text.** Switch profile passwords sit unencrypted in
  `localStorage`, in exported savefiles and in the sync payload (which is encrypted only in
  transit). That is a deliberate trade-off for a single-user tool: keep exports private, and
  only sync with devices you control.

Sprites are not stored — they're composed on demand (`prefix + pad3(no) + form_code + suffix`,
SPEC §3.5) from serebii/bulbagarden hosts and runtime-cached by the service worker.

## Tech / project layout

[Vite](https://vitejs.dev) (vanilla JS, no UI framework) + [`vite-plugin-pwa`](https://vite-pwa-org.netlify.app/)
for the manifest and offline service worker.

```
index.html              app entry (Vite)
src/                    app source (modules + styles)
  app.js  data.js  store.js  compute.js  dom.js  sync.js  views/*
public/                static assets copied verbatim
  data/*.json  icons/*  tools/*  challenges/*
tests/                 vitest suite (+ synthetic fixtures)
scripts/               repo tooling (validate-data.mjs)
local/                 a personal savefile.json can live here (that filename is git-ignored)
vite.config.js         base path + PWA config
eslint.config.js       lint rules
.github/workflows/     deploy.yml (lint + test + build + Pages deploy), check.yml (same on PRs)
```

## Run locally

```sh
npm install
npm run dev       # dev server with HMR
npm run build     # production build → dist/
npm run preview   # serve the built dist/
npm test          # vitest suite
npm run lint      # ESLint
npm run validate  # cross-check public/data/*.json
```

Node 22 or newer is required (vitest, jsdom); CI uses 22.

## Deploy to GitHub Pages (automated)

Deployment is handled by GitHub Actions (`.github/workflows/deploy.yml`): every push to
`main` builds with Vite and publishes `dist/` to Pages.

1. **Settings → Pages → Build and deployment**: set **Source = GitHub Actions**.
2. Push to `main`. The workflow builds and deploys automatically.
3. Served at `https://<user>.github.io/DexTracker/`.

The base path is derived from the repo name automatically in CI (`BASE_PATH`); locally it
defaults to `/DexTracker/`. For a custom domain or a different repo name, override
`BASE_PATH` (or edit the default in `vite.config.js`).

The app is offline-capable (service worker) and installable (web manifest).

## Reporting an issue

Found a bug or have an idea? [Open an issue](https://github.com/TheNinjask/DexTracker/issues/new/choose)
and pick a template:

- **Bug report** — something's broken; include repro steps and the app version (see the
  About tab).
- **Feature request** — something you'd like DexTracker to do.
