# Magic Potion

**A quiet forty-blend pouring puzzle by Jian Zheng.**

Version **0.8.2** · Made with **DeepSeek**

[Play in your browser](https://jzheng23.github.io/magic-potion/) · [View source](https://github.com/jzheng23/magic-potion)

![Magic Potion desktop shelf](screenshots/desktop-start.png)

Fill a bottle with four drops of one color and watch it glow, chime, and fade away, lighting its legend. Forty handcrafted blends, eight fixed virtues, no level clock, and no scores. Your progress stays in your browser.

## Highlights

- **40 blends** across six doubled difficulty bands: Gentle 1–8, Easy 9–16, Thoughtful 17–24, Deep 25–32, Hushed 33–38, and Moonlit 39–40.
- **A steady curve:** every blend has one empty bottle and shortest solutions from 8 to 27 pours. Par never decreases; blends within a band come in pairs sharing the same shortest length.
- **Progress carried forward:** all 20 original blends stay in the library at their new positions, and an existing 20-blend local save is migrated to the matching blends in the 40-blend library.
- **More room to play:** the shelf and bottles now take center stage, while the title, pour counter, and rule hints are smaller and quieter.
- **Clearer palette:** the final "Clear jewel" colors keep the muted feel while separating every virtue more clearly; the white motifs and names are unchanged.
- **Help anytime:** a brief three-step rule card opens from the header, the footer, Pause, or `?`. It also appears on the first visit.
- **Options:** Pause → Options (or the footer) opens switches for unlimited undo and unlimited nudge, both off by default. Each refresh selector offers 10, 30, or 60 seconds (60 by default) and is disabled while its unlimited switch is on.
- **Settling sequence:** glow, four-note chime, airy fade, then a lit legend. Multi-bottle colors show multiple swatches under one shared label.
- **Recharging help:** Undo and Nudge are available in every blend, starting at Gentle 1 undo + 1 nudge, Easy 1 + 1, Thoughtful 2 + 1, Deep 3 + 2, Hushed 4 + 2, and Moonlit 5 + 3. When a quota reaches 0, its icon shows a countdown ring for the selected refresh time; one use returns when the wait finishes, then recharging stops until the quota empties again. Restart is always free and resets quotas and timers.
- **Gentle features:** blend picker, unlock-all, local save, sound toggle, pause/settings, and optional break reminders. A stuck shelf no longer interrupts with a pop-up.
- **Plays everywhere:** mouse, touch, and keyboard; responsive from 320 px; reduced-motion support.

## Play locally

Requires Node.js 20 or newer. There is no install or build step.

```sh
npm start
# open http://127.0.0.1:8787
```

The game is plain HTML, CSS, and ES modules with no runtime dependencies, accounts, analytics, or network requests.

## Tests

```sh
npm test                 # 44 unit tests
npm run test:browser     # seven Chrome/Edge checks; needs Node.js 22+
```

Set `MAGIC_POTION_URL` to run the browser checks against a deployed copy.

## Credits

- Created by **Jian Zheng**. Made with **[DeepSeek](https://www.deepseek.com/)**.
- Pour sound: [“Pour Water Into Glass” by IENBA](https://freesound.org/people/IENBA/sounds/703252/), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), trimmed to the 1.02 s first take. The completion chime and vanish breath are original Web Audio sounds.
- All artwork is original inline SVG.
