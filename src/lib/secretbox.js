'use strict';
/** Maxfiy qiymatlarni shifrlash (AES-256-GCM, kalit — server maxfiy kalitidan). Bazaga bog'liq emas. */
const crypto = require('crypto');

const PREFIX = 'enc:v1:';
const keyOf = () => crypto.createHash('sha256').update(`settings-secret:${require('../config').secret}`).digest();

function seal(value) {
  const v = String(value || '');
  if (!v) return '';
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyOf(), iv);
  const enc = Buffer.concat([c.update(v, 'utf8'), c.final()]);
  return PREFIX + Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}

function open(raw) {
  const s = String(raw || '');
  if (!s.startsWith(PREFIX)) return s;
  try {
    const b = Buffer.from(s.slice(PREFIX.length), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', keyOf(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch {
    return '';
  }
}

module.exports = { seal, open, PREFIX };
