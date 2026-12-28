/**
 * The twenty handcrafted blends of Magic Potion.
 *
 * Each blend is listed left to right as compact bottle strings, read from
 * bottom to top. Every shelf finishes with a single empty bottle, the trailing
 * '' entry, so each pour has less room to hide a mistake. The difficulty curve
 * is deliberate: each blend has a shortest solution exactly one pour longer
 * than the blend before it (8 through 27).
 *
 * Code  Virtue
 * L     Love        C     Courage      K     Kindness
 * P     Power       O     Politeness   W     Wisdom
 * T     Patience    H     Hope
 */
export const LEVEL_COUNT = 20;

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
    'The last of the three-virtue blends; every color is still close to home.',
    ['LKCL', 'CKLK', 'CKCL', '']),
  blend(5, 'The Fourth Petal', 2, 'Easy', 12,
    'Power joins the shelf in warm terracotta. A fourth virtue to settle.',
    ['KLCC', 'PLPL', 'LPCK', 'KCKP', '']),
  blend(6, 'Kindled Hearth', 2, 'Easy', 13,
    'Four virtues layered a little deeper. Let the empty bottle be your breath.',
    ['KLCP', 'PKLL', 'CPCP', 'KLKC', '']),
  blend(7, 'Garden Gate', 2, 'Easy', 14,
    'A livelier four-virtue tangle; loosen it one pour at a time.',
    ['LCPK', 'LPKC', 'PKPK', 'LCLC', '']),
  blend(8, 'Honey & Hush', 2, 'Easy', 15,
    'The final four-virtue blend of this tier, and a slow, sweet untangling.',
    ['LCPL', 'CKPK', 'PKPC', 'LKLC', '']),
  blend(9, 'Lavender Hour', 3, 'Thoughtful', 16,
    'Politeness enters the stillroom in dusty lavender. Five virtues now share the shelf.',
    ['LKCL', 'CKLP', 'PLOC', 'KPOK', 'OCPO', '']),
  blend(10, 'Ribbon of Rain', 3, 'Thoughtful', 17,
    'Five virtues in a longer ribbon. There is no hurry to find its end.',
    ['OLCP', 'LKOC', 'OKLC', 'PKPK', 'OPLC', '']),
  blend(11, 'The Polite Pour', 3, 'Thoughtful', 18,
    'A thoughtful five-virtue weave with a twist waiting at every turn.',
    ['KOCO', 'PLOK', 'PLCP', 'COPL', 'CKLK', '']),
  blend(12, 'Willow Whispers', 3, 'Thoughtful', 19,
    'The last five-virtue blend; let the colors sway where they need to.',
    ['OLKL', 'CPOK', 'OLPK', 'PCKC', 'POLC', '']),
  blend(13, 'Riverwake', 4, 'Deep', 20,
    'Wisdom joins in river slate. Six virtues, and room to think.',
    ['LKPL', 'WCKO', 'PCKO', 'KLCO', 'WPPL', 'WCWO', '']),
  blend(14, 'Silver Thread', 4, 'Deep', 21,
    'Six virtues in a fine silver tangle. Follow one thread at a time.',
    ['PCLC', 'WCLK', 'KOLW', 'OCOP', 'OWPK', 'PLWK', '']),
  blend(15, 'The Long Table', 4, 'Deep', 22,
    'A longer six-virtue blend with fewer obvious moves.',
    ['LOLP', 'KCKW', 'LOCK', 'CPOW', 'PWPW', 'LCOK', '']),
  blend(16, 'Quiet Compass', 4, 'Deep', 23,
    'Patience arrives as a seventh virtue. Let the empty bottle point the way.',
    ['OCTO', 'KCKL', 'WOTK', 'KPTL', 'WPPW', 'OTCL', 'CWPL', '']),
  blend(17, 'Patience Glen', 5, 'Hushed', 24,
    'Seven virtues, more turns, and a deeper quiet.',
    ['TCOW', 'PCKP', 'CWKO', 'LOLL', 'WTWT', 'LOKT', 'CPKP', '']),
  blend(18, 'Lanterns in the Leaves', 5, 'Hushed', 25,
    'A deep seven-virtue tangle to close this chapter of the garden.',
    ['PLWO', 'POPW', 'TOKC', 'WCLC', 'OTKT', 'CLKT', 'WPLK', '']),
  blend(19, 'Hearth & Horizon', 5, 'Hushed', 26,
    'Hope joins in sea glass while Patience rests for one blend. Seven virtues remain.',
    ['CWPW', 'KOLC', 'HKHL', 'OPHO', 'HKCL', 'CWKP', 'LOPW', '']),
  blend(20, 'Moonlit Gathering', 6, 'Moonlit', 27,
    'All eight virtues gather at last. A final, slow untangling for the whole garden.',
    ['OPLC', 'WOCK', 'HTHC', 'LKKO', 'WPWT', 'HCOK', 'LPTL', 'WHTP', '']),
]);
