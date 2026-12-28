import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPourBottles,
  createGame,
  getLegalMoves,
  isSolvedBottles,
  tapBottle,
  topRunLength,
  undo,
} from '../../src/engine.js';
import { LEVELS } from '../../src/levels.js';

const FIRST_BLOOM_SOLUTION = [
  { from: 0, to: 3 },
  { from: 2, to: 0 },
  { from: 1, to: 2 },
  { from: 1, to: 3 },
  { from: 0, to: 1 },
  { from: 2, to: 0 },
  { from: 2, to: 3 },
];

function play(game, from, to) {
  const selected = tapBottle(game, from);
  assert.equal(selected.event.type, 'select');
  return tapBottle(selected.state, to);
}

test('First Bloom begins with five bottles, three mixed pours, and two empties', () => {
  const level = LEVELS[0];
  const game = createGame(level);

  assert.equal(game.status, 'playing');
  assert.equal(game.moves, 0);
  assert.equal(game.selected, null);
  assert.equal(game.history.length, 0);
  assert.deepEqual(game.bottles, level.bottles);
  assert.notEqual(game.bottles, level.bottles);
  assert.notEqual(game.bottles[0], level.bottles[0]);
  assert.equal(game.bottles[0].length, 4);
  assert.deepEqual(game.bottles.slice(3), [[], []]);
});

test('selecting, setting down, and choosing an empty bottle behave gently', () => {
  const game = createGame(LEVELS[0]);

  const selected = tapBottle(game, 0);
  assert.equal(selected.event.type, 'select');
  assert.equal(selected.event.bottle, 0);
  assert.equal(selected.event.virtue, 'kindness');
  assert.equal(selected.state.selected, 0);
  assert.equal(game.selected, null, 'the previous state is not mutated');

  const setDown = tapBottle(selected.state, 0);
  assert.equal(setDown.event.type, 'deselect');
  assert.equal(setDown.state.selected, null);

  const empty = tapBottle(game, 3);
  assert.equal(empty.event.type, 'empty');
  assert.equal(empty.state.selected, null);
  assert.equal(empty.state.moves, 0);
});

test('a pour moves the largest matching top block into an empty bottle', () => {
  const game = createGame({
    id: 90,
    capacity: 4,
    bottles: [
      ['love', 'courage', 'kindness', 'kindness'],
      ['kindness'],
      [],
    ],
  });

  const result = play(game, 0, 2);
  assert.equal(result.event.type, 'pour');
  assert.equal(result.event.virtue, 'kindness');
  assert.equal(result.event.count, 2);
  assert.deepEqual(result.state.bottles[2], ['kindness', 'kindness']);
  assert.deepEqual(result.state.bottles[0], ['love', 'courage']);
  assert.equal(result.state.moves, 1);
  assert.equal(result.state.history.length, 1);
  assert.equal(result.state.selected, null);
  assert.equal(result.state.status, 'playing');
});

test('a pour stops when the destination bottle fills up', () => {
  const game = createGame({
    id: 91,
    capacity: 4,
    bottles: [
      ['love', 'love', 'love'],
      ['love', 'love', 'love'],
      [],
    ],
  });

  const result = play(game, 0, 1);
  assert.equal(result.event.type, 'pour');
  assert.equal(result.event.count, 1);
  assert.deepEqual(result.state.bottles[0], ['love', 'love']);
  assert.deepEqual(result.state.bottles[1], ['love', 'love', 'love', 'love']);
  assert.equal(result.state.moves, 1);
});

test('a colour mismatch or full bottle is not poured; the tapped bottle lifts instead', () => {
  const mismatch = createGame({
    id: 92,
    capacity: 4,
    bottles: [['love'], ['courage', 'kindness'], []],
  });
  const lifted = tapBottle(mismatch, 0).state;
  const wrong = tapBottle(lifted, 1);
  assert.equal(wrong.event.type, 'invalid');
  assert.equal(wrong.event.reason, 'color-mismatch');
  assert.equal(wrong.event.targetSelected, true);
  assert.equal(wrong.event.targetTop, 'kindness');
  assert.equal(wrong.state.selected, 1);
  assert.equal(wrong.state.moves, 0);
  assert.equal(wrong.state.history.length, 0);
  assert.deepEqual(wrong.state.bottles, mismatch.bottles);

  const full = createGame({
    id: 93,
    capacity: 4,
    bottles: [
      ['love'],
      ['courage', 'courage', 'courage', 'courage'],
      [],
    ],
  });
  const fullLifted = tapBottle(full, 0).state;
  const blocked = tapBottle(fullLifted, 1);
  assert.equal(blocked.event.type, 'invalid');
  assert.equal(blocked.event.reason, 'target-full');
  assert.equal(blocked.event.targetSelected, true);
  assert.equal(blocked.state.selected, 1);
  assert.equal(blocked.state.moves, 0);
});

