'use strict';

const os = require('os');

const WMO_CODES = {
  0: 'clear sky',
  1: 'mainly clear',
  2: 'partly cloudy',
  3: 'overcast',
  45: 'foggy',
  48: 'icy fog',
  51: 'light drizzle',
  53: 'drizzle',
  55: 'heavy drizzle',
  61: 'light rain',
  63: 'rain',
  65: 'heavy rain',
  71: 'light snow',
  73: 'snow',
  75: 'heavy snow',
  77: 'snow grains',
  80: 'rain showers',
  81: 'moderate showers',
  82: 'heavy showers',
  85: 'snow showers',
  86: 'heavy snow showers',
  95: 'thunderstorm',
  96: 'thunderstorm with hail',
  99: 'severe thunderstorm'
};

const UNIT_ALIASES = {
  km: 'km', kilometer: 'km', kilometers: 'km', kilometre: 'km', kilometres: 'km',
  m: 'm', meter: 'm', meters: 'm', metre: 'm', metres: 'm',
  cm: 'cm', centimeter: 'cm', centimeters: 'cm',
  mm: 'mm', millimeter: 'mm', millimeters: 'mm',
  mi: 'mi', mile: 'mi', miles: 'mi',
  ft: 'ft', foot: 'ft', feet: 'ft',
  in: 'in', inch: 'in', inches: 'in',
  yd: 'yd', yard: 'yd', yards: 'yd',

  kg: 'kg', kilogram: 'kg', kilograms: 'kg', kilo: 'kg', kilos: 'kg',
  g: 'g', gram: 'g', grams: 'g',
  mg: 'mg', milligram: 'mg', milligrams: 'mg',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  oz: 'oz', ounce: 'oz', ounces: 'oz',

  c: 'c', celsius: 'c', centigrade: 'c', '°c': 'c',
  f: 'f', fahrenheit: 'f', '°f': 'f',
  k: 'k', kelvin: 'k',

  l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l',
  ml: 'ml', milliliter: 'ml', milliliters: 'ml',
  gal: 'gal', gallon: 'gal', gallons: 'gal',

  gb: 'gb', gigabyte: 'gb', gigabytes: 'gb',
  mb: 'mb', megabyte: 'mb', megabytes: 'mb',
  tb: 'tb', terabyte: 'tb', terabytes: 'tb',
  kb: 'kb', kilobyte: 'kb', kilobytes: 'kb'
};

const UNIT_GROUPS = {
  length: { base: 'm', factors: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, ft: 0.3048, in: 0.0254, yd: 0.9144 } },
  mass: { base: 'kg', factors: { kg: 1, g: 0.001, mg: 1e-6, lb: 0.45359237, oz: 0.028349523125 } },
  volume: { base: 'l', factors: { l: 1, ml: 0.001, gal: 3.785411784 } },
  data: { base: 'mb', factors: { kb: 1 / 1024, mb: 1, gb: 1024, tb: 1024 * 1024 } }
};

const CURRENCY_ALIASES = {
  usd: 'USD', dollar: 'USD', dollars: 'USD', $: 'USD',
  inr: 'INR', rupee: 'INR', rupees: 'INR', '₹': 'INR', rs: 'INR',
  eur: 'EUR', euro: 'EUR', euros: 'EUR', '€': 'EUR',
  gbp: 'GBP', pound: 'GBP', pounds: 'GBP', '£': 'GBP',
  jpy: 'JPY', yen: 'JPY', '¥': 'JPY',
  aud: 'AUD', cad: 'CAD', sgd: 'SGD', aed: 'AED', chf: 'CHF', cny: 'CNY', krw: 'KRW', nzd: 'NZD', sar: 'SAR', bdt: 'BDT', pkr: 'PKR'
};

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function formatNumberSmart(val) {
  if (!Number.isFinite(val)) return String(val);
  if (Math.abs(val) >= 100) return val.toFixed(2).replace(/\.?0+$/, '');
  if (Math.abs(val) >= 1) return val.toFixed(3).replace(/\.?0+$/, '');
  return val.toFixed(4).replace(/\.?0+$/, '');
}

