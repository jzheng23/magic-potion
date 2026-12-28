import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../../src/levels.js';
import { createGame, tapBottle, isSolvedBottles } from '../../src/engine.js';
import { fallbackMove, findHint, solveBottles } from '../../src/solver.js';

test('all twenty blends are solvable in their declared par', () => {
  for (const level of LEVELS) {
    const result = solveBottles(level.bottles, level.capacity, {
      maxStates: 200000,
    });
    assert.equal(result.solvable, true, `${level.name} should be solvable`);
    assert.equal(result.complete, true);
    assert.equal(
      result.moves.length,
      level.par,
      `${level.name} should need its declared shortest number of pours`,
    );
    assert.ok(result.explored > 0);
  }
});

test('replaying every solver path wins the real game', () => {
  for (const level of LEVELS) {
    const result = solveBottles(level.bottles, level.capacity, {
      maxStates: 200000,
    });
    let game = createGame(level);

    for (const move of result.moves) {
      const selected = tapBottle(game, move.from);
      assert.equal(selected.event.type, 'select');
      const poured = tapBottle(selected.state, move.to);
      assert.equal(poured.event.type, 'pour');
      game = poured.state;
    }

    assert.equal(game.status, 'won', `${level.name} should end in a win`);
    assert.equal(game.moves, result.moves.length);
    assert.equal(isSolvedBottles(game.bottles, level.capacity), true);
  }
});

test('an already solved shelf needs no moves', () => {
  const result = solveBottles([['love', 'love', 'love', 'love'], []], 4);
  assert.deepEqual(result, {
    solvable: true,
    moves: [],
    explored: 0,
    complete: true,
  });
});

test('a full dead-end shelf is reported unsolvable', () => {
  const result = solveBottles(
    [
      ['love', 'courage', 'love', 'courage'],
      ['kindness', 'power', 'kindness', 'power'],
    ],
    4,
  );
  assert.equal(result.solvable, false);
  assert.equal(result.complete, true);
  assert.equal(result.moves.length, 0);
});

test('the search reports when it hits its exploration limit', () => {
  const level = LEVELS[0];
  const result = solveBottles(level.bottles, level.capacity, { maxStates: 1 });
  assert.equal(result.solvable, false);
  assert.equal(result.complete, false);
  assert.equal(result.explored, 1);
});

test('findHint offers the exact next pour for every blend', () => {
  for (const level of LEVELS) {
    const game = createGame(level);
    const solved = solveBottles(level.bottles, level.capacity, {
      maxStates: 200000,
    });
    const hint = findHint(game);
    assert.equal(hint.kind, 'move');
    assert.equal(hint.exact, true);
    assert.deepEqual(hint.move, solved.moves[0]);
  }
});

test('findHint handles settled, unsolvable, and budget-limited shelves', () => {
  const solved = createGame({
    id: 900,
    capacity: 4,
    bottles: [['love', 'love', 'love', 'love'], []],
  });
  assert.equal(findHint(solved).kind, 'settled');

  const stuck = createGame({
    id: 901,
    capacity: 4,
    bottles: [
      ['love', 'courage', 'love', 'courage'],
      ['kindness', 'power', 'kindness', 'power'],
    ],
  });
  assert.equal(findHint(stuck).kind, 'unsolvable');

  const level = LEVELS[0];
  const game = createGame(level);
  const limited = findHint(game, { maxStates: 1 });
  assert.equal(limited.kind, 'move');
  assert.equal(limited.exact, false);
  const selected = tapBottle(game, limited.move.from);
  const poured = tapBottle(selected.state, limited.move.to);
  assert.equal(poured.event.type, 'pour');

  assert.equal(fallbackMove(stuck), null);
});
