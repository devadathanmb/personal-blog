# Personal blog

devadathanmb.in: static pages built with Astro, and a small Cloudflare Worker for `/api/*`. `v2` is production, and pushing it deploys. `main` is the old site.

## Working on it

1. **Look** at whatever shows, before and after you change it. `pnpm look /now/` builds the site as it ships, takes ten seconds and prints the path of a picture: the page on desktop and phone, in dark and light. Open it. `pnpm look --help` has the rest.

   ```bash
   pnpm look /uses/ --zoom body                       # a whole page, not just its top
   pnpm look --playing --zoom "[data-part=music]"     # one part, enlarged
   pnpm look --at 18:20 --weather rain                # another hour, another sky
   pnpm look --width 320 --width 700 --width 1000     # between phone and desktop
   pnpm look --film 6 --desktop --dark                # how it moves
   pnpm look --do "await page.keyboard.press('Tab')"  # any Playwright code first
   ```

   Read [DESIGN.md](DESIGN.md) before you change a look. Try the shortest and longest real words (`--song`), and the widths between phone and desktop. When there is more than one way to lay something out, compare them in place first: `--do "await page.addStyleTag({ content: '…' })"`.

2. **Test**: `pnpm test:unit` takes a second, `pnpm test:e2e -g "part of a test's name"` builds first. New behavior and fixed bugs get a test that you have seen fail. Looks alone don't need one.

3. **Verify** before you call it done: `pnpm verify` formats the code and runs what CI checks, in half a minute. Go by its exit code, which a pipe into `tail` hides. New files it leaves in `public/` belong in the commit.

4. **Report** what you looked at and what you didn't check. Look at the part you changed at its real size, and film it if it moves.

5. **Ship** only when asked, and a new look only after the author has seen it, with `pnpm dev`. It is live once CI has passed, about three minutes later: `pnpm look https://devadathanmb.in/` shows it, and the footer says which commit it is.

## What the code doesn't tell you

- Pages change without a reload, so a script outlives the page it started on. Tie requests, timers and listeners to the element on the page, never to a flag in the module, and stop them when it goes.
- CI builds in UTC. Dates go through `src/utils/datetime.ts`, which knows the author's timezone.
- A post's preview card in `public/og-images/` is drawn once. After changing a title, delete its card and build again.
- In MDX, Prettier can split a line that mixes prose and tags into paragraphs. `ProseNote.astro` is for an italic note with a link.
- The words on the site are the author's. Keep their voice.

## Keeping these files short

AGENTS.md and DESIGN.md hold rules for future work. Leave out feedback from a conversation, who liked what, what was tried, and how one component works. That goes in the commit message or the component. A new feature rarely needs a line here.
