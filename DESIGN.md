# Design

Rules that hold across the site. How one component works is explained in its own file.
`tests/e2e/design.spec.ts` and `tests/unit/design.spec.ts` check many of these. Change a
rule and its test together.

## Principles

- A calm page under a live sky. The sky is the one big thing, and everything else is small.
- Improve what is there before adding something new.
- Calm doesn't mean bare. Ask before removing a detail or an animation.
- Every edge lines up with another one, usually the text column's.

## Page

- One column of text, in Inter.
- `#050505` in dark mode and white in light mode, never tinted behind the text.
- The sky shows Kerala's real time, weather and stars, in both themes.

## Color

`--accent` follows the sky, and `src/utils/sky.ts` keeps it readable at every hour. Never
replace it with a fixed color. Check text over clouds in light mode, where contrast is lowest.

| Use | Color |
| --- | --- |
| Small headings, icons, the commit hash, the current menu item, anything pointed at | `--accent` |
| Titles, and links within text | `--fg-deeper` |
| Section headings, bold and italic words | `--fg-deep` |
| Body text, descriptions, links outside text | `--fg` |
| Dates and other small facts | `--fg` at 0.85 opacity |

Boxes on Uses and Colophon turn the item's own color when pointed at, unless it is grey.

## Text

| Size | Weight | For |
| --- | --- | --- |
| 36px | 800 | The page title, once per page |
| 25.6px | 700 | Sections (`h2`) |
| 22.4px, 19.2px | 600 | Smaller sections inside posts (`h3`, `h4`) |
| 18px | 400 | Post titles on Blog and Thoughts |
| 16px | 400 | Body text, post titles in shorter lists |
| 15px | 400 | Descriptions under post titles, the homepage readout |
| 14px | 400 | Dates, small headings, the footer; names in boxes, at 500 |
| 12px | 400 | Details in boxes. Nothing is smaller |

Italic words are in the serif at 16.8px, and code inside a heading is 20.2px. DM Mono is for
small headings, code, `cd ..`, the commit hash and the clock on Now.

## Shared pieces

| Piece | Where |
| --- | --- |
| Small heading over a group | `.group-label` |
| Post title in a list | `.post-link-title` |
| Boxes on Uses and Colophon | `UsesSection.astro` |
| Live facts on Now | `PillWidget.astro` |
| The song | `MusicIcon.astro` |
| The sun, and the moon after dark | `.sun` |

## Icons

- Things and buttons: Phosphor duotone, `i-ph-…-duotone`. Plain arrows and the phone menu
  use regular, `i-ph-…`. The heart and the floating notes use `-fill`.
- Brands: Simple Icons, `i-simple-icons-…`. LinkedIn, and GitHub in the menu and on Now,
  use Phosphor to match the icons beside them.
- Weather: Meteocons, through `src/utils/weather.ts`.
- VS Code's logo and the turtle come from two other sets. Don't add another.

## Motion

- Whatever can be clicked turns `--accent` in 0.2s, on hover and on keyboard focus. The
  commit hash already has that color, so it turns `--fg-deeper`.
- Outside the sky, movement is small and slow. Nothing bounces or flashes.
- Four things loop: the logo, the heart and the commit hash in the footer, and the record
  while a song plays.
- With reduced motion, all of it holds still.

## Left out on purpose

- In the sky: constellations, the Milky Way, planets, nebulae, and more than one shooting
  star at a time.
- Behind the page: other dark colors, patterns, and glows at the foot of the page or behind
  headings. Light in the margins is for dark mode only.
- Plain rows instead of the boxes on Uses.
