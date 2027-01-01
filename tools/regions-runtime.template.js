/*!
 * 班级工具箱 · 中国省市区县索引（自动生成，请勿手工修改数据部分）
 * 数据来源：AreaCity-JsSpider-StatsGov 2025.251231.260403（MIT）
 * 生成脚本：tools/build-regions.py
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ClassToolboxRegions = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const META = /*__META_JSON__*/;
  const REGIONS = /*__REGIONS_JSON__*/;

  const ADMIN_SUFFIX = /(特别行政区|维吾尔自治区|回族自治区|壮族自治区|自治区|自治州|自治县|自治旗|地区|林区|特区|新区|矿区|省|市|县|区|旗|盟)$/u;

  function normalize(value) {
    return String(value == null ? '' : value)
      .toLowerCase()
      .replace(/[\s·•・,，.。;；:：/\\\-—_()（）【】\[\]]/g, '');
  }

  function shortName(name, level) {
    const text = String(name || '').replace(/\s+/g, '');
    if (level === 'province') return text.replace(/(特别行政区|维吾尔自治区|回族自治区|壮族自治区|自治区|省|市)$/u, '') || text;
    if (level === 'city') return text.replace(/(自治州|地区|盟|市)$/u, '') || text;
    return text.replace(/(自治县|自治旗|林区|特区|新区|矿区|县|区|旗|市)$/u, '') || text;
  }

  function levelLabel(level) {
    if (level === 'province') return '省级';
    if (level === 'city') return '市级';
    return '县级';
  }

  function hierarchyLabel(region) {
    if (!region) return '';
    if (region.level === 'province') return levelLabel(region.level);
    const parts = [];
    const pushUnique = (value) => {
      const text = String(value || '').trim();
      if (!text) return;
      const key = text.replace(ADMIN_SUFFIX, '');
      if (parts.some((part) => part === text || part.replace(ADMIN_SUFFIX, '') === key)) return;
      parts.push(text);
    };
    pushUnique(region.province);
    if (region.city && region.city !== region.name) pushUnique(region.city);
    return parts.join(' · ') || levelLabel(region.level);
  }

  const INDEX = REGIONS.map((region) => {
    const name = normalize(region.name);
    const short = normalize(shortName(region.name, region.level));
    const pinyin = normalize(region.pinyin);
    return {
      region,
      name,
      short,
      pinyin,
      haystack: normalize([region.name, shortName(region.name, region.level), region.province, region.city, region.pinyin].join(' ')),
    };
  });
  const BY_CODE = new Map(REGIONS.map((region) => [region.code, region]));
  const LEVEL_ORDER = { city: 1, county: 2, province: 3 };

  function scoreEntry(entry, compactQuery, tokens) {
    if (!tokens.every((token) => entry.haystack.includes(token))) return 0;
    let score = 30;
    if (entry.name === compactQuery) score = 140;
    else if (entry.short === compactQuery) score = 120;
    else if (entry.pinyin && entry.pinyin === compactQuery) score = 110;
    else if (entry.name.startsWith(compactQuery)) score = 95;
    else if (entry.short.startsWith(compactQuery)) score = 85;
    else if (entry.pinyin && entry.pinyin.startsWith(compactQuery)) score = 78;
    else if (tokens.some((token) => entry.name === token || entry.short === token)) score = 70;
    return score;
  }

  function search(query, limit) {
    const raw = String(query == null ? '' : query).trim();
    const tokens = raw.split(/\s+/).map(normalize).filter(Boolean);
    if (!tokens.length) return [];
    const compact = tokens.join('');
    const max = Number.isFinite(Number(limit)) ? Math.max(1, Math.min(50, Math.trunc(Number(limit)))) : 12;

    let matches = [];
    for (const entry of INDEX) {
      if (entry.region.level === 'province') continue;
      const score = scoreEntry(entry, compact, tokens);
      if (score > 0) matches.push({ region: entry.region, score, order: LEVEL_ORDER[entry.region.level] || 9 });
    }
    if (!matches.length) {
      for (const entry of INDEX) {
        if (entry.region.level !== 'province') continue;
        const score = scoreEntry(entry, compact, tokens);
        if (score > 0) matches.push({ region: entry.region, score, order: LEVEL_ORDER.province });
      }
    }
    matches.sort((a, b) => b.score - a.score || a.order - b.order || a.region.code.localeCompare(b.region.code));
    return matches.slice(0, max).map((item) => item.region);
  }

  function findByCode(code) {
    return BY_CODE.get(String(code || '')) || null;
  }

  function toRadians(value) {
    return value * Math.PI / 180;
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const dLat = toRadians(lat2 - lat1);
    const dLon = toRadians(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 6371.0088 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function nearest(latitude, longitude, options) {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
    const opts = options || {};
    const levels = Array.isArray(opts.levels) && opts.levels.length ? opts.levels : ['county'];
    const maxDistance = opts.maxDistanceKm == null ? Infinity : Number(opts.maxDistanceKm);
    let best = null;
    for (const region of REGIONS) {
      if (!levels.includes(region.level)) continue;
      const distanceKm = haversineKm(lat, lon, region.lat, region.lon);
      if (!best || distanceKm < best.distanceKm) best = { region, distanceKm };
    }
    if (!best || best.distanceKm > maxDistance) return null;
    return { region: best.region, distanceKm: Math.round(best.distanceKm * 10) / 10 };
  }

  function round4(value) {
    return Math.round(Number(value) * 10000) / 10000;
  }

  function toLocation(region, options) {
    if (!region) return null;
    const opts = options || {};
    const latitude = Number.isFinite(Number(opts.latitude)) ? Number(opts.latitude) : region.lat;
    const longitude = Number.isFinite(Number(opts.longitude)) ? Number(opts.longitude) : region.lon;
    const distance = opts.distanceKm == null ? null : Number(opts.distanceKm);
    const level = region.level === 'province' ? 'province' : region.level === 'city' ? 'city' : 'county';
    return {
      name: region.name,
      admin1: region.province || '',
      admin2: region.city || '',
      admin3: '',
      country: '中国',
      latitude: round4(latitude),
      longitude: round4(longitude),
      timezone: 'Asia/Shanghai',
      source: opts.source === 'gps' ? 'gps' : 'search',
      adcode: region.code,
      level,
      precision: level,
      distanceKm: Number.isFinite(distance) && distance >= 0 ? Math.round(distance * 10) / 10 : null,
    };
  }

  function formatDistance(km) {
    const value = Number(km);
    if (!Number.isFinite(value) || value < 0) return '';
    if (value < 0.1) return '不到 100 米';
    if (value < 1) return `${Math.round(value * 1000 / 10) * 10} 米`;
    if (value < 10) return `${value.toFixed(1)} 公里`;
    return `${Math.round(value)} 公里`;
  }

  return {
    meta: META,
    regions: REGIONS,
    counts: META.counts,
    search,
    find: findByCode,
    nearest,
    toLocation,
    haversineKm,
    formatDistance,
    levelLabel,
    hierarchyLabel,
    shortName,
    normalize,
  };
});
