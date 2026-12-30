import { LEVELS } from './levels.js';
import { getVirtue, getVirtueName } from './virtues.js';
import {
  createGame,
  isBottleComplete,
  tapBottle,
  undo,
  topOf,
} from './engine.js';
import { findHint } from './solver.js';
import { bottleSvg, resultArtSvg } from './art.js';
import { SoundKit } from './audio.js';
import {
  advanceHelperCooldowns,
  createHelperBudget,
  hasActiveHelperCooldown,
  helperCooldownFor,
  spendHelper,
  updateHelperOptions,
} from './helpers.js';
import {
  countSettledVirtues,
  legendGroups,
  legendMarkup,
} from './legend.js';
import {
  isLevelAvailable,
  loadSave,
  markLevelComplete,
  markTutorialSeen,
  persistSave,
  resetProgress,
  setLastLevel,
  updateSettings,
} from './save.js';
import { BreakReminder } from './reminder.js';

const sound = new SoundKit();
const reminder = new BreakReminder({ onDue: () => showBreakNote() });

const BOTTLE_MOUTH_RATIO = 12 / 204;
const POUR_MOVE_MS = 220;
const POUR_STREAM_MS = 600;
const POUR_RETURN_MS = 280;
const POUR_ANIMATION_MS = POUR_MOVE_MS + POUR_STREAM_MS + POUR_RETURN_MS;
const POUR_DRAIN_MS = 260;
const COMPLETION_START_DELAY_MS = POUR_ANIMATION_MS + 40;
const COMPLETION_ANIMATION_MS = 700;
const VANISH_ANIMATION_MS = 430;
const RESULT_DELAY_MS = 1200;
const RESULT_AFTER_SETTLE_MS = 320;
const COMPLETION_SPARKS = Object.freeze([
  { x: '50%', y: '4%', dx: '0px', dy: '-16px', delay: 20, size: 10 },
  { x: '18%', y: '22%', dx: '-12px', dy: '-14px', delay: 90, size: 8 },
  { x: '82%', y: '20%', dx: '13px', dy: '-15px', delay: 60, size: 9 },
  { x: '8%', y: '54%', dx: '-13px', dy: '-3px', delay: 140, size: 7 },
  { x: '91%', y: '57%', dx: '13px', dy: '-4px', delay: 110, size: 8 },
  { x: '33%', y: '7%', dx: '-5px', dy: '-18px', delay: 170, size: 7 },
  { x: '68%', y: '5%', dx: '6px', dy: '-20px', delay: 40, size: 9 },
]);

const elements = {
  eyebrow: document.querySelector('#level-eyebrow'),
  title: document.querySelector('#level-title'),
  blurb: document.querySelector('#level-blurb'),
  legend: document.querySelector('#virtue-legend'),
  shelf: document.querySelector('#shelf'),
  message: document.querySelector('#shelf-message'),
  moveCount: document.querySelector('#move-count'),
  moveWord: document.querySelector('#move-word'),
  undoBtn: document.querySelector('#undo-btn'),
  undoCount: document.querySelector('#undo-count'),
  undoRing: document.querySelector('#undo-ring'),
  undoRingValue: document.querySelector('#undo-ring-value'),
  hintBtn: document.querySelector('#hint-btn'),
  nudgeCount: document.querySelector('#nudge-count'),
  nudgeRing: document.querySelector('#nudge-ring'),
  nudgeRingValue: document.querySelector('#nudge-ring-value'),
  restartBtn: document.querySelector('#restart-btn'),
  levelsBtn: document.querySelector('#levels-btn'),
  soundBtn: document.querySelector('#sound-btn'),
  helpBtn: document.querySelector('#help-btn'),
  pauseBtn: document.querySelector('#pause-btn'),
  footerHelpBtn: document.querySelector('#footer-help-btn'),
  footerOptionsBtn: document.querySelector('#footer-options-btn'),
  helpDialog: document.querySelector('#help-dialog'),
  helpClose: document.querySelector('#help-close'),
  helpPrimary: document.querySelector('#help-primary'),
  levelsDialog: document.querySelector('#levels-dialog'),
  levelsClose: document.querySelector('#levels-close'),
  levelsGrid: document.querySelector('#levels-grid'),
  levelsProgress: document.querySelector('#levels-progress'),
  levelsProgressFill: document.querySelector('#levels-progress-fill'),
  levelsNote: document.querySelector('#levels-note'),
  levelsUnlock: document.querySelector('#levels-unlock'),
  pauseDialog: document.querySelector('#pause-dialog'),
  pauseClose: document.querySelector('#pause-close'),
  pauseReturn: document.querySelector('#pause-return'),
  pauseOptionsBtn: document.querySelector('#pause-options-btn'),
  pauseHelpBtn: document.querySelector('#pause-help-btn'),
  clearProgressBtn: document.querySelector('#clear-progress-btn'),
  settingSound: document.querySelector('#setting-sound'),
  settingBreak: document.querySelector('#setting-break'),
  settingUnlock: document.querySelector('#setting-unlock'),
  optionsDialog: document.querySelector('#options-dialog'),
  optionsClose: document.querySelector('#options-close'),
  optionsDone: document.querySelector('#options-done'),
  settingUnlimitedUndo: document.querySelector('#setting-unlimited-undo'),
  settingUndoRefresh: document.querySelector('#setting-undo-refresh'),
  undoRefreshRow: document.querySelector('#undo-refresh-row'),
  settingUnlimitedNudge: document.querySelector('#setting-unlimited-nudge'),
  settingNudgeRefresh: document.querySelector('#setting-nudge-refresh'),
  nudgeRefreshRow: document.querySelector('#nudge-refresh-row'),
  resetDialog: document.querySelector('#reset-dialog'),
  resetCancel: document.querySelector('#reset-cancel'),
  resetConfirm: document.querySelector('#reset-confirm'),
  resultDialog: document.querySelector('#result-dialog'),
  resultArt: document.querySelector('#result-art'),
  resultEyebrow: document.querySelector('#result-eyebrow'),
  resultTitle: document.querySelector('#result-title'),
  resultCopy: document.querySelector('#result-copy'),
  resultPrimary: document.querySelector('#result-primary'),
  resultSecondary: document.querySelector('#result-secondary'),
  resultTertiary: document.querySelector('#result-tertiary'),
  resultClose: document.querySelector('#result-close'),
  breakNote: document.querySelector('#break-note'),
  breakReturn: document.querySelector('#break-return'),
  breakLater: document.querySelector('#break-later'),
  toast: document.querySelector('#toast'),
  pourLayer: document.querySelector('#pour-layer'),
  liveStatus: document.querySelector('#live-status'),
};

const app = {
  save: loadSave(undefined, LEVELS),
  levelIndex: 0,
  level: LEVELS[0],
  game: null,
  hint: null,
  helpers: createHelperBudget(LEVELS[0]),
  resultTimer: null,
  pendingResult: null,
  completion: null,
  helperTicker: null,
  settled: new Set(),
  newlyLit: null,
  helpWasFirstRun: false,
  toastTimer: null,
};

function helperPreferences() {
  const settings = app.save.settings;
  return {
    undoUnlimited: settings.unlimitedUndo,
    nudgeUnlimited: settings.unlimitedNudge,
    undoRefreshMs: settings.undoRefreshSeconds * 1000,
    nudgeRefreshMs: settings.nudgeRefreshSeconds * 1000,
  };
}

/* ---------- Small helpers ---------- */

function padTwo(value) {
  return String(value).padStart(2, '0');
}

function bottleName(index) {
  const visible = visibleBottleIndices();
  const position = visible.indexOf(index);
  return `Bottle ${position >= 0 ? position + 1 : index + 1}`;
}

