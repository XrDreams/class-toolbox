// 网页版端到端测试：使用系统 Microsoft Edge（无头）和本地静态服务器。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(here, '..');
const webRoot = path.join(project, 'src');
const downloads = path.join(project, 'tests', '.downloads');
fs.mkdirSync(downloads, { recursive: true });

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
const browser = await chromium.launch({
  headless: true,
  executablePath: edge,
  args: ['--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling'],
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 820 },
  deviceScaleFactor: 1,
  locale: 'zh-CN',
  acceptDownloads: true,
});
const page = await context.newPage();
const browserErrors = [];
page.on('pageerror', (error) => browserErrors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (message.type() === 'error') browserErrors.push(`console: ${message.text()}`);
});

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

async function openSettings(tab) {
  if (!(await page.locator('#settingsModal').isVisible())) await page.click('#settingsBtn');
  if (tab) await page.click(`[data-settings-tab="${tab}"]`);
  await page.waitForTimeout(160);
}

async function confirmDialog() {
  await page.waitForSelector('#confirmModal:not([hidden])', { timeout: 4000 });
  await page.click('#confirmOk');
  await page.waitForSelector('#confirmModal', { state: 'hidden', timeout: 4000 });
}

async function waitWeatherSettled() {
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-action="refresh-weather"]');
    return button && !button.disabled;
  }, { timeout: 25000 });
}

console.log('\n班级工具箱 · 网页端端到端测试\n');

