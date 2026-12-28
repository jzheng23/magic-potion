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
    color: '#B17D86',
    deep: '#8E5F68',
    motif: 'petals',
  }),
  courage: Object.freeze({
    id: 'courage',
    name: 'Courage',
    color: '#BE925F',
    deep: '#97703F',
    motif: 'sunburst',
  }),
  kindness: Object.freeze({
    id: 'kindness',
    name: 'Kindness',
    color: '#819E87',
    deep: '#607D67',
    motif: 'leaf',
  }),
  power: Object.freeze({
    id: 'power',
    name: 'Power',
    color: '#A66D5E',
    deep: '#835247',
    motif: 'diamond',
  }),
  politeness: Object.freeze({
    id: 'politeness',
    name: 'Politeness',
    color: '#9385A4',
    deep: '#716383',
    motif: 'rings',
  }),
  wisdom: Object.freeze({
    id: 'wisdom',
    name: 'Wisdom',
    color: '#6F8EA0',
    deep: '#506F82',
    motif: 'star',
  }),
  patience: Object.freeze({
    id: 'patience',
    name: 'Patience',
    color: '#AA9B70',
    deep: '#82754C',
    motif: 'waves',
  }),
  hope: Object.freeze({
    id: 'hope',
    name: 'Hope',
    color: '#78A297',
    deep: '#557E74',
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
