/**
 * Small breadth-first solver used to verify every blend and to offer nudges.
 * Bottle order is canonicalised for the visited set, so identical shelf
 * arrangements are only explored once.
 */
import {
  DEFAULT_CAPACITY,
  applyPourToBottles,
  canPourBottles,
  isSolvedBottles,
} from './engine.js';

function canonicalKey(bottles) {
  return bottles
    .map((bottle) => bottle.join(','))
    .sort()
    .join('|');
}

function isUniform(bottle) {
  return bottle.length > 0 && bottle.every((virtue) => virtue === bottle[0]);
}

/**
 * @returns {{solvable: boolean, moves: Array<{from: number, to: number}>, explored: number, complete: boolean}}
 * `complete` is false only when the search reached maxStates before finishing.
 */
export function solveBottles(
  bottles,
  capacity = DEFAULT_CAPACITY,
  { maxStates = 60000 } = {},
) {
  const initial = bottles.map((bottle) => [...bottle]);
  if (isSolvedBottles(initial, capacity)) {
    return { solvable: true, moves: [], explored: 0, complete: true };
  }

  const queue = [{ bottles: initial, path: [] }];
  const seen = new Set([canonicalKey(initial)]);
  let head = 0;
  let explored = 0;

  while (head < queue.length) {
    if (explored >= maxStates) {
      return { solvable: false, moves: [], explored, complete: false };
    }

    const node = queue[head];
    head += 1;
    explored += 1;

    for (let from = 0; from < node.bottles.length; from += 1) {
      for (let to = 0; to < node.bottles.length; to += 1) {
        if (from === to) continue;
        const check = canPourBottles(node.bottles, capacity, from, to);
        if (!check.ok) continue;

        // Moving a whole single-virtue bottle into an empty bottle only swaps
        // its position. It cannot help, so skip it in the search.
        if (
          node.bottles[to].length === 0 &&
          isUniform(node.bottles[from])
        ) {
          continue;
        }

        const nextBottles = applyPourToBottles(
          node.bottles,
          capacity,
          from,
          to,
        ).bottles;
        const key = canonicalKey(nextBottles);
        if (seen.has(key)) continue;
        seen.add(key);

        const path = [...node.path, { from, to }];
        if (isSolvedBottles(nextBottles, capacity)) {
          return {
            solvable: true,
            moves: path,
            explored,
            complete: true,
          };
        }
        queue.push({ bottles: nextBottles, path });
      }
    }
  }

  return { solvable: false, moves: [], explored, complete: true };
}

export function solveGame(game, options = {}) {
  return solveBottles(game.bottles, game.capacity, options);
}
