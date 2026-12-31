import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS, LEVEL_COUNT } from '../../src/levels.js';
import { VIRTUES, VIRTUE_LIST } from '../../src/virtues.js';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));

const EXPECTED_VIRTUE_COUNTS = [
  ...Array(8).fill(3),
  ...Array(8).fill(4),
  ...Array(8).fill(5),
  ...Array(6).fill(6),
  ...Array(8).fill(7),
  ...Array(2).fill(8),
];
const EXPECTED_LABELS = [
  ...Array(8).fill('Gentle'),
  ...Array(8).fill('Easy'),
  ...Array(8).fill('Thoughtful'),
  ...Array(8).fill('Deep'),
  ...Array(6).fill('Hushed'),
  ...Array(2).fill('Moonlit'),
];
const EXPECTED_PARS = [
  8, 9, 10, 11, 12, 12, 12, 12,
  12, 12, 13, 13, 14, 14, 15, 15,
  16, 16, 17, 17, 18, 18, 19, 19,
  20, 20, 21, 21, 22, 22, 23, 23,
  24, 24, 25, 25, 26, 26,
  27, 27,
];

test('the library contains forty handcrafted blends across six doubled bands', () => {
  assert.equal(LEVEL_COUNT, 40);
  assert.equal(LEVELS.length, 40);
  assert.deepEqual(
    LEVELS.map((level) => level.par),
    EXPECTED_PARS,
    'the shortest-solution curve should never go backwards',
  );

  const names = new Set();
  const allVirtues = new Set();

  LEVELS.forEach((level, index) => {
    assert.equal(level.id, index + 1);
    assert.ok(level.name.length > 0);
    assert.equal(names.has(level.name), false, 'blend names should be unique');
    names.add(level.name);
    assert.ok(level.blurb.length > 0);
    assert.equal(level.capacity, 4);
    assert.equal(level.par, EXPECTED_PARS[index]);
    assert.equal(level.difficultyLabel, EXPECTED_LABELS[index]);
    if (index > 0) {
      assert.ok(level.difficulty >= LEVELS[index - 1].difficulty);
    }

    const counts = new Map();
    for (const bottle of level.bottles) {
      assert.ok(bottle.length <= level.capacity);
      assert.ok(
        !(
          bottle.length === level.capacity &&
          bottle.every((virtue) => virtue === bottle[0])
        ),
        'no blend should begin with an already settled bottle',
      );
      for (const virtueId of bottle) {
        assert.ok(VIRTUES[virtueId], `unknown virtue: ${virtueId}`);
        counts.set(virtueId, (counts.get(virtueId) ?? 0) + 1);
        allVirtues.add(virtueId);
      }
    }

    assert.equal(
      counts.size,
      EXPECTED_VIRTUE_COUNTS[index],
      `${level.name} has the intended number of virtues`,
    );
    for (const count of counts.values()) {
      assert.equal(count, level.capacity);
    }
    assert.equal(
      level.bottles.filter((bottle) => bottle.length === 0).length,
      1,
    );
    assert.equal(level.bottles.length, counts.size + 1);
    assert.ok(level.bottles.length <= 9, 'shelves stay within nine bottles');
  });

  assert.equal(allVirtues.size, VIRTUE_LIST.length);
  assert.equal(LEVELS[0].name, 'First Bloom');
  assert.equal(LEVELS[39].name, 'Moonlit Gathering');
  assert.equal(LEVELS[0].par, 8);
  assert.equal(LEVELS[39].par, 27);
});

