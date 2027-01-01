/*!
 * 班级工具箱 · 界面应用
 */
(function () {
  'use strict';

  const core = window.ClassToolboxCore;
  const regionIndex = window.ClassToolboxRegions;
  if (!core || !regionIndex) {
    document.body.innerHTML = '<div class="noscript">核心脚本加载失败，请重新解压后再打开班级工具箱。</div>';
    throw new Error('ClassToolbox scripts are missing');
  }

  const STORAGE_KEY = core.STORAGE_KEY;
  const hasWebView = Boolean(window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function');

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[character]));
  }

  function icon(name, className) {
    return `<svg class="icon${className ? ` ${className}` : ''}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;
  }

  const els = {
    app: $('#app'),
    topbar: $('#topbar'),
    board: $('#board'),
    className: $('#className'),
    brandBadge: $('#brandBadge'),
    brandMeta: $('#brandMeta'),
    clockTime: $('#clockTime'),
    clockSeconds: $('#clockSeconds'),
    themeBtn: $('#themeBtn'),
    themeIconUse: $('#themeIconUse'),
    pinBtn: $('#pinBtn'),
    modeBtn: $('#modeBtn'),
    modeIconUse: $('#modeIconUse'),
    modeLabel: $('#modeLabel'),
    settingsBtn: $('#settingsBtn'),
    trayBtn: $('#trayBtn'),
    resizeGrip: $('#resizeGrip'),
    countdownCard: $('#countdownCard'),
    weatherCard: $('#weatherCard'),
    scheduleCard: $('#scheduleCard'),
    datesCard: $('#datesCard'),
    toolsCard: $('#toolsCard'),
    widgetFooter: $('#widgetFooter'),
    settingsModal: $('#settingsModal'),
    settingsTabs: $('#settingsTabs'),
    settingsContent: $('#settingsContent'),
    onboardingModal: $('#onboardingModal'),
    onboardingVisual: $('#onboardingVisual'),
    onboardingContent: $('#onboardingContent'),
    onboardingSkip: $('#onboardingSkip'),
    confirmModal: $('#confirmModal'),
    confirmIcon: $('#confirmModal .confirm-icon'),
    confirmTitle: $('#confirmTitle'),
    confirmText: $('#confirmText'),
    confirmOk: $('#confirmOk'),
    confirmCancel: $('#confirmCancel'),
    toastRoot: $('#toastRoot'),
    rosterFile: $('#rosterFile'),
    importFile: $('#importFile'),
  };

  const host = {
    isDesktop: hasWebView,
    ready: false,
    mode: 'dashboard',
    topmost: false,
    locked: false,
    autoStart: false,
    version: core.VERSION,
    bound: false,
  };

  const weatherStatus = { loading: false, error: '', offline: false };
  let weatherAbortController = null;
  let weatherRequestSeq = 0;

  const ui = {
    settingsOpen: false,
    settingsTab: 'basic',
    scheduleDay: core.dayKey(new Date()),
    toolsTab: 'random',
    drawing: false,
    drawTimer: null,
    drawJustFinished: false,
    cityQuery: '',
    cityResults: [],
    citySearchStatus: 'idle',
    citySearchError: '',
    geoBusy: false,
    geoError: '',
    dateDraft: { title: '', date: '' },
    onboarding: { open: false, step: 0, replay: false },
    onboardingDraft: { className: core.DEFAULT_CLASS_NAME },
    lastFocus: null,
    confirmOpen: false,
    persistWarned: false,
  };

  let confirmResolver = null;
  let audioContext = null;
  let lastTickSecond = -1;
  let currentDateKey = '';
  let nowRef = new Date();
  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return core.normalizeState(JSON.parse(raw), new Date());
    } catch (error) {
      // 损坏的本地数据不应阻止应用启动；随后会用干净状态覆盖。
    }
    return core.createDefaultState(new Date());
  }

  function persistLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      if (!ui.persistWarned) {
        ui.persistWarned = true;
        showToast('本地存储不可用，本次修改可能无法保留。', 'error', 4600);
      }
    }
  }

  function postHost(message) {
    if (!host.isDesktop) return;
    try {
      window.chrome.webview.postMessage(message);
    } catch (error) {
      // 宿主关闭时忽略消息。
    }
  }

  // ==========================================================================
  // 时间、顶部栏与外观
  // ==========================================================================

  function formatHM(date) {
    return `${core.pad2(date.getHours())}:${core.pad2(date.getMinutes())}`;
  }

  function formatDateTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    return `${core.longDate(date)} ${formatHM(date)}`;
  }

  function applyTheme() {
    document.documentElement.dataset.theme = state.settings.theme;
    document.documentElement.dataset.accent = state.settings.accent;
  }

  function updateBrandMeta(date) {
    let meta;
    if (host.mode === 'widget') {
      meta = `桌面挂件 · ${formatHM(date)}`;
    } else if (host.mode === 'bar') {
      meta = `顶部课表 · ${core.weekdayCN(date)}`;
    } else {
      meta = `${core.longDate(date)} · ${core.weekdayCN(date)}`;
    }
    if (els.brandMeta.textContent !== meta) els.brandMeta.textContent = meta;
  }

  function renderTopbar() {
    applyTheme();
    document.documentElement.dataset.mode = host.mode;
    els.className.textContent = state.settings.className;
    document.title = `${state.settings.className} · 班级工具箱`;
    els.brandBadge.textContent = host.isDesktop ? '班级工具箱' : '网页版';

    const showDesktopControls = host.isDesktop && host.ready;
    els.pinBtn.hidden = !showDesktopControls;
    els.modeBtn.hidden = !showDesktopControls;
    els.trayBtn.hidden = !showDesktopControls;

    els.pinBtn.classList.toggle('active', host.topmost);
    els.pinBtn.setAttribute('aria-pressed', host.topmost ? 'true' : 'false');
    els.pinBtn.title = host.topmost ? '取消窗口置顶' : '窗口置顶';
    els.pinBtn.setAttribute('aria-label', els.pinBtn.title);

    const modeAction = {
      dashboard: { icon: 'minimize', label: '桌面挂件', title: '切换到桌面挂件' },
      widget: { icon: 'monitor', label: '顶部课表', title: '切换到顶部课表' },
      bar: { icon: 'maximize', label: '完整看板', title: '切换到完整看板' },
    }[host.mode] || { icon: 'minimize', label: '桌面挂件', title: '切换到桌面挂件' };
    els.modeIconUse.setAttribute('href', `#i-${modeAction.icon}`);
    els.modeLabel.textContent = modeAction.label;
    els.modeBtn.title = modeAction.title;
    els.modeBtn.setAttribute('aria-label', els.modeBtn.title);

    els.themeIconUse.setAttribute('href', state.settings.theme === 'dark' ? '#i-sun' : '#i-moon');
    els.themeBtn.title = state.settings.theme === 'dark' ? '切换到浅色主题' : '切换到深色主题';
    els.themeBtn.setAttribute('aria-label', els.themeBtn.title);
    updateBrandMeta(nowRef);
    updateResizeGrip();
  }

  function updateResizeGrip() {
    const show = host.isDesktop && host.ready && !host.locked && !ui.settingsOpen && !ui.onboarding.open && !ui.confirmOpen;
    els.resizeGrip.hidden = !show;
  }

  function updateClock(date) {
    els.clockTime.textContent = formatHM(date);
    els.clockSeconds.textContent = `:${core.pad2(date.getSeconds())}`;
    updateBrandMeta(date);
  }

  // ==========================================================================
  // 天气图标
  // ==========================================================================

  function weatherIcon(kind, isDay, className) {
    const cloud = '<path class="w-cloud" d="M18 48h28.5a9.5 9.5 0 0 0 1.7-18.85A14.5 14.5 0 0 0 20.2 26.7 11 11 0 0 0 18 48Z"/>';
    const sunBig = '<circle class="w-sun-glow" cx="32" cy="32" r="23"/><circle class="w-sun" cx="32" cy="32" r="12.5"/><path class="w-ray" d="M32 7v5M32 52v5M7 32h5M52 32h5M14.3 14.3l3.5 3.5M46.2 46.2l3.5 3.5M49.7 14.3l-3.5 3.5M17.8 46.2l-3.5 3.5"/>';
    const sunSmall = '<circle class="w-sun" cx="25" cy="24" r="9"/><path class="w-ray" d="M25 9v4M25 35v4M10 24h4M36 24h4M14.4 13.4l2.8 2.8M32.8 31.8l2.8 2.8M35.6 13.4l-2.8 2.8M17.2 31.8l-2.8 2.8"/>';
    const moon = '<path class="w-moon" d="M41 11c-8.8 2.1-14.8 9.7-13 18.4 1.6 7.5 8.8 12.5 16.5 11.5-3.4 4.3-8.8 6.8-14.8 6.8C17.6 47.7 8 38.1 8 26.2 8 15.5 15.8 6.5 26.2 5.2c5.1-.7 10.2.9 14.8 5.8Z"/><circle class="w-star" cx="45" cy="13" r="1.6"/><circle class="w-star" cx="53" cy="23" r="1.1"/><circle class="w-star" cx="45" cy="31" r="1"/>';
    const partlyBase = (night) => `${night ? `<g transform="translate(0 2) scale(.66)">${moon}</g>` : sunSmall}<g transform="translate(7 7) scale(.9)">${cloud}</g>`;
    let shape;
    switch (kind) {
      case 'clear':
        shape = isDay ? sunBig : moon;
        break;
      case 'partly':
        shape = partlyBase(!isDay);
        break;
      case 'rain':
        shape = `<g transform="translate(0 -6)">${cloud}</g><path class="w-rain" d="M22 47l-2 8M33 47l-2 8M44 47l-2 8"/>`;
        break;
      case 'snow':
        shape = `<g transform="translate(0 -6)">${cloud}</g><g class="w-snow"><circle cx="22" cy="51" r="1.7"/><circle cx="32" cy="53" r="1.7"/><circle cx="42" cy="51" r="1.7"/><circle cx="27" cy="58" r="1.5"/><circle cx="37" cy="58" r="1.5"/></g>`;
        break;
      case 'thunder':
        shape = `<g transform="translate(0 -6)">${cloud}</g><path class="w-bolt" d="M35 41l-8 11h6l-2 8 10-13h-6l3-6Z"/>`;
        break;
      case 'fog':
        shape = `<g transform="translate(0 -11)">${cloud}</g><path class="w-fog" d="M17 51h30M21 57h25M26 62h15"/>`;
        break;
      case 'cloudy':
        shape = `<g transform="translate(-7 -4) scale(.8)" opacity=".68">${cloud}</g><g transform="translate(2 6) scale(.95)">${cloud}</g>`;
        break;
      default:
        shape = cloud;
    }
    return `<svg class="w-icon${className ? ` ${className}` : ''}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${shape}</svg>`;
  }

  // ==========================================================================
  // 看板渲染
  // ==========================================================================

  function renderBoard() {
    renderCountdown(nowRef);
    renderWeather();
    renderSchedule(nowRef);
    renderDates();
    renderTools();
    renderWidgetFooter();
  }

  function renderWidgetFooter() {
    const daily = core.getDailyQuote(nowRef);
    els.widgetFooter.innerHTML = `<span class="daily-label">每日一言</span><span class="quote-mark">“</span><span class="widget-quote-text" data-testid="widget-daily-quote" title="— ${esc(daily.source)}">${esc(daily.text)}</span><span class="quote-mark">”</span>`;
  }

  function renderCountdown(now) {
    const info = core.resolveCountdown(state, now);
    const daily = core.getDailyQuote(now);
    let kicker;
    if (info.auto) {
      kicker = info.diff < 0
        ? '<span>高考进行中 · 下一届即将启程</span>'
        : `<span>距离 <b>${info.year}</b> 年 <strong>高考</strong> 还有</span>`;
    } else if (info.isPast) {
      kicker = `<span>距离 <strong>${esc(info.label)}</strong> 已结束</span>`;
    } else {
      kicker = `<span>距离 <strong>${esc(info.label)}</strong> 还有</span>`;
    }
    let footNote;
    if (info.auto) {
      footNote = info.diff < 0 ? '6 月 11 日自动顺延到下一届' : '每年 6 月 7 日 · 自动顺延';
    } else {
      footNote = info.isPast ? '目标日已过' : '自定义倒数日';
    }
    els.countdownCard.innerHTML = `
      <div class="hero-orbit" aria-hidden="true"></div>
      <div class="hero-head">
        <div class="hero-kicker">${icon('spark')}${kicker}</div>
        <span class="hero-pill">${icon('calendar')}${info.auto ? '高考倒计时' : '倒数日'}</span>
      </div>
      <div class="hero-body">
        <div class="hero-number-wrap">
          <div class="hero-number" data-testid="countdown-days">${info.days}</div>
          <span class="hero-unit">天</span>
        </div>
        <div class="hero-aside">
          <span class="hero-aside-kicker">每日一言 · ${daily.month}月${daily.day}日</span>
          <p class="hero-quote" data-testid="daily-quote">${esc(daily.text)}</p>
          <span class="hero-aside-sign">— ${esc(daily.source)}</span>
        </div>
      </div>
      <div class="hero-foot">
        <div class="hero-foot-left">${icon('calendar')}<span>目标日：${core.longDate(info.target)} · ${core.weekdayCN(info.target)}</span></div>
        <span class="hero-foot-note">${footNote}</span>
      </div>`;
  }

  function renderWeather() {
    const location = state.weather.location;
    const cache = state.weather.cache;
    const cityLabel = core.locationLabel(location);
    const loading = weatherStatus.loading;
    let updatedLabel = '等待联网';
    if (cache) {
      const time = formatHM(new Date(cache.fetchedAt));
      if (loading) updatedLabel = '正在更新…';
      else if (weatherStatus.offline || navigator.onLine === false) updatedLabel = `离线缓存 · ${time}`;
      else if (core.weatherCacheAge(cache, nowRef) > core.WEATHER_CACHE_MAX_AGE_MS) updatedLabel = `缓存 · ${time}`;
      else updatedLabel = `${time} 更新`;
    } else if (loading) {
      updatedLabel = '正在获取…';
    }

    let body = '';
    if (!cache) {
      const title = loading ? '正在获取天气…' : (weatherStatus.error ? '天气暂时获取不到' : '还没有天气数据');
      const hint = loading
        ? '正在连接天气服务，请稍等片刻。'
        : '联网后点击刷新，或先在设置中心选择城市。';
      body = `
        <div class="weather-empty">
          <div class="weather-empty-icon">${icon(loading ? 'refresh' : 'cloud-off')}</div>
          <strong>${title}</strong>
          <p>${hint}</p>
          <button class="btn btn-soft btn-sm" type="button" data-action="open-weather-settings">${icon('map-pin')}选择城市</button>
          ${weatherStatus.error ? `<div class="weather-cache-note">${icon('wifi-off')}${esc(weatherStatus.error)}</div>` : ''}
        </div>`;
    } else {
      const current = cache.current;
      const info = core.weatherCodeInfo(current.code);
      const today = cache.daily[0];
      const aq = core.airQuality(cache.air && cache.air.pm25);
      const windName = core.windDirectionName(current.windDirection) || '风速';
      const feels = current.feelsLike == null ? '--' : `${Math.round(current.feelsLike)}°`;
      const humidity = current.humidity == null ? '--' : `${Math.round(current.humidity)}%`;
      const wind = current.windSpeed == null ? '--' : `${windName} ${core.beaufortLevel(current.windSpeed)} 级`;
      const air = aq ? `${aq.label.replace('污染', '')} · ${aq.value}` : '--';
      const airTone = aq ? aq.tone : '';
      const forecast = cache.daily.slice(0, core.WEATHER_FORECAST_DAYS).map((day, index) => {
        const date = core.parseDate(day.date);
        const dayLabel = index === 0 ? '今天' : index === 1 ? '明天' : (date ? core.DAY_LABELS[core.dayKey(date)] : '—');
        const dayInfo = core.weatherCodeInfo(day.code);
        return `<div class="forecast-tile${index === 0 ? ' is-today' : ''}" title="${esc(dayInfo.label)}">
          <span class="forecast-day">${dayLabel}</span>
          ${weatherIcon(dayInfo.icon, true, 'forecast-icon')}
          <span class="forecast-temp"><b>${Math.round(day.max)}°</b> / ${Math.round(day.min)}°</span>
        </div>`;
      }).join('');
      body = `
        <div class="weather-main">
          <div class="weather-visual">
            ${weatherIcon(info.icon, current.isDay, 'weather-icon-large')}
            <div class="weather-temp-copy">
              <div class="weather-temp" data-testid="weather-temp">${Math.round(current.temperature)}<span class="degree">°</span></div>
              <div class="weather-desc">${esc(info.label)}</div>
              <div class="weather-range">最高 ${Math.round(today.max)}° · 最低 ${Math.round(today.min)}°</div>
            </div>
          </div>
          <div class="weather-metrics" aria-label="天气详情">
            <div class="metric"><div class="metric-label">体感温度</div><div class="metric-value">${feels}</div></div>
            <div class="metric"><div class="metric-label">相对湿度</div><div class="metric-value">${humidity}</div></div>
            <div class="metric"><div class="metric-label">风力风向</div><div class="metric-value">${esc(wind)}</div></div>
            <div class="metric"><div class="metric-label">空气质量</div><div class="metric-value ${airTone}">${esc(air)}</div></div>
          </div>
        </div>
        <div class="forecast" aria-label="未来五天天气">${forecast}</div>`;
    }

    els.weatherCard.innerHTML = `
      <div class="card-head">
        <div class="weather-head-main">
          <h2 class="card-title"><span class="title-mark"></span>天气</h2>
          <button class="weather-city-button" type="button" data-action="open-weather-settings" title="切换天气城市">
            <span>${esc(cityLabel)}</span>${icon('chevron-right')}
          </button>
        </div>
        <div class="weather-updated">
          <span>${esc(updatedLabel)}</span>
          <button class="icon-button${loading ? ' is-loading' : ''}" type="button" data-action="refresh-weather" title="刷新天气" aria-label="刷新天气" ${loading ? 'disabled' : ''}>${icon('refresh')}</button>
        </div>
      </div>
      ${body}`;
  }

  function nextLineHtml(label, name, time) {
    return `<div class="schedule-next">
      <div class="schedule-next-main"><span class="schedule-next-label">${esc(label)}</span><strong>${esc(name)}</strong></div>
      <span class="schedule-next-time">${esc(time)}</span>
    </div>`;
  }

  function renderSchedule(now) {
    if (host.mode === 'bar') {
      renderScheduleBar(now);
      return;
    }
    const weekday = core.dayKey(now);
    const entries = state.schedule[weekday] || [];
    const status = core.getScheduleStatus(entries, now);
    const count = entries.length;
    const sub = count ? `${core.weekdayCN(now)} · 共 ${count} 节` : `${core.weekdayCN(now)} · 今日休息`;
    let main = '';
    let nextLine = '';
    const across = core.getNextCourseAcrossDays(state.schedule, now);

    if (status.state === 'class' || status.state === 'break' || status.state === 'before') {
      const entry = status.state === 'class' ? status.current : status.next;
      const kicker = status.state === 'class'
        ? `第 ${status.currentIndex + 1} 节 · 正在上课`
        : status.state === 'break' ? '课间休息 · 下一节' : '即将开始';
      main = `<div class="schedule-main">
        <div class="schedule-topline">
          <div>
            <div class="schedule-kicker">${esc(kicker)}</div>
            <div class="schedule-name" data-testid="schedule-name">${esc(entry.name)}</div>
            <div class="schedule-meta"><span class="num">${esc(entry.start)} — ${esc(entry.end)}</span></div>
          </div>
          <div class="schedule-remain" data-testid="schedule-remaining">${esc(core.formatRemaining(status.remainingSeconds))}</div>
        </div>
        <div class="schedule-progress" aria-hidden="true"><i style="width:${Math.round(status.progress * 100)}%"></i></div>
      </div>`;
      if (status.state === 'class') {
        if (status.next) nextLine = nextLineHtml('下一节', status.next.name, status.next.start);
        else if (across) nextLine = nextLineHtml(across.dayOffset === 1 ? '明天' : across.dayLabel, across.entry.name, across.entry.start);
        else nextLine = nextLineHtml('接下来', '本周暂无后续课程', '—');
      } else if (status.state === 'break') {
        nextLine = nextLineHtml('刚刚下课', status.current.name, status.current.end);
      } else {
        nextLine = nextLineHtml('今日安排', `共 ${count} 节课`, status.next.start);
      }
    } else if (status.state === 'after') {
      main = `<div class="schedule-main">
        <div class="schedule-empty">
          <div class="schedule-empty-icon">${icon('book')}</div>
          <strong>今天的课已经上完啦</strong>
          <p>整理好书包，带着今天的收获回家吧。</p>
        </div>
      </div>`;
      nextLine = across
        ? nextLineHtml(across.dayOffset === 1 ? '明天' : across.dayLabel, across.entry.name, across.entry.start)
        : nextLineHtml('接下来', '本周暂无后续课程', '—');
    } else {
      main = `<div class="schedule-main">
        <div class="schedule-empty">
          <div class="schedule-empty-icon">${icon('calendar')}</div>
          <strong>今天没有排课</strong>
          <p>好好休息，给自己充充电。</p>
        </div>
      </div>`;
      nextLine = across
        ? nextLineHtml(across.dayOffset === 1 ? '明天' : across.dayLabel, across.entry.name, across.entry.start)
        : nextLineHtml('接下来', '本周暂无后续课程', '—');
    }

    els.scheduleCard.innerHTML = `
      <div class="card-head">
        <div>
          <h2 class="card-title"><span class="title-mark"></span>今日课表</h2>
          <p class="card-sub">${esc(sub)}</p>
        </div>
        <div class="card-head-side">
          <span class="status-pill state-${status.state}">${esc(status.badge)}</span>
          <button class="text-button schedule-edit" type="button" data-action="open-schedule-settings" title="编辑课表" aria-label="编辑课表">${icon('edit')}</button>
        </div>
      </div>
      ${main}
      ${nextLine}`;
  }

  function findScheduleIndex(entries, target) {
    if (!target) return -1;
    return entries.findIndex((entry) => (
      entry.name === target.name && entry.start === target.start && entry.end === target.end
    ));
  }

  function barNextLabel(across) {
    if (!across) return '本周暂无后续课程';
    const day = across.dayOffset === 1 ? '明天' : across.dayLabel;
    return `下一节：${day} ${across.entry.name}`;
  }

  function renderScheduleBar(now) {
    const weekday = core.dayKey(now);
    const entries = state.schedule[weekday] || [];
    const status = core.getScheduleStatus(entries, now);
    const across = core.getNextCourseAcrossDays(state.schedule, now);
    const currentIndex = status.state === 'class' ? status.currentIndex : -1;
    const nextIndex = findScheduleIndex(entries, status.next);
    const finishedIndex = status.state === 'after'
      ? entries.length - 1
      : status.state === 'class'
        ? status.currentIndex - 1
        : status.state === 'break'
          ? status.currentIndex
          : -1;
    let title;
    let meta;

    if (status.state === 'class') {
      title = `第 ${status.currentIndex + 1} 节 · ${status.current.name}`;
      meta = core.formatRemaining(status.remainingSeconds);
      if (status.next) meta += ` · 下一节 ${status.next.name}`;
      else meta += ` · ${barNextLabel(across)}`;
    } else if (status.state === 'break') {
      title = '课间休息';
      meta = `${core.formatRemaining(status.remainingSeconds)} · 下一节 ${status.next.name}`;
    } else if (status.state === 'before') {
      title = `即将开始 · ${status.next.name}`;
      meta = core.formatRemaining(status.remainingSeconds);
    } else if (status.state === 'after') {
      title = '今日课程已结束';
      meta = barNextLabel(across);
    } else {
      title = '今日休息';
      meta = barNextLabel(across);
    }

    const periodHtml = entries.map((entry, index) => {
      const current = index === currentIndex;
      const next = index === nextIndex && !current;
      const classes = ['bar-period'];
      if (current) classes.push('is-current');
      else if (next) classes.push('is-next');
      else if (index <= finishedIndex) classes.push('is-past');
      const progress = current
        ? `<i class="bar-period-progress" aria-hidden="true"><b style="width:${Math.round(status.progress * 100)}%"></b></i>`
        : '';
      return `<div class="${classes.join(' ')}" role="listitem" data-testid="schedule-bar-period" data-period-index="${index}"${current ? ' aria-current="true"' : ''}>
        <span class="bar-period-index">第 ${index + 1} 节</span>
        <strong class="bar-period-name">${esc(entry.name)}</strong>
        ${progress}
      </div>`;
    }).join('');
    const eyebrow = `今日课表 · ${core.weekdayCN(now)} · ${entries.length ? `共 ${entries.length} 节` : '今日休息'}`;
    const body = entries.length
      ? `<div class="schedule-bar-periods" role="list" aria-label="今日课程">${periodHtml}</div>`
      : '<div class="schedule-bar-empty"><strong>今天没有排课</strong><span>点右侧编辑按钮，可在设置中心添加课程。</span></div>';

    els.scheduleCard.innerHTML = `
      <div class="schedule-bar" data-testid="schedule-bar">
        <div class="schedule-bar-summary">
          <span class="schedule-bar-eyebrow">${esc(eyebrow)}</span>
          <strong class="schedule-bar-title" data-testid="schedule-bar-title">${esc(title)}</strong>
          <span class="schedule-bar-meta" data-testid="schedule-bar-meta">${esc(meta)}</span>
        </div>
        ${body}
        <button class="icon-button schedule-bar-edit" type="button" data-action="open-schedule-settings" title="编辑课表" aria-label="编辑课表">${icon('edit')}</button>
      </div>`;
  }

  function renderDates() {
    const items = core.getDateCountdowns(state.importantDates, nowRef);
    const atLimit = state.importantDates.length >= core.IMPORTANT_MAX;
    const headAction = atLimit
      ? '<span class="text-button">已满 8 个</span>'
      : `<button class="pill-button" type="button" data-action="add-date" title="添加倒数日">${icon('plus')}<span>添加</span></button>`;
    let body;
    if (!items.length) {
      body = `<div class="empty-state">
        <div class="empty-icon">${icon('calendar')}</div>
        <strong>还没有倒数日</strong>
        <p>考试、放假、运动会……<br>把值得期待的日子记下来。</p>
        <button class="btn btn-soft btn-sm" type="button" data-action="add-date">${icon('plus')}添加倒数日</button>
      </div>`;
    } else {
      let nextMarked = false;
      body = `<div class="dates-list">${items.map((item) => {
        const isNext = !item.isPast && !nextMarked;
        if (isNext) nextMarked = true;
        return `<button class="date-row${isNext ? ' is-next' : ''}${item.isPast ? ' is-past' : ''}" type="button" data-action="open-date" data-date-id="${esc(item.id)}" title="编辑「${esc(item.title)}」">
          <span class="date-block"><span class="date-day">${item.dateObject.getDate()}</span><span class="date-month">${item.dateObject.getMonth() + 1} 月</span></span>
          <span class="date-info"><span class="date-title">${esc(item.title)}</span><span class="date-sub">${core.longDate(item.dateObject)} · ${core.weekdayCN(item.dateObject)}</span></span>
          <span class="date-days">${esc(item.daysLabel)}</span>
        </button>`;
      }).join('')}</div>`;
    }
    els.datesCard.innerHTML = `
      <div class="card-head">
        <div>
          <h2 class="card-title"><span class="title-mark"></span>重要日子</h2>
          <p class="card-sub">把值得期待的日子记下来</p>
        </div>
        <div class="card-head-side">${headAction}</div>
      </div>
      ${body}`;
  }

  function randomNameClass(text, placeholder) {
    return `random-name${placeholder ? ' is-placeholder' : ''}${text.length > 5 ? ' is-long' : ''}`;
  }

  function renderRandomBody() {
    const roster = state.roster;
    const count = roster.length;
    const noRepeat = state.picker.noRepeat;
    const drawn = state.picker.drawn;
    const remaining = noRepeat ? Math.max(0, count - drawn.length) : count;
    const last = state.picker.lastResult;
    let kicker;
    let name;
    let sub;
    let placeholder = false;
    let primaryLabel;
    let primaryIcon = 'shuffle';
    let primaryAction = 'draw-name';
    let primaryDisabled = false;
    let showReset = false;
    let resetLabel = '重置本轮';

    if (!count) {
      kicker = '随机点名';
      name = '准备好了吗？';
      placeholder = true;
      sub = '先在设置中心添加名单，再开始抽取。';
      primaryLabel = '去添加名单';
      primaryIcon = 'users';
      primaryAction = 'open-roster';
    } else if (ui.drawing) {
      kicker = '正在抽取…';
      name = '请稍候';
      placeholder = true;
      sub = '正在打乱顺序，马上揭晓。';
      primaryLabel = '抽取中';
      primaryDisabled = true;
    } else if (noRepeat && remaining === 0) {
      kicker = `本轮已抽 ${drawn.length} / ${count}`;
      name = '本轮已抽完';
      placeholder = true;
      sub = '每位同学都抽到过了，点击下方重新开始一轮。';
      primaryLabel = '重新开始一轮';
      showReset = true;
    } else if (last) {
      kicker = noRepeat ? `本轮已抽 ${drawn.length} / ${count} · 不重复` : '随机点名 · 可重复';
      name = last;
      sub = noRepeat ? `还剩 ${remaining} 位同学待抽取` : '每次独立抽取，可重复抽到同一位同学。';
      primaryLabel = '再抽一位';
      showReset = noRepeat;
    } else {
      kicker = noRepeat ? `本轮已抽 0 / ${count} · 不重复` : '随机点名 · 可重复';
      name = '准备好了吗？';
      placeholder = true;
      sub = noRepeat ? '第一位会是谁呢？' : '每次独立抽取，可重复抽到同一位同学。';
      primaryLabel = '抽取一位';
      showReset = noRepeat;
      resetLabel = '重置本轮';
    }

    if (!noRepeat) { showReset = false; }
    const popClass = ui.drawJustFinished && !placeholder ? ' pop' : '';
    ui.drawJustFinished = false;
    return `<div class="random-stage">
        <span class="random-kicker">${esc(kicker)}</span>
        <div class="${randomNameClass(name, placeholder)}${popClass}" id="randomName" data-testid="random-result">${esc(name)}</div>
        <span class="random-sub">${esc(sub)}</span>
      </div>
      <div class="random-actions">
        <button class="btn btn-primary" type="button" data-action="${primaryAction}" data-testid="draw-button" ${primaryDisabled ? 'disabled' : ''}>${icon(primaryIcon)}${esc(primaryLabel)}</button>
        ${showReset ? `<button class="btn btn-ghost" type="button" data-action="reset-round" data-testid="reset-round" ${drawn.length === 0 ? 'disabled' : ''}>${icon('reset')}${resetLabel}</button>` : ''}
      </div>`;
  }

  function renderTimerBody() {
    const timer = state.timer;
    const remaining = core.timerRemaining(timer, Date.now());
    const progress = core.timerProgress(timer, Date.now());
    const running = timer.state === 'running';
    const paused = timer.state === 'paused';
    const finished = timer.state === 'finished';
    const stateLabel = running ? '计时中' : paused ? '已暂停' : finished ? '时间到' : '准备开始';
    const caption = running
      ? '专注当下，时间会替你记录。'
      : paused ? '已暂停，休息一下再继续。' : finished ? '时间到！休息一下，再出发。' : '选一个时长，开始专注。';
    const toggleLabel = running ? '暂停' : paused ? '继续' : finished ? '再来一次' : '开始计时';
    const toggleIcon = running ? 'pause' : 'play';
    const presets = [1, 3, 5, 10, 15, 25];
    const activePreset = timer.durationMs / 60000;
    return `<div class="timer-body">
      <div class="timer-display${running ? ' is-running' : ''}${finished ? ' is-finished' : ''}">
        <div class="timer-digits" id="timerDigits" data-testid="timer-digits">${core.formatTimer(remaining)}</div>
        <div class="timer-caption"><span>${caption}</span><span class="timer-mode-tag" id="timerModeTag">${stateLabel}</span></div>
        <div class="timer-progress" aria-hidden="true"><i id="timerProgressBar" style="width:${Math.round(progress * 100)}%"></i></div>
      </div>
      <div class="timer-presets" aria-label="常用计时时长">
        ${presets.map((minutes) => `<button class="timer-preset${activePreset === minutes ? ' active' : ''}" type="button" data-action="timer-preset" data-minutes="${minutes}" ${running ? 'disabled' : ''}>${minutes}′</button>`).join('')}
      </div>
      <div class="timer-custom">
        <span>自定义</span>
        <input type="number" id="timerCustomMinutes" min="1" max="180" step="1" value="${Math.round(timer.durationMs / 60000)}" aria-label="自定义分钟数" ${running ? 'disabled' : ''}>
        <span>分钟</span>
        <button class="btn btn-soft" type="button" data-action="timer-custom-set" ${running ? 'disabled' : ''}>设定</button>
        <span class="timer-custom-hint">1–180 分钟</span>
      </div>
      <div class="timer-actions">
        <button class="btn btn-primary" type="button" data-action="timer-toggle" data-testid="timer-toggle">${icon(toggleIcon)}${toggleLabel}</button>
        <button class="btn btn-ghost" type="button" data-action="timer-reset" title="重置计时" ${timer.state === 'idle' ? 'disabled' : ''}>${icon('reset')}重置</button>
      </div>
    </div>`;
  }

  function renderTools() {
    els.toolsCard.innerHTML = `
      <div class="card-head">
        <div>
          <h2 class="card-title"><span class="title-mark"></span>快捷工具</h2>
          <p class="card-sub">点名更公平，计时更专注</p>
        </div>
      </div>
      <div class="tool-tabs" role="tablist" aria-label="快捷工具切换">
        <button class="tool-tab${ui.toolsTab === 'random' ? ' active' : ''}" type="button" role="tab" aria-selected="${ui.toolsTab === 'random'}" data-action="tool-tab" data-tool-tab="random">${icon('shuffle')}随机点名</button>
        <button class="tool-tab${ui.toolsTab === 'timer' ? ' active' : ''}" type="button" role="tab" aria-selected="${ui.toolsTab === 'timer'}" data-action="tool-tab" data-tool-tab="timer">${icon('timer')}课堂计时</button>
      </div>
      <div class="tool-body">${ui.toolsTab === 'timer' ? renderTimerBody() : renderRandomBody()}</div>`;
  }

  // ==========================================================================
  // 设置中心渲染
  // ==========================================================================

  function settingToggleHtml(toggle, title, desc, checked, disabled) {
    return `<div class="toggle-row">
      <div class="toggle-copy"><strong>${title}</strong><span>${desc}</span></div>
      <label class="switch">
        <input type="checkbox" data-setting-toggle="${toggle}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} aria-label="${title}">
        <span class="switch-track"></span>
      </label>
    </div>`;
  }

  function themeOptionHtml(value, label, caption) {
    return `<button class="theme-option${state.settings.theme === value ? ' active' : ''}" type="button" data-setting-action="theme" data-value="${value}" aria-pressed="${state.settings.theme === value}" title="切换到${label}主题">
      <span class="theme-preview ${value}"></span>
      <span class="theme-option-label">${label}<small>${caption}</small></span>
    </button>`;
  }

  function renderBasicTab() {
    const desktop = host.isDesktop;
    const desktopPanel = desktop
      ? `<section class="settings-section">
          <h3 class="section-title"><span class="title-icon">${icon('monitor')}</span>桌面行为</h3>
          <p class="section-desc">桌面版可以变成置顶挂件、自动进入托盘，也可以随 Windows 一起启动。</p>
          <div class="panel">
            <div class="field">${settingToggleHtml('topmost', '窗口置顶', '始终显示在其他窗口上方，适合作为教室看板。', host.topmost, !host.ready)}</div>
            <div class="field">${settingToggleHtml('locked', '锁定位置与大小', '锁定后不能拖动或缩放窗口，避免误触。', host.locked, !host.ready)}</div>
            <div class="field">${settingToggleHtml('autoStart', '开机自动启动', '登录 Windows 后自动打开上一次使用的看板或挂件。', host.autoStart, !host.ready)}</div>
          </div>
          <div class="callout neutral">${icon('info')}<div>窗口大小、位置和模式会自动记住。系统托盘菜单里也可以切换看板、挂件、置顶、锁定和自启动。</div></div>
        </section>`
      : `<section class="settings-section">
          <h3 class="section-title"><span class="title-icon">${icon('monitor')}</span>网页版说明</h3>
          <div class="callout neutral">${icon('info')}<div><strong>当前是网页版。</strong>网页版只提供完整看板；系统托盘、桌面挂件、置顶、拖动缩放和开机自启动由桌面版的 <code>班级工具箱.exe</code> 提供。</div></div>
        </section>`;
    return `
      <section class="settings-section">
        <h3 class="section-title"><span class="title-icon">${icon('sliders')}</span>班级名片</h3>
        <p class="section-desc">班级名称会显示在完整看板顶部和桌面挂件上；每日一言会按日期自己更换。</p>
        <div class="panel">
          <div class="field">
            <label class="field-label" for="settingClassName">班级名称</label>
            <input class="text-input" id="settingClassName" type="text" maxlength="18" value="${esc(state.settings.className)}" data-setting-field="className" autocomplete="off" placeholder="例如：高三（1）班">
            <p class="field-hint">最多 18 个字；留空会恢复默认班级名称。</p>
          </div>
          <div class="daily-note-card">
            <span class="daily-note-icon">${icon('book')}</span>
            <div class="daily-note-copy">
              <strong>每日一言</strong>
              <span>内置 60 句经典诗文，每天零点自动换一句。全部保存在本机，无需联网，也不用手动编辑。</span>
            </div>
          </div>
        </div>
      </section>

      <section class="settings-section">
        <h3 class="section-title"><span class="title-icon">${icon('palette')}</span>外观</h3>
        <p class="section-desc">浅色像晨光里的纸页，深色像晚自习的墨蓝；四种强调色会贯穿整块看板。</p>
        <div class="panel">
          <div class="field">
            <div class="field-label">主题</div>
            <div class="theme-grid">
              ${themeOptionHtml('light', '浅色', '晨光')}
              ${themeOptionHtml('dark', '深色', '夜读')}
            </div>
          </div>
          <div class="field">
            <div class="field-label">强调色</div>
            <div class="accent-grid">
              ${core.ACCENTS.map((accent) => `<button class="accent-option${state.settings.accent === accent ? ' active' : ''}" type="button" data-setting-action="accent" data-value="${accent}" aria-pressed="${state.settings.accent === accent}" title="${core.ACCENT_LABELS[accent]}">
                <span class="accent-swatch swatch-${accent}"></span>${core.ACCENT_LABELS[accent]}
              </button>`).join('')}
            </div>
          </div>
        </div>
      </section>

      ${desktopPanel}`;
  }

  function renderCountdownTab() {
    const auto = state.countdown.auto;
    const info = core.resolveCountdown(state, nowRef);
    const preview = auto
      ? `距离 ${info.year} 年高考还有 ${info.days} 天`
      : info.isPast ? `「${info.label}」已经结束` : `距离「${info.label}」还有 ${info.days} 天`;
    const autoDesc = '固定指向每年 6 月 7 日。高考结束（6 月 10 日）后，自动切换到下一年 6 月 7 日，目标名称会恢复为「高考」。';
    return `
      <section class="settings-section">
        <h3 class="section-title"><span class="title-icon">${icon('flag')}</span>高考倒计时</h3>
        <p class="section-desc">设好目标，剩下交给每天的努力。倒计时按自然日计算，跨过零点会自动更新。</p>
        <div class="panel">
          <div class="field">
            <label class="field-label" for="countdownLabel">目标名称</label>
            <input class="text-input" id="countdownLabel" type="text" maxlength="16" value="${esc(auto ? '高考' : state.countdown.label)}" data-setting-field="countdownLabel" ${auto ? 'disabled' : ''} autocomplete="off" placeholder="例如：期末考试">
          </div>
          <div class="field">
            <label class="field-label" for="countdownDate">目标日期</label>
            <input class="text-input" id="countdownDate" type="date" min="2000-01-01" max="2199-12-31" value="${esc(info.targetDate)}" data-setting-field="countdownDate" ${auto ? 'disabled' : ''}>
            <p class="field-hint">${auto ? '自动模式下日期由系统计算，关闭下方开关后可以修改。' : '可以选择任意未来的目标日期；过去的日期会显示为已结束。'}</p>
          </div>
          <div class="callout neutral" style="margin-top:0">${settingToggleHtml('countdownAuto', '自动顺延到下一届高考', autoDesc, auto, false)}</div>
          <div class="countdown-preview" data-testid="countdown-preview">
            <span>当前显示</span><strong>${esc(preview)}</strong>
          </div>
        </div>
        <div class="callout">${icon('info')}<div>高考日期请以所在省份的实际考试安排为准。自动顺延只在目标日期为高考时使用；如果要倒数其他日子，请关闭自动顺延。</div></div>
      </section>`;
  }

  function sourceLabel(source) {
    if (source === 'gps') return '自动定位';
    if (source === 'search') return '手动选择';
    return '默认城市';
  }

  function citySearchResultsHtml() {
    if (ui.citySearchStatus === 'loading') return '<div class="search-note">正在搜索城市…</div>';
    if (ui.citySearchStatus === 'error') return `<div class="search-note error">${esc(ui.citySearchError)}</div>`;
    if (ui.citySearchStatus !== 'done') return '';
    if (!ui.cityResults.length) return '<div class="search-note">没有找到这个县 / 市。可以只输入县名，例如“东城”，或检查是否有错别字。</div>';
    return `<div class="city-results">${ui.cityResults.map((result, index) => {
      const hierarchy = regionIndex.hierarchyLabel(result);
      return `<div class="city-result">
        <div class="city-result-copy">
          <div class="city-result-name">${esc(result.name)}<span class="result-level">${esc(regionIndex.levelLabel(result.level))}</span></div>
          <div class="city-result-meta">${esc(hierarchy || '—')}</div>
        </div>
        <button class="btn btn-soft btn-sm" type="button" data-setting-action="choose-city" data-index="${index}">${icon('check')}使用</button>
      </div>`;
    }).join('')}</div>`;
  }

  function locationPrecisionHint(location) {
    if (!location) return '';
    if (location.source === 'gps' && location.distanceKm != null) {
      return `系统定位已匹配到「${location.name}」，距${location.level === 'county' ? '县' : '市'}中心约 ${regionIndex.formatDistance(location.distanceKm)}；天气仍按实际定位坐标获取。`;
    }
    if (location.source === 'gps' && location.precision === 'gps') {
      return '已获取当前位置，但附近没有匹配到县级行政区；天气按实际定位坐标获取。';
    }
    if (location.level === 'county') return '当前按县级中心点获取天气。天气来自 Open-Meteo；需要更新天气时才联网。';
    if (location.level === 'province') return '当前按省级中心点获取天气；可直接搜索所在县 / 区，或点击“定位到所在县”。';
    return '当前按市级中心点获取天气；如需更精确，可直接搜索所在县 / 区，或点击“定位到所在县”。';
  }

  function renderWeatherTab() {
    const location = state.weather.location;
    const cache = state.weather.cache;
    const counts = regionIndex.counts;
    const cacheNote = cache ? `上次获取：${formatDateTime(cache.fetchedAt)}` : (weatherStatus.loading ? '正在获取天气…' : '尚未获取天气');
    const lat = Number(location.latitude).toFixed(3);
    const lon = Number(location.longitude).toFixed(3);
    return `
      <section class="settings-section">
        <h3 class="section-title"><span class="title-icon">${icon('map-pin')}</span>天气与定位</h3>
        <p class="section-desc">已内置全国省、市、县行政区索引，可以直接搜索县 / 区，定位也会匹配最近的县。搜索本身不需要联网；更新天气仍需要网络，获取成功后会缓存在本机。</p>
        <div class="panel">
          <div class="city-current">
            <div class="city-current-icon">${icon('map-pin')}</div>
            <div class="city-current-copy">
              <div class="city-current-name" data-testid="weather-location">${esc(core.locationLabel(location))}</div>
              <div class="city-current-meta">纬度 ${lat} · 经度 ${lon} · ${sourceLabel(location.source)}</div>
            </div>
          </div>
          <div class="data-actions">
            <button class="btn btn-soft btn-sm" type="button" data-setting-action="nearby" ${ui.geoBusy ? 'disabled' : ''}>${icon('locate')}${ui.geoBusy ? '正在定位…' : '定位到所在县'}</button>
            <button class="btn btn-secondary btn-sm" type="button" data-setting-action="refresh-weather-settings" ${weatherStatus.loading ? 'disabled' : ''}>${icon('refresh')}${weatherStatus.loading ? '正在刷新…' : '刷新天气'}</button>
          </div>
          <p class="field-hint" style="margin-top:10px">${esc(locationPrecisionHint(location))}</p>
          <p class="field-hint" style="margin-top:4px">${esc(cacheNote)}</p>
          ${ui.geoError ? `<div class="search-note error">${esc(ui.geoError)}</div>` : ''}
        </div>
        <div class="panel">
          <div class="field">
            <label class="field-label" for="citySearchInput">搜索县 / 区 / 市</label>
            <div class="city-search-row">
            <input class="text-input" id="citySearchInput" type="search" value="${esc(ui.cityQuery)}" data-setting-field="cityQuery" placeholder="输入县名，例如：东城区、东城、北京市" autocomplete="off" ${ui.citySearchStatus === 'loading' ? 'disabled' : ''}>
              <button class="btn btn-primary" type="button" data-setting-action="search-city" data-testid="city-search-button" ${ui.citySearchStatus === 'loading' ? 'disabled' : ''}>${icon('search')}${ui.citySearchStatus === 'loading' ? '搜索中' : '搜索'}</button>
            </div>
            <p class="field-hint">已收录 ${counts.total} 个省级 / 地市 / 县级条目，其中 ${counts.county} 个县级行政区。支持县名、区名、城市名和全拼；同名地区会同时列出所属省市。</p>
          </div>
          <div data-testid="city-results">${citySearchResultsHtml()}</div>
        </div>
        <div class="callout neutral">${icon('shield')}<div><strong>区县搜索在本机完成。</strong>天气数据来自 Open-Meteo；使用“定位到所在县”时会向系统申请定位权限，坐标仅用于匹配最近县和获取天气。名单、课表和配置不会上传。</div></div>
        ${weatherStatus.error && cache ? `<div class="callout warning">${icon('wifi-off')}<div>最近一次更新失败：${esc(weatherStatus.error)} 当前仍显示缓存数据。</div></div>` : ''}
      </section>`;
  }

  function renderScheduleTab() {
    const day = core.DAY_KEYS.includes(ui.scheduleDay) ? ui.scheduleDay : core.dayKey(nowRef);
    const entries = state.schedule[day] || [];
    const dayTabs = core.DAY_KEYS.map((key) => {
      const count = (state.schedule[key] || []).length;
      return `<button class="day-tab${key === day ? ' active' : ''}" type="button" data-setting-action="day-tab" data-day="${key}" title="${core.DAY_LABELS[key]}${key === core.dayKey(nowRef) ? '（今天）' : ''}">
        ${core.DAY_LABELS[key]}<span>${count}</span>
      </button>`;
    }).join('');
    const rows = entries.map((entry, index) => `<div class="course-row">
      <span class="course-index">${String(index + 1).padStart(2, '0')}</span>
      <input type="time" value="${esc(entry.start)}" data-course-index="${index}" data-course-field="start" aria-label="${core.DAY_LABELS[day]}第 ${index + 1} 节上课时间">
      <span class="course-dash">—</span>
      <input type="time" value="${esc(entry.end)}" data-course-index="${index}" data-course-field="end" aria-label="${core.DAY_LABELS[day]}第 ${index + 1} 节下课时间">
      <input type="text" value="${esc(entry.name)}" maxlength="24" data-course-index="${index}" data-course-field="name" aria-label="${core.DAY_LABELS[day]}第 ${index + 1} 节课程名称" placeholder="课程名称" autocomplete="off">
      <button class="row-delete" type="button" data-setting-action="delete-course" data-course-index="${index}" title="删除这节课" aria-label="删除第 ${index + 1} 节课">${icon('trash')}</button>
    </div>`).join('');
    return `
      <section class="settings-section">
        <h3 class="section-title"><span class="title-icon">${icon('calendar')}</span>今日课表</h3>
        <p class="section-desc">按星期维护作息，看板会按当前时间自动识别上课、课间、课前和课后。默认课表只是示例，请改成自己班的作息。</p>
        <div class="schedule-day-tabs" role="tablist" aria-label="选择星期">${dayTabs}</div>
        <div class="schedule-toolbar">
          <button class="btn btn-secondary btn-sm" type="button" data-setting-action="copy-weekdays" ${entries.length === 0 ? 'disabled' : ''}>${icon('list')}复制到周一至周五</button>
          <button class="btn btn-ghost btn-sm" type="button" data-setting-action="clear-day" ${entries.length === 0 ? 'disabled' : ''}>${icon('trash')}清空本日</button>
        </div>
        <div class="schedule-list" data-testid="schedule-editor">
          ${rows || `<div class="schedule-list-empty">${core.DAY_LABELS[day]}还没有课程。<br>点击下方按钮添加，或使用“复制到周一至周五”。</div>`}
        </div>
        <button class="add-course" type="button" data-setting-action="add-course">${icon('plus')}添加一节课</button>
        <p class="field-hint" style="margin-top:10px">修改会自动保存。上课与下课时间不能倒置，课程之间不能重叠；将某一天复制到周一至周五时，会覆盖工作日的旧课表。</p>
      </section>`;
  }

  function rosterChipsHtml(names) {
    if (!names.length) return '<div class="roster-empty">还没有添加名单。输入姓名或导入 TXT / CSV 后，会在这里预览。</div>';
    const visible = names.slice(0, 60);
    return `${visible.map((name) => `<span class="name-chip">${esc(name)}</span>`).join('')}${names.length > visible.length ? `<span class="name-chip more">+${names.length - visible.length}</span>` : ''}`;
  }

  function renderRosterTab() {
    const roster = state.roster;
    const noRepeat = state.picker.noRepeat;
    const drawnCount = state.picker.drawn.length;
    const remaining = Math.max(0, roster.length - drawnCount);
    const roundText = noRepeat
      ? `本轮已抽 ${drawnCount} 人，剩余 ${remaining} 人。`
      : '不重复抽取已关闭，每次抽取相互独立。';
    return `
      <section class="settings-section">
        <h3 class="section-title"><span class="title-icon">${icon('users')}</span>班级与点名</h3>
        <p class="section-desc">名单只保存在本机。每行一个姓名，也可以导入 TXT / CSV；重复姓名会自动合并。</p>
        <div class="panel">
          <div class="roster-meta"><span>班级名单</span><strong id="rosterCountLabel">已添加 ${roster.length} / ${core.ROSTER_MAX} 人</strong></div>
          <textarea class="text-input" id="rosterTextarea" rows="6" data-setting-field="rosterText" spellcheck="false" placeholder="张三&#10;李四&#10;王五" aria-label="班级名单，每行一个姓名">${esc(roster.join('\n'))}</textarea>
          <p class="field-hint">支持换行、逗号、顿号等分隔；带“姓名”表头的 CSV 会自动取姓名列。最多 ${core.ROSTER_MAX} 人。</p>
          <div class="roster-actions">
            <button class="btn btn-secondary btn-sm" type="button" data-setting-action="import-roster">${icon('upload')}导入 TXT / CSV</button>
            <button class="btn btn-ghost btn-sm" type="button" data-setting-action="clear-roster" ${roster.length === 0 ? 'disabled' : ''}>${icon('trash')}清空名单</button>
          </div>
          <div class="roster-preview" id="rosterPreview">${rosterChipsHtml(roster)}</div>
        </div>
        <div class="panel">
          <div class="callout neutral" style="margin:0">${settingToggleHtml('noRepeat', '本轮不重复抽取', '开启后，每位同学在一轮中只会被抽到一次；抽完可以重新开始一轮。关闭后每次独立随机，可能重复抽到同一位同学。', noRepeat, false)}</div>
          <p class="field-hint" style="margin-top:10px">${roundText}</p>
          <div class="data-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-setting-action="reset-round-settings" ${drawnCount === 0 ? 'disabled' : ''}>${icon('reset')}重置本轮</button>
          </div>
        </div>
        <div class="callout">${icon('info')}<div>随机点名使用浏览器的安全随机数，抽取动画只是展示。关掉设置中心或把窗口收进托盘都不会影响已经记录的本轮结果。</div></div>
      </section>`;
  }

  function renderDatesTab() {
    const list = state.importantDates;
    const atLimit = list.length >= core.IMPORTANT_MAX;
    const draftDate = ui.dateDraft.date || core.formatDate(core.addDays(nowRef, 30));
    const rows = list.map((item) => `<div class="date-edit-row">
      <input class="text-input" type="text" maxlength="30" value="${esc(item.title)}" data-date-field="title" data-date-id="${esc(item.id)}" aria-label="倒数日名称" placeholder="日子名称">
      <input class="text-input" type="date" value="${esc(item.date)}" data-date-field="date" data-date-id="${esc(item.id)}" aria-label="倒数日日期">
      <button class="row-delete" type="button" data-setting-action="delete-date" data-date-id="${esc(item.id)}" title="删除这个倒数日" aria-label="删除「${esc(item.title)}」">${icon('trash')}</button>
    </div>`).join('');
    return `
      <section class="settings-section">
        <h3 class="section-title"><span class="title-icon">${icon('book')}</span>重要日子<span class="count">${list.length} / ${core.IMPORTANT_MAX}</span></h3>
        <p class="section-desc">最多添加 8 个倒数日。看板会把今天和未来的日子按远近排列，已经过去的日子排在后面。</p>
        <div class="panel">
          <div class="date-add-row">
            <input class="text-input" id="newDateTitle" type="text" maxlength="30" value="${esc(ui.dateDraft.title || '')}" data-date-new="title" aria-label="新倒数日名称" placeholder="例如：期末考试" autocomplete="off" ${atLimit ? 'disabled' : ''}>
            <input class="text-input" id="newDateValue" type="date" value="${esc(draftDate)}" data-date-new="date" aria-label="新倒数日日期" ${atLimit ? 'disabled' : ''}>
            <button class="btn btn-primary" type="button" data-setting-action="add-date" data-testid="add-date-button" ${atLimit ? 'disabled' : ''}>${icon('plus')}添加</button>
          </div>
          ${atLimit ? `<div class="callout warning" style="margin:0 0 11px">${icon('info')}<div>已经添加了 8 个倒数日。如需新增，请先删除一个旧的日子。</div></div>` : ''}
          ${rows ? `<div data-testid="date-editor">${rows}</div>` : `<div class="date-empty">还没有倒数日。<br>考试、放假、运动会、毕业典礼……把值得期待的日子记下来。</div>`}
        </div>
        <div class="callout">${icon('info')}<div>日期过期不会自动删除，会改为显示“已过 N 天”。考试安排请以学校通知为准。</div></div>
      </section>`;
  }

  function renderDataTab() {
    const locationNote = host.isDesktop
      ? '桌面版数据位于 %LocalAppData%\\ClassToolbox，卸载或移动 exe 不会自动删除名单与配置。'
      : '网页版数据保存在当前浏览器的本地存储中；换浏览器、清理站点数据或换电脑前请先导出备份。';
    return `
      <section class="settings-section">
        <h3 class="section-title"><span class="title-icon">${icon('shield')}</span>数据与备份</h3>
        <p class="section-desc">班级名称、课表、名单、倒数日和天气城市都可以导出为一个 JSON 备份文件；恢复备份会覆盖当前配置。</p>
        <div class="panel data-card panel-strong">
          <div class="data-card-icon">${icon('download')}</div>
          <div class="data-card-copy">
            <h4>导出配置</h4>
            <p>把当前设置、课表、名单和倒数日保存到桌面或其他文件夹，方便备份、迁移到另一台教室电脑。</p>
            <div class="data-actions"><button class="btn btn-primary btn-sm" type="button" data-setting-action="export-data" data-testid="export-data">${icon('download')}导出配置备份</button></div>
          </div>
        </div>
        <div class="panel data-card">
          <div class="data-card-icon">${icon('upload')}</div>
          <div class="data-card-copy">
            <h4>从备份恢复</h4>
            <p>选择之前导出的 .json 文件。确认后，当前设置会被备份内容替换；桌面位置和开机自启不受影响。</p>
            <div class="data-actions"><button class="btn btn-secondary btn-sm" type="button" data-setting-action="import-data" data-testid="import-data">${icon('upload')}选择备份文件</button></div>
          </div>
        </div>
        <div class="panel">
          <div class="section-title" style="font-size:12.5px;margin-bottom:7px"><span class="title-icon">${icon('info')}</span>数据保存在哪里</div>
          <p class="section-desc" style="margin-bottom:0">${esc(locationNote)}</p>
        </div>
      </section>

      <section class="settings-section">
        <h3 class="section-title"><span class="title-icon">${icon('book')}</span>使用帮助</h3>
        <div class="panel">
          <ul class="info-list">
            <li>课表与名单：在“课表”里按星期修改课程，在“名单”里粘贴或导入姓名。</li>
            <li>桌面挂件：桌面版点击顶部“桌面挂件”，或右键系统托盘图标切换。</li>
            <li>课堂计时：关闭计时面板或隐藏到系统托盘后仍会继续，结束时桌面版会弹出系统通知并播放提示音。</li>
            <li>天气与定位：县 / 区搜索在本机完成；只有更新天气、空气质量或使用系统自动定位时才需要联网。断网时其他功能照常使用。</li>
          </ul>
          <div class="data-actions"><button class="btn btn-ghost btn-sm" type="button" data-setting-action="replay-onboarding">${icon('book')}重新查看使用引导</button></div>
        </div>
      </section>

      <section class="settings-section">
        <h3 class="section-title"><span class="title-icon">${icon('refresh')}</span>恢复默认</h3>
        <div class="panel data-card danger-zone">
          <div class="data-card-icon">${icon('reset')}</div>
          <div class="data-card-copy">
            <h4>恢复默认设置</h4>
            <p>会恢复示例课表、默认天气城市、浅色暖橙外观，并清空名单、本轮点名记录、倒数日和课堂计时。桌面窗口位置与开机自启不会被修改。</p>
            <div class="data-actions"><button class="btn btn-danger btn-sm" type="button" data-setting-action="reset-all" data-testid="reset-all">${icon('reset')}恢复默认设置</button></div>
          </div>
        </div>
        <p class="version-line">班级工具箱 v${core.VERSION} · 数据本地优先 · 用时只联网获取天气与城市信息</p>
      </section>`;
  }

  function renderTabHtml(tab) {
    switch (tab) {
      case 'countdown': return renderCountdownTab();
      case 'weather': return renderWeatherTab();
      case 'schedule': return renderScheduleTab();
      case 'roster': return renderRosterTab();
      case 'dates': return renderDatesTab();
      case 'data': return renderDataTab();
      default: return renderBasicTab();
    }
  }

  function updateSettingsTabState() {
    $$('#settingsTabs [data-settings-tab]').forEach((button) => {
      const active = button.dataset.settingsTab === ui.settingsTab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  function renderSettingsTab(resetScroll) {
    if (!ui.settingsOpen) return;
    updateSettingsTabState();
    els.settingsContent.innerHTML = renderTabHtml(ui.settingsTab);
    if (resetScroll) els.settingsContent.scrollTop = 0;
  }

  function renderSettings() {
    renderSettingsTab(true);
  }

  function switchSettingsTab(tab) {
    if (!['basic', 'countdown', 'weather', 'schedule', 'roster', 'dates', 'data'].includes(tab)) return;
    ui.settingsTab = tab;
    if (tab === 'schedule') ui.scheduleDay = core.dayKey(new Date());
    if (tab === 'dates') {
      ui.dateDraft = { title: '', date: core.formatDate(core.addDays(new Date(), 30)) };
    }
    renderSettings();
  }

  // ==========================================================================
  // 使用引导
  // ==========================================================================

  function onboardingDotHtml(step) {
    return [0, 1, 2].map((index) => `<span class="onboard-dot${index === step ? ' active' : ''}"></span>`).join('');
  }

  function onboardingDraftFromState() {
    ui.onboardingDraft = { className: state.settings.className };
  }

  function collectOnboardingInputs() {
    const classNameInput = $('#onboardClassName');
    if (classNameInput) ui.onboardingDraft.className = classNameInput.value;
  }

  function onboardingVisualHtml() {
    const info = core.resolveCountdown(state, nowRef);
    return `<div class="onboard-brand">
        <img src="assets/icon.png" alt="" width="37" height="37">
        <div><strong>班级工具箱</strong><span>CLASS KIT · v${core.VERSION}</span></div>
      </div>
      <div class="onboard-visual-center">
        <div class="onboard-number-line"><span class="onboard-number">${info.days}</span><span class="onboard-number-unit">天</span></div>
        <h3>把教室里的每一天，<br>安放得井井有条。</h3>
        <p>距离 ${info.year} 年高考 · 目标日 ${core.chineseDate(info.target)}</p>
      </div>
      <div class="onboard-pills"><span class="onboard-pill">桌面挂件</span><span class="onboard-pill">离线可用</span><span class="onboard-pill">本地优先</span></div>`;
  }

  function onboardingContentHtml() {
    const step = ui.onboarding.step;
    const draft = ui.onboardingDraft;
    const daily = core.getDailyQuote(nowRef);
    if (step === 0) {
      return `<div class="onboarding-step-label">WELCOME · 第 1 步 / 共 3 步</div>
        <h2 id="onboardingTitle">欢迎来到班级工具箱</h2>
        <p class="onboarding-lead">这是一块为高中教室准备的桌面看板：高考倒计时、天气、课表、随机点名和课堂计时，都安放在同一个地方。把它放到教室电脑上，打开就是今天。</p>
        <div class="onboard-value-list">
          <div class="onboard-value"><span class="onboard-value-icon">${icon('monitor')}</span><div><strong>单文件桌面版</strong><span>一个 exe 加一个网页版文件夹，无需安装，复制到教室电脑即可使用。</span></div></div>
          <div class="onboard-value"><span class="onboard-value-icon">${icon('shield')}</span><div><strong>没有账号，不上传名单</strong><span>课表、名单和设置都保存在本机；只有天气与城市信息会联网获取。</span></div></div>
          <div class="onboard-value"><span class="onboard-value-icon">${icon('book')}</span><div><strong>离线也能用</strong><span>断网时倒计时、课表、点名、计时和已缓存的天气照常工作。</span></div></div>
        </div>
        <div class="onboarding-actions">
          <div class="onboard-dots">${onboardingDotHtml(0)}</div>
          <div class="onboard-actions-right"><button class="btn btn-primary btn-lg" type="button" data-onboard-action="next">开始设置${icon('arrow-right')}</button></div>
        </div>`;
    }
    if (step === 1) {
      return `<div class="onboarding-step-label">FEATURES · 第 2 步 / 共 3 步</div>
        <h2 id="onboardingTitle">一天里最常用的，都在这里</h2>
        <p class="onboarding-lead">从早读到晚自习，从一场考试到一次课堂提问，常用的课堂工具放在同一块看板上。</p>
        <div class="onboard-feature-grid">
          <div class="onboard-feature"><div class="onboard-feature-icon">${icon('flag')}</div><strong>高考倒计时</strong><span>每年 6 月 7 日自动计算；高考结束后顺延到下一年，也可改成自己的目标日。</span></div>
          <div class="onboard-feature"><div class="onboard-feature-icon">${icon('map-pin')}</div><strong>天气与定位</strong><span>当前天气、5 天预报、风力和空气质量；内置县级索引，支持搜索县 / 区、自动定位和断网缓存。</span></div>
          <div class="onboard-feature"><div class="onboard-feature-icon">${icon('calendar')}</div><strong>今日课表</strong><span>按星期设置课程，实时显示当前课程、剩余时间、课间和下一节。</span></div>
          <div class="onboard-feature"><div class="onboard-feature-icon">${icon('users')}</div><strong>点名与计时</strong><span>名单导入、本轮不重复抽取；课堂计时隐藏到托盘后也会继续。</span></div>
        </div>
        <div class="onboarding-actions">
          <div class="onboard-dots">${onboardingDotHtml(1)}</div>
          <div class="onboard-actions-right">
            <button class="btn btn-ghost" type="button" data-onboard-action="prev">${icon('chevron-left')}上一步</button>
            <button class="btn btn-primary btn-lg" type="button" data-onboard-action="next">下一步${icon('arrow-right')}</button>
          </div>
        </div>`;
    }
    return `<div class="onboarding-step-label">YOUR CLASS · 第 3 步 / 共 3 步</div>
      <h2 id="onboardingTitle">最后一步，把它变成自己班的</h2>
      <p class="onboarding-lead">先写下班级名称。每日一言会自己按日期更新；课表和名单之后可以在设置中心里慢慢改。</p>
      <div class="onboard-form">
        <div class="field">
          <label class="field-label" for="onboardClassName">班级名称</label>
          <input class="text-input" id="onboardClassName" type="text" maxlength="18" value="${esc(draft.className)}" autocomplete="off" placeholder="例如：高三（1）班">
        </div>
      </div>
      <div class="onboard-daily-preview">
        <div class="onboard-daily-head"><span>每日一言</span><span>${daily.month}月${daily.day}日 · 每天自动更新</span></div>
        <blockquote>“${esc(daily.text)}”</blockquote>
        <span class="onboard-daily-source">— ${esc(daily.source)}</span>
      </div>
      <div class="callout warning">${icon('info')}<div>现在的课表是<strong>示例课表</strong>，名单还是空的。完成引导后，记得去设置中心改成自己班的课表和名单。</div></div>
      <div class="onboarding-actions">
        <div class="onboard-dots">${onboardingDotHtml(2)}</div>
        <div class="onboard-actions-right">
          <button class="onboard-text-button" type="button" data-onboard-action="finish">完成，先看看</button>
          <button class="btn btn-primary" type="button" data-onboard-action="finish-settings">完成并去设置${icon('arrow-right')}</button>
        </div>
      </div>`;
  }

  function renderOnboarding() {
    if (!ui.onboarding.open) {
      els.onboardingModal.hidden = true;
      return;
    }
    els.onboardingModal.hidden = false;
    els.onboardingVisual.innerHTML = onboardingVisualHtml();
    els.onboardingContent.innerHTML = onboardingContentHtml();
    els.onboardingSkip.textContent = ui.onboarding.replay ? '关闭' : '跳过引导';
    updateInert();
  }

  function startOnboarding(replay) {
    ui.onboarding.open = true;
    ui.onboarding.step = 0;
    ui.onboarding.replay = Boolean(replay);
    onboardingDraftFromState();
    renderOnboarding();
    requestAnimationFrame(() => {
      const button = $('#onboardingContent .btn-primary');
      if (button) button.focus();
    });
  }

  function onboardingNavigate(action) {
    collectOnboardingInputs();
    if (action === 'next') {
      ui.onboarding.step = Math.min(2, ui.onboarding.step + 1);
      renderOnboarding();
    } else if (action === 'prev') {
      ui.onboarding.step = Math.max(0, ui.onboarding.step - 1);
      renderOnboarding();
    }
    requestAnimationFrame(() => {
      const target = $('#onboardingContent .btn-primary') || $('#onboardingContent button, #onboardingContent input');
      if (target) target.focus();
    });
  }

  function finishOnboarding(openSettingsAfter, skipped) {
    const wasReplay = ui.onboarding.replay;
    if (!skipped) {
      collectOnboardingInputs();
      const className = String(ui.onboardingDraft.className || '').replace(/\s+/g, ' ').trim().slice(0, 18) || core.DEFAULT_CLASS_NAME;
      state.settings.className = className;
    }
    state.onboarded = true;
    persistLocal();
    ui.onboarding.open = false;
    ui.onboarding.step = 0;
    ui.onboarding.replay = false;
    els.onboardingModal.hidden = true;
    updateInert();
    applyTheme();
    renderTopbar();
    renderBoard();
    if (openSettingsAfter) {
      openSettings('schedule');
    } else if (!wasReplay && !skipped) {
      showToast('欢迎使用班级工具箱。课表和名单可在设置中心修改。', 'success', 3600);
    } else if (wasReplay && skipped) {
      showToast('已关闭使用引导。', 'info', 2200);
    }
  }

  function skipOnboarding() {
    if (ui.onboarding.replay) {
      ui.onboarding.open = false;
      els.onboardingModal.hidden = true;
      updateInert();
      showToast('已关闭使用引导。', 'info', 2200);
    } else {
      finishOnboarding(false, true);
      showToast('已跳过引导。默认课表是示例，记得在设置中心修改。', 'info', 3800);
    }
  }

  // ==========================================================================
  // 设置中心开关
  // ==========================================================================

  function updateInert() {
    const blocked = ui.onboarding.open || ui.settingsOpen || Boolean(confirmResolver);
    els.app.inert = blocked;
    els.settingsModal.inert = Boolean(confirmResolver);
    if (blocked) els.app.setAttribute('aria-hidden', 'true');
    else els.app.removeAttribute('aria-hidden');
    updateResizeGrip();
  }

  function openSettings(tab, focusSelector) {
    const allowed = ['basic', 'countdown', 'weather', 'schedule', 'roster', 'dates', 'data'];
    ui.lastFocus = document.activeElement;
    ui.settingsOpen = true;
    ui.settingsTab = allowed.includes(tab) ? tab : 'basic';
    if (ui.settingsTab === 'schedule') ui.scheduleDay = core.dayKey(new Date());
    if (ui.settingsTab === 'weather') {
      ui.citySearchStatus = 'idle';
      ui.cityResults = [];
      ui.citySearchError = '';
      ui.cityQuery = '';
      ui.geoError = '';
    }
    if (ui.settingsTab === 'dates') ui.dateDraft = { title: '', date: core.formatDate(core.addDays(new Date(), 30)) };
    els.settingsModal.hidden = false;
    updateInert();
    renderSettings();
    requestAnimationFrame(() => {
      const target = focusSelector ? $(focusSelector) : $(`#settingsTabs [data-settings-tab="${ui.settingsTab}"]`);
      if (target) target.focus({ preventScroll: true });
    });
  }

  function closeSettings() {
    if (!ui.settingsOpen) return;
    ui.settingsOpen = false;
    els.settingsModal.hidden = true;
    updateInert();
    if (ui.lastFocus && document.contains(ui.lastFocus) && typeof ui.lastFocus.focus === 'function') {
      try { ui.lastFocus.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
    }
    ui.lastFocus = null;
  }

  // ==========================================================================
  // 确认弹窗与轻提示
  // ==========================================================================

  function confirmDialog(options) {
    const settings = options || {};
    return new Promise((resolve) => {
      if (confirmResolver) resolveConfirm(false);
      confirmResolver = resolve;
      ui.confirmOpen = true;
      els.confirmTitle.textContent = settings.title || '请确认';
      els.confirmText.textContent = settings.text || '';
      els.confirmOk.textContent = settings.confirmLabel || '确定';
      els.confirmOk.className = `btn ${settings.danger ? 'btn-danger' : 'btn-primary'}`;
      els.confirmIcon.classList.toggle('danger', Boolean(settings.danger));
      const use = els.confirmIcon.querySelector('use');
      if (use) use.setAttribute('href', `#i-${settings.icon || 'info'}`);
      els.confirmModal.hidden = false;
      updateInert();
      requestAnimationFrame(() => {
        if (settings.danger) els.confirmCancel.focus();
        else els.confirmOk.focus();
      });
    });
  }

  function resolveConfirm(value) {
    if (!confirmResolver) return;
    const resolver = confirmResolver;
    confirmResolver = null;
    ui.confirmOpen = false;
    els.confirmModal.hidden = true;
    updateInert();
    resolver(Boolean(value));
  }

  function showToast(message, tone, duration) {
    const toast = document.createElement('div');
    toast.className = `toast${tone === 'success' || tone === 'error' ? ` ${tone}` : ''}`;
    const symbol = tone === 'error' ? 'info' : tone === 'success' ? 'check' : 'info';
    toast.innerHTML = `${icon(symbol)}<span></span>`;
    toast.querySelector('span').textContent = message;
    while (els.toastRoot.children.length >= 4) els.toastRoot.removeChild(els.toastRoot.firstElementChild);
    els.toastRoot.appendChild(toast);
    const timeout = Number(duration) || 2600;
    setTimeout(() => {
      toast.classList.add('leaving');
      setTimeout(() => toast.remove(), 250);
    }, timeout);
  }

  // ==========================================================================
  // 天气网络
  // ==========================================================================

  async function fetchJson(url, timeoutMs, externalSignal) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs || 10000);
    const abortFromOutside = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener('abort', abortFromOutside, { once: true });
    }
    try {
      const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      if (timedOut) {
        const timeoutError = new Error('timeout');
        timeoutError.name = 'TimeoutError';
        throw timeoutError;
      }
      throw error;
    } finally {
      clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener('abort', abortFromOutside);
    }
  }

  function friendlyWeatherError(error) {
    if (error && error.name === 'TimeoutError') return '天气服务响应超时，请稍后重试。';
    if (navigator.onLine === false) return '网络不可用，无法更新天气。';
    if (error && /^HTTP /.test(String(error.message || ''))) return '天气服务暂时不可用，请稍后重试。';
    return '天气更新失败，请检查网络后重试。';
  }

  function maybeRefreshWeatherSettings() {
    if (!ui.settingsOpen || ui.settingsTab !== 'weather') return;
    const active = document.activeElement;
    if (active && active.id === 'citySearchInput') return;
    if (ui.citySearchStatus === 'loading' || ui.geoBusy) return;
    renderSettingsTab(false);
  }

  async function fetchWeather(options) {
    const force = Boolean(options && options.force);
    if (!force && state.weather.cache && core.weatherCacheAge(state.weather.cache, Date.now()) < core.WEATHER_CACHE_MAX_AGE_MS) return;
    if (weatherAbortController) weatherAbortController.abort();
    const controller = new AbortController();
    weatherAbortController = controller;
    const seq = ++weatherRequestSeq;
    const location = core.clone(state.weather.location);
    weatherStatus.loading = true;
    weatherStatus.error = '';
    weatherStatus.offline = false;
    renderWeather();
    if (ui.settingsOpen && ui.settingsTab === 'weather' && !(document.activeElement && document.activeElement.id === 'citySearchInput')) {
      renderSettingsTab(false);
    }
    try {
      const airPromise = fetchJson(core.buildAirUrl(location), 9000, controller.signal).catch((error) => {
        if (error && error.name === 'AbortError') throw error;
        return null;
      });
      const forecast = await fetchJson(core.buildForecastUrl(location), 12000, controller.signal);
      const air = await airPromise;
      if (seq !== weatherRequestSeq) return;
      if (core.locationKey(state.weather.location) !== core.locationKey(location)) return;
      forecast.__location = location;
      const cache = core.parseForecastData(forecast, air, new Date());
      state.weather.cache = cache;
      weatherStatus.offline = false;
      persistLocal();
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      if (seq !== weatherRequestSeq) return;
      weatherStatus.error = friendlyWeatherError(error);
      weatherStatus.offline = true;
      if (state.weather.cache) showToast('天气更新失败，继续显示上次的缓存。', 'error', 3400);
      else showToast(weatherStatus.error, 'error', 4200);
    } finally {
      if (seq === weatherRequestSeq) {
        weatherStatus.loading = false;
        weatherAbortController = null;
        renderWeather();
        maybeRefreshWeatherSettings();
      }
    }
  }

  function ensureWeather(force) {
    if (weatherStatus.loading) return;
    const cache = state.weather.cache;
    const fresh = cache && core.weatherCacheAge(cache, Date.now()) < core.WEATHER_CACHE_MAX_AGE_MS;
    if (!force && fresh) return;
    fetchWeather({ force: Boolean(force) });
  }

  function searchCity() {
    const input = $('#citySearchInput');
    const query = String(input ? input.value : ui.cityQuery).trim();
    ui.cityQuery = query;
    if (!query) {
      ui.citySearchStatus = 'error';
      ui.citySearchError = '请输入县名、区名或城市名。';
      renderSettingsTab(false);
      const nextInput = $('#citySearchInput');
      if (nextInput) nextInput.focus();
      return;
    }
    ui.citySearchError = '';
    ui.cityResults = regionIndex.search(query, 16);
    ui.citySearchStatus = 'done';
    if (ui.settingsOpen && ui.settingsTab === 'weather') {
      renderSettingsTab(false);
      const nextInput = $('#citySearchInput');
      if (nextInput) nextInput.focus();
    }
  }

  function nearestRegionForCoordinates(latitude, longitude) {
    const county = regionIndex.nearest(latitude, longitude, { levels: ['county'], maxDistanceKm: 250 });
    const city = regionIndex.nearest(latitude, longitude, { levels: ['city'], maxDistanceKm: 300 });
    if (!county) return city || null;
    if (city && city.distanceKm + 8 < county.distanceKm) return city;
    return county;
  }

  function refineLegacyGpsLocation() {
    const location = state.weather.location;
    if (!location || location.source !== 'gps' || location.adcode) return;
    const nearest = nearestRegionForCoordinates(location.latitude, location.longitude);
    if (!nearest) return;
    const refined = regionIndex.toLocation(nearest.region, {
      source: 'gps',
      latitude: location.latitude,
      longitude: location.longitude,
      distanceKm: nearest.distanceKm,
    });
    if (core.locationKey(refined) !== core.locationKey(location)) return;
    state.weather.location = refined;
    persistLocal();
  }

  function chooseCity(index) {
    const region = ui.cityResults[index];
    if (!region) return;
    ui.citySearchStatus = 'idle';
    ui.cityResults = [];
    ui.cityQuery = '';
    ui.geoError = '';
    state.weather.location = regionIndex.toLocation(region, { source: 'search' });
    state.weather.cache = null;
    persistLocal();
    renderWeather();
    fetchWeather({ force: true });
    if (ui.settingsOpen && ui.settingsTab === 'weather') renderSettingsTab(false);
    showToast(`天气位置已切换到 ${core.locationLabel(state.weather.location)}。`, 'success', 2800);
  }

  function useNearbyLocation() {
    if (ui.geoBusy) return;
    if (!navigator.geolocation) {
      ui.geoError = '当前环境不支持定位，请使用县 / 区搜索。';
      showToast(ui.geoError, 'error', 3200);
      if (ui.settingsOpen && ui.settingsTab === 'weather') renderSettingsTab(false);
      return;
    }
    ui.geoBusy = true;
    ui.geoError = '';
    renderSettingsTab(false);
    navigator.geolocation.getCurrentPosition((position) => {
      ui.geoBusy = false;
      ui.geoError = '';
      const coords = position.coords || {};
      if (!Number.isFinite(Number(coords.latitude)) || !Number.isFinite(Number(coords.longitude))) {
        ui.geoError = '定位返回的坐标无效，请改用县 / 区搜索。';
        if (ui.settingsOpen && ui.settingsTab === 'weather') renderSettingsTab(false);
        return;
      }
      const latitude = Math.round(Number(coords.latitude) * 10000) / 10000;
      const longitude = Math.round(Number(coords.longitude) * 10000) / 10000;
      const nearest = nearestRegionForCoordinates(latitude, longitude);
      let toastMessage;
      if (nearest) {
        state.weather.location = regionIndex.toLocation(nearest.region, {
          source: 'gps',
          latitude,
          longitude,
          distanceKm: nearest.distanceKm,
        });
        toastMessage = `已定位到「${nearest.region.name}」附近，正在更新天气。`;
      } else {
        state.weather.location = {
          name: '当前位置',
          admin1: '',
          admin2: '',
          admin3: '',
          country: '',
          latitude,
          longitude,
          timezone: 'auto',
          source: 'gps',
          adcode: '',
          level: 'city',
          precision: 'gps',
          distanceKm: null,
        };
        toastMessage = '已获取当前位置，但附近没有匹配到县，正在按坐标更新天气。';
      }
      state.weather.cache = null;
      ui.citySearchStatus = 'idle';
      ui.cityResults = [];
      ui.cityQuery = '';
      persistLocal();
      renderWeather();
      fetchWeather({ force: true });
      if (ui.settingsOpen && ui.settingsTab === 'weather') renderSettingsTab(false);
      showToast(toastMessage, 'success', 3200);
    }, (error) => {
      ui.geoBusy = false;
      const code = error && error.code;
      ui.geoError = code === 1
        ? '定位权限被拒绝，请在系统设置中允许定位后再试。'
        : code === 2 ? '暂时无法获取位置，请检查系统定位服务和网络连接。'
          : code === 3 ? '定位超时，请重试，或直接搜索县 / 区。'
            : '定位失败，请改用县 / 区搜索。';
      showToast(ui.geoError, 'error', 4200);
      if (ui.settingsOpen && ui.settingsTab === 'weather') renderSettingsTab(false);
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
  }

  // ==========================================================================
  // 随机点名与课堂计时
  // ==========================================================================

  function secureRandom() {
    try {
      if (window.crypto && window.crypto.getRandomValues) {
        const values = new Uint32Array(1);
        window.crypto.getRandomValues(values);
        return values[0] / 4294967296;
      }
    } catch (error) {
      // fall through
    }
    return Math.random();
  }

  function cancelDrawAnimation() {
    if (ui.drawTimer) {
      clearInterval(ui.drawTimer);
      ui.drawTimer = null;
    }
    ui.drawing = false;
  }

  function setAnimatedName(name) {
    const nameEl = $('#randomName');
    if (!nameEl) return;
    nameEl.textContent = name;
    nameEl.classList.remove('is-placeholder', 'pop');
    nameEl.classList.toggle('is-long', name.length > 5);
  }

  function startDraw() {
    if (ui.drawing) return;
    if (!state.roster.length) {
      openSettings('roster');
      return;
    }
    let candidates;
    if (state.picker.noRepeat) {
      candidates = core.remainingCandidates(state.roster, state.picker.drawn);
      if (!candidates.length) {
        state.picker.drawn = [];
        state.picker.lastResult = '';
        candidates = state.roster.slice();
        persistLocal();
        showToast('新一轮开始，每位同学都有机会。', 'info', 2000);
      }
    } else {
      candidates = state.roster.slice();
    }
    ui.drawing = true;
    renderTools();
    let ticks = 0;
    ui.drawTimer = setInterval(() => {
      ticks += 1;
      const preview = candidates[Math.floor(secureRandom() * candidates.length)];
      setAnimatedName(preview);
      if (ticks >= 14) {
        clearInterval(ui.drawTimer);
        ui.drawTimer = null;
        const result = core.drawName(state.roster, state.picker.drawn, state.picker.noRepeat, secureRandom);
        ui.drawing = false;
        if (!result.exhausted) {
          state.picker.lastResult = result.name;
          state.picker.drawn = result.drawn;
          ui.drawJustFinished = true;
        }
        persistLocal();
        renderTools();
      }
    }, 55);
  }

  function resetRound(showMessage) {
    if (ui.drawing) cancelDrawAnimation();
    state.picker.drawn = [];
    state.picker.lastResult = '';
    ui.drawJustFinished = false;
    persistLocal();
    renderTools();
    if (ui.settingsOpen && ui.settingsTab === 'roster') renderSettingsTab(false);
    if (showMessage) showToast('已重置，新一轮点名开始。', 'info', 2200);
  }

  function updateTimerLive(now) {
    if (state.timer.state !== 'running') return;
    const remaining = core.timerRemaining(state.timer, now.getTime());
    const digits = $('#timerDigits');
    if (digits) digits.textContent = core.formatTimer(remaining);
    const bar = $('#timerProgressBar');
    if (bar) bar.style.width = `${Math.round(core.timerProgress(state.timer, now.getTime()) * 100)}%`;
    if (remaining <= 0) finishTimerFromPage();
  }

  function finishTimerFromPage() {
    if (state.timer.state !== 'running') return;
    state.timer = core.finishTimer(state.timer);
    persistLocal();
    renderTools();
    showToast('时间到！课堂计时已结束。', 'success', 4200);
    if (!host.isDesktop) {
      playWebChime();
      notifyTimerWeb();
    }
  }

  function clearHostTimer() {
    postHost({ type: 'timerClear' });
  }

  function toggleTimer() {
    if (state.timer.state === 'running') {
      state.timer = core.pauseTimer(state.timer, Date.now());
      persistLocal();
      clearHostTimer();
      renderTools();
      return;
    }
    if (!host.isDesktop) {
      primeWebAudio();
      requestWebNotification();
    }
    state.timer = core.startTimer(state.timer, Date.now());
    persistLocal();
    renderTools();
    postHost({ type: 'timerSync', endsAt: state.timer.endsAt, label: '课堂计时' });
  }

  function resetTimerAction() {
    state.timer = core.resetTimer(state.timer);
    persistLocal();
    clearHostTimer();
    renderTools();
  }

  function setTimerMinutes(value) {
    if (state.timer.state === 'running') {
      showToast('计时进行中，请先暂停或重置。', 'info', 2400);
      return false;
    }
    const minutes = Number(value);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) {
      showToast('请输入 1–180 之间的整数分钟。', 'error', 3000);
      return false;
    }
    state.timer = core.setTimerDuration(state.timer, minutes * 60000);
    persistLocal();
    clearHostTimer();
    renderTools();
    return true;
  }

  function setTimerFromCustomInput() {
    const input = $('#timerCustomMinutes');
    if (!input) return;
    if (!setTimerMinutes(input.value)) {
      input.focus();
      input.select();
    }
  }

  function primeWebAudio() {
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      if (!audioContext) audioContext = new Context();
      if (audioContext.state === 'suspended') audioContext.resume();
    } catch (error) {
      // 没有音频设备时静默忽略，系统通知仍然有效。
    }
  }

  function playWebChime() {
    try {
      primeWebAudio();
      if (!audioContext) return;
      const start = audioContext.currentTime + 0.02;
      [880, 1174.66, 1318.51].forEach((frequency, index) => {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, start + index * 0.18);
        gain.gain.exponentialRampToValueAtTime(0.16, start + index * 0.18 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + index * 0.18 + 0.42);
        oscillator.connect(gain);
        gain.connect(audioContext.destination);
        oscillator.start(start + index * 0.18);
        oscillator.stop(start + index * 0.18 + 0.45);
      });
    } catch (error) {
      // 没有音频设备或自动播放受限时静默忽略。
    }
  }

  function requestWebNotification() {
    if (host.isDesktop || !('Notification' in window)) return;
    if (Notification.permission === 'default') {
      try {
        const result = Notification.requestPermission();
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch (error) {
        // ignore
      }
    }
  }

  function notifyTimerWeb() {
    if (host.isDesktop || !('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      new Notification('课堂计时结束', { body: '设定的时间到了，休息一下，再出发。' });
    } catch (error) {
      // 某些浏览器在本地文件下禁止构造 Notification。
    }
  }

  // ==========================================================================
  // 设置项修改
  // ==========================================================================

  function changeTheme(value) {
    if (!core.THEMES.includes(value)) return;
    state.settings.theme = value;
    persistLocal();
    applyTheme();
    renderTopbar();
    if (ui.settingsOpen && ui.settingsTab === 'basic') renderSettingsTab(false);
  }

  function changeAccent(value) {
    if (!core.ACCENTS.includes(value)) return;
    state.settings.accent = value;
    persistLocal();
    applyTheme();
    if (ui.settingsOpen && ui.settingsTab === 'basic') renderSettingsTab(false);
  }

  function refreshBoardAfterClassChange() {
    renderCountdown(nowRef);
    renderWidgetFooter();
  }

  function sendDesktopToggle(name, value) {
    if (!host.isDesktop || !host.ready) {
      showToast('桌面服务尚未就绪，请稍后再试。', 'error', 2800);
      if (ui.settingsOpen && ui.settingsTab === 'basic') renderSettingsTab(false);
      return;
    }
    const messageName = name === 'topmost' ? 'setTopMost' : name === 'locked' ? 'setLocked' : name === 'autoStart' ? 'setAutoStart' : '';
    if (messageName) postHost({ type: messageName, value: Boolean(value) });
  }

  function handleSettingToggle(target) {
    const toggle = target.dataset.settingToggle;
    const checked = Boolean(target.checked);
    if (toggle === 'countdownAuto') {
      if (checked) {
        state.countdown = { auto: true, label: '高考', targetDate: core.formatDate(core.nextGaokaoTarget(new Date())) };
      } else {
        const info = core.resolveCountdown(state, new Date());
        state.countdown = { auto: false, label: '高考', targetDate: info.targetDate };
      }
      persistLocal();
      renderCountdown(nowRef);
      renderSettingsTab(false);
      return;
    }
    if (toggle === 'noRepeat') {
      state.picker = { noRepeat: checked, drawn: [], lastResult: state.picker.lastResult };
      persistLocal();
      renderTools();
      renderSettingsTab(false);
      showToast(checked ? '已开启本轮不重复抽取，新一轮开始。' : '已关闭不重复抽取，每次抽取相互独立。', 'info', 2900);
      return;
    }
    if (toggle === 'topmost' || toggle === 'locked' || toggle === 'autoStart') {
      sendDesktopToggle(toggle, checked);
    }
  }

  async function deleteCourse(index) {
    const entries = state.schedule[ui.scheduleDay] || [];
    const entry = entries[index];
    if (!entry) return;
    const confirmed = await confirmDialog({
      title: '删除这节课？',
      text: `${core.DAY_LABELS[ui.scheduleDay]} ${entry.start}–${entry.end}「${entry.name}」将从课表中移除。`,
      confirmLabel: '删除',
      danger: true,
      icon: 'trash',
    });
    if (!confirmed) return;
    const next = entries.filter((_, idx) => idx !== index);
    state.schedule[ui.scheduleDay] = next;
    persistLocal();
    renderSchedule(nowRef);
    renderSettingsTab(false);
    showToast('已删除这节课。', 'info', 2200);
  }

  function findNewCourseInterval(entries) {
    const candidate = core.suggestCourseInterval(entries);
    if (core.validateScheduleEntries([...entries, { ...candidate, name: '新课程' }]).ok) return candidate;
    for (let minutes = 8 * 60; minutes + 45 <= 23 * 60 + 59; minutes += 15) {
      const trial = { start: core.formatClock(minutes), end: core.formatClock(minutes + 45), name: '新课程' };
      if (core.validateScheduleEntries([...entries, trial]).ok) return { start: trial.start, end: trial.end };
    }
    return null;
  }

  function addCourse() {
    const entries = state.schedule[ui.scheduleDay] || [];
    if (entries.length >= 30) {
      showToast('一天最多添加 30 节课。', 'error', 2800);
      return;
    }
    const interval = findNewCourseInterval(entries);
    if (!interval) {
      showToast('今天的时间已经排满了，请先调整或删除课程。', 'error', 3200);
      return;
    }
    const next = entries.concat([{ start: interval.start, end: interval.end, name: '新课程' }]);
    state.schedule[ui.scheduleDay] = core.normalizeScheduleEntries(next);
    persistLocal();
    renderSchedule(nowRef);
    renderSettingsTab(false);
    let newIndex = -1;
    state.schedule[ui.scheduleDay].forEach((entry, index) => {
      if (entry.start === interval.start && entry.end === interval.end && entry.name === '新课程') newIndex = index;
    });
    requestAnimationFrame(() => {
      if (newIndex < 0) return;
      const input = $(`#settingsContent [data-course-index="${newIndex}"][data-course-field="name"]`);
      if (input) {
        input.focus();
        input.select();
      }
    });
  }

  function handleCourseChange(target) {
    const index = Number(target.dataset.courseIndex);
    const field = target.dataset.courseField;
    if (!['start', 'end', 'name'].includes(field)) return;
    const entries = core.clone(state.schedule[ui.scheduleDay] || []);
    const entry = entries[index];
    if (!entry) return;
    const previous = entry[field];
    entry[field] = field === 'name' ? String(target.value || '').trim() : String(target.value || '');
    const validation = core.validateScheduleEntries(entries);
    if (!validation.ok) {
      target.classList.add('is-invalid');
      target.value = previous;
      showToast(validation.message, 'error', 3400);
      setTimeout(() => target.classList.remove('is-invalid'), 1300);
      return;
    }
    state.schedule[ui.scheduleDay] = core.normalizeScheduleEntries(entries);
    persistLocal();
    renderSchedule(nowRef);
    renderSettingsTab(false);
  }

  async function copyWeekdays() {
    const day = ui.scheduleDay;
    const entries = state.schedule[day] || [];
    if (!entries.length) return;
    const confirmed = await confirmDialog({
      title: '把这一天的课表复制到工作日？',
      text: `将用「${core.DAY_LABELS[day]}」的 ${entries.length} 节课程，覆盖周一至周五的旧课表；周六、周日不变。`,
      confirmLabel: '覆盖工作日',
      icon: 'list',
    });
    if (!confirmed) return;
    state.schedule = core.copyDayToWeekdays(state.schedule, day);
    persistLocal();
    renderSchedule(nowRef);
    renderSettingsTab(false);
    showToast(`已把「${core.DAY_LABELS[day]}」的课表复制到周一至周五。`, 'success', 3000);
  }

  async function clearScheduleDay() {
    const day = ui.scheduleDay;
    const entries = state.schedule[day] || [];
    if (!entries.length) return;
    const confirmed = await confirmDialog({
      title: '清空这一天的课表？',
      text: `「${core.DAY_LABELS[day]}」的 ${entries.length} 节课程会被移除，其他星期不受影响。`,
      confirmLabel: '清空本日',
      danger: true,
      icon: 'trash',
    });
    if (!confirmed) return;
    state.schedule[day] = [];
    persistLocal();
    renderSchedule(nowRef);
    renderSettingsTab(false);
    showToast(`已清空${core.DAY_LABELS[day]}的课表。`, 'info', 2400);
  }

  function updateRosterMeta() {
    const countLabel = $('#rosterCountLabel');
    if (countLabel) countLabel.textContent = `已添加 ${state.roster.length} / ${core.ROSTER_MAX} 人`;
    const preview = $('#rosterPreview');
    if (preview) preview.innerHTML = rosterChipsHtml(state.roster);
  }

  function setRosterFromText(rawText) {
    state.roster = core.parseRosterText(rawText);
    state.picker = core.prunePicker(state.roster, {
      noRepeat: state.picker.noRepeat,
      drawn: state.picker.drawn,
      lastResult: state.picker.lastResult,
    });
    persistLocal();
    renderTools();
  }

  async function readTextFileSmart(file, maxBytes) {
    if (!file) throw new Error('没有选择文件。');
    if (file.size > (maxBytes || 2 * 1024 * 1024)) throw new Error('文件太大，请选择不超过 2 MB 的文本或 JSON 文件。');
    const buffer = await file.arrayBuffer();
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch (error) {
      try {
        return new TextDecoder('gbk').decode(buffer);
      } catch (gbkError) {
        return new TextDecoder('utf-8').decode(buffer);
      }
    }
  }

  async function handleRosterFile(file) {
    try {
      const text = await readTextFileSmart(file, 512 * 1024);
      const names = core.parseRosterText(text);
      if (!names.length) {
        showToast('文件里没有找到可用的姓名。', 'error', 3200);
        return;
      }
      state.roster = names;
      state.picker = core.prunePicker(names, { noRepeat: state.picker.noRepeat, drawn: state.picker.drawn, lastResult: state.picker.lastResult });
      persistLocal();
      renderTools();
      if (ui.settingsOpen) renderSettingsTab(false);
      showToast(`已导入 ${names.length} 位同学。`, 'success', 2800);
    } catch (error) {
      showToast(error.message || '名单文件读取失败。', 'error', 3600);
    }
  }

  async function clearRoster() {
    if (!state.roster.length) return;
    const confirmed = await confirmDialog({
      title: '清空班级名单？',
      text: `当前的 ${state.roster.length} 位同学和本轮点名记录都会被清空。`,
      confirmLabel: '清空名单',
      danger: true,
      icon: 'trash',
    });
    if (!confirmed) return;
    if (ui.drawing) cancelDrawAnimation();
    state.roster = [];
    state.picker = { noRepeat: state.picker.noRepeat, drawn: [], lastResult: '' };
    persistLocal();
    renderTools();
    renderSettingsTab(false);
    showToast('已清空名单。', 'info', 2200);
  }

  function handleDateDraftInput(target) {
    const field = target.dataset.dateNew;
    if (field === 'title') ui.dateDraft.title = target.value;
    if (field === 'date') ui.dateDraft.date = target.value;
  }

  function addDateFromEditor() {
    const titleEl = $('#newDateTitle');
    const dateEl = $('#newDateValue');
    if (titleEl) ui.dateDraft.title = titleEl.value;
    if (dateEl) ui.dateDraft.date = dateEl.value;
    if (state.importantDates.length >= core.IMPORTANT_MAX) {
      showToast('最多只能添加 8 个倒数日。', 'error', 3000);
      return;
    }
    const title = String(ui.dateDraft.title || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    const date = core.parseDate(ui.dateDraft.date);
    if (!title) {
      showToast('请先填写这个日子的名称。', 'error', 2800);
      if (titleEl) titleEl.focus();
      return;
    }
    if (!date) {
      showToast('请选择有效的日期。', 'error', 2800);
      if (dateEl) dateEl.focus();
      return;
    }
    let id = core.makeId('date');
    while (state.importantDates.some((item) => item.id === id)) id = core.makeId('date');
    state.importantDates.push({ id, title, date: core.formatDate(date) });
    ui.dateDraft = { title: '', date: core.formatDate(core.addDays(new Date(), 30)) };
    persistLocal();
    renderDates();
    renderSettingsTab(false);
    requestAnimationFrame(() => {
      const input = $('#newDateTitle');
      if (input) input.focus();
    });
    showToast('已添加倒数日。', 'success', 2300);
  }

  async function deleteImportantDate(id) {
    const item = state.importantDates.find((entry) => entry.id === id);
    if (!item) return;
    const confirmed = await confirmDialog({
      title: '删除这个倒数日？',
      text: `「${item.title}」（${item.date}）将从看板和设置中移除。`,
      confirmLabel: '删除',
      danger: true,
      icon: 'trash',
    });
    if (!confirmed) return;
    state.importantDates = state.importantDates.filter((entry) => entry.id !== id);
    persistLocal();
    renderDates();
    renderSettingsTab(false);
    showToast('已删除倒数日。', 'info', 2200);
  }

  function handleDateEditChange(target) {
    const field = target.dataset.dateField;
    const id = target.dataset.dateId;
    const item = state.importantDates.find((entry) => entry.id === id);
    if (!item) return;
    if (field === 'title') {
      const title = String(target.value || '').replace(/\s+/g, ' ').trim().slice(0, 30);
      if (!title) {
        showToast('倒数日名称不能为空。', 'error', 2800);
        target.value = item.title;
        return;
      }
      item.title = title;
      persistLocal();
      renderDates();
    } else if (field === 'date') {
      const date = core.parseDate(target.value);
      if (!date) {
        showToast('请选择有效的日期。', 'error', 2800);
        target.value = item.date;
        return;
      }
      item.date = core.formatDate(date);
      persistLocal();
      renderDates();
      renderSettingsTab(false);
    }
  }

  async function exportData() {
    const payload = core.exportPayload(state, new Date());
    const json = JSON.stringify(payload, null, 2);
    const date = new Date();
    const stamp = `${date.getFullYear()}${core.pad2(date.getMonth() + 1)}${core.pad2(date.getDate())}-${core.pad2(date.getHours())}${core.pad2(date.getMinutes())}`;
    const filename = `班级工具箱-备份-${stamp}.json`;
    if (host.isDesktop) {
      postHost({ type: 'exportData', json, suggestedName: filename });
    } else {
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast('备份文件已开始下载。', 'success', 2600);
    }
  }

  async function handleImportFile(file) {
    try {
      const text = await readTextFileSmart(file, 2 * 1024 * 1024);
      const next = core.importPayload(text, new Date());
      const exportedAt = text && (() => { try { return JSON.parse(text.replace(/^\uFEFF/, '')).exportedAt; } catch (error) { return ''; } })();
      const sourceNote = exportedAt ? `备份创建于 ${formatDateTime(exportedAt)}，包含 ${next.roster.length} 位同学、${next.importantDates.length} 个倒数日。` : `备份包含 ${next.roster.length} 位同学、${next.importantDates.length} 个倒数日。`;
      const confirmed = await confirmDialog({
        title: '恢复这份备份？',
        text: `恢复会覆盖当前的班级名片、课表、名单、倒数日、外观和天气城市。\n\n${sourceNote}\n\n桌面窗口位置与开机自启不受影响。`,
        confirmLabel: '恢复备份',
        icon: 'upload',
      });
      if (!confirmed) return;
      cancelDrawAnimation();
      clearHostTimer();
      next.settings.topmost = host.topmost;
      next.settings.locked = host.locked;
      next.settings.autoStart = host.autoStart;
      next.settings.mode = host.mode;
      next.onboarded = true;
      state = core.normalizeState(next, new Date());
      ui.toolsTab = 'random';
      ui.drawJustFinished = false;
      ui.geoError = '';
      ui.citySearchStatus = 'idle';
      ui.cityResults = [];
      ui.cityQuery = '';
      persistLocal();
      applyTheme();
      renderTopbar();
      renderBoard();
      if (ui.settingsOpen) {
        ui.settingsTab = 'data';
        renderSettings();
      }
      if (ui.onboarding.open) {
        ui.onboarding.open = false;
        els.onboardingModal.hidden = true;
        updateInert();
      }
      ensureWeather(true);
      showToast('备份已恢复，当前配置已更新。', 'success', 3400);
    } catch (error) {
      showToast(error.message || '备份文件读取失败。', 'error', 4600);
    }
  }

  async function resetAll() {
    const confirmed = await confirmDialog({
      title: '恢复默认设置？',
      text: '将恢复示例课表、默认天气城市、浅色暖橙外观，并清空名单、本轮点名记录、倒数日和课堂计时。\n\n桌面窗口位置、置顶、锁定和开机自启不会被修改。',
      confirmLabel: '恢复默认',
      danger: true,
      icon: 'reset',
    });
    if (!confirmed) return;
    cancelDrawAnimation();
    clearHostTimer();
    const fresh = core.createDefaultState(new Date());
    fresh.onboarded = true;
    fresh.settings.topmost = host.topmost;
    fresh.settings.locked = host.locked;
    fresh.settings.autoStart = host.autoStart;
    fresh.settings.mode = host.mode;
    state = core.normalizeState(fresh, new Date());
    ui.toolsTab = 'random';
    ui.drawJustFinished = false;
    ui.geoError = '';
    ui.citySearchStatus = 'idle';
    ui.cityResults = [];
    ui.cityQuery = '';
    ui.dateDraft = { title: '', date: core.formatDate(core.addDays(new Date(), 30)) };
    ui.scheduleDay = core.dayKey(new Date());
    persistLocal();
    applyTheme();
    renderTopbar();
    renderBoard();
    if (ui.settingsOpen) renderSettingsTab(false);
    ensureWeather(true);
    showToast('已恢复默认设置。', 'success', 2800);
  }

  // ==========================================================================
  // 设置事件
  // ==========================================================================

  async function handleSettingsClick(event) {
    const tabButton = event.target.closest('[data-settings-tab]');
    if (tabButton) {
      switchSettingsTab(tabButton.dataset.settingsTab);
      return;
    }
    const button = event.target.closest('[data-setting-action]');
    if (!button) return;
    const action = button.dataset.settingAction;
    if (action === 'theme') changeTheme(button.dataset.value);
    else if (action === 'accent') changeAccent(button.dataset.value);
    else if (action === 'day-tab') {
      ui.scheduleDay = button.dataset.day;
      renderSettingsTab(false);
    } else if (action === 'add-course') addCourse();
    else if (action === 'delete-course') await deleteCourse(Number(button.dataset.courseIndex));
    else if (action === 'copy-weekdays') await copyWeekdays();
    else if (action === 'clear-day') await clearScheduleDay();
    else if (action === 'import-roster') {
      if (els.rosterFile) {
        els.rosterFile.value = '';
        els.rosterFile.click();
      }
    } else if (action === 'clear-roster') await clearRoster();
    else if (action === 'reset-round-settings') resetRound(true);
    else if (action === 'search-city') await searchCity();
    else if (action === 'choose-city') chooseCity(Number(button.dataset.index));
    else if (action === 'nearby') useNearbyLocation();
    else if (action === 'refresh-weather-settings') {
      fetchWeather({ force: true });
      renderSettingsTab(false);
    } else if (action === 'add-date') addDateFromEditor();
    else if (action === 'delete-date') await deleteImportantDate(button.dataset.dateId);
    else if (action === 'export-data') await exportData();
    else if (action === 'import-data') {
      if (els.importFile) {
        els.importFile.value = '';
        els.importFile.click();
      }
    } else if (action === 'reset-all') await resetAll();
    else if (action === 'replay-onboarding') {
      closeSettings();
      startOnboarding(true);
    }
  }

  function handleSettingsInput(event) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    const field = target.dataset.settingField;
    if (field === 'className') {
      state.settings.className = String(target.value || '').replace(/\s+/g, ' ').trim() || core.DEFAULT_CLASS_NAME;
      persistLocal();
      renderTopbar();
      refreshBoardAfterClassChange();
    } else if (field === 'rosterText') {
      setRosterFromText(target.value);
      updateRosterMeta();
    } else if (field === 'cityQuery') {
      ui.cityQuery = target.value;
    } else if (target.dataset.dateNew) {
      handleDateDraftInput(target);
    }
  }

  function handleSettingsChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    if (target.dataset.settingToggle) {
      handleSettingToggle(target);
      return;
    }
    if (target.dataset.courseField) {
      handleCourseChange(target);
      return;
    }
    if (target.dataset.dateField) {
      handleDateEditChange(target);
      return;
    }
    if (target.dataset.dateNew) {
      handleDateDraftInput(target);
      return;
    }
    const field = target.dataset.settingField;
    if (field === 'className') {
      state.settings.className = String(target.value || '').replace(/\s+/g, ' ').trim().slice(0, 18) || core.DEFAULT_CLASS_NAME;
      target.value = state.settings.className;
      persistLocal();
      renderTopbar();
      refreshBoardAfterClassChange();
    } else if (field === 'rosterText') {
      const normalized = state.roster.join('\n');
      if (target.value !== normalized) target.value = normalized;
      updateRosterMeta();
    } else if (field === 'countdownLabel') {
      const label = String(target.value || '').replace(/\s+/g, ' ').trim().slice(0, 16) || '高考';
      state.countdown.label = label;
      target.value = label;
      persistLocal();
      renderCountdown(nowRef);
      renderSettingsTab(false);
    } else if (field === 'countdownDate') {
      const date = core.parseDate(target.value);
      if (!date) {
        showToast('请选择有效的倒数日期。', 'error', 3000);
        renderSettingsTab(false);
        return;
      }
      state.countdown.targetDate = core.formatDate(date);
      persistLocal();
      renderCountdown(nowRef);
      renderSettingsTab(false);
    }
  }

  function handleSettingsKeydown(event) {
    if (event.key !== 'Enter') return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.id === 'citySearchInput') {
      event.preventDefault();
      searchCity();
    } else if (target.id === 'newDateTitle' || target.id === 'newDateValue') {
      event.preventDefault();
      addDateFromEditor();
    }
  }

  // ==========================================================================
  // 看板事件
  // ==========================================================================

  function handleBoardClick(event) {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    if (action === 'refresh-weather') {
      fetchWeather({ force: true });
    } else if (action === 'open-weather-settings') {
      openSettings('weather');
    } else if (action === 'open-schedule-settings') {
      openSettings('schedule');
    } else if (action === 'add-date') {
      openSettings('dates', '#newDateTitle');
    } else if (action === 'open-date') {
      const id = button.dataset.dateId;
      openSettings('dates');
      requestAnimationFrame(() => {
        if (!id) return;
        const input = $(`#settingsContent [data-date-id="${CSS.escape(id)}"][data-date-field="title"]`);
        if (input) input.focus();
      });
    } else if (action === 'open-roster') {
      openSettings('roster');
    } else if (action === 'tool-tab') {
      ui.toolsTab = button.dataset.toolTab === 'timer' ? 'timer' : 'random';
      renderTools();
    } else if (action === 'draw-name') {
      startDraw();
    } else if (action === 'reset-round') {
      resetRound(true);
    } else if (action === 'timer-toggle') {
      toggleTimer();
    } else if (action === 'timer-reset') {
      resetTimerAction();
    } else if (action === 'timer-preset') {
      setTimerMinutes(Number(button.dataset.minutes));
    } else if (action === 'timer-custom-set') {
      setTimerFromCustomInput();
    }
  }

  function handleBoardKeydown(event) {
    if (event.key !== 'Enter') return;
    const target = event.target;
    if (target instanceof HTMLElement && target.id === 'timerCustomMinutes') {
      event.preventDefault();
      setTimerFromCustomInput();
    }
  }

  function handleTopbarClick(event) {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    if (action === 'quick-theme') {
      changeTheme(state.settings.theme === 'dark' ? 'light' : 'dark');
    } else if (action === 'toggle-pin') {
      if (!host.isDesktop || !host.ready) return;
      postHost({ type: 'setTopMost', value: !host.topmost });
    } else if (action === 'switch-mode') {
      if (!host.isDesktop || !host.ready) return;
      postHost({ type: 'setMode', mode: core.nextDisplayMode(host.mode) });
    } else if (action === 'open-settings') {
      openSettings('basic');
    } else if (action === 'hide-to-tray') {
      if (host.isDesktop && host.ready) postHost({ type: 'hideToTray' });
    }
  }

  function handleTopbarPointerDown(event) {
    if (event.button !== 0 || !host.isDesktop || !host.ready || host.locked) return;
    if (event.target.closest('button, input, textarea, select, a')) return;
    if (ui.settingsOpen || ui.onboarding.open || ui.confirmOpen) return;
    event.preventDefault();
    postHost({ type: 'beginDrag' });
  }

  function handleResizePointerDown(event) {
    if (event.button !== 0 || !host.isDesktop || !host.ready || host.locked) return;
    event.preventDefault();
    postHost({ type: 'beginResize' });
  }

  // ==========================================================================
  // 宿主管辖
  // ==========================================================================

  function handleHostMessage(payload) {
    if (!payload || typeof payload !== 'object') return;
    if (payload.type === 'hostState') {
      const previousMode = host.mode;
      host.ready = true;
      host.mode = core.normalizeDisplayMode(payload.mode);
      host.topmost = Boolean(payload.topmost);
      host.locked = Boolean(payload.locked);
      host.autoStart = Boolean(payload.autoStart);
      host.version = String(payload.version || core.VERSION);
      state.settings.mode = host.mode;
      state.settings.topmost = host.topmost;
      state.settings.locked = host.locked;
      state.settings.autoStart = host.autoStart;
      persistLocal();
      renderTopbar();
      if (previousMode !== host.mode) renderBoard();
      if (ui.settingsOpen && ui.settingsTab === 'basic') {
        const active = document.activeElement;
        if (!active || active.id !== 'settingClassName') renderSettingsTab(false);
      }
      if (state.timer.state === 'running' && state.timer.endsAt > Date.now()) {
        postHost({ type: 'timerSync', endsAt: state.timer.endsAt, label: '课堂计时' });
      }
    } else if (payload.type === 'toast') {
      showToast(String(payload.message || ''), payload.tone || 'info', 3000);
    } else if (payload.type === 'exported') {
      showToast(`备份已保存到：${payload.path || '所选位置'}`, 'success', 4200);
    } else if (payload.type === 'exportCancelled') {
      // 用户取消保存，不需要提示。
    } else if (payload.type === 'hostError') {
      showToast(String(payload.message || '桌面服务出现错误。'), 'error', 4200);
    }
  }

  function initHost() {
    if (!host.isDesktop || host.bound) return;
    window.chrome.webview.addEventListener('message', (event) => handleHostMessage(event.data));
    host.bound = true;
    postHost({ type: 'ready', version: core.VERSION });
  }

  // ==========================================================================
  // 低频时钟与启动
  // ==========================================================================

  function handleDayRollover(now) {
    currentDateKey = core.formatDate(now);
    if (state.countdown.auto) {
      state.countdown.targetDate = core.formatDate(core.nextGaokaoTarget(now));
      state.countdown.label = '高考';
      persistLocal();
    }
    renderCountdown(now);
    renderSchedule(now);
    renderDates();
    renderWidgetFooter();
    renderTopbar();
    if (ui.settingsOpen && (ui.settingsTab === 'countdown' || ui.settingsTab === 'dates')) renderSettingsTab(false);
    ensureWeather(false);
  }

  function tick(force) {
    const now = new Date();
    const second = now.getSeconds();
    if (!force && second === lastTickSecond) return;
    lastTickSecond = second;
    nowRef = now;
    updateClock(now);
    if (core.formatDate(now) !== currentDateKey) handleDayRollover(now);
    else renderSchedule(now);
    updateTimerLive(now);
  }

  function handleOnline() {
    weatherStatus.offline = false;
    renderWeather();
    ensureWeather(false);
    maybeRefreshWeatherSettings();
  }

  function handleOffline() {
    weatherStatus.offline = true;
    renderWeather();
    maybeRefreshWeatherSettings();
  }

  function handleVisibilityChange() {
    if (document.hidden) return;
    tick(true);
    ensureWeather(false);
  }

  function bindEvents() {
    els.topbar.addEventListener('click', handleTopbarClick);
    els.topbar.addEventListener('pointerdown', handleTopbarPointerDown);
    els.board.addEventListener('click', handleBoardClick);
    els.board.addEventListener('keydown', handleBoardKeydown);
    els.resizeGrip.addEventListener('pointerdown', handleResizePointerDown);

    els.settingsTabs.addEventListener('click', (event) => {
      const button = event.target.closest('[data-settings-tab]');
      if (button) switchSettingsTab(button.dataset.settingsTab);
    });
    els.settingsContent.addEventListener('click', handleSettingsClick);
    els.settingsContent.addEventListener('input', handleSettingsInput);
    els.settingsContent.addEventListener('change', handleSettingsChange);
    els.settingsContent.addEventListener('keydown', handleSettingsKeydown);
    els.settingsModal.addEventListener('click', (event) => {
      if (event.target.closest('[data-close-settings]')) closeSettings();
    });

    els.onboardingContent.addEventListener('click', (event) => {
      const button = event.target.closest('[data-onboard-action]');
      if (!button) return;
      const action = button.dataset.onboardAction;
      if (action === 'next' || action === 'prev') onboardingNavigate(action);
      else if (action === 'finish') finishOnboarding(false, false);
      else if (action === 'finish-settings') finishOnboarding(true, false);
    });
    els.onboardingContent.addEventListener('input', (event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (target.id === 'onboardClassName') ui.onboardingDraft.className = target.value;
    });
    els.onboardingSkip.addEventListener('click', skipOnboarding);

    els.confirmModal.addEventListener('click', (event) => {
      if (event.target.closest('[data-confirm-cancel]')) resolveConfirm(false);
      else if (event.target.closest('#confirmOk')) resolveConfirm(true);
    });

    els.rosterFile.addEventListener('change', async () => {
      const file = els.rosterFile.files && els.rosterFile.files[0];
      if (file) await handleRosterFile(file);
      els.rosterFile.value = '';
    });
    els.importFile.addEventListener('change', async () => {
      const file = els.importFile.files && els.importFile.files[0];
      if (file) await handleImportFile(file);
      els.importFile.value = '';
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (confirmResolver) {
        event.preventDefault();
        resolveConfirm(false);
      } else if (ui.settingsOpen) {
        event.preventDefault();
        closeSettings();
      }
    });

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  function init() {
    bindEvents();
    currentDateKey = core.formatDate(nowRef);
    ui.scheduleDay = core.dayKey(nowRef);
    ui.dateDraft = { title: '', date: core.formatDate(core.addDays(nowRef, 30)) };
    const wasRunning = state.timer.state === 'running';
    state.timer = core.reconcileTimer(state.timer, Date.now());
    if (wasRunning && state.timer.state === 'finished') persistLocal();
    refineLegacyGpsLocation();
    if (!state.onboarded) {
      ui.onboarding.open = true;
      ui.onboarding.step = 0;
      ui.onboarding.replay = false;
      onboardingDraftFromState();
    }
    applyTheme();
    renderTopbar();
    renderBoard();
    renderOnboarding();
    updateInert();
    initHost();
    document.body.classList.add('is-entering');
    setTimeout(() => document.body.classList.remove('is-entering'), 1100);
    tick(true);
    setInterval(() => tick(false), 300);
    setTimeout(() => ensureWeather(false), 140);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
