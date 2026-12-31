# Design

How devadathanmb.in looks, so that new work fits in. Quiet, not stripped down: a
calm page with a living sky over it.

`tests/e2e/design.spec.ts` and `tests/unit/design.spec.ts` check the rules marked
✓. If you change one on purpose, change the test and this file with it.

## What never changes

- **The live sky.** Real weather and time in Kerala color the top of every page,
  and the homepage tells visitors so. Colors, clouds, stars and rain stay visible
  in both themes. ✓
- **The stars are the real ones**, in their real colors. Don't move one because a
  word is in front of it. In light mode they are plain white, as colors only smudge
  the page. ✓
- **The sun you can drag** on the homepage. The whole sky follows the hand, like a
  film played fast: colors, stars, and clouds that travel and change shape. It
  glides after the hand and glides back, and never jumps. ✓
- **The sky arrives** when someone lands on the homepage. It starts at the last
  sunrise or sunset over Kerala and plays on to now, in five seconds: by night the
  colors drain, the stars come out, and one shooting star falls. It happens once a
  visit, and nothing waits for it. This is the site's one big moment. ✓
- **The page under the sky**: `#050505` in dark mode, white in light mode. Behind
  the text it is never tinted. ✓
- **Inter** for text, the single column, the boxes on Uses, and the author's words.

Tried and turned down:

- Dark blue or plum instead of the near-black page: too bright.
- Plain rows with small grey icons instead of the boxes on Uses: lifeless.
- New layouts, fonts and illustrations made from scratch.
- A dot pattern instead of the sky.
- A second glow of the sky's color at the foot of the page. After a long black page
  it was a jolt to the eyes, right behind the dimmest text. The sky is above, and
  the page ends in its plain color.
- Light in the margins that stays put while the page scrolls. It switched on after
  the sky had gone and never left, so it looked artificial.
- The Milky Way, first from dots and patches, then as one soft band of light. It
  looked like a stain, and then like nothing much. The stars are better alone.
- Planets: true, and nobody could tell them from stars.
- Constellations that drew themselves under the mouse, pink nebulae, sparks, and a
  shower of shooting stars, all at once: beautiful one by one, too much together.
- Patches of light down the page, or a glow behind each heading: stains and
  spotlights.

## Light in the margins ✓

In dark mode the sky's light runs on down the empty margins, beside the text, and
slowly gives out (`.sky-spill` in `Sky.astro`).

- It is part of the page and scrolls away with it. It only gets dimmer on the way
  down, so there is no place where it begins, and it is gone before the footer.
- It is on the side the sun is on: left at sunrise, both at midday, right at sunset.
  Cloud evens it out.
- It only adds light. The page never gets darker, and nothing changes behind the
  text.
- It is off in light mode, where it made the white page look dirty, and in windows
  under 70rem, whose margins squeeze it into a colored strip.

## Color

There is one accent, `var(--accent)`, and it follows the sky: blue at noon, amber
in the evening, rose at dusk, lavender at night. `src/utils/sky.ts` keeps it
readable in both themes at every hour, so never put a fixed color in its place.

| Use | Color |
| --- | --- |
| Small headings, icons, the current menu item, anything pointed at | `--accent` |
| Titles and links | `--fg-deeper` |
| Section headings, bold and italic words | `--fg-deep` |
| Body text, descriptions | `--fg` |
| Dates and other small facts | `--fg` at 0.85 opacity |

The one exception is a box on Uses or Colophon, which shows the item's own color
while it is pointed at. Grey items keep the sky's.

## Text ✓

| Size | Weight | For |
| --- | --- | --- |
| 36px | 800 | The page title, once per page |
| 25.6px | 700 | Sections (`h2`) |
| 22.4px, 19.2px | 600 | Smaller sections inside posts (`h3`, `h4`) |
| 18px | 600 | Post titles on Blog and Thoughts |
| 16px | 400 | Body text; post titles in shorter lists, at 600 |
| 15px | 400 | Descriptions under post titles, the homepage readout |
| 14px | 400 | Dates, small headings, the footer; names in boxes, at 500 |
| 12px | 400 | Details in boxes. Nothing is smaller |