test('the eight virtue colours and marks are fixed and unique', () => {
  assert.equal(VIRTUE_LIST.length, 8);
  assert.deepEqual(VIRTUE_LIST.map((virtue) => virtue.name), [
    'Love',
    'Courage',
    'Kindness',
    'Power',
    'Politeness',
    'Wisdom',
    'Patience',
    'Hope',
  ]);
  assert.equal(new Set(VIRTUE_LIST.map((virtue) => virtue.color)).size, 8);
  assert.equal(new Set(VIRTUE_LIST.map((virtue) => virtue.motif)).size, 8);
  const expectedPalette = {
    love: ['#A6466C', '#79304D'],
    courage: ['#C79334', '#966D23'],
    kindness: ['#568C60', '#3C6443'],
    power: ['#B64B31', '#853420'],
    politeness: ['#A080C4', '#7E50B2'],
    wisdom: ['#3C688F', '#274662'],
    patience: ['#8C8844', '#615E2D'],
    hope: ['#338E8B', '#205F5D'],
  };
  for (const virtue of VIRTUE_LIST) {
    assert.match(virtue.color, /^#[0-9A-F]{6}$/i);
    assert.match(virtue.deep, /^#[0-9A-F]{6}$/i);
    assert.deepEqual([virtue.color, virtue.deep], expectedPalette[virtue.id]);
    assert.equal(virtue.id, virtue.id.toLowerCase());
  }
  assert.equal(new Set(VIRTUE_LIST.map((virtue) => virtue.deep)).size, 8);
});

test('the single bundled pour clip is present and compact', async () => {
  const clip = await stat(join(ROOT, 'assets', 'audio', 'pour-water.mp3'));
  assert.equal(clip.isFile(), true);
  assert.ok(clip.size > 20_000, 'pour clip should contain real audio');
  assert.ok(clip.size < 40_000, 'pour clip should stay small');
});

test('developer credits and version stay in sync across the app and README', async () => {
  const html = await readFile(join(ROOT, 'index.html'), 'utf8');
  const readme = await readFile(join(ROOT, 'README.md'), 'utf8');
  const packageJson = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));

  assert.equal(packageJson.author, 'Jian Zheng');
  assert.equal(packageJson.version, '0.8.5');
  assert.equal(packageJson.homepage, 'https://jzheng23.github.io/magic-potion/');
  assert.match(html, /<meta name="author" content="Jian Zheng">/);
  assert.match(html, /By Jian Zheng/);
  assert.ok(html.includes(`v${packageJson.version}`));
  assert.match(html, /Made with DeepSeek/);
  assert.match(readme, /by Jian Zheng/);
  assert.match(readme, /Made with \*\*DeepSeek\*\*/);
  assert.ok(readme.includes(`Version **${packageJson.version}**`));
  assert.ok(readme.includes('https://jzheng23.github.io/magic-potion/'));
});

test('runtime files make no external requests and use no third-party runtime', async () => {
  const html = await readFile(join(ROOT, 'index.html'), 'utf8');
  const css = await readFile(join(ROOT, 'styles.css'), 'utf8');
  const srcDir = join(ROOT, 'src');
  const jsFiles = (await readdir(srcDir)).filter((name) => name.endsWith('.js'));
  const js = await Promise.all(
    jsFiles.map((name) => readFile(join(srcDir, name), 'utf8')),
  );
  const jsSource = js.join('\n');
  const runtime = [html, css, ...js].join('\n');

  // wk3 is only an XML namespace in the data-URI favicon, never a request.
  const withoutSvgNamespace = runtime.replaceAll(
    'http://www.w3.org/2000/svg',
    '',
  );
  assert.doesNotMatch(withoutSvgNamespace, /https?:\/\//i);
  assert.doesNotMatch(withoutSvgNamespace, /\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/);
  const fetchCalls = jsSource.match(/\bfetch\(/g) ?? [];
  assert.equal(fetchCalls.length, 1, 'only the local pour recording should be fetched');
  assert.match(jsSource, /fetch\(this\.sourceUrl\)/);
  assert.doesNotMatch(css, /@import\s+(?:url\()?['"]?https?:/i);
  assert.doesNotMatch(html, /<(?:script|img|link|iframe)[^>]+(?:src|href)=["'](?:https?:)?\/\//i);
  assert.doesNotMatch(html, /url\(\s*['"]?https?:/i);

  const packageJson = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(packageJson.dependencies, undefined);
  assert.equal(packageJson.devDependencies, undefined);
});
