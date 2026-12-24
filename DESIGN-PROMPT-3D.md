# Prompt: turn spartacusmartialarts.com into a real 3D website

## Role
Act as lead product designer, 3D artist, motion designer and front-end engineer
for Spartacus Martial Arts Academy, Perambur, Chennai (Coach Kishore Kumar).

## Goal
A parent or student opens the site on a phone, feels "this is a serious academy"
within three seconds, and books a free trial or taps WhatsApp. The 3D exists to
serve that goal. It must never delay it.

## Keep
- "Ink & Iron" identity: near-black ground, bone text, lacquer red, gold;
  Anton / Oswald / Inter; the red brush stroke.
- Coach Kishore's portrait as the hero. A real face builds more trust than an effect.
- Every word, URL, heading, form, WhatsApp link, tracking hook and schema block.

## Concept: the armoury
Each art is represented by the real object you train with, modelled in 3D and lit
like a museum piece: warm key light, red rim light, dark room. No flat icons, no
stock 3D, no floating abstract blobs.

| Where | Object | What it does |
|---|---|---|
| Home hero | Wushu straight sword (jian) | Falls into place beside the coach; leans with the pointer |
| Wushu | Broadsword (dao), red cloth | Cuts through an arc as its card reaches the centre |
| Kung Fu | Wooden dummy | Turns to show its arms |
| Karate | Stack of pine boards | Snaps in two at the centre, closes again when it leaves |
| Judo | Knotted belt | Sways, ends swing |
| Kick Boxing | Heavy bag on chains | Swings with scroll speed, takes a hit on hover |
| Boxing | Pair of gloves | Trades slow jabs |
| Final call | Spartan helmet from the logo | Turns to face the visitor as they arrive |
| Inner page headers | One object each | Fills the empty right half |

On the Programs page the visitor can drag each object to turn it.

## Motion rules
- One idea per object, tied to scroll or touch, so the visitor causes the motion.
- Weight: metal is slow, cloth trails, bags swing and settle. No bounce for its own sake.
- Text is never covered, moved or delayed by 3D.

## Interface fixes in the same pass
- Brush stroke must sit under the headline, not across the paragraph.
- No empty halves on inner page headers.
- Check every page at 375, 768, 1280 px: no sideways scroll, no overlap, 44px tap targets.

## Engineering rules
- No framework and no 3D library: one small WebGL2 file, all models generated in code.
- One GPU context for the whole page, drawn into a small canvas per object.
- Starts only after the page has loaded and is idle; only on-screen objects are drawn;
  paused in hidden tabs; resolution drops by itself on slow devices.
- The existing icon stays as the fallback: no WebGL2 or an error means
  the visitor sees today's site.
- `prefers-reduced-motion`: objects appear as still images.
- 3D is decorative: `aria-hidden`, never focusable, never the only way to do anything.

## Facts
Never invent medals, awards, student results, reviews or photos. A 3D medal is not
allowed, because its colour would claim a result that has not been stated.

## Done when
- Mobile Lighthouse stays at 90+ performance and 100 accessibility; CLS stays under 0.1.
- WhatsApp buttons, trial form and page tracking work exactly as before.
- No console errors, on desktop and phone sizes, on all five pages.

## Part 2 — The belt and the cape: the background of the entire site

The owner did not like the earlier background (a dark training hall). Replace it with one idea that belongs to
this academy: **one real belt runs down every page, in front of the Spartacus cape.** The visitor scrolls from the
white belt to the black belt.

- **The belt.** A real 3D ribbon: woven cotton, stitched edges, folds, light and shadow. White, yellow, orange,
  green, blue, brown, black, sewn together with gold bars. Lettered "Spartacus Martial Arts ✦ We Born To Win".
- **The cape.** The silk of the logo: red, royal blue, red, sewn on the diagonal with a twisted gold cord. The cloth
  moves at half the speed of the page. No purple blends.
- **Words come first.** The belt plans its route around the text and cards on each page. Where it must pass behind
  text it sinks into the cape and the cape darkens. Body text keeps at least 4.5:1 contrast.
- **The coach** stands in front as a clean cut-out (background removed only; nothing about the person changed).
- **Graphic design.** Gold is the action colour, because red disappears on a red cape. Second action: black with a
  gold rim. WhatsApp: bright green with dark lettering. Brush strokes are black ink. The disciplines ribbon is a
  stitched black belt.
- **Motion.** The belt whips in when a page opens and sways after that; the hero opens with a gold wipe; moving to
  another page is one diagonal gold sword cut.
- Text, links, forms, headings and schema stay ordinary HTML in front. No copy changes.
- Own WebGL2 renderer (`belt3d.js`), starts after load, never blocks. Slow device: fewer pixels, then scroll-only motion.
- No WebGL2, lost context or missing CSS: a still red cape. Reduced motion: the belt lies still. A slow connection
  or data saver changes nothing: the scene is drawn on the device and downloads no further file.
- The belt shows the ranks as colours only. It never claims a grade, a medal or a result for anyone.

Per page, on `<body>`: `data-belt` (first seven positions of the belt, left −1 … right 1, a row every 0.4 screens),
`data-belt-m` (the same for phones) and `data-belt-words` (other lettering). All are optional.

## Part 3 — Smooth on an ordinary phone (25 December 2026)
The first belt version lagged. It was tested only on a very fast computer. Rules since then:
- The belt's canvas hangs in the page and scrolls with it. Nothing that must stay in step with the text is moved by a script.
- One shared clock for the scroll (`SPScroll` in `ux.js`). Scripts do not listen to `scroll` by themselves and do not measure the page while it scrolls.
- 30 pictures a second for cloth and objects are enough. Nobody there for 45 seconds: nothing runs.
- Text drifts, progress bar and the discipline rail run as browser scroll animations, not as script. No `backdrop-filter`, no endless `box-shadow` or `background-position` animations.
- Before a release: compare old and new at a sixth of this computer's speed. Aim: scripts under 4 ms per frame, no forced layouts.
