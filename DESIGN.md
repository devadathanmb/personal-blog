# Design

How devadathanmb.in looks, so that new work fits in. Quiet, not stripped down: a
calm page with a living sky over it.

**More beautiful means better, not more.** Look for what is already there and could be
truer, calmer, better placed or better timed. Adding something new is the last resort,
one thing at a time, and it has to be missed when it is gone.

`tests/e2e/design.spec.ts` and `tests/unit/design.spec.ts` check the rules marked
✓. If the author changes one, change the test and this file with it.

## What never changes

- **The live sky.** Real weather and time in Kerala color the top of every page,
  and the homepage tells visitors so. Colors, clouds, stars and rain stay visible
  in both themes. ✓
- **What is in the sky**: the sun or the moon, clouds, rain, the real stars, and now
  and then one shooting star. That is all of it.
- **The stars are the real ones**, in their real colors. Don't move one because a
  word is in front of it. In light mode they are plain white, as colors only smudge
  the page. ✓
- **The sun you can drag** on the homepage. The whole sky follows the hand, like a
  film played fast: colors, stars, and clouds that travel and change shape. It
  glides after the hand and glides back, and never jumps. ✓
- **The light moves** with the sun's real height: in from the left and silvery in the
  morning, from overhead and nearly white at noon over the deepest blue, and golden
  from the right in the hazy afternoon. Heavy clouds hide it. Only the light shows; the sun itself is on the
  arc. ✓
- **The sky arrives** when someone lands on the homepage. It starts at the last
  sunrise or sunset over Kerala and plays on to now, in five seconds, through the
  weather there really was: showers pass, clouds gather and clear, and the line under
  the clock says so. It is one sentence all along ("24° and raining in Kerala") in which
  only the facts change, so it comes to rest on now. By night the colors drain, the stars
  come out, and one shooting star falls. It happens once a
  visit, and nothing waits for it. This is the site's one big moment. ✓
- **The page under the sky**: `#050505` in dark mode, white in light mode. Behind
  the text it is never tinted. ✓
- **Inter** for text, the single column, the boxes on Uses, and the author's words.

These were tried and taken out again. Don't bring one back unless the author asks for
it, not even on its own or done differently:

- In the sky: constellations, the Milky Way, planets, nebulae, sparks, and several
  shooting stars at once.
- Behind the page: dark blue or plum instead of near-black, a dot pattern instead of
  the sky, a second glow at the foot of the page, patches of light down the page or
  behind headings.
- Plain rows with small grey icons instead of the boxes on Uses.
- New layouts, fonts and illustrations made from scratch.

## Light in the margins ✓

In dark mode the sky's light runs on down the empty margins beside the text
(`.sky-spill` in `Sky.astro`), on the side the sun is on. It scrolls with the page, only
gets dimmer on the way down, and is gone before the footer. It adds light and never
takes any, and leaves the page behind the text alone. In light mode it made the page
look dirty, and in narrow windows like a colored strip, so it is off there.

## Color

There is one accent, `var(--accent)`, and it follows the sky: blue at noon, amber
in the evening, rose at dusk, lavender at night. `src/utils/sky.ts` keeps it
readable in both themes at every hour, so never put a fixed color in its place.
Text is hardest to read over clouds in light mode, so look there too.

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
- **Weather and song under the arc**: one at each edge of the text with its icon
  outermost. On phones they stack, both from the left. The names in a song are there in
  full, on as many lines as they need, and "Now playing" stays in one piece after them.
  Only an absurd name ends in "…". ✓
- **The song on the homepage and on Now**: `MusicIcon.astro`. A record while it
  plays, two notes once it is over.
- **The logo**: `LogoButton.astro`. Its outline is drawn letter by letter, slower in bends
  than on straights. The fill runs through it from the D to the v, and it glows. Then the
  fill drains out, the line traces itself back close behind, and it starts again, on
  every page without a break. The author loves it: the bold line, the fill, the erasing.
  Thinner lines, handwriting, and writing it only once were tried. ✓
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
  text. Only the logo loops, above it.
- In the first hour of a new year in Kerala there is a shooting star every ten seconds
  or so, still one at a time. It is the only thing in the sky that is made up.
- The one exception to small and quiet is a song that is playing right now: a
  record turns in a faint light, and notes curl out of it and end as small stars.
  They drift past the words around them, never over them.
- With reduced motion, all of it holds still. ✓

## Before you call it done

Look at the page, not just the code, and ask of what you changed:

- **Does it look good?** That is another question than whether it works, or is what was
  asked for.
- **What does it line up with?** Every edge shares one with something else, such as the
  text column. An edge that depends on how long a name is shares none.
- **What if the words are longer, or fewer?** Try the shortest and the longest real ones
  (`--song`), in every state, and the widths between phone and desktop. Nothing may
  jump, lose words or leave a hole.
- **Does it hold while it moves?** `--film` it, from the moment the page arrives.
- **What can go?** One good idea beats five. If you have to explain it, take it out.
  When something looks wrong, removing it comes before turning it down.

When something can be laid out in more than one way, compare the ways before you build
one: put each in place with `--do "await page.addStyleTag({ content: '…' })"`, with real
words, and look at them next to each other. Do the same when a fix makes something else
worse, instead of fixing that too.
