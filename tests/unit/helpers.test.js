import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../../src/levels.js';
import {
  HELPER_LIMITS_BY_DIFFICULTY,
  HELPER_RECHARGE_MS,
  advanceHelperCooldowns,
  createHelperBudget,
  hasActiveHelperCooldown,
  helperCooldownFor,
  helperLimitsForLevel,
  spendHelper,
} from '../../src/helpers.js';

test('undo is available in every tier while Gentle and Easy keep nudge unavailable', () => {
  const easyLevels = LEVELS.filter((item) => item.difficulty <= 2);
  assert.ok(easyLevels.some((item) => item.difficultyLabel === 'Gentle'));
  assert.ok(easyLevels.some((item) => item.difficultyLabel === 'Easy'));

  for (const level of easyLevels) {
    assert.deepEqual(helperLimitsForLevel(level), {
      undo: 1,
      nudge: 0,
      undoAvailable: true,
      nudgeAvailable: false,
    });
    const budget = createHelperBudget(level, 1_000);
    assert.equal(budget.undoLeft, 1);
    assert.equal(budget.nudgeLeft, 0);
    assert.equal(budget.undoAvailable, true);
    assert.equal(budget.nudgeAvailable, false);
    assert.equal(budget.undoReadyAt, null);
    assert.equal(budget.nudgeReadyAt, null);
    assert.equal(hasActiveHelperCooldown(budget), false);
    assert.equal(spendHelper(budget, 'nudge', 1_000), budget);

    const spent = spendHelper(budget, 'undo', 2_000);
    assert.equal(spent.undoLeft, 0);
    assert.equal(spent.undoReadyAt, 62_000);
    assert.equal(hasActiveHelperCooldown(spent), true);
    assert.equal(budget.undoLeft, 1, 'the previous budget is untouched');

    const restored = advanceHelperCooldowns(spent, 62_000);
    assert.equal(restored.undoLeft, 1);
    assert.equal(restored.undoReadyAt, null);
  }
});

test('each tier starts with the extra undo and zero nudges begin a cooldown', () => {
  assert.deepEqual(HELPER_LIMITS_BY_DIFFICULTY, {
    1: { undo: 1, nudge: 0, undoAvailable: true, nudgeAvailable: false },
    2: { undo: 1, nudge: 0, undoAvailable: true, nudgeAvailable: false },
    3: { undo: 2, nudge: 0, undoAvailable: true, nudgeAvailable: true },
    4: { undo: 3, nudge: 1, undoAvailable: true, nudgeAvailable: true },
    5: { undo: 4, nudge: 1, undoAvailable: true, nudgeAvailable: true },
    6: { undo: 5, nudge: 2, undoAvailable: true, nudgeAvailable: true },
  });

  const thoughtful = LEVELS.find((item) => item.name === 'Lavender Hour');
  assert.equal(thoughtful.difficultyLabel, 'Thoughtful');
  const now = 1_000;
  const budget = createHelperBudget(thoughtful, now);
  assert.deepEqual(budget, {
    undoLeft: 2,
    nudgeLeft: 0,
    undoLimit: 2,
    nudgeLimit: 0,
    undoAvailable: true,
    nudgeAvailable: true,
    undoReadyAt: null,
    nudgeReadyAt: now + HELPER_RECHARGE_MS,
  });
  assert.equal(hasActiveHelperCooldown(budget), true);
  assert.deepEqual(helperCooldownFor(budget, 'nudge', now), {
    active: true,
    remainingMs: 60_000,
    fraction: 1,
  });

  const deep = LEVELS.find((item) => item.name === 'Riverwake');
  const deepBudget = createHelperBudget(deep, now);
  assert.equal(deepBudget.undoLeft, 3);
  assert.equal(deepBudget.nudgeLeft, 1);
  assert.equal(deepBudget.undoReadyAt, null);
  assert.equal(deepBudget.nudgeReadyAt, null);
  assert.equal(hasActiveHelperCooldown(deepBudget), false);
});

test('the ring is full at 60 seconds, half at 30, and a full empty minute restores one use', () => {
  const level = LEVELS.find((item) => item.name === 'Lavender Hour');
  const start = 1_000;
  let budget = createHelperBudget(level, start);

  // Nudge starts at zero: full ring now, half after 30 s, empty at 60 s.
  assert.equal(helperCooldownFor(budget, 'nudge', start).fraction, 1);
  assert.equal(
    helperCooldownFor(budget, 'nudge', start + 30_000).fraction,
    0.5,
  );
  assert.deepEqual(helperCooldownFor(budget, 'nudge', start + 60_000), {
    active: false,
    remainingMs: 0,
    fraction: 0,
  });

  // One tick before the minute is up, nothing has been restored.
  assert.equal(
    advanceHelperCooldowns(budget, start + HELPER_RECHARGE_MS - 1),
    budget,
  );
  budget = advanceHelperCooldowns(budget, start + HELPER_RECHARGE_MS);
  assert.equal(budget.nudgeLeft, 1);
  assert.equal(budget.nudgeReadyAt, null);
  assert.equal(hasActiveHelperCooldown(budget), false);

  // It stays at one indefinitely while untouched.
  budget = advanceHelperCooldowns(budget, start + 300_000);
  assert.equal(budget.nudgeLeft, 1);
  assert.equal(budget.nudgeReadyAt, null);

  // Spending that restored use starts a fresh minute.
  budget = spendHelper(budget, 'nudge', start + 300_000);
  assert.equal(budget.nudgeLeft, 0);
  assert.equal(budget.nudgeReadyAt, start + 360_000);
  assert.equal(
    helperCooldownFor(budget, 'nudge', start + 330_000).fraction,
    0.5,
  );
});

test('spending is immutable, and higher starting quotas only start a cooldown at zero', () => {
  const level = LEVELS.find((item) => item.name === 'Riverwake');
  const initial = createHelperBudget(level, 1_000);
  assert.equal(initial.undoLeft, 3);
  assert.equal(initial.undoReadyAt, null);

  const twoLeft = spendHelper(initial, 'undo', 2_000);
  assert.equal(twoLeft.undoLeft, 2);
  assert.equal(twoLeft.undoReadyAt, null);
  assert.equal(initial.undoLeft, 3, 'the previous budget is untouched');
  assert.equal(hasActiveHelperCooldown(twoLeft), false);

  const oneLeft = spendHelper(twoLeft, 'undo', 3_000);
  assert.equal(oneLeft.undoLeft, 1);
  assert.equal(oneLeft.undoReadyAt, null);
  assert.equal(hasActiveHelperCooldown(oneLeft), false);

  const empty = spendHelper(oneLeft, 'undo', 4_000);
  assert.equal(empty.undoLeft, 0);
  assert.equal(empty.undoReadyAt, 64_000);
  assert.equal(hasActiveHelperCooldown(empty), true);
  assert.equal(spendHelper(empty, 'undo', 5_000), empty);
  assert.equal(spendHelper(initial, 'other'), initial);

  const restored = advanceHelperCooldowns(empty, 64_000);
  assert.equal(restored.undoLeft, 1, 'an empty quota restores only one use');
  assert.equal(restored.undoReadyAt, null);
});
