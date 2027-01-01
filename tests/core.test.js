/* Node.js 核心逻辑测试：直接运行 node tests/core.test.js */
'use strict';

const core = require('../src/core.js');

let passed = 0;
const failures = [];

function assert(condition, message) {
  passed += 1;
  if (!condition) failures.push(message);
}

function equal(actual, expected, message) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  passed += 1;
  if (!ok) failures.push(`${message}（期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}）`);
}

function group(name, fn) {
  const before = passed;
  try {
    fn();
  } catch (error) {
    failures.push(`${name} 抛出异常：${error.stack || error}`);
  }
  process.stdout.write(`  ${name}: ${passed - before} 项\n`);
}

function throws(fn, messagePart, message) {
  let error = null;
  try {
    fn();
  } catch (caught) {
    error = caught;
  }
  assert(Boolean(error) && String(error.message).includes(messagePart), message);
}

const at = (y, m, d, h, min, s) => new Date(y, m - 1, d, h || 0, min || 0, s || 0);
const day = (y, m, d) => at(y, m, d);

console.log('\n班级工具箱 · 核心逻辑测试\n');

group('日期与高考倒计时', () => {
  equal(core.formatDate(day(2027, 1, 1)), '2027-01-01', '日期格式化');
  equal(core.formatDate(core.parseDate('2027-06-07')), '2027-06-07', '日期解析往返');
  assert(core.parseDate('2027-02-30') === null, '拒绝不存在的日期 2027-02-30');
  assert(core.parseDate('not-a-date') === null, '拒绝非法日期文本');
  equal(core.daysBetween(day(2027, 1, 1), day(2027, 6, 7)), 157, '1 月 1 日到 6 月 7 日为 157 天');
  equal(core.formatDate(core.addDays(day(2027, 1, 31), 1)), '2027-02-01', '跨月加一天');
  equal(core.dayKey(day(2027, 1, 1)), 'fri', '2027-01-01 是周五');
  equal(core.weekdayCN(day(2027, 1, 3)), '星期日', '星期中文名');

  equal(core.formatDate(core.nextGaokaoTarget(day(2027, 1, 1))), '2027-06-07', '元旦指向当年高考');
  equal(core.formatDate(core.nextGaokaoTarget(day(2027, 6, 7))), '2027-06-07', '高考当天仍是当年');
  equal(core.formatDate(core.nextGaokaoTarget(day(2027, 6, 10))), '2027-06-07', '6 月 10 日仍显示本届');
  equal(core.formatDate(core.nextGaokaoTarget(day(2027, 6, 11))), '2028-06-07', '6 月 11 日自动顺延');
  equal(core.formatDate(core.nextGaokaoTarget(day(2027, 12, 31))), '2028-06-07', '年末指向明年高考');

  const autoState = { countdown: { auto: true, label: '任意', targetDate: '2030-01-01' } };
  const info = core.resolveCountdown(autoState, at(2027, 1, 1, 21, 10));
  equal(info.days, 157, '元旦显示 157 天');
  equal([info.year, info.label, info.targetDate, info.auto], [2027, '高考', '2027-06-07', true], '自动模式忽略旧日期和名称');
  equal(core.resolveCountdown(autoState, at(2027, 6, 8, 8, 0)).days, 0, '高考期间倒计时为 0');
  assert(core.resolveCountdown(autoState, at(2027, 6, 8, 8, 0)).isPast === true, '高考后考期内标记已过');

  const custom = core.resolveCountdown({ countdown: { auto: false, label: '期末考试', targetDate: '2027-02-01' } }, day(2027, 1, 1));
  equal([custom.days, custom.label, custom.year], [31, '期末考试', 2027], '自定义倒数日');
  const past = core.resolveCountdown({ countdown: { auto: false, label: '校运会', targetDate: '2026-12-01' } }, day(2027, 1, 1));
  equal([past.days, past.isPast], [0, true], '自定义日期过去后不再产生负数天数');

  const normalized = core.normalizeState({
    settings: { className: '  高二（3）班  ', theme: 'midnight', accent: 'gold', autoStart: true },
    countdown: { auto: true, label: '实验', targetDate: '2031-03-01' },
  }, day(2027, 1, 1));
  equal([normalized.settings.className, normalized.settings.theme, normalized.settings.accent], ['高二（3）班', 'light', 'orange'], '设置规范化与非法主题回退');
  equal([normalized.countdown.label, normalized.countdown.targetDate], ['高考', '2027-06-07'], '自动倒计时规范化');
  assert(normalized.settings.autoStart === true, '保留桌面行为布尔值');
});

