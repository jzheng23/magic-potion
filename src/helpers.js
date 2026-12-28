/**
 * Gentle help budgets for each blend difficulty.
 *
 * Undo and Nudge are simply unavailable in the Gentle and Easy tiers. From
 * Thoughtful onward they return in small, finite amounts that grow with the
 * difficulty of the blend. Restart is always free and resets the budgets for
 * the current blend.
 */
export const HELPER_LIMITS_BY_DIFFICULTY = Object.freeze({
  1: Object.freeze({ undo: 0, nudge: 0 }),
  2: Object.freeze({ undo: 0, nudge: 0 }),
  3: Object.freeze({ undo: 2, nudge: 1 }),
  4: Object.freeze({ undo: 3, nudge: 2 }),
  5: Object.freeze({ undo: 4, nudge: 2 }),
  6: Object.freeze({ undo: 5, nudge: 3 }),
});

const NO_HELP = Object.freeze({ undo: 0, nudge: 0 });

export function helperLimitsForLevel(level) {
  const difficulty = Number.isInteger(level?.difficulty)
    ? level.difficulty
    : 0;
  const limits = HELPER_LIMITS_BY_DIFFICULTY[difficulty] ?? NO_HELP;
  return { undo: limits.undo, nudge: limits.nudge };
}

export function createHelperBudget(level) {
  const { undo, nudge } = helperLimitsForLevel(level);
  return {
    undoLeft: undo,
    nudgeLeft: nudge,
    undoLimit: undo,
    nudgeLimit: nudge,
  };
}

/** Spend one use without mutating the previous budget. */
export function spendHelper(budget, kind) {
  if (!budget || (kind !== 'undo' && kind !== 'nudge')) return budget;
  const key = kind === 'undo' ? 'undoLeft' : 'nudgeLeft';
  if (!Number.isInteger(budget[key]) || budget[key] <= 0) return budget;
  return { ...budget, [key]: budget[key] - 1 };
}
