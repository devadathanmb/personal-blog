# Personal blog

devadathanmb.in is a static Astro site with a Cloudflare Worker for `/api/*`. `v2` is production. `main` is the old site.

## Visual changes

Read [DESIGN.md](DESIGN.md). Run `pnpm look /now/` with the route and state in the request. Open the pictures it prints. It builds locally with drafts and simulated activity. `pnpm look --help` lists the controls.

- For a specific fix, reproduce it first. Keep the change local unless the cause is shared. For something that disappeared, check the last working version with `git log -S` and `--before <commit>`.
- For “this looks off”, inspect the whole area, including repeated items and the space around them. Name the likely cause and what the improvement should let a reader see or do. Compare distinct solutions in context. For CSS, try `--css "…" --css "…"`. Keep the original if it works better.
- Keep the author's voice, details and interactions. Ask before dropping a feature or reversing a design decision the request leaves in place.

Compare the result with the starting point. Save the first pictures for uncommitted work. For a clean start, record the commit and use `--before <commit>` (`--before HEAD` until you commit).

Check desktop and phone in both themes, then the states at risk: either side of a breakpoint, long or short text, a larger browser default font, hover and keyboard focus. Film motion with `--film 6` and check `--still`. Use `--zoom` for details and check at reading size too. For shared changes, use `--everywhere` and exercise the affected interactions separately.

## Things easy to miss

- Astro navigates without a reload. Scope pending work to the current element and clean up timers and listeners on removal. Check leaving and returning mid-request.
- CI builds in UTC. Use `src/utils/datetime.ts` for dates in the author's timezone.
- Changing a title? Delete its two cards, in `public/og-images/` and `public/og-images/night/`, before building. Cards are drawn only once. The Worker picks one by the light in Kerala.
- Prettier can turn mixed MDX prose and tags into separate paragraphs. Use `ProseNote.astro` for an italic note with a link.

## Finishing a change

- For new behavior and bug fixes, see a test fail first. Prefer `pnpm test:unit`. Use `pnpm test:e2e -g "part of the name"` when the failure depends on the browser. Test what readers can do and read. Leave aesthetic judgments to the pictures.
- Run `pnpm verify` and check its exit code. It formats files. Review the diff afterward and include expected generated assets in `public/`. Keep unrelated changes out.
- Report what you verified, what you chose and any gaps. Keep task history out of these guides.
- Ship only when asked. Show a new look to the author with `pnpm dev` before shipping. Pushing to `v2` deploys after CI. `pnpm run deploy` publishes directly from disk.
