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
- The existing icon stays as the fallback: no WebGL2, Save-Data, or an error means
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