function formatDrops(count) {
  return `${count} ${count === 1 ? 'drop' : 'drops'}`;
}

function escapeAttribute(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function levelVirtueIds(level) {
  return legendGroups(level).map((virtue) => virtue.id);
}

function rowsFor(bottleCount) {
  if (bottleCount <= 0) return [];
  if (bottleCount <= 5) return [bottleCount];
  const firstRow = Math.ceil(bottleCount / 2);
  return [firstRow, bottleCount - firstRow];
}

function visibleBottleIndices() {
  if (!app.game) return [];
  return app.game.bottles
    .map((_, index) => index)
    .filter((index) => !app.settled.has(index));
}

function nearestVisibleIndex(referenceIndex) {
  const visible = visibleBottleIndices();
  if (visible.length === 0) return null;
  if (Number.isInteger(referenceIndex)) {
    const after = visible.find((index) => index > referenceIndex);
    if (after !== undefined) return after;
    const before = [...visible]
      .reverse()
      .find((index) => index < referenceIndex);
    if (before !== undefined) return before;
  }
  return visible[0];
}

function settledBottleIndices(game) {
  const settled = new Set();
  game.bottles.forEach((bottle, index) => {
    if (isBottleComplete(bottle, game.capacity)) settled.add(index);
  });
  return settled;
}

function setMessage(text) {
  elements.message.textContent = text;
}

function announce(text) {
  elements.liveStatus.textContent = text;
}

function showToast(text) {
  if (app.toastTimer !== null) window.clearTimeout(app.toastTimer);
  elements.toast.textContent = text;
  elements.toast.hidden = false;
  app.toastTimer = window.setTimeout(() => {
    elements.toast.hidden = true;
    app.toastTimer = null;
  }, 3200);
}

/* ---------- Intro and legend ---------- */

function renderIntro() {
  elements.eyebrow.textContent = `Blend ${padTwo(app.level.id)} of ${LEVELS.length} · ${app.level.difficultyLabel}`;
  elements.title.textContent = app.level.name;
  elements.blurb.textContent = app.level.blurb;
  document.title = `${app.level.name} · Magic Potion`;
}

function renderLegend() {
  const groups = legendGroups(app.level);
  elements.legend.classList.toggle('legend--dense', groups.length >= 7);
  elements.legend.innerHTML = legendMarkup(app.level, {
    litCounts: countSettledVirtues(
      app.game.bottles,
      app.game.capacity,
      app.settled,
    ),
    newlyLit: app.newlyLit,
  });
}

/* ---------- The river of bottles ---------- */

function bottleLabel(layers, position, selected) {
  const place = `Bottle ${position}${selected ? ', lifted' : ''}`;
  if (layers.length === 0) return `${place}, empty.`;
  return `${place}. Bottom to top: ${layers.map(getVirtueName).join(', ')}.`;
}

function renderBottles(focusIndex) {
  const active = document.activeElement;
  const shelfHadFocus =
    active instanceof HTMLElement && elements.shelf.contains(active);
  const activeIndex = shelfHadFocus ? Number(active.dataset.bottle) : null;
  const restoreFocus =
    Number.isInteger(focusIndex) ||
    (shelfHadFocus && Number.isInteger(activeIndex));
  const desiredFocus = Number.isInteger(focusIndex) ? focusIndex : activeIndex;
  const locked =
    app.game.status !== 'playing' || app.completion !== null;
  const visibleIndices = visibleBottleIndices();
  const rowSizes = rowsFor(visibleIndices.length);
  const rows = [];
  let offset = 0;

  for (const rowSize of rowSizes) {
    const slots = [];
    for (let slot = 0; slot < rowSize; slot += 1) {
      const index = visibleIndices[offset];
      const layers = app.game.bottles[index];
      const selected = app.game.selected === index;
      const label = escapeAttribute(bottleLabel(layers, offset + 1, selected));
      const classes = ['bottle-btn'];
      if (selected) classes.push('is-selected');
      if (app.hint?.from === index) classes.push('is-hint-from');
      if (app.hint?.to === index) classes.push('is-hint-to');

      slots.push(`<div class="bottle-slot">
        <button
          type="button"
          class="${classes.join(' ')}"
          data-bottle="${index}"
          aria-label="${label}"
          aria-pressed="${selected ? 'true' : 'false'}"
          ${locked ? 'disabled' : ''}
        >
          ${bottleSvg({
            layers,
            capacity: app.game.capacity,
            uid: `bottle-${index}`,
          })}
        </button>
        <span class="bottle-number" aria-hidden="true">${offset + 1}</span>
      </div>`);
      offset += 1;
    }
    rows.push(`<div class="shelf-row">${slots.join('')}</div>`);
  }

  elements.shelf.innerHTML = rows.join('');

  if (restoreFocus) {
    const focusOn = visibleIndices.includes(desiredFocus)
      ? desiredFocus
      : nearestVisibleIndex(desiredFocus);
    const next =
      focusOn === null
        ? null
        : elements.shelf.querySelector(`[data-bottle="${focusOn}"]`);
    if (next && !next.disabled) next.focus({ preventScroll: true });
  }
}

function render(focusIndex) {
  renderBottles(focusIndex);
  syncHelperControls();
  elements.moveCount.textContent = String(app.game.moves);
  elements.moveWord.textContent = app.game.moves === 1 ? 'pour' : 'pours';
}

function helperSummary(helpers) {
  if (!helpers.undoAvailable && !helpers.nudgeAvailable) {
    return 'Undo and Nudge are unavailable in this blend.';
  }
  const undoPhrase = `${helpers.undoLimit} ${
    helpers.undoLimit === 1 ? 'undo' : 'undos'
  }`;
  const nudgePhrase = `${helpers.nudgeLimit} ${
    helpers.nudgeLimit === 1 ? 'nudge' : 'nudges'
  }`;
  if (!helpers.undoAvailable) {
    return `You have ${nudgePhrase} for this blend.`;
  }
  if (helpers.undoUnlimited) {
    return helpers.nudgeUnlimited
      ? 'Undo and Nudge are unlimited.'
      : `Undo is unlimited. You have ${nudgePhrase} for this blend.`;
  }
  if (helpers.nudgeUnlimited) {
    return `You have ${undoPhrase}. Nudge is unlimited.`;
  }
  if (!helpers.nudgeAvailable) return `You have ${undoPhrase}.`;
  return `You have ${undoPhrase} and ${nudgePhrase} for this blend.`;
}

function helperUsesMessage(kind, left) {
  if (left === 0) return `No ${kind}s left; one is recharging.`;
  return `${left} ${kind}${left === 1 ? '' : 's'} left.`;
}

function undoUnavailableMessage() {
  if (!app.helpers.undoAvailable) {
    return 'Undo is unavailable in this blend.';
  }
  if (!app.helpers.undoUnlimited && app.helpers.undoLeft === 0) {
    const cooldown = helperCooldownFor(app.helpers, 'undo');
    if (cooldown.active) {
      const seconds = Math.max(1, Math.ceil(cooldown.remainingMs / 1000));
      return `No undos left. One is recharging and will return in ${seconds} seconds.`;
    }
    return 'No undos left. One is recharging.';
  }
  if (app.game.history.length === 0) {
    return 'There is nothing to undo yet.';
  }
  return null;
}

function nudgeUnavailableMessage() {
  if (!app.helpers.nudgeAvailable) {
    return 'Nudge is unavailable in this blend.';
  }
  if (!app.helpers.nudgeUnlimited && app.helpers.nudgeLeft === 0) {
    const cooldown = helperCooldownFor(app.helpers, 'nudge');
    if (cooldown.active) {
      const seconds = Math.max(1, Math.ceil(cooldown.remainingMs / 1000));
      return `No nudges left. One is recharging and will return in ${seconds} seconds.`;
    }
    return 'No nudges left. One is recharging.';
  }
  return null;
}

function setHelperControlText(button, title, label) {
  if (button.title !== title) button.title = title;
  if (button.getAttribute('aria-label') !== label) {
    button.setAttribute('aria-label', label);
  }
}

function syncHelperControls(now = Date.now()) {
  const {
    undoLeft,
    nudgeLeft,
    undoAvailable,
    nudgeAvailable,
    undoUnlimited,
    nudgeUnlimited,
  } = app.helpers;
  const undoOff = !undoAvailable;
  const nudgeOff = !nudgeAvailable;
  const undoCooldown = helperCooldownFor(app.helpers, 'undo', now);
  const nudgeCooldown = helperCooldownFor(app.helpers, 'nudge', now);

  elements.undoCount.hidden = undoOff;
  elements.nudgeCount.hidden = nudgeOff;
  elements.undoCount.textContent = undoOff
    ? ''
    : undoUnlimited
      ? '∞'
      : String(undoLeft);
  elements.nudgeCount.textContent = nudgeOff
    ? ''
    : nudgeUnlimited
      ? '∞'
      : String(nudgeLeft);

  elements.undoBtn.disabled =
    undoOff ||
    (!undoUnlimited && undoLeft === 0) ||
    app.game.history.length === 0;
  elements.hintBtn.disabled =
    nudgeOff ||
    (!nudgeUnlimited && nudgeLeft === 0) ||
    app.game.status !== 'playing' ||
    app.completion !== null;

  elements.undoBtn.classList.toggle('is-recharging', undoCooldown.active);
  elements.undoRing.classList.toggle('is-active', undoCooldown.active);
  if (undoCooldown.active) {
    elements.undoRingValue.style.strokeDashoffset = String(
      100 * (1 - undoCooldown.fraction),
    );
  }

  if (undoOff) {
    setHelperControlText(
      elements.undoBtn,
      'Undo is unavailable in this blend',
      'Undo, unavailable in this blend',
    );
  } else if (undoUnlimited) {
    setHelperControlText(
      elements.undoBtn,
      'Undo the last pour (U) · unlimited',
      'Undo, unlimited',
    );
  } else if (undoLeft === 0) {
    const seconds = Math.max(1, Math.ceil(undoCooldown.remainingMs / 1000));
    setHelperControlText(
      elements.undoBtn,
      undoCooldown.active
        ? `Undo is recharging · one use returns in ${seconds}s`
        : 'Undo is recharging',
      undoCooldown.active
        ? `Undo, recharging. One use returns in ${seconds} seconds.`
        : 'Undo, recharging.',
    );
  } else {
    setHelperControlText(
      elements.undoBtn,
      `Undo the last pour (U) · ${undoLeft} left`,
      `Undo, ${undoLeft} ${undoLeft === 1 ? 'use' : 'uses'} left`,
    );
  }

  elements.hintBtn.classList.toggle('is-recharging', nudgeCooldown.active);
  elements.nudgeRing.classList.toggle('is-active', nudgeCooldown.active);
  if (nudgeCooldown.active) {
    elements.nudgeRingValue.style.strokeDashoffset = String(
      100 * (1 - nudgeCooldown.fraction),
    );
  }

  if (nudgeOff) {
    setHelperControlText(
      elements.hintBtn,
      'Nudge is unavailable in this blend',
      'Nudge, unavailable in this blend',
    );
  } else if (nudgeUnlimited) {
    setHelperControlText(
      elements.hintBtn,
      'A small nudge (H) · unlimited',
      'Nudge, unlimited',
    );
  } else if (nudgeLeft === 0) {
    const seconds = Math.max(1, Math.ceil(nudgeCooldown.remainingMs / 1000));
    setHelperControlText(
      elements.hintBtn,
      nudgeCooldown.active
        ? `Nudge is recharging · one use returns in ${seconds}s`
        : 'Nudge is recharging',
      nudgeCooldown.active
        ? `Nudge, recharging. One use returns in ${seconds} seconds.`
        : 'Nudge, recharging.',
    );
  } else {
    setHelperControlText(
      elements.hintBtn,
      `A small nudge (H) · ${nudgeLeft} left`,
      `Nudge, ${nudgeLeft} ${nudgeLeft === 1 ? 'use' : 'uses'} left`,
    );
  }
}

function stopHelperTicker() {
  if (app.helperTicker !== null) {
    window.clearInterval(app.helperTicker);
    app.helperTicker = null;
  }
}

function ensureHelperTicker() {
  if (!hasActiveHelperCooldown(app.helpers)) {
    stopHelperTicker();
    return;
  }
  if (app.helperTicker !== null) return;
  app.helperTicker = window.setInterval(refreshHelperCooldowns, 250);
}

function refreshHelperCooldowns() {
  const now = Date.now();
  const before = app.helpers;
  const next = advanceHelperCooldowns(before, now);
  if (next !== before) {
    app.helpers = next;
    const readyMessages = [];
    if (before.undoLeft === 0 && next.undoLeft === 1) {
      readyMessages.push('An undo is ready again.');
    }
    if (before.nudgeLeft === 0 && next.nudgeLeft === 1) {
      readyMessages.push('A nudge is ready again.');
    }
    if (readyMessages.length > 0) announce(readyMessages.join(' '));
  }
  syncHelperControls(now);
  ensureHelperTicker();
}

function focusFirstBottle() {
  const firstBottle = elements.shelf.querySelector('.bottle-btn:not(:disabled)');
  if (firstBottle) firstBottle.focus({ preventScroll: true });
}

/* ---------- Dialogs and the gentle pause ---------- */

function showDialog(dialog) {
  if (!dialog.open) dialog.showModal();
  refreshReminder();
}

function refreshReminder() {
  const minutes = app.save.settings.breakMinutes;
  const dialogOpen = Boolean(document.querySelector('dialog[open]'));
  const shouldRun =
    minutes > 0 &&
    !document.hidden &&
    !dialogOpen &&
    elements.breakNote.hidden;
  reminder.minutes = minutes;
  reminder.setActive(shouldRun);
}

function showBreakNote() {
  if (!elements.breakNote.hidden) return;
  elements.breakNote.hidden = false;
  announce(
    'A small pause? You’ve been tending the shelf for a little while. Stretch, look out a window, or sip some water.',
  );
}

function dismissBreakNote(message) {
  elements.breakNote.hidden = true;
  setMessage(message);
  refreshReminder();
}

function openHelp({ firstRun = false } = {}) {
  app.helpWasFirstRun = firstRun;
  elements.helpPrimary.textContent = firstRun ? 'Begin blending' : 'Close';
  showDialog(elements.helpDialog);
  window.requestAnimationFrame(() => {
    elements.helpPrimary.focus({ preventScroll: true });
  });
}

function renderLevelsDialog() {
  const completedCount = LEVELS.filter((level) =>
    app.save.completed.includes(level.id),
  ).length;
  elements.levelsProgress.textContent = `${completedCount} of ${LEVELS.length} blends settled.`;
  elements.levelsProgressFill.style.width = `${(completedCount / LEVELS.length) * 100}%`;
  elements.levelsNote.textContent = app.save.settings.unlockAll
    ? 'Unlock all blends is on. Every path is open.'
    : 'Finish a blend to open the next one.';

  elements.levelsGrid.innerHTML = LEVELS.map((level, index) => {
    const completed = app.save.completed.includes(level.id);
    const available =
      isLevelAvailable(app.save, index, LEVELS) || index === app.levelIndex;
    const current = index === app.levelIndex;
    const virtueCount = levelVirtueIds(level).length;
    const state = completed
      ? 'Complete'
      : !available
        ? 'Resting'
        : current
          ? 'Open now'
          : 'Ready';
    const stateSpoken = completed
      ? 'complete'
      : !available
        ? 'locked'
        : current
          ? 'currently open'
          : 'ready';
    const mark = completed
      ? 'check'
      : !available
        ? 'lock'
        : current
          ? 'spark'
          : null;
    const classes = ['level-card'];
    if (completed) classes.push('is-complete');
    if (current) classes.push('is-current');
    if (!available) classes.push('is-locked');
    const aria = `${level.id}. ${level.name}. ${level.difficultyLabel}. ${virtueCount} virtues. ${stateSpoken}.`;

    return `<button
      type="button"
      class="${classes.join(' ')}"
      data-level-index="${index}"
      aria-label="${escapeAttribute(aria)}"
      ${current ? 'aria-current="true"' : ''}
      ${available ? '' : 'disabled'}
    >
      <span class="level-card__top">
        <span class="level-card__number">${padTwo(level.id)}</span>
        ${mark ? `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#icon-${mark}"/></svg>` : ''}
      </span>
      <span class="level-card__name">${escapeAttribute(level.name)}</span>
      <span class="level-card__meta">${level.difficultyLabel} · ${virtueCount} virtues</span>
      <span class="level-card__state">${state}</span>
    </button>`;
  }).join('');
}

function openLevels() {
  syncSettingsUi();
  renderLevelsDialog();
  showDialog(elements.levelsDialog);
  window.requestAnimationFrame(() => {
    const current = elements.levelsGrid.querySelector(
      '.level-card.is-current:not(:disabled)',
    );
    const firstOpen = elements.levelsGrid.querySelector(
      '.level-card:not(:disabled)',
    );
    const target = current ?? firstOpen ?? elements.levelsClose;
    target.focus({ preventScroll: true });
  });
}

function syncSettingsUi() {
  elements.settingSound.checked = app.save.settings.sound;
  elements.settingBreak.value = String(app.save.settings.breakMinutes);
  elements.settingUnlock.checked = app.save.settings.unlockAll;
  elements.levelsUnlock.checked = app.save.settings.unlockAll;
  syncOptionsUi();
}

function syncOptionsUi() {
  const settings = app.save.settings;
  elements.settingUnlimitedUndo.checked = settings.unlimitedUndo;
  elements.settingUnlimitedNudge.checked = settings.unlimitedNudge;
  elements.settingUndoRefresh.value = String(settings.undoRefreshSeconds);
  elements.settingNudgeRefresh.value = String(settings.nudgeRefreshSeconds);
  elements.settingUndoRefresh.disabled = settings.unlimitedUndo;
  elements.settingNudgeRefresh.disabled = settings.unlimitedNudge;
  elements.undoRefreshRow.classList.toggle('is-disabled', settings.unlimitedUndo);
  elements.nudgeRefreshRow.classList.toggle('is-disabled', settings.unlimitedNudge);
}

function updateHelperSettings(patch) {
  app.save = updateSettings(app.save, patch);
  persistSave(app.save);
  app.helpers = updateHelperOptions(app.helpers, helperPreferences(), Date.now());
  refreshHelperCooldowns();
  syncOptionsUi();
}

function openOptions() {
  syncOptionsUi();
  showDialog(elements.optionsDialog);
  window.requestAnimationFrame(() => {
    elements.optionsDone.focus({ preventScroll: true });
  });
}

function syncSoundUi() {
  const on = app.save.settings.sound;
  sound.setEnabled(on);
  elements.settingSound.checked = on;
  elements.soundBtn.classList.toggle('is-muted', !on);
  elements.soundBtn.setAttribute('aria-pressed', String(on));
  elements.soundBtn.setAttribute(
    'aria-label',
    on ? 'Sound on. Turn sound off.' : 'Sound off. Turn sound on.',
  );
  elements.soundBtn.title = on ? 'Sound on (M)' : 'Sound off (M)';
}

function setSound(enabled) {
  app.save = updateSettings(app.save, { sound: Boolean(enabled) });
  persistSave(app.save);
  syncSoundUi();
}

function toggleSound() {
  setSound(!app.save.settings.sound);
}

function setUnlockAll(enabled) {
  app.save = updateSettings(app.save, { unlockAll: Boolean(enabled) });
  persistSave(app.save);
  syncSettingsUi();
  if (elements.levelsDialog.open) renderLevelsDialog();
  announce(
    app.save.settings.unlockAll
      ? 'All blends are unlocked.'
      : 'Blends now open as you finish them.',
  );
}

function openPause() {
  syncSettingsUi();
  showDialog(elements.pauseDialog);
}

/* ---------- Level progress ---------- */

function resolveInitialLevelIndex() {
  const savedIndex = LEVELS.findIndex(
    (level) => level.id === app.save.lastLevelId,
  );
  if (savedIndex >= 0 && isLevelAvailable(app.save, savedIndex, LEVELS)) {
    return savedIndex;
  }

  let furthestAvailable = 0;
  for (let index = 0; index < LEVELS.length; index += 1) {
    if (isLevelAvailable(app.save, index, LEVELS)) furthestAvailable = index;
  }
  return furthestAvailable;
}

function startLevel(index, { focus = 'none' } = {}) {
  if (index < 0 || index >= LEVELS.length) return;
  clearResultTimer();
  stopHelperTicker();
  cancelCompletionSequence({ stopEffects: true });
  clearPourEffects();
  app.hint = null;
  app.levelIndex = index;
  app.level = LEVELS[index];
  app.game = createGame(app.level);
  app.helpers = createHelperBudget(app.level, Date.now(), helperPreferences());
  ensureHelperTicker();
  app.settled = new Set();
  app.newlyLit = null;
  app.save = setLastLevel(app.save, app.level.id);
  persistSave(app.save);

  renderIntro();
  renderLegend();
  render();
  setMessage(`Choose a bottle to lift. ${helperSummary(app.helpers)}`);

  if (focus === 'title') {
    window.requestAnimationFrame(() => {
      elements.title.focus({ preventScroll: true });
    });
  } else if (focus === 'bottle') {
    window.requestAnimationFrame(focusFirstBottle);
  }
}

/* ---------- Results ---------- */

function clearResultTimer() {
  if (app.resultTimer !== null) {
    window.clearTimeout(app.resultTimer);
    app.resultTimer = null;
  }
  app.pendingResult = null;
}

function queueResult(status, delay = RESULT_DELAY_MS) {
  if (app.resultTimer !== null) {
    window.clearTimeout(app.resultTimer);
  }
  app.pendingResult = status;
  app.resultTimer = window.setTimeout(() => {
    app.resultTimer = null;
    maybeOpenPendingResult();
  }, delay);
}

function maybeOpenPendingResult() {
  const status = app.pendingResult;
  if (!status || app.completion !== null) return;
  if (app.game.status !== status) {
    app.pendingResult = null;
    return;
  }
  if (document.querySelector('dialog[open]')) return;
  app.pendingResult = null;
  openResult(status);
}

function setResultButton(button, label, action, hidden = false) {
  button.textContent = label;
  button.dataset.action = action;
  button.hidden = hidden;
}

function openResult(status) {
  const won = status === 'won';
  const isLastLevel = app.levelIndex === LEVELS.length - 1;
  const hasNext =
    won &&
    !isLastLevel &&
    isLevelAvailable(app.save, app.levelIndex + 1, LEVELS);

  elements.resultArt.innerHTML = resultArtSvg(won ? 'won' : 'stuck', app.level);
  elements.resultEyebrow.textContent = won
    ? `Blend ${padTwo(app.level.id)} complete`
    : 'The shelf has gone quiet';
  elements.resultTitle.textContent = won
    ? isLastLevel
      ? 'The whole garden settles.'
      : 'A quiet triumph.'
    : 'No more pours fit.';

  if (won) {
    elements.resultCopy.textContent = isLastLevel
      ? `Every virtue found its own bottle in ${app.game.moves} ${
          app.game.moves === 1 ? 'pour' : 'pours'
        }. The whole garden is settled.`
      : `Every virtue found its own bottle in ${app.game.moves} ${
          app.game.moves === 1 ? 'pour' : 'pours'
        }. ${app.level.name} is settled.`;
  } else {
    elements.resultCopy.textContent =
      'Nothing is lost. Step back one pour, or begin this blend again.';
  }

  if (won && hasNext) {
    setResultButton(elements.resultPrimary, 'Next blend', 'next');
    setResultButton(elements.resultSecondary, 'Blend again', 'restart');
    setResultButton(elements.resultTertiary, 'Choose a blend', 'levels');
  } else if (won) {
    setResultButton(elements.resultPrimary, 'Admire the garden', 'close');
    setResultButton(elements.resultSecondary, 'Blend again', 'restart');
    setResultButton(elements.resultTertiary, 'Choose a blend', 'levels');
  } else if (app.game.history.length > 0) {
    setResultButton(elements.resultPrimary, 'Undo last pour', 'undo');
    setResultButton(elements.resultSecondary, 'Start again', 'restart');
    setResultButton(elements.resultTertiary, 'Choose a blend', 'levels');
  } else {
    setResultButton(elements.resultPrimary, 'Start again', 'restart');
    setResultButton(elements.resultSecondary, 'Choose a blend', 'levels');
    setResultButton(elements.resultTertiary, '', '', true);
  }

  showDialog(elements.resultDialog);
  window.requestAnimationFrame(() => {
    elements.resultPrimary.focus({ preventScroll: true });
  });
}

function runResultAction(action) {
  const dialog = elements.resultDialog;

  if (action === 'next') {
    if (dialog.open) dialog.close();
    const nextIndex = app.levelIndex + 1;
    if (
      nextIndex < LEVELS.length &&
      isLevelAvailable(app.save, nextIndex, LEVELS)
    ) {
      startLevel(nextIndex, { focus: 'title' });
    }
    return;
  }

  if (action === 'restart') {
    if (dialog.open) dialog.close();
    restartGame({ focusFirst: true });
    return;
  }

  if (action === 'undo') {
    if (dialog.open) dialog.close();
    handleUndo();
    window.requestAnimationFrame(() => {
      const target =
        app.game.history.length > 0
          ? elements.undoBtn
          : elements.shelf.querySelector('.bottle-btn:not(:disabled)');
      if (target && !target.disabled) target.focus({ preventScroll: true });
    });
    return;
  }

  if (action === 'levels') {
    if (dialog.open) dialog.close();
    openLevels();
    return;
  }

  if (dialog.open) dialog.close();
  window.requestAnimationFrame(() => {
    const target =
      app.game.status === 'playing'
        ? elements.restartBtn
        : app.game.history.length > 0
          ? elements.undoBtn
          : elements.restartBtn;
    if (target && !target.disabled) target.focus({ preventScroll: true });
  });
}

/* ---------- Pouring motion ---------- */

function clearPourEffects() {
  for (const button of elements.shelf.querySelectorAll('.bottle-btn')) {
    button.classList.remove('is-source-away', 'is-receiving');
  }
  elements.pourLayer.replaceChildren();
}

function animatePour(
  fromIndex,
  toIndex,
  virtueId,
  count,
  sourceArtMarkup,
  remainingSourceArtMarkup,
) {
  const virtue = getVirtue(virtueId);
  if (!virtue) return;

  const sourceButton = elements.shelf.querySelector(
    `[data-bottle="${fromIndex}"]`,
  );
  const targetButton = elements.shelf.querySelector(
    `[data-bottle="${toIndex}"]`,
  );
  const sourceArt = sourceButton?.querySelector('.bottle-art');
  const targetArt = targetButton?.querySelector('.bottle-art');
  if (!sourceButton || !targetButton || !sourceArt || !targetArt) return;

  const sourceRect = sourceArt.getBoundingClientRect();
  const targetRect = targetArt.getBoundingClientRect();
  const sourceMouthX = sourceRect.left + sourceRect.width * 0.5;
  const sourceMouthY = sourceRect.top + sourceRect.height * BOTTLE_MOUTH_RATIO;
  const targetMouthX = targetRect.left + targetRect.width * 0.5;
  const targetMouthY = targetRect.top + targetRect.height * BOTTLE_MOUTH_RATIO;
  const hoverGap = Math.max(22, targetRect.height * 0.26);
  const movedMouthY = targetMouthY - hoverGap;
  const tx = targetMouthX - sourceMouthX;
  const ty = movedMouthY - sourceMouthY;
  const tilt = tx >= 0 ? 105 : -105;
  const dropCount = Math.max(1, Math.min(3, count));

  // The stream falls from the hovering bottle mouth straight into the target.
  const streamDelay = POUR_MOVE_MS - 40;
  const streamDuration = POUR_STREAM_MS + 10;
  const streamTop = movedMouthY + sourceRect.height * 0.008;
  const streamBottom = targetMouthY + targetRect.height * 0.035;
  const streamSpan = streamBottom - streamTop;
  const drift = Math.max(4, sourceRect.width * 0.08);
  const streamPath = `M ${targetMouthX.toFixed(1)} ${streamTop.toFixed(1)} C ${(targetMouthX - drift).toFixed(1)} ${(streamTop + streamSpan * 0.35).toFixed(1)}, ${(targetMouthX + drift).toFixed(1)} ${(streamTop + streamSpan * 0.7).toFixed(1)}, ${targetMouthX.toFixed(1)} ${streamBottom.toFixed(1)}`;
  const streamWidth =
    Math.max(5, Math.min(9, sourceRect.width * 0.085)) *
    (1 + (dropCount - 1) * 0.07);

  const wrapper = document.createElement('div');
  wrapper.innerHTML = `<svg class="pour-stream-svg" aria-hidden="true" focusable="false">
    <g class="pour-stream-ribbon">
      <path class="pour-stream pour-stream--halo" d="${streamPath}" stroke="${virtue.color}" stroke-width="${(streamWidth * 2.3).toFixed(1)}"/>
      <path class="pour-stream pour-stream--body" d="${streamPath}" stroke="${virtue.color}" stroke-width="${streamWidth.toFixed(1)}"/>
      <path class="pour-stream pour-stream--shine" d="${streamPath}" stroke-width="${Math.max(1.3, streamWidth * 0.28).toFixed(1)}"/>
    </g>
  </svg>`;
  const svg = wrapper.firstElementChild;
  const ribbon = svg?.querySelector('.pour-stream-ribbon');
  const paths = svg ? [...svg.querySelectorAll('.pour-stream')] : [];
  if (svg && ribbon && paths.length > 0 && typeof ribbon.animate === 'function') {
    elements.pourLayer.append(svg);
    try {
      for (const path of paths) {
        const length = path.getTotalLength();
        path.style.strokeDasharray = `${length}px`;
        path.style.strokeDashoffset = `${length}px`;
        path.animate(
          [
            { strokeDashoffset: `${length}px` },
            { offset: 0.6, strokeDashoffset: '0px' },
            { strokeDashoffset: '0px' },
          ],
          {
            duration: streamDuration,
            delay: streamDelay,
            easing: 'cubic-bezier(0.22, 0.7, 0.3, 1)',
            fill: 'both',
          },
        );
      }

      const ribbonAnimation = ribbon.animate(
        [
          { opacity: 0 },
          { offset: 0.12, opacity: 1 },
          { offset: 0.78, opacity: 1 },
          { opacity: 0 },
        ],
        {
          duration: streamDuration,
          delay: streamDelay,
          easing: 'ease',
          fill: 'both',
        },
      );
      ribbonAnimation.finished
        .catch(() => {})
        .finally(() => svg.remove());
    } catch {
      svg.remove();
    }
  }

  // The copy starts with the source's pre-pour potion. As the stream begins,
  // it cross-fades to the remaining potion, so the poured color is gone from
  // the old bottle well before that bottle glides back to its slot.
  const bottleWrapper = document.createElement('div');
  bottleWrapper.className = 'pour-bottle';
  bottleWrapper.innerHTML = `
    <div class="pour-bottle__art pour-bottle__art--full">${sourceArtMarkup ?? sourceArt.outerHTML}</div>
    <div class="pour-bottle__art pour-bottle__art--remaining">${remainingSourceArtMarkup ?? sourceArt.outerHTML}</div>
  `;
  bottleWrapper.style.left = `${sourceRect.left}px`;
  bottleWrapper.style.top = `${sourceRect.top}px`;
  bottleWrapper.style.width = `${sourceRect.width}px`;
  bottleWrapper.style.height = `${sourceRect.height}px`;
  bottleWrapper.style.transformOrigin = `50% ${(BOTTLE_MOUTH_RATIO * 100).toFixed(2)}%`;
  elements.pourLayer.append(bottleWrapper);

  const fullArt = bottleWrapper.querySelector('.pour-bottle__art--full');
  const remainingArt = bottleWrapper.querySelector(
    '.pour-bottle__art--remaining',
  );
  if (
    fullArt &&
    remainingArt &&
    typeof remainingArt.animate === 'function'
  ) {
    const drainTiming = {
      duration: POUR_DRAIN_MS,
      delay: streamDelay,
      easing: 'cubic-bezier(0.25, 0.1, 0.3, 1)',
      fill: 'both',
    };
    try {
      fullArt.animate([{ opacity: 1 }, { opacity: 0 }], drainTiming);
      remainingArt.animate([{ opacity: 0 }, { opacity: 1 }], drainTiming);
    } catch {
      // If the fade cannot run, the pour simply continues with the original art.
    }
  }

  sourceButton.classList.add('is-source-away');
  targetButton.classList.add('is-receiving');

  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    bottleWrapper.remove();
    sourceButton.classList.remove('is-source-away');
    targetButton.classList.remove('is-receiving');
  };

  const overTarget = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) rotate(${tilt}deg)`;
  const moveEndsAt = POUR_MOVE_MS / POUR_ANIMATION_MS;
  const pourEndsAt = (POUR_MOVE_MS + POUR_STREAM_MS) / POUR_ANIMATION_MS;

  try {
    const bottleAnimation = bottleWrapper.animate(
      [
        {
          transform: 'translate(0px, 0px) rotate(0deg)',
          easing: 'cubic-bezier(0.22, 0.75, 0.25, 1)',
        },
        { offset: moveEndsAt, transform: overTarget, easing: 'linear' },
        {
          offset: pourEndsAt,
          transform: overTarget,
          easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
        },
        { transform: 'translate(0px, 0px) rotate(0deg)' },
      ],
      { duration: POUR_ANIMATION_MS, fill: 'both' },
    );
    bottleAnimation.finished.catch(() => {}).finally(cleanup);
    window.setTimeout(cleanup, POUR_ANIMATION_MS + 300);
  } catch {
    cleanup();
  }
}

/* ---------- Pouring, undo, restart and nudge ---------- */

function invalidMessage(event, previous) {
  if (event.reason === 'target-full') {
    return event.targetSelected
      ? `${bottleName(event.to)} is full. It's lifted instead — choose where to pour.`
      : `${bottleName(event.to)} is full. Try a different bottle.`;
  }
  if (event.reason === 'color-mismatch') {
    const sourceVirtue = topOf(previous.bottles[event.from]);
    return `${getVirtueName(sourceVirtue)} doesn't match ${getVirtueName(
      event.targetTop,
    )}. ${bottleName(event.to)} is lifted instead.`;
  }
  return "That pour doesn't work. Try another bottle.";
}

function finishLevel() {
  const updated = markLevelComplete(app.save, app.level.id);
  if (updated !== app.save) {
    app.save = updated;
    persistSave(app.save);
  }
}

function cancelCompletionSequence({ stopEffects = false } = {}) {
  const completion = app.completion;
  if (!completion) return;
  for (const timer of completion.timers) window.clearTimeout(timer);
  completion.timers.clear();
  app.completion = null;
  if (stopEffects) sound.stopEffects();
}

function bottleSlotFor(index) {
  return (
    elements.shelf
      .querySelector(`[data-bottle="${index}"]`)
      ?.closest('.bottle-slot') ?? null
  );
}

function addCompletionBurst(slot, virtue) {
  const burst = document.createElement('div');
  burst.className = 'completion-burst';
  burst.setAttribute('aria-hidden', 'true');
  const sparks = COMPLETION_SPARKS.map(
    (spark) =>
      `<span class="completion-spark" style="--spark-x:${spark.x};--spark-y:${spark.y};--spark-dx:${spark.dx};--spark-dy:${spark.dy};--spark-delay:${spark.delay}ms;--spark-size:${spark.size}px"></span>`,
  ).join('');
  burst.innerHTML = `<span class="completion-halo"></span>${sparks}`;
  slot.style.setProperty('--completion-color', virtue.color);
  slot.style.setProperty('--completion-deep', virtue.deep);
  slot.prepend(burst);
}

function scheduleCompletionStep(completion, delay, callback) {
  const timer = window.setTimeout(() => {
    completion.timers.delete(timer);
    if (app.completion !== completion) return;
    callback();
  }, delay);
  completion.timers.add(timer);
}

function beginCompletionSequence(completion) {
  scheduleCompletionStep(completion, COMPLETION_START_DELAY_MS, () => {
    const slot = bottleSlotFor(completion.index);
    const virtue = getVirtue(completion.virtueId);
    if (!slot || !virtue) {
      settleCompletedBottle(completion);
      return;
    }

    addCompletionBurst(slot, virtue);
    slot.classList.add('is-completing');
    sound.playCompletionChime();
    setMessage(`${virtue.name} is complete. The bottle glows in welcome.`);
    announce(`${virtue.name} is complete.`);

    scheduleCompletionStep(completion, COMPLETION_ANIMATION_MS, () => {
      sound.playVanish();
      slot.classList.add('is-vanishing');
      scheduleCompletionStep(completion, VANISH_ANIMATION_MS, () => {
        settleCompletedBottle(completion);
      });
    });
  });
}

function settleCompletedBottle(completion) {
  const virtue = getVirtue(completion.virtueId);
  app.completion = null;
  completion.timers.clear();

  const litBefore =
    countSettledVirtues(
      app.game.bottles,
      app.game.capacity,
      app.settled,
    ).get(completion.virtueId) ?? 0;
  app.settled.add(completion.index);
  app.newlyLit = { virtueId: completion.virtueId, slot: litBefore };
  const focusTarget =
    completion.restoreFocus && !document.querySelector('dialog[open]')
      ? nearestVisibleIndex(completion.index)
      : undefined;

  renderLegend();
  app.newlyLit = null;
  render(focusTarget);

  const group = legendGroups(app.level).find(
    (item) => item.id === completion.virtueId,
  );
  const litAfter = litBefore + 1;
  const settledMessage =
    group && group.bottlesNeeded > 1
      ? `${virtue.name} is settled. ${litAfter} of its ${group.bottlesNeeded} legends are now lit.`
      : `${virtue.name} is settled. Its legend is now lit.`;

  if (app.game.status === 'won') {
    finishLevel();
    const message = `Every virtue is settled. ${app.level.name} is complete.`;
    setMessage(message);
    announce(message);
    queueResult('won', RESULT_AFTER_SETTLE_MS);
  } else if (app.game.status === 'stuck') {
    const message = `${settledMessage} No more pours fit on this shelf. ${
      app.helpers.undoLeft > 0 ? 'Undo, or begin again.' : 'Restart to begin again.'
    }`;
    setMessage(message);
    announce(message);
  } else {
    setMessage(settledMessage);
    announce(settledMessage);
  }
}

function handleTap(index) {
  if (app.completion !== null) return;
  clearPourEffects();
  app.hint = null;
  const previous = app.game;
  const { state, event } = tapBottle(previous, index);

  if (event.type === 'ignored' || event.type === 'settled') return;

  if (event.type === 'settled-bottle') {
    setMessage(`${bottleName(index)} is already settled and at rest.`);
    return;
  }

  if (event.type === 'empty') {
    setMessage(`${bottleName(index)} is empty. Lift a bottle with a potion first.`);
    return;
  }

  if (event.type === 'pour') {
    const sourceArtMarkup = bottleSvg({
      layers: previous.bottles[event.from],
      capacity: previous.capacity,
      uid: 'pour-source-full',
    });
    const remainingSourceArtMarkup = bottleSvg({
      layers: state.bottles[event.from],
      capacity: state.capacity,
      uid: 'pour-source-remaining',
    });
    const completesBottle =
      isBottleComplete(state.bottles[event.to], state.capacity) &&
      !isBottleComplete(previous.bottles[event.to], previous.capacity);
    const completion = completesBottle
      ? {
          index: event.to,
          virtueId: event.virtue,
          restoreFocus: elements.shelf.contains(document.activeElement),
          timers: new Set(),
        }
      : null;
    clearResultTimer();
    app.completion = completion;
    app.newlyLit = null;
    app.game = state;
    render();
    animatePour(
      event.from,
      event.to,
      event.virtue,
      event.count,
      sourceArtMarkup,
      remainingSourceArtMarkup,
    );
    sound.playPour(0.12);

    if (completion) {
      setMessage(
        `Poured ${formatDrops(event.count)} of ${getVirtueName(
          event.virtue,
        )} into ${bottleName(event.to)}. The bottle is complete.`,
      );
      beginCompletionSequence(completion);
      return;
    }

    if (state.status === 'won') {
      finishLevel();
      setMessage(`Every virtue is settled. ${app.level.name} is complete.`);
      queueResult('won');
    } else if (state.status === 'stuck') {
      setMessage(
        `No more pours fit on this shelf. ${
          app.helpers.undoLeft > 0
            ? 'Undo, or begin again.'
            : 'Restart to begin again.'
        }`,
      );
    } else {
      setMessage(
        `Poured ${formatDrops(event.count)} of ${getVirtueName(
          event.virtue,
        )} into ${bottleName(event.to)}.`,
      );
    }
    return;
  }

  app.game = state;
  if (event.type === 'select') {
    setMessage(
      `${bottleName(index)} lifted. ${getVirtueName(
        event.virtue,
      )} on top. Where would you like to pour?`,
    );
  } else if (event.type === 'deselect') {
    setMessage(`${bottleName(index)} set back down. Choose a bottle to lift.`);
  } else if (event.type === 'invalid') {
    setMessage(invalidMessage(event, previous));
  }
  render();
}

function handleUndo() {
  const unavailable = undoUnavailableMessage();
  if (unavailable) {
    setMessage(unavailable);
    announce(unavailable);
    return;
  }
  clearResultTimer();
  cancelCompletionSequence({ stopEffects: true });
  clearPourEffects();
  app.hint = null;
  const undone = undo(app.game);
  if (undone.event.type !== 'undo') return;
  app.helpers = spendHelper(app.helpers, 'undo');
  ensureHelperTicker();
  app.game = undone.state;
  app.settled = settledBottleIndices(app.game);
  app.newlyLit = null;
  renderLegend();
  render();
  const message = app.helpers.undoUnlimited
    ? 'Last pour undone. Undo is unlimited.'
    : `Last pour undone. ${helperUsesMessage('undo', app.helpers.undoLeft)}`;
  setMessage(message);
  announce(message);
}

function restartGame({ focusFirst = false } = {}) {
  clearResultTimer();
  stopHelperTicker();
  cancelCompletionSequence({ stopEffects: true });
  clearPourEffects();
  app.hint = null;
  app.game = createGame(app.level);
  app.helpers = createHelperBudget(app.level, Date.now(), helperPreferences());
  ensureHelperTicker();
  app.settled = new Set();
  app.newlyLit = null;
  renderLegend();
  render();
  setMessage(
    `A fresh start. The bottles are just as they began. ${helperSummary(app.helpers)}`,
  );
  if (focusFirst) {
    window.requestAnimationFrame(focusFirstBottle);
  }
}

function requestHint() {
  if (
    !app.game ||
    app.game.status !== 'playing' ||
    app.completion !== null
  ) {
    return;
  }
  const unavailable = nudgeUnavailableMessage();
  if (unavailable) {
    setMessage(unavailable);
    announce(unavailable);
    return;
  }
  app.helpers = spendHelper(app.helpers, 'nudge');
  ensureHelperTicker();
  clearPourEffects();
  app.hint = null;
  if (app.game.selected !== null) {
    app.game = { ...app.game, selected: null };
  }

  const hint = findHint(app.game);
  if (hint.kind === 'move' && hint.move) {
    app.hint = { from: hint.move.from, to: hint.move.to };
    render();
    const rechargeNote =
      !app.helpers.nudgeUnlimited && app.helpers.nudgeLeft === 0
        ? ' A new nudge is recharging and will return in one minute.'
        : '';
    setMessage(
      `A small nudge: pour from ${bottleName(
        hint.move.from,
      ).toLowerCase()} into ${bottleName(hint.move.to).toLowerCase()}. The choice is still yours.${rechargeNote}`,
    );
    return;
  }

  if (hint.kind === 'unsolvable') {
    render();
    const message =
      app.helpers.undoUnlimited || app.helpers.undoLeft > 0
        ? 'This shelf cannot be settled from here. Undo a pour or start again.'
        : 'This shelf cannot be settled from here. Restart to begin again.';
    setMessage(message);
    return;
  }

  render();
}

/* ---------- Shell interactions ---------- */

function renderShell() {
  syncSoundUi();
  syncSettingsUi();
}

function handleKeyboardShortcut(event) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }
  if (document.querySelector('dialog[open]')) return;

  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName))
  ) {
    return;
  }

  const key = event.key.toLowerCase();
  switch (key) {
    case 'u':
      handleUndo();
      break;
    case 'h':
      requestHint();
      break;
    case 'r':
      restartGame();
      break;
    case 'l':
      openLevels();
      break;
    case 'm':
      toggleSound();
      break;
    case 'p':
      openPause();
      break;
    case '?':
      openHelp();
      break;
    default:
      return;
  }
  event.preventDefault();
}