async function getWeather({ city = '', units = 'metric', fetchImpl = globalThis.fetch } = {}) {
  try {
    let lat = null;
    let lon = null;
    let place = String(city || '').trim();

    if (place) {
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=en&format=json`;
      const geoRes = await fetchImpl(geoUrl);
      if (!geoRes.ok) return { ok: false, error: 'Could not look up that city right now.' };
      const geoData = await geoRes.json();
      const first = geoData && Array.isArray(geoData.results) ? geoData.results[0] : null;
      if (!first) return { ok: false, error: `Could not find location "${place}".` };
      lat = first.latitude;
      lon = first.longitude;
      place = [first.name, first.admin1, first.country_code].filter(Boolean).join(', ');
    } else {
      const ipRes = await fetchImpl('https://ipwho.is/');
      if (ipRes.ok) {
        const ipData = await ipRes.json();
        if (ipData && ipData.success !== false && Number.isFinite(ipData.latitude) && Number.isFinite(ipData.longitude)) {
          lat = ipData.latitude;
          lon = ipData.longitude;
          place = [ipData.city, ipData.region, ipData.country_code].filter(Boolean).join(', ') || 'your area';
        }
      }
      if (lat === null || lon === null) {
        return { ok: false, error: 'Tell me your city (for example: "weather in Mumbai") or set a Default City in Settings.' };
      }
    }

    const isImperial = String(units).toLowerCase() === 'imperial' || String(units).toLowerCase() === 'f';
    const tempUnitParam = isImperial ? 'fahrenheit' : 'celsius';
    const tempSymbol = isImperial ? '°F' : '°C';
    const windUnitParam = isImperial ? 'mph' : 'kmh';
    const windSymbol = isImperial ? 'mph' : 'km/h';

    const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=${tempUnitParam}&wind_speed_unit=${windUnitParam}&timezone=auto&forecast_days=1`;
    const wxRes = await fetchImpl(wxUrl);
    if (!wxRes.ok) return { ok: false, error: 'Weather service is temporarily unavailable.' };
    const wx = await wxRes.json();
    const cur = wx.current || {};
    const daily = wx.daily || {};
    const condition = WMO_CODES[cur.weather_code] || 'clear conditions';
    const temp = Math.round(cur.temperature_2m);
    const feels = Math.round(cur.apparent_temperature);
    const humidity = Math.round(cur.relative_humidity_2m || 0);
    const wind = Math.round(cur.wind_speed_10m || 0);
    const high = daily.temperature_2m_max && daily.temperature_2m_max[0] !== undefined ? Math.round(daily.temperature_2m_max[0]) : null;
    const low = daily.temperature_2m_min && daily.temperature_2m_min[0] !== undefined ? Math.round(daily.temperature_2m_min[0]) : null;
    const rainChance = daily.precipitation_probability_max && daily.precipitation_probability_max[0] !== undefined
      ? Math.round(daily.precipitation_probability_max[0])
      : null;

    const summary = `In ${place}, it is ${temp}${tempSymbol} with ${condition} (feels like ${feels}${tempSymbol}).` +
      (high !== null && low !== null ? ` High ${high}${tempSymbol}, low ${low}${tempSymbol}.` : '') +
      (rainChance !== null && rainChance >= 20 ? ` Rain chance ${rainChance}%.` : '') +
      ` Humidity ${humidity}%, wind ${wind} ${windSymbol}.`;

    return {
      ok: true,
      location: place,
      temp,
      feelsLike: feels,
      unit: tempSymbol,
      condition,
      humidity,
      wind,
      windUnit: windSymbol,
      high,
      low,
      rainChance,
      summary
    };
  } catch (err) {
    return { ok: false, error: err && err.message ? `Weather lookup failed: ${err.message}` : 'Weather lookup failed.' };
  }
}

function buildNewsFeedUrl(topic = 'top') {
  const clean = String(topic || 'top').trim().toLowerCase();
  const topicMap = {
    tech: 'TECHNOLOGY',
    technology: 'TECHNOLOGY',
    world: 'WORLD',
    business: 'BUSINESS',
    science: 'SCIENCE',
    sports: 'SPORTS',
    sport: 'SPORTS',
    entertainment: 'ENTERTAINMENT',
    health: 'HEALTH',
    india: 'NATION',
    national: 'NATION'
  };
  if (!clean || clean === 'top' || clean === 'latest' || clean === 'headlines' || clean === 'general') {
    return 'https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en';
  }
  if (topicMap[clean]) {
    return `https://news.google.com/rss/headlines/section/topic/${topicMap[clean]}?hl=en-IN&gl=IN&ceid=IN:en`;
  }
  return `https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=en-IN&gl=IN&ceid=IN:en`;
}

async function getNewsHeadlines({ topic = 'top', limit = 4, fetchImpl = globalThis.fetch } = {}) {
  try {
    const url = buildNewsFeedUrl(topic);
    const res = await fetchImpl(url);
    if (!res.ok) return { ok: false, error: 'Could not reach news feed right now.' };
    const xml = await res.text();
    const items = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    let match;
    const cap = Math.max(1, Math.min(8, Number(limit) || 4));
    while ((match = itemRegex.exec(xml)) !== null && items.length < cap) {
      const block = match[1];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
      if (!titleMatch) continue;
      const title = decodeXmlEntities(titleMatch[1]).replace(/\s+-\s+[^-]+$/, '').trim();
      if (!title) continue;
      items.push({ title, url: linkMatch ? decodeXmlEntities(linkMatch[1]) : '' });
    }
    if (!items.length) return { ok: false, error: `No headlines found for "${topic}".` };
    const label = !topic || topic === 'top' ? 'top' : topic;
    const summary = `Here are the ${label} headlines: ${items.map((it, idx) => `${idx + 1}. ${it.title}`).join('. ')}.`;
    return { ok: true, topic: label, headlines: items, summary };
  } catch (err) {
    return { ok: false, error: err && err.message ? `News lookup failed: ${err.message}` : 'News lookup failed.' };
  }
}

function convertUnitsOffline(amount, fromRaw, toRaw) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return null;
  const from = UNIT_ALIASES[String(fromRaw || '').trim().toLowerCase()];
  const to = UNIT_ALIASES[String(toRaw || '').trim().toLowerCase()];
  if (!from || !to) return null;

  // Temperature
  if (['c', 'f', 'k'].includes(from) && ['c', 'f', 'k'].includes(to)) {
    let c = num;
    if (from === 'f') c = (num - 32) * (5 / 9);
    else if (from === 'k') c = num - 273.15;
    let out = c;
    if (to === 'f') out = c * (9 / 5) + 32;
    else if (to === 'k') out = c + 273.15;
    const fmt = (u) => (u === 'k' ? 'K' : `°${u.toUpperCase()}`);
    return {
      ok: true,
      kind: 'unit',
      result: Number(formatNumberSmart(out)),
      summary: `${formatNumberSmart(num)}${fmt(from)} equals ${formatNumberSmart(out)}${fmt(to)}.`
    };
  }

  for (const group of Object.values(UNIT_GROUPS)) {
    if (group.factors[from] !== undefined && group.factors[to] !== undefined) {
      const baseVal = num * group.factors[from];
      const out = baseVal / group.factors[to];
      return {
        ok: true,
        kind: 'unit',
        result: Number(formatNumberSmart(out)),
        summary: `${formatNumberSmart(num)} ${from} equals ${formatNumberSmart(out)} ${to}.`
      };
    }
  }
  return null;
}

