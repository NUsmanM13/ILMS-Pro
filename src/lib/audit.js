'use strict';
/** Audit jurnali: muhim harakatlar kim tomonidan, qachon va qayerdan bajarilgani */
const db = require('../db');

const LABELS = {
  login: 'Tizimga kirdi',
  logout: 'Tizimdan chiqdi',
  login_failed: 'Kirish muvaffaqiyatsiz',
  create: 'Yaratdi',
  update: 'Tahrirladi',
  delete: "O'chirdi",
  import: 'Import qildi',
  password_reset: 'Parolni tikladi',
  password_change: "Parolni o'zgartirdi",
  attendance: 'Davomat kiritdi',
  grades: 'Qaydnomani saqladi',
  gradebook_lock: 'Qaydnomani yopdi',
  gradebook_unlock: 'Qaydnomani ochdi',
  settings: "Sozlamalarni o'zgartirdi",
  backup: 'Zaxira nusxa yaratdi',
  schedule: "Dars jadvalini o'zgartirdi",
  grade_submission: 'Topshiriqni baholadi',
};

function log(req, action, entity = '', entityId = null, details = '') {
  try {
    db.run(
      'INSERT INTO audit_log (user_id, action, entity, entity_id, details, ip) VALUES (?, ?, ?, ?, ?, ?)',
      req && req.user ? req.user.id : null, action, entity, entityId, String(details).slice(0, 500), req ? String(req.ip || '') : '',
    );
  } catch (e) {
    console.error('[audit]', e.message);
  }
}

// 1 yildan eski yozuvlarni tozalash (kuniga bir marta)
setInterval(() => {
  try {
    db.run("DELETE FROM audit_log WHERE created_at < datetime('now', '-365 days')");
  } catch { /* noop */ }
}, 24 * 3600 * 1000).unref();

module.exports = { log, LABELS };
