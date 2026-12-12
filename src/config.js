'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');

// .env faylini (agar mavjud bo'lsa) tashqi paketsiz o'qish
(function loadEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
})();

const DATA_DIR = path.resolve(ROOT, process.env.DATA_DIR || 'data');
const UPLOAD_DIR = path.resolve(ROOT, process.env.UPLOAD_DIR || 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Maxfiy kalit: .env dagi SESSION_SECRET, bo'lmasa data/secret.key da bir marta yaratiladi
function resolveSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32) return process.env.SESSION_SECRET;
  const keyFile = path.join(DATA_DIR, 'secret.key');
  if (fs.existsSync(keyFile)) return fs.readFileSync(keyFile, 'utf8').trim();
  const key = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(keyFile, key, { mode: 0o600 });
  return key;
}

const isProd = process.env.NODE_ENV === 'production';

module.exports = {
  ROOT,
  DATA_DIR,
  UPLOAD_DIR,
  isProd,
  port: parseInt(process.env.PORT, 10) || 3000,
  host: process.env.HOST || '0.0.0.0',
  dbFile: path.join(DATA_DIR, process.env.DB_FILE || 'ilms.sqlite'),
  secret: resolveSecret(),
  timezone: process.env.TZ_NAME || 'Asia/Tashkent',
  trustProxy: process.env.TRUST_PROXY === '1',
  secureCookies: process.env.SECURE_COOKIES === '1',
  sessionTtlDays: parseInt(process.env.SESSION_TTL_DAYS, 10) || 14,
  maxUploadMb: parseInt(process.env.MAX_UPLOAD_MB, 10) || 25,
  // Ruxsat etilgan fayl kengaytmalari
  allowedExt: [
    'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'ods', 'odp', 'csv', 'md',
    'zip', 'rar', '7z',
    'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg',
    'mp3', 'mp4', 'webm',
    'py', 'js', 'ts', 'java', 'c', 'cpp', 'cs', 'html', 'css', 'json', 'ipynb', 'sql',
  ],
  imageExt: ['png', 'jpg', 'jpeg', 'gif', 'webp'],
};