group('每日一言', () => {
  equal(core.VERSION, '1.2.0', '应用版本为 1.2.0');
  equal(core.DAILY_QUOTES.length, 60, '内置 60 句每日一言');
  assert(core.DAILY_QUOTES.every((item) => item.text && item.source), '每句每日一言都有正文与出处');
  equal(new Set(core.DAILY_QUOTES.map((item) => item.text)).size, 60, '60 句每日一言不重复');
  assert(core.DAILY_QUOTES.every((item) => item.text.length <= 24), '每日一言正文长度适合卡片展示');

  const morning = core.getDailyQuote(at(2027, 1, 1, 7, 30));
  const evening = core.getDailyQuote(at(2027, 1, 1, 22, 30));
  equal([morning.text, morning.source, morning.date], [evening.text, evening.source, evening.date], '同一天不同时间显示同一句');
  equal([morning.month, morning.day, morning.date], [1, 1, '2027-01-01'], '每日一言带当天日期');
  const nextDay = core.getDailyQuote(day(2027, 1, 2));
  equal(nextDay.index, (morning.index + 1) % 60, '跨过零点后按顺序换下一句');
  assert(nextDay.text !== morning.text, '相邻两天显示不同句子');
  const cycle = new Set();
  for (let offset = 0; offset < 120; offset += 1) {
    cycle.add(core.getDailyQuote(core.addDays(day(2027, 1, 1), offset)).index);
  }
  equal(cycle.size, 60, '连续 120 天覆盖全部 60 句并循环');
});