test('pour helpers reject impossible pours', () => {
  const bottles = [['love'], []];
  assert.equal(canPourBottles(bottles, 4, 0, 0).reason, 'same-bottle');
  assert.equal(canPourBottles(bottles, 4, 1, 0).reason, 'empty-source');
  assert.equal(canPourBottles(bottles, 4, 0, 9).reason, 'out-of-range');
  assert.equal(topRunLength(['love', 'love', 'courage', 'courage']), 2);
  assert.equal(topRunLength([]), 0);
});

test('a complete bottle rests: it cannot be lifted or poured from', () => {
  const game = createGame({
    id: 95,
    capacity: 4,
    bottles: [
      ['love', 'love', 'love', 'love'],
      ['courage', 'courage', 'kindness', 'kindness'],
      ['kindness'],
      [],
    ],
  });

  assert.equal(game.status, 'playing');
  const tap = tapBottle(game, 0);
  assert.equal(tap.event.type, 'settled-bottle');
  assert.equal(tap.event.bottle, 0);
  assert.equal(tap.state, game);
  assert.equal(canPourBottles(game.bottles, 4, 0, 3).reason, 'source-settled');
  assert.equal(
    getLegalMoves(game).some((move) => move.from === 0),
    false,
  );
  assert.equal(tapBottle(game, 1).event.type, 'select');
});

test('First Bloom is won in seven pours and can be undone back to play', () => {
  let game = createGame(LEVELS[0]);
  let movedDrops = 0;

  for (const [index, move] of FIRST_BLOOM_SOLUTION.entries()) {
    const result = play(game, move.from, move.to);
    assert.equal(result.event.type, 'pour', `move ${index + 1} should pour`);
    assert.ok(result.event.count >= 1, `move ${index + 1} should move a drop`);
    movedDrops += result.event.count;
    game = result.state;
  }

  assert.equal(movedDrops, 12, 'all three virtues return to their own bottles');
  assert.equal(game.status, 'won');
  assert.equal(game.moves, 7);
  assert.equal(game.history.length, 7);
  assert.equal(isSolvedBottles(game.bottles, game.capacity), true);
  for (const bottle of game.bottles) {
    assert.ok(
      bottle.length === 0 ||
        (bottle.length === 4 && bottle.every((v) => v === bottle[0])),
    );
  }

  const afterWin = tapBottle(game, 0);
  assert.equal(afterWin.event.type, 'settled');
  assert.equal(afterWin.state.status, 'won');

  const undone = undo(game);
  assert.equal(undone.event.type, 'undo');
  assert.equal(undone.state.status, 'playing');
  assert.equal(undone.state.moves, 6);
  assert.equal(undone.state.history.length, 6);
  assert.equal(undone.state.selected, null);
  assert.equal(isSolvedBottles(undone.state.bottles, 4), false);
});

test('undo with no history is a no-op', () => {
  const game = createGame(LEVELS[0]);
  const result = undo(game);
  assert.equal(result.event.type, 'undo-empty');
  assert.equal(result.state, game);
});

test('a shelf with no legal pours is reported as stuck', () => {
  const stuck = createGame({
    id: 94,
    capacity: 4,
    bottles: [
      ['love', 'courage', 'love', 'courage'],
      ['kindness', 'power', 'kindness', 'power'],
    ],
  });
  assert.equal(stuck.status, 'stuck');
  assert.equal(getLegalMoves(stuck).length, 0);
  const tap = tapBottle(stuck, 0);
  assert.equal(tap.event.type, 'settled');
  assert.equal(tap.state, stuck);
});
