/**
 * The eight virtues of Magic Potion.
 *
 * Each virtue keeps one fixed colour and motif across the whole game, so the
 * shelf becomes a calm, learnable visual language. Colours stay earthy and
 * muted on purpose; the motif makes matching possible without relying on hue.
 */
export const VIRTUES = Object.freeze({
  love: Object.freeze({
    id: 'love',
    name: 'Love',
    color: '#A6466C',
    deep: '#79304D',
    motif: 'petals',
  }),
  courage: Object.freeze({
    id: 'courage',
    name: 'Courage',
    color: '#C79334',
    deep: '#966D23',
    motif: 'sunburst',
  }),
  kindness: Object.freeze({
    id: 'kindness',
    name: 'Kindness',
    color: '#568C60',
    deep: '#3C6443',
    motif: 'leaf',
  }),
  power: Object.freeze({
    id: 'power',
    name: 'Power',
    color: '#B64B31',
    deep: '#853420',
    motif: 'diamond',
  }),
  politeness: Object.freeze({
    id: 'politeness',
    name: 'Politeness',
    color: '#A080C4',
    deep: '#7E50B2',
    motif: 'rings',
  }),
  wisdom: Object.freeze({
    id: 'wisdom',
    name: 'Wisdom',
    color: '#3C688F',
    deep: '#274662',
    motif: 'star',
  }),
  patience: Object.freeze({
    id: 'patience',
    name: 'Patience',
    color: '#8C8844',
    deep: '#615E2D',
    motif: 'waves',
  }),
  hope: Object.freeze({
    id: 'hope',
    name: 'Hope',
    color: '#338E8B',
    deep: '#205F5D',
    motif: 'sprout',
  }),
});

export const VIRTUE_LIST = Object.freeze(Object.values(VIRTUES));

export function getVirtue(id) {
  return Object.prototype.hasOwnProperty.call(VIRTUES, id) ? VIRTUES[id] : null;
}

export function getVirtueName(id) {
  return getVirtue(id)?.name ?? 'Unknown';
}