async function convertUnitsOrCurrency({ amount, from, to, fetchImpl = globalThis.fetch } = {}) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return { ok: false, error: 'Please give a valid number to convert.' };

  const offline = convertUnitsOffline(num, from, to);
  if (offline) return offline;

  const fromKey = String(from || '').trim().toLowerCase();
  const toKey = String(to || '').trim().toLowerCase();
  const fromCur = CURRENCY_ALIASES[fromKey] || (/^[a-z]{3}$/i.test(fromKey) ? fromKey.toUpperCase() : null);
  const toCur = CURRENCY_ALIASES[toKey] || (/^[a-z]{3}$/i.test(toKey) ? toKey.toUpperCase() : null);

  if (fromCur && toCur) {
    try {
      const res = await fetchImpl(`https://open.er-api.com/v6/latest/${encodeURIComponent(fromCur)}`);
      if (!res.ok) return { ok: false, error: 'Currency exchange service is unavailable.' };
      const data = await res.json();
      const rate = data && data.rates ? data.rates[toCur] : null;
      if (!Number.isFinite(rate)) return { ok: false, error: `Could not convert ${fromCur} to ${toCur}.` };
      const converted = num * rate;
      return {
        ok: true,
        kind: 'currency',
        from: fromCur,
        to: toCur,
        rate,
        result: Number(converted.toFixed(2)),
        summary: `${formatNumberSmart(num)} ${fromCur} is about ${converted.toFixed(2)} ${toCur} (1 ${fromCur} = ${rate.toFixed(4)} ${toCur}).`
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? `Currency lookup failed: ${err.message}` : 'Currency lookup failed.' };
    }
  }

  return { ok: false, error: `I don't know how to convert from "${from}" to "${to}" yet.` };
}

