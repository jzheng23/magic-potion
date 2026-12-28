/**
 * Handcrafted blends.
 *
 * Bottles are listed left to right. Each bottle lists its drops from bottom to
 * top, so the last entry is the potion that can be poured next.
 *
 * The approval slice intentionally contains one playable blend. The remaining
 * 19 handcrafted blends are added after the slice is approved.
 */
export const PLANNED_LEVEL_COUNT = 20;

export const LEVELS = Object.freeze([
  Object.freeze({
    id: 1,
    name: 'First Bloom',
    blurb: 'Three virtues, two empty vessels, and all the time you need.',
    difficulty: 1,
    difficultyLabel: 'Gentle',
    capacity: 4,
    bottles: Object.freeze([
      Object.freeze(['love', 'courage', 'courage', 'kindness']),
      Object.freeze(['courage', 'kindness', 'kindness', 'love']),
      Object.freeze(['kindness', 'love', 'love', 'courage']),
      Object.freeze([]),
      Object.freeze([]),
    ]),
  }),
]);
