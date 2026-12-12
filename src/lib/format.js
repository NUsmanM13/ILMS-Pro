'use strict';
const config = require('../config');

const TZ = config.timezone;
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const MONTHS_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];

/** SQL UTC vaqt satridan Date */
function parseUtc(s) {
  if (!s) return null;
  if (s instanceof Date) return s;
  const d = new Date(String(s).replace(' ', 'T') + (String(s).length <= 19 ? 'Z' : ''));
  return Number.isNaN(d.getTime()) ? null : d;
}

const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  second: '2-digit', hourCycle: 'h23',
});

function localParts(d) {
  const p = {};
  for (const { type, value } of partsFmt.formatToParts(d)) p[type] = value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

/** TZ ning berilgan vaqtdagi UTC siljishi (daqiqa) */
function tzOffsetMin(d) {
  const p = localParts(d);
  const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

const pad = (n) => String(n).padStart(2, '0');

function date(s) {
  const d = parseUtc(s);
  if (!d) return '—';
  const p = localParts(d);
  return `${p.d}-${MONTHS[p.mo - 1]}, ${p.y}`;
}

function dateTime(s) {
  const d = parseUtc(s);
  if (!d) return '—';
  const p = localParts(d);
  return `${p.d}-${MONTHS_SHORT[p.mo - 1]} ${p.y}, ${pad(p.h)}:${pad(p.mi)}`;
}

function shortDate(s) {
  const d = parseUtc(s);
  if (!d) return '—';
  const p = localParts(d);
  return `${pad(p.d)}.${pad(p.mo)}.${p.y}`;
}

/** "3 soat oldin", "2 kundan keyin" */
function relative(s) {
  const d = parseUtc(s);
  if (!d) return '—';
  const diff = d.getTime() - Date.now();
  const abs = Math.abs(diff);
  const suffix = diff < 0 ? 'oldin' : 'dan keyin';
  const unit = (n, w) => (diff < 0 ? `${n} ${w} ${suffix}` : `${n} ${w}${suffix}`);
  if (abs < 60 * 1000) return diff < 0 ? 'hozirgina' : 'bir daqiqa ichida';
  if (abs < 3600 * 1000) return unit(Math.round(abs / 60000), 'daqiqa');
  if (abs < 86400 * 1000) return unit(Math.round(abs / 3600000), 'soat');
  if (abs < 30 * 86400 * 1000) return unit(Math.round(abs / 86400000), 'kun');
  return date(s);
}

/** datetime-local input qiymati (mahalliy vaqt) -> SQL UTC */
function localInputToUtc(v) {
  if (!v) return null;
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return null;
  const guess = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  const off = tzOffsetMin(guess);
  const utc = new Date(guess.getTime() - off * 60000);
  return utc.toISOString().replace('T', ' ').slice(0, 19);
}

/** SQL UTC -> datetime-local input qiymati */
function utcToLocalInput(s) {
  const d = parseUtc(s);
  if (!d) return '';
  const p = localParts(d);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}

/** Mahalliy kun kaliti (YYYY-MM-DD) */
function localDayKey(d) {
  const p = localParts(d);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}`;
}

function fileSize(bytes) {
  bytes = Number(bytes) || 0;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
}

function plural(n, word) {
  return `${n} ta ${word}`;
}

function truncate(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function num(n, digits = 0) {
  const v = Number(n) || 0;
  return v.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).replace(/,/g, ' ');
}

/* ---------- Tilga mos formatlash: kirill — lotin natijasi transliteratsiya qilinadi ---------- */
const base = {
  parseUtc, date, dateTime, shortDate, relative, localInputToUtc, utcToLocalInput, localDayKey,
  fileSize, initials, plural, truncate, num, tzOffsetMin,
};

function forLang() {
  return base;
}

module.exports = {
  forLang,
  parseUtc, date, dateTime, shortDate, relative, localInputToUtc, utcToLocalInput, localDayKey,
  fileSize, initials, plural, truncate, num, tzOffsetMin,
};
