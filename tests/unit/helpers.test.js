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
  updateHelperOptions,
} from '../../src/helpers.js';

test('every tier starts with undo and nudge available at the expanded quotas', () => {
  assert.deepEqual(HELPER_LIMITS_BY_DIFFICULTY, {
    1: { undo: 1, nudge: 1, undoAvailable: true, nudgeAvailable: true },
    2: { undo: 1, nudge: 1, undoAvailable: true, nudgeAvailable: true },
    3: { undo: 2, nudge: 1, undoAvailable: true, nudgeAvailable: true },
    4: { undo: 3, nudge: 2, undoAvailable: true, nudgeAvailable: true },
    5: { undo: 4, nudge: 2, undoAvailable: true, nudgeAvailable: true },
    6: { undo: 5, nudge: 3, undoAvailable: true, nudgeAvailable: true },
  });

  const gentleLevels = LEVELS.filter((item) => item.difficulty <= 2);
  assert.ok(gentleLevels.some((item) => item.difficultyLabel === 'Gentle'));
  assert.ok(gentleLevels.some((item) => item.difficultyLabel === 'Easy'));

  for (const level of gentleLevels) {
    assert.deepEqual(helperLimitsForLevel(level), {
      undo: 1,
      nudge: 1,
      undoAvailable: true,
      nudgeAvailable: true,
    });
    const budget = createHelperBudget(level, 1_000);
    assert.equal(budget.undoLeft, 1);
    assert.equal(budget.nudgeLeft, 1);
    assert.equal(budget.undoUnlimited, false);
    assert.equal(budget.nudgeUnlimited, false);
    assert.equal(budget.undoRefreshMs, HELPER_RECHARGE_MS);
    assert.equal(budget.nudgeRefreshMs, HELPER_RECHARGE_MS);
    assert.equal(budget.undoReadyAt, null);
    assert.equal(budget.nudgeReadyAt, null);
    assert.equal(hasActiveHelperCooldown(budget), false);
    assert.deepEqual(helperCooldownFor(budget, 'undo', 1_000), {
      active: false,
      remainingMs: 0,
      fraction: 0,
    });
  }
});

test('default budgets start full with sixty-second refresh delays', () => {
  const thoughtful = LEVELS.find((item) => item.difficulty === 3);
  const budget = createHelperBudget(thoughtful, 1_000);
  assert.deepEqual(budget, {
    undoLeft: 2,
    nudgeLeft: 1,
    undoLimit: 2,
    nudgeLimit: 1,
    undoAvailable: true,
    nudgeAvailable: true,
    undoUnlimited: false,
    nudgeUnlimited: false,
    undoRefreshMs: 60_000,
    nudgeRefreshMs: 60_000,
    undoReadyAt: null,
    nudgeReadyAt: null,
  });
  assert.equal(hasActiveHelperCooldown(budget), false);

  const deep = LEVELS.find((item) => item.difficulty === 4);
  const deepBudget = createHelperBudget(deep, 1_000);
  assert.equal(deepBudget.undoLeft, 3);
  assert.equal(deepBudget.nudgeLeft, 2);

  const moonlit = LEVELS.find((item) => item.difficulty === 6);
  const moonlitBudget = createHelperBudget(moonlit, 1_000);
  assert.equal(moonlitBudget.undoLeft, 5);
  assert.equal(moonlitBudget.nudgeLeft, 3);
});

test('a full ring refills exactly one use after the configured delay', () => {
  const level = LEVELS.find((item) => item.difficulty === 3);
  const start = 1_000;
  let budget = createHelperBudget(level, start);
  budget = spendHelper(budget, 'nudge', start);

  assert.equal(budget.nudgeLeft, 0);
  assert.equal(budget.nudgeReadyAt, start + HELPER_RECHARGE_MS);
  assert.equal(hasActiveHelperCooldown(budget), true);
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

  // One tick before the wait is up, nothing has been restored.
  assert.equal(
    advanceHelperCooldowns(budget, start + HELPER_RECHARGE_MS - 1),
    budget,
  );
  const restored = advanceHelperCooldowns(budget, start + HELPER_RECHARGE_MS);
  assert.equal(restored.nudgeLeft, 1);
  assert.equal(restored.nudgeReadyAt, null);
  assert.equal(hasActiveHelperCooldown(restored), false);

  // It stays at one indefinitely while untouched.
  const idle = advanceHelperCooldowns(restored, start + 300_000);
  assert.equal(idle.nudgeLeft, 1);
  assert.equal(idle.nudgeReadyAt, null);

  // Spending that restored use starts a fresh wait.
  const again = spendHelper(idle, 'nudge', start + 300_000);
  assert.equal(again.nudgeLeft, 0);
  assert.equal(again.nudgeReadyAt, start + 360_000);
  assert.equal(
    helperCooldownFor(again, 'nudge', start + 330_000).fraction,
    0.5,
  );
});