group('课表编辑与实时状态', () => {
  const template = core.weekdayTemplate();
  equal(template.length, 10, '示例作息每天 10 节');
  equal(template[0], { start: '07:20', end: '07:50', name: '早读' }, '示例作息第一节课');

  const normalized = core.normalizeScheduleEntries([
    { start: '09:00', end: '09:45', name: '  数学  ' },
    { start: '08:00', end: '07:30', name: '时间倒退' },
    { start: '07:30', end: '08:15', name: '语文' },
    { start: '10:00', end: '10:45', name: '' },
  ]);
  equal(normalized, [
    { start: '07:30', end: '08:15', name: '语文' },
    { start: '09:00', end: '09:45', name: '数学' },
  ], '课表过滤非法项并按时间排序');
  assert(core.parseClock('24:00') === null, '拒绝 24:00');
  assert(core.parseClock('7:05') === 425, '支持单位小时时间');
  equal(core.formatClock(445), '07:25', '分钟转时间');

  assert(core.validateScheduleEntries([{ start: '08:00', end: '08:45', name: '语文' }, { start: '08:55', end: '09:40', name: '数学' }]).ok, '正常课表通过校验');
  assert(!core.validateScheduleEntries([{ start: '09:00', end: '08:00', name: '倒置' }]).ok, '倒置时间被校验拒绝');
  assert(!core.validateScheduleEntries([{ start: '08:00', end: '08:45', name: '' }]).ok, '空课程名被拒绝');
  const overlap = core.validateScheduleEntries([{ start: '08:00', end: '08:50', name: '语文' }, { start: '08:45', end: '09:30', name: '数学' }]);
  assert(!overlap.ok && overlap.message.includes('重叠'), '重叠课程被拒绝');
  assert(core.validateScheduleEntries([{ start: '08:00', end: '08:45', name: '语文' }, { start: '08:45', end: '09:30', name: '数学' }]).ok, '首尾衔接不算重叠');
  equal(core.suggestCourseInterval([]), { start: '08:00', end: '08:45' }, '空课表建议第一节课');
  equal(core.suggestCourseInterval([{ start: '18:40', end: '21:20', name: '晚自习' }]), { start: '21:30', end: '22:15' }, '新增课程接在最后一节之后');

  const entries = template.slice(0, 2);
  const rest = core.getScheduleStatus([], at(2027, 1, 2, 9, 0));
  equal([rest.state, rest.badge], ['rest', '休息日'], '无课程日显示休息日');
  const before = core.getScheduleStatus(entries, at(2027, 1, 1, 7, 0));
  equal([before.state, before.badge, before.next.name, before.remainingSeconds], ['before', '课前准备', '早读', 1200], '课前状态与倒计时');
  assert(before.current === null && before.progress === 0, '课前没有当前课程');

  const inClass = core.getScheduleStatus(entries, at(2027, 1, 1, 7, 25));
  equal([inClass.state, inClass.current.name, inClass.next.name, inClass.remainingSeconds], ['class', '早读', '语文', 1500], '上课状态：当前课程、下一节与剩余时间');
  assert(Math.abs(inClass.progress - 1 / 6) < 1e-9, '上课 5 分钟时进度为 1/6');
  const classEnd = core.getScheduleStatus(entries, at(2027, 1, 1, 7, 50));
  equal([classEnd.state, classEnd.current.name, classEnd.next.name, classEnd.remainingSeconds], ['break', '早读', '语文', 600], '下课瞬间进入课间');
  const nextStart = core.getScheduleStatus(entries, at(2027, 1, 1, 8, 0));
  equal([nextStart.state, nextStart.current.name, nextStart.remainingSeconds], ['class', '语文', 2700], '下一节开始瞬间进入上课');
  const after = core.getScheduleStatus(entries, at(2027, 1, 1, 12, 0));
  equal([after.state, after.badge, after.current, after.next], ['after', '今日课后', null, null], '最后一节结束后显示课后');

  const fullDay = core.getScheduleStatus(template, at(2027, 1, 1, 21, 10));
  equal([fullDay.state, fullDay.current.name, fullDay.remainingSeconds, fullDay.next, fullDay.progress], ['class', '晚自习', 600, null, 0.9375], '晚自习剩余 10 分钟');

  const fridayNight = core.getNextCourseAcrossDays(core.defaultSchedule(), at(2027, 1, 1, 22, 0));
  equal([fridayNight.entry.name, fridayNight.dayOffset, fridayNight.dayKey], ['早读', 3, 'mon'], '周五晚找到下周一第一节课');
  const sunday = core.getNextCourseAcrossDays(core.defaultSchedule(), at(2027, 1, 3, 9, 0));
  equal([sunday.entry.name, sunday.dayOffset], ['早读', 1], '周日找到周一第一节课');
  assert(core.getNextCourseAcrossDays({ mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }, day(2027, 1, 1)) === null, '整周无课返回 null');

  const source = {
    mon: [{ start: '08:00', end: '08:45', name: '语文' }],
    tue: [{ start: '09:00', end: '09:45', name: '数学' }],
    wed: [],
    thu: [],
    fri: [],
    sat: [{ start: '10:00', end: '11:00', name: '社团' }],
    sun: [],
  };
  const copied = core.copyDayToWeekdays(source, 'mon');
  equal(copied.mon, copied.tue, '复制后周二与周一相同');
  equal(copied.fri[0].name, '语文', '复制到周五');
  equal(copied.sat[0].name, '社团', '复制不会改动周末');
  copied.tue[0].name = '修改';
  equal(source.tue[0].name, '数学', '复制使用深拷贝不污染原课表');

  equal(core.formatRemaining(0), '即将结束', '剩余 0 秒文案');
  equal(core.formatRemaining(30), '还剩 30 秒', '不足一分钟按秒显示');
  equal(core.formatRemaining(60), '还剩 1 分钟', '一分钟取整');
  equal(core.formatRemaining(3601), '还剩 1 小时 1 分钟', '超过一小时显示小时');
});

