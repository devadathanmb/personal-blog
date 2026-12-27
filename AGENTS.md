# Personal blog

`v2` is production: pushing it deploys devadathanmb.in once CI passes. Cloudflare builds every other branch and links its preview from the pull request. `main` is the old site. Astro builds static pages; only `/api/*` runs Worker-first. Site settings live in `src/config.ts`, documented in `src/types.ts`.

## Checking your work

| Command | What it covers | Time |
| --- | --- | --- |
| `pnpm test:unit` | Plain functions, the Worker, the preview-card generator. No build, no browser | seconds |
| `pnpm check`, `pnpm lint`, `pnpm format` | Types, lint rules, formatting. `lint:fix` and `format:write` change files | under a minute |
| `pnpm test:e2e` | Builds the site, then checks it in Chromium | a minute or two |
| `pnpm verify` | All of the above, as CI does. Run it before pushing | |

- Install Chromium once with `pnpm exec playwright install --no-shell chromium`.
- A build must leave `git status` clean; CI fails otherwise. If it wrote a file, that file belongs in the commit.
- Builds need no network. If one starts downloading, see Fonts below.
- Put a test in `tests/unit` unless it needs the built site. Fixing a bug in the browser? Add the case to `tests/e2e/site.spec.ts` and see it fail first.

## Where things are

- `src/pages/` routes; `src/content/` posts (`blog/<year>/`, `thoughts/`) and the homepage text (`home/index.{md,mdx}`); `src/data/` JSON behind `/uses/`, `/colophon/` and the stars.
- `src/components/`: `base` shared parts, `views` lists and posts, `widgets` everything live, plus `nav`, `toc`, `tags` and `backgrounds` (the sky). Small client scripts sit in their component; a large one goes in `src/scripts/`, where Prettier and the promise lint rules reach it.
- `src/utils/`: `features.ts` reads a feature's settings from `FEATURES`, `storage.ts` is the only way to touch `localStorage` and `sessionStorage` (either can throw), `path.ts` builds every internal link, `data.ts` loads posts and `post-nav.ts` relates them.
- `plugins/`: Markdown plugins and preview cards. `worker/`: the API.
- `public/_headers` and `public/_redirects` configure static responses. `astro preview` ignores both; use `pnpm preview` to see them.

Prefer `~/` for imports. The exception is anything `unocss.config.ts`, `astro.config.ts` or `plugins/` load, which run before that alias exists: `src/config.ts`, `src/utils/{datetime,features,fs,og,storage,weather}.ts` and `pillIcons.ts` import each other by relative path.

## Content and generated assets

- Preserve the author's voice. Consult `src/schema.ts` for frontmatter. Blog series follow subdirectories; see `getSeriesNavigation` in `src/utils/post-nav.ts`.
- Dates show the day it was in `SITE.timezone`, because CI builds in UTC. Format them with `src/utils/datetime.ts`.
- After changing a Markdown plugin, use `pnpm build --force` to invalidate Astro's cached rendered content.
- Keep generated `public/og-images/` PNGs in git. After changing an existing card's title or metadata, remove just its cached PNG, rebuild, inspect it and commit it. The build skips images that already exist. `src/utils/og.ts` names them.
- Fonts are self-hosted: the files in `public/assets/fonts/` and the stylesheet in `plugins/fonts/` are both committed. To change them, edit `fonts` in `unocss.config.ts`, build once with network access, remove the old stylesheet and the files nothing refers to, and commit.
- Avoid standalone MDX inline JSX mixing prose and tags: Prettier inserts line breaks that MDX can turn into paragraphs. Use `ProseNote.astro` for an italic closing note with one link.

## UI and Astro navigation

- Follow [DESIGN.md](DESIGN.md): quiet, not stripped down. Verify rendered changes at phone and desktop widths, with keyboard focus, both themes, reduced motion, and at least one client-side navigation.
- UnoCSS scans literal classes, including TS sources. Safelist runtime-selected icons alongside their source tables. Nested components can lose structural utilities in a route's CSS chunks: keep essential shell styles in the component and inspect the **built route** (`/now/` for status pills).
- `pnpm dev` uses fake search results. Verify real Pagefind queries against the production build. For sky styling use `?sky=dusk&weather=rain` in dev (also `partly`, `cloudy`, or a Kerala time like `?sky=22:30` for that hour's stars); check text contrast over clouds in light mode, where it is tightest; `keepSky` freezes a post's sky at its timestamp.
- Tie widget requests, intervals and listeners to the rendered instance, never to a module-level flag: the same script outlives many pages. Stop them on navigation, give requests a timeout and discard stale responses.

## Worker development

SIMKL refreshes run on the schedule; visitor reads use KV and the live playback Durable Object. Keep credentials in Worker secrets or gitignored `.dev.vars`, never in client config. See [local playback instructions](README.md#local-playback) for the simulator.
