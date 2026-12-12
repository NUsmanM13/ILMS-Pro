'use strict';
const express = require('express');
const db = require('../db');
const { requireStudent } = require('../middleware/auth');
const uni = require('../services/university');
const { notFound, toInt, str, likeEscape } = require('../lib/util');
const { handleUpload, registerUpload, removeUpload, discardTemp } = require('../lib/upload');
const { sanitizeHtml } = require('../lib/sanitize');
const settings = require('../services/settings');
const { notify } = require('../services/notify');

const router = express.Router();
router.use(requireStudent);

const TYPES = { practical: "Amaliy mashg'ulot", independent: "Mustaqil ta'lim" };

function statusOf(a, sub) {
  const overdue = a.deadline && new Date(a.deadline.replace(' ', 'T') + 'Z') < new Date();
  if (sub && sub.is_graded) return 'graded';
  if (sub) return 'submitted';
  if (overdue) return 'overdue';
  return 'todo';
}

router.get('/', (req, res) => {
  const type = TYPES[req.query.type] ? req.query.type : '';
  const status = ['todo', 'submitted', 'graded', 'overdue'].includes(req.query.status) ? req.query.status : '';
  const q = str(req.query.q, 100);
  const v = uni.visibility('a', req.user);
  const params = [req.user.id, ...v.params];
  let where = v.sql;
  if (type) {
    where += ' AND a.task_type = ?';
    params.push(type);
  }
  if (q) {
    where += " AND (a.title LIKE ? ESCAPE '\\' OR a.description LIKE ? ESCAPE '\\')";
    params.push(likeEscape(q), likeEscape(q));
  }
  const rows = db.all(
    `SELECT a.*, s.id AS sub_id, s.is_graded, s.grade, s.submitted_at, s.is_late, d.name AS discipline_name,
            (SELECT COUNT(*) FROM submissions x WHERE x.assignment_id = a.id) AS sub_count,
            (SELECT COUNT(*) FROM submissions x WHERE x.assignment_id = a.id AND x.is_graded = 0) AS pending_count
     FROM assignments a LEFT JOIN submissions s ON s.assignment_id = a.id AND s.user_id = ?
     LEFT JOIN disciplines d ON d.id = a.discipline_id
     WHERE ${where}
     ORDER BY (a.deadline IS NULL), a.deadline ASC, a.created_at DESC`,
    ...params,
  );
  const counts = { all: rows.length, todo: 0, submitted: 0, graded: 0, overdue: 0 };
  for (const r of rows) {
    r.status = statusOf(r, r.sub_id ? r : null);
    counts[r.status]++;
  }
  const list = status ? rows.filter((r) => r.status === status) : rows;
  const avg = db.value('SELECT AVG(grade) FROM submissions WHERE user_id = ? AND is_graded = 1', req.user.id);
  res.render('practical/list', { pageTitle: 'Amaliy topshiriqlar', list, counts, type, status, q, TYPES, avg: Math.round(avg || 0) });
});

router.get('/:id', (req, res, next) => {
  const a = db.get(
    `SELECT a.*, u.original_name AS file_name, u.size AS file_size, cu.full_name AS author, d.name AS discipline_name
     FROM assignments a LEFT JOIN uploads u ON u.id = a.file_id LEFT JOIN users cu ON cu.id = a.created_by
     LEFT JOIN disciplines d ON d.id = a.discipline_id WHERE a.id = ?`,
    toInt(req.params.id),
  );
  if (!a || !uni.canSee(a, req.user)) return next(notFound('Topshiriq topilmadi'));
  const sub = db.get(
    `SELECT s.*, u.original_name AS file_name, u.size AS file_size, g.full_name AS grader
     FROM submissions s LEFT JOIN uploads u ON u.id = s.file_id LEFT JOIN users g ON g.id = s.graded_by
     WHERE s.assignment_id = ? AND s.user_id = ?`,
    a.id, req.user.id,
  );
  const status = statusOf(a, sub);
  const overdue = a.deadline && new Date(a.deadline.replace(' ', 'T') + 'Z') < new Date();
  const allowLate = settings.get('allow_late_submissions', '1') === '1';
  const canSubmit = !req.user.isStaff && (!sub || !sub.is_graded) && (!overdue || allowLate);
  let staffStats = null;
  if (req.user.isStaff) {
    staffStats = db.get(
      `SELECT COUNT(*) AS total, SUM(is_graded) AS graded, AVG(CASE WHEN is_graded = 1 THEN grade END) AS avg, SUM(is_late) AS late
       FROM submissions WHERE assignment_id = ?`,
      a.id,
    );
    staffStats.students = db.value("SELECT COUNT(*) FROM users WHERE role = 'student' AND is_active = 1");
  }
  res.render('practical/detail', {
    pageTitle: a.title, a, sub, status, overdue, allowLate, canSubmit, staffStats, TYPES,
    descriptionHtml: sanitizeHtml(a.description.includes('<') ? a.description : a.description.replace(/\n/g, '<br>')),
  });
});