group('名单导入与随机抽取', () => {
  equal(core.cleanName('  “张三”  '), '张三', '清除首尾空白与包裹姓名的引号');
  equal(core.cleanName('  李   四  '), '李 四', '折叠内部连续空白');
  equal(core.parseRosterText('张三\n李四\n张三\n\n王五'), ['张三', '李四', '王五'], '纯文本名单去重去空行');
  equal(core.parseRosterText('姓名\n张三\n李四'), ['张三', '李四'], '带姓名单列头自动忽略');
  equal(core.parseRosterText('姓名,班级,学号\n张三,1班,01\n李四,1班,02'), ['张三', '李四'], '带多列 CSV 只取姓名列');
  equal(core.parseRosterText('张三,李四'), ['张三', '李四'], '单行逗号名单');
  equal(core.parseRosterText('\uFEFF张三，李四、王五；赵六\t钱七'), ['张三', '李四', '王五', '赵六', '钱七'], '混用中英文分隔符');
  const many = Array.from({ length: 205 }, (_, i) => `同学${i}`);
  equal(core.sanitizeRoster(many).length, 200, '名单上限 200 人');
  equal(core.sanitizeRoster(['张三', '张三', '', '李四']), ['张三', '李四'], '规范化名单去重');

  equal(core.remainingCandidates(['甲', '乙', '丙'], ['乙']), ['甲', '丙'], '本轮剩余名单');
  let result = core.drawName(['甲', '乙', '丙'], [], true, () => 0);
  equal([result.name, result.drawn], ['甲', ['甲']], '不重复模式抽中第一个');
  result = core.drawName(['甲', '乙', '丙'], ['甲'], true, () => 0.5);
  equal([result.name, result.drawn], ['丙', ['甲', '丙']], '不重复模式排除已抽同学');
  result = core.drawName(['甲', '乙'], [], false, () => 0);
  equal([result.name, result.drawn], ['甲', []], '可重复模式不记录已抽');
  result = core.drawName(['甲', '乙'], ['甲'], false, () => 0);
  equal([result.name, result.drawn], ['甲', ['甲']], '可重复模式仍可抽到本轮已抽过的同学，且不改写已有记录');
  result = core.drawName(['甲', '乙'], ['甲', '乙'], true, () => 0.5);
  equal([result.exhausted, result.name, result.drawn], [true, null, ['甲', '乙']], '本轮抽完返回 exhausted');
  result = core.drawName(['甲', '乙', '丙'], [], true, () => 1);
  equal(result.name, '丙', '随机数为 1 时安全取最后一人');
  result = core.drawName([], [], true, () => 0);
  equal([result.exhausted, result.name], [true, null], '空名单不会抛异常');

  const pruned = core.prunePicker(['张三', '李四'], { noRepeat: true, drawn: ['张三', '王五'], lastResult: '王五' });
  equal(pruned, { noRepeat: true, drawn: ['张三'], lastResult: '' }, '名单变化后清理失效抽签记录');
  equal(core.prunePicker(['张三'], { noRepeat: false, drawn: ['张三'], lastResult: '张三' }), { noRepeat: false, drawn: [], lastResult: '张三' }, '关闭不重复模式时清空本轮记录');
});

group('课堂计时状态机', () => {
  const t0 = 1_700_000_000_000;
  const initial = core.normalizeTimer({});
  equal([initial.state, initial.durationMs, initial.remainingMs, initial.endsAt], ['idle', 300000, 300000, null], '默认 5 分钟计时');
  equal(core.normalizeTimer({ durationMs: 1000 }).durationMs, 60000, '时长下限 1 分钟');
  equal(core.normalizeTimer({ durationMs: 99_999_999 }).durationMs, 10_800_000, '时长上限 180 分钟');
  const short = core.setTimerDuration(initial, 60000);
  equal([short.durationMs, short.remainingMs, short.state], [60000, 60000, 'idle'], '设定 1 分钟');
  const running = core.startTimer(short, t0);
  equal([running.state, running.remainingMs, running.endsAt], ['running', 60000, t0 + 60000], '开始计时记录绝对结束时间');
  equal(core.timerRemaining(running, t0 + 15000), 45000, '运行中计算剩余毫秒');
  assert(Math.abs(core.timerProgress(running, t0 + 15000) - 0.25) < 1e-9, '运行 15 秒进度 25%');
  const paused = core.pauseTimer(running, t0 + 20000);
  equal([paused.state, paused.remainingMs, paused.endsAt], ['paused', 40000, null], '暂停保存剩余时间');
  const resumed = core.startTimer(paused, t0 + 120000);
  equal([resumed.state, resumed.remainingMs, resumed.endsAt], ['running', 40000, t0 + 160000], '继续计时以暂停时剩余时间重算截止');
  const autoFinished = core.pauseTimer(resumed, t0 + 200000);
  equal([autoFinished.state, autoFinished.remainingMs], ['finished', 0], '超时后暂停转为完成');
  const due = core.reconcileTimer(resumed, t0 + 160000);
  equal([due.state, due.remainingMs, due.endsAt], ['finished', 0, null], '到点自动完成');
  const finishedAgain = core.startTimer(due, t0 + 300000);
  equal([finishedAgain.state, finishedAgain.remainingMs, finishedAgain.endsAt], ['running', 60000, t0 + 360000], '完成后再次开始使用完整时长');
  const reset = core.resetTimer(finishedAgain);
  equal([reset.state, reset.remainingMs, reset.endsAt], ['idle', 60000, null], '重置回到设定时长');

  equal(core.formatTimer(300000), '05:00', '格式化 5 分钟');
  equal(core.formatTimer(59000), '00:59', '余 59 秒向上取整显示');
  equal(core.formatTimer(0), '00:00', '归零显示');
  equal(core.formatTimer(3_600_000), '01:00:00', '超过一小时带小时');
  const brokenRunning = core.normalizeTimer({ state: 'running', durationMs: 60000, remainingMs: 60000, endsAt: null });
  equal([brokenRunning.state, brokenRunning.endsAt], ['idle', null], '缺失截止时间的运行态回退为空闲');
});

