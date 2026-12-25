# devadathanmb.in

My personal blog — engineering notes, tools I use, things I think about.

Built with [Astro](https://astro.build) and deployed as a static site on Cloudflare Workers.

## Running locally

```bash
pnpm install
pnpm dev
```

Build, and serve the result with the Worker:

```bash
pnpm preview
```

Check everything CI checks (install Chromium once with `pnpm exec playwright install --no-shell chromium`):

```bash
pnpm verify
```

[AGENTS.md](./AGENTS.md) explains how the code is laid out and what to watch out for.

## Local playback

Copy `.dev.vars.example` to `.dev.vars` and set local Jellyfin secret and user values. Run `pnpm dev:worker` and `pnpm dev` in separate terminals. The Astro dev server forwards `/api` to the local Worker on port 8787.

Use `pnpm sim:watch playing` or `pnpm sim:watch paused --progress 40` to send local playback updates (Ctrl+C stops them). `pnpm sim:watch watched` seeds the local history snapshot; `pnpm sim:watch stop` clears simulated playback. Inspect `/now/` to see the fallback. Production credentials are not needed for the simulator.

## Credits

This blog is built on top of [astro-antfustyle-theme](https://github.com/lin-stephanie/astro-antfustyle-theme) by [Stephanie Lin](https://github.com/lin-stephanie), which itself draws design inspiration from [antfu.me](https://antfu.me) by [Anthony Fu](https://github.com/antfu).

The previous version of this blog can be found on the [main branch](https://github.com/devadathanmb/personal-blog/tree/main).

## License

MIT — see [LICENSE](./LICENSE) for details.
