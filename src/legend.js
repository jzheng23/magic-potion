/**
 * The blend legend.
 *
 * A virtue may need more than one bottle in a larger blend. Its legend then
 * shows one swatch per bottle it needs, all sharing the virtue's single name.
 * Every swatch starts unlit and is enabled only when its bottle settles.
 */
import { motifSvg } from './art.js';
import { isBottleComplete } from './engine.js';
import { VIRTUE_LIST } from './virtues.js';

function escapeAttribute(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/**
 * List the virtues in a blend in the game's canonical order, with the number
 * of full bottles their drops need.
 */
export function legendGroups(level) {
  const capacity =
    Number.isInteger(level?.capacity) && level.capacity > 0 ? level.capacity : 4;
  const dropsByVirtue = new Map();
  for (const bottle of level?.bottles ?? []) {
    for (const virtueId of bottle) {
      dropsByVirtue.set(virtueId, (dropsByVirtue.get(virtueId) ?? 0) + 1);
    }
  }

  return VIRTUE_LIST.flatMap((virtue) => {
    const drops = dropsByVirtue.get(virtue.id) ?? 0;
    if (drops === 0) return [];
    return [
      {
        ...virtue,
        drops,
        bottlesNeeded: Math.max(1, Math.ceil(drops / capacity)),
      },
    ];
  });
}

/** How many of the still-present full, single-virtue bottles are settled. */
export function countSettledVirtues(bottles, capacity, settledIndices) {
  const counts = new Map();
  for (const index of settledIndices) {
    const bottle = bottles[index];
    if (!bottle || !isBottleComplete(bottle, capacity)) continue;
    const virtueId = bottle[0];
    counts.set(virtueId, (counts.get(virtueId) ?? 0) + 1);
  }
  return counts;
}

export function legendStatusText(group, litCount) {
  const lit = Math.min(group.bottlesNeeded, Math.max(0, litCount));
  if (group.bottlesNeeded === 1) {
    return `${group.name}, ${lit === 1 ? 'settled' : 'not yet settled'}`;
  }
  return `${group.name}, ${lit} of ${group.bottlesNeeded} bottles settled`;
}

/**
 * One shared label, with one unlit/lit swatch for every bottle the virtue
 * needs. `newlyLit` marks the swatch that should animate on this render.
 */
export function legendItemMarkup(group, { litCount = 0, newlyLit = null } = {}) {
  const lit = Math.min(group.bottlesNeeded, Math.max(0, litCount));
  const complete = lit === group.bottlesNeeded;
  const swatches = Array.from({ length: group.bottlesNeeded }, (_, slot) => {
    const isLit = slot < lit;
    const isNew =
      isLit &&
      newlyLit?.virtueId === group.id &&
      newlyLit?.slot === slot;
    const classes = ['legend__swatch'];
    if (isLit) classes.push('is-lit');
    if (isNew) classes.push('is-new');
    return `<span class="${classes.join(' ')}" data-legend-slot="${slot}" style="--legend-color:${group.color};--legend-deep:${group.deep}" aria-hidden="true">${motifSvg(group.motif)}</span>`;
  }).join('');

  const classes = ['legend__item'];
  if (complete) classes.push('is-complete');

  return `<span class="${classes.join(' ')}" role="listitem" data-virtue="${group.id}" data-needed="${group.bottlesNeeded}" data-lit="${lit}" aria-label="${escapeAttribute(legendStatusText(group, lit))}">
    <span class="legend__swatches" aria-hidden="true">${swatches}</span>
    <span class="legend__label">${group.name}</span>
  </span>`;
}

/** Every blend legend starts completely unlit. */
export function legendMarkup(
  level,
  { litCounts = new Map(), newlyLit = null } = {},
) {
  return legendGroups(level)
    .map((group) =>
      legendItemMarkup(group, {
        litCount: litCounts.get(group.id) ?? 0,
        newlyLit,
      }),
    )
    .join('');
}
