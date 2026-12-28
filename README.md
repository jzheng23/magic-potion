# Magic Potion

A quiet, original browser pouring puzzle: **20 handcrafted blends**, muted virtue colors, original inline SVG artwork, one CC0 recorded pour sound, and no clocks, lives, scores, or pressure.

![Magic Potion desktop shelf](screenshots/desktop-start.png)

## What is in the game

- **20 blends with a clear curve.** Shortest solutions rise exactly one pour per blend, from 7 pours at First Bloom to 26 at Moonlit Gathering.
- **Pour and nudge.** Tap or click a bottle, then another; empty bottles or matching tops accept the pour. The source bottle glides over its destination and pours a short stream. Undo, Restart, and Nudge are always free.
- **Eight fixed virtues.** Love (dusty rose, petals), Courage (soft ochre, sunburst), Kindness (sage, leaf), Power (terracotta, diamond), Politeness (dusty lavender, rings), Wisdom (river slate, star), Patience (straw, waves), Hope (sea glass, sprout). Motifs live in the legend and result art; the liquid in bottles is clean, unpatterned color.
- **Tutorial and help.** A gentle illustrated lesson opens on the first visit and stays available from Pause or the footer.
- **Blend picker and progression.** Finish a blend to open the next. A settings switch opens all 20 at once.
- **Local save.** Completed blends, last chosen blend, tutorial state, sound, break reminder, and unlock-all are stored only in this browser's `localStorage`. "Clear local progress" forgets finished blends and returns to First Bloom while keeping your settings.
- **Pause, sound, and breaks.** Sound off/on, break reminder Off/5/10/20 minutes, a breathing space, unlock-all, and help live in one pause dialog. The reminder is a non-modal nudge with no countdown; it pauses while a dialog is open or the page is hidden.
- **Results.** Settled bottles earn a gentle result with Next blend / Blend again / Choose a blend. A dead end says "No more pours fit" and offers Undo or Start again.

| Blends | Virtues | Difficulty | Shortest pours |
|---|---|---|---|
| 1–4 | 3 | Gentle | 7–10 |
| 5–8 | 4 | Easy | 11–14 |
| 9–12 | 5 | Thoughtful | 15–18 |
| 13–16 | 6 → 7 | Deep | 19–22 |
| 17–19 | 7 | Hushed | 23–25 |
| 20 | 8 | Moonlit | 26 |

Patience joins at Quiet Compass (blend 16), Hope joins at Hearth & Horizon (blend 19, where Patience rests), and all eight virtues share the shelf for Moonlit Gathering (blend 20).

![How to play](screenshots/desktop-tutorial.png)

![Pause and settings](screenshots/desktop-pause.png)

![Phone layout](screenshots/phone-start.png)

## Play locally

Requires Node.js 20 or newer; there is no install or build step. Browser checks need Node.js 22 or newer for the built-in WebSocket client.

```sh
node scripts/serve.mjs
# open http://127.0.0.1:8787
```

Pass another port with `node scripts/serve.mjs 4310`. Any static file server works. The site is plain HTML, CSS, and ES modules; all runtime artwork is inline SVG, and the single audio clip is bundled locally. No account, backend, analytics, ads, tracking, or runtime network request is involved, and it works offline once loaded.

## Controls

- **Mouse / touch:** tap a bottle to lift it, tap another to pour. Every control has at least a 44 px target.
- **Keyboard:** `Tab` or arrow keys move between bottles; `Enter` / `Space` select and pour; `U` undo; `H` nudge; `R` restart; `L` blends; `M` sound; `P` pause; `?` help. Dialogs close with `Esc`.
- **Accessibility:** semantic buttons and native dialogs, visible focus rings, live text updates, color + mark + name for every virtue, and reduced-motion handling for decorative motion. The short pour feedback still plays because it is direct gameplay feedback.
- **Layout:** tested at 1440×900, 360×780, and 320×640 with no horizontal scrolling. Larger shelves balance into two centred rows.

## Tests

```sh
npm test            # 31 unit tests: rules, 20-level solver, save, reminder, content and offline checks
npm run test:browser
```

The real-browser check launches local Chrome or Edge headlessly with mouse, keyboard, touch and dialog input. It covers the first-run tutorial, pours, animation, sound and mute, level completion, unlocking, the picker, pause/settings, unlock-all, the final eight-virtue blend, keyboard shortcuts, save persistence and progress reset. It also tests the 360 px and 320 px phone layouts, the standalone sound page, and the break reminder (with accelerated timers). Screenshots are refreshed in [`screenshots/`](screenshots/). Set `CHROME_PATH` if needed. No test dependencies are required.

To audition the single pour clip alone, open [`tests/manual/sound-test.html`](tests/manual/sound-test.html) through the local preview. The same MP3 is bundled at [`assets/audio/pour-water.mp3`](assets/audio/pour-water.mp3).

## Files

- [`index.html`](index.html), [`styles.css`](styles.css) — static page, dialogs, and quiet stillroom styling
- [`src/engine.js`](src/engine.js) — pure pour rules, undo, win/stuck detection
- [`src/solver.js`](src/solver.js) — shortest-path solver, nudge suggestions, and safe fallback
- [`src/levels.js`](src/levels.js), [`src/virtues.js`](src/virtues.js) — the 20 blends and eight-virtue palette
- [`src/save.js`](src/save.js), [`src/reminder.js`](src/reminder.js) — local progress/settings and gentle break logic
- [`src/art.js`](src/art.js) — original inline SVG bottles, lesson drawings, motifs and result art
- [`src/audio.js`](src/audio.js), [`assets/audio/pour-water.mp3`](assets/audio/pour-water.mp3) — the one bundled pour recording
- [`src/main.js`](src/main.js) — shelf rendering, interactions, dialogs, motion and sound trigger
- [`scripts/`](scripts/) — zero-dependency local static server
- [`tests/`](tests/) — unit, real-browser, and manual sound checks

## Credits

- Pour sound: [“Pour Water Into Glass” by IENBA](https://freesound.org/people/IENBA/sounds/703252/), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). First take only: 0–1.02 s, 10 ms fade-in, 120 ms fade-out, lowered 2 dB, saved as a 192 kbps MP3 (~26 KB). Downloaded from Freesound's HQ MP3 preview; the original WAV requires a Freesound login. Every pour uses this same clip.
- Artwork, lesson drawings, UI text, and code are original to this game. All artwork is inline SVG; motifs live in the legend and result art, not in the bottled liquid.

No third-party runtime packages, external network requests, accounts, analytics, ads, tracking, or backend are included. Apart from the single CC0 pour recording, all runtime assets are original inline SVG.
