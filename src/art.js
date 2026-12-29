/**
 * Original inline SVG artwork. Everything here is generated locally, so the
 * game carries no image files or external assets.
 */
import { VIRTUES, getVirtue } from './virtues.js';

const MOTIF_SHAPES = {
  petals: `
    <g fill="#fff">
      <ellipse cx="9" cy="5.4" rx="2.2" ry="3.4"/>
      <ellipse cx="9" cy="12.6" rx="2.2" ry="3.4"/>
      <ellipse cx="5.4" cy="9" rx="3.4" ry="2.2"/>
      <ellipse cx="12.6" cy="9" rx="3.4" ry="2.2"/>
    </g>
    <circle cx="9" cy="9" r="1.5" fill="#fff" opacity=".86"/>`,
  sunburst: `
    <circle cx="9" cy="9" r="2.8" fill="#fff"/>
    <g fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round">
      <path d="M9 1.6v2.1M9 14.3v2.1M1.6 9h2.1M14.3 9h2.1M3.8 3.8l1.5 1.5M12.7 12.7l1.5 1.5M14.2 3.8l-1.5 1.5M5.3 12.7l-1.5 1.5"/>
    </g>`,
  leaf: `
    <path d="M4 14C5 9.2 8.4 5.8 14 4.2 13.2 9.6 9.8 13 4 14Z" fill="#fff"/>
    <path d="M3.2 15.2C6.5 11.4 9.4 8.4 12.4 5.7" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round"/>`,
  diamond: `
    <path d="M9 2.4 15.2 9 9 15.6 2.8 9Z" fill="#fff"/>
    <path d="M9 6.2 11.6 9 9 11.8 6.4 9Z" fill="#000" fill-opacity=".13"/>`,
  rings: `
    <circle cx="9" cy="9" r="5.1" fill="none" stroke="#fff" stroke-width="1.5"/>
    <circle cx="9" cy="9" r="2" fill="none" stroke="#fff" stroke-width="1.4"/>
    <circle cx="9" cy="9" r=".7" fill="#fff"/>`,
  star: `
    <path d="M9 1.8C9.7 6.2 11.8 8.3 16.2 9 11.8 9.7 9.7 11.8 9 16.2 8.3 11.8 6.2 9.7 1.8 9 6.2 8.3 8.3 6.2 9 1.8Z" fill="#fff"/>`,
  waves: `
    <g fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round">
      <path d="M2 5.2c1.8-1.8 3.5 1.8 5.3 0s3.5-1.8 5.3 0 3.5 1.8 3.6 0"/>
      <path d="M2 9.2c1.8-1.8 3.5 1.8 5.3 0s3.5-1.8 5.3 0 3.5 1.8 3.6 0"/>
      <path d="M2 13.2c1.8-1.8 3.5 1.8 5.3 0s3.5-1.8 5.3 0 3.5 1.8 3.6 0"/>
    </g>`,
  sprout: `
    <path d="M9 16V8.2" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M9 10.2C4.8 10.2 3.1 7.4 3.1 4.3 6.8 4.3 9 6.7 9 10.2Z" fill="#fff"/>
    <path d="M9 8.6C9 5.8 11.1 3.6 14.9 3.6 14.8 7.2 12.5 9.2 9 9.3Z" fill="#fff"/>`,
};

function shapesFor(motif) {
  return MOTIF_SHAPES[motif] ?? MOTIF_SHAPES.leaf;
}

/** A white motif glyph for placing on a coloured swatch or potion drop. */
export function motifSvg(motif) {
  return `<svg class="motif" viewBox="0 0 18 18" aria-hidden="true" focusable="false">${shapesFor(motif)}</svg>`;
}

const BOTTLE_OUTLINE =
  'M40 12 H56 V43 C56 50 60 54 67 58 C76 62 81 75 81 94 V170 C81 186 74 196 62 196 H34 C22 196 15 186 15 170 V94 C15 75 20 62 29 58 C36 54 40 50 40 43 Z';

/**
 * One hand-built, slim glass bottle with clean, unpatterned layers of potion.
 * `uid` keeps the gradient and clip ids unique on the page. Virtue motifs live
 * in the legend and result art, not in the liquid itself.
 */