group('天气、风级与空气质量', () => {
  equal(core.weatherCodeInfo(0), { label: '晴', icon: 'clear' }, 'WMO 0 晴');
  equal(core.weatherCodeInfo(61), { label: '小雨', icon: 'rain' }, 'WMO 61 小雨');
  equal(core.weatherCodeInfo(95), { label: '雷阵雨', icon: 'thunder' }, 'WMO 95 雷阵雨');
  equal(core.weatherCodeInfo(999), { label: '未知天气', icon: 'cloudy' }, '未知天气码回退');
  equal(core.windDirectionName(0), '北风', '0 度为北风');
  equal(core.windDirectionName(45), '东北风', '45 度为东北风');
  equal(core.windDirectionName(359), '北风', '359 度归北风');
  equal(core.beaufortLevel(0.1), 0, '0.1 m/s 为 0 级');
  equal(core.beaufortLevel(1.46), 1, '1.46 m/s 为 1 级');
  equal(core.beaufortLevel(5.4), 3, '5.4 m/s 为 3 级');
  equal(core.beaufortLevel(5.5), 4, '5.5 m/s 起进入 4 级');
  equal(core.beaufortLevel(100), 17, '风速上限 17 级');
  equal(core.airQuality(35), { label: '优', tone: 'good', value: 35 }, 'PM2.5 35 为优');
  equal(core.airQuality(36).label, '良', 'PM2.5 36 为良');
  equal(core.airQuality(76).label, '轻度污染', 'PM2.5 76 轻度污染');
  equal(core.airQuality(116).label, '中度污染', 'PM2.5 116 中度污染');
  equal(core.airQuality(151).label, '重度污染', 'PM2.5 151 重度污染');
  equal(core.airQuality(251).label, '严重污染', 'PM2.5 251 严重污染');
  assert(core.airQuality(null) === null, '缺少 PM2.5 返回 null');

  const location = { latitude: 30.66667, longitude: 104.06667 };
  const forecastUrl = core.buildForecastUrl(location);
  assert(forecastUrl.startsWith('https://api.open-meteo.com/v1/forecast?'), '预报接口地址');
  assert(forecastUrl.includes('forecast_days=5') && forecastUrl.includes('wind_speed_unit=ms'), '预报请求 5 天并采用 m/s');
  assert(decodeURIComponent(forecastUrl).includes('weather_code') && forecastUrl.includes('pm2_5') === false, '预报请求天气实况字段');
  assert(core.buildAirUrl(location).includes('current=pm2_5'), '空气质量接口请求 pm2_5');

  const forecast = {
    __location: location,
    current: {
      temperature_2m: 6.52,
      apparent_temperature: 3.71,
      relative_humidity_2m: 65,
      wind_speed_10m: 1.46,
      wind_direction_10m: 45,
      weather_code: 51,
      is_day: 0,
      precipitation: 0,
      surface_pressure: 1012.3,
    },
    daily: {
      time: ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06'],
      weather_code: [51, 2, 0, 61, 3, 0],
      temperature_2m_max: [7.1, 8.2, 9.1, 6.3, 5.5, 8.8],
      temperature_2m_min: [-4.2, -3.5, -2.1, -1.0, -2.2, -0.8],
      precipitation_probability_max: [10, 20, 0, 65, 30, 0],
    },
  };
  const cache = core.parseForecastData(forecast, { current: { pm2_5: 63.3 } }, at(2027, 1, 1, 21, 0));
  equal(cache.daily.length, 5, '预报只保留 5 天');
  equal([cache.current.temperature, cache.current.feelsLike, cache.current.humidity, cache.current.code], [6.5, 3.7, 65, 51], '实况字段与一位小数');
  equal([cache.current.windDirection, cache.current.isDay], [45, false], '风向与昼夜字段');
  equal(cache.air, { pm25: 63.3 }, '空气质量字段');
  equal(cache.locationKey, '30.6667,104.0667', '缓存绑定坐标');
  throws(() => core.parseForecastData({ ...forecast, daily: { ...forecast.daily, time: [] } }, null, new Date()), '没有可用', '空预报日列表抛出错误');
  throws(() => core.parseForecastData({ current: {}, daily: {} }, null, new Date()), '格式不完整', '不完整预报数据抛出可读错误');

  assert(core.validateWeatherCache(cache, location) !== null, '匹配城市的缓存有效');
  assert(core.validateWeatherCache(cache, { latitude: 39.9, longitude: 116.4 }) === null, '换城市后旧缓存失效');
  assert(core.validateWeatherCache({ ...cache, fetchedAt: 'bad' }, location) === null, '非法抓取时间缓存失效');
  assert(core.weatherCacheAge(cache, at(2027, 1, 1, 21, 30)) === 30 * 60 * 1000, '缓存年龄计算');
  const shanghai = { name: '成都', admin1: '四川', country: '中国' };
  equal(core.locationLabel(shanghai), '成都 · 四川', '城市显示名');
  equal(core.locationLabel({ name: '巴黎', country: '法国' }), '巴黎 · 法国', '国外城市显示国家');
  equal(core.sanitizeLocation({ name: '坏城市', latitude: 500, longitude: 0 }).name, '北京', '非法坐标回退默认城市');

  const county = core.sanitizeLocation({
    name: '西湖区',
    admin1: '浙江省',
    admin2: '杭州市',
    admin3: '',
    country: '中国',
    latitude: 30.259242,
    longitude: 120.130396,
    timezone: 'Asia/Shanghai',
    source: 'search',
    adcode: '330106',
    level: 'county',
    precision: 'county',
    distanceKm: null,
  });
  equal([county.name, county.admin1, county.admin2, county.adcode], ['西湖区', '浙江省', '杭州市', '330106'], '县级位置字段完整保留');
  equal([county.level, county.precision, county.source], ['county', 'county', 'search'], '县级位置精度与来源');
  equal(core.locationLabel(county), '西湖区 · 杭州市 · 浙江省', '县级完整显示层级');
  equal(core.locationLabel({ name: '东城区', admin1: '北京市', admin2: '北京市', country: '中国' }), '东城区 · 北京市', '直辖市县区不重复显示省市');
  equal(core.locationLabel({ name: '北京', admin1: '北京市', country: '中国' }), '北京', '旧版默认城市标签保持简洁');
  const gpsCounty = core.sanitizeLocation({ ...county, latitude: 30.2741, longitude: 120.1551, source: 'gps', distanceKm: 2.9 });
  equal([gpsCounty.source, gpsCounty.distanceKm, gpsCounty.latitude, gpsCounty.longitude], ['gps', 2.9, 30.2741, 120.1551], '自动定位保留精确坐标与最近县距离');
  equal(core.sanitizeLocation({ ...county, adcode: 'bad', level: 'galaxy', precision: 'star' }).level, 'city', '非法行政区级别回退为市级');
});

