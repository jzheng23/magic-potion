import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../../src/levels.js';
import {
  countSettledVirtues,
  legendGroups,
  legendMarkup,
} from '../../src/legend.js';

const MULTI_BOTTLE_LEVEL = {
  id: 999,
  capacity: 4,
  bottles: [
    ['love', 'love', 'love', 'love'],
    ['love', 'love', 'love', 'love'],
    ['love', 'love'],
    ['courage', 'courage', 'courage', 'courage'],
    ['courage', 'courage', 'kindness', 'kindness'],
    ['kindness', 'kindness'],
  ],
};

function groupMarkup(html, virtueId) {
  const start = html.indexOf(`data-virtue="${virtueId}"`);
  assert.ok(start >= 0, `expected a ${virtueId} legend`);
  const next = html.indexOf('role="listitem"', start);
  const end = next === -1 ? html.length : html.lastIndexOf('<span', next);
  return html.slice(html.lastIndexOf('<span', start), end);
}

test('every blend begins with only unlit legends, one per bottle needed', () => {
  for (const level of LEVELS) {
    const groups = legendGroups(level);
    assert.equal(
      groups.length,
      new Set(level.bottles.flat()).size,
      `${level.name} should show every virtue once`,
    );
    for (const group of groups) {
      assert.equal(group.bottlesNeeded, 1);
      assert.equal(group.drops, level.capacity);
    }

    const html = legendMarkup(level);
    assert.doesNotMatch(html, /is-lit/);
    assert.equal(
      (html.match(/class="legend__label"/g) ?? []).length,
      groups.length,
    );
    assert.ok((html.match(/data-lit="0"/g) ?? []).length === groups.length);
  }
});

test('a colour that needs several bottles shows several swatches and one shared label', () => {
  const groups = legendGroups(MULTI_BOTTLE_LEVEL);
  assert.deepEqual(
    groups.map((group) => ({
      id: group.id,
      drops: group.drops,
      bottlesNeeded: group.bottlesNeeded,
    })),
    [
      { id: 'love', drops: 10, bottlesNeeded: 3 },
      { id: 'courage', drops: 6, bottlesNeeded: 2 },
      { id: 'kindness', drops: 4, bottlesNeeded: 1 },
    ],
  );

  const html = legendMarkup(MULTI_BOTTLE_LEVEL);
  assert.deepEqual(
    [...html.matchAll(/data-virtue="([^"]+)"/g)].map((match) => match[1]),
    ['love', 'courage', 'kindness'],
    'each colour should occupy one shared legend entry',
  );

  const love = groupMarkup(html, 'love');
  assert.equal((love.match(/class="legend__label"/g) ?? []).length, 1);
  assert.equal((love.match(/>Love</g) ?? []).length, 1);
  assert.equal(
    (love.match(/class="legend__swatch(?:\s|")/g) ?? []).length,
    3,
  );
  assert.match(love, /data-needed="3"/);
  assert.match(love, /data-lit="0"/);
  assert.match(love, /aria-label="Love, 0 of 3 bottles settled"/);

  const courage = groupMarkup(html, 'courage');
  assert.equal((courage.match(/class="legend__label"/g) ?? []).length, 1);
  assert.equal((courage.match(/>Courage</g) ?? []).length, 1);
  assert.equal(
    (courage.match(/class="legend__swatch(?:\s|")/g) ?? []).length,
    2,
  );
  assert.match(courage, /data-needed="2"/);
});

test('settled bottles light their own swatches and ignore partial bottles', () => {
  const settled = new Set([0, 1, 2, 3, 4, 99]);
  const litCounts = countSettledVirtues(
    MULTI_BOTTLE_LEVEL.bottles,
    MULTI_BOTTLE_LEVEL.capacity,
    settled,
  );

  assert.deepEqual([...litCounts], [
    ['love', 2],
    ['courage', 1],
  ]);

  const html = legendMarkup(MULTI_BOTTLE_LEVEL, {
    litCounts,
    newlyLit: { virtueId: 'love', slot: 1 },
  });
  const love = groupMarkup(html, 'love');
  assert.equal((love.match(/legend__swatch is-lit/g) ?? []).length, 2);
  assert.equal((love.match(/legend__swatch is-lit is-new/g) ?? []).length, 1);
  assert.match(love, /data-lit="2"/);
  assert.doesNotMatch(love, /is-complete/);
  assert.match(
    love,
    /aria-label="Love, 2 of 3 bottles settled"/,
  );

  const courage = groupMarkup(html, 'courage');
  assert.equal((courage.match(/legend__swatch is-lit/g) ?? []).length, 1);
  assert.match(courage, /aria-label="Courage, 1 of 2 bottles settled"/);
  assert.doesNotMatch(courage, /is-new/);

  const kindness = groupMarkup(html, 'kindness');
  assert.equal((kindness.match(/is-lit/g) ?? []).length, 0);
  assert.match(kindness, /aria-label="Kindness, not yet settled"/);

  const allLit = legendMarkup(MULTI_BOTTLE_LEVEL, {
    litCounts: new Map([
      ['love', 3],
      ['courage', 2],
      ['kindness', 1],
    ]),
  });
  assert.equal((allLit.match(/data-lit="\d"/g) ?? []).length, 3);
  assert.doesNotMatch(allLit, /data-lit="0"/);
  assert.match(groupMarkup(allLit, 'love'), /is-complete/);
  assert.match(groupMarkup(allLit, 'love'), /aria-label="Love, 3 of 3 bottles settled"/);
});
