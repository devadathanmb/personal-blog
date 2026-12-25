# Personal blog

`v2` is production: pushing it deploys devadathanmb.in once CI passes. `main` is the old site. Astro builds static pages; only `/api/*` runs Worker-first. Prefer `~/` for imports. Site settings live in `src/config.ts`.

Run `pnpm check`, `pnpm lint`, `pnpm format` and `pnpm build`. `format` checks; `format:write` changes files. `pnpm test` builds the site, then checks production UI and playback behavior (install Chromium with `pnpm exec playwright install --no-shell chromium` once).

## Content and generated assets

- Preserve the author's voice. Consult `src/schema.ts` for frontmatter. `src/content/home/index.{md,mdx}` is the homepage entry. Blog series follow subdirectories; see `getSeriesNavigation` in `src/utils/data.ts`.
- After changing a Markdown plugin, use `pnpm build --force` to invalidate Astro's cached rendered content.
- Keep generated `public/og-images/` PNGs in git. After changing an existing card's title or metadata, remove just its cached PNG, rebuild, inspect it and commit it. The build skips images that already exist.
- Avoid standalone MDX inline JSX mixing prose and tags: Prettier inserts line breaks that MDX can turn into paragraphs. Use `ProseNote.astro` for an italic closing note with one link.

## UI and Astro navigation

- Keep the site's minimal styling. Verify rendered changes at phone and desktop widths, with keyboard focus, both themes, reduced motion, and at least one client-side navigation.
- UnoCSS scans literal classes, including TS sources. Safelist runtime-selected icons alongside their source tables. Nested components can lose structural utilities in a route's CSS chunks: keep essential shell styles in the component and inspect the **built route** (`/now/` for status pills).
- `pnpm dev` uses fake search results. Verify real Pagefind queries against the production build. For sky styling use `?sky=dusk&weather=rain` in dev (also `partly`, `cloudy`, or a Kerala time like `?sky=22:30` for that hour's stars); check text contrast over clouds in light mode, where it is tightest; `keepSky` freezes a post's sky at its timestamp.
- Tie widget requests, intervals and listeners to the rendered instance. Stop them on navigation and discard stale responses.

## Worker development

SIMKL refreshes run on the schedule; visitor reads use KV and the live playback Durable Object. Keep credentials in Worker secrets or gitignored `.dev.vars`, never in client config. See [local playback instructions](README.md#local-playback) for the simulator.
