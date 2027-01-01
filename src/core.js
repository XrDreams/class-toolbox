/*!
 * 班级工具箱 · 数据与规则核心
 * 纯本地逻辑，不依赖 DOM 或网络，可直接在浏览器和 Node.js 中测试。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.ClassToolboxCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCHEMA_VERSION = 1;
  const STORAGE_KEY = 'classToolbox.v1';
  const APP_ID = 'ClassToolbox';
  const VERSION = '1.2.0';

  const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const DAY_LABELS = {
    mon: '周一',
    tue: '周二',
    wed: '周三',
    thu: '周四',
    fri: '周五',
    sat: '周六',
    sun: '周日',
  };
  const WEEKDAY_LABELS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const THEMES = ['light', 'dark'];
  const ACCENTS = ['orange', 'indigo', 'teal', 'pink'];
  const DISPLAY_MODES = Object.freeze(['dashboard', 'widget', 'bar']);
  const ACCENT_LABELS = { orange: '暖橙', indigo: '靛蓝', teal: '青绿', pink: '樱粉' };
  const THEME_LABELS = { light: '浅色', dark: '深色' };

  const ROSTER_MAX = 200;
  const IMPORTANT_MAX = 8;
  const DEFAULT_CLASS_NAME = '高三（1）班';
  const DEFAULT_TIMER_MS = 5 * 60 * 1000;
  const TIMER_MIN_MS = 60 * 1000;
  const TIMER_MAX_MS = 180 * 60 * 1000;
  const WEATHER_FORECAST_DAYS = 5;
  const WEATHER_CACHE_MAX_AGE_MS = 30 * 60 * 1000;

  const DEFAULT_WEATHER_LOCATION = Object.freeze({
    name: '北京',
    admin1: '北京市',
    admin2: '',
    admin3: '',
    country: '中国',
    latitude: 39.9042,
    longitude: 116.4074,
    timezone: 'Asia/Shanghai',
    source: 'default',
    adcode: '',
    level: 'city',
    precision: 'city',
    distanceKm: null,
  });

  const HEADER_NAMES = new Set(['姓名', '名字', '学生姓名', 'name', 'student', 'studentname']);

  // 公版古典诗文与勤学名句。按自然日顺序轮换，完全离线，无需用户编辑。
  const DAILY_QUOTES = Object.freeze([
    { text: '学而时习之，不亦说乎？', source: '《论语》' },
    { text: '知之者不如好之者，好之者不如乐之者。', source: '《论语》' },
    { text: '三人行，必有我师焉。', source: '《论语》' },
    { text: '士不可以不弘毅，任重而道远。', source: '《论语》' },
    { text: '千里之行，始于足下。', source: '老子' },
    { text: '合抱之木，生于毫末。', source: '老子' },
    { text: '天行健，君子以自强不息。', source: '《周易》' },
    { text: '地势坤，君子以厚德载物。', source: '《周易》' },
    { text: '不积跬步，无以至千里。', source: '荀子' },
    { text: '锲而不舍，金石可镂。', source: '荀子' },
    { text: '青，取之于蓝，而青于蓝。', source: '荀子' },
    { text: '路漫漫其修远兮，吾将上下而求索。', source: '屈原' },
    { text: '亦余心之所善兮，虽九死其犹未悔。', source: '屈原' },
    { text: '长风破浪会有时，直挂云帆济沧海。', source: '李白' },
    { text: '天生我材必有用，千金散尽还复来。', source: '李白' },
    { text: '大鹏一日同风起，扶摇直上九万里。', source: '李白' },
    { text: '欲穷千里目，更上一层楼。', source: '王之涣' },
    { text: '海内存知己，天涯若比邻。', source: '王勃' },
    { text: '穷且益坚，不坠青云之志。', source: '王勃' },
    { text: '会当凌绝顶，一览众山小。', source: '杜甫' },
    { text: '读书破万卷，下笔如有神。', source: '杜甫' },
    { text: '业精于勤，荒于嬉；行成于思，毁于随。', source: '韩愈' },
    { text: '书山有路勤为径，学海无涯苦作舟。', source: '古语' },
    { text: '不畏浮云遮望眼，自缘身在最高层。', source: '王安石' },
    { text: '千磨万击还坚劲，任尔东西南北风。', source: '郑燮' },
    { text: '咬定青山不放松，立根原在破岩中。', source: '郑燮' },
    { text: '沉舟侧畔千帆过，病树前头万木春。', source: '刘禹锡' },
    { text: '千淘万漉虽辛苦，吹尽狂沙始到金。', source: '刘禹锡' },
    { text: '博观而约取，厚积而薄发。', source: '苏轼' },
    { text: '旧书不厌百回读，熟读深思子自知。', source: '苏轼' },
    { text: '但愿人长久，千里共婵娟。', source: '苏轼' },
    { text: '山重水复疑无路，柳暗花明又一村。', source: '陆游' },
    { text: '纸上得来终觉浅，绝知此事要躬行。', source: '陆游' },
    { text: '古人学问无遗力，少壮工夫老始成。', source: '陆游' },
    { text: '问渠那得清如许？为有源头活水来。', source: '朱熹' },
    { text: '少年易老学难成，一寸光阴不可轻。', source: '朱熹' },
    { text: '盛年不重来，一日难再晨。', source: '陶渊明' },
    { text: '及时当勉励，岁月不待人。', source: '陶渊明' },
    { text: '采菊东篱下，悠然见南山。', source: '陶渊明' },
    { text: '志当存高远。', source: '诸葛亮' },
    { text: '静以修身，俭以养德。', source: '诸葛亮' },
    { text: '非淡泊无以明志，非宁静无以致远。', source: '诸葛亮' },
    { text: '黑发不知勤学早，白首方悔读书迟。', source: '颜真卿' },
    { text: '三更灯火五更鸡，正是男儿读书时。', source: '颜真卿' },
    { text: '莫等闲，白了少年头，空悲切。', source: '岳飞' },
    { text: '天下兴亡，匹夫有责。', source: '顾炎武' },
    { text: '海纳百川，有容乃大。', source: '林则徐' },
    { text: '苟利国家生死以，岂因祸福避趋之。', source: '林则徐' },
    { text: '落红不是无情物，化作春泥更护花。', source: '龚自珍' },
    { text: '我劝天公重抖擞，不拘一格降人才。', source: '龚自珍' },
    { text: '莫愁前路无知己，天下谁人不识君。', source: '高适' },
    { text: '两岸猿声啼不住，轻舟已过万重山。', source: '李白' },
    { text: '春风得意马蹄疾，一日看尽长安花。', source: '孟郊' },
    { text: '少年辛苦终身事，莫向光阴惰寸功。', source: '杜荀鹤' },
    { text: '明日复明日，明日何其多。', source: '钱福' },
    { text: '我生待明日，万事成蹉跎。', source: '钱福' },
    { text: '苔花如米小，也学牡丹开。', source: '袁枚' },
    { text: '学如逆水行舟，不进则退。', source: '《增广贤文》' },
    { text: '一寸光阴一寸金，寸金难买寸光阴。', source: '《增广贤文》' },
    { text: '有志者事竟成。', source: '《后汉书》' },
  ]);

  function weekdayTemplate() {
    return [
      { start: '07:20', end: '07:50', name: '早读' },
      { start: '08:00', end: '08:45', name: '语文' },
      { start: '08:55', end: '09:40', name: '数学' },
      { start: '09:50', end: '10:35', name: '英语' },
      { start: '10:45', end: '11:30', name: '物理' },
      { start: '14:00', end: '14:45', name: '化学' },
      { start: '14:55', end: '15:40', name: '生物' },
      { start: '15:50', end: '16:35', name: '政治' },
      { start: '16:45', end: '17:30', name: '自习' },
      { start: '18:40', end: '21:20', name: '晚自习' },
    ];
  }

  function defaultSchedule() {
    return {
      mon: weekdayTemplate(),
      tue: weekdayTemplate(),
      wed: weekdayTemplate(),
      thu: weekdayTemplate(),
      fri: weekdayTemplate(),
      sat: [],
      sun: [],
    };
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatDate(date) {
    const d = date instanceof Date ? date : new Date(date);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function parseDate(value) {
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? null : new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const date = new Date(y, m - 1, d);
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
    return date;
  }

  function addDays(date, days) {
    const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    result.setDate(result.getDate() + Number(days || 0));
    return result;
  }

  function dayNumber(date) {
    return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  }

  function daysBetween(from, to) {
    return dayNumber(to) - dayNumber(from);
  }

  function dayKey(date) {
    return DAY_KEYS[(date.getDay() + 6) % 7];
  }

  function weekdayCN(date) {
    return WEEKDAY_LABELS[date.getDay()];
  }

  function chineseDate(date, includeYear) {
    const base = `${date.getMonth() + 1}月${date.getDate()}日`;
    return includeYear ? `${date.getFullYear()}年${base}` : base;
  }

  function longDate(date) {
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  }

  /**
   * 自动高考目标：6 月 7 日考试；6 月 10 日（含）之前仍属于本届，
   * 6 月 11 日起自动顺延到下一年的 6 月 7 日。
   */
  function nextGaokaoTarget(now) {
    const date = now instanceof Date ? now : new Date(now);
    const year = date.getFullYear();
    const month = date.getMonth();
    const day = date.getDate();
    if (month < 5 || (month === 5 && day <= 10)) {
      return new Date(year, 5, 7);
    }
    return new Date(year + 1, 5, 7);
  }

  function resolveCountdown(state, now) {
    const dateNow = now instanceof Date ? now : new Date(now);
    const config = (state && state.countdown) || {};
    const today = new Date(dateNow.getFullYear(), dateNow.getMonth(), dateNow.getDate());
    const auto = config.auto !== false;
    let target;
    let label;
    if (auto) {
      target = nextGaokaoTarget(dateNow);
      label = '高考';
    } else {
      target = parseDate(config.targetDate);
      if (!target) target = nextGaokaoTarget(dateNow);
      label = String(config.label || '高考').trim() || '高考';
    }
    const diff = daysBetween(today, target);
    return {
      auto,
      label,
      year: target.getFullYear(),
      targetDate: formatDate(target),
      target,
      diff,
      days: Math.max(0, diff),
      isPast: diff < 0,
      isToday: diff === 0,
    };
  }

  function getDailyQuote(now) {
    const dateNow = now instanceof Date ? now : new Date(now);
    const today = new Date(dateNow.getFullYear(), dateNow.getMonth(), dateNow.getDate());
    const index = ((dayNumber(today) % DAILY_QUOTES.length) + DAILY_QUOTES.length) % DAILY_QUOTES.length;
    const quote = DAILY_QUOTES[index];
    return {
      text: quote.text,
      source: quote.source,
      index,
      date: formatDate(today),
      month: today.getMonth() + 1,
      day: today.getDate(),
    };
  }

  // ---------- 课表 ----------

  function parseClock(value) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
    if (!match) return null;
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  }

  function formatClock(totalMinutes) {
    const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
    return `${pad2(Math.floor(normalized / 60))}:${pad2(normalized % 60)}`;
  }

  function cleanEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const startMin = parseClock(entry.start);
    const endMin = parseClock(entry.end);
    const name = String(entry.name == null ? '' : entry.name).replace(/\s+/g, ' ').trim().slice(0, 24);
    if (startMin == null || endMin == null || startMin >= endMin || !name) return null;
    return {
      start: formatClock(startMin),
      end: formatClock(endMin),
      name,
    };
  }

  function normalizeScheduleEntries(entries) {
    if (!Array.isArray(entries)) return [];
    const cleaned = entries.map(cleanEntry).filter(Boolean);
    cleaned.sort((a, b) => parseClock(a.start) - parseClock(b.start) || parseClock(a.end) - parseClock(b.end));
    return cleaned;
  }

  function validateScheduleEntries(entries) {
    if (!Array.isArray(entries)) return { ok: false, message: '课表格式不正确。' };
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const start = parseClock(entry && entry.start);
      const end = parseClock(entry && entry.end);
      const name = String((entry && entry.name) || '').trim();
      if (start == null || end == null) return { ok: false, message: '请填写完整的上课和下课时间。', index: i };
      if (start >= end) return { ok: false, message: '下课时间必须晚于上课时间。', index: i };
      if (!name) return { ok: false, message: '请填写课程名称。', index: i };
    }
    const sorted = entries
      .map((entry, index) => ({ entry, index, start: parseClock(entry.start), end: parseClock(entry.end) }))
      .sort((a, b) => a.start - b.start || a.end - b.end);
    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i].start < sorted[i - 1].end) {
        return {
          ok: false,
          message: `「${sorted[i].entry.name}」与「${sorted[i - 1].entry.name}」的时间重叠了。`,
          index: sorted[i].index,
        };
      }
    }
    return { ok: true };
  }

  function suggestCourseInterval(entries) {
    const normalized = normalizeScheduleEntries(entries);
    if (!normalized.length) return { start: '08:00', end: '08:45' };
    const lastEnd = parseClock(normalized[normalized.length - 1].end);
    const start = lastEnd + 10;
    const end = start + 45;
    if (end <= 23 * 60 + 59) return { start: formatClock(start), end: formatClock(end) };
    return { start: '08:00', end: '08:45' };
  }

  function getScheduleStatus(entries, now) {
    const dateNow = now instanceof Date ? now : new Date(now);
    const normalized = normalizeScheduleEntries(entries);
    const nowSeconds = dateNow.getHours() * 3600 + dateNow.getMinutes() * 60 + dateNow.getSeconds();
    const withSeconds = normalized.map((entry) => ({
      entry,
      start: parseClock(entry.start) * 60,
      end: parseClock(entry.end) * 60,
    }));
    if (!withSeconds.length) {
      return {
        state: 'rest',
        badge: '休息日',
        current: null,
        next: null,
        currentIndex: -1,
        remainingSeconds: 0,
        progress: 0,
      };
    }
    for (let i = 0; i < withSeconds.length; i += 1) {
      const item = withSeconds[i];
      const previous = i > 0 ? withSeconds[i - 1] : null;
      if (nowSeconds < item.start) {
        const span = Math.max(1, item.start - (previous ? previous.end : item.start));
        return {
          state: previous ? 'break' : 'before',
          badge: previous ? '课间休息' : '课前准备',
          current: previous ? previous.entry : null,
          next: item.entry,
          currentIndex: i - 1,
          remainingSeconds: item.start - nowSeconds,
          progress: previous ? Math.min(1, Math.max(0, (nowSeconds - previous.end) / span)) : 0,
        };
      }
      if (nowSeconds < item.end) {
        return {
          state: 'class',
          badge: '正在上课',
          current: item.entry,
          next: withSeconds[i + 1] ? withSeconds[i + 1].entry : null,
          currentIndex: i,
          remainingSeconds: item.end - nowSeconds,
          progress: Math.min(1, Math.max(0, (nowSeconds - item.start) / (item.end - item.start))),
        };
      }
    }
    return {
      state: 'after',
      badge: '今日课后',
      current: null,
      next: null,
      currentIndex: -1,
      remainingSeconds: 0,
      progress: 1,
    };
  }

  function getNextCourseAcrossDays(schedule, now) {
    const dateNow = now instanceof Date ? now : new Date(now);
    for (let offset = 1; offset <= 7; offset += 1) {
      const future = addDays(dateNow, offset);
      const key = dayKey(future);
      const entries = normalizeScheduleEntries(schedule && schedule[key]);
      if (entries.length) {
        return { entry: entries[0], dayOffset: offset, dayKey: key, dayLabel: DAY_LABELS[key], date: future };
      }
    }
    return null;
  }

  function copyDayToWeekdays(schedule, sourceKey) {
    const result = {};
    DAY_KEYS.forEach((key) => {
      result[key] = normalizeScheduleEntries(schedule && schedule[key]);
    });
    const source = clone(result[sourceKey] || []);
    ['mon', 'tue', 'wed', 'thu', 'fri'].forEach((key) => {
      result[key] = clone(source);
    });
    return result;
  }

  function formatRemaining(seconds) {
    const s = Math.max(0, Math.ceil(Number(seconds) || 0));
    if (s <= 0) return '即将结束';
    if (s < 60) return `还剩 ${s} 秒`;
    const totalMinutes = Math.ceil(s / 60);
    if (totalMinutes < 60) return `还剩 ${totalMinutes} 分钟`;
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes ? `还剩 ${hours} 小时 ${minutes} 分钟` : `还剩 ${hours} 小时`;
  }

  // ---------- 名单与抽取 ----------

  function cleanName(raw) {
    let name = String(raw == null ? '' : raw).replace(/^\uFEFF/, '').replace(/[\u0000-\u001f\u007f]/g, ' ');
    name = name.replace(/\s+/g, ' ').trim();
    name = name.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
    return name.slice(0, 30);
  }

  function sanitizeRoster(names) {
    if (!Array.isArray(names)) return [];
    const seen = new Set();
    const result = [];
    for (const raw of names) {
      const name = cleanName(raw);
      if (!name || seen.has(name)) continue;
      seen.add(name);
      result.push(name);
      if (result.length >= ROSTER_MAX) break;
    }
    return result;
  }

  function parseRosterText(text) {
    const lines = String(text == null ? '' : text)
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const delimiter = /[,，、;；\t]/;
    let columnIndex = -1;

    // CSV / TSV 带表头时，优先取“姓名”列，避免把班级、学号等附加列当成学生。
    if (lines.length && delimiter.test(lines[0])) {
      const cells = lines[0].split(delimiter).map(cleanName);
      const found = cells.findIndex((cell) => HEADER_NAMES.has(cell.toLowerCase()));
      if (found >= 0) columnIndex = found;
    }

    let tokens = [];
    if (columnIndex >= 0) {
      tokens = lines.slice(1).map((line) => {
        const cells = line.split(delimiter);
        return cleanName(cells[columnIndex] == null ? '' : cells[columnIndex]);
      });
    } else {
      tokens = lines.flatMap((line) => line.split(/[,，、;；\t]+/).map(cleanName));
      if (tokens.length && HEADER_NAMES.has(tokens[0].toLowerCase())) tokens.shift();
    }
    return sanitizeRoster(tokens);
  }

  function remainingCandidates(roster, drawn) {
    const chosen = new Set(Array.isArray(drawn) ? drawn : []);
    return (Array.isArray(roster) ? roster : []).filter((name) => !chosen.has(name));
  }

  function drawName(roster, drawn, noRepeat, rng) {
    const list = Array.isArray(roster) ? roster : [];
    const chosen = Array.isArray(drawn) ? drawn.slice() : [];
    const candidates = noRepeat ? remainingCandidates(list, chosen) : list.slice();
    if (!candidates.length) {
      return { exhausted: true, name: null, drawn: chosen };
    }
    const random = typeof rng === 'function' ? rng : Math.random;
    let value = Number(random());
    if (!Number.isFinite(value)) value = 0;
    value = Math.min(Math.max(value, 0), 0.999999999999);
    const index = Math.floor(value * candidates.length);
    const name = candidates[index];
    if (noRepeat) chosen.push(name);
    return { exhausted: false, name, drawn: chosen };
  }

  function prunePicker(roster, picker) {
    const names = new Set(Array.isArray(roster) ? roster : []);
    const source = picker || {};
    const noRepeat = source.noRepeat !== false;
    const drawn = noRepeat && Array.isArray(source.drawn) ? source.drawn.filter((name) => names.has(name)) : [];
    return {
      noRepeat,
      drawn: Array.from(new Set(drawn)),
      lastResult: names.has(source.lastResult) ? source.lastResult : '',
    };
  }

  // ---------- 课堂计时 ----------

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function normalizeTimer(timer) {
    const source = timer && typeof timer === 'object' ? timer : {};
    const durationMs = clamp(Math.round(Number(source.durationMs) || DEFAULT_TIMER_MS), TIMER_MIN_MS, TIMER_MAX_MS);
    let state = ['idle', 'running', 'paused', 'finished'].includes(source.state) ? source.state : 'idle';
    let remainingMs = clamp(Math.round(Number(source.remainingMs)), 0, durationMs);
    let endsAt = Number(source.endsAt);
    if (!Number.isFinite(remainingMs)) remainingMs = durationMs;
    if (!Number.isFinite(endsAt)) endsAt = null;
    if (state === 'running' && (!endsAt || endsAt <= 0)) {
      state = remainingMs > 0 && remainingMs < durationMs ? 'paused' : 'idle';
      endsAt = null;
      remainingMs = remainingMs > 0 ? remainingMs : durationMs;
    }
    if (state === 'paused' && remainingMs <= 0) {
      state = 'finished';
      remainingMs = 0;
      endsAt = null;
    }
    if (state === 'idle' || state === 'finished') {
      endsAt = null;
      remainingMs = state === 'finished' ? 0 : durationMs;
    }
    if (state !== 'running') endsAt = null;
    return { state, durationMs, remainingMs, endsAt: state === 'running' ? endsAt : null };
  }

  function setTimerDuration(timer, durationMs) {
    const duration = clamp(Math.round(Number(durationMs) || DEFAULT_TIMER_MS), TIMER_MIN_MS, TIMER_MAX_MS);
    return { state: 'idle', durationMs: duration, remainingMs: duration, endsAt: null };
  }

  function startTimer(timer, nowMs) {
    const current = normalizeTimer(timer);
    if (current.state === 'running') return current;
    let remaining = current.state === 'finished' ? current.durationMs : current.remainingMs;
    if (!remaining || remaining <= 0) remaining = current.durationMs;
    return {
      state: 'running',
      durationMs: current.durationMs,
      remainingMs: remaining,
      endsAt: nowMs + remaining,
    };
  }

  function pauseTimer(timer, nowMs) {
    const current = normalizeTimer(timer);
    if (current.state !== 'running') return current;
    const remaining = Math.max(0, current.endsAt - nowMs);
    if (remaining <= 0) return finishTimer(current);
    return { state: 'paused', durationMs: current.durationMs, remainingMs: remaining, endsAt: null };
  }

  function resetTimer(timer) {
    const current = normalizeTimer(timer);
    return { state: 'idle', durationMs: current.durationMs, remainingMs: current.durationMs, endsAt: null };
  }

  function finishTimer(timer) {
    const current = normalizeTimer(timer);
    return { state: 'finished', durationMs: current.durationMs, remainingMs: 0, endsAt: null };
  }

  function timerRemaining(timer, nowMs) {
    const current = normalizeTimer(timer);
    if (current.state === 'running') return Math.max(0, current.endsAt - nowMs);
    return current.remainingMs;
  }

  function timerProgress(timer, nowMs) {
    const current = normalizeTimer(timer);
    const remaining = timerRemaining(current, nowMs);
    return clamp(1 - remaining / current.durationMs, 0, 1);
  }

  function reconcileTimer(timer, nowMs) {
    const current = normalizeTimer(timer);
    if (current.state === 'running' && nowMs >= current.endsAt) return finishTimer(current);
    return current;
  }

  function formatTimer(ms) {
    const totalSeconds = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    const seconds = totalSeconds % 60;
    const totalMinutes = Math.floor(totalSeconds / 60);
    const minutes = totalMinutes % 60;
    const hours = Math.floor(totalMinutes / 60);
    if (hours > 0) return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
    return `${pad2(totalMinutes)}:${pad2(seconds)}`;
  }

  // ---------- 天气 ----------

  const WMO = {
    0: ['晴', 'clear'],
    1: ['晴间多云', 'partly'],
    2: ['多云', 'partly'],
    3: ['阴', 'cloudy'],
    45: ['雾', 'fog'],
    48: ['雾凇', 'fog'],
    51: ['毛毛雨', 'rain'],
    53: ['毛毛雨', 'rain'],
    55: ['毛毛雨', 'rain'],
    56: ['冻毛毛雨', 'rain'],
    57: ['冻毛毛雨', 'rain'],
    61: ['小雨', 'rain'],
    63: ['中雨', 'rain'],
    65: ['大雨', 'rain'],
    66: ['冻雨', 'rain'],
    67: ['冻雨', 'rain'],
    71: ['小雪', 'snow'],
    73: ['中雪', 'snow'],
    75: ['大雪', 'snow'],
    77: ['米雪', 'snow'],
    80: ['阵雨', 'rain'],
    81: ['阵雨', 'rain'],
    82: ['强阵雨', 'rain'],
    85: ['阵雪', 'snow'],
    86: ['强阵雪', 'snow'],
    95: ['雷阵雨', 'thunder'],
    96: ['雷阵雨伴冰雹', 'thunder'],
    99: ['强雷暴伴冰雹', 'thunder'],
  };

  function weatherCodeInfo(code) {
    const info = WMO[Number(code)];
    if (info) return { label: info[0], icon: info[1] };
    return { label: '未知天气', icon: 'cloudy' };
  }

  function windDirectionName(degrees) {
    const directions = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风'];
    const value = Number(degrees);
    if (!Number.isFinite(value)) return '';
    const normalized = ((value % 360) + 360) % 360;
    return directions[Math.round(normalized / 45) % 8];
  }

  function beaufortLevel(speedMs) {
    const thresholds = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7, 37.0, 41.5, 46.2, 51.0, 56.1, 61.3];
    const speed = Math.max(0, Number(speedMs) || 0);
    for (let i = 0; i < thresholds.length; i += 1) {
      if (speed < thresholds[i]) return i;
    }
    return 17;
  }

  function airQuality(pm25) {
    if (pm25 == null || pm25 === '') return null;
    const value = Number(pm25);
    if (!Number.isFinite(value)) return null;
    let label;
    let tone;
    if (value <= 35) [label, tone] = ['优', 'good'];
    else if (value <= 75) [label, tone] = ['良', 'fine'];
    else if (value <= 115) [label, tone] = ['轻度污染', 'mild'];
    else if (value <= 150) [label, tone] = ['中度污染', 'moderate'];
    else if (value <= 250) [label, tone] = ['重度污染', 'heavy'];
    else [label, tone] = ['严重污染', 'severe'];
    return { label, tone, value: Math.round(value) };
  }

  function round1(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return Math.round(n * 10) / 10;
  }

  function locationKey(location) {
    if (!location) return '';
    return `${Number(location.latitude).toFixed(4)},${Number(location.longitude).toFixed(4)}`;
  }

  function buildForecastUrl(location) {
    const lat = Number(location && location.latitude);
    const lon = Number(location && location.longitude);
    const params = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      timezone: 'auto',
      forecast_days: String(WEATHER_FORECAST_DAYS),
      wind_speed_unit: 'ms',
    });
    return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
  }

  function buildAirUrl(location) {
    const lat = Number(location && location.latitude);
    const lon = Number(location && location.longitude);
    const params = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      current: 'pm2_5',
      timezone: 'auto',
    });
    return `https://air-quality-api.open-meteo.com/v1/air-quality?${params.toString()}`;
  }

  function parseForecastData(forecast, air, now) {
    const dateNow = now instanceof Date ? now : new Date();
    if (!forecast || !forecast.current || !forecast.daily) {
      throw new Error('天气数据格式不完整。');
    }
    const current = forecast.current;
    const daily = forecast.daily;
    if (!Array.isArray(daily.time) || !Array.isArray(daily.weather_code)) {
      throw new Error('天气预报数据格式不完整。');
    }
    const days = [];
    for (let i = 0; i < daily.time.length && days.length < WEATHER_FORECAST_DAYS; i += 1) {
      const code = Number(daily.weather_code[i]);
      const min = round1(daily.temperature_2m_min && daily.temperature_2m_min[i]);
      const max = round1(daily.temperature_2m_max && daily.temperature_2m_max[i]);
      if (!Number.isFinite(code) || min == null || max == null) continue;
      const precip = daily.precipitation_probability_max ? Number(daily.precipitation_probability_max[i]) : null;
      days.push({
        date: String(daily.time[i]),
        code,
        min,
        max,
        precipitationProbability: Number.isFinite(precip) ? precip : null,
      });
    }
    if (!days.length) throw new Error('没有可用的天气预报数据。');
    const temperature = round1(current.temperature_2m);
    if (temperature == null) throw new Error('当前气温数据缺失。');
    let pm25 = null;
    if (air && air.current && Number.isFinite(Number(air.current.pm2_5))) {
      pm25 = round1(air.current.pm2_5);
    }
    return {
      fetchedAt: dateNow.toISOString(),
      locationKey: locationKey(forecast.__location || {}),
      current: {
        temperature,
        feelsLike: round1(current.apparent_temperature),
        humidity: Number.isFinite(Number(current.relative_humidity_2m)) ? Math.round(Number(current.relative_humidity_2m)) : null,
        windSpeed: round1(current.wind_speed_10m),
        windDirection: round1(current.wind_direction_10m),
        code: Number(current.weather_code),
        isDay: Number(current.is_day) === 1,
        precipitation: round1(current.precipitation),
        pressure: round1(current.surface_pressure),
      },
      daily: days,
      air: pm25 == null ? null : { pm25 },
    };
  }

  function validateWeatherCache(cache, location) {
    if (!cache || typeof cache !== 'object') return null;
    if (!cache.current || !Array.isArray(cache.daily) || !cache.daily.length) return null;
    if (location && cache.locationKey && cache.locationKey !== locationKey(location)) return null;
    const fetched = Date.parse(cache.fetchedAt);
    if (!Number.isFinite(fetched)) return null;
    const current = cache.current;
    const temperature = round1(current.temperature);
    if (temperature == null) return null;
    const daily = [];
    for (const day of cache.daily) {
      if (!day || parseDate(day.date) == null) continue;
      const min = round1(day.min);
      const max = round1(day.max);
      const code = Number(day.code);
      if (min == null || max == null || !Number.isFinite(code)) continue;
      daily.push({ date: day.date, code, min, max, precipitationProbability: day.precipitationProbability == null ? null : Number(day.precipitationProbability) });
      if (daily.length >= WEATHER_FORECAST_DAYS) break;
    }
    if (!daily.length) return null;
    return {
      fetchedAt: new Date(fetched).toISOString(),
      locationKey: cache.locationKey || (location ? locationKey(location) : ''),
      current: {
        temperature,
        feelsLike: round1(current.feelsLike),
        humidity: Number.isFinite(Number(current.humidity)) ? Math.round(Number(current.humidity)) : null,
        windSpeed: round1(current.windSpeed),
        windDirection: round1(current.windDirection),
        code: Number(current.code) || 0,
        isDay: Boolean(current.isDay),
        precipitation: round1(current.precipitation),
        pressure: round1(current.pressure),
      },
      daily,
      air: cache.air && Number.isFinite(Number(cache.air.pm25)) ? { pm25: round1(cache.air.pm25) } : null,
    };
  }

  function weatherCacheAge(cache, now) {
    const stamp = cache && Date.parse(cache.fetchedAt);
    if (!Number.isFinite(stamp)) return Infinity;
    const current = now instanceof Date ? now.getTime() : Number(now);
    return Math.max(0, current - stamp);
  }

  function sanitizeLocation(location) {
    if (!location || typeof location !== 'object') return clone(DEFAULT_WEATHER_LOCATION);
    const latitude = Number(location.latitude);
    const longitude = Number(location.longitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) return clone(DEFAULT_WEATHER_LOCATION);
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) return clone(DEFAULT_WEATHER_LOCATION);
    const name = String(location.name || '').trim().slice(0, 40);
    if (!name) return clone(DEFAULT_WEATHER_LOCATION);
    const admin1 = String(location.admin1 || '').trim().slice(0, 40);
    const admin2 = String(location.admin2 || '').trim().slice(0, 40);
    const admin3 = String(location.admin3 || '').trim().slice(0, 40);
    const adcode = /^\d{6}$/.test(String(location.adcode || '')) ? String(location.adcode) : '';
    const level = ['province', 'city', 'county'].includes(location.level)
      ? location.level
      : (adcode && admin2 ? 'county' : 'city');
    const precision = ['province', 'city', 'county', 'gps'].includes(location.precision) ? location.precision : level;
    const distance = Number(location.distanceKm);
    const distanceKm = Number.isFinite(distance) && distance >= 0 ? Math.round(distance * 10) / 10 : null;
    return {
      name,
      admin1,
      admin2,
      admin3,
      country: String(location.country || '').trim().slice(0, 40),
      latitude: Math.round(latitude * 10000) / 10000,
      longitude: Math.round(longitude * 10000) / 10000,
      timezone: String(location.timezone || 'auto').trim().slice(0, 60) || 'auto',
      source: ['default', 'search', 'gps'].includes(location.source) ? location.source : 'search',
      adcode,
      level,
      precision,
      distanceKm,
    };
  }

  function locationLabel(location) {
    if (!location) return '';
    const name = String(location.name || '');
    const admin1 = String(location.admin1 || '');
    const admin2 = String(location.admin2 || '');
    const country = String(location.country || '');
    const parts = [];
    const pushUnique = (value) => {
      const text = String(value || '').trim();
      if (!text) return;
      const key = text.replace(/(特别行政区|维吾尔自治区|回族自治区|壮族自治区|自治区|自治州|自治县|自治旗|地区|林区|特区|新区|矿区|省|市|县|区|旗|盟)$/u, '');
      if (parts.some((part) => part === text || part.replace(/(特别行政区|维吾尔自治区|回族自治区|壮族自治区|自治区|自治州|自治县|自治旗|地区|林区|特区|新区|矿区|省|市|县|区|旗|盟)$/u, '') === key)) return;
      parts.push(text);
    };
    pushUnique(name);
    if (admin2) pushUnique(admin2);
    pushUnique(admin1);
    if (country && country !== '中国') pushUnique(country);
    return parts.join(' · ');
  }

  // ---------- 重要日子 ----------

  function makeId(prefix) {
    return `${prefix || 'id'}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function sanitizeImportantDates(list, now) {
    if (!Array.isArray(list)) return [];
    const result = [];
    const ids = new Set();
    for (let i = 0; i < list.length && result.length < IMPORTANT_MAX; i += 1) {
      const item = list[i];
      if (!item || typeof item !== 'object') continue;
      const title = String(item.title || '').replace(/\s+/g, ' ').trim().slice(0, 30);
      const date = parseDate(item.date);
      if (!title || !date) continue;
      let id = typeof item.id === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(item.id) ? item.id : `date_${i}`;
      while (ids.has(id)) id = `${id}_${result.length}`;
      ids.add(id);
      result.push({ id, title, date: formatDate(date) });
    }
    return result;
  }

  function getDateCountdowns(list, now) {
    const dateNow = now instanceof Date ? now : new Date(now);
    const today = new Date(dateNow.getFullYear(), dateNow.getMonth(), dateNow.getDate());
    const items = (Array.isArray(list) ? list : [])
      .map((item) => {
        const date = parseDate(item.date);
        if (!date) return null;
        const diff = daysBetween(today, date);
        return {
          ...item,
          dateObject: date,
          diff,
          isPast: diff < 0,
          isToday: diff === 0,
          daysLabel: diff === 0 ? '就是今天' : diff > 0 ? `还有 ${diff} 天` : `已过 ${Math.abs(diff)} 天`,
        };
      })
      .filter(Boolean);
    items.sort((a, b) => {
      if (a.isPast !== b.isPast) return a.isPast ? 1 : -1;
      if (!a.isPast) return a.diff - b.diff;
      return b.diff - a.diff;
    });
    return items;
  }

  // ---------- 状态 ----------

  function defaultSettings() {
    return {
      className: DEFAULT_CLASS_NAME,
      theme: 'light',
      accent: 'orange',
      topmost: false,
      locked: false,
      autoStart: false,
      mode: 'dashboard',
    };
  }

  function normalizeDisplayMode(mode) {
    return DISPLAY_MODES.includes(mode) ? mode : 'dashboard';
  }

  function nextDisplayMode(mode) {
    const index = DISPLAY_MODES.indexOf(normalizeDisplayMode(mode));
    return DISPLAY_MODES[(index + 1) % DISPLAY_MODES.length];
  }

  function createDefaultState(now) {
    const dateNow = now instanceof Date ? now : new Date();
    return {
      schemaVersion: SCHEMA_VERSION,
      onboarded: false,
      settings: defaultSettings(),
      countdown: {
        auto: true,
        label: '高考',
        targetDate: formatDate(nextGaokaoTarget(dateNow)),
      },
      schedule: defaultSchedule(),
      roster: [],
      picker: { noRepeat: true, drawn: [], lastResult: '' },
      importantDates: [],
      weather: {
        location: clone(DEFAULT_WEATHER_LOCATION),
        cache: null,
      },
      timer: {
        state: 'idle',
        durationMs: DEFAULT_TIMER_MS,
        remainingMs: DEFAULT_TIMER_MS,
        endsAt: null,
      },
    };
  }

  function normalizeState(input, now) {
    const dateNow = now instanceof Date ? now : new Date();
    const source = input && typeof input === 'object' ? input : {};
    const state = createDefaultState(dateNow);
    state.onboarded = source.onboarded === true;

    const sourceSettings = source.settings && typeof source.settings === 'object' ? source.settings : {};
    state.settings = {
      className: (String(sourceSettings.className || '').replace(/\s+/g, ' ').trim() || DEFAULT_CLASS_NAME).slice(0, 18),
      theme: THEMES.includes(sourceSettings.theme) ? sourceSettings.theme : 'light',
      accent: ACCENTS.includes(sourceSettings.accent) ? sourceSettings.accent : 'orange',
      topmost: sourceSettings.topmost === true,
      locked: sourceSettings.locked === true,
      autoStart: sourceSettings.autoStart === true,
      mode: normalizeDisplayMode(sourceSettings.mode),
    };

    const sourceCountdown = source.countdown && typeof source.countdown === 'object' ? source.countdown : {};
    const auto = sourceCountdown.auto !== false;
    if (auto) {
      state.countdown = { auto: true, label: '高考', targetDate: formatDate(nextGaokaoTarget(dateNow)) };
    } else {
      const target = parseDate(sourceCountdown.targetDate);
      state.countdown = {
        auto: false,
        label: (String(sourceCountdown.label || '高考').replace(/\s+/g, ' ').trim() || '高考').slice(0, 16),
        targetDate: formatDate(target || nextGaokaoTarget(dateNow)),
      };
    }

    const sourceSchedule = source.schedule && typeof source.schedule === 'object' ? source.schedule : {};
    if (source.schedule && typeof source.schedule === 'object') {
      state.schedule = {};
      DAY_KEYS.forEach((key) => {
        state.schedule[key] = normalizeScheduleEntries(sourceSchedule[key]);
      });
    }

    state.roster = sanitizeRoster(source.roster);
    state.picker = prunePicker(state.roster, source.picker);
    state.importantDates = sanitizeImportantDates(source.importantDates, dateNow);

    const sourceWeather = source.weather && typeof source.weather === 'object' ? source.weather : {};
    state.weather.location = sanitizeLocation(sourceWeather.location);
    state.weather.cache = validateWeatherCache(sourceWeather.cache, state.weather.location);

    state.timer = normalizeTimer(source.timer);
    state.schemaVersion = SCHEMA_VERSION;
    return state;
  }

  function exportPayload(state, now) {
    const dateNow = now instanceof Date ? now : new Date();
    const normalized = normalizeState(state, dateNow);
    return {
      app: APP_ID,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: dateNow.toISOString(),
      data: {
        settings: {
          className: normalized.settings.className,
          theme: normalized.settings.theme,
          accent: normalized.settings.accent,
        },
        countdown: clone(normalized.countdown),
        schedule: clone(normalized.schedule),
        roster: clone(normalized.roster),
        picker: { noRepeat: normalized.picker.noRepeat },
        importantDates: clone(normalized.importantDates),
        weather: { location: clone(normalized.weather.location) },
      },
    };
  }

  function importPayload(jsonString, now) {
    let payload;
    try {
      payload = JSON.parse(String(jsonString || '').replace(/^\uFEFF/, ''));
    } catch (error) {
      throw new Error('备份文件不是有效的 JSON，无法读取。');
    }
    if (!payload || payload.app !== APP_ID || payload.schemaVersion !== SCHEMA_VERSION || !payload.data || typeof payload.data !== 'object') {
      throw new Error('这不是班级工具箱 v1 的备份文件，或文件版本不匹配。');
    }
    const dateNow = now instanceof Date ? now : new Date();
    const data = payload.data;
    const state = createDefaultState(dateNow);
    state.onboarded = true;

    const settings = data.settings && typeof data.settings === 'object' ? data.settings : {};
    state.settings = {
      ...state.settings,
      className: (String(settings.className || '').replace(/\s+/g, ' ').trim() || DEFAULT_CLASS_NAME).slice(0, 18),
      theme: THEMES.includes(settings.theme) ? settings.theme : 'light',
      accent: ACCENTS.includes(settings.accent) ? settings.accent : 'orange',
    };

    const countdown = data.countdown && typeof data.countdown === 'object' ? data.countdown : {};
    if (countdown.auto === false) {
      const target = parseDate(countdown.targetDate);
      state.countdown = {
        auto: false,
        label: (String(countdown.label || '高考').trim() || '高考').slice(0, 16),
        targetDate: formatDate(target || nextGaokaoTarget(dateNow)),
      };
    }

    if (data.schedule && typeof data.schedule === 'object') {
      DAY_KEYS.forEach((key) => {
        state.schedule[key] = normalizeScheduleEntries(data.schedule[key]);
      });
    }
    state.roster = sanitizeRoster(data.roster);
    const picker = data.picker && typeof data.picker === 'object' ? data.picker : {};
    state.picker = prunePicker(state.roster, { noRepeat: picker.noRepeat !== false, drawn: [], lastResult: '' });
    state.importantDates = sanitizeImportantDates(data.importantDates, dateNow);
    const weather = data.weather && typeof data.weather === 'object' ? data.weather : {};
    state.weather.location = sanitizeLocation(weather.location);
    state.weather.cache = null;
    state.timer = normalizeTimer(state.timer);
    return state;
  }

  return {
    SCHEMA_VERSION,
    STORAGE_KEY,
    APP_ID,
    VERSION,
    DAY_KEYS,
    DAY_LABELS,
    WEEKDAY_LABELS,
    THEMES,
    ACCENTS,
    DISPLAY_MODES,
    ACCENT_LABELS,
    THEME_LABELS,
    ROSTER_MAX,
    IMPORTANT_MAX,
    DEFAULT_CLASS_NAME,
    DAILY_QUOTES,
    DEFAULT_TIMER_MS,
    TIMER_MIN_MS,
    TIMER_MAX_MS,
    WEATHER_FORECAST_DAYS,
    WEATHER_CACHE_MAX_AGE_MS,
    DEFAULT_WEATHER_LOCATION,
    weekdayTemplate,
    defaultSchedule,
    clone,
    pad2,
    formatDate,
    parseDate,
    addDays,
    daysBetween,
    dayKey,
    weekdayCN,
    chineseDate,
    longDate,
    nextGaokaoTarget,
    resolveCountdown,
    getDailyQuote,
    parseClock,
    formatClock,
    cleanEntry,
    normalizeScheduleEntries,
    validateScheduleEntries,
    suggestCourseInterval,
    getScheduleStatus,
    getNextCourseAcrossDays,
    copyDayToWeekdays,
    formatRemaining,
    cleanName,
    sanitizeRoster,
    parseRosterText,
    remainingCandidates,
    drawName,
    prunePicker,
    normalizeTimer,
    setTimerDuration,
    startTimer,
    pauseTimer,
    resetTimer,
    finishTimer,
    timerRemaining,
    timerProgress,
    reconcileTimer,
    formatTimer,
    weatherCodeInfo,
    windDirectionName,
    beaufortLevel,
    airQuality,
    round1,
    locationKey,
    buildForecastUrl,
    buildAirUrl,
    parseForecastData,
    validateWeatherCache,
    weatherCacheAge,
    sanitizeLocation,
    locationLabel,
    makeId,
    sanitizeImportantDates,
    getDateCountdowns,
    defaultSettings,
    createDefaultState,
    normalizeState,
    normalizeDisplayMode,
    nextDisplayMode,
    exportPayload,
    importPayload,
  };
});
