/**
 * Real-browser smoke checks with no third-party test runner.
 * Launches local Chrome/Edge in headless mode, drives it over the DevTools
 * protocol, and saves review screenshots for desktop, phone and 320px layouts.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { startStaticServer } from '../../scripts/static-server.mjs';
import { LEVELS } from '../../src/levels.js';
import { solveBottles } from '../../src/solver.js';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const SCREENSHOT_DIR = join(ROOT, 'screenshots');
const SOLUTION = solveBottles(
  LEVELS[0].bottles,
  LEVELS[0].capacity,
).moves;

const AUDIO_PROBE_SCRIPT = `(() => {
  const Native = window.AudioContext || window.webkitAudioContext;
  const probe = { available: Boolean(Native), contexts: 0, oscillators: 0, bufferSources: 0, resumes: 0 };
  window.__audioProbe = probe;
  if (!Native) return;

  function ProbeAudioContext(...args) {
    const context = new Native(...args);
    probe.contexts += 1;
    return new Proxy(context, {
      get(target, property) {
        if (property === 'createOscillator') {
          return (...oscillatorArgs) => {
            probe.oscillators += 1;
            return target.createOscillator(...oscillatorArgs);
          };
        }
        if (property === 'createBufferSource') {
          return (...sourceArgs) => {
            probe.bufferSources += 1;
            return target.createBufferSource(...sourceArgs);
          };
        }
        if (property === 'resume') {
          return (...resumeArgs) => {
            probe.resumes += 1;
            return target.resume(...resumeArgs);
          };
        }
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }
  ProbeAudioContext.prototype = Native.prototype;
  window.AudioContext = ProbeAudioContext;
  if (window.webkitAudioContext) window.webkitAudioContext = ProbeAudioContext;
})();`;

if (typeof WebSocket === 'undefined') {
  console.error(
    'The browser check needs Node.js 22 or newer for its built-in WebSocket client.',
  );
  process.exit(1);
}

class CdpClient {
  #ws;
  #nextId = 1;
  #pending = new Map();
  #listeners = new Map();

  constructor(url) {
    this.url = url;
  }

  async connect() {
    this.#ws = new WebSocket(this.url);
    await new Promise((resolveOpen, rejectOpen) => {
      this.#ws.addEventListener('open', resolveOpen, { once: true });
      this.#ws.addEventListener(
        'error',
        () => rejectOpen(new Error('DevTools WebSocket failed to open')),
        { once: true },
      );
    });

    this.#ws.addEventListener('message', async (event) => {
      let text = event.data;
      if (typeof text !== 'string') {
        if (text instanceof ArrayBuffer) {
          text = Buffer.from(text).toString('utf8');
        } else if (ArrayBuffer.isView(text)) {
          text = Buffer.from(text.buffer, text.byteOffset, text.byteLength).toString('utf8');
        } else if (typeof text.text === 'function') {
          text = await text.text();
        } else {
          text = Buffer.from(await new Response(text).arrayBuffer()).toString('utf8');
        }
      }

      const message = JSON.parse(text);
      if (message.id) {
        const pending = this.#pending.get(message.id);
        if (!pending) return;
        this.#pending.delete(message.id);
        if (message.error) {
          pending.reject(
            new Error(`${message.error.message} (${message.error.code})`),
          );
        } else {
          pending.resolve(message.result);
        }
        return;
      }

      const key = `${message.sessionId ?? ''}\u0000${message.method}`;
      for (const listener of this.#listeners.get(key) ?? []) {
        listener(message.params);
      }
    });
  }

  on(method, listener, sessionId) {
    const key = `${sessionId ?? ''}\u0000${method}`;
    if (!this.#listeners.has(key)) this.#listeners.set(key, new Set());
    const listeners = this.#listeners.get(key);
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  send(method, params = {}, sessionId) {
    const id = this.#nextId;
    this.#nextId += 1;
    return new Promise((resolveSend, rejectSend) => {
      this.#pending.set(id, { resolve: resolveSend, reject: rejectSend });
      const payload = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      this.#ws.send(JSON.stringify(payload));
    });
  }

  close() {
    this.#ws?.close();
  }
}

class Page {
  constructor(client, sessionId, browserContextId, targetId) {
    this.client = client;
    this.sessionId = sessionId;
    this.browserContextId = browserContextId;
    this.targetId = targetId;
    this.pageErrors = [];
    this.requests = [];
  }

  async evaluate(expression) {
    const response = await this.client.send(
      'Runtime.evaluate',
      {
        expression,
        returnByValue: true,
        awaitPromise: true,
        userGesture: true,
      },
      this.sessionId,
    );
    if (response.exceptionDetails) {
      const description =
        response.exceptionDetails.exception?.description ??
        response.exceptionDetails.text;
      throw new Error(`Page evaluation failed: ${description}\n${expression}`);
    }
    return response.result.value;
  }

  async waitFor(expression, { timeout = 9000, label = expression } = {}) {
    const deadline = Date.now() + timeout;
    let lastError = null;
    while (Date.now() < deadline) {
      try {
        if (await this.evaluate(`Boolean(${expression})`)) return;
      } catch (error) {
        lastError = error;
      }
      await delay(50);
    }
    throw new Error(
      `Timed out waiting for ${label}${lastError ? ` (${lastError.message})` : ''}`,
    );
  }

  async navigate(
    url,
    {
      ready = 'document.querySelectorAll("button[data-bottle]").length === 5',
      readyLabel = 'five bottles to render',
    } = {},
  ) {
    const response = await this.client.send(
      'Page.navigate',
      { url },
      this.sessionId,
    );
    if (response.errorText) throw new Error(response.errorText);
    await this.waitFor('document.readyState === "complete"', {
      label: 'page load',
    });
    await this.waitFor(ready, { label: readyLabel });
    await delay(250);
  }

  async text(selector) {
    return this.evaluate(
      `document.querySelector(${JSON.stringify(selector)})?.textContent.trim() ?? null`,
    );
  }

  async rect(selector) {
    return this.evaluate(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    })()`);
  }

  async mouseClick(x, y) {
    await this.client.send(
      'Input.dispatchMouseEvent',
      { type: 'mouseMoved', x, y },
      this.sessionId,
    );
    await this.client.send(
      'Input.dispatchMouseEvent',
      {
        type: 'mousePressed',
        x,
        y,
        button: 'left',
        buttons: 1,
        clickCount: 1,
      },
      this.sessionId,
    );
    await this.client.send(
      'Input.dispatchMouseEvent',
      {
        type: 'mouseReleased',
        x,
        y,
        button: 'left',
        buttons: 0,
        clickCount: 1,
      },
      this.sessionId,
    );
    await delay(80);
  }

  async mouseMove(x, y) {
    await this.client.send(
      'Input.dispatchMouseEvent',
      { type: 'mouseMoved', x, y },
      this.sessionId,
    );
    await delay(40);
  }

  async touchTap(x, y) {
    await this.client.send(
      'Input.dispatchTouchEvent',
      {
        type: 'touchStart',
        touchPoints: [
          { x, y, radiusX: 2, radiusY: 2, force: 1, id: 1 },
        ],
      },
      this.sessionId,
    );
    await delay(28);
    await this.client.send(
      'Input.dispatchTouchEvent',
      { type: 'touchEnd', touchPoints: [] },
      this.sessionId,
    );
    await delay(90);
  }

  async clickSelector(selector) {
    const rect = await this.rect(selector);
    assert.ok(rect, `Expected to find ${selector}`);
    await this.mouseClick(rect.x + rect.width / 2, rect.y + rect.height / 2);
  }

  async tapSelector(selector) {
    const rect = await this.rect(selector);
    assert.ok(rect, `Expected to find ${selector}`);
    await this.touchTap(rect.x + rect.width / 2, rect.y + rect.height / 2);
  }

  async screenshot(filename, settleMs = 180) {
    if (settleMs > 0) await delay(settleMs);
    const result = await this.client.send(
      'Page.captureScreenshot',
      { format: 'png', fromSurface: true, captureBeyondViewport: false },
      this.sessionId,
    );
    await writeFile(
      join(SCREENSHOT_DIR, filename),
      Buffer.from(result.data, 'base64'),
    );
  }

  async overflowsHorizontally() {
    return this.evaluate(
      'document.documentElement.scrollWidth > window.innerWidth',
    );
  }

  async close() {
    try {
      await this.client.send(
        'Target.closeTarget',
        { targetId: this.targetId },
      );
    } catch {
      // Already closed.
    }
    try {
      await this.client.send(
        'Target.disposeBrowserContext',
        { browserContextId: this.browserContextId },
      );
    } catch {
      // Already disposed.
    }
  }
}

function findBrowser() {
  const localAppData = process.env.LOCALAPPDATA ?? '';
  const candidates = [
    process.env.CHROME_PATH,
    process.env.BROWSER_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

async function getFreePort() {
  const probe = createServer();
  await new Promise((resolveListen, rejectListen) => {
    probe.once('error', rejectListen);
    probe.listen(0, '127.0.0.1', resolveListen);
  });
  const address = probe.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  await new Promise((resolveClose) => probe.close(resolveClose));
  return port;
}

async function waitForDevTools(port, child) {
  const deadline = Date.now() + 15000;
  let lastError = null;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Browser exited before DevTools was ready (code ${child.exitCode})`);
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return await response.json();
      lastError = new Error(`DevTools returned ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await delay(120);
  }
  throw new Error(`DevTools did not become ready: ${lastError?.message}`);
}

async function openPage(client, {
  width,
  height,
  deviceScaleFactor = 1,
  mobile = false,
  touch = false,
  initScript = null,
}) {
  const { browserContextId } = await client.send('Target.createBrowserContext');
  const { targetId } = await client.send('Target.createTarget', {
    url: 'about:blank',
    browserContextId,
  });
  const { sessionId } = await client.send('Target.attachToTarget', {
    targetId,
    flatten: true,
  });

  const page = new Page(client, sessionId, browserContextId, targetId);

  client.on(
    'Runtime.exceptionThrown',
    (params) => {
      page.pageErrors.push(
        params.exceptionDetails.exception?.description ??
          params.exceptionDetails.text,
      );
    },
    sessionId,
  );
  client.on(
    'Runtime.consoleAPICalled',
    (params) => {
      if (params.type === 'error') {
        page.pageErrors.push(
          params.args
            .map((argument) => argument.value ?? argument.description ?? '')
            .join(' '),
        );
      }
    },
    sessionId,
  );
  client.on(
    'Log.entryAdded',
    (params) => {
      if (params.entry.level === 'error') page.pageErrors.push(params.entry.text);
    },
    sessionId,
  );
  client.on(
    'Network.requestWillBeSent',
    (params) => page.requests.push(params.request.url),
    sessionId,
  );

  await Promise.all([
    client.send('Page.enable', {}, sessionId),
    client.send('Runtime.enable', {}, sessionId),
    client.send('Network.enable', {}, sessionId),
    client.send('Log.enable', {}, sessionId),
  ]);
  if (initScript) {
    await client.send(
      'Page.addScriptToEvaluateOnNewDocument',
      { source: initScript },
      sessionId,
    );
  }
  await client.send(
    'Emulation.setDeviceMetricsOverride',
    {
      width,
      height,
      deviceScaleFactor,
      mobile,
      screenWidth: width,
      screenHeight: height,
    },
    sessionId,
  );
  if (touch) {
    await client.send(
      'Emulation.setTouchEmulationEnabled',
      { enabled: true, maxTouchPoints: 1 },
      sessionId,
    );
  }

  return page;
}

function assertLocalRequests(page, baseUrl, label) {
  const remote = page.requests.filter(
    (url) => !url.startsWith(baseUrl) && !url.startsWith('data:'),
  );
  assert.deepEqual(remote, [], `${label} should make no external requests`);
}

async function solveWithMouse(page) {
  for (const [index, move] of SOLUTION.entries()) {
    await page.clickSelector(`button[data-bottle="${move.from}"]`);
    await page.waitFor(
      `document.querySelector('button[data-bottle="${move.from}"]').classList.contains('is-selected')`,
      { label: `mouse selection for move ${index + 1}` },
    );
    await page.clickSelector(`button[data-bottle="${move.to}"]`);
    await page.waitFor(
      `document.querySelector('#move-count').textContent === '${index + 1}'`,
      { label: `mouse pour ${index + 1}` },
    );
  }
  await page.waitFor('document.querySelector("#result-dialog").open', {
    label: 'win dialog after mouse solve',
  });
}

async function solveWithTouch(page) {
  for (const [index, move] of SOLUTION.entries()) {
    await page.tapSelector(`button[data-bottle="${move.from}"]`);
    await page.waitFor(
      `document.querySelector('button[data-bottle="${move.from}"]').classList.contains('is-selected')`,
      { label: `touch selection for move ${index + 1}` },
    );
    await page.tapSelector(`button[data-bottle="${move.to}"]`);
    await page.waitFor(
      `document.querySelector('#move-count').textContent === '${index + 1}'`,
      { label: `touch pour ${index + 1}` },
    );
  }
  await page.waitFor('document.querySelector("#result-dialog").open', {
    label: 'win dialog after touch solve',
  });
}

let browser = null;
let child = null;
let staticServer = null;
let profileDir = null;
let client = null;
let exitCode = 0;

try {
  const executable = findBrowser();
  if (!executable) {
    throw new Error(
      'Chrome or Edge was not found. Set CHROME_PATH to run the browser checks.',
    );
  }

  await mkdir(SCREENSHOT_DIR, { recursive: true });
  staticServer = await startStaticServer({ root: ROOT, port: 0 });
  profileDir = await mkdtemp(join(tmpdir(), 'magic-potion-browser-'));
  const debugPort = await getFreePort();

  const browserArgs = [
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-sync',
    '--disable-crash-reporter',
    '--disable-breakpad',
    '--metrics-recording-only',
    '--mute-audio',
    '--remote-allow-origins=*',
    '--window-size=1440,900',
    'about:blank',
  ];

  child = spawn(executable, browserArgs, {
    stdio: 'ignore',
    windowsHide: true,
  });

  const version = await waitForDevTools(debugPort, child);
  client = new CdpClient(version.webSocketDebuggerUrl);
  await client.connect();
  browser = client;

  // ---------- Desktop 1440 x 900: mouse, dialog, undo, fresh restart ----------
  const desktop = await openPage(client, {
    width: 1440,
    height: 900,
    initScript: AUDIO_PROBE_SCRIPT,
  });
  await desktop.navigate(staticServer.url);
  assert.equal(await desktop.text('#level-title'), 'First Bloom');
  assert.equal(
    await desktop.evaluate('document.querySelectorAll("button[data-bottle]").length'),
    5,
  );
  assert.equal(
    await desktop.evaluate('document.querySelectorAll("#virtue-legend .legend__item").length'),
    3,
  );
  assert.equal(await desktop.text('#move-count'), '0');
  assert.equal(await desktop.evaluate('document.querySelector("#undo-btn").disabled'), true);
  assert.equal(await desktop.overflowsHorizontally(), false, 'desktop has no horizontal overflow');

  // Bottles are slim, the liquid is unpatterned, and the legend keeps its marks.
  const bottleShape = await desktop.evaluate(`(() => {
    const art = document.querySelector('.bottle-art').getBoundingClientRect();
    const layers = [...document.querySelectorAll('.bottle-art .liquid-layer')];
    return {
      aspect: art.width / art.height,
      layers: layers.length,
      patternedLayers: layers.filter((layer) => (layer.getAttribute('fill') ?? '').startsWith('url(')).length,
      bottlePatterns: document.querySelectorAll('.bottle-art pattern').length,
      legendMarks: document.querySelectorAll('#virtue-legend .motif').length,
    };
  })()`);
  assert.ok(bottleShape.aspect < 0.5, `bottle should be slim (ratio ${bottleShape.aspect.toFixed(3)})`);
  assert.equal(bottleShape.layers, 12);
  assert.equal(bottleShape.patternedLayers, 0, 'bottle liquid should not carry patterns');
  assert.equal(bottleShape.bottlePatterns, 0);
  assert.equal(bottleShape.legendMarks, 3, 'the legend should keep a mark per virtue');

  // Hovering a bottle must not lift it; only selecting it should.
  const firstBottle = await desktop.rect('button[data-bottle="0"]');
  const beforeHover = await desktop.evaluate(`(() => {
    const bottle = document.querySelector('button[data-bottle="0"]');
    const rect = bottle.getBoundingClientRect();
    return { top: rect.top, transform: getComputedStyle(bottle).transform };
  })()`);
  await desktop.mouseMove(
    firstBottle.x + firstBottle.width / 2,
    firstBottle.y + firstBottle.height / 2,
  );
  await delay(320);
  const afterHover = await desktop.evaluate(`(() => {
    const bottle = document.querySelector('button[data-bottle="0"]');
    const rect = bottle.getBoundingClientRect();
    return { top: rect.top, transform: getComputedStyle(bottle).transform };
  })()`);
  assert.equal(afterHover.transform, beforeHover.transform, 'hover should not transform a bottle');
  assert.ok(Math.abs(afterHover.top - beforeHover.top) < 0.05, 'hover should not lift a bottle');

  console.log(
    `  desktop layout: ${await desktop.evaluate('window.innerWidth')}×${await desktop.evaluate('window.innerHeight')}, page height ${await desktop.evaluate('document.documentElement.scrollHeight')}px`,
  );
  await desktop.screenshot('desktop-start.png');

  // A full second bottle is not a pour; the tapped bottle lifts instead.
  await desktop.clickSelector('button[data-bottle="0"]');
  await desktop.waitFor(
    'document.querySelector("button[data-bottle=\\"0\\"]").classList.contains("is-selected")',
    { label: 'first bottle lifted' },
  );
  await desktop.clickSelector('button[data-bottle="1"]');
  await desktop.waitFor(
    'document.querySelector("button[data-bottle=\\"1\\"]").classList.contains("is-selected")',
    { label: 'full bottle lifted instead' },
  );
  assert.match(await desktop.text('#shelf-message'), /is full/);
  assert.equal(await desktop.text('#move-count'), '0');
  await desktop.clickSelector('button[data-bottle="1"]');
  await desktop.waitFor(
    'document.querySelectorAll(".bottle-btn.is-selected").length === 0',
    { label: 'bottle set back down' },
  );

  // One legal pour makes bottle 4 non-full, so it can be a mismatched target.
  await desktop.clickSelector('button[data-bottle="0"]');
  await desktop.clickSelector('button[data-bottle="3"]');
  await desktop.waitFor(
    'document.querySelector("#move-count").textContent === "1"',
    { label: 'first pour counted' },
  );
  const pourFx = await desktop.evaluate(`(() => {
    const layer = document.querySelector('#pour-layer');
    const traveling = layer.querySelector('.pour-bottle');
    const streams = [...layer.querySelectorAll('.pour-stream-svg')];
    const paths = streams.flatMap((stream) => [...stream.querySelectorAll('.pour-stream')]);
    return {
      travelingBottles: layer.querySelectorAll('.pour-bottle').length,
      travelingHasArt: Boolean(traveling?.querySelector('.bottle-art')),
      streams: streams.length,
      paths: paths.length,
      lengths: paths.map((path) => path.getTotalLength()),
      runningAnimations: layer.getAnimations({ subtree: true }).length,
      sourceAway: document.querySelector('button[data-bottle="0"]').classList.contains('is-source-away'),
      targetGlowing: document.querySelector('button[data-bottle="3"]').classList.contains('is-receiving'),
      audio: window.__audioProbe,
    };
  })()`);
  assert.equal(pourFx.travelingBottles, 1, 'a copy of the source bottle should travel to the target');
  assert.equal(pourFx.travelingHasArt, true, 'the traveling bottle should carry its glass artwork');
  assert.equal(pourFx.streams, 1, 'one vertical pour stream should be on screen');
  assert.equal(pourFx.paths, 3, 'the stream has halo, body and shine layers');
  assert.ok(pourFx.lengths.every((length) => length > 0), 'stream paths should have length');
  assert.ok(pourFx.runningAnimations >= 5, 'the traveling bottle and stream should be animating');
  assert.equal(pourFx.sourceAway, true, 'the stationary source bottle should be hidden while its copy travels');
  assert.equal(pourFx.targetGlowing, true, 'the target bottle should receive the glow');
  assert.equal(pourFx.audio.available, true, 'Web Audio should be available in Chrome');
  assert.ok(pourFx.audio.contexts >= 1, 'the first pour should create an AudioContext');
  assert.ok(pourFx.audio.bufferSources >= 1, 'the pour should schedule the watery noise bed');
  assert.ok(pourFx.audio.oscillators >= 3, 'the pour should schedule soft glug tones');

  // Let the copied bottle arrive above the target, tip, and start pouring.
  await delay(140);
  const staging = await desktop.evaluate(`(() => {
    const traveling = document.querySelector('#pour-layer .pour-bottle');
    const target = document.querySelector('button[data-bottle="3"] .bottle-art');
    if (!traveling || !target) return null;
    const travelingRect = traveling.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    return {
      travelingLeft: travelingRect.left,
      travelingRight: travelingRect.right,
      travelingTop: travelingRect.top,
      targetMouthX: targetRect.left + targetRect.width * 0.5,
      targetTop: targetRect.top,
      transform: getComputedStyle(traveling).transform,
    };
  })()`);
  assert.ok(staging, 'the traveling bottle should still be over the target');
  assert.notEqual(staging.transform, 'none', 'the traveling bottle should be moved and tilted');
  assert.ok(
    staging.targetMouthX >= staging.travelingLeft &&
      staging.targetMouthX <= staging.travelingRight,
    'the moved bottle should span the target mouth',
  );
  assert.ok(staging.travelingTop < staging.targetTop, 'the moved bottle should hover above the target');
  await delay(70);
  await desktop.screenshot('desktop-pour.png', 0);

  await desktop.waitFor(
    'document.querySelectorAll("#pour-layer .pour-bottle").length === 0 && !document.querySelector("button[data-bottle=\\"0\\"]").classList.contains("is-source-away")',
    { timeout: 3000, label: 'traveling bottle to return to its slot' },
  );

  await desktop.clickSelector('button[data-bottle="2"]');
  await desktop.clickSelector('button[data-bottle="3"]');
  await desktop.waitFor(
    'document.querySelector("button[data-bottle=\\"3\\"]").classList.contains("is-selected")',
    { label: 'mismatched bottle lifted instead' },
  );
  assert.match(await desktop.text('#shelf-message'), /doesn't match/);
  assert.equal(await desktop.text('#move-count'), '1');
  await desktop.clickSelector('button[data-bottle="3"]');
  await desktop.waitFor(
    'document.querySelectorAll(".bottle-btn.is-selected").length === 0',
    { label: 'mismatched bottle set back down' },
  );

  // Undo through the real button.
  assert.equal(await desktop.evaluate('document.querySelector("#undo-btn").disabled'), false);
  await desktop.clickSelector('#undo-btn');
  await desktop.waitFor(
    'document.querySelector("#move-count").textContent === "0"',
    { label: 'undo restores move count' },
  );
  assert.match(await desktop.text('#shelf-message'), /undone/);
  assert.equal(await desktop.evaluate('document.querySelector("#undo-btn").disabled'), true);

  await desktop.clickSelector('#restart-btn');
  await desktop.waitFor(
    'document.querySelector("#shelf-message").textContent.includes("fresh start")',
    { label: 'restart message' },
  );

  await solveWithMouse(desktop);
  assert.equal(await desktop.text('#result-title'), 'A quiet triumph.');
  assert.match(await desktop.text('#result-copy'), /7 pours/);
  assert.equal(
    await desktop.evaluate('document.querySelectorAll(".bottle-btn:disabled").length'),
    5,
  );
  const dialogBox = await desktop.evaluate(`(() => {
    const rect = document.querySelector('#result-dialog').getBoundingClientRect();
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: window.innerWidth, height: window.innerHeight };
  })()`);
  assert.ok(
    dialogBox.left >= 0 &&
      dialogBox.top >= 0 &&
      dialogBox.right <= dialogBox.width &&
      dialogBox.bottom <= dialogBox.height,
    'desktop result dialog fits inside the viewport',
  );
  await delay(420);
  await desktop.screenshot('desktop-win.png');

  await desktop.clickSelector('#result-secondary');
  await desktop.waitFor('!document.querySelector("#result-dialog").open', {
    label: 'result dialog closed',
  });
  assert.match(await desktop.text('#shelf-message'), /Every virtue is settled/);
  await desktop.screenshot('desktop-solved.png');

  // Render the pour sound by itself through the real SoundKit so its level can
  // be measured and a listenable sample can be saved.
  const audioRender = await desktop.evaluate(`(async () => {
    const audioModule = await import('/src/audio.js');
    const OriginalAudioContext = window.AudioContext;
    const sampleRate = 44100;
    const seconds = 1;
    let offline;
    window.AudioContext = function OfflineShim() {
      offline = new OfflineAudioContext(2, Math.ceil(sampleRate * seconds), sampleRate);
      return offline;
    };
    try {
      let seed = 0x9e3779b9;
      const deterministicRandom = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
      };
      const kit = new audioModule.SoundKit(deterministicRandom);
      kit.playPour(2, 0);
      const rendered = await offline.startRendering();
      const channels = [];
      let peak = 0;
      let sumSquares = 0;
      let sampleCount = 0;
      let nonZeroSamples = 0;
      for (let channel = 0; channel < rendered.numberOfChannels; channel += 1) {
        const data = rendered.getChannelData(channel);
        channels.push(data);
        for (const value of data) {
          const magnitude = Math.abs(value);
          if (magnitude > peak) peak = magnitude;
          sumSquares += value * value;
          sampleCount += 1;
          if (magnitude > 0.0001) nonZeroSamples += 1;
        }
      }
      const rms = Math.sqrt(sumSquares / sampleCount);
      const channelCount = rendered.numberOfChannels;
      const frameCount = rendered.length;
      const dataSize = frameCount * channelCount * 2;
      const wav = new ArrayBuffer(44 + dataSize);
      const view = new DataView(wav);
      const writeText = (offset, text) => {
        for (let index = 0; index < text.length; index += 1) {
          view.setUint8(offset + index, text.charCodeAt(index));
        }
      };
      writeText(0, 'RIFF');
      view.setUint32(4, 36 + dataSize, true);
      writeText(8, 'WAVE');
      writeText(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, channelCount, true);
      view.setUint32(24, rendered.sampleRate, true);
      view.setUint32(28, rendered.sampleRate * channelCount * 2, true);
      view.setUint16(32, channelCount * 2, true);
      view.setUint16(34, 16, true);
      writeText(36, 'data');
      view.setUint32(40, dataSize, true);
      let offset = 44;
      for (let frame = 0; frame < frameCount; frame += 1) {
        for (let channel = 0; channel < channelCount; channel += 1) {
          const sample = Math.max(-1, Math.min(1, channels[channel][frame]));
          view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
          offset += 2;
        }
      }
      const bytes = new Uint8Array(wav);
      let binary = '';
      const chunkSize = 0x8000;
      for (let index = 0; index < bytes.length; index += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
      }
      window.AudioContext = OriginalAudioContext;
      return {
        peak,
        rms,
        nonZeroSamples,
        sampleCount,
        sampleRate: rendered.sampleRate,
        channelCount,
        durationSeconds: rendered.duration,
        wavBase64: btoa(binary),
      };
    } catch (error) {
      window.AudioContext = OriginalAudioContext;
      throw error;
    }
  })()`);
  const fixtureDir = join(ROOT, 'tests', 'fixtures');
  await mkdir(fixtureDir, { recursive: true });
  await writeFile(
    join(fixtureDir, 'pour-sound.wav'),
    Buffer.from(audioRender.wavBase64, 'base64'),
  );
  assert.ok(audioRender.peak > 0.01, 'rendered pour sound should not be silent');
  assert.ok(audioRender.peak < 0.5, 'rendered pour sound should stay gentle and clear of clipping');
  assert.ok(audioRender.rms > 0.001, 'rendered pour sound should have audible energy');
  assert.ok(
    audioRender.nonZeroSamples > audioRender.sampleRate * 0.15,
    'rendered pour sound should last for a moment',
  );
  console.log(
    `  ✓ pour sound rendered offline — peak ${(20 * Math.log10(audioRender.peak)).toFixed(1)} dBFS, RMS ${(20 * Math.log10(audioRender.rms)).toFixed(1)} dBFS, ${audioRender.durationSeconds.toFixed(1)}s at ${audioRender.sampleRate} Hz; saved tests/fixtures/pour-sound.wav`,
  );

  assertLocalRequests(desktop, staticServer.url, 'desktop page');
  assert.deepEqual(desktop.pageErrors, [], 'desktop page has no console errors');
  await desktop.close();
  console.log('  ✓ desktop 1440×900 — mouse, bottle-over-bottle pour and sound, undo, solve, result');

  // ---------- Phone 360 x 780: real touch input ----------
  const phone = await openPage(client, {
    width: 360,
    height: 780,
    deviceScaleFactor: 2,
    mobile: true,
    touch: true,
    initScript: AUDIO_PROBE_SCRIPT,
  });
  await phone.navigate(staticServer.url);
  assert.equal(await phone.overflowsHorizontally(), false, '360px phone has no horizontal overflow');
  const phoneMetrics = await phone.evaluate(`(() => {
    const buttons = [...document.querySelectorAll('button[data-bottle]')].map((button) => {
      const rect = button.getBoundingClientRect();
      return { width: rect.width, height: rect.height, right: rect.right };
    });
    return { innerWidth: window.innerWidth, buttons, rowCount: new Set([...document.querySelectorAll('button[data-bottle]')].map((button) => button.getBoundingClientRect().top)).size };
  })()`);
  assert.equal(phoneMetrics.innerWidth, 360);
  assert.equal(phoneMetrics.rowCount, 1, 'five bottles fit on one phone row at 360px');
  assert.ok(phoneMetrics.buttons.every((button) => button.width >= 44 && button.height >= 44));
  await phone.screenshot('phone-start.png');
  await solveWithTouch(phone);
  const phoneAudio = await phone.evaluate('window.__audioProbe');
  assert.ok(phoneAudio.contexts >= 1, 'touch play should unlock the AudioContext');
  assert.ok(phoneAudio.bufferSources >= SOLUTION.length, 'every touch pour should be audible');
  assert.ok(phoneAudio.oscillators >= SOLUTION.length * 2, 'every touch pour should schedule glug tones');
  assert.equal(await phone.text('#result-title'), 'A quiet triumph.');
  assert.match(await phone.text('#result-copy'), /7 pours/);
  await delay(420);
  await phone.screenshot('phone-win.png');
  await phone.tapSelector('#result-primary');
  await phone.waitFor('!document.querySelector("#result-dialog").open', {
    label: 'phone result dialog closed by touch',
  });
  await phone.waitFor(
    'document.querySelector("#move-count").textContent === "0" && document.querySelectorAll(".bottle-btn:not(:disabled)").length === 5',
    { label: 'phone blend restarted by touch' },
  );
  assertLocalRequests(phone, staticServer.url, 'phone page');
  assert.deepEqual(phone.pageErrors, [], 'phone page has no console errors');
  await phone.close();
  console.log('  ✓ phone 360×780 — touch pour stream and sound, solve, result, blend again');

  // ---------- Phone 320px: narrow layout smoke check ----------
  const narrow = await openPage(client, {
    width: 320,
    height: 640,
    deviceScaleFactor: 2,
    mobile: true,
    touch: true,
  });
  await narrow.navigate(staticServer.url);
  assert.equal(await narrow.overflowsHorizontally(), false, '320px phone has no horizontal overflow');
  assert.equal(
    await narrow.evaluate(`new Set([...document.querySelectorAll('button[data-bottle]')].map((button) => button.getBoundingClientRect().top)).size`),
    1,
    'five bottles fit on one row at 320px',
  );
  await narrow.screenshot('phone-320.png');
  await solveWithTouch(narrow);
  assert.equal(await narrow.text('#result-title'), 'A quiet triumph.');
  const narrowDialog = await narrow.evaluate(`(() => {
    const rect = document.querySelector('#result-dialog').getBoundingClientRect();
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: window.innerWidth, height: window.innerHeight };
  })()`);
  assert.ok(
    narrowDialog.left >= 0 &&
      narrowDialog.right <= narrowDialog.width &&
      narrowDialog.top >= 0 &&
      narrowDialog.bottom <= narrowDialog.height,
    '320px result dialog fits inside the viewport',
  );
  await delay(420);
  await narrow.screenshot('phone-320-win.png');
  assertLocalRequests(narrow, staticServer.url, '320px page');
  assert.deepEqual(narrow.pageErrors, [], '320px page has no console errors');
  await narrow.close();
  console.log('  ✓ phone 320×640 — narrow layout, touch solve, fitted result');

  // ---------- Standalone sound test page ----------
  const soundTest = await openPage(client, {
    width: 520,
    height: 700,
    initScript: AUDIO_PROBE_SCRIPT,
  });
  await soundTest.navigate(`${staticServer.url}/tests/manual/sound-test.html`, {
    ready: 'document.querySelectorAll("button[data-drops]").length === 3',
    readyLabel: 'sound-test buttons to render',
  });
  await soundTest.clickSelector('button[data-drops="2"]');
  await soundTest.waitFor(
    'document.querySelector("#status").textContent === "Played the 2-drop pour sound."',
    { label: 'sound-test status message' },
  );
  const soundPage = await soundTest.evaluate(`(() => {
    const audio = document.querySelector('audio');
    return {
      probe: window.__audioProbe,
      status: document.querySelector('#status').textContent,
      audioSrc: audio.currentSrc,
      readyState: audio.readyState,
      duration: audio.duration,
    };
  })()`);
  assert.equal(soundPage.status, 'Played the 2-drop pour sound.');
  assert.ok(soundPage.probe.contexts >= 1, 'manual sound test should create an AudioContext');
  assert.ok(soundPage.probe.bufferSources >= 1, 'manual sound test should play the watery noise bed');
  assert.ok(soundPage.probe.oscillators >= 3, 'manual sound test should play the glug tones');
  assert.ok(soundPage.audioSrc.endsWith('/tests/fixtures/pour-sound.wav'));
  await soundTest.waitFor(
    'document.querySelector("audio").readyState >= 1 && Number.isFinite(document.querySelector("audio").duration)',
    { timeout: 5000, label: 'WAV sample metadata to load' },
  );
  const wavDuration = await soundTest.evaluate('document.querySelector("audio").duration');
  assert.ok(wavDuration > 0.9 && wavDuration < 1.1, 'WAV sample should be about one second long');
  assertLocalRequests(soundTest, staticServer.url, 'sound-test page');
  assert.deepEqual(soundTest.pageErrors, [], 'sound-test page has no console errors');
  await soundTest.close();
  console.log('  ✓ sound-test page — live 2-drop button and loaded 1.0s WAV sample');

  console.log('Browser checks passed. Screenshots saved in screenshots/.');
} catch (error) {
  exitCode = 1;
  console.error(error?.stack ?? error);
} finally {
  if (browser) {
    try {
      await browser.send('Browser.close');
    } catch {
      // Browser may already be gone.
    }
    browser.close();
  }
  if (child) {
    if (child.exitCode === null) {
      await Promise.race([once(child, 'exit'), delay(3500)]).catch(() => {});
    }
    if (child.exitCode === null) {
      child.kill();
    }
  }
  if (staticServer) await staticServer.close().catch(() => {});
  if (profileDir) {
    await rm(profileDir, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 150,
    }).catch(() => {});
  }
}

process.exitCode = exitCode;
