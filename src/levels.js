/**
 * The forty handcrafted blends of Magic Potion.
 *
 * Each blend is listed left to right as compact bottle strings, read from
 * bottom to top. Every shelf finishes with a single empty bottle, the trailing
 * '' entry, so each pour has less room to hide a mistake.
 *
 * The six difficulty bands each contain twice as many blends: Gentle 8,
 * Easy 8, Thoughtful 8, Deep 8, Hushed 6, and Moonlit 2. Shortest solutions
 * never decrease across the library, running from 8 to 27 pours; blends in
 * the same band are grouped in pairs with the same par.
 *
 * Code  Virtue
 * L     Love        C     Courage      K     Kindness
 * P     Power       O     Politeness   W     Wisdom
 * T     Patience    H     Hope
 */
export const LEVEL_COUNT = 40;

const VIRTUE_CODES = Object.freeze({
  L: 'love',
  C: 'courage',
  K: 'kindness',
  P: 'power',
  O: 'politeness',
  W: 'wisdom',
  T: 'patience',
  H: 'hope',
});

function decodeBottle(spec, levelId, index) {
  if (spec === '') return Object.freeze([]);
  return Object.freeze(
    [...spec].map((code, drop) => {
      const virtue = VIRTUE_CODES[code];
      if (!virtue) {
        throw new Error(
          `Unknown virtue code "${code}" in blend ${levelId}, bottle ${index + 1}, drop ${drop + 1}`,
        );
      }
      return virtue;
    }),
  );
}

function blend(id, name, difficulty, difficultyLabel, par, blurb, bottleSpecs) {
  const bottles = bottleSpecs.map((spec, index) =>
    decodeBottle(spec, id, index),
  );
  return Object.freeze({
    id,
    name,
    difficulty,
    difficultyLabel,
    par,
    blurb,
    capacity: 4,
    bottles: Object.freeze(bottles),
  });
}

