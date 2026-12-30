/**
 * Local-only progress and settings for Magic Potion.
 *
 * Everything lives in this browser's localStorage. There is no account, sync,
 * analytics, or network code path in this module.
 */
export const SAVE_KEY = 'magic-potion.save.v2';
export const LEGACY_SAVE_KEY = 'magic-potion.save.v1';
export const SAVE_VERSION = 2;
export const BREAK_OPTIONS = Object.freeze([0, 5, 10, 20]);
export const HELPER_REFRESH_OPTIONS = Object.freeze([10, 30, 60]);

/**
 * The 20-blend save format numbered blends 1-20. In the 40-blend library the
 * original blends sit at the following positions; the other positions are new
 * puzzles. Used only to carry local progress forward from version 1.
 */
export const LEGACY_LEVEL_ID_MAP = Object.freeze({
  1: 1,
  2: 2,
  3: 3,
  4: 4,
  5: 9,
  6: 11,
  7: 13,
  8: 15,
  9: 17,
  10: 19,
  11: 21,
  12: 23,
  13: 25,
  14: 27,
  15: 29,
  16: 31,
  17: 33,
  18: 35,
  19: 37,
  20: 40,
});

export const DEFAULT_SETTINGS = Object.freeze({
  sound: true,
  unlockAll: false,
  breakMinutes: 10,
  unlimitedUndo: false,
  undoRefreshSeconds: 60,
  unlimitedNudge: false,
  nudgeRefreshSeconds: 60,
});

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function asBoolean(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

function asBreakMinutes(value, fallback = DEFAULT_SETTINGS.breakMinutes) {
  return BREAK_OPTIONS.includes(value) ? value : fallback;
}

function asHelperRefresh(value, fallback) {
  return HELPER_REFRESH_OPTIONS.includes(value) ? value : fallback;
}

export function defaultSettings() {
  return { ...DEFAULT_SETTINGS };
}

export function defaultSave() {
  return {
    version: SAVE_VERSION,
    completed: [],
    lastLevelId: null,
    tutorialSeen: false,
    settings: defaultSettings(),
  };
}

export function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    sound: asBoolean(source.sound, DEFAULT_SETTINGS.sound),
    unlockAll: asBoolean(source.unlockAll, DEFAULT_SETTINGS.unlockAll),
    breakMinutes: asBreakMinutes(
      source.breakMinutes,
      DEFAULT_SETTINGS.breakMinutes,
    ),
    unlimitedUndo: asBoolean(
      source.unlimitedUndo,
      DEFAULT_SETTINGS.unlimitedUndo,
    ),
    undoRefreshSeconds: asHelperRefresh(
      source.undoRefreshSeconds,
      DEFAULT_SETTINGS.undoRefreshSeconds,
    ),
    unlimitedNudge: asBoolean(
      source.unlimitedNudge,
      DEFAULT_SETTINGS.unlimitedNudge,
    ),
    nudgeRefreshSeconds: asHelperRefresh(
      source.nudgeRefreshSeconds,
      DEFAULT_SETTINGS.nudgeRefreshSeconds,
    ),
  };
}

export function normalizeSave(raw, levels = []) {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;

  const validIds = new Set(levels.map((level) => level.id));
  const completed = Array.isArray(raw.completed)
    ? [...new Set(raw.completed.filter((id) => validIds.has(id)))].sort(
        (a, b) => a - b,
      )
    : [];

  return {
    version: SAVE_VERSION,
    completed,
    lastLevelId: validIds.has(raw.lastLevelId) ? raw.lastLevelId : null,
    tutorialSeen: asBoolean(raw.tutorialSeen, false),
    settings: normalizeSettings(raw.settings),
  };
}

function migrateLegacySave(raw) {
  if (!raw || typeof raw !== 'object') return raw;
  const mapId = (id) => LEGACY_LEVEL_ID_MAP[id] ?? null;
  return {
    ...raw,
    version: SAVE_VERSION,
    completed: Array.isArray(raw.completed)
      ? raw.completed.map(mapId).filter(Number.isInteger)
      : [],
    lastLevelId: mapId(raw.lastLevelId),
  };
}

export function loadSave(storage = defaultStorage(), levels = []) {
  if (!storage) return defaultSave();
  try {
    let text = storage.getItem(SAVE_KEY);
    let fromLegacy = false;
    if (text === null) {
      text = storage.getItem(LEGACY_SAVE_KEY);
      fromLegacy = text !== null;
    }
    if (!text) return defaultSave();
    let raw = JSON.parse(text);
    if (fromLegacy) raw = migrateLegacySave(raw);
    const save = normalizeSave(raw, levels);
    if (fromLegacy) {
      try {
        storage.setItem(SAVE_KEY, JSON.stringify(save));
      } catch {
        // Keep the migrated in-memory save; the old key remains untouched.
      }
    }
    return save;
  } catch {
    return defaultSave();
  }
}

export function persistSave(save, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.removeItem(SAVE_KEY);
    storage.removeItem(LEGACY_SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function markLevelComplete(save, levelId) {
  if (!Number.isInteger(levelId)) return save;
  if (save.completed.includes(levelId)) return save;
  return {
    ...save,
    completed: [...save.completed, levelId].sort((a, b) => a - b),
  };
}

export function markTutorialSeen(save) {
  return save.tutorialSeen ? save : { ...save, tutorialSeen: true };
}

export function setLastLevel(save, levelId) {
  return save.lastLevelId === levelId ? save : { ...save, lastLevelId: levelId };
}

export function updateSettings(save, patch) {
  return {
    ...save,
    settings: normalizeSettings({ ...save.settings, ...patch }),
  };
}

/**
 * A blend is available when it is the first one, already completed, the next
 * one after a complete path, or when "Unlock all blends" is switched on.
 */
export function isLevelAvailable(save, levelIndex, levels) {
  if (levelIndex < 0 || levelIndex >= levels.length) return false;
  if (save.settings.unlockAll) return true;
  if (levelIndex === 0) return true;

  const level = levels[levelIndex];
  if (save.completed.includes(level.id)) return true;

  for (let index = 0; index < levelIndex; index += 1) {
    if (!save.completed.includes(levels[index].id)) return false;
  }
  return true;
}

/**
 * Forget finished blends and the last chosen blend while keeping the player's
 * sound, reminder, unlock-all, and tutorial preferences.
 */
export function resetProgress(save) {
  return {
    ...defaultSave(),
    tutorialSeen: save.tutorialSeen,
    settings: normalizeSettings(save.settings),
  };
}