export function bottleSvg({ layers, capacity = 4, uid = 'bottle-0' }) {
  const layerHeight = 108 / capacity;
  const bottom = 191;

  const liquid = layers
    .map((virtueId, index) => {
      const virtue = getVirtue(virtueId);
      const y = bottom - (index + 1) * layerHeight;
      return `<rect class="liquid-layer" x="4" y="${y.toFixed(2)}" width="88" height="${(layerHeight + 2).toFixed(2)}" fill="${virtue?.color ?? '#9a9a8f'}"/>`;
    })
    .join('');

  const topY = bottom - layers.length * layerHeight;
  const topShine = layers.length
    ? `<path d="M8 ${(topY + 1.4).toFixed(2)} C22 ${(topY - 1.8).toFixed(2)} 35 ${(topY + 2.4).toFixed(2)} 48 ${(topY + 1.2).toFixed(2)} S74 ${(topY - 0.2).toFixed(2)} 88 ${(topY + 1.4).toFixed(2)}" fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="2" stroke-linecap="round"/>`
    : '';

  const bubbles = layers
    .map((_, index) => {
      const y = bottom - (index + 1) * layerHeight;
      const cx = 36 + ((index * 17) % 24);
      const cy = y + layerHeight * 0.62;
      const radius = 2.6 - (index % 3) * 0.5;
      return `<circle cx="${cx}" cy="${cy.toFixed(2)}" r="${radius.toFixed(2)}" fill="#fff" fill-opacity=".14"/>`;
    })
    .join('');

  return `<svg class="bottle-art" viewBox="0 0 96 204" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="glass-${uid}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#fff" stop-opacity=".64"/>
        <stop offset=".52" stop-color="#E6ECE3" stop-opacity=".2"/>
        <stop offset="1" stop-color="#D5DED2" stop-opacity=".46"/>
      </linearGradient>
      <linearGradient id="liquid-shade-${uid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff" stop-opacity=".1"/>
        <stop offset=".42" stop-color="#fff" stop-opacity="0"/>
        <stop offset="1" stop-color="#394037" stop-opacity=".15"/>
      </linearGradient>
      <clipPath id="clip-${uid}"><path d="${BOTTLE_OUTLINE}"/></clipPath>
    </defs>

    <ellipse cx="48" cy="198.4" rx="29" ry="4.4" fill="#574a37" opacity=".12"/>
    <path d="${BOTTLE_OUTLINE}" fill="url(#glass-${uid})"/>

    <g clip-path="url(#clip-${uid})">
      <g transform="translate(48 128) scale(.9)" fill="none" stroke="#557062" stroke-width="1.8" stroke-linecap="round" opacity=".3">
        <path d="M1 24C-2 11 2 0 11-10"/>
        <path d="M4 7C-5 6-11 1-13-7-5-6 2-1 4 7Z" fill="#557062" fill-opacity=".2" stroke="none"/>
        <path d="M5 0C11-4 14-10 14-16 8-13 4-8 5 0Z" fill="#557062" fill-opacity=".2" stroke="none"/>
      </g>
      ${liquid}
      ${topShine}
      <rect x="4" y="80" width="88" height="116" fill="url(#liquid-shade-${uid})"/>
      ${bubbles}
      <path d="M25 97C22 112 22 142 26 166" fill="none" stroke="#fff" stroke-opacity=".48" stroke-width="3" stroke-linecap="round"/>
      <path d="M76 103C79 117 79 134 77 147" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="2" stroke-linecap="round"/>
    </g>

    <path d="${BOTTLE_OUTLINE}" fill="none" stroke="#587064" stroke-width="2.1" stroke-linejoin="round"/>
    <rect x="35" y="7.5" width="26" height="9" rx="4.5" fill="#E9EEE7" fill-opacity=".92" stroke="#587064" stroke-width="2.1"/>
    <path d="M40 12H56" fill="none" stroke="#fff" stroke-opacity=".52" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`;
}

const MINI_BOTTLE_OUTLINE =
  'M24 8 H36 V27 C36 31 39 33 43 36 C50 40 53 48 53 57 V77 C53 86 47 91 39 91 H21 C13 91 7 86 7 77 V57 C7 48 10 40 17 36 C21 33 24 31 24 27 Z';
const MINI_LAYER_HEIGHT = 13;
const MINI_LIQUID_BOTTOM = 89;