export const LEVELS = Object.freeze([
  // ---------- Gentle · levels 1-8 · 3 virtues ----------
  blend(1, 'First Bloom', 1, 'Gentle', 8,
    'Three virtues, one empty vessel, and all the time you need.',
    ['KLKK', 'CCKL', 'LCLC', '']),
  blend(2, 'Morning Dew', 1, 'Gentle', 9,
    'Three familiar virtues, woven a little closer. Take the first pour slowly.',
    ['KCLC', 'KLLC', 'CLKK', '']),
  blend(3, 'Clover Path', 1, 'Gentle', 10,
    'A longer weave of love, courage, and kindness, with one empty vessel to lean on.',
    ['CLCK', 'LKLK', 'KCLC', '']),
  blend(4, 'Lanterns Low', 1, 'Gentle', 11,
    'Three virtues, a little deeper; every color is still close to home.',
    ['LKCL', 'CKLK', 'CKCL', '']),
  blend(5, 'Petal Drift', 1, 'Gentle', 12,
    'A soft three-color tangle with one spare bottle. Let the petals drift into place.',
    ['KLKC', 'CKCL', 'KLCL', '']),
  blend(6, 'Mosslight', 1, 'Gentle', 12,
    'Three virtues tucked closely together. Watch for matching tops that can join.',
    ['KCKL', 'CLKL', 'CLCK', '']),
  blend(7, "Wren's Corner", 1, 'Gentle', 12,
    'A small tangle with a quiet turn. One careful pour opens the next.',
    ['KCKL', 'LKLC', 'KCLC', '']),
  blend(8, 'Little Lantern', 1, 'Gentle', 12,
    'The last Gentle blend: a slow three-color weave to carry you onward.',
    ['LKCK', 'CLCK', 'LKLC', '']),

  // ---------- Easy · levels 9-16 · 4 virtues ----------
  blend(9, 'The Fourth Petal', 2, 'Easy', 12,
    'Power joins the shelf in warm terracotta. A fourth virtue to settle.',
    ['KLCC', 'PLPL', 'LPCK', 'KCKP', '']),
  blend(10, 'Bramble Path', 2, 'Easy', 12,
    'Four virtues wind together in the brambles. Keep a little room free for the next turn.',
    ['KLPL', 'CLPC', 'PCCP', 'KLKK', '']),
  blend(11, 'Kindled Hearth', 2, 'Easy', 13,
    'Four virtues layered a little deeper. Let the empty bottle be your breath.',
    ['KLCP', 'PKLL', 'CPCP', 'KLKC', '']),
  blend(12, 'Tea & Thyme', 2, 'Easy', 13,
    'A warm four-virtue blend with a few turns tucked into the middle.',
    ['CKPC', 'PLCK', 'KPLP', 'CLKL', '']),
  blend(13, 'Garden Gate', 2, 'Easy', 14,
    'A livelier four-virtue tangle; loosen it one pour at a time.',
    ['LCPK', 'LPKC', 'PKPK', 'LCLC', '']),
  blend(14, 'Orchard Lullaby', 2, 'Easy', 14,
    'Four colors drift through the orchard. Let the empty bottle set the rhythm.',
    ['PLKC', 'CLKP', 'CKCP', 'LKPL', '']),
  blend(15, 'Honey & Hush', 2, 'Easy', 15,
    'A slow, sweet four-virtue untangling before the last Easy blend.',
    ['LCPL', 'CKPK', 'PKPC', 'LKLC', '']),
  blend(16, 'Four Quiet Lights', 2, 'Easy', 15,
    'The last Easy blend: four colors, one spare bottle, and nowhere to rush.',
    ['KCLC', 'KPLP', 'CPKL', 'KPLC', '']),

  // ---------- Thoughtful · levels 17-24 · 5 virtues ----------
  blend(17, 'Lavender Hour', 3, 'Thoughtful', 16,
    'Politeness enters the stillroom in dusty lavender. Five virtues now share the shelf.',
    ['LKCL', 'CKLP', 'PLOC', 'KPOK', 'OCPO', '']),
  blend(18, 'Five Bells', 3, 'Thoughtful', 16,
    'Five virtues ring softly together. Look for the pairs that want to meet.',
    ['OPOC', 'KLKO', 'CPLC', 'LOCK', 'PKLP', '']),
  blend(19, 'Ribbon of Rain', 3, 'Thoughtful', 17,
    'Five virtues in a longer ribbon. There is no hurry to find its end.',
    ['OLCP', 'LKOC', 'OKLC', 'PKPK', 'OPLC', '']),
  blend(20, 'Saffron & Sage', 3, 'Thoughtful', 17,
    'A five-color tangle with a warm heart and a few quiet detours.',
    ['LOPO', 'LKOP', 'OKLP', 'CLCK', 'CPCK', '']),
  blend(21, 'The Polite Pour', 3, 'Thoughtful', 18,
    'A thoughtful five-virtue weave with a twist waiting at every turn.',
    ['KOCO', 'PLOK', 'PLCP', 'COPL', 'CKLK', '']),
  blend(22, 'The Fifth Note', 3, 'Thoughtful', 18,
    'A longer five-virtue weave. Listen for the pour that opens the next one.',
    ['KCPC', 'OCKP', 'PCLK', 'KOLO', 'LOLP', '']),
  blend(23, 'Willow Whispers', 3, 'Thoughtful', 19,
    'A five-virtue weave; let the colors sway where they need to.',
    ['OLKL', 'CPOK', 'OLPK', 'PCKC', 'POLC', '']),
  blend(24, 'Riddle of Reeds', 3, 'Thoughtful', 19,
    'The last Thoughtful blend: five colors, close-woven, with one spare vessel.',
    ['CKCO', 'CKLP', 'KPOL', 'PLOP', 'COLK', '']),

  // ---------- Deep · levels 25-32 · 6 virtues, then 7 ----------
  blend(25, 'Riverwake', 4, 'Deep', 20,
    'Wisdom joins in river slate. Six virtues, and room to think.',
    ['LKPL', 'WCKO', 'PCKO', 'KLCO', 'WPPL', 'WCWO', '']),
  blend(26, 'Night Garden', 4, 'Deep', 20,
    'Six virtues gather after dusk. Find the courage to leave a bottle half-full.',
    ['OCWC', 'PKPO', 'PLCL', 'KPWK', 'LWOC', 'KWLO', '']),
  blend(27, 'Silver Thread', 4, 'Deep', 21,
    'Six virtues in a fine silver tangle. Follow one thread at a time.',
    ['PCLC', 'WCLK', 'KOLW', 'OCOP', 'OWPK', 'PLWK', '']),
  blend(28, 'Cedar & Salt', 4, 'Deep', 21,
    'A deep six-color blend with a long memory and a narrow path through.',
    ['OWLP', 'CKWK', 'LPKL', 'PKOP', 'WOCO', 'LCWC', '']),
  blend(29, 'The Long Table', 4, 'Deep', 22,
    'A longer six-virtue blend with fewer obvious moves.',
    ['LOLP', 'KCKW', 'LOCK', 'CPOW', 'PWPW', 'LCOK', '']),
  blend(30, 'Ember Path', 4, 'Deep', 22,
    'Six colors glowing low. Keep the empty bottle moving and a path will open.',
    ['CKLK', 'POLK', 'OPWO', 'WLOC', 'WKCP', 'CWPL', '']),
  blend(31, 'Quiet Compass', 4, 'Deep', 23,
    'Patience arrives as a seventh virtue. Let the empty bottle point the way.',
    ['OCTO', 'KCKL', 'WOTK', 'KPTL', 'WPPW', 'OTCL', 'CWPL', '']),
  blend(32, 'Seven Silences', 4, 'Deep', 23,
    'Patience joins as the seventh virtue. Seven colors, one empty bottle, and a deeper quiet.',
    ['TOCK', 'OWLK', 'WTLT', 'PCKL', 'PCOW', 'TLPO', 'CWKP', '']),

  // ---------- Hushed · levels 33-38 · 7 virtues ----------
  blend(33, 'Patience Glen', 5, 'Hushed', 24,
    'Seven virtues, more turns, and a deeper quiet.',
    ['TCOW', 'PCKP', 'CWKO', 'LOLL', 'WTWT', 'LOKT', 'CPKP', '']),
  blend(34, 'Dusk Orchard', 5, 'Hushed', 24,
    'A seven-color blend at the edge of evening. The quiet is part of the puzzle.',
    ['LKTL', 'KTWT', 'POPL', 'WOPL', 'KTCW', 'OCKW', 'CPCO', '']),
  blend(35, 'Lanterns in the Leaves', 5, 'Hushed', 25,
    'A deep seven-virtue tangle, hushed and full of small turns.',
    ['PLWO', 'POPW', 'TOKC', 'WCLC', 'OTKT', 'CLKT', 'WPLK', '']),
  blend(36, 'The Last Bell', 5, 'Hushed', 25,
    'Seven virtues in a long, hushed weave. One bottle stays empty until the end.',
    ['WKWK', 'KTLT', 'CWKP', 'PCTC', 'COPO', 'LOWL', 'POLT', '']),
  blend(37, 'Hearth & Horizon', 5, 'Hushed', 26,
    'Hope joins in sea glass while Patience rests for two blends. Seven virtues remain.',
    ['CWPW', 'KOLC', 'HKHL', 'OPHO', 'HKCL', 'CWKP', 'LOPW', '']),
  blend(38, 'Moonmilk', 5, 'Hushed', 26,
    'Hope stays in sea glass for one more hushed tangle before the moonlit finale. Seven virtues remain.',
    ['OPKL', 'COCH', 'CHWP', 'WHOP', 'KOLH', 'CKPL', 'WLWK', '']),

  // ---------- Moonlit · levels 39-40 · 8 virtues ----------
  blend(39, 'Starlit Terrace', 6, 'Moonlit', 27,
    'All eight virtues gather beneath the first stars. A quiet terrace, a full shelf, and one spare bottle.',
    ['PCKC', 'OPKL', 'TWPW', 'HLOW', 'CLCL', 'HOHP', 'OWKT', 'HTTK', '']),
  blend(40, 'Moonlit Gathering', 6, 'Moonlit', 27,
    'All eight virtues gather at last. A final, slow untangling for the whole garden.',
    ['OPLC', 'WOCK', 'HTHC', 'LKKO', 'WPWT', 'HCOK', 'LPTL', 'WHTP', '']),
]);
