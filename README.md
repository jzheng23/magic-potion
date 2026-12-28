# Magic Potion

A quiet, original pour-puzzle demo. One handcrafted blend, **First Bloom**, with muted virtue colors, original inline SVG art, one CC0 recorded pour sound, and no clocks or pressure.

> **Approval slice — core play only.** This branch intentionally stops at the playable loop you asked to see first. Tutorial/help, level picker, local save, sound toggle, pause/settings, break reminder, unlock-all, and the remaining 19 levels are deferred until after approval. Reloading restarts the blend.

![Magic Potion desktop shelf](screenshots/desktop-start.png)

## Play locally

Requires Node.js 20 or newer. There is no install or build step. The browser check needs Node.js 22 or newer for its built-in WebSocket client.

```sh
node scripts/serve.mjs
# open http://127.0.0.1:8787
```

Or pass a port: `node scripts/serve.mjs 4310`. Any static file server works; ES modules need HTTP rather than opening `index.html` directly.

## Core loop

- Choose a bottle to lift its top potion, then choose a second bottle.
- It pours only if the second bottle is empty or its top potion has the same color and mark. The pour moves as many matching drops as fit.
- Each of the five bottles holds four drops. First Bloom has a shortest solution of **seven pours**.
- Every successful pour lifts the source bottle over its destination, tips it to pour a short colored stream down into the target, then glides it back to its slot.
- Each pour plays the same bundled recording: the first take of IENBA's *Pour Water Into Glass*, trimmed to 1.02 s with a 10 ms fade-in and a 120 ms fade-out, and lowered 2 dB. A small local MP3 plays through Web Audio, with no runtime network request.
- The pour hold and the result card are paced so the one-second recording finishes with the motion.
- **Undo** steps back one pour; **Restart** returns the shelf to the beginning.
- When every non-empty bottle holds one full virtue, a gentle result appears with options to blend again or admire the shelf. A full dead end is handled the same way, with undo or restart.
- Every virtue has a fixed muted color **and** motif: Love (dusty rose, petals), Courage (soft ochre, sunburst), Kindness (sage, leaf), Power (terracotta, diamond), Politeness (dusty lavender, rings), Wisdom (river slate, star), Patience (straw, waves), Hope (sea glass, sprout). Motifs live in the legend and result artwork; the liquid inside each bottle is clean, unpatterned color.

![Pour stream from one bottle to another](screenshots/desktop-pour.png)

![Phone layout](screenshots/phone-start.png)

## Tests

```sh
npm test            # 18 unit tests: rules, solver, level, clip and offline checks
npm run test:browser
```

The browser check launches local Chrome or Edge headlessly, drives real mouse, touch, and dialog input at 1440×900, 360×780, and 320×640, observes the traveling bottle, vertical pour stream and Web Audio calls, and refreshes the screenshots in [`screenshots/`](screenshots/). It uses the built-in DevTools protocol, so there are no test dependencies. Set `CHROME_PATH` if the browser is installed somewhere unusual. Both suites pass on this branch.

The browser check also confirms the bundled clip loads and plays through Web Audio, and exercises the single-button audition page at [`tests/manual/sound-test.html`](tests/manual/sound-test.html). Open that page through the local preview to hear the clip alone; the same MP3 is bundled at [`assets/audio/pour-water.mp3`](assets/audio/pour-water.mp3).

## Files

- [`index.html`](index.html), [`styles.css`](styles.css) — static page and quiet stillroom styling
- [`src/engine.js`](src/engine.js) — pure pour rules, undo, win/stuck detection
- [`src/solver.js`](src/solver.js) — shortest-path checker for handcrafted levels
- [`src/levels.js`](src/levels.js), [`src/virtues.js`](src/virtues.js) — First Bloom and the eight-virtue palette
- [`src/art.js`](src/art.js) — original inline SVG bottles, legend motifs and result art
- [`src/audio.js`](src/audio.js) — loads and plays the one bundled pour recording
- [`assets/audio/pour-water.mp3`](assets/audio/pour-water.mp3) — trimmed first take of IENBA's CC0 pour recording
- [`src/main.js`](src/main.js) — shelf rendering, interaction, pour motion and sound trigger
- [`scripts/`](scripts/) — zero-dependency local static server
- [`tests/`](tests/) — unit and real-browser checks

## Credits

- Pour sound: [“Pour Water Into Glass” by IENBA](https://freesound.org/people/IENBA/sounds/703252/), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). First take only: 0–1.02 s, 10 ms fade-in, 120 ms fade-out, lowered 2 dB, and saved as a 192 kbps MP3 (~26 KB). Downloaded from Freesound's HQ MP3 preview; the original WAV requires a Freesound login.
- Artwork, UI text, and code are original to this demo. All artwork is inline SVG; motifs live in the legend and result art, not in the bottled liquid.

No third-party runtime packages, external network requests, accounts, analytics, ads, tracking, or backend are included. Apart from the single CC0 pour recording, all runtime assets are original inline SVG.
