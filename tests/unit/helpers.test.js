import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../../src/levels.js';
import {
  HELPER_LIMITS_BY_DIFFICULTY,
  createHelperBudget,
  helperLimitsForLevel,
  spendHelper,
} from '../../src/helpers.js';

test('undo and nudge are unavailable in Gentle and Easy blends', () => {
  for (const level of LEVELS.filter((item) => item.difficulty <= 2)) {
    assert.deepEqual(helperLimitsForLevel(level), { undo: 0, nudge: 0 });
    const budget = createHelperBudget(level);
    assert.equal(budget.undoLeft, 0);
    assert.equal(budget.nudgeLeft, 0);
    assert.equal(spendHelper(budget, 'undo'), budget);
    assert.equal(spendHelper(budget, 'nudge'), budget);
  }

  const knownEasy = LEVELS.filter((item) => item.name === 'First Bloom');
  assert.equal(knownEasy[0].difficultyLabel, 'Gentle');
  assert.equal(knownEasy[0].difficulty, 1);
});

test('harder tiers have small finite allowances that rise with difficulty', () => {
  assert.deepEqual(HELPER_LIMITS_BY_DIFFICULTY, {
    1: { undo: 0, nudge: 0 },
    2: { undo: 0, nudge: 0 },
    3: { undo: 2, nudge: 1 },
    4: { undo: 3, nudge: 2 },
    5: { undo: 4, nudge: 2 },
    6: { undo: 5, nudge: 3 },
  });

  for (const level of LEVELS.filter((item) => item.difficulty >= 3)) {
    const budget = createHelperBudget(level);
    assert.ok(budget.undoLeft > 0, `${level.name} should allow some undo`);
    assert.ok(budget.nudgeLeft > 0, `${level.name} should allow some nudge`);
    assert.equal(budget.undoLeft, budget.undoLimit);
    assert.equal(budget.nudgeLeft, budget.nudgeLimit);
  }
});

test('spending undo and nudge is immutable and stops at zero', () => {
  const level = LEVELS.find((item) => item.name === 'Lavender Hour');
  const initial = createHelperBudget(level);
  assert.deepEqual(initial, {
    undoLeft: 2,
    nudgeLeft: 1,
    undoLimit: 2,
    nudgeLimit: 1,
  });

  const afterUndo = spendHelper(initial, 'undo');
  assert.deepEqual(afterUndo, {
    undoLeft: 1,
    nudgeLeft: 1,
    undoLimit: 2,
    nudgeLimit: 1,
  });
  assert.equal(initial.undoLeft, 2, 'the previous budget is untouched');

  const empty = {
    undoLeft: 0,
    nudgeLeft: 0,
    undoLimit: 2,
    nudgeLimit: 1,
  };
  assert.equal(spendHelper(empty, 'undo'), empty);
  assert.equal(spendHelper(empty, 'nudge'), empty);
  assert.equal(spendHelper(initial, 'other'), initial);
});
