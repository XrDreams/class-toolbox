// 用与桌面版相同的页面资源生成干净、可重复的界面截图（示例数据 + 实时天气）。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const core = require('../src/core.js');
const regionIndex = require('../src/regions.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(here, '..');
const webRoot = path.join(project, 'src');
const shots = path.join(project, 'screenshots');
fs.mkdirSync(shots, { recursive: true });

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer((req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const file = path.resolve(webRoot, relative);
    if (!file.startsWith(webRoot) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (error) {
    res.writeHead(500);
    res.end(String(error));
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
const edge = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const browser = await chromium.launch({ headless: true, executablePath: edge, args: ['--no-first-run', '--no-default-browser-check'] });

function demoState(options) {
  const now = options.now || new Date();
  const state = core.createDefaultState(now);
  state.onboarded = options.onboarded !== false;
  state.settings.className = '高三（42）班';
  state.settings.theme = options.theme || 'light';
  state.settings.accent = 'orange';
  const demoCounty = regionIndex.find('110101');
  if (demoCounty) state.weather.location = regionIndex.toLocation(demoCounty, { source: 'search' });
  state.roster = options.roster === false ? [] : ['张三', '李四', '王五', '赵六', '陈晨', '刘洋', '周宁', '吴桐', '郑好', '孙悦'];
  state.importantDates = options.dates === false ? [] : [
    { id: 'date_final', title: '期末考试', date: core.formatDate(core.addDays(now, 14)) },
    { id: 'date_term', title: '春季开学', date: core.formatDate(core.addDays(now, 52)) },
  ];
  return state;
}

async function openScene(options) {
  const state = demoState(options);
  const context = await browser.newContext({
    viewport: options.viewport || { width: 1280, height: 812 },
    deviceScaleFactor: 1,
    locale: 'zh-CN',
  });
  await context.addInitScript(({ stateJson, hostMode }) => {
    try { localStorage.setItem('classToolbox.v1', stateJson); } catch (error) { /* ignore */ }
    const listeners = [];
    const emit = (payload) => setTimeout(() => listeners.forEach((listener) => listener({ data: payload })), 70);
    window.chrome = window.chrome || {};
    window.chrome.webview = {
      addEventListener(type, listener) {
        if (type === 'message') listeners.push(listener);
      },
      postMessage(message) {
        if (message && message.type === 'ready') {
          emit({ type: 'hostState', mode: hostMode, topmost: hostMode === 'bar', locked: false, autoStart: false, version: '1.2.0' });
        }
      },
    };
  }, { stateJson: JSON.stringify(state), hostMode: options.mode || 'dashboard' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  if (options.fixedTime) await page.clock.setFixedTime(new Date(options.fixedTime));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  if (options.mode === 'widget') {
    await page.waitForFunction(() => document.documentElement.dataset.mode === 'widget', null, { timeout: 10000 });
  } else {
    await page.waitForSelector('#modeBtn:not([hidden])', { timeout: 10000 });
  }
  if (options.onboarded !== false) {
    await page.waitForTimeout(200);
    if (await page.locator('#onboardingModal').isVisible()) await page.click('#onboardingSkip');
  }
  if (options.waitWeather !== false) {
    await page.waitForSelector('[data-testid="weather-temp"]', { timeout: 30000 });
    await page.waitForFunction(() => {
      const button = document.querySelector('[data-action="refresh-weather"]');
      return button && !button.disabled;
    }, null, { timeout: 30000 });
  }
  await page.waitForTimeout(350);
  return { context, page, errors };
}

const manifest = [];

async function capture(name, options, prepare) {
  const scene = await openScene(options);
  try {
    if (prepare) await prepare(scene.page);
    await scene.page.waitForTimeout(250);
    await scene.page.screenshot({ path: path.join(shots, name) });
    manifest.push({ name, desktopControls: true, errors: scene.errors });
    if (scene.errors.length) throw new Error(`${name}: ${scene.errors.join(' | ')}`);
  } finally {
    await scene.context.close();
  }
}

try {
  await capture('dashboard.png', { theme: 'light' });
  await capture('widget.png', { theme: 'dark', mode: 'widget', viewport: { width: 382, height: 664 } });
  await capture('settings.png', { theme: 'light' }, async (page) => {
    await page.click('#settingsBtn');
    await page.waitForSelector('#settingsModal:not([hidden])');
    await page.waitForTimeout(260);
  });
  await capture('dashboard-dark.png', { theme: 'dark' });
  await capture('settings-dark.png', { theme: 'dark' }, async (page) => {
    await page.click('#settingsBtn');
    await page.waitForSelector('#settingsModal:not([hidden])');
    await page.waitForTimeout(260);
  });
  await capture('weather-search.png', { theme: 'light' }, async (page) => {
    await page.click('#settingsBtn');
    await page.waitForSelector('#settingsModal:not([hidden])');
    await page.click('[data-settings-tab="weather"]');
    await page.waitForTimeout(260);
    await page.fill('#citySearchInput', '东城区');
    await page.click('[data-setting-action="search-city"]');
    await page.waitForSelector('[data-setting-action="choose-city"]');
    await page.locator('[data-setting-action="choose-city"]').first().click();
    await page.waitForFunction(() => {
      const button = document.querySelector('[data-action="refresh-weather"]');
      return button && !button.disabled;
    }, null, { timeout: 30000 });
    await page.fill('#citySearchInput', '北京');
    await page.click('[data-setting-action="search-city"]');
    await page.waitForTimeout(220);
  });
  const barTime = new Date('2027-01-04T09:20:15+08:00');
  await capture('schedule-bar.png', { theme: 'light', mode: 'bar', viewport: { width: 1180, height: 100 }, now: barTime, fixedTime: barTime, waitWeather: false });
  await capture('schedule-bar-dark.png', { theme: 'dark', mode: 'bar', viewport: { width: 1180, height: 100 }, now: barTime, fixedTime: barTime, waitWeather: false });
  await capture('onboarding.png', { theme: 'light', onboarded: false, roster: false, dates: false, waitWeather: false }, async (page) => {
    await page.waitForSelector('#onboardingModal:not([hidden])');
    await page.click('[data-onboard-action="next"]');
    await page.click('[data-onboard-action="next"]');
    await page.waitForSelector('.onboard-daily-preview');
  });
  console.log(JSON.stringify(manifest, null, 2));
} finally {
  await browser.close();
  server.close();
}