/* ---------- Wiring ---------- */

elements.shelf.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-bottle]');
  if (!button || button.disabled) return;
  handleTap(Number(button.dataset.bottle));
});

elements.shelf.addEventListener('keydown', (event) => {
  const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const buttons = [
    ...elements.shelf.querySelectorAll('.bottle-btn:not(:disabled)'),
  ];
  const index = buttons.indexOf(document.activeElement);
  if (index < 0) return;
  let next = index;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    next = (index - 1 + buttons.length) % buttons.length;
  } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    next = (index + 1) % buttons.length;
  } else if (event.key === 'Home') {
    next = 0;
  } else if (event.key === 'End') {
    next = buttons.length - 1;
  }
  event.preventDefault();
  buttons[next].focus({ preventScroll: true });
});

elements.undoBtn.addEventListener('click', handleUndo);
elements.hintBtn.addEventListener('click', requestHint);
elements.restartBtn.addEventListener('click', () => restartGame());
elements.levelsBtn.addEventListener('click', openLevels);
elements.pauseBtn.addEventListener('click', openPause);
elements.soundBtn.addEventListener('click', toggleSound);
elements.helpBtn.addEventListener('click', () => openHelp());
elements.footerHelpBtn.addEventListener('click', () => openHelp());
elements.footerOptionsBtn.addEventListener('click', openOptions);

