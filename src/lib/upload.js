'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config');
const db = require('../db');

const MIME = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg',
  txt: 'text/plain', csv: 'text/csv', md: 'text/markdown', json: 'application/json', zip: 'application/zip',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function extOf(name) {
  return path.extname(String(name || '')).slice(1).toLowerCase();
}

/** Multer/busboy ba'zan UTF-8 nomlarni latin1 sifatida beradi — tuzatamiz */
function fixName(name) {
  name = String(name || 'fayl');
  if (/[^\u0000-ÿ]/.test(name)) return name;
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('�') ? name : decoded;
}

function safeBaseName(name) {
  return fixName(name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 180) || 'fayl';
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    const d = new Date();
    const dir = path.join(config.UPLOAD_DIR, String(d.getUTCFullYear()), String(d.getUTCMonth() + 1).padStart(2, '0'));
    fs.mkdir(dir, { recursive: true }, (err) => cb(err, dir));
  },
  filename(req, file, cb) {
    const ext = extOf(file.originalname);
    cb(null, `${crypto.randomBytes(16).toString('hex')}${ext ? '.' + ext : ''}`);
  },
});

/**
 * @param {object} opts { images: true } — faqat rasm qabul qiladi
 */
function uploader(opts = {}) {
  const allowed = opts.images ? config.imageExt : opts.tables ? ['xlsx', 'csv'] : config.allowedExt;
  return multer({
    storage,
    limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1, fields: 50 },
    fileFilter(req, file, cb) {
      const ext = extOf(fixName(file.originalname));
      if (!allowed.includes(ext)) {
        const err = new Error(`".${ext || '?'}" turidagi fayllarga ruxsat yo'q. Ruxsat etilgan: ${allowed.join(', ')}`);
        err.code = 'BAD_FILE_TYPE';
        return cb(err);
      }
      cb(null, true);
    },
  });
}

/**
 * Multer middleware'ini o'rab, xatolarni foydalanuvchiga tushunarli flash xabarga aylantiradi.
 */
function handleUpload(field, opts = {}) {
  const mw = uploader(opts).single(field);
  return (req, res, next) => {
    mw(req, res, (err) => {
      if (!err) return next();
      let msg = err.message;
      if (err.code === 'LIMIT_FILE_SIZE') msg = `Fayl hajmi ${config.maxUploadMb} MB dan oshmasligi kerak.`;
      else if (err.code === 'LIMIT_UNEXPECTED_FILE') msg = 'Kutilmagan fayl maydoni.';
      req.flash('error', msg);
      const back = req.get('referer') || '/';
      return res.redirect(back);
    });
  };
}

/** Yuklangan faylni uploads jadvaliga yozish va id qaytarish */
function registerUpload(file, ownerId, visibility = 'auth') {
  if (!file) return null;
  const rel = path.relative(config.UPLOAD_DIR, file.path).split(path.sep).join('/');
  const ext = extOf(file.originalname);
  const r = db.run(
    "INSERT INTO uploads (path, original_name, mime, size, owner_id, visibility, sha256) VALUES (?, ?, ?, ?, ?, ?, '')",
    rel, safeBaseName(file.originalname), MIME[ext] || file.mimetype || 'application/octet-stream', file.size || 0,
    ownerId || null, visibility,
  );
  const id = r.lastInsertRowid;
  // SHA-256 oqim orqali (25 MB faylni xotiraga to'liq yuklamasdan, Event Loop'ni bloklamasdan)
  const h = crypto.createHash('sha256');
  fs.createReadStream(file.path)
    .on('data', (d) => h.update(d))
    .on('end', () => { try { db.run('UPDATE uploads SET sha256 = ? WHERE id = ?', h.digest('hex'), id); } catch { /* noop */ } })
    .on('error', () => {});
  return id;
}

/** Faylga havola qiluvchi barcha jadvallar — o'chirish va tozalash uchun yagona ro'yxat */
const REFS = [
  ['courses', 'cover_id'], ['assignments', 'file_id'], ['submissions', 'file_id'], ['materials', 'file_id'], ['folder_submissions', 'file_id'],
  ['absence_excuses', 'file_id'], ['exam_events', 'file_id'], ['applications', 'file_id'], ['appeals', 'file_id'], ['publications', 'file_id'],
  ['element_files', 'file_id'],
];
const refSql = (alias) => REFS.map(([t, c]) => `EXISTS (SELECT 1 FROM ${t} WHERE ${c} = ${alias})`).join(' OR ');

/** Faylni diskdan va bazadan o'chirish (boshqa yozuv ishlatmayotgan bo'lsa) */
function removeUpload(id) {
  if (!id) return;
  const u = db.get('SELECT * FROM uploads WHERE id = ?', id);
  if (!u) return;
  if (db.get(`SELECT 1 WHERE ${refSql('?')}`, ...REFS.map(() => id))) return;
  db.run('DELETE FROM uploads WHERE id = ?', id);
  unlinkSafe(u.path);
}

function unlinkSafe(rel) {
  const abs = path.resolve(config.UPLOAD_DIR, rel);
  if (abs.startsWith(config.UPLOAD_DIR + path.sep)) fs.unlink(abs, () => {});
}

/** Hech qayerda ishlatilmayotgan (masalan, kaskad o'chirishdan keyin qolgan) fayllarni tozalash */
function cleanupOrphans() {
  const rows = db.all(`SELECT id, path FROM uploads u WHERE created_at < datetime('now', '-10 minutes') AND NOT (${refSql('u.id')})`);
  for (const u of rows) {
    db.run('DELETE FROM uploads WHERE id = ?', u.id);
    unlinkSafe(u.path);
  }
  return rows.length;
}

/** Multer saqlagan, lekin ishlatilmagan faylni o'chirish (validatsiya xatosida) */
function discardTemp(file) {
  if (file && file.path) fs.unlink(file.path, () => {});
}

module.exports = {
  uploader, handleUpload, registerUpload, removeUpload, discardTemp, cleanupOrphans, extOf, MIME, safeBaseName };
