# Personal blog

devadathanmb.in: static pages built with Astro, and a small Cloudflare Worker for `/api/*`. `v2` is production, and pushing it deploys. `main` is the old site.

## Changing how something looks

Requests are often vague: "this part looks bad". They tell you where, not what.

1. **Look.** `pnpm look /now/` builds the site and prints the path of a picture, on desktop and phone, in dark and light. `--zoom body` shows the whole page, `--film 6` how it moves, and `pnpm look --help` the rest. Look at the part and at what is around it.
2. **Write a verdict on everything in it**, before any code: each title, label, link, line and gap, with what is wrong with it or why it stays, by the questions in [DESIGN.md](DESIGN.md). What you pass over as fine is where the trouble hides. A size, a weight, a shared class or the comment that explains it is only what someone chose last. For what "is gone" or "used to" be better, ask `git log -S`, and see it with `--before <commit>`.
3. **Compare** two or three different answers side by side, with `--css "…" --css "…"`, and choose by eye. The first idea is rarely the best.
4. **Look again**, with `--before HEAD`: at its real size, between phone and desktop (`--width 700`), with the longest and shortest words, and filmed if it moves. `--everywhere` lists the other pages you changed.
5. **Judge it as a stranger.** What they wouldn't notice without being told isn't there yet. Go back to your verdicts: if a fault is still there, or the part isn't plainly better than before, you aren't done. Passing checks say nothing about a look.

Don't solve it by removing a detail, an animation or a word that someone may have come to like. A control nobody would miss, because the page now does its job, can go: say so and why.

## Finishing

- `pnpm verify` formats the code and runs what CI checks. Go by its exit code, which a pipe into `tail` hides. What it leaves in `public/` belongs in the commit.
- New behavior and fixed bugs get a test that you have seen fail, in `tests/unit` if it can be there. A browser test is for what a visitor would call broken and no other test notices. A look gets none: a test can only hold it in place, not say if it is good.
- Say what you looked at, what you chose between, and what you didn't check.
- Push to `v2` only when asked, and a new look only once the author has seen it.

## What the code doesn't tell you

- Pages change without a reload, so a script outlives the page it started on. Tie requests, timers and listeners to the element on the page, never to a flag in the module, and stop them when it goes.
- CI builds in UTC. Dates go through `src/utils/datetime.ts`, which knows the author's timezone.
- A post's preview card in `public/og-images/` is drawn once. After changing a title, delete its card and build again.
- The words on the site are the author's. Keep their voice.

This file and DESIGN.md are for what every future task would get wrong without them. What someone said, what was tried and how one part works go in the commit message or the component.