elements.helpClose.addEventListener('click', () => elements.helpDialog.close());
elements.helpPrimary.addEventListener('click', () => elements.helpDialog.close());
elements.helpDialog.addEventListener('click', (event) => {
  if (event.target === elements.helpDialog) elements.helpDialog.close();
});
elements.helpDialog.addEventListener('close', () => {
  if (app.helpWasFirstRun) {
    app.helpWasFirstRun = false;
    if (!app.save.tutorialSeen) {
      app.save = markTutorialSeen(app.save);
      persistSave(app.save);
    }
    if (!document.querySelector('dialog[open]')) {
      window.requestAnimationFrame(() => {
        elements.title.focus({ preventScroll: true });
      });
    }
  }
});

elements.levelsClose.addEventListener('click', () => elements.levelsDialog.close());
elements.levelsDialog.addEventListener('click', (event) => {
  if (event.target === elements.levelsDialog) elements.levelsDialog.close();
});
elements.levelsGrid.addEventListener('click', (event) => {
  const card = event.target.closest('button[data-level-index]');
  if (!card || card.disabled) return;
  const index = Number(card.dataset.levelIndex);
  elements.levelsDialog.close();
  startLevel(index, { focus: 'title' });
});

elements.pauseClose.addEventListener('click', () => elements.pauseDialog.close());
elements.pauseReturn.addEventListener('click', () => elements.pauseDialog.close());
elements.pauseDialog.addEventListener('click', (event) => {
  if (event.target === elements.pauseDialog) elements.pauseDialog.close();
});
elements.pauseOptionsBtn.addEventListener('click', openOptions);
elements.pauseHelpBtn.addEventListener('click', () => openHelp());
elements.clearProgressBtn.addEventListener('click', () => {
  showDialog(elements.resetDialog);
  window.requestAnimationFrame(() => {
    elements.resetCancel.focus({ preventScroll: true });
  });
});
elements.resetCancel.addEventListener('click', () => elements.resetDialog.close());
elements.resetConfirm.addEventListener('click', () => {
  app.save = resetProgress(app.save);
  persistSave(app.save);
  syncSoundUi();
  syncSettingsUi();
  elements.resetDialog.close();
  if (elements.pauseDialog.open) elements.pauseDialog.close();
  startLevel(0, { focus: 'title' });
  showToast('Progress cleared. First Bloom is waiting.');
});

