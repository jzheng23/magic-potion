/**
 * Gentle help budgets and their one-minute recharge.
 *
 * Undo is available in every tier. Nudge is unavailable in Gentle and Easy;
 * from Thoughtful onward it begins with a small quota. Once an available quota
 * reaches zero, its icon shows a 60-second countdown ring; after a full minute
 * exactly one use is restored, and recharging stops immediately because the
 * count is no longer zero. Using that restored charge starts a fresh minute.
 * This repeats without any lifetime limit.
 *
 * Restart is always free and resets the current blend's quotas and timers.
 */
export const HELPER_RECHARGE_MS = 60_000;

export const HELPER_LIMITS_BY_DIFFICULTY = Object.freeze({
  1: Object.freeze({ undo: 1, nudge: 0, undoAvailable: true, nudgeAvailable: false }),
  2: Object.freeze({ undo: 1, nudge: 0, undoAvailable: true, nudgeAvailable: false }),
  3: Object.freeze({ undo: 2, nudge: 0, undoAvailable: true, nudgeAvailable: true }),
  4: Object.freeze({ undo: 3, nudge: 1, undoAvailable: true, nudgeAvailable: true }),
  5: Object.freeze({ undo: 4, nudge: 1, undoAvailable: true, nudgeAvailable: true }),
  6: Object.freeze({ undo: 5, nudge: 2, undoAvailable: true, nudgeAvailable: true }),
});

const NO_HELP = Object.freeze({
  undo: 0,
  nudge: 0,
  undoAvailable: false,
  nudgeAvailable: false,
});

function helperKey(kind) {
  return kind === 'undo' ? 'undoLeft' : 'nudgeLeft';
}

function readyKey(kind) {
  return kind === 'undo' ? 'undoReadyAt' : 'nudgeReadyAt';
}

function helperAvailable(budget, kind) {
  if (!budget) return false;
  return kind === 'undo'
    ? Boolean(budget.undoAvailable)
    : Boolean(budget.nudgeAvailable);
}

export function helperLimitsForLevel(level) {
  const difficulty = Number.isInteger(level?.difficulty)
    ? level.difficulty
    : 0;
  const limits = HELPER_LIMITS_BY_DIFFICULTY[difficulty] ?? NO_HELP;
  return {
    undo: limits.undo,
    nudge: limits.nudge,
    undoAvailable: limits.undoAvailable,
    nudgeAvailable: limits.nudgeAvailable,
  };
}

export function createHelperBudget(level, now = Date.now()) {
  const limits = helperLimitsForLevel(level);
  const budget = {
    undoLeft: limits.undo,
    nudgeLeft: limits.nudge,
    undoLimit: limits.undo,
    nudgeLimit: limits.nudge,
    undoAvailable: limits.undoAvailable,
    nudgeAvailable: limits.nudgeAvailable,
    undoReadyAt: null,
    nudgeReadyAt: null,
  };

  // Thoughtful begins with zero nudges, so that countdown starts immediately.
  if (budget.undoAvailable && budget.undoLeft === 0) {
    budget.undoReadyAt = now + HELPER_RECHARGE_MS;
  }
  if (budget.nudgeAvailable && budget.nudgeLeft === 0) {
    budget.nudgeReadyAt = now + HELPER_RECHARGE_MS;
  }
  return budget;
}

/**
 * Spend one use without mutating the previous budget. Spending the last use
 * starts a recharge for helpers that are available.
 */
export function spendHelper(budget, kind, now = Date.now()) {
  if (!budget || (kind !== 'undo' && kind !== 'nudge')) return budget;
  if (!helperAvailable(budget, kind)) return budget;
  const key = helperKey(kind);
  if (!Number.isInteger(budget[key]) || budget[key] <= 0) return budget;

  const next = { ...budget, [key]: budget[key] - 1 };
  if (next[key] === 0) {
    next[readyKey(kind)] = now + HELPER_RECHARGE_MS;
  }
  return next;
}

/**
 * The countdown for one helper. `fraction` is 1 at the start (full circle,
 * 60 seconds) and 0.5 after 30 seconds. A fraction of zero means that minute
 * has completed and the next tick will restore one use.
 */
export function helperCooldownFor(budget, kind, now = Date.now()) {
  if (
    !budget ||
    (kind !== 'undo' && kind !== 'nudge') ||
    !helperAvailable(budget, kind)
  ) {
    return { active: false, remainingMs: 0, fraction: 0 };
  }
  if (budget[helperKey(kind)] !== 0) {
    return { active: false, remainingMs: 0, fraction: 0 };
  }
  const readyAt = budget[readyKey(kind)];
  if (!Number.isFinite(readyAt)) {
    return { active: false, remainingMs: 0, fraction: 0 };
  }
  const remainingMs = Math.max(0, readyAt - now);
  return {
    active: remainingMs > 0,
    remainingMs,
    fraction: Math.min(1, remainingMs / HELPER_RECHARGE_MS),
  };
}

export function hasActiveHelperCooldown(budget) {
  if (!budget) return false;
  return (
    (budget.undoAvailable &&
      budget.undoLeft === 0 &&
      Number.isFinite(budget.undoReadyAt)) ||
    (budget.nudgeAvailable &&
      budget.nudgeLeft === 0 &&
      Number.isFinite(budget.nudgeReadyAt))
  );
}

/**
 * Restore exactly one use for each quota whose empty minute has completed.
 * A restored quota is no longer zero, so it never climbs above one by itself.
 */
export function advanceHelperCooldowns(budget, now = Date.now()) {
  if (!budget) return budget;
  let next = budget;

  for (const kind of ['undo', 'nudge']) {
    if (!helperAvailable(next, kind)) continue;
    const leftKey = helperKey(kind);
    const readyAtKey = readyKey(kind);
    const readyAt = next[readyAtKey];
    if (
      next[leftKey] === 0 &&
      Number.isFinite(readyAt) &&
      readyAt <= now
    ) {
      next = { ...next, [leftKey]: 1, [readyAtKey]: null };
    } else if (next[leftKey] > 0 && next[readyAtKey] !== null) {
      next = { ...next, [readyAtKey]: null };
    }
  }
  return next;
}