router.post('/:id/submit', handleUpload('file'), (req, res, next) => {
  const a = db.get('SELECT * FROM assignments WHERE id = ?', toInt(req.params.id));
  const url = `/practical/${toInt(req.params.id)}`;
  if (!a || !uni.canSee(a, req.user)) {
    discardTemp(req.file);
    return next(notFound('Topshiriq topilmadi'));
  }
  const fail = (msg) => {
    discardTemp(req.file);
    req.flash('error', msg);
    return res.redirect(url);
  };
  if (req.user.isStaff) return fail("O'qituvchilar javob yubora olmaydi.");
  const sub = db.get('SELECT * FROM submissions WHERE assignment_id = ? AND user_id = ?', a.id, req.user.id);
  if (sub && sub.is_graded) return fail('Javobingiz allaqachon baholangan — uni o\'zgartirib bo\'lmaydi.');
  const overdue = a.deadline && new Date(a.deadline.replace(' ', 'T') + 'Z') < new Date();
  if (overdue && settings.get('allow_late_submissions', '1') !== '1') return fail('Topshiriq muddati tugagan.');
  if (!sub && !req.file) return fail('Javob faylini tanlang.');
  const comment = str(req.body.comment, 3000);

  let subId = sub ? sub.id : null;
  db.tx(() => {
    if (sub) {
      let fileId = sub.file_id;
      if (req.file) fileId = registerUpload(req.file, req.user.id, 'private');
      db.run(
        "UPDATE submissions SET file_id = ?, comment = ?, is_late = ?, fingerprint = CASE WHEN ? THEN '' ELSE fingerprint END, updated_at = datetime('now'), submitted_at = datetime('now') WHERE id = ?",
        fileId, comment, overdue ? 1 : 0, req.file ? 1 : 0, sub.id,
      );
      if (req.file && sub.file_id && sub.file_id !== fileId) removeUpload(sub.file_id);
    } else {
      const fileId = registerUpload(req.file, req.user.id, 'private');
      subId = db.run(
        'INSERT INTO submissions (assignment_id, user_id, file_id, comment, is_late) VALUES (?, ?, ?, ?, ?)',
        a.id, req.user.id, fileId, comment, overdue ? 1 : 0,
      ).lastInsertRowid;
    }
  });
  // Antiplagiat — fon rejimida (javob qabul qilinishi kutmaydi)
  if (req.file && subId) require('../services/academic').queueAnalysis([subId]);
  if (a.created_by) notify(a.created_by, 'Yangi javob', `${req.user.displayName}: «${a.title}»${overdue ? ' (kechikkan)' : ''}`, `/teacher/grading?assignment=${a.id}`);
  req.flash('success', sub ? 'Javobingiz yangilandi!' : 'Javobingiz muvaffaqiyatli qabul qilindi!');
  res.redirect(url);
});

router.post('/:id/withdraw', (req, res) => {
  const id = toInt(req.params.id);
  const sub = db.get('SELECT * FROM submissions WHERE assignment_id = ? AND user_id = ?', id, req.user.id);
  if (!sub || sub.is_graded) {
    req.flash('error', "Bu javobni qaytarib olib bo'lmaydi.");
    return res.redirect(`/practical/${id}`);
  }
  db.run('DELETE FROM submissions WHERE id = ?', sub.id);
  removeUpload(sub.file_id);
  req.flash('success', 'Javob qaytarib olindi. Yangi javob yuborishingiz mumkin.');
  res.redirect(`/practical/${id}`);
});

module.exports = router;
module.exports.TYPES = TYPES;
