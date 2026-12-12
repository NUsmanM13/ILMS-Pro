'use strict';
/**
 * SQLite'da saqlanadigan, imzolangan cookie'li sessiya (tashqi paketsiz).
 * req.session — oddiy obyekt; javob yakunida o'zgargan bo'lsa saqlanadi.
 * Flash xabarlar: req.flash(type, msg), res.locals.flashes
 */
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const { randomToken, safeEqual } = require('./security');

const COOKIE = 'ilms.sid';
const TTL_MS = config.sessionTtlDays * 24 * 3600 * 1000;

function sign(value) {
  const mac = crypto.createHmac('sha256', config.secret).update(value).digest('base64url');
  return `${value}.${mac}`;
}

function unsign(signed) {
  const i = String(signed).lastIndexOf('.');
  if (i < 1) return null;
  const value = signed.slice(0, i);
  return safeEqual(sign(value), signed) ? value : null;
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secureCookies,
    maxAge: TTL_MS,
    path: '/',
  };
}

// Muddati o'tgan sessiyalarni tozalash (soatiga bir marta)
setInterval(() => {
  try {
    db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
  } catch { /* noop */ }
}, 3600 * 1000).unref();

function sessionMiddleware(req, res, next) {
  const cookies = parseCookies(req.headers.cookie);
  req.cookies = cookies;
  let sid = cookies[COOKIE] ? unsign(cookies[COOKIE]) : null;
  let data = null;
  let loadedExpires = 0;
  if (sid) {
    const row = db.get('SELECT data, expires_at FROM sessions WHERE id = ?', sid);
    if (row && row.expires_at > Date.now()) {
      loadedExpires = row.expires_at;
      try {
        data = JSON.parse(row.data);
      } catch {
        data = null;
      }
    }
  }
  let isNew = false;
  if (!data) {
    sid = randomToken(32);
    data = {};
    isNew = true;
  }
  let snapshot = isNew ? '' : JSON.stringify(data);
  let destroyed = false;

  const setCookie = () => res.cookie(COOKIE, sign(sid), cookieOptions());

  req.session = data;
  req.sessionId = sid;
  req.sessionCtl = {
    /** Login paytida sessiya fiksatsiyasining oldini olish uchun yangi ID */
    regenerate() {
      db.run('DELETE FROM sessions WHERE id = ?', sid);
      sid = randomToken(32);
      req.sessionId = sid;
      snapshot = '';
      setCookie();
    },
    destroy() {
      db.run('DELETE FROM sessions WHERE id = ?', sid);
      destroyed = true;
      for (const k of Object.keys(req.session)) delete req.session[k];
      res.clearCookie(COOKIE, { path: '/' });
    },
  };

  // Har doim cookie muddatini yangilab turamiz (sliding expiration)
  setCookie();

  req.flash = (type, message) => {
    if (!req.session._flash) req.session._flash = [];
    req.session._flash.push({ type, message });
  };

  const save = () => {
    if (destroyed) return;
    const json = JSON.stringify(req.session);
    const expires = Date.now() + TTL_MS;
    // Bo'sh, anonim sessiyalarni bazaga yozmaymiz
    if (json === '{}' && snapshot === '') return;
    // O'zgarmagan bo'lsa, faqat muddati sezilarli qisqarganda yangilaymiz (ortiqcha yozuvlarsiz)
    const needsRefresh = loadedExpires && expires - loadedExpires > 3600 * 1000;
    if (json !== snapshot || needsRefresh) {
      db.run(
        `INSERT INTO sessions (id, user_id, data, expires_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET data = excluded.data, user_id = excluded.user_id, expires_at = excluded.expires_at`,
        req.sessionId, req.session.userId || null, json, expires,
      );
      snapshot = json;
      loadedExpires = expires;
    }
  };

  const origEnd = res.end;
  res.end = function patchedEnd(...args) {
    try {
      save();
    } catch (e) {
      console.error('[session] saqlashda xato:', e.message);
    }
    return origEnd.apply(this, args);
  };

  next();
}

/** Flash xabarlarni shablonga uzatish va o'chirish */
function flashLocals(req, res, next) {
  const original = req.session._flash || [];
  if (original.length) delete req.session._flash;
  res.locals.flashes = original;
  next();
}

/** Foydalanuvchining barcha sessiyalarini (joriydan tashqari) yopish */
function destroyUserSessions(userId, exceptSid) {
  db.run('DELETE FROM sessions WHERE user_id = ? AND id != ?', userId, exceptSid || '');
}

module.exports = { sessionMiddleware, flashLocals, destroyUserSessions, parseCookies };