elements.settingSound.addEventListener('change', () => {
  setSound(elements.settingSound.checked);
});
elements.settingUnlock.addEventListener('change', () => {
  setUnlockAll(elements.settingUnlock.checked);
});
elements.levelsUnlock.addEventListener('change', () => {
  setUnlockAll(elements.levelsUnlock.checked);
});
elements.settingBreak.addEventListener('change', () => {
  app.save = updateSettings(app.save, {
    breakMinutes: Number(elements.settingBreak.value),
  });
  persistSave(app.save);
  refreshReminder();
});

elements.optionsClose.addEventListener('click', () => elements.optionsDialog.close());
elements.optionsDone.addEventListener('click', () => elements.optionsDialog.close());
elements.optionsDialog.addEventListener('click', (event) => {
  if (event.target === elements.optionsDialog) elements.optionsDialog.close();
});
elements.settingUnlimitedUndo.addEventListener('change', () => {
  updateHelperSettings({ unlimitedUndo: elements.settingUnlimitedUndo.checked });
  setMessage(helperSummary(app.helpers));
  announce(
    app.save.settings.unlimitedUndo
      ? 'Unlimited undo is on.'
      : 'Unlimited undo is off.',
  );
});
elements.settingUnlimitedNudge.addEventListener('change', () => {
  updateHelperSettings({ unlimitedNudge: elements.settingUnlimitedNudge.checked });
  setMessage(helperSummary(app.helpers));
  announce(
    app.save.settings.unlimitedNudge
      ? 'Unlimited nudge is on.'
      : 'Unlimited nudge is off.',
  );
});
elements.settingUndoRefresh.addEventListener('change', () => {
  updateHelperSettings({
    undoRefreshSeconds: Number(elements.settingUndoRefresh.value),
  });
  announce(
    `Undo refresh is now ${app.save.settings.undoRefreshSeconds} seconds.`,
  );
});
elements.settingNudgeRefresh.addEventListener('change', () => {
  updateHelperSettings({
    nudgeRefreshSeconds: Number(elements.settingNudgeRefresh.value),
  });
  announce(
    `Nudge refresh is now ${app.save.settings.nudgeRefreshSeconds} seconds.`,
  );
});