function miniBottle({ uid, x, y, scale = 1, rotate = 0, layers = [] }) {
  const liquid = layers
    .map((virtueId, index) => {
      const virtue = getVirtue(virtueId);
      const layerY = MINI_LIQUID_BOTTOM - (index + 1) * MINI_LAYER_HEIGHT;
      return `<rect x="4" y="${layerY}" width="52" height="${MINI_LAYER_HEIGHT + 1}" fill="${virtue?.color ?? '#9a9a8f'}"/>`;
    })
    .join('');

  return `<g transform="translate(${x} ${y}) scale(${scale}) rotate(${rotate} 30 48)">
    <ellipse cx="30" cy="92" rx="20" ry="2.8" fill="#574a37" opacity=".12"/>
    <path d="${MINI_BOTTLE_OUTLINE}" fill="#EEF2EA" fill-opacity=".84"/>
    <g clip-path="url(#lesson-clip-${uid})">
      ${liquid}
      <rect x="5" y="34" width="50" height="60" fill="#394037" opacity=".09"/>
      <path d="M15 52C13 61 13 72 15 82" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2.4" stroke-linecap="round"/>
    </g>
    <path d="${MINI_BOTTLE_OUTLINE}" fill="none" stroke="#587064" stroke-width="2.3" stroke-linejoin="round"/>
    <rect x="20" y="5" width="20" height="6.5" rx="3.25" fill="#E9EEE7" stroke="#587064" stroke-width="2.2"/>
  </g>`;
}

function lessonSpark(x, y, scale = 1) {
  return `<path transform="translate(${x} ${y}) scale(${scale})" d="M0-5C.6-2 2-.6 5 0 2 .6.6 2 0 5-.6 2-2 .6-5 0-2-.6-.6-2 0-5Z" fill="#BE925F" opacity=".78"/>`;
}

/**
 * Three small original illustrations for the How to Play dialog:
 * 1) lift a bottle, 2) pour into a match, 3) settle every virtue.
 */
export function lessonArtSvg(step) {
  const defs = [];
  const bottle = (uid, options) => {
    defs.push(
      `<clipPath id="lesson-clip-${uid}"><path d="${MINI_BOTTLE_OUTLINE}"/></clipPath>`,
    );
    return miniBottle({ uid, ...options });
  };
  const halo = `<circle cx="80" cy="50" r="44" fill="#E8EEE3"/>
    <circle cx="80" cy="50" r="38" fill="none" stroke="#7F9A86" stroke-opacity=".45" stroke-width="1.2" stroke-dasharray="1 6" stroke-linecap="round"/>`;
  const shelf = `<path d="M28 88H132" fill="none" stroke="#C9B08E" stroke-width="4" stroke-linecap="round" opacity=".8"/>`;

  let body = '';
  if (step === 1) {
    body = `
      <rect x="54" y="5" width="52" height="85" rx="20" fill="#819E87" fill-opacity=".1" stroke="#4F6A58" stroke-width="1.4" stroke-dasharray="3 5"/>
      ${bottle('1-a', { x: 55, y: 5, scale: 0.84, layers: ['love', 'courage', 'kindness'] })}
      ${lessonSpark(43, 28, 0.8)}
      ${lessonSpark(119, 57, 0.6)}`;
  } else if (step === 2) {
    const green = getVirtue('kindness')?.color ?? '#568C60';
    body = `
      ${bottle('2-a', { x: 10, y: 13, scale: 0.66, layers: ['love', 'courage', 'kindness', 'kindness'] })}
      ${bottle('2-b', { x: 92, y: 19, scale: 0.66, layers: ['kindness'] })}
      <path d="M37 20C54 4 87 4 106 22" fill="none" stroke="#7F9A86" stroke-opacity=".7" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="2 5"/>
      <path d="M100 17L107 22 99 26" fill="none" stroke="#7F9A86" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="60" cy="13" r="2.7" fill="${green}"/>
      <circle cx="75" cy="10" r="2.2" fill="${green}" opacity=".8"/>
      <circle cx="90" cy="13" r="2.7" fill="${green}"/>`;
  } else {
    body = `
      ${bottle('3-a', { x: 17, y: 15, scale: 0.7, layers: ['love', 'love', 'love', 'love'] })}
      ${bottle('3-b', { x: 59, y: 15, scale: 0.7, layers: ['courage', 'courage', 'courage', 'courage'] })}
      ${bottle('3-c', { x: 101, y: 15, scale: 0.7, layers: ['kindness', 'kindness', 'kindness', 'kindness'] })}
      ${lessonSpark(38, 15, 0.7)}
      ${lessonSpark(80, 10, 0.8)}
      ${lessonSpark(122, 15, 0.7)}`;
  }

  return `<svg class="lesson-art" viewBox="0 0 160 100" aria-hidden="true" focusable="false">
    <defs>${defs.join('')}</defs>
    ${halo}
    ${shelf}
    ${body}
  </svg>`;
}

