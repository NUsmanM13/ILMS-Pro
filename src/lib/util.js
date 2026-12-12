'use strict';

/** Async handler'lardagi xatolarni Express xato middleware'iga uzatish */
const ah = (fn) => (req, res, next) => {
  try {
    const r = fn(req, res, next);
    if (r && typeof r.catch === 'function') r.catch(next);
  } catch (e) {
    next(e);
  }
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const notFound = (msg = 'Sahifa topilmadi') => new HttpError(404, msg);
const forbidden = (msg = "Bu sahifaga kirish huquqingiz yo'q") => new HttpError(403, msg);

function toInt(v, def = null) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : def;
}

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

function str(v, max = 10000) {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) v = v[0];
  return String(v).trim().slice(0, max);
}

/** Sahifalash: { page, perPage, offset, pages, total } */
function paginate(total, page, perPage = 20) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const p = clamp(toInt(page, 1), 1, pages);
  return { page: p, perPage, offset: (p - 1) * perPage, pages, total };
}

/** Joriy query'ni saqlagan holda yangi query satri */
function qs(query, patch = {}) {
  const params = new URLSearchParams();
  const merged = { ...query, ...patch };
  for (const [k, v] of Object.entries(merged)) {
    if (v === undefined || v === null || v === '') continue;
    params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

/** Ichki (xavfsiz) qaytish manzili */
function safeNext(url, fallback = '/dashboard') {
  const u = String(url || '');
  // Faqat ichki yo'l: «//», «/\\», boshqaruv belgilari va protokol ko'rinishidagi qiymatlar rad etiladi (open redirect himoyasi)
  return /^\/(?![\/\\])[^\s\\]*$/.test(u) && u.length <= 500 && !/[\x00-\x1f]/.test(u) ? u : fallback;
}

function back(req, fallback = '/') {
  const ref = req.get('referer');
  if (!ref) return fallback;
  try {
    const u = new URL(ref);
    if (u.host !== req.get('host')) return fallback;
    return u.pathname + u.search;
  } catch {
    return fallback;
  }
}

/** LIKE uchun maxsus belgilarni ekranlash */
function likeEscape(s) {
  return `%${String(s).replace(/[\\%_]/g, (c) => '\\' + c)}%`;
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

module.exports = { ah, HttpError, notFound, forbidden, toInt, clamp, str, paginate, qs, safeNext, back, likeEscape, shuffle };