test('spending is immutable, and higher starting quotas only start a cooldown at zero', () => {
  const level = LEVELS.find((item) => item.difficulty === 4);
  const initial = createHelperBudget(level, 1_000);
  assert.equal(initial.undoLeft, 3);
  assert.equal(initial.nudgeLeft, 2);
  assert.equal(initial.undoReadyAt, null);
  assert.equal(initial.nudgeReadyAt, null);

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

test('refresh preferences set the wait for each helper independently', () => {
  const level = LEVELS.find((item) => item.difficulty === 3);
  const budget = createHelperBudget(level, 1_000, {
    undoRefreshMs: 30_000,
    nudgeRefreshMs: 10_000,
  });

  const nudgeEmpty = spendHelper(budget, 'nudge', 2_000);
  assert.equal(nudgeEmpty.nudgeLeft, 0);
  assert.equal(nudgeEmpty.nudgeReadyAt, 12_000);
  assert.equal(helperCooldownFor(nudgeEmpty, 'nudge', 7_000).fraction, 0.5);
  assert.equal(advanceHelperCooldowns(nudgeEmpty, 11_999), nudgeEmpty);
  assert.equal(advanceHelperCooldowns(nudgeEmpty, 12_000).nudgeLeft, 1);

  const undoOne = spendHelper(budget, 'undo', 2_000);
  assert.equal(undoOne.undoLeft, 1);
  assert.equal(undoOne.undoReadyAt, null);
  const undoEmpty = spendHelper(undoOne, 'undo', 3_000);
  assert.equal(undoEmpty.undoLeft, 0);
  assert.equal(undoEmpty.undoReadyAt, 33_000);
  assert.equal(helperCooldownFor(undoEmpty, 'undo', 18_000).fraction, 0.5);
  assert.equal(advanceHelperCooldowns(undoEmpty, 33_000).undoLeft, 1);

  // Changing the delay mid-countdown keeps the ring at the same fraction.
  const adjusted = updateHelperOptions(
    nudgeEmpty,
    { nudgeRefreshMs: 60_000 },
    7_000,
  );
  assert.equal(adjusted.nudgeRefreshMs, 60_000);
  assert.equal(adjusted.nudgeReadyAt, 37_000);
  assert.equal(helperCooldownFor(adjusted, 'nudge', 7_000).fraction, 0.5);
  assert.equal(advanceHelperCooldowns(adjusted, 37_000).nudgeLeft, 1);
  assert.equal(budget.nudgeReadyAt, null, 'the previous budget is untouched');
});

test('unlimited switches preserve quotas and remove their rings', () => {
  const level = LEVELS.find((item) => item.difficulty === 3);
  const unlimited = createHelperBudget(level, 1_000, {
    undoUnlimited: true,
    nudgeUnlimited: true,
  });
  assert.equal(unlimited.undoUnlimited, true);
  assert.equal(unlimited.nudgeUnlimited, true);
  assert.equal(spendHelper(unlimited, 'undo', 2_000), unlimited);
  assert.equal(spendHelper(unlimited, 'nudge', 2_000), unlimited);
  assert.equal(unlimited.undoLeft, 2);
  assert.equal(unlimited.nudgeLeft, 1);
  assert.equal(hasActiveHelperCooldown(unlimited), false);
  assert.equal(helperCooldownFor(unlimited, 'undo', 2_000).active, false);
  assert.equal(helperCooldownFor(unlimited, 'nudge', 2_000).active, false);

  const limited = updateHelperOptions(
    unlimited,
    { undoUnlimited: false, nudgeUnlimited: false },
    3_000,
  );
  assert.equal(limited.undoUnlimited, false);
  assert.equal(limited.nudgeUnlimited, false);
  assert.equal(limited.undoLeft, 2);
  assert.equal(limited.nudgeLeft, 1);
  assert.equal(limited.undoReadyAt, null);
  assert.equal(limited.nudgeReadyAt, null);
  assert.equal(hasActiveHelperCooldown(limited), false);
});

test('turning unlimited off while empty starts a fresh configured wait', () => {
  const level = LEVELS.find((item) => item.difficulty === 3);
  const spent = spendHelper(createHelperBudget(level, 1_000), 'nudge', 2_000);
  assert.equal(spent.nudgeLeft, 0);
  assert.equal(spent.nudgeReadyAt, 62_000);

  const unlimited = updateHelperOptions(spent, { nudgeUnlimited: true }, 3_000);
  assert.equal(unlimited.nudgeUnlimited, true);
  assert.equal(unlimited.nudgeReadyAt, null);
  assert.equal(hasActiveHelperCooldown(unlimited), false);

  const limited = updateHelperOptions(
    unlimited,
    { nudgeUnlimited: false, nudgeRefreshMs: 30_000 },
    4_000,
  );
  assert.equal(limited.nudgeUnlimited, false);
  assert.equal(limited.nudgeRefreshMs, 30_000);
  assert.equal(limited.nudgeReadyAt, 34_000);
  assert.equal(hasActiveHelperCooldown(limited), true);
  assert.equal(helperCooldownFor(limited, 'nudge', 4_000).fraction, 1);
  assert.equal(advanceHelperCooldowns(limited, 34_000).nudgeLeft, 1);
});
