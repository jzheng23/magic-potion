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

test('undo and nudge stay permanently unavailable in Gentle and Easy blends', () => {
  const easyLevels = LEVELS.filter((item) => item.difficulty <= 2);
  assert.ok(easyLevels.some((item) => item.difficultyLabel === 'Gentle'));
  assert.ok(easyLevels.some((item) => item.difficultyLabel === 'Easy'));

  for (const level of easyLevels) {
    assert.deepEqual(helperLimitsForLevel(level), {
      undo: 0,
      nudge: 0,
      recharge: false,
    });
    const budget = createHelperBudget(level, 1_000);
    assert.equal(budget.undoLeft, 0);
    assert.equal(budget.nudgeLeft, 0);
    assert.equal(budget.recharge, false);
    assert.equal(budget.undoReadyAt, null);
    assert.equal(budget.nudgeReadyAt, null);
    assert.equal(hasActiveHelperCooldown(budget), false);
    assert.equal(spendHelper(budget, 'undo', 1_000), budget);
    assert.equal(spendHelper(budget, 'nudge', 1_000), budget);
    assert.equal(advanceHelperCooldowns(budget, 100_000), budget);
  }
});

test('harder tiers start one use lower and begin a cooldown when a count starts at zero', () => {
  assert.deepEqual(HELPER_LIMITS_BY_DIFFICULTY, {
    1: { undo: 0, nudge: 0, recharge: false },
    2: { undo: 0, nudge: 0, recharge: false },
    3: { undo: 1, nudge: 0, recharge: true },
    4: { undo: 2, nudge: 1, recharge: true },
    5: { undo: 3, nudge: 1, recharge: true },
    6: { undo: 4, nudge: 2, recharge: true },
  });

  const thoughtful = LEVELS.find((item) => item.name === 'Lavender Hour');
  assert.equal(thoughtful.difficultyLabel, 'Thoughtful');
  const now = 1_000;
  const budget = createHelperBudget(thoughtful, now);
  assert.deepEqual(budget, {
    undoLeft: 1,
    nudgeLeft: 0,
    undoLimit: 1,
    nudgeLimit: 0,
    recharge: true,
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
  assert.equal(deepBudget.undoLeft, 2);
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
  assert.equal(initial.undoLeft, 2);
  assert.equal(initial.undoReadyAt, null);

  const oneLeft = spendHelper(initial, 'undo', 2_000);
  assert.equal(oneLeft.undoLeft, 1);
  assert.equal(oneLeft.undoReadyAt, null);
  assert.equal(initial.undoLeft, 2, 'the previous budget is untouched');
  assert.equal(hasActiveHelperCooldown(oneLeft), false);

  const empty = spendHelper(oneLeft, 'undo', 3_000);
  assert.equal(empty.undoLeft, 0);
  assert.equal(empty.undoReadyAt, 63_000);
  assert.equal(hasActiveHelperCooldown(empty), true);
  assert.equal(spendHelper(empty, 'undo', 4_000), empty);
  assert.equal(spendHelper(initial, 'other'), initial);

  const restored = advanceHelperCooldowns(empty, 63_000);
  assert.equal(restored.undoLeft, 1, 'an empty quota restores only one use');
  assert.equal(restored.undoReadyAt, null);
});
