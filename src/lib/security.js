'use strict';
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

/** Parolni scrypt bilan xeshlash: scrypt$N$r$p$salt$hash */
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(password), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

async function verifyPassword(password, stored) {
  try {
    const [algo, N, r, p, saltB64, hashB64] = String(stored).split('$');
    if (algo !== 'scrypt') return false;
    const expected = Buffer.from(hashB64, 'base64');
    const key = await scrypt(String(password), Buffer.from(saltB64, 'base64'), expected.length, {
      N: +N, r: +r, p: +p,
    });
    return crypto.timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

/** Parol murakkabligini tekshirish. Xato matnini yoki null qaytaradi */
function passwordProblem(pw, username = '') {
  pw = String(pw || '');
  if (pw.length < 8) return "Parol kamida 8 ta belgidan iborat bo'lishi kerak.";
  if (pw.length > 128) return 'Parol juda uzun.';
  if (/^\d+$/.test(pw)) return "Parol faqat raqamlardan iborat bo'lmasligi kerak.";
  if (username && pw.toLowerCase().includes(String(username).toLowerCase()))
    return "Parol foydalanuvchi nomiga o'xshamasligi kerak.";
  const common = ['password', '12345678', 'qwertyui', 'parol123', '11111111', 'abcdefgh', 'password1', 'qwerty123'];
  if (common.includes(pw.toLowerCase())) return 'Bu parol juda oddiy.';
  return null;
}

function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb);
}

/** Xavfsizlik sarlavhalari (helmet o'rniga, tashqi bog'liqliksiz) */
function securityHeaders(req, res, next) {
  const config = require('../config');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Origin-Agent-Cluster', '?1');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), interest-cohort=()');
  // HTTPS orqasida ishlaganda — brauzer faqat HTTPS orqali ulanadi (HSTS, 1 yil)
  if (config.secureCookies) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self'",
      "img-src 'self' data: https://i.ytimg.com",
      'frame-src https://www.youtube-nocookie.com https://www.youtube.com https://player.vimeo.com',
      "media-src 'self'",
      "connect-src 'self'",
      "worker-src 'self'",
      "manifest-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
      ...(config.secureCookies ? ['upgrade-insecure-requests'] : []),
    ].join('; '),
  );
  next();
}

/**
 * Rate-limiter. store: 'db' — SQLite jadvalida (bir nechta jarayon/cluster uchun umumiy, qayta ishga tushganda ham saqlanadi);
 * 'memory' — jarayon xotirasida (umumiy DoS himoyasi uchun tez variant).
 */
const memHits = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of memHits) if (v.reset < now) memHits.delete(k);
}, 60000).unref();
let dbCleanAt = 0;

function hitDb(k, windowMs) {
  const db = require('../db');
  const now = Date.now();
  if (now - dbCleanAt > 60000) { dbCleanAt = now; db.run('DELETE FROM rate_limits WHERE reset < ?', now); }
  return db.get(
    `INSERT INTO rate_limits (k, count, reset) VALUES (?, 1, ?)
     ON CONFLICT(k) DO UPDATE SET count = CASE WHEN reset < ? THEN 1 ELSE count + 1 END, reset = CASE WHEN reset < ? THEN excluded.reset ELSE reset END
     RETURNING count, reset`,
    k, now + windowMs, now, now,
  );
}
function hitMem(k, windowMs) {
  const now = Date.now();
  let h = memHits.get(k);
  if (!h || h.reset < now) { h = { count: 0, reset: now + windowMs }; memHits.set(k, h); }
  h.count++;
  return h;
}

function rateLimiter({ name = 'rl', windowMs, max, key = (req) => req.ip, store = 'db', message = "Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring." }) {
  const full = (req) => `${name}|${key(req)}`;
  const hit = (k) => (store === 'db' ? hitDb(k, windowMs) : hitMem(k, windowMs));
  const fn = (req, res, next) => {
    const h = hit(full(req));
    if (h.count > max) {
      res.setHeader('Retry-After', Math.max(1, Math.ceil((h.reset - Date.now()) / 1000)));
      if (req.xhr || (req.get('accept') || '').includes('application/json') || req.method === 'GET') {
        return res.status(429).type('text/plain').send(message);
      }
      if (req.flash) req.flash('error', message);
      return res.status(429).redirect(req.originalUrl);
    }
    next();
  };
  fn.reset = (req) => {
    const k = full(req);
    if (store === 'db') require('../db').run('DELETE FROM rate_limits WHERE k = ?', k);
    else memHits.delete(k);
  };
  /** Kalit bo'yicha qo'lda hisoblash (masalan, faqat muvaffaqiyatsiz kirishlar) */
  fn.hitKey = (k) => hit(`${name}|${k}`);
  fn.isBlocked = (k) => {
    if (store !== 'db') { const h = memHits.get(`${name}|${k}`); return !!h && h.reset > Date.now() && h.count >= max; }
    const r = require('../db').get('SELECT count, reset FROM rate_limits WHERE k = ?', `${name}|${k}`);
    return !!r && r.reset > Date.now() && r.count >= max;
  };
  fn.clearKey = (k) => (store === 'db' ? require('../db').run('DELETE FROM rate_limits WHERE k = ?', `${name}|${k}`) : memHits.delete(`${name}|${k}`));
  return fn;
}

module.exports = {
  hashPassword,
  verifyPassword,
  passwordProblem,
  randomToken,
  safeEqual,
  securityHeaders,
  rateLimiter,
};
