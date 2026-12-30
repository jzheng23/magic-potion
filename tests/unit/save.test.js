import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../../src/levels.js';
import {
  LEGACY_SAVE_KEY,
  SAVE_KEY,
  clearSave,
  defaultSave,
  isLevelAvailable,
  loadSave,
  markLevelComplete,
  markTutorialSeen,
  normalizeSave,
  persistSave,
  resetProgress,
  setLastLevel,
  updateSettings,
} from '../../src/save.js';

function memoryStorage(initial = {}) {
  const entries = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return entries.has(key) ? entries.get(key) : null;
    },
    setItem(key, value) {
      entries.set(key, String(value));
    },
    removeItem(key) {
      entries.delete(key);
    },
  };
}

test('default save starts with no progress and gentle settings', () => {
  const save = defaultSave();
  assert.deepEqual(save, {
    version: 2,
    completed: [],
    lastLevelId: null,
    tutorialSeen: false,
    settings: {
      sound: true,
      unlockAll: false,
      breakMinutes: 10,
      unlimitedUndo: false,
      undoRefreshSeconds: 60,
      unlimitedNudge: false,
      nudgeRefreshSeconds: 60,
    },
  });
  assert.notEqual(defaultSave(), save);
  assert.notEqual(defaultSave().settings, save.settings);
});

test('normalizeSave rejects junk and clamps settings to safe values', () => {
  const junk = normalizeSave(
    {
      completed: [2, 2, 99, '1', 1],
      lastLevelId: 99,
      tutorialSeen: 'yes',
      settings: {
        sound: 'no',
        unlockAll: 1,
        breakMinutes: 7,
        unlimitedUndo: 'yes',
        undoRefreshSeconds: 7,
        unlimitedNudge: 0,
        nudgeRefreshSeconds: 45,
      },
    },
    LEVELS,
  );
  assert.deepEqual(junk.completed, [1, 2]);
  assert.equal(junk.lastLevelId, null);
  assert.equal(junk.tutorialSeen, false);
  assert.deepEqual(junk.settings, {
    sound: true,
    unlockAll: false,
    breakMinutes: 10,
    unlimitedUndo: false,
    undoRefreshSeconds: 60,
    unlimitedNudge: false,
    nudgeRefreshSeconds: 60,
  });

  const valid = normalizeSave(
    {
      version: 99,
      completed: [3, 1],
      lastLevelId: 3,
      tutorialSeen: true,
      settings: {
        sound: false,
        unlockAll: true,
        breakMinutes: 20,
        unlimitedUndo: true,
        undoRefreshSeconds: 30,
        unlimitedNudge: true,
        nudgeRefreshSeconds: 10,
      },
    },
    LEVELS,
  );
  assert.equal(valid.version, 2);
  assert.deepEqual(valid.completed, [1, 3]);
  assert.equal(valid.lastLevelId, 3);
  assert.equal(valid.tutorialSeen, true);
  assert.deepEqual(valid.settings, {
    sound: false,
    unlockAll: true,
    breakMinutes: 20,
    unlimitedUndo: true,
    undoRefreshSeconds: 30,
    unlimitedNudge: true,
    nudgeRefreshSeconds: 10,
  });
  assert.deepEqual(normalizeSave(null, LEVELS), defaultSave());
  assert.deepEqual(normalizeSave('not-a-save', LEVELS), defaultSave());
});

test('progress and settings survive a local save round trip', () => {
  const storage = memoryStorage();
  const save = {
    version: 2,
    completed: [1, 2, 4],
    lastLevelId: 4,
    tutorialSeen: true,
    settings: {
      sound: false,
      unlockAll: true,
      breakMinutes: 5,
      unlimitedUndo: true,
      undoRefreshSeconds: 30,
      unlimitedNudge: false,
      nudgeRefreshSeconds: 10,
    },
  };
  assert.equal(persistSave(save, storage), true);
  assert.deepEqual(loadSave(storage, LEVELS), save);

  const raw = storage.getItem(SAVE_KEY);
  assert.equal(JSON.parse(raw).lastLevelId, 4);

  storage.setItem(SAVE_KEY, '{broken json');
  assert.deepEqual(loadSave(storage, LEVELS), defaultSave());
  assert.deepEqual(loadSave(memoryStorage(), LEVELS), defaultSave());
  storage.setItem(LEGACY_SAVE_KEY, '{"version":1}');
  assert.equal(clearSave(storage), true);
  assert.equal(storage.getItem(SAVE_KEY), null);
  assert.equal(storage.getItem(LEGACY_SAVE_KEY), null);
});

test('progress from a twenty-blend save carries into the forty-blend library', () => {
  const oldSave = {
    version: 1,
    completed: [1, 5, 19, 20],
    lastLevelId: 20,
    tutorialSeen: true,
    settings: { sound: false, unlockAll: false, breakMinutes: 5 },
  };
  const storage = memoryStorage({
    [LEGACY_SAVE_KEY]: JSON.stringify(oldSave),
  });

  const migrated = loadSave(storage, LEVELS);
  assert.equal(migrated.version, 2);
  assert.deepEqual(migrated.completed, [1, 9, 37, 40]);
  assert.equal(migrated.lastLevelId, 40);
  assert.equal(migrated.tutorialSeen, true);
  assert.deepEqual(migrated.settings, {
    sound: false,
    unlockAll: false,
    breakMinutes: 5,
    unlimitedUndo: false,
    undoRefreshSeconds: 60,
    unlimitedNudge: false,
    nudgeRefreshSeconds: 60,
  });
  assert.deepEqual(JSON.parse(storage.getItem(SAVE_KEY)), migrated);

  // Subsequent loads read the new key and must not remap the same IDs again.
  assert.deepEqual(loadSave(storage, LEVELS), migrated);
});

