import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../../src/levels.js';
import { createGame, tapBottle, isSolvedBottles } from '../../src/engine.js';
import { solveBottles } from '../../src/solver.js';

test('First Bloom has a seven-pour shortest solution', () => {
  const level = LEVELS[0];
  const result = solveBottles(level.bottles, level.capacity);

  assert.equal(result.solvable, true);
  assert.equal(result.complete, true);
  assert.equal(result.moves.length, 7);
  assert.ok(result.explored > 0);
});

test('replaying the solver path wins the real game', () => {
  const level = LEVELS[0];
  const result = solveBottles(level.bottles, level.capacity);
  let game = createGame(level);

  for (const move of result.moves) {
    const selected = tapBottle(game, move.from);
    assert.equal(selected.event.type, 'select');
    const poured = tapBottle(selected.state, move.to);
    assert.equal(poured.event.type, 'pour');
    game = poured.state;
  }

  assert.equal(game.status, 'won');
  assert.equal(game.moves, result.moves.length);
  assert.equal(isSolvedBottles(game.bottles, level.capacity), true);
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
