/**
 * Gentle help budgets, their recharge, and optional play preferences.
 *
 * Undo and Nudge are available in every tier. Each starts with a small quota.
 * Once an available quota reaches zero, its icon shows a countdown ring; when
 * the configured wait finishes (60 seconds by default, or 10/30 seconds chosen
 * in Options), exactly one use is restored. Recharging stops immediately
 * because the count is no longer zero. Using that restored charge starts a
 * fresh wait. This repeats without any lifetime limit.
 *
 * Unlimited undo or nudge leaves that quota untouched, removes its ring, and
 * ignores its refresh delay. Restart is always free and resets the current
 * blend's quotas and timers.
 */
export const HELPER_RECHARGE_MS = 60_000;

export const HELPER_LIMITS_BY_DIFFICULTY = Object.freeze({
  1: Object.freeze({ undo: 1, nudge: 1, undoAvailable: true, nudgeAvailable: true }),
  2: Object.freeze({ undo: 1, nudge: 1, undoAvailable: true, nudgeAvailable: true }),
  3: Object.freeze({ undo: 2, nudge: 1, undoAvailable: true, nudgeAvailable: true }),
  4: Object.freeze({ undo: 3, nudge: 2, undoAvailable: true, nudgeAvailable: true }),
  5: Object.freeze({ undo: 4, nudge: 2, undoAvailable: true, nudgeAvailable: true }),
  6: Object.freeze({ undo: 5, nudge: 3, undoAvailable: true, nudgeAvailable: true }),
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

function refreshKey(kind) {
  return kind === 'undo' ? 'undoRefreshMs' : 'nudgeRefreshMs';
}

function unlimitedKey(kind) {
  return kind === 'undo' ? 'undoUnlimited' : 'nudgeUnlimited';
}

function helperAvailable(budget, kind) {
  if (!budget) return false;
  return kind === 'undo'
    ? Boolean(budget.undoAvailable)
    : Boolean(budget.nudgeAvailable);
}

function helperUnlimited(budget, kind) {
  return Boolean(budget?.[unlimitedKey(kind)]);
}

function asRefreshMs(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function refreshDuration(budget, kind) {
  return asRefreshMs(budget?.[refreshKey(kind)], HELPER_RECHARGE_MS);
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

export function createHelperBudget(level, now = Date.now(), options = {}) {
  const limits = helperLimitsForLevel(level);
  const preferences =
    options && typeof options === 'object' ? options : {};
  const budget = {
    undoLeft: limits.undo,
    nudgeLeft: limits.nudge,
    undoLimit: limits.undo,
    nudgeLimit: limits.nudge,
    undoAvailable: limits.undoAvailable,
    nudgeAvailable: limits.nudgeAvailable,
    undoUnlimited: Boolean(preferences.undoUnlimited),
    nudgeUnlimited: Boolean(preferences.nudgeUnlimited),
    undoRefreshMs: asRefreshMs(
      preferences.undoRefreshMs,
      HELPER_RECHARGE_MS,
    ),
    nudgeRefreshMs: asRefreshMs(
      preferences.nudgeRefreshMs,
      HELPER_RECHARGE_MS,
    ),
    undoReadyAt: null,
    nudgeReadyAt: null,
  };

  for (const kind of ['undo', 'nudge']) {
    const leftKey = helperKey(kind);
    if (
      helperAvailable(budget, kind) &&
      !helperUnlimited(budget, kind) &&
      budget[leftKey] === 0
    ) {
      budget[readyKey(kind)] = now + refreshDuration(budget, kind);
    }
  }
  return budget;
}

/**
 * Spend one use without mutating the previous budget. Spending the last use
 * starts a recharge for helpers that are available and not unlimited.
 */
export function spendHelper(budget, kind, now = Date.now()) {
  if (!budget || (kind !== 'undo' && kind !== 'nudge')) return budget;
  if (!helperAvailable(budget, kind) || helperUnlimited(budget, kind)) {
    return budget;
  }
  const key = helperKey(kind);
  if (!Number.isInteger(budget[key]) || budget[key] <= 0) return budget;

  const next = { ...budget, [key]: budget[key] - 1 };
  if (next[key] === 0) {
    next[readyKey(kind)] = now + refreshDuration(budget, kind);
  }
  return next;
}

/**
 * The countdown for one helper. `fraction` starts at 1 when a quota empties
 * and reaches 0 when its configured refresh delay is complete. A fraction of
 * zero means the next tick will restore one use.
 */
export function helperCooldownFor(budget, kind, now = Date.now()) {
  if (
    !budget ||
    (kind !== 'undo' && kind !== 'nudge') ||
    !helperAvailable(budget, kind) ||
    helperUnlimited(budget, kind)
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
    fraction: Math.min(1, remainingMs / refreshDuration(budget, kind)),
  };
}

export function hasActiveHelperCooldown(budget) {
  if (!budget) return false;
  return ['undo', 'nudge'].some((kind) => {
    return (
      helperAvailable(budget, kind) &&
      !helperUnlimited(budget, kind) &&
      budget[helperKey(kind)] === 0 &&
      Number.isFinite(budget[readyKey(kind)])
    );
  });
}

/**
 * Restore exactly one use for each quota whose empty wait has completed.
 * A restored quota is no longer zero, so it never climbs above one by itself.
 */
export function advanceHelperCooldowns(budget, now = Date.now()) {
  if (!budget) return budget;
  let next = budget;

  for (const kind of ['undo', 'nudge']) {
    if (!helperAvailable(next, kind) || helperUnlimited(next, kind)) continue;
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

/**
 * Apply unlimited switches and refresh delays to a live budget. An active
 * countdown keeps its remaining fraction when the delay changes. Turning a
 * helper unlimited clears its ring; turning that off while empty starts a
 * fresh countdown with the configured delay.
 */
export function updateHelperOptions(budget, options = {}, now = Date.now()) {
  if (!budget) return budget;
  const preferences =
    options && typeof options === 'object' ? options : {};
  let next = budget;

  for (const kind of ['undo', 'nudge']) {
    const previousUnlimited = helperUnlimited(budget, kind);
    const requestedUnlimited =
      kind === 'undo' ? preferences.undoUnlimited : preferences.nudgeUnlimited;
    const unlimited =
      typeof requestedUnlimited === 'boolean'
        ? requestedUnlimited
        : previousUnlimited;
    const previousRefresh = refreshDuration(budget, kind);
    const requestedRefresh =
      kind === 'undo' ? preferences.undoRefreshMs : preferences.nudgeRefreshMs;
    const refreshMs = asRefreshMs(requestedRefresh, previousRefresh);
    const leftKey = helperKey(kind);
    const readyAtKey = readyKey(kind);
    const left = budget[leftKey];
    const readyAt = budget[readyAtKey];
    let nextReadyAt = null;

    if (helperAvailable(budget, kind) && !unlimited && left === 0) {
      if (previousUnlimited || !Number.isFinite(readyAt)) {
        nextReadyAt = now + refreshMs;
      } else {
        const remaining = Math.max(0, readyAt - now);
        nextReadyAt =
          now + Math.min(refreshMs, remaining * (refreshMs / previousRefresh));
      }
    }

    next = {
      ...next,
      [unlimitedKey(kind)]: unlimited,
      [refreshKey(kind)]: refreshMs,
      [readyAtKey]: nextReadyAt,
    };
  }
  return next;
}
