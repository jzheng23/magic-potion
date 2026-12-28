import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS, PLANNED_LEVEL_COUNT } from '../../src/levels.js';
import { VIRTUES, VIRTUE_LIST } from '../../src/virtues.js';
import { solveBottles } from '../../src/solver.js';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));

test('the approval slice contains exactly one validated handcrafted blend', () => {
  assert.equal(PLANNED_LEVEL_COUNT, 20);
  assert.equal(LEVELS.length, 1);

  const [level] = LEVELS;
  assert.equal(level.id, 1);
  assert.equal(level.name, 'First Bloom');
  assert.equal(level.capacity, 4);
  assert.equal(level.bottles.length, 5);

  const counts = new Map();
  for (const bottle of level.bottles) {
    assert.ok(bottle.length <= level.capacity);
    for (const virtueId of bottle) {
      assert.ok(VIRTUES[virtueId], `unknown virtue: ${virtueId}`);
      counts.set(virtueId, (counts.get(virtueId) ?? 0) + 1);
    }
  }

  assert.deepEqual([...counts.keys()].sort(), [
    'courage',
    'kindness',
    'love',
  ]);
  for (const count of counts.values()) assert.equal(count, level.capacity);
  assert.equal(level.bottles.filter((bottle) => bottle.length === 0).length, 2);
  assert.equal(solveBottles(level.bottles, level.capacity).solvable, true);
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
  for (const virtue of VIRTUE_LIST) {
    assert.match(virtue.color, /^#[0-9A-F]{6}$/i);
    assert.equal(virtue.id, virtue.id.toLowerCase());
  }
});

test('the single bundled pour clip is present and compact', async () => {
  const clip = await stat(join(ROOT, 'assets', 'audio', 'pour-water.mp3'));
  assert.equal(clip.isFile(), true);
  assert.ok(clip.size > 20_000, 'pour clip should contain real audio');
  assert.ok(clip.size < 80_000, 'pour clip should stay small');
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
