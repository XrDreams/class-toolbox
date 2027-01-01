// 顶部课表模式测试：在系统 Edge 无头浏览器中模拟桌面宿主。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const core = require('../src/core.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(here, '..');
const webRoot = path.join(project, 'src');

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
const fixedTime = new Date('2027-01-04T09:20:15+08:00');
let passed = 0;
let failed = 0;
const failures = [];
function check(condition, message) {
  if (condition) {
    passed += 1;
    console.log(`  ok   ${message}`);
  } else {
    failed += 1;
    failures.push(message);
    console.error(`  FAIL ${message}`);
  }
}

console.log('\n班级工具箱 · 顶部课表模式测试\n');

async function openBar(time) {
  const state = core.createDefaultState(time);
  state.onboarded = true;
  state.settings.className = '高二（3）班';
  state.settings.theme = 'light';
  const context = await browser.newContext({
    viewport: { width: 1180, height: 100 },
    deviceScaleFactor: 1,
    locale: 'zh-CN',
  });
  await context.addInitScript(({ stateJson }) => {
    try { localStorage.setItem('classToolbox.v1', stateJson); } catch (error) { /* ignore */ }
    const listeners = [];
    window.__hostMessages = [];
    const emit = (payload) => setTimeout(() => listeners.forEach((listener) => listener({ data: payload })), 60);
    window.chrome = window.chrome || {};
    window.chrome.webview = {
      addEventListener(type, listener) {
        if (type === 'message') listeners.push(listener);
      },
      postMessage(message) {
        window.__hostMessages.push(message);
        if (message && message.type === 'ready') {
          emit({ type: 'hostState', mode: 'bar', topmost: true, locked: false, autoStart: false, version: '1.2.0' });
        }
      },
    };
  }, { stateJson: JSON.stringify(state) });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
  await page.clock.setFixedTime(time);
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="schedule-bar"]', { timeout: 10000 });
  await page.waitForFunction(() => document.documentElement.dataset.mode === 'bar');
  return { context, page, errors };
}

try {
  const { context, page, errors } = await openBar(fixedTime);

  check((await page.locator('html').getAttribute('data-mode')) === 'bar', '桌面宿主可进入顶部课表模式');
  check((await page.locator('#modeLabel').textContent()) === '完整看板', '顶部课表的模式按钮指向完整看板');
  check((await page.locator('#modeBtn').getAttribute('title')) === '切换到完整看板', '模式按钮提示下一个显示模式');
  check(await page.locator('#countdownCard').isHidden() && await page.locator('#weatherCard').isHidden(), '顶部课表模式隐藏倒计时和天气');
  check(await page.locator('#datesCard').isHidden() && await page.locator('#toolsCard').isHidden(), '顶部课表模式隐藏重要日子和快捷工具');
  const topbarHeight = await page.locator('#topbar').evaluate((element) => Math.round(element.getBoundingClientRect().height));
  check(topbarHeight <= 36, '顶部课表使用紧凑顶栏');
  check(await page.locator('.top-clock').isHidden(), '顶部课表隐藏顶栏时钟');
  const barBox = await page.locator('[data-testid="schedule-bar"]').boundingBox();
  check(Boolean(barBox) && barBox.height > 48 && barBox.width > barBox.height * 8, '课表以紧凑长条形式占满窗口');
  check((await page.locator('[data-testid="schedule-bar-period"]').count()) === 10, '横向展示今日全部 10 节课');
  check(!/\d{1,2}:\d{2}/.test(await page.locator('[data-testid="schedule-bar"]').innerText()), '顶部课表不显示具体时间');

  const current = page.locator('[data-testid="schedule-bar-period"].is-current');
  check((await current.count()) === 1, '同一时间只高亮一节当前课程');
  check((await current.locator('.bar-period-name').textContent()) === '数学', '09:20 时当前课程为数学');
  check((await current.locator('.bar-period-index').textContent()).trim() === '第 3 节', '当前课程位于第 3 节');
  const next = page.locator('[data-testid="schedule-bar-period"].is-next');
  check((await next.locator('.bar-period-name').textContent()) === '英语', '同时标出下一节英语');
  check((await current.locator('.bar-period-progress').count()) === 1, '当前课程显示进度条');

  const title = await page.locator('[data-testid="schedule-bar-title"]').textContent();
  const meta = await page.locator('[data-testid="schedule-bar-meta"]').textContent();
  check(title.includes('第 3 节') && title.includes('数学'), '左侧摘要显示当前节次与课程');
  check(meta.includes('还剩 20 分钟') && meta.includes('下一节 英语'), '左侧摘要显示剩余时间和下一节课');
  check((await page.locator('.schedule-bar-eyebrow').textContent()).includes('共 10 节'), '摘要显示今日课程总数');

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.documentElement.scrollHeight <= window.innerHeight + 1);
  check(overflow, '1180 像素宽度下顶部课表不产生页面滚动条');

  const before = await openBar(new Date('2027-01-04T07:10:00+08:00'));
  check((await before.page.locator('[data-testid="schedule-bar-title"]').textContent()) === '即将开始 · 早读', '课前显示即将开始的课程');
  check((await before.page.locator('[data-testid="schedule-bar-meta"]').textContent()).includes('还剩 10 分钟'), '课前显示距离开始的时间');
  await before.context.close();

  const breakScene = await openBar(new Date('2027-01-04T08:50:00+08:00'));
  check((await breakScene.page.locator('[data-testid="schedule-bar-title"]').textContent()) === '课间休息', '课间显示休息状态');
  check((await breakScene.page.locator('[data-testid="schedule-bar-meta"]').textContent()).includes('下一节 数学'), '课间显示休息时间与下一节');
  await breakScene.context.close();

  const after = await openBar(new Date('2027-01-04T22:00:00+08:00'));
  check((await after.page.locator('[data-testid="schedule-bar-title"]').textContent()) === '今日课程已结束', '课后显示结束状态');
  check((await after.page.locator('[data-testid="schedule-bar-meta"]').textContent()).includes('下一节：明天 早读'), '课后显示次日的课程');
  await after.context.close();

  const rest = await openBar(new Date('2027-01-02T09:00:00+08:00'));
  check((await rest.page.locator('.schedule-bar-empty').count()) === 1, '休息日显示无排课占位');
  check((await rest.page.locator('[data-testid="schedule-bar-meta"]').textContent()).includes('下一节：周一 早读'), '休息日显示下一工作日的课程');
  await rest.context.close();

  await page.click('[data-action="switch-mode"]');
  await page.waitForTimeout(120);
  const modeMessage = await page.evaluate(() => window.__hostMessages.find((message) => message && message.type === 'setMode'));
  check(modeMessage && modeMessage.mode === 'dashboard', '点击模式按钮会向宿主请求切回完整看板');

  await page.click('.schedule-bar-edit');
  await page.waitForSelector('#settingsModal:not([hidden])', { timeout: 3000 });
  check((await page.locator('[data-settings-tab="schedule"]').getAttribute('class')).includes('active'), '横条上的编辑按钮打开课表设置');
  check(errors.length === 0, `浏览器控制台无错误${errors.length ? `：${errors.join('；')}` : ''}`);
  await context.close();
} finally {
  await browser.close();
  server.close();
}

console.log(`\n结果：${passed} 项检查通过，${failed} 项失败。\n`);
if (failed) {
  failures.forEach((failure, index) => console.error(`  ${index + 1}. ${failure}`));
  process.exit(1);
}