try {
  // 1. 首次引导
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#onboardingModal:not([hidden])', { timeout: 10000 });
  check((await page.locator('#onboardingContent h2').first().textContent()).includes('欢迎'), '首次打开展示欢迎引导');
  await page.click('[data-onboard-action="next"]');
  check((await page.locator('#onboardingContent h2').first().textContent()).includes('一天里最常用'), '引导第二步展示核心功能');
  await page.click('[data-onboard-action="next"]');
  check((await page.locator('#onboardQuote').count()) === 0, '引导中不再要求填写班级格言');
  check((await page.locator('.onboard-daily-preview blockquote').count()) === 1, '引导第三步展示每日一言预览');
  await page.fill('#onboardClassName', '高三（7）班');
  await page.click('[data-onboard-action="finish-settings"]');
  await page.waitForSelector('#settingsModal:not([hidden])', { timeout: 5000 });
  check(new URL(page.url()).pathname === '/', '引导完成后留在看板页面');
  check((await page.locator('#className').textContent()) === '高三（7）班', '引导填写的班级名称显示在顶部');
  check((await page.locator('#onboardingModal').getAttribute('hidden')) !== null, '完成引导后不再遮挡界面');
  check((await page.locator('#settingsTabs [data-settings-tab="schedule"]').getAttribute('class')).includes('active'), '完成并去设置会打开课表页');
  check(await page.locator('#pinBtn').isHidden() && await page.locator('#modeBtn').isHidden() && await page.locator('#trayBtn').isHidden(), '网页版不显示托盘、挂件和置顶入口');
  check(await page.locator('#resizeGrip').isHidden(), '网页版不显示桌面缩放角标');
  const dailyQuoteBefore = (await page.locator('[data-testid="daily-quote"]').textContent()).trim();
  check(dailyQuoteBefore.length > 0, '看板倒计时旁显示每日一言');

  // 2. 课表编辑、校验与复制
  check((await page.locator('#settingsContent .course-row').count()) === 10, '示例课表当前为 10 节');
  await page.click('[data-setting-action="add-course"]');
  await page.waitForTimeout(220);
  check((await page.locator('#settingsContent .course-row').count()) === 11, '可以新增一节课');
  await page.fill('[data-course-index="10"][data-course-field="name"]', '班会');
  await page.locator('[data-course-index="10"][data-course-field="name"]').press('Tab');
  await page.waitForTimeout(220);
  const newCourse = await page.locator('[data-course-index="10"][data-course-field="name"]').inputValue();
  check(newCourse === '班会', '课程名称修改后保存');
  await page.locator('[data-course-index="2"][data-course-field="start"]').fill('07:30');
  await page.locator('[data-course-index="2"][data-course-field="start"]').press('Tab');
  await page.waitForTimeout(220);
  const revertedStart = await page.locator('[data-course-index="2"][data-course-field="start"]').inputValue();
  check(revertedStart === '08:55', '课程时间重叠会被拒绝并恢复原值');
  await page.click('[data-setting-action="copy-weekdays"]');
  await confirmDialog();
  await page.waitForTimeout(250);
  const dayCounts = await page.locator('#settingsContent .day-tab span').allTextContents();
  check(JSON.stringify(dayCounts) === JSON.stringify(['11', '11', '11', '11', '11', '0', '0']), '课表可以复制到周一至周五且不改周末');
  await page.click('[data-setting-action="day-tab"][data-day="mon"]');
  await page.waitForTimeout(180);
  const mondayNames = await page.locator('#settingsContent .course-row input[data-course-field="name"]').evaluateAll((inputs) => inputs.map((input) => input.value));
  check(mondayNames.includes('班会'), '复制后周一课表包含新课程');

  // 3. 名单编辑、导入语义与随机抽取
  await page.click('[data-settings-tab="roster"]');
  await page.waitForTimeout(160);
  await page.fill('#rosterTextarea', '姓名,班级\n张三,1班\n李四,1班\n王五,1班\n张三,2班');
  await page.waitForTimeout(250);
  check((await page.locator('#rosterCountLabel').textContent()).includes('3 / 200'), '名单文本会自动去重并只取姓名列');
  const chips = await page.locator('#rosterPreview .name-chip').allTextContents();
  check(JSON.stringify(chips) === JSON.stringify(['张三', '李四', '王五']), '名单预览显示 3 位同学');
  await page.click('.settings-footer [data-close-settings]');
  await page.waitForSelector('#settingsModal', { state: 'hidden', timeout: 3000 });
  await page.waitForTimeout(250);
  const kickerBefore = await page.locator('.random-kicker').textContent();
  check(kickerBefore.includes('0 / 3'), '看板同步显示本轮抽取进度');
  await page.click('[data-testid="draw-button"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="draw-button"]')?.textContent.includes('再抽一位'), null, { timeout: 5000 });
  const firstResult = await page.locator('[data-testid="random-result"]').textContent();
  check(['张三', '李四', '王五'].includes(firstResult), '随机点名抽取到名单内的同学');
  check((await page.locator('.random-kicker').textContent()).includes('1 / 3'), '不重复模式记录本轮已抽 1 人');
  await page.click('[data-testid="reset-round"]');
  await page.waitForTimeout(250);
  check((await page.locator('.random-kicker').textContent()).includes('0 / 3'), '重置本轮后抽取进度归零');

  // 4. 重要日子
  await page.click('#settingsBtn');
  await page.click('[data-settings-tab="dates"]');
  await page.waitForTimeout(160);
  const dateTenDaysLater = await page.evaluate(() => {
    const date = new Date();
    date.setDate(date.getDate() + 10);
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  });
  await page.fill('#newDateTitle', '期末考试');
  await page.fill('#newDateValue', dateTenDaysLater);
  await page.click('[data-setting-action="add-date"]');
  await page.waitForTimeout(250);
  check((await page.locator('#settingsContent .date-edit-row').count()) === 1, '可以添加一个倒数日');
  await page.click('.settings-footer [data-close-settings]');
  await page.waitForSelector('#settingsModal', { state: 'hidden', timeout: 3000 });
  await page.waitForTimeout(200);
  check((await page.locator('#datesCard .date-title').first().textContent()) === '期末考试', '重要日子同步出现在看板');
  check((await page.locator('#datesCard .date-days').first().textContent()).includes('还有 10 天'), '倒数日天数计算正确');

  // 5. 县级天气搜索与切换位置
  await openSettings('weather');
  await page.fill('#citySearchInput', '北京');
  await page.click('[data-setting-action="search-city"]');
  await page.waitForSelector('[data-setting-action="choose-city"]', { timeout: 4000 });
  const beijingResults = await page.locator('.city-result-name').allTextContents();
  check(beijingResults[0].includes('北京市') && beijingResults[0].includes('市级'), '搜索“北京”时直辖市排第一');
  check(beijingResults.some((name) => name.includes('东城区')), '搜索“北京”时列出下辖区');
  await page.fill('#citySearchInput', '东城区');
  await page.click('[data-setting-action="search-city"]');
  await page.waitForSelector('[data-setting-action="choose-city"]', { timeout: 4000 });
  const resultText = await page.locator('.city-result-name').first().textContent();
  check(resultText.includes('东城区') && resultText.includes('县级'), '完整区名可搜索并标记为县级');
  const resultMeta = await page.locator('.city-result-meta').first().textContent();
  check(resultMeta.includes('北京市'), '搜索结果展示所属直辖市');
  await page.locator('[data-setting-action="choose-city"]').first().click();
  await page.waitForFunction(() => document.querySelector('[data-testid="weather-location"]')?.textContent.includes('东城区'), null, { timeout: 8000 });
  await waitWeatherSettled();
  const countyLabel = await page.locator('#weatherCard .weather-city-button span').first().textContent();
  check(countyLabel.includes('东城区') && countyLabel.includes('北京市'), '选择区后看板显示区与直辖市位置');
  check((await page.locator('[data-testid="weather-temp"]').count()) === 1, '联网获取到当前天气');
  check((await page.locator('#weatherCard .forecast-tile').count()) === 5, '天气卡片显示 5 天预报');
  const weatherTemp = await page.locator('[data-testid="weather-temp"]').textContent();
  check(/\d/.test(weatherTemp), '天气温度包含数字');

  // 6. 外观与刷新持久化
  await page.click('[data-settings-tab="basic"]');
  await page.waitForTimeout(160);
  check((await page.locator('#settingQuote').count()) === 0, '设置中心已移除班级格言输入框');
  check((await page.locator('.daily-note-card').count()) === 1, '设置中心说明每日一言会自动更换');
  await page.click('[data-setting-action="theme"][data-value="dark"]');
  await page.click('[data-setting-action="accent"][data-value="teal"]');
  await page.waitForTimeout(250);
  check((await page.locator('html').getAttribute('data-theme')) === 'dark', '可以切换到深色主题');
  check((await page.locator('html').getAttribute('data-accent')) === 'teal', '可以切换到青绿强调色');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  check(await page.locator('#onboardingModal').isHidden(), '刷新后不会重复首次引导');
  check((await page.locator('html').getAttribute('data-theme')) === 'dark' && (await page.locator('html').getAttribute('data-accent')) === 'teal', '主题与强调色在刷新后保留');
  check((await page.locator('#className').textContent()) === '高三（7）班', '班级名称在刷新后保留');
  check((await page.locator('[data-testid="daily-quote"]').textContent()).trim() === dailyQuoteBefore, '刷新后同一天仍显示同一句每日一言');
  check((await page.locator('[data-testid="widget-daily-quote"]').textContent()).trim() === dailyQuoteBefore, '挂件页脚使用同一句每日一言');
  check((await page.locator('#rosterCountLabel').count()) === 0, '刷新后离开设置界面');

  // 7. 导出与恢复备份
  await openSettings('data');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 6000 }),
    page.click('[data-testid="export-data"]'),
  ]);
  const exportedPath = path.join(downloads, 'backup.json');
  await download.saveAs(exportedPath);
  const backup = JSON.parse(fs.readFileSync(exportedPath, 'utf8'));
  check(backup.app === 'ClassToolbox' && backup.schemaVersion === 1, '导出的备份具有正确的应用标识与版本');
  check(backup.data.roster.length === 3 && backup.data.roster.includes('王五'), '备份包含完整名单');
  check(backup.data.schedule.mon.length === 11 && backup.data.schedule.mon.some((entry) => entry.name === '班会'), '备份包含修改后的课表');
  check(backup.data.importantDates.length === 1 && backup.data.importantDates[0].title === '期末考试', '备份包含倒数日');
  check(backup.data.weather.location.name === '东城区' && backup.data.weather.location.adcode === '110101', '备份包含所选区及行政区代码');
  check(backup.data.weather.location.admin2 === '北京市', '备份包含所属直辖市');
  check(backup.data.settings.quote === undefined, '备份不再包含班级格言');
  check(backup.data.timer === undefined, '备份不包含临时计时器');
  await page.click('[data-settings-tab="basic"]');
  await page.waitForTimeout(160);
  await page.fill('#settingClassName', '临时测试班');
  await page.locator('#settingClassName').press('Tab');
  await page.waitForTimeout(240);
  check((await page.locator('#className').textContent()) === '临时测试班', '导入前修改班级名称生效');
  await page.click('[data-settings-tab="data"]');
  await page.waitForTimeout(160);
  await page.setInputFiles('#importFile', exportedPath);
  await page.waitForSelector('#confirmModal:not([hidden])', { timeout: 5000 });
  check((await page.locator('#confirmText').textContent()).includes('3 位同学'), '导入前确认弹窗展示备份摘要');
  await page.click('#confirmOk');
  await page.waitForSelector('#confirmModal', { state: 'hidden', timeout: 4000 });
  await page.waitForTimeout(400);
  check((await page.locator('#className').textContent()) === '高三（7）班', '恢复备份后班级名称回到备份内容');
  check((await page.locator('html').getAttribute('data-theme')) === 'dark', '恢复备份后保留备份中的主题');

  // 8. 课堂计时：离开计时面板后继续，到点提示
  await page.click('.settings-footer [data-close-settings]');
  await page.waitForSelector('#settingsModal', { state: 'hidden', timeout: 3000 });
  await page.waitForTimeout(220);
  await page.click('[data-action="tool-tab"][data-tool-tab="timer"]');
  await page.fill('#timerCustomMinutes', '1');
  await page.click('[data-action="timer-custom-set"]');
  await page.waitForTimeout(220);
  check((await page.locator('[data-testid="timer-digits"]').textContent()) === '01:00', '自定义 1 分钟计时生效');
  await page.click('[data-testid="timer-toggle"]');
  await page.waitForTimeout(1400);
  check((await page.locator('[data-testid="timer-toggle"]').textContent()).includes('暂停'), '计时器进入运行状态');
  let timerAdvanced = false;
  try {
    await page.waitForFunction(() => document.querySelector('[data-testid="timer-digits"]')?.textContent !== '01:00', null, { timeout: 5000, polling: 100 });
    timerAdvanced = true;
  } catch (error) {
    timerAdvanced = false;
  }
  check(timerAdvanced, '计时器运行后显示开始递减');
  await page.click('[data-action="tool-tab"][data-tool-tab="random"]');
  check((await page.locator('[data-testid="timer-digits"]').count()) === 0, '切换到点名面板后计时显示被隐藏');
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.toast')).some((node) => node.textContent.includes('时间到')), null, { timeout: 70000, polling: 200 });
  check(true, '离开计时面板约 1 分钟后仍会到点提示');
  await page.click('[data-action="tool-tab"][data-tool-tab="timer"]');
  await page.waitForTimeout(200);
  check((await page.locator('[data-testid="timer-digits"]').textContent()) === '00:00', '到点后计时显示 00:00');
  check((await page.locator('[data-testid="timer-toggle"]').textContent()).includes('再来一次'), '到点后按钮变为再来一次');
  await page.click('[data-testid="timer-toggle"]');
  await page.waitForTimeout(800);
  check((await page.locator('[data-testid="timer-toggle"]').textContent()).includes('暂停'), '到点后可以再次开始完整计时');
  await page.click('[data-action="timer-reset"]');
  await page.waitForTimeout(250);
  check((await page.locator('[data-testid="timer-digits"]').textContent()) === '01:00', '重置后恢复设定时长');

  // 9. 深色主题截图（便于人工检查）
  await page.click('#settingsBtn');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(project, 'screenshots', 'preview-settings-dark.png') });
  await page.click('.settings-footer [data-close-settings]');
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(project, 'screenshots', 'preview-dashboard-dark.png') });
  const darkSnapshot = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    accent: document.documentElement.dataset.accent,
    countdown: document.querySelector('[data-testid="countdown-days"]')?.textContent,
    weather: document.querySelector('[data-testid="weather-temp"]')?.textContent || null,
  }));
  check(darkSnapshot.theme === 'dark' && darkSnapshot.accent === 'teal', '截图时页面仍保持深色青绿主题');
} catch (error) {
  failed += 1;
  failures.push(`测试异常：${error.stack || error}`);
  console.error(`\nE2E 运行异常：${error.stack || error}`);
  try {
    await page.screenshot({ path: path.join(project, 'screenshots', 'e2e-failure.png') });
  } catch (screenshotError) {
    console.error(`无法保存失败截图：${screenshotError.message}`);
  }
} finally {
  if (browserErrors.length) {
    console.error(`\n浏览器错误：\n${browserErrors.join('\n')}`);
    failed += browserErrors.length;
    failures.push(...browserErrors);
  } else {
    console.log('\n浏览器控制台无错误。');
  }
  console.log(`\n结果：${passed} 项检查通过，${failed} 项失败。\n`);
  if (failed) {
    failures.forEach((failure, index) => console.error(`${index + 1}. ${failure}`));
  }
  await browser.close();
  server.close();
  process.exitCode = failed ? 1 : 0;
}