function resultBranch() {
  return `<g fill="none" stroke="#7F9A86" stroke-width="1.8" stroke-linecap="round" opacity=".82">
      <path d="M110 15C82 10 57 24 43 51C34 68 32 87 37 108"/>
    </g>
    <g fill="#8FA896" opacity=".88">
      <path d="M72 18C62 12 54 14 48 19 57 24 66 23 72 18Z"/>
      <path d="M52 31C42 26 36 30 31 36 39 39 47 37 52 31Z"/>
      <path d="M40 52C31 50 25 54 21 61 30 62 37 59 40 52Z"/>
      <path d="M35 80C27 79 21 83 18 89 26 90 33 87 35 80Z"/>
    </g>`;
}

/**
 * Gentle result illustration: the blend's own virtues gathered inside a
 * leafy wreath. Won blends stand bright; a quiet dead end lets them rest.
 */
export function resultArtSvg(kind, level) {
  const present = new Set((level?.bottles ?? []).flat());
  const allIds = Object.values(VIRTUES)
    .map((virtue) => virtue.id)
    .filter((id) => present.has(id));
  const ids =
    allIds.length <= 3
      ? [...allIds]
      : [allIds[0], allIds[Math.floor(allIds.length / 2)], allIds[allIds.length - 1]];
  while (ids.length < 3) ids.push(['love', 'courage', 'kindness'][ids.length]);
  const won = kind === 'won';
  const xs = [80, 110, 140];
  const ys = won ? [88, 76, 88] : [99, 96, 99];
  const rotations = won ? [-8, 0, 8] : [-21, 0, 21];

  const drops = ids
    .map((id, index) => {
      const virtue = VIRTUES[id];
      return `<g transform="translate(${xs[index]} ${ys[index]}) rotate(${rotations[index]})">
        <path d="M0-22C-6-13-15-2-15 8A15 15 0 0 0 15 8C15-2 6-13 0-22Z" fill="${virtue.color}" stroke="${virtue.deep}" stroke-opacity=".4" stroke-width="1"/>
        <path d="M-7-1C-9 3-9 7-7 10" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="2" stroke-linecap="round"/>
        <g transform="translate(0 8) scale(.8) translate(-9 -9)">${shapesFor(virtue.motif)}</g>
      </g>`;
    })
    .join('');

  const sparkles = won
    ? `<g fill="#BE925F" opacity=".72">
        <path d="M186 102C186.7 106 188.6 108 192.5 108.7 188.6 109.4 186.7 111.4 186 115.5 185.3 111.4 183.4 109.4 179.5 108.7 183.4 108 185.3 106 186 102Z"/>
        <path d="M32 113C32.6 116.3 34.1 117.9 37.3 118.5 34.1 119.1 32.6 120.7 32 124 31.4 120.7 29.9 119.1 26.7 118.5 29.9 117.9 31.4 116.3 32 113Z"/>
      </g>
      <g fill="none" stroke="#A48B69" stroke-width="1.6" stroke-linecap="round" opacity=".58">
        <path d="M96 44C93 38 98 34 96 27"/>
        <path d="M110 38C107 32 112 28 110 21"/>
        <path d="M124 44C121 38 126 34 124 27"/>
      </g>`
    : `<g fill="none" stroke="#8B9288" stroke-width="1.6" stroke-linecap="round" opacity=".55">
        <path d="M91 122C88 126 88 130 90 133"/>
        <path d="M130 122C133 126 133 130 131 133"/>
      </g>`;

  return `<svg class="result-art" viewBox="0 0 220 150" role="img" aria-label="${won ? 'A leafy wreath holding three potion drops in the blend’s colours.' : 'Three potion drops resting quietly inside a pale wreath.'}">
    <defs>
      <radialGradient id="result-halo-${kind}" cx=".5" cy=".45" r=".6">
        <stop offset="0" stop-color="${won ? '#EEF3E7' : '#ECECE4'}"/>
        <stop offset="1" stop-color="${won ? '#DFE8D9' : '#E2E3DA'}"/>
      </radialGradient>
      <g id="branch-${kind}">${resultBranch()}</g>
    </defs>
    <circle cx="110" cy="76" r="60" fill="url(#result-halo-${kind})"/>
    <circle cx="110" cy="76" r="51" fill="none" stroke="#7F9A86" stroke-opacity=".5" stroke-width="1.4" stroke-linecap="round" stroke-dasharray="1 8"/>
    <use href="#branch-${kind}"/>
    <use href="#branch-${kind}" transform="translate(220 0) scale(-1 1)"/>
    ${drops}
    ${sparkles}
  </svg>`;
}