Italic words are set in the serif at 16.8px, and code inside a heading at 20.2px.
DM Mono is for small headings, code, `cd ..` and the ticking clock on Now, whose
digits have to stay in place.
Reach for one of these before adding a size.

## Things that repeat

Each of these has one look, wherever it shows up. Use the class, don't copy it.

- **Small headings over a group** (years, "Recently", "Computers", "Older"):
  `.group-label`. DM Mono capitals in the sky's color. ✓
- **Post titles in a list**: `.post-link-title`. Semibold, underlined in the sky's
  color when pointed at. ✓
- **Icons beside text**: the sky's color. ✓
- **Boxes on Uses and Colophon**: `UsesSection.astro`. They stay boxes on phones,
  and boxes in a row are equally tall. ✓
- **Live facts on Now**: `PillWidget.astro`. One box, two by two, or a row each on
  phones. A title over a detail, with an icon on the left. ✓
- **Weather and song under the arc**: two lines each, always. The weather holds the
  left edge of the text and the song the right one, icons outermost, like the two
  ends of the arc above. A name that is too long ends in "…"; "Now playing" never
  does. On phones they stack, both from the left. ✓
- **The song on the homepage and on Now**: `MusicIcon.astro`. A record while it
  plays, two notes once it is over.
- **The sun**: `.sun`, on the homepage and on the reading line in posts. After dark
  it is the moon.

## Icons ✓

One family, so that every line has the same weight.

- Things and buttons: Phosphor duotone, `i-ph-…-duotone`. Plain arrows and the
  phone menu's three lines have nothing to fill in, so they use the regular style,
  `i-ph-…`. The heart in the footer and the floating notes are `-fill`.
- Brands: Simple Icons, `i-simple-icons-…`. LinkedIn, and GitHub in the menu and
  on Now, are Phosphor's, to match their neighbours.
- Weather: Meteocons, through `src/utils/weather.ts`.

Two other sets fill gaps on Uses and Colophon: VS Code's logo, and the turtle.
Don't add another.

## Pointing and moving

- Whatever can be clicked reacts, by turning the sky's color. It takes 0.2s. ✓
- Keyboard focus gets the same reaction, plus the ring.
- Movement comes from the sky: drifting clouds, falling rain, shimmering stars, a
  shooting star every minute or so. At night all of it is slow
  (`src/utils/night-sky.ts`): stars come out brightest first, turn with the real
  sky, and only the very brightest glint, one at a time and rarely. Elsewhere it is
  small, such as a menu icon rising 2px. Nothing bounces, flashes or loops beside
  text.
- Shooting stars come one at a time, never two at once. In the first hour of a new
  year in Kerala there is one every ten seconds or so, the only thing in the sky
  that is made up.
- The one exception to small and quiet is a song that is playing right now: a
  record turns in a faint light, and notes curl out of it and end as small stars.
  They drift past the words around them, never over them.
- With reduced motion, all of it holds still. ✓

## Before you call it done

Look at the page, not just the code, and ask of what you changed:

- **Does it look good?** Not "does it work", and not "is this what was asked for".
- **What does it line up with?** Every edge shares one with something else, such as
  the text column. An edge that depends on how long a name is shares none.
- **What if the words are longer, or fewer?** Try the shortest and the longest that
  are real, in every state. Nothing may jump, wrap into a third line or leave a hole.
- **Does it hold while it moves?** `--film` it, from the moment the page arrives.
- **What can go?** One good idea beats five. If nobody would miss it, or you have to
  explain it, take it out. When something looks wrong, removing it comes before
  turning it down.

When there is more than one way to lay something out, compare them before writing any:
put each in place with `--do "await page.addStyleTag({ content: '…' })"`, with real
words, and look at them next to each other. If a second fix in the same place makes
something else worse, stop fixing and do this.
