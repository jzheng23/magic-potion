import { LEVELS } from './levels.js';
import { getVirtue, getVirtueName } from './virtues.js';
import { createGame, tapBottle, undo, topOf } from './engine.js';
import { bottleSvg, motifSvg, resultArtSvg } from './art.js';
import { SoundKit } from './audio.js';

const level = LEVELS[0];
const sound = new SoundKit();
const BOTTLE_MOUTH_RATIO = 12 / 204;
const POUR_MOVE_MS = 220;
const POUR_STREAM_MS = 300;
const POUR_RETURN_MS = 260;
const POUR_ANIMATION_MS = POUR_MOVE_MS + POUR_STREAM_MS + POUR_RETURN_MS;
const RESULT_DELAY_MS = 900;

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
  restartBtn: document.querySelector('#restart-btn'),
  resultDialog: document.querySelector('#result-dialog'),
  resultArt: document.querySelector('#result-art'),
  resultEyebrow: document.querySelector('#result-eyebrow'),
  resultTitle: document.querySelector('#result-title'),
  resultCopy: document.querySelector('#result-copy'),
  resultPrimary: document.querySelector('#result-primary'),
  resultSecondary: document.querySelector('#result-secondary'),
  resultClose: document.querySelector('#result-close'),
  pourLayer: document.querySelector('#pour-layer'),
};

const app = {
  level,
  game: createGame(level),
  resultTimer: null,
};

function blendNumber(id) {
  return String(id).padStart(2, '0');
}

