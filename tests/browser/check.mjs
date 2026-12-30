/**
 * Real-browser checks with no third-party test runner.
 * Launches local Chrome/Edge in headless mode, drives it over the DevTools
 * protocol with mouse, keyboard and touch input, and saves review screenshots.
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
import {
  createGame,
  isBottleComplete,
  tapBottle,
} from '../../src/engine.js';
import { LEVELS } from '../../src/levels.js';
import { SAVE_KEY } from '../../src/save.js';
import { solveBottles } from '../../src/solver.js';
import { legendMarkup } from '../../src/legend.js';
import { VIRTUE_LIST } from '../../src/virtues.js';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const SCREENSHOT_DIR = join(ROOT, 'screenshots');
const SOLUTION = solveBottles(LEVELS[0].bottles, LEVELS[0].capacity).moves;
function completionsFor(level, solution) {
  const completions = [];
  let game = createGame(level);
  solution.forEach((move, index) => {
    const before = game;
    const selected = tapBottle(game, move.from);
    assert.equal(selected.event.type, 'select');
    const poured = tapBottle(selected.state, move.to);
    assert.equal(poured.event.type, 'pour');
    game = poured.state;
    if (
      isBottleComplete(game.bottles[move.to], level.capacity) &&
      !isBottleComplete(before.bottles[move.to], level.capacity)
    ) {
      completions.push({
        moveIndex: index + 1,
        bottle: move.to,
        virtueId: game.bottles[move.to][0],
      });
    }
  });
  return completions;
}
const FIRST_BLOOM_COMPLETIONS = completionsFor(LEVELS[0], SOLUTION);
const FIRST_COMPLETION = FIRST_BLOOM_COMPLETIONS[0];
const FIRST_COMPLETION_VIRTUE = VIRTUE_LIST.find(
  (virtue) => virtue.id === FIRST_COMPLETION.virtueId,
);
const FIRST_BLOOM_BOTTLES = LEVELS[0].bottles.length;
const FIRST_BLOOM_VISIBLE_AFTER_SETTLE = Array.from(
  { length: FIRST_BLOOM_BOTTLES },
  (_, index) => index,
).filter((index) => index !== FIRST_COMPLETION.bottle);
const FIRST_BLOOM_FOCUS_AFTER_SETTLE =
  FIRST_BLOOM_VISIBLE_AFTER_SETTLE.find(
    (index) => index > FIRST_COMPLETION.bottle,
  ) ??
  [...FIRST_BLOOM_VISIBLE_AFTER_SETTLE].reverse().find(
    (index) => index < FIRST_COMPLETION.bottle,
  );
const HELPER_LEVEL_INDEX = 16;
const HELPER_LEVEL = LEVELS[HELPER_LEVEL_INDEX];
const HELPER_SOLUTION = solveBottles(
  HELPER_LEVEL.bottles,
  HELPER_LEVEL.capacity,
).moves;
const MULTI_BOTTLE_LEGEND_MARKUP = legendMarkup(
  {
    capacity: 4,
    bottles: VIRTUE_LIST.flatMap((virtue) => [
      [virtue.id, virtue.id, virtue.id, virtue.id],
      [virtue.id, virtue.id, virtue.id, virtue.id],
    ]),
  },
  {
    litCounts: new Map([
      ['love', 1],
      ['kindness', 2],
    ]),
  },
);

if (typeof WebSocket === 'undefined') {
  console.error(
    'The browser check needs Node.js 22 or newer for its built-in WebSocket client.',
  );
  process.exit(1);
}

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

const FAST_REMINDER_SCRIPT = `(() => {
  const nativeSetTimeout = window.setTimeout;
  window.setTimeout = function (callback, delayValue, ...args) {
    const delayMs = Number(delayValue) >= 60000 ? 700 : delayValue;
    return nativeSetTimeout.call(window, callback, delayMs, ...args);
  };
})();`;

// Hold the helper clock still so tests can advance it in exact 30-second steps.
const CONTROLLED_HELPER_CLOCK_SCRIPT = `(() => {
  let helperNow = 1000000;
  Date.now = () => helperNow;
  window.__advanceHelperClock = (milliseconds) => {
    helperNow += milliseconds;
    return helperNow;
  };
})();`;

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
      ready = 'document.querySelectorAll("button[data-bottle]").length >= 1',
      readyLabel = 'bottles to render',
    } = {},
  ) {
    await this.client.send('Page.bringToFront', {}, this.sessionId);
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

  async scrollIntoView(selector) {
    await this.evaluate(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (element) element.scrollIntoView({ block: 'center', inline: 'nearest' });
    })()`);
    await delay(45);
  }

  async mouseMove(x, y) {
    await this.client.send(
      'Input.dispatchMouseEvent',
      { type: 'mouseMoved', x, y },
      this.sessionId,
    );
    await delay(40);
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
    await this.scrollIntoView(selector);
    const rect = await this.rect(selector);
    assert.ok(rect, `Expected to find ${selector}`);
    await this.mouseClick(rect.x + rect.width / 2, rect.y + rect.height / 2);
  }

  async tapSelector(selector) {
    await this.scrollIntoView(selector);
    const rect = await this.rect(selector);
    assert.ok(rect, `Expected to find ${selector}`);
    await this.touchTap(rect.x + rect.width / 2, rect.y + rect.height / 2);
  }

  async pressKey(
    key,
    code = key,
    virtualKeyCode = 0,
    { text = '', modifiers = 0 } = {},
  ) {
    const base = {
      key,
      code,
      windowsVirtualKeyCode: virtualKeyCode,
      nativeVirtualKeyCode: virtualKeyCode,
      modifiers,
    };
    await this.client.send(
      'Input.dispatchKeyEvent',
      { type: 'keyDown', ...base, ...(text ? { text } : {}) },
      this.sessionId,
    );
    await this.client.send(
      'Input.dispatchKeyEvent',
      { type: 'keyUp', ...base },
      this.sessionId,
    );
    await delay(100);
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
      await this.client.send('Target.closeTarget', { targetId: this.targetId });
    } catch {
      // Already closed.
    }
    try {
      await this.client.send('Target.disposeBrowserContext', {
        browserContextId: this.browserContextId,
      });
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
  reducedMotion = 'no-preference',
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
  await client.send(
    'Emulation.setEmulatedMedia',
    {
      features: [{ name: 'prefers-reduced-motion', value: reducedMotion }],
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

async function readSave(page) {
  return page.evaluate(
    `JSON.parse(localStorage.getItem(${JSON.stringify(SAVE_KEY)}) || 'null')`,
  );
}

async function playSolutionMove(page, move, moveNumber, input = 'click') {
  const sourceSelector = `button[data-bottle="${move.from}"]`;
  const targetSelector = `button[data-bottle="${move.to}"]`;
  await page.waitFor(
    `(() => {
      const bottle = document.querySelector('${sourceSelector}');
      return Boolean(bottle) && !bottle.disabled;
    })()`,
    { timeout: 12000, label: `${input} source ready for move ${moveNumber}` },
  );
  if (input === 'tap') {
    await page.tapSelector(sourceSelector);
  } else {
    await page.clickSelector(sourceSelector);
  }
  await page.waitFor(
    `document.querySelector('${sourceSelector}').classList.contains('is-selected')`,
    { label: `${input} selection for move ${moveNumber}` },
  );
  if (input === 'tap') {
    await page.tapSelector(targetSelector);
  } else {
    await page.clickSelector(targetSelector);
  }
  await page.waitFor(
    `document.querySelector('#move-count').textContent === '${moveNumber}'`,
    { label: `${input} pour ${moveNumber}` },
  );
}

async function waitForTurnToSettle(page, nextMove, moveNumber, input = 'click') {
  if (!nextMove) {
    await page.waitFor('document.querySelector("#result-dialog").open', {
      timeout: 12000,
      label: `win dialog after ${input} solve`,
    });
    return;
  }
  const nextSource = `button[data-bottle="${nextMove.from}"]`;
  await page.waitFor(
    `(() => {
      const next = document.querySelector('${nextSource}');
      return Boolean(next) && !next.disabled &&
        document.querySelectorAll('#pour-layer .pour-bottle, #pour-layer .pour-stream-svg').length === 0 &&
        document.querySelectorAll('.bottle-slot.is-completing, .bottle-slot.is-vanishing').length === 0;
    })()`,
    {
      timeout: 12000,
      label: `${input} move ${moveNumber} to finish its glow and settle`,
    },
  );
}

async function solveWithPointer(page, input = 'click', startIndex = 0) {
  for (let index = startIndex; index < SOLUTION.length; index += 1) {
    await playSolutionMove(page, SOLUTION[index], index + 1, input);
    await waitForTurnToSettle(
      page,
      SOLUTION[index + 1],
      index + 1,
      input,
    );
  }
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
  staticServer = process.env.MAGIC_POTION_URL
    ? {
        url: process.env.MAGIC_POTION_URL.replace(/\/+$/, ''),
        close: async () => {},
      }
    : await startStaticServer({ root: ROOT, port: 0 });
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

  // ============================================================
  // Desktop 1440 x 900: full journey
  // ============================================================
  const desktop = await openPage(client, {
    width: 1440,
    height: 900,
    initScript: AUDIO_PROBE_SCRIPT,
  });
  await desktop.navigate(staticServer.url);
  assert.equal(
    await desktop.evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches'),
    false,
    'the main browser journey should exercise the full motion path',
  );
  await desktop.waitFor('document.querySelector("#help-dialog").open', {
    label: 'first-run tutorial',
  });
  assert.equal(await desktop.text('#help-title'), 'How to play');
  assert.equal(await desktop.text('#help-primary'), 'Begin blending');
  assert.equal(
    await desktop.evaluate('document.querySelectorAll(".help-rule").length'),
    3,
    'help should stay to three short steps',
  );
  assert.equal(
    await desktop.evaluate('document.querySelectorAll(".shortcut-grid, [data-lesson-art]").length'),
    0,
    'help should not carry the old long tutorial',
  );
  await desktop.screenshot('desktop-tutorial.png', 250);
  await desktop.clickSelector('#help-primary');
  await desktop.waitFor('!document.querySelector("#help-dialog").open', {
    label: 'tutorial closed',
  });
  const firstSave = await readSave(desktop);
  assert.equal(firstSave.tutorialSeen, true);
  assert.equal(firstSave.lastLevelId, 1);

  assert.equal(await desktop.text('#level-title'), 'First Bloom');
  assert.equal(
    await desktop.evaluate('document.querySelectorAll("button[data-bottle]").length'),
    FIRST_BLOOM_BOTTLES,
  );
  assert.equal(
    await desktop.evaluate('document.querySelectorAll("#virtue-legend .legend__item").length'),
    3,
  );
  const openingLegend = await desktop.evaluate(`(() => ({
    lit: document.querySelectorAll('#virtue-legend .is-lit').length,
    labels: [...document.querySelectorAll('#virtue-legend .legend__label')].map((label) => label.textContent),
    states: [...document.querySelectorAll('#virtue-legend .legend__item')].map((item) => item.dataset.lit),
  }))()`);
  assert.equal(openingLegend.lit, 0, 'the legend should begin unlit');
  assert.deepEqual(openingLegend.labels, ['Love', 'Courage', 'Kindness']);
  assert.deepEqual(openingLegend.states, ['0', '0', '0']);
  assert.equal(await desktop.text('#move-count'), '0');
  const openingHelpers = await desktop.evaluate(`(() => ({
    undoDisabled: document.querySelector('#undo-btn').disabled,
    nudgeDisabled: document.querySelector('#hint-btn').disabled,
    undoLabel: document.querySelector('#undo-btn').getAttribute('aria-label'),
    nudgeLabel: document.querySelector('#hint-btn').getAttribute('aria-label'),
    undoTitle: document.querySelector('#undo-btn').title,
    nudgeTitle: document.querySelector('#hint-btn').title,
    undoCountHidden: document.querySelector('#undo-count').hidden,
    nudgeCountHidden: document.querySelector('#nudge-count').hidden,
    undoRingActive: document.querySelector('#undo-ring').classList.contains('is-active'),
    nudgeRingActive: document.querySelector('#nudge-ring').classList.contains('is-active'),
    message: document.querySelector('#shelf-message').textContent,
  }))()`);
  assert.equal(openingHelpers.undoDisabled, true, 'undo waits for a pour');
  assert.equal(openingHelpers.nudgeDisabled, false, 'Gentle blends now have a nudge');
  assert.equal(openingHelpers.undoLabel, 'Undo, 1 use left');
  assert.equal(openingHelpers.nudgeLabel, 'Nudge, 1 use left');
  assert.match(openingHelpers.undoTitle, /Undo the last pour/);
  assert.match(openingHelpers.nudgeTitle, /A small nudge/);
  assert.equal(openingHelpers.undoCountHidden, false);
  assert.equal(openingHelpers.nudgeCountHidden, false);
  assert.equal(openingHelpers.undoRingActive, false, 'undo begins with its use in hand');
  assert.equal(openingHelpers.nudgeRingActive, false, 'nudge begins with its use in hand');
  assert.equal(
    openingHelpers.message,
    'Choose a bottle to lift. You have 1 undo and 1 nudge for this blend.',
  );
  assert.equal(await desktop.overflowsHorizontally(), false, 'desktop has no horizontal overflow');

  const firstLevelShape = await desktop.evaluate(`(() => {
    const art = document.querySelector('.bottle-art').getBoundingClientRect();
    const layers = [...document.querySelectorAll('.bottle-art .liquid-layer')];
    return {
      aspect: art.width / art.height,
      cardWidth: document.querySelector('.shelf-card').getBoundingClientRect().width,
      bottleWidth: art.width,
      bottleHeight: art.height,
      layers: layers.length,
      patternedLayers: layers.filter((layer) => (layer.getAttribute('fill') ?? '').startsWith('url(')).length,
      bottlePatterns: document.querySelectorAll('.bottle-art pattern').length,
      legendMarks: document.querySelectorAll('#virtue-legend .motif').length,
      rows: document.querySelectorAll('.shelf-row').length,
      titleSize: parseFloat(getComputedStyle(document.querySelector('#level-title')).fontSize),
      scoreSize: parseFloat(getComputedStyle(document.querySelector('.move-count')).fontSize),
      ruleSize: parseFloat(getComputedStyle(document.querySelector('.rule-line')).fontSize),
    };
  })()`);
  assert.ok(firstLevelShape.aspect < 0.5, 'bottles should stay slim');
  assert.ok(firstLevelShape.cardWidth >= 1080, 'the desktop shelf should use the wider play area');
  assert.ok(firstLevelShape.bottleWidth >= 125, 'desktop bottles should be larger');
  assert.ok(firstLevelShape.bottleHeight >= 270, 'desktop bottle art should be taller');
  assert.ok(firstLevelShape.titleSize <= 50, 'the level title should stay compact');
  assert.ok(firstLevelShape.scoreSize <= 12, 'the pour counter should be quiet');
  assert.ok(firstLevelShape.ruleSize <= 12, 'the rule hint should be smaller');
  assert.equal(firstLevelShape.layers, 12);
  assert.equal(firstLevelShape.patternedLayers, 0, 'bottle liquid should not carry patterns');
  assert.equal(firstLevelShape.bottlePatterns, 0);
  assert.equal(firstLevelShape.legendMarks, 3, 'legend should keep a mark per virtue');
  assert.equal(firstLevelShape.rows, 1, 'four bottles should sit on one shelf row');

  // Hovering a bottle must not lift it.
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
  await desktop.screenshot('desktop-start.png', 100);

  // First legal pour: moving bottle, stream, sound, then mismatch and restart.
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
    const drainTiming = traveling?.querySelector('.pour-bottle__art--remaining')
      ?.getAnimations()[0]?.effect?.getTiming();
    return {
      travelingBottles: layer.querySelectorAll('.pour-bottle').length,
      travelingHasArt: Boolean(traveling?.querySelector('.bottle-art')),
      fullLayers: traveling?.querySelectorAll('.pour-bottle__art--full .liquid-layer').length ?? 0,
      remainingLayers: traveling?.querySelectorAll('.pour-bottle__art--remaining .liquid-layer').length ?? 0,
      drainEndMs: drainTiming ? drainTiming.delay + drainTiming.duration : null,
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
  assert.equal(pourFx.travelingHasArt, true);
  assert.equal(pourFx.fullLayers, 4, 'the traveling bottle starts with the full pre-pour potion');
  assert.equal(pourFx.remainingLayers, 2, 'its second layer holds only the potion left behind');
  assert.ok(
    pourFx.drainEndMs > 0 && pourFx.drainEndMs < 820,
    'the old bottle should finish draining before its return trip begins',
  );
  assert.equal(pourFx.streams, 1, 'one vertical pour stream should be on screen');
  assert.equal(pourFx.paths, 3, 'the stream has halo, body and shine layers');
  assert.ok(pourFx.lengths.every((length) => length > 0));
  assert.ok(pourFx.runningAnimations >= 5, 'the traveling bottle and stream should be animating');
  assert.equal(pourFx.sourceAway, true, 'the stationary source bottle should hide while its copy travels');
  assert.equal(pourFx.targetGlowing, true, 'the target bottle should receive the glow');
  assert.equal(pourFx.audio.available, true, 'Web Audio should be available in Chrome');
  assert.ok(pourFx.audio.contexts >= 1, 'the sound kit should create an AudioContext');
  assert.ok(pourFx.audio.bufferSources >= 1, 'the pour should play the bundled recording buffer');
  assert.equal(pourFx.audio.oscillators, 0, 'the pour should not use synthesized tones');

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
  await desktop.waitFor(
    `(() => {
      const traveling = document.querySelector('#pour-layer .pour-bottle');
      if (!traveling) return false;
      const full = traveling.querySelector('.pour-bottle__art--full');
      const remaining = traveling.querySelector('.pour-bottle__art--remaining');
      return Number(getComputedStyle(full).opacity) <= 0.01 &&
        Number(getComputedStyle(remaining).opacity) >= 0.99;
    })()`,
    { timeout: 1200, label: 'poured liquid to leave the traveling source bottle' },
  );
  const drained = await desktop.evaluate(`(() => {
    const traveling = document.querySelector('#pour-layer .pour-bottle');
    const full = traveling.querySelector('.pour-bottle__art--full');
    const remaining = traveling.querySelector('.pour-bottle__art--remaining');
    return {
      fullOpacity: Number(getComputedStyle(full).opacity),
      remainingOpacity: Number(getComputedStyle(remaining).opacity),
      sourceAway: document.querySelector('button[data-bottle="0"]').classList.contains('is-source-away'),
    };
  })()`);
  assert.ok(drained.fullOpacity <= 0.01, 'the poured color should be gone from the traveling source');
  assert.ok(drained.remainingOpacity >= 0.99, 'the remaining potion should now be visible in it');
  assert.equal(drained.sourceAway, true, 'the return trip has not started yet');
  await desktop.screenshot('desktop-pour.png', 40);
  assert.equal(
    await desktop.evaluate('document.querySelector("#undo-btn").disabled'),
    false,
    'a pour should unlock the Gentle undo',
  );
  assert.equal(
    await desktop.evaluate('document.querySelector("#undo-btn").getAttribute("aria-label")'),
    'Undo, 1 use left',
  );

  await desktop.waitFor(
    'document.querySelectorAll("#pour-layer .pour-bottle").length === 0 && !document.querySelector("button[data-bottle=\\"0\\"]").classList.contains("is-source-away")',
    { timeout: 3500, label: 'traveling bottle to return to its slot' },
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

  await desktop.pressKey('u', 'KeyU', 85, { text: 'u' });
  await desktop.waitFor(
    `document.querySelector('#move-count').textContent === '0' &&
      document.querySelector('#undo-count').textContent === '0' &&
      document.querySelector('#undo-ring').classList.contains('is-active') &&
      document.querySelector('#shelf-message').textContent === 'Last pour undone. No undos left; one is recharging.'`,
    { label: 'a Gentle blend can undo its first pour' },
  );
  assert.equal(await desktop.text('#move-count'), '0', 'undo should rewind the pour');
  await desktop.clickSelector('#restart-btn');
  await desktop.waitFor(
    `document.querySelector('#move-count').textContent === '0' &&
      document.querySelector('#undo-count').textContent === '1' &&
      document.querySelector('#shelf-message').textContent.startsWith('A fresh start.')`,
    { label: 'restart restores the move count and Gentle undo' },
  );
  assert.match(
    await desktop.text('#shelf-message'),
    /You have 1 undo and 1 nudge for this blend\./,
  );
  assert.equal(await desktop.evaluate('document.querySelector("#undo-btn").disabled'), true);
  await desktop.pressKey('h', 'KeyH', 72, { text: 'h' });
  await desktop.waitFor(
    `document.querySelector('#nudge-count').textContent === '0' &&
      document.querySelector('#nudge-ring').classList.contains('is-active') &&
      document.querySelectorAll('.bottle-btn.is-hint-from').length === 1 &&
      document.querySelectorAll('.bottle-btn.is-hint-to').length === 1 &&
      document.querySelector('#shelf-message').textContent.startsWith('A small nudge')`,
    { label: 'a Gentle blend can spend its nudge' },
  );
  assert.equal(
    await desktop.evaluate('document.querySelectorAll(".bottle-btn.is-hint-from, .bottle-btn.is-hint-to").length'),
    2,
    'the nudge should highlight a move',
  );
  await desktop.clickSelector('#restart-btn');
  await desktop.waitFor(
    `document.querySelector('#nudge-count').textContent === '1' &&
      !document.querySelector('#nudge-ring').classList.contains('is-active') &&
      document.querySelectorAll('.bottle-btn.is-hint-from, .bottle-btn.is-hint-to').length === 0 &&
      document.querySelector('#shelf-message').textContent.startsWith('A fresh start.')`,
    { label: 'restart restores the Gentle nudge and clears hints' },
  );

  // Sound toggle: muted pours stay silent.
  const soundsBeforeMute = await desktop.evaluate('window.__audioProbe.bufferSources');
  await desktop.clickSelector('#sound-btn');
  await desktop.waitFor(
    'document.querySelector("#sound-btn").getAttribute("aria-pressed") === "false"',
    { label: 'sound button muted' },
  );
  assert.equal((await readSave(desktop)).settings.sound, false);
  await desktop.clickSelector('button[data-bottle="0"]');
  await desktop.clickSelector('button[data-bottle="3"]');
  await desktop.waitFor(
    'document.querySelector("#move-count").textContent === "1"',
    { label: 'muted pour completed' },
  );
  assert.equal(
    await desktop.evaluate('window.__audioProbe.bufferSources'),
    soundsBeforeMute,
    'a muted pour should not schedule a sound',
  );
  await desktop.clickSelector('#restart-btn');
  await desktop.waitFor(
    'document.querySelector("#move-count").textContent === "0"',
    { label: 'restart after muted pour' },
  );
  await desktop.clickSelector('#sound-btn');
  await desktop.waitFor(
    'document.querySelector("#sound-btn").getAttribute("aria-pressed") === "true"',
    { label: 'sound button unmuted' },
  );
  assert.equal((await readSave(desktop)).settings.sound, true);

  // Play up to the first completed bottle and watch each stage of its send-off.
  for (let index = 0; index < FIRST_COMPLETION.moveIndex - 1; index += 1) {
    await playSolutionMove(desktop, SOLUTION[index], index + 1, 'click');
    await waitForTurnToSettle(desktop, SOLUTION[index + 1], index + 1, 'click');
  }
  assert.equal(
    await desktop.evaluate('document.querySelectorAll("#virtue-legend .is-lit").length'),
    0,
    'partial pours should leave every legend unlit',
  );

  // The fade can finish while a screenshot is being captured, so watch for
  // that brief state in the page and read back what was seen once it settles.
  await desktop.evaluate(`(() => {
    window.__settleWatch = { vanish: null };
    window.__settleObserver = new MutationObserver(() => {
      const slot = document.querySelector('.bottle-slot.is-vanishing');
      if (!slot || window.__settleWatch.vanish) return;
      window.__settleWatch.vanish = {
        bottle: slot.querySelector('button[data-bottle]')?.dataset.bottle ?? null,
        animations: slot.getAnimations({ subtree: true }).map((animation) => animation.animationName).filter(Boolean),
        probe: { ...window.__audioProbe },
      };
    });
    window.__settleObserver.observe(document.querySelector('#shelf'), {
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
  })()`);
  const chimeBefore = await desktop.evaluate('window.__audioProbe');
  await playSolutionMove(
    desktop,
    SOLUTION[FIRST_COMPLETION.moveIndex - 1],
    FIRST_COMPLETION.moveIndex,
    'click',
  );
  await desktop.waitFor(
    'document.querySelector(".bottle-slot.is-completing") !== null',
    { timeout: 5000, label: 'completed bottle to begin glowing' },
  );
  const completing = await desktop.evaluate(`(() => {
    const slot = document.querySelector('.bottle-slot.is-completing');
    return {
      bottle: slot?.querySelector('button[data-bottle]')?.dataset.bottle ?? null,
      sparks: slot?.querySelectorAll('.completion-spark').length ?? 0,
      halo: Boolean(slot?.querySelector('.completion-halo')),
      animations: slot?.getAnimations({ subtree: true }).map((animation) => animation.animationName).filter(Boolean) ?? [],
      litSwatches: document.querySelectorAll('#virtue-legend .is-lit').length,
      probe: { ...window.__audioProbe },
    };
  })()`);
  assert.equal(
    completing.bottle,
    String(FIRST_COMPLETION.bottle),
    `${FIRST_COMPLETION_VIRTUE.name} should be the first completed bottle`,
  );
  assert.equal(completing.sparks, 7, 'seven little sparks should drift up from the completed bottle');
  assert.equal(completing.halo, true);
  assert.ok(completing.animations.includes('bottle-celebrate'), 'the bottle should lift in a gentle celebration');
  assert.ok(completing.animations.includes('completion-halo'), 'a halo should bloom around the completed bottle');
  assert.equal(completing.litSwatches, 0, 'the legend should wait until the bottle disappears');
  assert.ok(
    completing.probe.oscillators >= chimeBefore.oscillators + 4,
    'the four-note completion chime should play',
  );
  await delay(100);
  const glow = await desktop.evaluate(`(() => {
    const slot = document.querySelector('.bottle-slot.is-completing');
    const halo = slot?.querySelector('.completion-halo');
    const sparks = [...(slot?.querySelectorAll('.completion-spark') ?? [])];
    return {
      haloOpacity: halo ? Number(getComputedStyle(halo).opacity) : 0,
      sparkOpacity: Math.max(0, ...sparks.map((spark) => Number(getComputedStyle(spark).opacity))),
      artFilter: slot ? getComputedStyle(slot.querySelector('.bottle-art')).filter : '',
    };
  })()`);
  assert.ok(glow.haloOpacity > 0.05, 'the completion halo should be visibly glowing');
  assert.ok(glow.sparkOpacity > 0.05, 'the drifting sparkles should be visible');
  assert.match(glow.artFilter, /drop-shadow/, 'the completed bottle should carry a coloured glow');
  await desktop.screenshot('desktop-completion.png', 120);
  await desktop.waitFor(
    `(() => {
      const legend = document.querySelector('#virtue-legend [data-virtue="${FIRST_COMPLETION.virtueId}"]');
      return !document.querySelector('button[data-bottle="${FIRST_COMPLETION.bottle}"]') &&
        legend?.dataset.lit === '1' && legend.classList.contains('is-complete');
    })()`,
    { timeout: 6000, label: 'legend to light after the bottle disappears' },
  );
  const vanishing = await desktop.evaluate(`(() => {
    window.__settleObserver?.disconnect();
    window.__settleObserver = null;
    const captured = window.__settleWatch?.vanish ?? null;
    window.__settleWatch = null;
    return captured;
  })()`);
  assert.ok(vanishing, 'the disappearing phase should have been observed');
  assert.equal(vanishing.bottle, String(FIRST_COMPLETION.bottle));
  assert.ok(vanishing.animations.includes('bottle-vanish'), 'the bottle should fade and float away');
  assert.ok(
    vanishing.probe.bufferSources >= completing.probe.bufferSources + 1,
    'the soft airy vanish sound should play when the bottle fades',
  );
  const afterFirstSettle = await desktop.evaluate(`(() => {
    const legend = document.querySelector('#virtue-legend [data-virtue="${FIRST_COMPLETION.virtueId}"]');
    return {
      bottles: document.querySelectorAll('button[data-bottle]').length,
      numbers: [...document.querySelectorAll('.bottle-number')].map((number) => number.textContent.trim()),
      litSwatches: document.querySelectorAll('#virtue-legend .is-lit').length,
      newSwatch: legend?.querySelectorAll('.legend__swatch.is-new').length ?? 0,
      label: legend?.getAttribute('aria-label'),
      focusedBottle: document.activeElement?.dataset?.bottle ?? null,
      message: document.querySelector('#shelf-message').textContent,
    };
  })()`);
  assert.equal(afterFirstSettle.bottles, FIRST_BLOOM_BOTTLES - 1, 'the completed bottle should be gone from the shelf');
  assert.deepEqual(
    afterFirstSettle.numbers,
    Array.from({ length: FIRST_BLOOM_BOTTLES - 1 }, (_, index) => String(index + 1)),
    'remaining bottles should be numbered cleanly',
  );
  assert.equal(afterFirstSettle.litSwatches, 1, 'only the completed virtue should be lit');
  assert.equal(afterFirstSettle.newSwatch, 1, 'the newly lit swatch should animate');
  assert.equal(afterFirstSettle.label, `${FIRST_COMPLETION_VIRTUE.name}, settled`);
  assert.equal(
    afterFirstSettle.focusedBottle,
    String(FIRST_BLOOM_FOCUS_AFTER_SETTLE),
    'focus should move to the next bottle after a settled one disappears',
  );
  assert.equal(
    afterFirstSettle.message,
    `${FIRST_COMPLETION_VIRTUE.name} is settled. Its legend is now lit.`,
  );
  await desktop.screenshot('desktop-legend-lit.png', 160);

  await solveWithPointer(desktop, 'click', FIRST_COMPLETION.moveIndex);
  assert.equal(await desktop.text('#result-title'), 'A quiet triumph.');
  assert.match(
    await desktop.text('#result-copy'),
    new RegExp(`${SOLUTION.length} pours`),
  );
  assert.equal(await desktop.text('#result-primary'), 'Next blend');
  assert.equal(await desktop.text('#result-secondary'), 'Blend again');
  assert.equal(await desktop.text('#result-tertiary'), 'Choose a blend');
  const afterWinSave = await readSave(desktop);
  assert.deepEqual(afterWinSave.completed, [1]);
  const solvedLegend = await desktop.evaluate(`(() => ({
    bottles: document.querySelectorAll('button[data-bottle]').length,
    emptyBottles: [...document.querySelectorAll('button[data-bottle]')].filter((button) => !button.querySelector('.liquid-layer')).length,
    items: document.querySelectorAll('#virtue-legend .legend__item').length,
    lit: document.querySelectorAll('#virtue-legend .is-lit').length,
    complete: document.querySelectorAll('#virtue-legend .legend__item.is-complete').length,
    states: [...document.querySelectorAll('#virtue-legend .legend__item')].map((item) => item.dataset.lit),
  }))()`);
  assert.equal(solvedLegend.bottles, 1, 'only the one unused empty bottle should remain');
  assert.equal(solvedLegend.emptyBottles, 1, 'the bottle left on the shelf should be empty');
  assert.equal(solvedLegend.items, 3);
  assert.equal(solvedLegend.lit, 3, 'all three legends should be lit');
  assert.equal(solvedLegend.complete, 3);
  assert.deepEqual(solvedLegend.states, ['1', '1', '1']);
  await delay(350);
  await desktop.screenshot('desktop-win.png', 0);

  await desktop.clickSelector('#result-primary');
  await desktop.waitFor(
    'document.querySelector("#level-title").textContent === "Morning Dew"',
    { label: 'next blend opens after a win' },
  );
  assert.equal(await desktop.text('#level-eyebrow'), 'Blend 02 of 40 · Gentle');
  assert.equal(
    await desktop.evaluate('document.querySelectorAll("button[data-bottle]").length'),
    LEVELS[1].bottles.length,
  );
  assert.equal((await readSave(desktop)).lastLevelId, 2);
  assert.equal(await desktop.text('#move-count'), '0');
  assert.equal(
    await desktop.evaluate('document.querySelectorAll("#virtue-legend .is-lit").length'),
    0,
    'a new blend should begin with every legend unlit again',
  );

  // Reload: progress, tutorial-seen and last blend persist.
  await desktop.navigate(staticServer.url);
  assert.equal(await desktop.text('#level-title'), 'Morning Dew');
  assert.equal(await desktop.evaluate('document.querySelector("#help-dialog").open'), false);
  assert.deepEqual((await readSave(desktop)).completed, [1]);
  assert.equal((await readSave(desktop)).settings.sound, true);
  assert.equal(await desktop.evaluate('document.querySelectorAll("#virtue-legend .is-lit").length'), 0);

  // The header Help button reopens the short rule card anytime, in place.
  await desktop.clickSelector('#help-btn');
  await desktop.waitFor('document.querySelector("#help-dialog").open', {
    label: 'header Help opens the rules',
  });
  assert.equal(await desktop.text('#help-title'), 'How to play');
  assert.equal(await desktop.text('#help-primary'), 'Close');
  assert.equal(
    await desktop.evaluate('document.querySelectorAll(".help-rule").length'),
    3,
    'the help page should stay brief',
  );
  await desktop.screenshot('desktop-help.png', 150);
  await desktop.clickSelector('#help-primary');
  await desktop.waitFor('!document.querySelector("#help-dialog").open', {
    label: 'help closed from the header',
  });
  assert.equal(
    await desktop.text('#level-title'),
    'Morning Dew',
    'opening help should not change the blend',
  );
  assert.equal(await desktop.text('#move-count'), '0');

  // Level picker: sequential unlocking and completion state.
  await desktop.clickSelector('#levels-btn');
  await desktop.waitFor('document.querySelector("#levels-dialog").open', {
    label: 'blend picker open',
  });
  const picker = await desktop.evaluate(`(() => {
    const dialog = document.querySelector('#levels-dialog');
    const cards = [...dialog.querySelectorAll('.level-card')];
    return {
      count: cards.length,
      enabled: cards.filter((card) => !card.disabled).length,
      first: { complete: cards[0].classList.contains('is-complete'), disabled: cards[0].disabled },
      second: { current: cards[1].classList.contains('is-current'), disabled: cards[1].disabled },
      thirdDisabled: cards[2].disabled,
      lastDisabled: cards[39].disabled,
      progress: document.querySelector('#levels-progress').textContent,
      note: document.querySelector('#levels-note').textContent,
      unlockChecked: document.querySelector('#levels-unlock').checked,
      settingUnlockChecked: document.querySelector('#setting-unlock').checked,
      activeIndex: document.activeElement?.dataset?.levelIndex ?? null,
      fits: dialog.getBoundingClientRect().height <= window.innerHeight,
    };
  })()`);
  assert.equal(picker.count, 40);
  assert.equal(picker.enabled, 2);
  assert.equal(picker.first.complete, true);
  assert.equal(picker.first.disabled, false);
  assert.equal(picker.second.current, true);
  assert.equal(picker.second.disabled, false);
  assert.equal(picker.thirdDisabled, true);
  assert.equal(picker.lastDisabled, true);
  assert.equal(picker.progress, '1 of 40 blends settled.');
  assert.equal(picker.note, 'Finish a blend to open the next one.');
  assert.equal(picker.unlockChecked, false);
  assert.equal(picker.settingUnlockChecked, false);
  assert.equal(picker.activeIndex, '1', 'picker should focus the current blend');
  assert.equal(picker.fits, true, 'desktop picker should fit inside the viewport');
  await desktop.screenshot('desktop-levels.png', 150);

  // The picker itself can open all blends, and stays in sync with Pause.
  await desktop.clickSelector('#levels-unlock');
  await desktop.waitFor(
    `document.querySelector('#levels-unlock').checked &&
      document.querySelector('#setting-unlock').checked &&
      document.querySelectorAll('.level-card:not(:disabled)').length === 40`,
    { label: 'picker unlock-all switch raises the gate' },
  );
  const pickerUnlocked = await desktop.evaluate(`(() => ({
    enabled: document.querySelectorAll('.level-card:not(:disabled)').length,
    note: document.querySelector('#levels-note').textContent,
    active: document.activeElement?.id ?? null,
    live: document.querySelector('#live-status').textContent,
  }))()`);
  assert.equal(pickerUnlocked.enabled, 40);
  assert.equal(pickerUnlocked.note, 'Unlock all blends is on. Every path is open.');
  assert.equal(pickerUnlocked.active, 'levels-unlock', 'the switch should keep focus while the grid refreshes');
  assert.match(pickerUnlocked.live, /All blends are unlocked/);
  assert.equal((await readSave(desktop)).settings.unlockAll, true);

  await desktop.clickSelector('#levels-unlock');
  await desktop.waitFor(
    `!document.querySelector('#levels-unlock').checked &&
      !document.querySelector('#setting-unlock').checked &&
      document.querySelectorAll('.level-card:not(:disabled)').length === 2`,
    { label: 'picker unlock-all switch closes the gate again' },
  );
  assert.equal(await desktop.text('#levels-note'), 'Finish a blend to open the next one.');
  assert.equal((await readSave(desktop)).settings.unlockAll, false);
  assert.match(await desktop.text('#live-status'), /Blends now open as you finish them/);

  await desktop.clickSelector('#levels-close');
  await desktop.waitFor('!document.querySelector("#levels-dialog").open', {
    label: 'blend picker closed',
  });

  // Pause and settings.
  await desktop.clickSelector('#pause-btn');
  await desktop.waitFor('document.querySelector("#pause-dialog").open', {
    label: 'pause dialog open',
  });
  assert.equal(await desktop.text('#pause-title'), 'Nothing is ticking.');
  assert.equal(await desktop.evaluate('document.querySelector("#setting-sound").checked'), true);
  assert.equal(await desktop.evaluate('document.querySelector("#setting-break").value'), '10');
  assert.equal(await desktop.evaluate('document.querySelector("#setting-unlock").checked'), false);
  await desktop.screenshot('desktop-pause.png', 300);

  // Options popup: defaults, live unlimited switches, and disabled refresh rows.
  await desktop.clickSelector('#pause-options-btn');
  await desktop.waitFor('document.querySelector("#options-dialog").open', {
    label: 'options opened from pause',
  });
  const optionDefaults = await desktop.evaluate(`(() => ({
    title: document.querySelector('#options-title').textContent,
    unlimitedUndo: document.querySelector('#setting-unlimited-undo').checked,
    undoRefresh: document.querySelector('#setting-undo-refresh').value,
    undoRefreshDisabled: document.querySelector('#setting-undo-refresh').disabled,
    unlimitedNudge: document.querySelector('#setting-unlimited-nudge').checked,
    nudgeRefresh: document.querySelector('#setting-nudge-refresh').value,
    nudgeRefreshDisabled: document.querySelector('#setting-nudge-refresh').disabled,
  }))()`);
  assert.equal(optionDefaults.title, 'Options');
  assert.equal(optionDefaults.unlimitedUndo, false, 'unlimited undo is off by default');
  assert.equal(optionDefaults.unlimitedNudge, false, 'unlimited nudge is off by default');
  assert.equal(optionDefaults.undoRefresh, '60', 'undo refresh defaults to 60 seconds');
  assert.equal(optionDefaults.nudgeRefresh, '60', 'nudge refresh defaults to 60 seconds');
  assert.equal(optionDefaults.undoRefreshDisabled, false);
  assert.equal(optionDefaults.nudgeRefreshDisabled, false);
  await desktop.screenshot('desktop-options.png', 250);

  await desktop.clickSelector('#setting-unlimited-undo');
  await desktop.waitFor(
    `document.querySelector('#setting-unlimited-undo').checked &&
      document.querySelector('#setting-undo-refresh').disabled &&
      document.querySelector('#undo-refresh-row').classList.contains('is-disabled') &&
      document.querySelector('#undo-count').textContent === '∞' &&
      document.querySelector('#undo-btn').getAttribute('aria-label') === 'Undo, unlimited'`,
    { label: 'unlimited undo disables its refresh and updates the shelf' },
  );
  assert.equal((await readSave(desktop)).settings.unlimitedUndo, true);
  await desktop.clickSelector('#setting-unlimited-undo');
  await desktop.waitFor(
    `!document.querySelector('#setting-unlimited-undo').checked &&
      !document.querySelector('#setting-undo-refresh').disabled &&
      document.querySelector('#undo-count').textContent === '1' &&
      document.querySelector('#undo-btn').getAttribute('aria-label') === 'Undo, 1 use left'`,
    { label: 'unlimited undo switches off cleanly' },
  );
  assert.equal((await readSave(desktop)).settings.unlimitedUndo, false);

  await desktop.evaluate(`(() => {
    const select = document.querySelector('#setting-undo-refresh');
    select.value = '30';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await desktop.waitFor(
    'document.querySelector("#setting-undo-refresh").value === "30"',
    { label: 'undo refresh changed to 30 seconds' },
  );
  assert.equal((await readSave(desktop)).settings.undoRefreshSeconds, 30);

  await desktop.clickSelector('#setting-unlimited-nudge');
  await desktop.waitFor(
    `document.querySelector('#setting-unlimited-nudge').checked &&
      document.querySelector('#setting-nudge-refresh').disabled &&
      document.querySelector('#nudge-refresh-row').classList.contains('is-disabled') &&
      document.querySelector('#nudge-count').textContent === '∞' &&
      document.querySelector('#hint-btn').getAttribute('aria-label') === 'Nudge, unlimited'`,
    { label: 'unlimited nudge disables its refresh and updates the shelf' },
  );
  assert.equal((await readSave(desktop)).settings.unlimitedNudge, true);
  await desktop.clickSelector('#setting-unlimited-nudge');
  await desktop.waitFor(
    `!document.querySelector('#setting-unlimited-nudge').checked &&
      !document.querySelector('#setting-nudge-refresh').disabled &&
      document.querySelector('#nudge-count').textContent === '1' &&
      document.querySelector('#hint-btn').getAttribute('aria-label') === 'Nudge, 1 use left'`,
    { label: 'unlimited nudge switches off cleanly' },
  );
  assert.equal((await readSave(desktop)).settings.unlimitedNudge, false);

  await desktop.evaluate(`(() => {
    const select = document.querySelector('#setting-nudge-refresh');
    select.value = '10';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await desktop.waitFor(
    'document.querySelector("#setting-nudge-refresh").value === "10"',
    { label: 'nudge refresh changed to 10 seconds' },
  );
  assert.equal((await readSave(desktop)).settings.nudgeRefreshSeconds, 10);

  await desktop.clickSelector('#options-done');
  await desktop.waitFor('!document.querySelector("#options-dialog").open', {
    label: 'options closed back to pause',
  });
  assert.equal(
    await desktop.evaluate('document.querySelector("#pause-dialog").open'),
    true,
    'closing options should return to the pause dialog',
  );

  await desktop.clickSelector('#setting-sound');
  await desktop.waitFor(
    'document.querySelector("#setting-sound").checked === false && document.querySelector("#sound-btn").getAttribute("aria-pressed") === "false"',
    { label: 'settings sound switch mutes header button' },
  );
  assert.equal((await readSave(desktop)).settings.sound, false);
  await desktop.clickSelector('#setting-sound');
  await desktop.waitFor(
    'document.querySelector("#setting-sound").checked === true && document.querySelector("#sound-btn").getAttribute("aria-pressed") === "true"',
    { label: 'settings sound switch restores header button' },
  );

  await desktop.clickSelector('#pause-help-btn');
  await desktop.waitFor('document.querySelector("#help-dialog").open', {
    label: 'help opened from pause',
  });
  assert.equal(await desktop.text('#help-primary'), 'Close');
  await desktop.clickSelector('#help-primary');
  await desktop.waitFor('!document.querySelector("#help-dialog").open', {
    label: 'help closed back to pause',
  });
  assert.equal(await desktop.evaluate('document.querySelector("#pause-dialog").open'), true);

  await desktop.evaluate(`(() => {
    const select = document.querySelector('#setting-break');
    select.value = '5';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await desktop.waitFor(
    'document.querySelector("#setting-break").value === "5"',
    { label: 'break interval changed' },
  );
  assert.equal((await readSave(desktop)).settings.breakMinutes, 5);

  await desktop.clickSelector('#setting-unlock');
  await desktop.waitFor(
    'document.querySelector("#setting-unlock").checked === true',
    { label: 'unlock all switched on' },
  );
  assert.equal((await readSave(desktop)).settings.unlockAll, true);
  assert.match(await desktop.text('#live-status'), /All blends are unlocked/);

  await desktop.clickSelector('#pause-return');
  await desktop.waitFor('!document.querySelector("#pause-dialog").open', {
    label: 'pause dialog closed',
  });

  await desktop.clickSelector('#footer-options-btn');
  await desktop.waitFor('document.querySelector("#options-dialog").open', {
    label: 'options opened from the footer',
  });
  assert.equal(
    await desktop.evaluate('document.querySelector("#setting-undo-refresh").value'),
    '30',
    'options should retain the chosen undo refresh',
  );
  assert.equal(
    await desktop.evaluate('document.querySelector("#setting-nudge-refresh").value'),
    '10',
    'options should retain the chosen nudge refresh',
  );
  await desktop.clickSelector('#options-close');
  await desktop.waitFor('!document.querySelector("#options-dialog").open', {
    label: 'options closed from the footer',
  });

  // Unlock-all opens the full picker; choose the final eight-virtue blend.
  await desktop.clickSelector('#levels-btn');
  await desktop.waitFor('document.querySelector("#levels-dialog").open', {
    label: 'unlocked picker open',
  });
  assert.equal(
    await desktop.evaluate('[...document.querySelectorAll(".level-card")].filter((card) => !card.disabled).length'),
    40,
    'unlock-all should open every blend',
  );
  assert.equal(
    await desktop.text('#levels-note'),
    'Unlock all blends is on. Every path is open.',
  );
  assert.equal(
    await desktop.evaluate('document.querySelector("#levels-unlock").checked'),
    true,
    'the picker switch should reflect unlock-all enabled in Pause',
  );
  await desktop.clickSelector('button[data-level-index="39"]');
  await desktop.waitFor(
    'document.querySelector("#level-title").textContent === "Moonlit Gathering"',
    { label: 'final blend opens' },
  );
  assert.equal(await desktop.text('#level-eyebrow'), 'Blend 40 of 40 · Moonlit');
  assert.equal(
    await desktop.evaluate('document.querySelectorAll("button[data-bottle]").length'),
    LEVELS[39].bottles.length,
  );
  assert.equal(await desktop.evaluate('document.querySelectorAll("#virtue-legend .legend__item").length'), 8);
  assert.equal(
    await desktop.evaluate('document.querySelectorAll("#virtue-legend .is-lit").length'),
    0,
    'the final blend should also begin with every legend unlit',
  );
  const finalShape = await desktop.evaluate(`(() => {
    const rows = [...document.querySelectorAll('.shelf-row')].map((row) => row.querySelectorAll('button[data-bottle]').length);
    return { rows, horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth };
  })()`);
  assert.deepEqual(finalShape.rows, [5, 4], 'nine bottles should form two balanced rows');
  assert.equal(finalShape.horizontalOverflow, false);
  assert.equal((await readSave(desktop)).lastLevelId, 40);
  await desktop.screenshot('desktop-final-level.png', 250);

  // Keyboard shortcuts and keyboard bottle play.
  await desktop.pressKey('l', 'KeyL', 76, { text: 'l' });
  await desktop.waitFor('document.querySelector("#levels-dialog").open', {
    label: 'L opens blends',
  });
  await desktop.pressKey('Escape', 'Escape', 27);
  await desktop.waitFor('!document.querySelector("#levels-dialog").open', {
    label: 'Escape closes blends',
  });

  await desktop.pressKey('p', 'KeyP', 80, { text: 'p' });
  await desktop.waitFor('document.querySelector("#pause-dialog").open', {
    label: 'P opens pause',
  });
  await desktop.pressKey('Escape', 'Escape', 27);
  await desktop.waitFor('!document.querySelector("#pause-dialog").open', {
    label: 'Escape closes pause',
  });

  await desktop.pressKey('?', 'Slash', 191, { text: '?', modifiers: 8 });
  await desktop.waitFor('document.querySelector("#help-dialog").open', {
    label: '? opens help',
  });
  await desktop.pressKey('Escape', 'Escape', 27);
  await desktop.waitFor('!document.querySelector("#help-dialog").open', {
    label: 'Escape closes help',
  });

  await desktop.pressKey('m', 'KeyM', 77, { text: 'm' });
  await desktop.waitFor(
    'document.querySelector("#sound-btn").getAttribute("aria-pressed") === "false"',
    { label: 'M mutes sound' },
  );
  await desktop.pressKey('m', 'KeyM', 77, { text: 'm' });
  await desktop.waitFor(
    'document.querySelector("#sound-btn").getAttribute("aria-pressed") === "true"',
    { label: 'M unmutes sound' },
  );

  await desktop.evaluate('document.querySelector("button[data-bottle=\\"0\\"]").focus()');
  await desktop.pressKey('Enter', 'Enter', 13, { text: '\r' });
  await desktop.waitFor(
    'document.querySelector("button[data-bottle=\\"0\\"]").classList.contains("is-selected")',
    { label: 'keyboard Enter lifts bottle one' },
  );
  await desktop.pressKey('ArrowRight', 'ArrowRight', 39);
  assert.equal(
    await desktop.evaluate('document.activeElement?.dataset?.bottle ?? null'),
    '1',
    'ArrowRight should move to the next bottle',
  );
  await desktop.pressKey(' ', 'Space', 32, { text: ' ' });
  await desktop.waitFor(
    'document.querySelector("#move-count").textContent !== "0" || document.querySelector("button[data-bottle=\\"1\\"]").classList.contains("is-selected")',
    { label: 'keyboard Space selects or pours' },
  );
  await desktop.pressKey('r', 'KeyR', 82, { text: 'r' });
  await desktop.waitFor(
    'document.querySelector("#move-count").textContent === "0" && document.querySelectorAll(".bottle-btn.is-selected").length === 0',
    { label: 'R restarts the blend' },
  );

  await desktop.pressKey('h', 'KeyH', 72, { text: 'h' });
  await desktop.waitFor(
    'document.querySelectorAll(".bottle-btn.is-hint-from").length === 1 && document.querySelectorAll(".bottle-btn.is-hint-to").length === 1',
    { timeout: 8000, label: 'H highlights a nudge' },
  );
  assert.match(await desktop.text('#shelf-message'), /A small nudge/);
  await desktop.pressKey('r', 'KeyR', 82, { text: 'r' });
  await desktop.waitFor(
    'document.querySelectorAll(".bottle-btn.is-hint-from, .bottle-btn.is-hint-to").length === 0',
    { label: 'restart clears the nudge highlights' },
  );

  // Reset progress keeps settings and tutorial state.
  await desktop.clickSelector('#pause-btn');
  await desktop.waitFor('document.querySelector("#pause-dialog").open', {
    label: 'pause open for reset',
  });
  await desktop.clickSelector('#clear-progress-btn');
  await desktop.waitFor('document.querySelector("#reset-dialog").open', {
    label: 'reset confirmation open',
  });
  await desktop.clickSelector('#reset-cancel');
  await desktop.waitFor('!document.querySelector("#reset-dialog").open', {
    label: 'reset cancelled',
  });
  assert.equal(await desktop.evaluate('document.querySelector("#pause-dialog").open'), true);
  assert.deepEqual((await readSave(desktop)).completed, [1]);

  await desktop.clickSelector('#clear-progress-btn');
  await desktop.waitFor('document.querySelector("#reset-dialog").open', {
    label: 'reset confirmation open again',
  });
  await desktop.clickSelector('#reset-confirm');
  await desktop.waitFor(
    'document.querySelector("#level-title").textContent === "First Bloom" && !document.querySelector("#pause-dialog").open && !document.querySelector("#reset-dialog").open',
    { label: 'progress reset returns to First Bloom' },
  );
  const resetSave = await readSave(desktop);
  assert.deepEqual(resetSave.completed, []);
  assert.equal(resetSave.lastLevelId, 1);
  assert.equal(resetSave.tutorialSeen, true);
  assert.equal(resetSave.settings.unlockAll, true, 'reset should keep unlock-all');
  assert.equal(resetSave.settings.breakMinutes, 5, 'reset should keep the break setting');
  assert.equal(resetSave.settings.sound, true, 'reset should keep sound');
  assert.equal(resetSave.settings.undoRefreshSeconds, 30, 'reset should keep undo refresh');
  assert.equal(resetSave.settings.nudgeRefreshSeconds, 10, 'reset should keep nudge refresh');

  assert.ok(
    desktop.requests.some(
      (url) => url === `${staticServer.url}/assets/audio/pour-water.mp3`,
    ),
    'the desktop page should load the bundled pour recording',
  );
  assertLocalRequests(desktop, staticServer.url, 'desktop page');
  assert.deepEqual(desktop.pageErrors, [], 'desktop page has no console errors');
  await desktop.close();
  console.log(
    '  ✓ desktop 1440×900 — tutorial, pour, sound toggle, unlock-all, picker, pause, final blend, keyboard, reset',
  );

  // ============================================================
  // Phone 360 x 780: real touch input
  // ============================================================
  const phone = await openPage(client, {
    width: 360,
    height: 780,
    deviceScaleFactor: 2,
    mobile: true,
    touch: true,
    initScript: AUDIO_PROBE_SCRIPT,
  });
  await phone.navigate(staticServer.url);
  await phone.waitFor('document.querySelector("#help-dialog").open', {
    label: 'phone tutorial',
  });
  await phone.tapSelector('#help-primary');
  await phone.waitFor('!document.querySelector("#help-dialog").open', {
    label: 'phone tutorial dismissed',
  });
  await phone.waitFor(
    'document.querySelector("#level-title").textContent === "First Bloom"',
    { label: 'phone level ready' },
  );
  assert.equal(await phone.overflowsHorizontally(), false, '360px phone has no horizontal overflow');
  const phoneMetrics = await phone.evaluate(`(() => {
    const buttons = [...document.querySelectorAll('button[data-bottle]')].map((button) => {
      const rect = button.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    });
    return {
      innerWidth: window.innerWidth,
      buttons,
      rows: new Set([...document.querySelectorAll('button[data-bottle]')].map((button) => button.getBoundingClientRect().top)).size,
      topActions: [...document.querySelectorAll('.top-btn')].map((button) => {
        const rect = button.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      }),
    };
  })()`);
  assert.equal(phoneMetrics.innerWidth, 360);
  assert.equal(phoneMetrics.rows, 1, 'four bottles fit on one phone row at 360px');
  assert.ok(phoneMetrics.buttons.every((button) => button.width >= 44 && button.height >= 44));
  assert.ok(phoneMetrics.buttons.every((button) => button.width >= 64), 'phone bottles should be larger than before');
  assert.ok(phoneMetrics.topActions.every((button) => button.width >= 44 && button.height >= 44));
  await phone.screenshot('phone-start.png', 200);

  await solveWithPointer(phone, 'tap');
  const phoneAudio = await phone.evaluate('window.__audioProbe');
  const phoneSolved = await phone.evaluate(`(() => ({
    bottles: document.querySelectorAll('button[data-bottle]').length,
    emptyBottles: [...document.querySelectorAll('button[data-bottle]')].filter((button) => !button.querySelector('.liquid-layer')).length,
    legendItems: document.querySelectorAll('#virtue-legend .legend__item').length,
    litSwatches: document.querySelectorAll('#virtue-legend .is-lit').length,
    completeLegends: document.querySelectorAll('#virtue-legend .legend__item.is-complete').length,
    labels: [...document.querySelectorAll('#virtue-legend .legend__label')].map((label) => label.textContent),
  }))()`);
  assert.equal(phoneSolved.bottles, 1, 'one empty bottle should remain after the touch solve');
  assert.equal(phoneSolved.emptyBottles, 1, 'every completed bottle should disappear, leaving one empty');
  assert.equal(phoneSolved.legendItems, 3);
  assert.equal(phoneSolved.litSwatches, 3, 'all legends should be lit on touch after the send-offs');
  assert.equal(phoneSolved.completeLegends, 3);
  assert.deepEqual(phoneSolved.labels, ['Love', 'Courage', 'Kindness']);
  assert.ok(phoneAudio.contexts >= 1, 'touch play should have an AudioContext');
  assert.ok(
    phoneAudio.bufferSources >= SOLUTION.length + FIRST_BLOOM_COMPLETIONS.length,
    'every touch pour should play the bundled clip and each vanish should play its soft breath',
  );
  assert.ok(
    phoneAudio.oscillators >= FIRST_BLOOM_COMPLETIONS.length * 4,
    'each completed bottle should play the four-note completion chime',
  );
  assert.equal(await phone.text('#result-title'), 'A quiet triumph.');
  assert.equal(await phone.text('#result-primary'), 'Next blend');
  await delay(350);
  await phone.screenshot('phone-win.png', 0);
  await phone.tapSelector('#result-primary');
  await phone.waitFor(
    'document.querySelector("#level-title").textContent === "Morning Dew"',
    { label: 'phone next blend opens' },
  );
  assert.equal(
    await phone.evaluate('document.querySelectorAll("#virtue-legend .is-lit").length'),
    0,
    'the next phone blend should begin unlit',
  );

  await phone.tapSelector('#pause-btn');
  await phone.waitFor('document.querySelector("#pause-dialog").open', {
    label: 'phone pause open',
  });
  await phone.screenshot('phone-pause.png', 300);
  await phone.tapSelector('#setting-unlock');
  await phone.waitFor(
    'document.querySelector("#setting-unlock").checked === true',
    { label: 'phone unlock-all enabled' },
  );
  await phone.tapSelector('#pause-close');
  await phone.waitFor('!document.querySelector("#pause-dialog").open', {
    label: 'phone pause closed',
  });

  await phone.tapSelector('#levels-btn');
  await phone.waitFor('document.querySelector("#levels-dialog").open', {
    label: 'phone blend picker open',
  });
  assert.equal(await phone.evaluate('document.querySelectorAll(".level-card:not(:disabled)").length'), 40);
  assert.equal(
    await phone.evaluate('document.querySelector("#levels-unlock").checked'),
    true,
    'the phone picker switch should mirror unlock-all set in Pause',
  );
  await phone.screenshot('phone-levels.png', 250);
  await phone.tapSelector('button[data-level-index="39"]');
  await phone.waitFor(
    'document.querySelector("#level-title").textContent === "Moonlit Gathering"',
    { label: 'phone final blend opens' },
  );
  const phoneFinal = await phone.evaluate(`(() => ({
    rows: [...document.querySelectorAll('.shelf-row')].map((row) => row.querySelectorAll('button[data-bottle]').length),
    buttons: document.querySelectorAll('button[data-bottle]').length,
    legend: document.querySelectorAll('#virtue-legend .legend__item').length,
    legendLit: document.querySelectorAll('#virtue-legend .legend__item.is-lit, #virtue-legend .legend__swatch.is-lit').length,
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
  }))()`);
  assert.equal(phoneFinal.buttons, LEVELS[39].bottles.length);
  assert.equal(phoneFinal.legend, 8);
  assert.equal(phoneFinal.legendLit, 0);
  assert.deepEqual(phoneFinal.rows, [5, 4]);
  assert.equal(phoneFinal.horizontalOverflow, false);
  await phone.screenshot('phone-final-level.png', 250);
  assertLocalRequests(phone, staticServer.url, 'phone page');
  assert.deepEqual(phone.pageErrors, [], 'phone page has no console errors');
  await phone.close();
  console.log(
    '  ✓ phone 360×780 — touch tutorial, pour, next blend, unlock-all, picker, final blend',
  );

  // ============================================================
  // Narrow phone 320 x 640
  // ============================================================
  const narrow = await openPage(client, {
    width: 320,
    height: 640,
    deviceScaleFactor: 2,
    mobile: true,
    touch: true,
  });
  await narrow.navigate(staticServer.url);
  await narrow.waitFor('document.querySelector("#help-dialog").open', {
    label: '320 tutorial',
  });
  const narrowTutorialFits = await narrow.evaluate(`(() => {
    const rect = document.querySelector('#help-dialog').getBoundingClientRect();
    return rect.left >= 0 && rect.right <= window.innerWidth && rect.height <= window.innerHeight;
  })()`);
  assert.equal(narrowTutorialFits, true, '320px tutorial dialog should fit the viewport');
  await narrow.tapSelector('#help-primary');
  await narrow.waitFor('!document.querySelector("#help-dialog").open', {
    label: '320 tutorial dismissed',
  });
  await narrow.tapSelector('#help-btn');
  await narrow.waitFor('document.querySelector("#help-dialog").open', {
    label: '320 header Help opens the rules',
  });
  const narrowHelp = await narrow.evaluate(`(() => {
    const dialog = document.querySelector('#help-dialog');
    const rect = dialog.getBoundingClientRect();
    return {
      title: document.querySelector('#help-title').textContent,
      rules: dialog.querySelectorAll('.help-rule').length,
      fits: rect.left >= 0 && rect.right <= window.innerWidth && rect.top >= 0 && rect.bottom <= window.innerHeight,
      noHorizontalScroll: dialog.scrollWidth <= dialog.clientWidth,
    };
  })()`);
  assert.equal(narrowHelp.title, 'How to play');
  assert.equal(narrowHelp.rules, 3);
  assert.equal(narrowHelp.fits, true, '320px help should fit the viewport');
  assert.equal(narrowHelp.noHorizontalScroll, true, '320px help should not scroll sideways');
  await narrow.screenshot('phone-320-help.png', 150);
  await narrow.tapSelector('#help-primary');
  await narrow.waitFor('!document.querySelector("#help-dialog").open', {
    label: '320 header Help closed',
  });
  assert.equal(await narrow.overflowsHorizontally(), false, '320px phone has no horizontal overflow');
  assert.equal(
    await narrow.evaluate(`new Set([...document.querySelectorAll('button[data-bottle]')].map((button) => button.getBoundingClientRect().top)).size`),
    1,
    'four bottles fit on one row at 320px',
  );
  const narrowControls = await narrow.evaluate(`(() => ({
    top: [...document.querySelectorAll('.top-btn')].map((button) => { const rect = button.getBoundingClientRect(); return Math.min(rect.width, rect.height); }),
    actions: [...document.querySelectorAll('.actions .btn')].map((button) => { const rect = button.getBoundingClientRect(); return Math.min(rect.width, rect.height); }),
    bottles: [...document.querySelectorAll('button[data-bottle]')].map((button) => button.getBoundingClientRect().width),
    header: (() => { const header = document.querySelector('.site-header'); return header.scrollWidth <= header.clientWidth; })(),
  }))()`);
  assert.ok(narrowControls.top.every((size) => size >= 44), '320 top controls stay at least 44px');
  assert.ok(narrowControls.actions.every((size) => size >= 44), '320 shelf controls stay at least 44px');
  assert.ok(narrowControls.bottles.every((width) => width >= 58), '320 bottles should use the extra space');
  assert.equal(narrowControls.header, true, '320 header should not overflow');
  await narrow.screenshot('phone-320.png', 200);

  await narrow.tapSelector('#levels-btn');
  await narrow.waitFor('document.querySelector("#levels-dialog").open', {
    label: '320 picker open',
  });
  await narrow.waitFor(
    `[...document.querySelector('#levels-dialog').getAnimations()].every((animation) => animation.playState === 'finished')`,
    { timeout: 2000, label: '320 picker opening animation to finish' },
  );
  const narrowPicker = await narrow.evaluate(`(() => {
    const dialog = document.querySelector('#levels-dialog');
    const rect = dialog.getBoundingClientRect();
    return {
      cards: dialog.querySelectorAll('.level-card').length,
      fitsWidth: rect.left >= 0 && rect.right <= window.innerWidth,
      noHorizontalScroll: dialog.scrollWidth <= dialog.clientWidth,
      columns: getComputedStyle(dialog.querySelector('.level-grid')).gridTemplateColumns.split(' ').length,
      unlockHeight: document.querySelector('#levels-unlock').getBoundingClientRect().height,
      unlockWidth: document.querySelector('#levels-unlock').getBoundingClientRect().width,
      unlockChecked: document.querySelector('#levels-unlock').checked,
    };
  })()`);
  assert.equal(narrowPicker.cards, 40);
  assert.equal(narrowPicker.fitsWidth, true);
  assert.equal(narrowPicker.noHorizontalScroll, true);
  assert.equal(narrowPicker.columns, 2, '320px picker should use two readable columns');
  assert.ok(
    narrowPicker.unlockHeight >= 44 && narrowPicker.unlockWidth >= 44,
    `the picker switch has a 44px target at 320px: ${JSON.stringify(narrowPicker)}`,
  );
  assert.equal(narrowPicker.unlockChecked, false);
  await narrow.screenshot('phone-320-levels.png', 200);
  await narrow.tapSelector('#levels-close');
  await narrow.waitFor('!document.querySelector("#levels-dialog").open', {
    label: '320 picker closed',
  });

  await narrow.tapSelector('#pause-btn');
  await narrow.waitFor('document.querySelector("#pause-dialog").open', {
    label: '320 pause open',
  });
  const narrowPauseFits = await narrow.evaluate(`(() => {
    const dialog = document.querySelector('#pause-dialog');
    const rect = dialog.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= window.innerWidth && dialog.scrollWidth <= dialog.clientWidth;
  })()`);
  assert.equal(narrowPauseFits, true, '320px pause dialog should fit horizontally');
  await narrow.screenshot('phone-320-pause.png', 250);

  await narrow.tapSelector('#pause-options-btn');
  await narrow.waitFor('document.querySelector("#options-dialog").open', {
    label: '320 options open',
  });
  const narrowOptions = await narrow.evaluate(`(() => {
    const dialog = document.querySelector('#options-dialog');
    const rect = dialog.getBoundingClientRect();
    return {
      title: document.querySelector('#options-title').textContent,
      fits: rect.left >= 0 && rect.right <= window.innerWidth &&
        rect.top >= 0 && rect.bottom <= window.innerHeight,
      noHorizontalScroll: dialog.scrollWidth <= dialog.clientWidth,
      columns: getComputedStyle(dialog.querySelector('.option-groups')).gridTemplateColumns.split(' ').length,
      undoRefresh: document.querySelector('#setting-undo-refresh').value,
      nudgeRefresh: document.querySelector('#setting-nudge-refresh').value,
    };
  })()`);
  assert.equal(narrowOptions.title, 'Options');
  assert.equal(narrowOptions.fits, true, '320px options should fit the viewport');
  assert.equal(narrowOptions.noHorizontalScroll, true, '320px options should not scroll sideways');
  assert.equal(narrowOptions.columns, 1, '320px options should use one readable column');
  assert.equal(narrowOptions.undoRefresh, '60');
  assert.equal(narrowOptions.nudgeRefresh, '60');
  await narrow.screenshot('phone-320-options.png', 200);
  await narrow.tapSelector('#options-done');
  await narrow.waitFor('!document.querySelector("#options-dialog").open', {
    label: '320 options closed',
  });
  assert.equal(
    await narrow.evaluate('document.querySelector("#pause-dialog").open'),
    true,
    'closing 320 options should return to pause',
  );

  await narrow.tapSelector('#setting-unlock');
  await narrow.waitFor(
    'document.querySelector("#setting-unlock").checked === true',
    { label: '320 unlock-all enabled' },
  );
  await narrow.tapSelector('#pause-close');
  await narrow.waitFor('!document.querySelector("#pause-dialog").open', {
    label: '320 pause closed',
  });

  await narrow.tapSelector('#levels-btn');
  await narrow.waitFor('document.querySelector("#levels-dialog").open', {
    label: '320 unlocked picker open',
  });
  assert.equal(await narrow.evaluate('document.querySelector("#levels-unlock").checked'), true);
  await narrow.tapSelector('button[data-level-index="39"]');
  await narrow.waitFor(
    'document.querySelector("#level-title").textContent === "Moonlit Gathering"',
    { label: '320 final blend opens' },
  );
  const narrowFinal = await narrow.evaluate(`(() => ({
    rows: [...document.querySelectorAll('.shelf-row')].map((row) => row.querySelectorAll('button[data-bottle]').length),
    buttons: document.querySelectorAll('button[data-bottle]').length,
    litSwatches: document.querySelectorAll('#virtue-legend .is-lit').length,
    undoCount: document.querySelector('#undo-count').textContent,
    nudgeCount: document.querySelector('#nudge-count').textContent,
    actionsFit: [...document.querySelectorAll('.actions .btn')].every((button) => button.scrollWidth <= button.clientWidth + 1),
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
  }))()`);
  assert.equal(narrowFinal.buttons, LEVELS[39].bottles.length);
  assert.equal(narrowFinal.litSwatches, 0, 'the final blend starts unlit at 320px too');
  assert.equal(narrowFinal.undoCount, '5');
  assert.equal(narrowFinal.nudgeCount, '3');
  assert.equal(narrowFinal.actionsFit, true, 'the count badges should fit inside the 320px action buttons');
  assert.deepEqual(narrowFinal.rows, [5, 4]);
  assert.equal(narrowFinal.horizontalOverflow, false);
  await narrow.screenshot('phone-320-final.png', 250);
  await narrow.scrollIntoView('.actions');
  await narrow.screenshot('phone-320-helpers.png', 150);

  // The current blends need one bottle per colour. Stress the shared-label
  // legend with a synthetic two-bottle-per-virtue blend on this narrow shelf.
  await narrow.evaluate(`(() => {
    const legend = document.querySelector('#virtue-legend');
    legend.innerHTML = ${JSON.stringify(MULTI_BOTTLE_LEGEND_MARKUP)};
    legend.classList.add('legend--dense');
  })()`);
  const sharedLegend = await narrow.evaluate(`(() => {
    const legend = document.querySelector('#virtue-legend');
    const love = legend.querySelector('[data-virtue="love"]');
    const kindness = legend.querySelector('[data-virtue="kindness"]');
    return {
      groups: legend.querySelectorAll('.legend__item').length,
      swatches: legend.querySelectorAll('.legend__swatch').length,
      loveSwatches: love?.querySelectorAll('.legend__swatch').length,
      loveLabels: love?.querySelectorAll('.legend__label').length,
      loveLabel: love?.querySelector('.legend__label')?.textContent,
      loveLit: love?.querySelectorAll('.legend__swatch.is-lit').length,
      loveAria: love?.getAttribute('aria-label'),
      kindnessLit: kindness?.querySelectorAll('.legend__swatch.is-lit').length,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  })()`);
  assert.equal(sharedLegend.groups, 8, 'eight colours should make eight legend entries');
  assert.equal(sharedLegend.swatches, 16, 'two bottles per colour should make two swatches each');
  assert.equal(sharedLegend.loveSwatches, 2);
  assert.equal(sharedLegend.loveLabels, 1, 'the colour name should appear once beside both swatches');
  assert.equal(sharedLegend.loveLabel, 'Love');
  assert.equal(sharedLegend.loveLit, 1, 'only the first Love bottle should be lit');
  assert.equal(sharedLegend.loveAria, 'Love, 1 of 2 bottles settled');
  assert.equal(sharedLegend.kindnessLit, 2, 'both Kindness swatches should light for two bottles');
  assert.equal(sharedLegend.horizontalOverflow, false, 'the shared-label legend should wrap without overflow');

  assertLocalRequests(narrow, staticServer.url, '320px page');
  assert.deepEqual(narrow.pageErrors, [], '320px page has no console errors');
  await narrow.close();
  console.log(
    '  ✓ phone 320×640 — tutorial, picker, pause, unlock-all, final two-row shelf, no overflow',
  );

  // ============================================================
  // Help budgets on a harder blend
  // ============================================================
  const helperPage = await openPage(client, {
    width: 1200,
    height: 800,
    initScript: `${AUDIO_PROBE_SCRIPT}\n${CONTROLLED_HELPER_CLOCK_SCRIPT}`,
  });
  await helperPage.navigate(staticServer.url);
  await helperPage.waitFor('document.querySelector("#help-dialog").open', {
    label: 'helper-page tutorial',
  });
  await helperPage.clickSelector('#help-primary');
  await helperPage.waitFor('!document.querySelector("#help-dialog").open', {
    label: 'helper-page tutorial dismissed',
  });
  await helperPage.clickSelector('#levels-btn');
  await helperPage.waitFor('document.querySelector("#levels-dialog").open', {
    label: 'helper picker open',
  });
  await helperPage.waitFor(
    `[...document.querySelector('#levels-dialog').getAnimations()].every((animation) => animation.playState === 'finished')`,
    { timeout: 2000, label: 'helper picker opening animation to finish' },
  );
  await helperPage.clickSelector('#levels-unlock');
  await helperPage.waitFor(
    'document.querySelectorAll(".level-card:not(:disabled)").length === 40',
    { label: 'all blends opened for the helper-level check' },
  );
  await helperPage.clickSelector(
    `button[data-level-index="${HELPER_LEVEL_INDEX}"]`,
  );
  await helperPage.waitFor(
    `document.querySelector('#level-title').textContent === ${JSON.stringify(HELPER_LEVEL.name)}`,
    { label: 'harder helper level opens' },
  );

  const advanceHelperClock = async (milliseconds) => {
    await helperPage.evaluate(`window.__advanceHelperClock(${milliseconds})`);
  };

  const helperOpening = await helperPage.evaluate(`(() => ({
    undoCount: document.querySelector('#undo-count').textContent,
    nudgeCount: document.querySelector('#nudge-count').textContent,
    undoCountHidden: document.querySelector('#undo-count').hidden,
    nudgeCountHidden: document.querySelector('#nudge-count').hidden,
    undoDisabled: document.querySelector('#undo-btn').disabled,
    nudgeDisabled: document.querySelector('#hint-btn').disabled,
    undoLabel: document.querySelector('#undo-btn').getAttribute('aria-label'),
    nudgeLabel: document.querySelector('#hint-btn').getAttribute('aria-label'),
    undoRingActive: document.querySelector('#undo-ring').classList.contains('is-active'),
    nudgeRingActive: document.querySelector('#nudge-ring').classList.contains('is-active'),
    message: document.querySelector('#shelf-message').textContent,
  }))()`);
  assert.equal(helperOpening.undoCount, '2');
  assert.equal(helperOpening.nudgeCount, '1');
  assert.equal(helperOpening.undoCountHidden, false);
  assert.equal(helperOpening.nudgeCountHidden, false);
  assert.equal(helperOpening.undoDisabled, true, 'undo waits for a pour to undo');
  assert.equal(helperOpening.nudgeDisabled, false, 'the nudge begins ready');
  assert.equal(helperOpening.undoLabel, 'Undo, 2 uses left');
  assert.equal(helperOpening.nudgeLabel, 'Nudge, 1 use left');
  assert.equal(helperOpening.undoRingActive, false);
  assert.equal(helperOpening.nudgeRingActive, false);
  assert.equal(
    helperOpening.message,
    'Choose a bottle to lift. You have 2 undos and 1 nudge for this blend.',
  );

  // Spend the starting nudge; then check full → half → refilled at zero.
  await helperPage.clickSelector('#hint-btn');
  await helperPage.waitFor(
    `document.querySelectorAll('.bottle-btn.is-hint-from').length === 1 &&
      document.querySelectorAll('.bottle-btn.is-hint-to').length === 1 &&
      document.querySelector('#nudge-count').textContent === '0' &&
      document.querySelector('#nudge-ring').classList.contains('is-active') &&
      document.querySelector('#hint-btn').classList.contains('is-recharging')`,
    { timeout: 8000, label: 'the first nudge spends its use and starts a ring' },
  );
  const nudgeSpent = await helperPage.evaluate(`(() => {
    const icon = document.querySelector('#hint-btn .btn__icon');
    const ring = document.querySelector('#nudge-ring');
    const iconRect = icon.getBoundingClientRect();
    const ringRect = ring.getBoundingClientRect();
    return {
      nudgeCount: document.querySelector('#nudge-count').textContent,
      nudgeDisabled: document.querySelector('#hint-btn').disabled,
      nudgeLabel: document.querySelector('#hint-btn').getAttribute('aria-label'),
      undoCount: document.querySelector('#undo-count').textContent,
      undoRingActive: document.querySelector('#undo-ring').classList.contains('is-active'),
      message: document.querySelector('#shelf-message').textContent,
      ringOffset: Number(document.querySelector('#nudge-ring-value').style.strokeDashoffset),
      ringWidth: ringRect.width,
      ringHeight: ringRect.height,
      ringCenterOffX: Math.abs((ringRect.left + ringRect.width / 2) - (iconRect.left + iconRect.width / 2)),
      ringCenterOffY: Math.abs((ringRect.top + ringRect.height / 2) - (iconRect.top + iconRect.height / 2)),
    };
  })()`);
  assert.equal(nudgeSpent.nudgeCount, '0');
  assert.equal(nudgeSpent.nudgeDisabled, true);
  assert.equal(nudgeSpent.nudgeLabel, 'Nudge, recharging. One use returns in 60 seconds.');
  assert.equal(nudgeSpent.undoCount, '2', 'a nudge should not consume undo');
  assert.equal(nudgeSpent.undoRingActive, false, 'undo is not empty, so it gets no ring');
  assert.ok(nudgeSpent.ringOffset < 0.5, 'the countdown starts with a full circle');
  assert.ok(nudgeSpent.ringWidth >= 26 && nudgeSpent.ringHeight >= 26);
  assert.ok(nudgeSpent.ringCenterOffX < 0.75 && nudgeSpent.ringCenterOffY < 0.75, 'the ring should surround the nudge icon');
  assert.match(nudgeSpent.message, /A small nudge/);
  assert.match(nudgeSpent.message, /A new nudge is recharging and will return in one minute/);

  await helperPage.pressKey('h', 'KeyH', 72, { text: 'h' });
  await helperPage.waitFor(
    `document.querySelector('#shelf-message').textContent === 'No nudges left. One is recharging and will return in 60 seconds.'`,
    { timeout: 2000, label: 'spent nudge shortcut explains the recharge' },
  );
  await advanceHelperClock(30_000);
  await helperPage.waitFor(
    `Number(document.querySelector('#nudge-ring-value').style.strokeDashoffset) === 50 &&
      document.querySelector('#hint-btn').getAttribute('aria-label') === 'Nudge, recharging. One use returns in 30 seconds.'`,
    { timeout: 2500, label: 'nudge ring to reach half at 30 seconds' },
  );
  const halfNudgeRing = await helperPage.evaluate(
    `Number(document.querySelector('#nudge-ring-value').style.strokeDashoffset)`,
  );
  assert.equal(halfNudgeRing, 50, 'thirty seconds should leave half a ring');
  await delay(260);
  await helperPage.scrollIntoView('.actions');
  await helperPage.screenshot('desktop-helpers.png', 80);

  await advanceHelperClock(30_000);
  await helperPage.waitFor(
    `document.querySelector('#nudge-count').textContent === '1' &&
      !document.querySelector('#nudge-ring').classList.contains('is-active') &&
      !document.querySelector('#hint-btn').disabled &&
      !document.querySelector('#hint-btn').classList.contains('is-recharging')`,
    { timeout: 2500, label: 'nudge to return after a full empty minute' },
  );
  assert.equal(
    await helperPage.evaluate('document.querySelector("#hint-btn").getAttribute("aria-label")'),
    'Nudge, 1 use left',
  );
  assert.equal(await helperPage.text('#live-status'), 'A nudge is ready again.');

  // A quota at one does not keep climbing while it is left alone.
  await advanceHelperClock(60_000);
  await delay(300);
  assert.equal(await helperPage.text('#nudge-count'), '1');
  assert.equal(
    await helperPage.evaluate('document.querySelector("#nudge-ring").classList.contains("is-active")'),
    false,
  );
  assert.equal(await helperPage.text('#undo-count'), '2', 'other quota is unchanged');

  // Spend the restored nudge; the ring restarts and the next minute repeats.
  await helperPage.clickSelector('#hint-btn');
  await helperPage.waitFor(
    `document.querySelectorAll('.bottle-btn.is-hint-from').length === 1 &&
      document.querySelectorAll('.bottle-btn.is-hint-to').length === 1 &&
      document.querySelector('#nudge-count').textContent === '0' &&
      document.querySelector('#nudge-ring').classList.contains('is-active') &&
      document.querySelector('#hint-btn').classList.contains('is-recharging')`,
    { timeout: 8000, label: 'nudge spends the restored use and restarts the ring' },
  );
  const nudgeSpentAgain = await helperPage.evaluate(`(() => ({
    nudgeCount: document.querySelector('#nudge-count').textContent,
    nudgeDisabled: document.querySelector('#hint-btn').disabled,
    nudgeLabel: document.querySelector('#hint-btn').getAttribute('aria-label'),
    undoCount: document.querySelector('#undo-count').textContent,
    undoRingActive: document.querySelector('#undo-ring').classList.contains('is-active'),
    message: document.querySelector('#shelf-message').textContent,
    ringOffset: Number(document.querySelector('#nudge-ring-value').style.strokeDashoffset),
  }))()`);
  assert.equal(nudgeSpentAgain.nudgeCount, '0');
  assert.equal(nudgeSpentAgain.nudgeDisabled, true);
  assert.equal(nudgeSpentAgain.nudgeLabel, 'Nudge, recharging. One use returns in 60 seconds.');
  assert.equal(nudgeSpentAgain.undoCount, '2', 'a nudge should not consume undo');
  assert.equal(nudgeSpentAgain.undoRingActive, false, 'undo is not empty, so it gets no ring');
  assert.ok(nudgeSpentAgain.ringOffset < 0.5, 'the new countdown starts full again');
  assert.match(nudgeSpentAgain.message, /A small nudge/);
  assert.match(nudgeSpentAgain.message, /A new nudge is recharging and will return in one minute/);

  await helperPage.pressKey('h', 'KeyH', 72, { text: 'h' });
  await helperPage.waitFor(
    `document.querySelector('#shelf-message').textContent === 'No nudges left. One is recharging and will return in 60 seconds.'`,
    { timeout: 2000, label: 'spent nudge shortcut explains the recharge' },
  );
  assert.equal(await helperPage.text('#nudge-count'), '0');

  await advanceHelperClock(60_000);
  await helperPage.waitFor(
    `document.querySelector('#nudge-count').textContent === '1' &&
      !document.querySelector('#hint-btn').disabled &&
      !document.querySelector('#nudge-ring').classList.contains('is-active')`,
    { timeout: 2500, label: 'second nudge cycle to complete' },
  );
  assert.equal(await helperPage.text('#live-status'), 'A nudge is ready again.');

  // Undo begins at two; only the last use starts the recharge ring.
  await playSolutionMove(helperPage, HELPER_SOLUTION[0], 1, 'click');
  await waitForTurnToSettle(helperPage, HELPER_SOLUTION[1], 1, 'click');
  assert.equal(
    await helperPage.evaluate('document.querySelector("#undo-btn").disabled'),
    false,
    'undo becomes available once there is a pour and a remaining use',
  );
  await helperPage.clickSelector('#undo-btn');
  await helperPage.waitFor(
    `document.querySelector('#move-count').textContent === '0' &&
      document.querySelector('#undo-count').textContent === '1' &&
      !document.querySelector('#undo-ring').classList.contains('is-active') &&
      document.querySelector('#undo-btn').getAttribute('aria-label') === 'Undo, 1 use left'`,
    { label: 'the first undo leaves one use and no ring' },
  );
  assert.equal(
    await helperPage.text('#shelf-message'),
    'Last pour undone. 1 undo left.',
  );
  await helperPage.pressKey('u', 'KeyU', 85, { text: 'u' });
  await helperPage.waitFor(
    `document.querySelector('#shelf-message').textContent === 'There is nothing to undo yet.'`,
    { timeout: 2000, label: 'undo with nothing to rewind explains itself' },
  );
  assert.equal(await helperPage.text('#undo-count'), '1');

  await playSolutionMove(helperPage, HELPER_SOLUTION[0], 1, 'click');
  await waitForTurnToSettle(helperPage, HELPER_SOLUTION[1], 1, 'click');
  await helperPage.clickSelector('#undo-btn');
  await helperPage.waitFor(
    `document.querySelector('#move-count').textContent === '0' &&
      document.querySelector('#undo-count').textContent === '0' &&
      document.querySelector('#undo-ring').classList.contains('is-active') &&
      document.querySelector('#undo-btn').classList.contains('is-recharging')`,
    { label: 'undo spends its last use and starts a ring' },
  );
  const undoSpent = await helperPage.evaluate(`(() => ({
    undoCount: document.querySelector('#undo-count').textContent,
    undoDisabled: document.querySelector('#undo-btn').disabled,
    undoLabel: document.querySelector('#undo-btn').getAttribute('aria-label'),
    message: document.querySelector('#shelf-message').textContent,
    nudgeCount: document.querySelector('#nudge-count').textContent,
    nudgeRingActive: document.querySelector('#nudge-ring').classList.contains('is-active'),
  }))()`);
  assert.equal(undoSpent.undoCount, '0');
  assert.equal(undoSpent.undoDisabled, true);
  assert.equal(undoSpent.undoLabel, 'Undo, recharging. One use returns in 60 seconds.');
  assert.equal(undoSpent.message, 'Last pour undone. No undos left; one is recharging.');
  assert.equal(undoSpent.nudgeCount, '1', 'undo should not consume nudge');
  assert.equal(undoSpent.nudgeRingActive, false, 'a nudge above zero gets no ring');

  await helperPage.pressKey('u', 'KeyU', 85, { text: 'u' });
  await helperPage.waitFor(
    `document.querySelector('#shelf-message').textContent === 'No undos left. One is recharging and will return in 60 seconds.'`,
    { label: 'spent undo shortcut explains the recharge' },
  );
  assert.equal(await helperPage.text('#move-count'), '0');
  assert.equal(await helperPage.text('#undo-count'), '0');

  await advanceHelperClock(30_000);
  await helperPage.waitFor(
    `Number(document.querySelector('#undo-ring-value').style.strokeDashoffset) === 50 &&
      document.querySelector('#undo-btn').getAttribute('aria-label') === 'Undo, recharging. One use returns in 30 seconds.'`,
    { timeout: 2500, label: 'undo ring to reach half at 30 seconds' },
  );
  await advanceHelperClock(30_000);
  await helperPage.waitFor(
    `document.querySelector('#undo-count').textContent === '1' &&
      !document.querySelector('#undo-ring').classList.contains('is-active') &&
      !document.querySelector('#undo-btn.is-recharging')`,
    { timeout: 2500, label: 'undo to return after a full empty minute' },
  );
  assert.equal(await helperPage.text('#live-status'), 'An undo is ready again.');
  assert.equal(await helperPage.text('#nudge-count'), '1');

  // Both quotas sit at one while the clock advances; neither climbs further.
  await advanceHelperClock(120_000);
  await delay(300);
  assert.equal(await helperPage.text('#undo-count'), '1');
  assert.equal(await helperPage.text('#nudge-count'), '1');
  assert.equal(
    await helperPage.evaluate('document.querySelector("#undo-ring").classList.contains("is-active")'),
    false,
  );
  assert.equal(
    await helperPage.evaluate('document.querySelector("#nudge-ring").classList.contains("is-active")'),
    false,
  );

  // The restored undo can be used again once there is another pour.
  await playSolutionMove(helperPage, HELPER_SOLUTION[0], 1, 'click');
  await waitForTurnToSettle(helperPage, HELPER_SOLUTION[1], 1, 'click');
  assert.equal(
    await helperPage.evaluate('document.querySelector("#undo-btn").disabled'),
    false,
    'the restored undo should be usable',
  );

  // Restart resets quotas and timers to the starting state for this tier.
  await helperPage.clickSelector('#restart-btn');
  await helperPage.waitFor(
    `document.querySelector('#move-count').textContent === '0' &&
      document.querySelector('#undo-count').textContent === '2' &&
      document.querySelector('#nudge-count').textContent === '1' &&
      !document.querySelector('#nudge-ring').classList.contains('is-active') &&
      !document.querySelector('#undo-ring').classList.contains('is-active')`,
    { label: 'restart resets helper quotas and timers' },
  );
  const helperReset = await helperPage.evaluate(`(() => ({
    undoDisabled: document.querySelector('#undo-btn').disabled,
    nudgeDisabled: document.querySelector('#hint-btn').disabled,
    undoLabel: document.querySelector('#undo-btn').getAttribute('aria-label'),
    nudgeLabel: document.querySelector('#hint-btn').getAttribute('aria-label'),
    message: document.querySelector('#shelf-message').textContent,
  }))()`);
  assert.equal(helperReset.undoDisabled, true, 'reset undo waits for a pour');
  assert.equal(helperReset.nudgeDisabled, false, 'reset nudge starts ready');
  assert.equal(helperReset.undoLabel, 'Undo, 2 uses left');
  assert.equal(helperReset.nudgeLabel, 'Nudge, 1 use left');
  assert.equal(
    helperReset.message,
    'A fresh start. The bottles are just as they began. You have 2 undos and 1 nudge for this blend.',
  );

  // Options apply live to the shelf and keep their choices.
  await helperPage.clickSelector('#pause-btn');
  await helperPage.waitFor('document.querySelector("#pause-dialog").open', {
    label: 'helper pause for options',
  });
  await helperPage.clickSelector('#pause-options-btn');
  await helperPage.waitFor('document.querySelector("#options-dialog").open', {
    label: 'helper options open',
  });
  const helperOptionDefaults = await helperPage.evaluate(`(() => ({
    unlimitedUndo: document.querySelector('#setting-unlimited-undo').checked,
    undoRefresh: document.querySelector('#setting-undo-refresh').value,
    unlimitedNudge: document.querySelector('#setting-unlimited-nudge').checked,
    nudgeRefresh: document.querySelector('#setting-nudge-refresh').value,
  }))()`);
  assert.deepEqual(helperOptionDefaults, {
    unlimitedUndo: false,
    undoRefresh: '60',
    unlimitedNudge: false,
    nudgeRefresh: '60',
  });
  await helperPage.evaluate(`(() => {
    for (const id of ['setting-undo-refresh', 'setting-nudge-refresh']) {
      const select = document.getElementById(id);
      select.value = '10';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  })()`);
  await helperPage.waitFor(
    `document.querySelector('#setting-undo-refresh').value === '10' &&
      document.querySelector('#setting-nudge-refresh').value === '10'`,
    { label: 'both refresh selectors changed to 10 seconds' },
  );
  await helperPage.clickSelector('#setting-unlimited-undo');
  await helperPage.waitFor(
    `document.querySelector('#setting-unlimited-undo').checked &&
      document.querySelector('#setting-undo-refresh').disabled &&
      document.querySelector('#undo-count').textContent === '∞' &&
      document.querySelector('#undo-btn').getAttribute('aria-label') === 'Undo, unlimited'`,
    { label: 'unlimited undo applies to the active blend' },
  );
  const helperOptionSave = await readSave(helperPage);
  assert.equal(helperOptionSave.settings.unlimitedUndo, true);
  assert.equal(helperOptionSave.settings.undoRefreshSeconds, 10);
  assert.equal(helperOptionSave.settings.nudgeRefreshSeconds, 10);
  await helperPage.clickSelector('#options-done');
  await helperPage.waitFor('!document.querySelector("#options-dialog").open', {
    label: 'helper options closed',
  });
  await helperPage.clickSelector('#pause-return');
  await helperPage.waitFor('!document.querySelector("#pause-dialog").open', {
    label: 'helper pause closed',
  });

  // Unlimited undo does not consume a use or show a ring.
  await playSolutionMove(helperPage, HELPER_SOLUTION[0], 1, 'click');
  await waitForTurnToSettle(helperPage, HELPER_SOLUTION[1], 1, 'click');
  assert.equal(await helperPage.text('#undo-count'), '∞');
  await helperPage.clickSelector('#undo-btn');
  await helperPage.waitFor(
    `document.querySelector('#move-count').textContent === '0' &&
      document.querySelector('#undo-count').textContent === '∞' &&
      !document.querySelector('#undo-ring').classList.contains('is-active') &&
      document.querySelector('#shelf-message').textContent === 'Last pour undone. Undo is unlimited.'`,
    { label: 'unlimited undo leaves its quota untouched' },
  );

  // Turning unlimited undo off restores the saved count, then the 10-second
  // refresh takes over when the last use is spent.
  await helperPage.clickSelector('#pause-btn');
  await helperPage.waitFor('document.querySelector("#pause-dialog").open', {
    label: 'helper pause for unlimited undo off',
  });
  await helperPage.clickSelector('#pause-options-btn');
  await helperPage.waitFor('document.querySelector("#options-dialog").open', {
    label: 'helper options for unlimited undo off',
  });
  await helperPage.clickSelector('#setting-unlimited-undo');
  await helperPage.waitFor(
    `!document.querySelector('#setting-unlimited-undo').checked &&
      !document.querySelector('#setting-undo-refresh').disabled &&
      document.querySelector('#undo-count').textContent === '2' &&
      document.querySelector('#undo-btn').getAttribute('aria-label') === 'Undo, 2 uses left'`,
    { label: 'unlimited undo off restores the untouched quota' },
  );
  await helperPage.clickSelector('#options-done');
  await helperPage.waitFor('!document.querySelector("#options-dialog").open', {
    label: 'helper options for unlimited undo closed',
  });
  await helperPage.clickSelector('#pause-return');
  await helperPage.waitFor('!document.querySelector("#pause-dialog").open', {
    label: 'helper pause for unlimited undo closed',
  });

  await playSolutionMove(helperPage, HELPER_SOLUTION[0], 1, 'click');
  await waitForTurnToSettle(helperPage, HELPER_SOLUTION[1], 1, 'click');
  await helperPage.clickSelector('#undo-btn');
  await helperPage.waitFor(
    `document.querySelector('#undo-count').textContent === '1' &&
      !document.querySelector('#undo-ring').classList.contains('is-active')`,
    { label: 'first normal undo leaves one use' },
  );
  await playSolutionMove(helperPage, HELPER_SOLUTION[0], 1, 'click');
  await waitForTurnToSettle(helperPage, HELPER_SOLUTION[1], 1, 'click');
  await helperPage.clickSelector('#undo-btn');
  await helperPage.waitFor(
    `document.querySelector('#undo-count').textContent === '0' &&
      document.querySelector('#undo-ring').classList.contains('is-active') &&
      document.querySelector('#undo-btn').getAttribute('aria-label') === 'Undo, recharging. One use returns in 10 seconds.'`,
    { label: 'undo uses the ten-second refresh option' },
  );
  await advanceHelperClock(9_000);
  await delay(300);
  assert.equal(await helperPage.text('#undo-count'), '0', 'undo should wait the full ten seconds');
  await advanceHelperClock(1_000);
  await helperPage.waitFor(
    `document.querySelector('#undo-count').textContent === '1' &&
      !document.querySelector('#undo-ring').classList.contains('is-active')`,
    { label: 'undo returns after ten seconds' },
  );

  // Nudge uses the same chosen delay, then unlimited nudge stops counting.
  await helperPage.clickSelector('#hint-btn');
  await helperPage.waitFor(
    `document.querySelector('#nudge-count').textContent === '0' &&
      document.querySelector('#nudge-ring').classList.contains('is-active') &&
      document.querySelector('#hint-btn').getAttribute('aria-label') === 'Nudge, recharging. One use returns in 10 seconds.'`,
    { label: 'nudge uses the ten-second refresh option' },
  );
  await advanceHelperClock(9_000);
  await delay(300);
  assert.equal(await helperPage.text('#nudge-count'), '0', 'nudge should wait the full ten seconds');
  await advanceHelperClock(1_000);
  await helperPage.waitFor(
    `document.querySelector('#nudge-count').textContent === '1' &&
      !document.querySelector('#nudge-ring').classList.contains('is-active')`,
    { label: 'nudge returns after ten seconds' },
  );

  await helperPage.clickSelector('#pause-btn');
  await helperPage.waitFor('document.querySelector("#pause-dialog").open', {
    label: 'helper pause for unlimited nudge',
  });
  await helperPage.clickSelector('#pause-options-btn');
  await helperPage.waitFor('document.querySelector("#options-dialog").open', {
    label: 'helper options for unlimited nudge',
  });
  await helperPage.clickSelector('#setting-unlimited-nudge');
  await helperPage.waitFor(
    `document.querySelector('#setting-unlimited-nudge').checked &&
      document.querySelector('#setting-nudge-refresh').disabled &&
      document.querySelector('#nudge-count').textContent === '∞' &&
      document.querySelector('#hint-btn').getAttribute('aria-label') === 'Nudge, unlimited'`,
    { label: 'unlimited nudge applies to the active blend' },
  );
  await helperPage.clickSelector('#options-done');
  await helperPage.waitFor('!document.querySelector("#options-dialog").open', {
    label: 'helper options for unlimited nudge closed',
  });
  await helperPage.clickSelector('#pause-return');
  await helperPage.waitFor('!document.querySelector("#pause-dialog").open', {
    label: 'helper pause for unlimited nudge closed',
  });
  await helperPage.clickSelector('#hint-btn');
  await helperPage.waitFor(
    `document.querySelector('#nudge-count').textContent === '∞' &&
      !document.querySelector('#nudge-ring').classList.contains('is-active') &&
      document.querySelectorAll('.bottle-btn.is-hint-from').length === 1`,
    { label: 'unlimited nudge leaves its quota untouched' },
  );
  await helperPage.pressKey('h', 'KeyH', 72, { text: 'h' });
  await delay(200);
  assert.equal(await helperPage.text('#nudge-count'), '∞', 'repeated unlimited nudges stay unlimited');

  assertLocalRequests(helperPage, staticServer.url, 'helper page');
  assert.deepEqual(helperPage.pageErrors, [], 'helper page has no console errors');
  await helperPage.close();
  console.log(
    '  ✓ recharging helpers — full/half rings, one-use refill at zero, no extra accrual, restart reset',
  );

  // ============================================================
  // Reduced motion: settling stays visible without travel or scale
  // ============================================================
  const calm = await openPage(client, {
    width: 1000,
    height: 760,
    initScript: AUDIO_PROBE_SCRIPT,
    reducedMotion: 'reduce',
  });
  await calm.navigate(staticServer.url);
  await calm.waitFor('document.querySelector("#help-dialog").open', {
    label: 'reduced-motion tutorial',
  });
  await calm.clickSelector('#help-primary');
  await calm.waitFor('!document.querySelector("#help-dialog").open', {
    label: 'reduced-motion tutorial dismissed',
  });
  assert.equal(
    await calm.evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches'),
    true,
    'the calm page should emulate reduced motion',
  );

  for (let index = 0; index < FIRST_COMPLETION.moveIndex - 1; index += 1) {
    await playSolutionMove(calm, SOLUTION[index], index + 1, 'click');
    await waitForTurnToSettle(calm, SOLUTION[index + 1], index + 1, 'click');
  }
  await playSolutionMove(
    calm,
    SOLUTION[FIRST_COMPLETION.moveIndex - 1],
    FIRST_COMPLETION.moveIndex,
    'click',
  );
  await calm.waitFor(
    'document.querySelector(".bottle-slot.is-completing") !== null',
    { timeout: 5000, label: 'reduced-motion completion glow' },
  );
  const calmCompleting = await calm.evaluate(`(() => {
    const slot = document.querySelector('.bottle-slot.is-completing');
    const names = (element) => element ? element.getAnimations().map((animation) => animation.animationName) : [];
    return {
      button: names(slot.querySelector('.bottle-btn')),
      art: names(slot.querySelector('.bottle-art')),
      halo: names(slot.querySelector('.completion-halo')),
      sparks: names(slot.querySelector('.completion-spark')),
    };
  })()`);
  assert.deepEqual(calmCompleting.button, [], 'reduced motion should not lift or sway the bottle');
  assert.ok(calmCompleting.art.includes('completion-glow'), 'the bottle should still glow softly');
  assert.ok(calmCompleting.halo.includes('completion-halo-light'), 'the halo should fade rather than expand');
  assert.ok(calmCompleting.sparks.includes('completion-spark-light'), 'the sparkles should twinkle in place');
  await delay(120);
  const calmGlow = await calm.evaluate(`(() => {
    const slot = document.querySelector('.bottle-slot.is-completing');
    const halo = slot?.querySelector('.completion-halo');
    const sparks = [...(slot?.querySelectorAll('.completion-spark') ?? [])];
    return {
      haloOpacity: halo ? Number(getComputedStyle(halo).opacity) : 0,
      sparkOpacity: Math.max(0, ...sparks.map((spark) => Number(getComputedStyle(spark).opacity))),
    };
  })()`);
  assert.ok(calmGlow.haloOpacity > 0.05, 'reduced motion should still show the soft halo');
  assert.ok(calmGlow.sparkOpacity > 0.05, 'reduced motion should still show softly twinkling sparkles');

  await calm.waitFor(
    'document.querySelector(".bottle-slot.is-vanishing") !== null',
    { timeout: 4000, label: 'reduced-motion bottle fade' },
  );
  const calmVanish = await calm.evaluate(`(() => {
    const slot = document.querySelector('.bottle-slot.is-vanishing');
    return {
      names: slot.getAnimations({ subtree: true }).map((animation) => animation.animationName),
      transform: getComputedStyle(slot).transform,
    };
  })()`);
  assert.ok(calmVanish.names.includes('bottle-fade'), 'the bottle should fade without travelling');
  assert.equal(calmVanish.transform, 'none', 'the vanishing bottle should not move or scale');
  await calm.waitFor(
    `!document.querySelector('button[data-bottle="${FIRST_COMPLETION.bottle}"]') &&
      document.querySelector('#virtue-legend [data-virtue="${FIRST_COMPLETION.virtueId}"]')?.dataset.lit === '1'`,
    { timeout: 4000, label: 'reduced-motion legend lighting' },
  );
  assertLocalRequests(calm, staticServer.url, 'reduced-motion page');
  assert.deepEqual(calm.pageErrors, [], 'reduced-motion page has no console errors');
  await calm.close();
  console.log(
    '  ✓ reduced motion — glow, twinkle, fade and legend still mark completion without travel',
  );

  // ============================================================
  // Standalone sound-check page
  // ============================================================
  const soundTest = await openPage(client, {
    width: 520,
    height: 700,
    initScript: AUDIO_PROBE_SCRIPT,
  });
  await soundTest.navigate(`${staticServer.url}/tests/manual/sound-test.html`, {
    ready: 'document.querySelectorAll("button[data-sound]").length === 1',
    readyLabel: 'the sound-test button to render',
  });
  await soundTest.clickSelector('button[data-sound]');
  await soundTest.waitFor(
    'document.querySelector("#status").textContent === "Played the pour sound."',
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
  assert.equal(soundPage.status, 'Played the pour sound.');
  assert.ok(soundPage.probe.contexts >= 1, 'sound-test should have an AudioContext');
  assert.ok(soundPage.probe.bufferSources >= 1, 'sound-test should play the bundled recording');
  assert.equal(soundPage.probe.oscillators, 0, 'sound-test should not synthesize tones');
  assert.ok(soundPage.audioSrc.endsWith('/assets/audio/pour-water.mp3'));
  await soundTest.waitFor(
    'document.querySelector("audio").readyState >= 1 && Number.isFinite(document.querySelector("audio").duration)',
    { timeout: 5000, label: 'pour clip metadata to load' },
  );
  const clipDuration = await soundTest.evaluate('document.querySelector("audio").duration');
  assert.ok(clipDuration > 0.95 && clipDuration < 1.1, 'pour clip should be the 1.02 s first take');
  assertLocalRequests(soundTest, staticServer.url, 'sound-test page');
  assert.deepEqual(soundTest.pageErrors, [], 'sound-test page has no console errors');
  await soundTest.close();
  console.log(
    '  ✓ sound-test page — single bundled pour clip plays and loads (1.02s)',
  );

  // ============================================================
  // Break reminder: gentle, pausable, and non-modal
  // ============================================================
  const reminderPage = await openPage(client, {
    width: 1200,
    height: 800,
    initScript: FAST_REMINDER_SCRIPT,
  });
  await reminderPage.navigate(staticServer.url);
  await reminderPage.waitFor('document.querySelector("#help-dialog").open', {
    label: 'reminder-page tutorial',
  });
  await reminderPage.clickSelector('#help-primary');
  await reminderPage.waitFor('!document.querySelector("#help-dialog").open', {
    label: 'reminder-page tutorial dismissed',
  });
  await reminderPage.waitFor('!document.querySelector("#break-note").hidden', {
    timeout: 3500,
    label: 'gentle break reminder',
  });
  assert.equal(await reminderPage.text('#break-title'), 'A small pause?');
  await reminderPage.screenshot('desktop-break-note.png', 200);

  await reminderPage.clickSelector('#break-return');
  await reminderPage.waitFor('document.querySelector("#break-note").hidden', {
    label: 'break note dismissed',
  });
  await reminderPage.pressKey('p', 'KeyP', 80, { text: 'p' });
  await reminderPage.waitFor('document.querySelector("#pause-dialog").open', {
    label: 'pause opened during reminder cycle',
  });
  await delay(1000);
  assert.equal(
    await reminderPage.evaluate('document.querySelector("#break-note").hidden'),
    true,
    'no break reminder should appear while a dialog is open',
  );
  await reminderPage.pressKey('Escape', 'Escape', 27);
  await reminderPage.waitFor('!document.querySelector("#pause-dialog").open', {
    label: 'pause closed',
  });
  await reminderPage.waitFor('!document.querySelector("#break-note").hidden', {
    timeout: 3500,
    label: 'break reminder returns after closing the dialog',
  });
  await reminderPage.clickSelector('#break-later');
  await reminderPage.waitFor('document.querySelector("#break-note").hidden', {
    label: 'break note later button',
  });
  assertLocalRequests(reminderPage, staticServer.url, 'reminder page');
  assert.deepEqual(reminderPage.pageErrors, [], 'reminder page has no console errors');
  await reminderPage.close();
  console.log(
    '  ✓ break reminder — appears on time, waits during pause, returns, dismisses gently',
  );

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
    if (child.exitCode === null) child.kill();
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