function parseAlarmTime(rawTime, now = new Date()) {
  const text = String(rawTime || '').trim().toLowerCase();
  if (!text) return null;

  // Match "7:30 am", "19:45", "7 am", "6:05pm", "0815"
  const match = text.match(/(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/i);
  if (!match) return null;

  let hour = Number.parseInt(match[1], 10);
  const minute = match[2] ? Number.parseInt(match[2], 10) : 0;
  const meridiem = match[3] ? match[3].replace(/\./g, '') : '';

  if (minute < 0 || minute > 59) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
  } else if (hour < 0 || hour > 23) {
    return null;
  }

  const target = new Date(now.getTime());
  target.setSeconds(0, 0);
  target.setHours(hour, minute, 0, 0);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }

  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const friendlyTime = target.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const isTomorrow = target.getDate() !== now.getDate();
  const durationSeconds = Math.max(1, Math.round((target.getTime() - now.getTime()) / 1000));
  return {
    fireAt: target.toISOString(),
    hhmm,
    friendlyTime,
    isTomorrow,
    durationSeconds,
    label: `Alarm for ${friendlyTime}${isTomorrow ? ' tomorrow' : ''}`
  };
}

function getSystemStatusSummary() {
  const totalGb = (os.totalmem() / (1024 ** 3)).toFixed(1);
  const freeGb = (os.freemem() / (1024 ** 3)).toFixed(1);
  const usedPct = Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100);
  const cpus = os.cpus().length;
  const uptimeMins = Math.round(os.uptime() / 60);
  const hrs = Math.floor(uptimeMins / 60);
  const mins = uptimeMins % 60;
  const uptimeStr = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  const timeStr = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return {
    ok: true,
    cpus,
    memoryUsedPct: usedPct,
    freeGb: Number(freeGb),
    totalGb: Number(totalGb),
    uptime: uptimeStr,
    time: timeStr,
    summary: `It is ${timeStr}. Memory is ${usedPct}% used (${freeGb} GB free of ${totalGb} GB), ${cpus} CPU cores, uptime ${uptimeStr}.`
  };
}

function buildPlayMediaUrl(query, platform = 'youtube') {
  const q = String(query || '').trim();
  const plat = String(platform || 'youtube').toLowerCase();
  if (!q) {
    if (plat.includes('spotify')) return 'https://open.spotify.com';
    if (plat.includes('music')) return 'https://music.youtube.com';
    return 'https://www.youtube.com';
  }
  if (plat.includes('spotify')) return `https://open.spotify.com/search/${encodeURIComponent(q)}`;
  if (plat.includes('music')) return `https://music.youtube.com/search?q=${encodeURIComponent(q)}`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

module.exports = {
  WMO_CODES,
  getWeather,
  getNewsHeadlines,
  convertUnitsOffline,
  convertUnitsOrCurrency,
  parseAlarmTime,
  getSystemStatusSummary,
  buildPlayMediaUrl,
  buildNewsFeedUrl
};