function bottleName(index) {
  return `Bottle ${index + 1}`;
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

function virtuesInLevel() {
  const seen = new Set();
  const ids = [];
  for (const virtueId of level.bottles.flat()) {
    if (!seen.has(virtueId) && getVirtue(virtueId)) {
      seen.add(virtueId);
      ids.push(virtueId);
    }
  }
  return ids;
}

function setMessage(text) {
  elements.message.textContent = text;
}

function renderIntro() {
  elements.eyebrow.textContent = `Blend ${blendNumber(level.id)} · ${level.difficultyLabel}`;
  elements.title.textContent = level.name;
  elements.blurb.textContent = level.blurb;
  document.title = `${level.name} · Magic Potion`;
}

function renderLegend() {
  elements.legend.innerHTML = virtuesInLevel()
    .map((virtueId) => {
      const virtue = getVirtue(virtueId);
      return `<span class="legend__item" role="listitem">
        <span class="legend__swatch" style="background-color:${virtue.color}" aria-hidden="true">${motifSvg(virtue.motif)}</span>
        <span>${virtue.name}</span>
      </span>`;
    })
    .join('');
}

function bottleLabel(layers, index, selected) {
  const position = `Bottle ${index + 1}${selected ? ', lifted' : ''}`;
  if (layers.length === 0) return `${position}, empty.`;
  return `${position}. Bottom to top: ${layers.map(getVirtueName).join(', ')}.`;
}

function renderBottles(focusIndex) {
  const active = document.activeElement;
  const activeIndex =
    active instanceof HTMLElement && elements.shelf.contains(active)
      ? Number(active.dataset.bottle)
      : null;
  const desiredFocus = Number.isInteger(focusIndex) ? focusIndex : activeIndex;
  const locked = app.game.status !== 'playing';

  elements.shelf.innerHTML = app.game.bottles
    .map((layers, index) => {
      const selected = app.game.selected === index;
      const label = escapeAttribute(bottleLabel(layers, index, selected));
      const pressed = selected ? 'true' : 'false';
      const classes = selected ? 'bottle-btn is-selected' : 'bottle-btn';
      return `<div class="bottle-slot">
        <button
          type="button"
          class="${classes}"
          data-bottle="${index}"
          aria-label="${label}"
          aria-pressed="${pressed}"
          ${locked ? 'disabled' : ''}
        >
          ${bottleSvg({
            layers,
            capacity: app.game.capacity,
            uid: `bottle-${index}`,
          })}
        </button>
        <span class="bottle-number" aria-hidden="true">${index + 1}</span>
      </div>`;
    })
    .join('');

  if (Number.isInteger(desiredFocus)) {
    const next = elements.shelf.querySelector(
      `[data-bottle="${desiredFocus}"]`,
    );
    if (next && !next.disabled) next.focus({ preventScroll: true });
  }
}

function render() {
  renderBottles();
  elements.undoBtn.disabled = app.game.history.length === 0;
  elements.moveCount.textContent = String(app.game.moves);
  elements.moveWord.textContent = app.game.moves === 1 ? 'pour' : 'pours';
}

function clearResultTimer() {
  if (app.resultTimer !== null) {
    window.clearTimeout(app.resultTimer);
    app.resultTimer = null;
  }
}

function scheduleResult(status) {
  clearResultTimer();
  const delay = RESULT_DELAY_MS;
  app.resultTimer = window.setTimeout(() => {
    app.resultTimer = null;
    if (app.game.status === status && !elements.resultDialog.open) {
      openResult(status);
    }
  }, delay);
}

function setResultButton(button, label, action) {
  button.textContent = label;
  button.dataset.action = action;
}

function openResult(status) {
  const won = status === 'won';
  elements.resultArt.innerHTML = resultArtSvg(won ? 'won' : 'stuck', level);
  elements.resultEyebrow.textContent = won
    ? `Blend ${blendNumber(level.id)} complete`
    : 'The shelf has gone quiet';
  elements.resultTitle.textContent = won
    ? 'A quiet triumph.'
    : 'No more pours fit.';
  elements.resultCopy.textContent = won
    ? `Every virtue found its own bottle in ${app.game.moves} ${
        app.game.moves === 1 ? 'pour' : 'pours'
      }. ${level.name} is settled.`
    : 'Nothing is lost. Step back one pour, or begin this blend again.';

  if (won) {
    setResultButton(elements.resultPrimary, 'Blend again', 'restart');
    setResultButton(elements.resultSecondary, 'Admire the shelf', 'close');
  } else if (app.game.history.length > 0) {
    setResultButton(elements.resultPrimary, 'Undo last pour', 'undo');
    setResultButton(elements.resultSecondary, 'Blend again', 'restart');
  } else {
    setResultButton(elements.resultPrimary, 'Blend again', 'restart');
    setResultButton(elements.resultSecondary, 'Back to the shelf', 'close');
  }

  if (!elements.resultDialog.open) {
    elements.resultDialog.showModal();
    window.requestAnimationFrame(() => {
      elements.resultPrimary.focus({ preventScroll: true });
    });
  }
}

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

function clearPourEffects() {
  for (const button of elements.shelf.querySelectorAll('.bottle-btn')) {
    button.classList.remove('is-source-away', 'is-receiving');
  }
  elements.pourLayer.replaceChildren();
}

function handleTap(index) {
  clearPourEffects();
  const previous = app.game;
  const { state, event } = tapBottle(previous, index);

  if (event.type === 'ignored' || event.type === 'settled') return;

  if (event.type === 'empty') {
    setMessage(`${bottleName(index)} is empty. Lift a bottle with a potion first.`);
    return;
  }

  if (event.type === 'pour') {
    const sourceArtMarkup =
      elements.shelf.querySelector(
        `[data-bottle="${event.from}"] .bottle-art`,
      )?.outerHTML ?? null;
    clearResultTimer();
    app.game = state;
    render();
    animatePour(
      event.from,
      event.to,
      event.virtue,
      event.count,
      sourceArtMarkup,
    );
    sound.playPour(event.count, 0.17);

    if (state.status === 'won') {
      setMessage(`Every virtue is settled. ${level.name} is complete.`);
      scheduleResult('won');
    } else if (state.status === 'stuck') {
      setMessage('No more pours fit on this shelf. Undo, or begin again.');
      scheduleResult('stuck');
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
  clearResultTimer();
  clearPourEffects();
  if (app.game.history.length === 0) return;
  app.game = undo(app.game).state;
  render();
  setMessage('Last pour undone. The bottles are back as they were.');
}

function restartGame({ focusFirst = false } = {}) {
  clearResultTimer();
  clearPourEffects();
  app.game = createGame(level);
  render();
  setMessage('A fresh start. The bottles are just as they began.');
  if (focusFirst) {
    const firstBottle = elements.shelf.querySelector('.bottle-btn');
    if (firstBottle) firstBottle.focus({ preventScroll: true });
  }
}

function runResultAction(action) {
  const dialog = elements.resultDialog;
  if (action === 'undo') {
    if (dialog.open) dialog.close();
    handleUndo();
    window.requestAnimationFrame(() => {
      const target =
        app.game.history.length > 0
          ? elements.undoBtn
          : elements.shelf.querySelector('.bottle-btn');
      if (target && !target.disabled) target.focus({ preventScroll: true });
    });
    return;
  }

  if (action === 'restart') {
    if (dialog.open) dialog.close();
    restartGame({ focusFirst: true });
    return;
  }

  if (dialog.open) dialog.close();
  window.requestAnimationFrame(() => {
    elements.restartBtn.focus({ preventScroll: true });
  });
}

function animatePour(fromIndex, toIndex, virtueId, count, sourceArtMarkup) {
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

  // A copy of the source bottle, still holding its pre-pour potion, travels
  // over the destination, tips to pour, holds, and glides back to its slot.
  const bottleWrapper = document.createElement('div');
  bottleWrapper.className = 'pour-bottle';
  bottleWrapper.innerHTML = sourceArtMarkup ?? sourceArt.outerHTML;
  bottleWrapper.style.left = `${sourceRect.left}px`;
  bottleWrapper.style.top = `${sourceRect.top}px`;
  bottleWrapper.style.width = `${sourceRect.width}px`;
  bottleWrapper.style.height = `${sourceRect.height}px`;
  bottleWrapper.style.transformOrigin = `50% ${(BOTTLE_MOUTH_RATIO * 100).toFixed(2)}%`;
  elements.pourLayer.append(bottleWrapper);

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

elements.shelf.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-bottle]');
  if (!button || button.disabled) return;
  handleTap(Number(button.dataset.bottle));
});

elements.undoBtn.addEventListener('click', handleUndo);
elements.restartBtn.addEventListener('click', () => restartGame());
elements.resultPrimary.addEventListener('click', () => {
  runResultAction(elements.resultPrimary.dataset.action);
});
elements.resultSecondary.addEventListener('click', () => {
  runResultAction(elements.resultSecondary.dataset.action);
});
elements.resultClose.addEventListener('click', () => {
  elements.resultDialog.close();
});
elements.resultDialog.addEventListener('click', (event) => {
  if (event.target === elements.resultDialog) elements.resultDialog.close();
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

renderIntro();
renderLegend();
render();
