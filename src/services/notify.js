'use strict';
const db = require('../db');

function notify(userId, title, body = '', link = '') {
  if (!userId) return;
  db.run('INSERT INTO notifications (user_id, title, body, link) VALUES (?, ?, ?, ?)', userId, title, body, link);
}

/** Barcha faol talabalarga */
function notifyStudents(title, body = '', link = '') {
  db.tx(() => {
    for (const u of db.all("SELECT id FROM users WHERE role = 'student' AND is_active = 1")) notify(u.id, title, body, link);
  });
}

/** Barcha o'qituvchi va adminlarga */
function notifyStaff(title, body = '', link = '') {
  db.tx(() => {
    for (const u of db.all("SELECT id FROM users WHERE role IN ('teacher','admin') AND is_active = 1")) notify(u.id, title, body, link);
  });
}

/** Faqat administratorlarga */
function notifyAdmins(title, body = '', link = '') {
  db.tx(() => {
    for (const u of db.all("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")) notify(u.id, title, body, link);
  });
}

/** Fan bo'yicha: shu fanga biriktirilgan guruhlar talabalariga (fan bo'lmasa — hammaga) */
function notifyDisciplineStudents(disciplineId, title, body = '', link = '') {
  if (!disciplineId) return notifyStudents(title, body, link);
  db.tx(() => {
    for (const u of db.all(
      `SELECT DISTINCT u.id FROM users u JOIN teaching_loads l ON l.group_id = u.group_id
       WHERE l.discipline_id = ? AND u.role = 'student' AND u.is_active = 1`,
      disciplineId,
    )) notify(u.id, title, body, link);
  });
}

module.exports = { notify, notifyStudents, notifyStaff, notifyAdmins, notifyDisciplineStudents };