elements.resultPrimary.addEventListener('click', () => {
  runResultAction(elements.resultPrimary.dataset.action);
});
elements.resultSecondary.addEventListener('click', () => {
  runResultAction(elements.resultSecondary.dataset.action);
});
elements.resultTertiary.addEventListener('click', () => {
  runResultAction(elements.resultTertiary.dataset.action);
});
elements.resultClose.addEventListener('click', () => {
  if (elements.resultDialog.open) elements.resultDialog.close();
});
elements.resultDialog.addEventListener('click', (event) => {
  if (event.target === elements.resultDialog) {
    if (elements.resultDialog.open) elements.resultDialog.close();
  }
});
elements.resultDialog.addEventListener('close', () => {
  window.setTimeout(() => {
    const active = document.activeElement;
    if (active && active !== document.body) return;
    const fallback =
      app.game.status === 'stuck' && app.game.history.length > 0
        ? elements.undoBtn
        : elements.restartBtn;
    fallback.focus({ preventScroll: true });
  }, 0);
});

elements.breakReturn.addEventListener('click', () => {
  dismissBreakNote('Welcome back. The shelf is just as you left it.');
});
elements.breakLater.addEventListener('click', () => {
  dismissBreakNote('Whenever you are ready. The shelf will wait.');
});

for (const dialog of [
  elements.helpDialog,
  elements.levelsDialog,
  elements.pauseDialog,
  elements.optionsDialog,
  elements.resetDialog,
  elements.resultDialog,
]) {
  dialog.addEventListener('close', () => {
    refreshReminder();
    window.setTimeout(maybeOpenPendingResult, 0);
  });
}

document.addEventListener('keydown', handleKeyboardShortcut);
document.addEventListener('visibilitychange', refreshReminder);

/* ---------- Begin ---------- */

renderShell();
const initialIndex = resolveInitialLevelIndex();
startLevel(initialIndex, { focus: 'none' });

if (!app.save.tutorialSeen) {
  openHelp({ firstRun: true });
} else {
  refreshReminder();
}
