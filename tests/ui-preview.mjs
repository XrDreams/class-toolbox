// 开发期预览脚本：用系统 Edge 无头模式打开网页版，输出截图与控制台错误。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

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
const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 1, locale: 'zh-CN' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});

try {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#onboardingModal:not([hidden])', { timeout: 10000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(shots, 'preview-onboarding.png') });
  await page.click('[data-onboard-action="next"]');
  await page.click('[data-onboard-action="next"]');
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(shots, 'preview-onboarding-step3.png') });
  await page.click('#onboardingSkip');
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(shots, 'preview-dashboard.png') });
  await page.click('#settingsBtn');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(shots, 'preview-settings-basic.png') });
  await page.click('[data-settings-tab="countdown"]');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(shots, 'preview-settings-countdown.png') });
  await page.click('[data-settings-tab="schedule"]');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(shots, 'preview-settings-schedule.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shots, 'preview-dashboard-2.png') });
  await page.click('#themeBtn');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(shots, 'preview-dashboard-dark.png') });
  await page.click('#settingsBtn');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(shots, 'preview-settings-dark.png') });
  const data = await page.evaluate(() => ({
    title: document.title,
    countdown: document.querySelector('[data-testid="countdown-days"]')?.textContent,
    weather: document.querySelector('[data-testid="weather-temp"]')?.textContent || null,
    schedule: document.querySelector('[data-testid="schedule-name"]')?.textContent || null,
    storage: Boolean(localStorage.getItem('classToolbox.v1')),
    theme: document.documentElement.dataset.theme,
    dailyQuote: document.querySelector('[data-testid="daily-quote"]')?.textContent,
  }));
  console.log(JSON.stringify(data, null, 2));
} finally {
  console.log(errors.length ? `\nBrowser errors:\n${errors.join('\n')}` : '\nNo browser errors.');
  await browser.close();
  server.close();
}
