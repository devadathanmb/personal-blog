# Personal blog

`v2` is production: pushing it deploys devadathanmb.in once CI passes. Cloudflare builds every other branch and links its preview from the pull request. `main` is the old site. Astro builds static pages; only `/api/*` runs Worker-first. Site settings live in `src/config.ts`, documented in `src/types.ts`.

## Edit, look, verify

1. **Edit.** The dev server picks it up. `pnpm look` starts one if none is running and
   leaves it up for the next look; `pnpm exec astro dev stop` ends it.
2. **Look** at anything that shows: `pnpm look /now/` takes about ten seconds and
   prints the path of one picture, with the page on desktop and phone in dark and
   light. Open it, and judge it by the questions at the end of [DESIGN.md](DESIGN.md).
   Tests don't notice ugly. Say "done" only of what you have seen: the part you
   changed, at its real size, and filmed if it moves.
3. **Test** what you touched: `pnpm test:unit` in a second, or
   `pnpm test:e2e -g "part of a test's name"`, which builds first.
4. **Verify** before pushing: `pnpm verify` is everything CI checks, in half a
   minute. It says little when all is well. Trust its exit code, and don't pipe it
   into `tail` or `rg`, which replaces that code with their own.
5. **Ship** only when asked to, and a new look only once the author has seen it on the
   dev server. Pushed is not deployed: CI takes about three minutes,
   and the commit in the site's footer says what is live. `gh run rerun <id>` helps if
   a slow download made CI hit its ten-minute limit. With CI down, `pnpm verify` and
   then `pnpm run deploy` do it from here, signed in with `pnpm exec wrangler login`.
   That publishes what is on disk, committed or not; only posts with `draft: true`
   are left out. So look at `git status` first.
   `gh run watch --exit-status $(gh run list -w ci.yml -b v2 -L 1 --json databaseId -q '.[0].databaseId')`

Don't write a screenshot script: `pnpm look --help` has the hour, the weather, a
playing song, close-ups, whole pages, the production build and motion, and `--do`
takes any Playwright code. If something is missing, add it to `scripts/look.ts`.
Several looks can run at once.

```bash
pnpm look --at 18:20 --weather rain                  # a wet sunset
pnpm look --playing --zoom "[data-part=music]"       # one part, enlarged
pnpm look /blog/2025/homelab-printer/ --zoom body    # a whole post
pnpm look --do "await page.keyboard.press('Tab')"
pnpm look --film 4 --dark --desktop --do "await page.click('.main-nav a[href=\"/now/\"]')"
```

- Weather and music are made up, so two looks differ only by your change. `--live`
  asks the real services.
- Install Chromium once with `pnpm exec playwright install --no-shell chromium`.
- `lint:fix` and `format:write` change files. The commit hook checks the format and
  types of the whole working tree, not only of what is staged.
- A build must leave `git status` clean; CI fails otherwise. If it wrote a file, that
  file belongs in the commit.
- Builds need no network. If one starts downloading, see Fonts below.
- New behavior and fixed bugs get a test, seen to fail first: in `tests/unit`, or in
  `tests/e2e/site.spec.ts` if it needs the built site. There,
  `page.clock.setFixedTime` sets the hour. Looks alone need no test.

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

- Follow [DESIGN.md](DESIGN.md): quiet, not stripped down. Besides the four views of a plain `pnpm look`, look at keyboard focus, `--still` and a page reached by a click, all with the commands above.
- UnoCSS scans literal classes, including TS sources. Safelist runtime-selected icons alongside their source tables. Nested components can lose structural utilities in a route's CSS chunks: keep essential shell styles in the component and look at the **built route** (`pnpm look /now/ --built` for the status pills).
- `pnpm dev` uses fake search results. Real Pagefind queries need `pnpm look --built`.
- The sky is `Sky.astro` with `src/utils/{sky,clouds,night-sky,stars}.ts`. Look at it with `--at` and `--weather`, and check text contrast over clouds in light mode, where it is tightest. In a browser of your own, `?sky=22:30&weather=rain` does the same on the dev server. `keepSky` freezes a post's sky at its timestamp.
- Tie widget requests, intervals and listeners to the rendered instance, never to a module-level flag: the same script outlives many pages. Stop them on navigation, give requests a timeout and discard stale responses.

## Worker development

SIMKL refreshes run on the schedule; visitor reads use KV and the live playback Durable Object. Keep credentials in Worker secrets or gitignored `.dev.vars`, never in client config. See [local playback instructions](README.md#local-playback) for the simulator.