group('重要日子', () => {
  const now = at(2027, 1, 1, 12, 0);
  const items = core.getDateCountdowns([
    { id: 'past2', title: '开学', date: '2026-12-20' },
    { id: 'future2', title: '二模', date: '2027-04-01' },
    { id: 'today', title: '元旦', date: '2027-01-01' },
    { id: 'future1', title: '月考', date: '2027-01-15' },
    { id: 'past1', title: '校庆', date: '2026-12-30' },
  ], now);
  equal(items.map((item) => item.id), ['today', 'future1', 'future2', 'past1', 'past2'], '重要日子按今天、未来由近到远、过去由近到远排序');
  equal([items[0].daysLabel, items[1].daysLabel, items[3].daysLabel], ['就是今天', '还有 14 天', '已过 2 天'], '倒数日与已过日期文字');
  assert(items[3].isPast && items[1].isToday === false && items[0].isToday, '重要日子状态标记');

  const cleaned = core.sanitizeImportantDates([
    { id: 'same', title: ' 第一次模拟考试 ', date: '2027-03-01' },
    { id: 'same', title: '第二次模拟考试', date: '2027-04-01' },
    { id: 'bad', title: '不存在的日期', date: '2027-02-30' },
    { id: 'empty', title: '   ', date: '2027-05-01' },
    ...Array.from({ length: 10 }, (_, i) => ({ id: `x${i}`, title: `日子${i}`, date: '2027-05-10' })),
  ], now);
  equal(cleaned.length, 8, '重要日子最多保留 8 个');
  equal([cleaned[0].title, cleaned[1].id], ['第一次模拟考试', 'same_1'], '清理标题并保证 ID 唯一');
});

