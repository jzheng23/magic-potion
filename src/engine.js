/**
 * Pure pour-puzzle state and rules. No DOM, storage, or browser APIs live here,
 * which keeps the rules testable and the interface honest.
 */
export const DEFAULT_CAPACITY = 4;

function cloneBottles(bottles) {
  return bottles.map((bottle) => [...bottle]);
}

export function topOf(bottle) {
  return bottle.length > 0 ? bottle[bottle.length - 1] : null;
}

export function topRunLength(bottle) {
  if (bottle.length === 0) return 0;
  const top = topOf(bottle);
  let run = 1;
  for (let index = bottle.length - 2; index >= 0; index -= 1) {
    if (bottle[index] !== top) break;
    run += 1;
  }
  return run;
}

export function isBottleComplete(bottle, capacity = DEFAULT_CAPACITY) {
  return (
    bottle.length === capacity &&
    bottle.length > 0 &&
    bottle.every((virtue) => virtue === bottle[0])
  );
}

export function isSolvedBottles(bottles, capacity = DEFAULT_CAPACITY) {
  return bottles.every(
    (bottle) => bottle.length === 0 || isBottleComplete(bottle, capacity),
  );
}

export function canPourBottles(bottles, capacity, from, to) {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= bottles.length ||
    to >= bottles.length
  ) {
    return { ok: false, reason: 'out-of-range' };
  }
  if (from === to) return { ok: false, reason: 'same-bottle' };

  const source = bottles[from];
  const target = bottles[to];
  if (source.length === 0) return { ok: false, reason: 'empty-source' };
  if (isBottleComplete(source, capacity)) {
    return { ok: false, reason: 'source-settled' };
  }
  if (target.length >= capacity) return { ok: false, reason: 'target-full' };

  const virtue = topOf(source);
  if (target.length > 0 && topOf(target) !== virtue) {
    return { ok: false, reason: 'color-mismatch' };
  }

  const count = Math.min(topRunLength(source), capacity - target.length);
  return { ok: true, count, virtue };
}

export function applyPourToBottles(bottles, capacity, from, to) {
  const check = canPourBottles(bottles, capacity, from, to);
  if (!check.ok) return { bottles: cloneBottles(bottles), moved: 0, ...check };

  const next = cloneBottles(bottles);
  for (let drop = 0; drop < check.count; drop += 1) {
    next[to].push(next[from].pop());
  }
  return { bottles: next, ok: true, count: check.count, virtue: check.virtue };
}

export function getLegalMovesFromBottles(bottles, capacity = DEFAULT_CAPACITY) {
  const moves = [];
  for (let from = 0; from < bottles.length; from += 1) {
    for (let to = 0; to < bottles.length; to += 1) {
      if (from === to) continue;
      const check = canPourBottles(bottles, capacity, from, to);
      if (check.ok) {
        moves.push({
          from,
          to,
          count: check.count,
          virtue: check.virtue,
        });
      }
    }
  }
  return moves;
}

export function evaluateStatus(game) {
  if (isSolvedBottles(game.bottles, game.capacity)) return 'won';
  if (getLegalMovesFromBottles(game.bottles, game.capacity).length === 0) {
    return 'stuck';
  }
  return 'playing';
}

export function createGame(level) {
  const capacity = Number.isInteger(level?.capacity)
    ? level.capacity
    : DEFAULT_CAPACITY;
  const bottles = cloneBottles(level?.bottles ?? []);
  const game = {
    levelId: level?.id ?? null,
    capacity,
    bottles,
    selected: null,
    moves: 0,
    history: [],
    status: 'playing',
  };
  game.status = evaluateStatus(game);
  return game;
}

export function canPour(game, from, to) {
  return canPourBottles(game.bottles, game.capacity, from, to);
}

export function getLegalMoves(game) {
  return getLegalMovesFromBottles(game.bottles, game.capacity);
}

function settle(nextGame) {
  nextGame.status = evaluateStatus(nextGame);
  return nextGame;
}

/**
 * The whole player interaction. Tapping a non-empty bottle lifts it; tapping
 * another bottle either pours into it or lifts that bottle instead. Returning
 * a fresh state keeps undo and tests straightforward.
 */
export function tapBottle(game, index) {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= game.bottles.length
  ) {
    return { state: game, event: { type: 'ignored' } };
  }

  if (game.status !== 'playing') {
    return { state: game, event: { type: 'settled', status: game.status } };
  }

  if (game.selected === null) {
    if (game.bottles[index].length === 0) {
      return { state: game, event: { type: 'empty', bottle: index } };
    }
    if (isBottleComplete(game.bottles[index], game.capacity)) {
      return {
        state: game,
        event: { type: 'settled-bottle', bottle: index },
      };
    }
    const state = { ...game, selected: index };
    return {
      state,
      event: { type: 'select', bottle: index, virtue: topOf(game.bottles[index]) },
    };
  }

  if (game.selected === index) {
    return {
      state: { ...game, selected: null },
      event: { type: 'deselect', bottle: index },
    };
  }

  const from = game.selected;
  const check = canPour(game, from, index);
  if (!check.ok) {
    const targetHasPotion = game.bottles[index].length > 0;
    return {
      state: targetHasPotion ? { ...game, selected: index } : game,
      event: {
        type: 'invalid',
        reason: check.reason,
        from,
        to: index,
        targetSelected: targetHasPotion,
        targetTop: topOf(game.bottles[index]),
      },
    };
  }

  const bottles = cloneBottles(game.bottles);
  for (let drop = 0; drop < check.count; drop += 1) {
    bottles[index].push(bottles[from].pop());
  }

  const history = [
    ...game.history,
    { bottles: cloneBottles(game.bottles), moves: game.moves },
  ];

  const state = settle({
    ...game,
    bottles,
    selected: null,
    moves: game.moves + 1,
    history,
  });

  return {
    state,
    event: {
      type: 'pour',
      from,
      to: index,
      count: check.count,
      virtue: check.virtue,
      status: state.status,
    },
  };
}

export function undo(game) {
  if (game.history.length === 0) {
    return { state: game, event: { type: 'undo-empty' } };
  }
  const previous = game.history[game.history.length - 1];
  const state = settle({
    ...game,
    bottles: cloneBottles(previous.bottles),
    moves: previous.moves,
    history: game.history.slice(0, -1),
    selected: null,
  });
  return { state, event: { type: 'undo' } };
}
