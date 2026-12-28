/**
 * Small breadth-first solver used to verify every blend and to offer nudges.
 * Bottle order is canonicalised for the visited set, so identical shelf
 * arrangements are only explored once.
 */
import {
  DEFAULT_CAPACITY,
  applyPourToBottles,
  canPourBottles,
  getLegalMovesFromBottles,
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

function looksUniform(bottle) {
  return bottle.length > 0 && bottle.every((virtue) => virtue === bottle[0]);
}

/**
 * A gentle fallback for very large searches: choose a legal move that fills a
 * bottle, joins a matching color, or frees space, without moving a settled
 * single-virtue bottle for no reason.
 */
export function fallbackMove(game) {
  const moves = getLegalMovesFromBottles(game.bottles, game.capacity);
  if (moves.length === 0) return null;

  let best = null;
  let bestScore = -Infinity;
  for (const move of moves) {
    const source = game.bottles[move.from];
    const target = game.bottles[move.to];
    let score = move.count * 2;
    if (target.length > 0) score += 10;
    if (target.length + move.count === game.capacity) score += 6;
    if (source.length === move.count) score += 3;
    if (looksUniform(source)) score -= 4;
    if (target.length === 0) score -= 1;
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

/**
 * Suggest the next pour, or report that the shelf cannot be solved from here.
 * If the exhaustive search budget is exceeded, a safe heuristic legal move is
 * offered instead and `exact` is false.
 */
export function findHint(game, { maxStates = 60000 } = {}) {
  const result = solveGame(game, { maxStates });
  if (result.solvable) {
    return {
      kind: result.moves.length === 0 ? 'settled' : 'move',
      move: result.moves[0] ?? null,
      exact: true,
      complete: true,
    };
  }
  if (result.complete) {
    return { kind: 'unsolvable', move: null, exact: true, complete: true };
  }

  const fallback = fallbackMove(game);
  if (!fallback) {
    return { kind: 'unsolvable', move: null, exact: false, complete: false };
  }
  return {
    kind: 'move',
    move: { from: fallback.from, to: fallback.to },
    exact: false,
    complete: false,
  };
}
