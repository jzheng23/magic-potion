/**
 * The twenty handcrafted blends of Magic Potion.
 *
 * Each blend is listed left to right as compact bottle strings, read from
 * bottom to top. The two empty bottles that finish every shelf are the trailing
 * '' entries. The difficulty curve is deliberate: each blend has a shortest
 * solution exactly one pour longer than the blend before it (7 through 26).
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
  blend(1, 'First Bloom', 1, 'Gentle', 7,
    'Three virtues, two empty vessels, and all the time you need.',
    ['LCCK', 'CKKL', 'KLLC', '', '']),
  blend(2, 'Morning Dew', 1, 'Gentle', 8,
    'Three familiar virtues, woven a little closer. Take the first pour slowly.',
    ['KKLK', 'CLKL', 'CCLC', '', '']),
  blend(3, 'Clover Path', 1, 'Gentle', 9,
    'A longer weave of love, courage, and kindness, with two empty vessels to lean on.',
    ['CKLK', 'CCLL', 'KLCK', '', '']),
  blend(4, 'Lanterns Low', 1, 'Gentle', 10,
    'The last of the three-virtue blends; every color is still close to home.',
    ['KCLC', 'CKCL', 'KLKL', '', '']),
  blend(5, 'The Fourth Petal', 2, 'Easy', 11,
    'Power joins the shelf in warm terracotta. A fourth virtue to settle.',
    ['LKCC', 'PCKC', 'PPLK', 'LLKP', '', '']),
  blend(6, 'Kindled Hearth', 2, 'Easy', 12,
    'Four virtues layered a little deeper. Let the empty bottles be your breath.',
    ['PLLK', 'LCPK', 'PPKC', 'LCKC', '', '']),
  blend(7, 'Garden Gate', 2, 'Easy', 13,
    'A livelier four-virtue tangle; loosen it one pour at a time.',
    ['KCPK', 'LKLP', 'PKCP', 'LCCL', '', '']),
  blend(8, 'Honey & Hush', 2, 'Easy', 14,
    'The final four-virtue blend of this tier, and a slow, sweet untangling.',
    ['KLPC', 'CLPC', 'LKPL', 'KPCK', '', '']),
  blend(9, 'Lavender Hour', 3, 'Thoughtful', 15,
    'Politeness enters the stillroom in dusty lavender. Five virtues now share the shelf.',
    ['LCLP', 'KKOK', 'PLOP', 'CPKC', 'LOOC', '', '']),
  blend(10, 'Ribbon of Rain', 3, 'Thoughtful', 16,
    'Five virtues in a longer ribbon. There is no hurry to find its end.',
    ['CPOL', 'CLOK', 'CKOP', 'OLPC', 'KKPL', '', '']),
  blend(11, 'The Polite Pour', 3, 'Thoughtful', 17,
    'A thoughtful five-virtue weave with a twist waiting at every turn.',
    ['CKLP', 'CPLK', 'OPOC', 'OLLK', 'OPKC', '', '']),
  blend(12, 'Willow Whispers', 3, 'Thoughtful', 18,
    'The last five-virtue blend; let the colors sway where they need to.',
    ['LCKO', 'PLCK', 'LKOC', 'PCOK', 'POPL', '', '']),
  blend(13, 'Riverwake', 4, 'Deep', 19,
    'Wisdom joins in river slate. Six virtues, and room to think.',
    ['WWLP', 'KOCL', 'PCKW', 'WOKP', 'OCPL', 'KOLC', '', '']),
  blend(14, 'Silver Thread', 4, 'Deep', 20,
    'Six virtues in a fine silver tangle. Follow one thread at a time.',
    ['LLKC', 'PKWP', 'WLCO', 'KCKO', 'OCOL', 'WPWP', '', '']),
  blend(15, 'The Long Table', 4, 'Deep', 21,
    'A longer six-virtue blend with fewer obvious moves.',
    ['WLCO', 'POPW', 'CKCK', 'OPCO', 'KWLK', 'WLPL', '', '']),
  blend(16, 'Quiet Compass', 4, 'Deep', 22,
    'Patience arrives as a seventh virtue. Let the empty bottles point the way.',
    ['CPKC', 'KLWK', 'TWLO', 'TOCW', 'OWLT', 'COLT', 'PPKP', '', '']),
  blend(17, 'Patience Glen', 5, 'Hushed', 23,
    'Seven virtues, more turns, and a deeper quiet.',
    ['CLOL', 'CLLO', 'WCWT', 'KPTW', 'CKTP', 'OPOK', 'PTKW', '', '']),
  blend(18, 'Lanterns in the Leaves', 5, 'Hushed', 24,
    'A deep seven-virtue tangle to close this chapter of the garden.',
    ['CWCP', 'OKTW', 'PLTP', 'OCLP', 'KLTK', 'OKLW', 'WCTO', '', '']),
  blend(19, 'Hearth & Horizon', 5, 'Hushed', 25,
    'Hope joins in sea glass while Patience rests for one blend. Seven virtues remain.',
    ['OWKC', 'HCLP', 'HLCK', 'PLKP', 'PKCH', 'WOWO', 'HLOW', '', '']),
  blend(20, 'Moonlit Gathering', 6, 'Moonlit', 26,
    'All eight virtues gather at last. A final, slow untangling for the whole garden.',
    ['WHOP', 'HLOW', 'KHKL', 'OPKL', 'CTOT', 'LPCK', 'TPWC', 'HTWC', '', '']),
]);