group('状态、备份与恢复', () => {
  const defaults = core.createDefaultState(at(2027, 1, 1, 21, 10));
  equal([defaults.onboarded, defaults.roster.length, defaults.importantDates.length], [false, 0, 0], '首次状态：未引导、空名单、空倒数日');
  equal([defaults.schedule.mon.length, defaults.schedule.sat.length], [10, 0], '默认课表为工作日示例');
  equal([defaults.countdown.auto, defaults.countdown.targetDate, defaults.weather.location.name], [true, '2027-06-07', '北京'], '默认倒计时与天气城市');
  equal([defaults.picker.noRepeat, defaults.timer.state], [true, 'idle'], '默认不重复抽取与计时状态');
  assert(!('quote' in defaults.settings), '默认设置中不再有班级格言');
  equal(core.DISPLAY_MODES, ['dashboard', 'widget', 'bar'], '显示模式包含看板、挂件与顶部课表');
  equal(['dashboard', 'widget', 'bar'].map(core.nextDisplayMode), ['widget', 'bar', 'dashboard'], '显示模式按看板 → 挂件 → 顶部课表循环');
  equal(core.normalizeState({ settings: { mode: 'bar' } }, day(2027, 1, 1)).settings.mode, 'bar', '规范化保留顶部课表模式');
  equal(core.normalizeState({ settings: { mode: 'unknown' } }, day(2027, 1, 1)).settings.mode, 'dashboard', '未知显示模式回退到完整看板');

  const custom = core.normalizeState({
    onboarded: true,
    settings: { className: '高三（2）班', quote: '慢慢来，比较快。', theme: 'dark', accent: 'teal', topmost: true, locked: true, mode: 'widget', autoStart: true },
    countdown: { auto: false, label: '期末考试', targetDate: '2027-02-01' },
    schedule: { mon: [{ start: '08:00', end: '08:45', name: '语文' }], tue: [] },
    roster: ['张三', '李四', '张三'],
    picker: { noRepeat: true, drawn: ['张三', '不存在'], lastResult: '不存在' },
    importantDates: [{ id: 'a1', title: '月考', date: '2027-01-15' }],
    weather: {
      location: { name: '成都', admin1: '四川', country: '中国', latitude: 30.66667, longitude: 104.06667, timezone: 'Asia/Shanghai', source: 'search' },
      cache: null,
    },
  }, at(2027, 1, 1));
  equal([custom.settings.theme, custom.settings.accent, custom.settings.mode, custom.settings.topmost], ['dark', 'teal', 'widget', true], '规范化保留外观和桌面状态');
  assert(!('quote' in custom.settings), '升级时忽略旧版本保存的班级格言');
  equal([custom.roster, custom.picker.drawn, custom.picker.lastResult], [['张三', '李四'], ['张三'], ''], '规范化清理抽签引用');
  equal([custom.schedule.mon.length, custom.schedule.tue.length], [1, 0], '规范化课表各天');

  const payload = core.exportPayload(custom, at(2027, 1, 1, 22, 0));
  equal([payload.app, payload.schemaVersion, payload.data.settings.theme, payload.data.roster.length], ['ClassToolbox', 1, 'dark', 2], '导出备份头部与数据');
  assert(payload.data.timer === undefined, '备份不包含临时计时状态');
  assert(payload.data.settings.topmost === undefined && payload.data.settings.mode === undefined, '备份不包含桌面宿主窗口状态');
  assert(payload.data.settings.quote === undefined, '备份不再包含班级格言');
  assert(payload.data.weather.cache === undefined, '备份不包含天气缓存');

  const restored = core.importPayload(JSON.stringify(payload), at(2027, 1, 2, 8, 0));
  equal([restored.onboarded, restored.settings.className, restored.settings.theme, restored.settings.accent], [true, '高三（2）班', 'dark', 'teal'], '导入恢复班级与外观');
  equal([restored.roster, restored.importantDates[0].title, restored.schedule.mon[0].name, restored.schedule.sat.length], [['张三', '李四'], '月考', '语文', 0], '导入恢复名单、倒数日、课表');
  equal([restored.countdown.auto, restored.countdown.label, restored.countdown.targetDate], [false, '期末考试', '2027-02-01'], '导入恢复自定义倒计时');
  equal([restored.weather.location.name, restored.weather.location.latitude, restored.weather.cache], ['成都', 30.6667, null], '导入恢复城市并清空天气缓存');
  equal([restored.picker.noRepeat, restored.picker.drawn, restored.timer.state], [true, [], 'idle'], '导入后抽签与计时从干净状态开始');

  const legacyPayload = JSON.parse(JSON.stringify(payload));
  legacyPayload.data.settings.quote = '旧版本保存的班级格言';
  const legacyRestored = core.importPayload(JSON.stringify(legacyPayload), at(2027, 1, 2, 8, 0));
  assert(!('quote' in legacyRestored.settings), '旧版 v1 备份的格言字段在导入时被忽略');
  equal(legacyRestored.settings.className, '高三（2）班', '旧版 v1 备份仍可恢复其他设置');

  throws(() => core.importPayload('{bad json', new Date()), '不是有效的 JSON', '损坏 JSON 给出中文错误');
  throws(() => core.importPayload(JSON.stringify({ app: 'Other', schemaVersion: 1, data: {} }), new Date()), '不是班级工具箱', '非本应用备份被拒绝');
  throws(() => core.importPayload(JSON.stringify({ app: 'ClassToolbox', schemaVersion: 99, data: {} }), new Date()), '版本不匹配', '未来版本备份被拒绝');

  const huge = JSON.parse(JSON.stringify(payload));
  huge.data.roster = Array.from({ length: 300 }, (_, i) => `同学${i}`);
  huge.data.importantDates = Array.from({ length: 20 }, (_, i) => ({ id: `d${i}`, title: `日子${i}`, date: '2027-05-01' }));
  const clamped = core.importPayload(JSON.stringify(huge), new Date());
  equal([clamped.roster.length, clamped.importantDates.length], [200, 8], '导入时同样限制名单和倒数日上限');

  const cacheState = core.normalizeState({
    weather: {
      location: { name: '成都', admin1: '四川', country: '中国', latitude: 30.66667, longitude: 104.06667, timezone: 'Asia/Shanghai', source: 'search' },
      cache: {
        fetchedAt: new Date().toISOString(),
        locationKey: '39.9042,116.4074',
        current: { temperature: 20, code: 0 },
        daily: [{ date: '2027-01-01', code: 0, min: 10, max: 20 }],
      },
    },
  }, at(2027, 1, 1));
  assert(cacheState.weather.cache === null, '本地状态中与城市不匹配的缓存会被丢弃');
});

console.log(`\n结果：${passed} 项断言通过，${failures.length} 项失败。\n`);

if (failures.length) {
  failures.forEach((failure, index) => {
    console.error(`  ${index + 1}. ${failure}`);
  });
  process.exit(1);
}