test('storage failures fall back gracefully', () => {
  const brokenStorage = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
    removeItem() {
      throw new Error('blocked');
    },
  };
  assert.deepEqual(loadSave(brokenStorage, LEVELS), defaultSave());
  assert.equal(persistSave(defaultSave(), brokenStorage), false);
  assert.equal(clearSave(brokenStorage), false);
  assert.equal(persistSave(defaultSave(), null), false);
  assert.deepEqual(loadSave(null, LEVELS), defaultSave());
});

test('progress helpers are immutable, unique, and validated', () => {
  const fresh = defaultSave();
  const once = markLevelComplete(fresh, 3);
  assert.deepEqual(fresh.completed, []);
  assert.deepEqual(once.completed, [3]);
  assert.deepEqual(markLevelComplete(once, 3).completed, [3]);
  assert.deepEqual(markLevelComplete(once, 1).completed, [1, 3]);
  assert.equal(markLevelComplete(once, '3'), once);

  const seen = markTutorialSeen(fresh);
  assert.equal(seen.tutorialSeen, true);
  assert.equal(seen, markTutorialSeen(seen));
  assert.equal(fresh.tutorialSeen, false);

  const moved = setLastLevel(fresh, 5);
  assert.equal(moved.lastLevelId, 5);
  assert.equal(fresh.lastLevelId, null);
  assert.equal(setLastLevel(moved, 5), moved);

  const configured = updateSettings(fresh, {
    sound: false,
    unlockAll: true,
    breakMinutes: 5,
    unlimitedUndo: true,
    undoRefreshSeconds: 10,
    unlimitedNudge: true,
    nudgeRefreshSeconds: 30,
  });
  assert.deepEqual(configured.settings, {
    sound: false,
    unlockAll: true,
    breakMinutes: 5,
    unlimitedUndo: true,
    undoRefreshSeconds: 10,
    unlimitedNudge: true,
    nudgeRefreshSeconds: 30,
  });
  assert.equal(updateSettings(fresh, { breakMinutes: 7 }).settings.breakMinutes, 10);
  assert.equal(
    updateSettings(fresh, { undoRefreshSeconds: 20 }).settings.undoRefreshSeconds,
    60,
  );
  assert.equal(
    updateSettings(fresh, { nudgeRefreshSeconds: 0 }).settings.nudgeRefreshSeconds,
    60,
  );
  assert.equal(fresh.settings.sound, true);
});

test('blends unlock in order, unless all blends are unlocked', () => {
  const fresh = defaultSave();
  assert.equal(isLevelAvailable(fresh, 0, LEVELS), true);
  assert.equal(isLevelAvailable(fresh, 1, LEVELS), false);
  assert.equal(isLevelAvailable(fresh, 19, LEVELS), false);

  const oneDone = { ...fresh, completed: [1] };
  assert.equal(isLevelAvailable(oneDone, 1, LEVELS), true);
  assert.equal(isLevelAvailable(oneDone, 2, LEVELS), false);

  const twoDone = { ...fresh, completed: [1, 2] };
  assert.equal(isLevelAvailable(twoDone, 2, LEVELS), true);
  assert.equal(isLevelAvailable(twoDone, 3, LEVELS), false);

  const gaps = { ...fresh, completed: [1, 3] };
  assert.equal(isLevelAvailable(gaps, 1, LEVELS), true);
  assert.equal(isLevelAvailable(gaps, 2, LEVELS), true, 'completed blends stay playable');
  assert.equal(isLevelAvailable(gaps, 3, LEVELS), false);

  const unlocked = updateSettings(fresh, { unlockAll: true });
  for (let index = 0; index < LEVELS.length; index += 1) {
    assert.equal(isLevelAvailable(unlocked, index, LEVELS), true);
  }
  assert.equal(isLevelAvailable(unlocked, -1, LEVELS), false);
  assert.equal(isLevelAvailable(unlocked, LEVELS.length, LEVELS), false);
});

test('resetProgress forgets progress but keeps settings and tutorial state', () => {
  const save = {
    version: 2,
    completed: [1, 2, 3],
    lastLevelId: 3,
    tutorialSeen: true,
    settings: {
      sound: false,
      unlockAll: true,
      breakMinutes: 20,
      unlimitedUndo: true,
      undoRefreshSeconds: 30,
      unlimitedNudge: true,
      nudgeRefreshSeconds: 10,
    },
  };
  const reset = resetProgress(save);
  assert.deepEqual(reset.completed, []);
  assert.equal(reset.lastLevelId, null);
  assert.equal(reset.tutorialSeen, true);
  assert.deepEqual(reset.settings, save.settings);
  assert.deepEqual(save.completed, [1, 2, 3]);
});
