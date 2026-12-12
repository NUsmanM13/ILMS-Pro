'use strict';
/** Ma'lumotlar bazasi zaxira nusxalari: qo'lda va avtomatik (kuniga bir marta) */
const fs = require('fs');
const path = require('path');
const config = require('../config');
const db = require('../db');
const settings = require('../services/settings');

const DIR = path.join(config.DATA_DIR, 'backups');
const NAME_RE = /^ilms-\d{8}-\d{6}(-auto|-prerestore)?\.sqlite$/;
const RESTORE_FILE = path.join(config.DATA_DIR, 'restore.request');
fs.mkdirSync(DIR, { recursive: true });

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function list() {
  return fs.readdirSync(DIR)
    .filter((f) => NAME_RE.test(f))
    .map((f) => {
      const st = fs.statSync(path.join(DIR, f));
      return { name: f, size: st.size, created: st.mtime, auto: f.includes('-auto'), prerestore: f.includes('-prerestore') };
    })
    .sort((a, b) => b.created - a.created);
}

function create(auto = false) {
  const name = `ilms-${stamp()}${auto ? '-auto' : ''}.sqlite`;
  const target = path.join(DIR, name);
  // VACUUM INTO — ishlab turgan bazadan izchil (consistent) nusxa oladi
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  prune();
  return name;
}

function prune() {
  const keep = Math.max(3, settings.int('backup_keep', 14));
  const autos = list().filter((b) => b.auto);
  for (const b of autos.slice(keep)) fs.unlink(path.join(DIR, b.name), () => {});
}

function filePath(name) {
  if (!NAME_RE.test(String(name))) return null;
  const p = path.join(DIR, name);
  return fs.existsSync(p) ? p : null;
}

function remove(name) {
  const p = filePath(name);
  if (p) fs.unlinkSync(p);
}

/** Bugun avtomatik nusxa olinmagan bo'lsa — oladi */
function autoBackup() {
  if (settings.get('backup_auto', '1') !== '1') return null;
  const today = stamp().slice(0, 8);
  if (list().some((b) => b.auto && b.name.includes(`ilms-${today}`))) return null;
  return create(true);
}

/**
 * Nusxani tekshirish: SQLite fayli butunligi (integrity_check), kerakli jadvallar va to'liq huquqli administrator borligi.
 * Faqat o'qish rejimida ochiladi — joriy bazaga ta'sir qilmaydi.
 */
function validate(name) {
  const p = filePath(name);
  if (!p) return "Nusxa topilmadi.";
  const head = Buffer.alloc(16);
  const fd = fs.openSync(p, 'r');
  try { fs.readSync(fd, head, 0, 16, 0); } finally { fs.closeSync(fd); }
  if (head.toString('latin1') !== 'SQLite format 3\u0000') return 'Fayl SQLite bazasi emas.';
  let conn;
  try {
    try {
      const Better = require('better-sqlite3');
      conn = new Better(p, { readonly: true, fileMustExist: true });
    } catch {
      const { DatabaseSync } = require('node:sqlite');
      conn = new DatabaseSync(p, { readOnly: true });
    }
    const ic = conn.prepare('PRAGMA integrity_check').get();
    if (!ic || Object.values(ic)[0] !== 'ok') return 'Nusxa buzilgan (integrity_check).';
    for (const t of ['users', 'settings', 'courses', 'grades']) {
      if (!conn.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t)) return `Nusxada «${t}» jadvali yo'q.`;
    }
    const cols = conn.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
    const q = cols.includes('staff_role') ? "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND is_active = 1 AND COALESCE(staff_role, '') = ''" : "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND is_active = 1";
    if (!conn.prepare(q).get().n) return "Nusxada faol administrator yo'q — tiklash xavfli.";
  } catch (e) {
    return `Nusxani ochib bo'lmadi: ${e.message}`;
  } finally {
    try { if (conn) conn.close(); } catch { /* noop */ }
  }
  return null;
}

/** Tiklashni rejalashtirish: server qayta ishga tushganda (baza ochilishidan oldin) nusxa joriy baza o'rniga qo'yiladi */
function scheduleRestore(name) {
  const err = validate(name);
  if (err) return err;
  fs.writeFileSync(RESTORE_FILE, JSON.stringify({ name, at: new Date().toISOString() }), { mode: 0o600 });
  return null;
}
const pendingRestore = () => { try { return JSON.parse(fs.readFileSync(RESTORE_FILE, 'utf8')); } catch { return null; } };
const cancelRestore = () => fs.rmSync(RESTORE_FILE, { force: true });

module.exports = { list, create, filePath, remove, autoBackup, validate, scheduleRestore, pendingRestore, cancelRestore, DIR, NAME_RE };
