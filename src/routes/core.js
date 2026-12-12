'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const config = require('../config');
const { requireAuth, requireStaff, requireStudent } = require('../middleware/auth');
const uni = require('../services/university');
const audit = require('../lib/audit');
const { ah, str, notFound, forbidden, paginate, likeEscape, toInt } = require('../lib/util');
const { hashPassword, verifyPassword, passwordProblem, rateLimiter } = require('../lib/security');
const { destroyUserSessions } = require('../lib/session');
const stats = require('../services/stats');
const settings = require('../services/settings');
const chatbot = require('../services/chatbot');
const { MODES } = require('../services/learning');
const fmt = require('../lib/format');

const router = express.Router();

/* ---------------- Bosh sahifa ---------------- */
router.get('/', (req, res) => {
  // Eng katta nashr qilingan fan (bosh sahifadagi «kitob» uchun)
  const main = db.get(
    `SELECT c.id, c.title, COUNT(e.id) AS n FROM courses c JOIN modules m ON m.course_id = c.id JOIN elements e ON e.module_id = m.id
     WHERE c.is_published = 1 GROUP BY c.id ORDER BY n DESC LIMIT 1`,
  );
  const book = main ? {
    title: main.title.replace(/\s*\(.*\)\s*$/, ''),
    lessons: db.value('SELECT COUNT(*) FROM modules WHERE course_id = ?', main.id),
    plans: db.value('SELECT COUNT(*) FROM lesson_plans lp JOIN modules m ON m.id = lp.module_id WHERE m.course_id = ?', main.id),
    elements: main.n,
    tests: db.value('SELECT COUNT(*) FROM element_questions q JOIN elements e ON e.id = q.element_id JOIN modules m ON m.id = e.module_id WHERE m.course_id = ?', main.id),
  } : { title: '', lessons: 0, plans: 0, elements: 0, tests: 0 };
  res.render('home', { pageTitle: '', platform: stats.platform(), book, bare: true });
});

/* ---------------- Dashboard ---------------- */
function dashboardData(userId) {
  const target = db.get('SELECT id, group_id, role FROM users WHERE id = ?', userId) || {};
  const tUser = { id: target.id, group_id: target.group_id, isStaff: false };
  const vis = uni.visibility('a', tUser);
  const m = stats.mastery(userId);
  const act = stats.activity(userId, 14);
  const recentPracticals = db.all(
    `SELECT s.*, a.title, a.task_type FROM submissions s JOIN assignments a ON a.id = s.assignment_id
     WHERE s.user_id = ? AND s.is_graded = 1 ORDER BY s.graded_at DESC LIMIT 4`,
    userId,
  );
  const recentQuizzes = db.all(
    `SELECT s.*, sub.name AS subject_name FROM exam_sessions s JOIN subjects sub ON sub.id = s.subject_id
     WHERE s.user_id = ? AND s.is_finished = 1 ORDER BY s.finished_at DESC LIMIT 4`,
    userId,
  );
  const upcoming = db.all(
    `SELECT a.* FROM assignments a
     WHERE NOT EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.id AND s.user_id = ?)
       AND (a.deadline IS NULL OR a.deadline >= datetime('now')) AND ${vis.sql}
     ORDER BY a.deadline IS NULL, a.deadline ASC LIMIT 4`,
    userId, ...vis.params,
  );
  const todayLessons = target.group_id ? uni.lessonsOn(uni.today(), { groupId: target.group_id }) : [];
  const attAll = uni.attendanceStats({ studentId: userId });
  const attTotals = attAll.reduce((a, r) => ({ total: a.total + r.total, ok: a.ok + r.present + r.late, absent: a.absent + r.absent }), { total: 0, ok: 0, absent: 0 });
  const attendancePercent = attTotals.total ? Math.round((attTotals.ok / attTotals.total) * 100) : null;
  const unfinishedExam = db.get(
    `SELECT s.id, sub.name AS subject_name, s.exam_type FROM exam_sessions s JOIN subjects sub ON sub.id = s.subject_id
     WHERE s.user_id = ? AND s.is_finished = 0 ORDER BY s.id DESC LIMIT 1`,
    userId,
  );
  // Davom ettirish: oxirgi faol kurs
  const lastActive = db.get(
    `SELECT c.id, c.title, c.mode, e.id AS element_id, e.title AS element_title FROM progress p
     JOIN elements e ON e.id = p.element_id JOIN modules m ON m.id = e.module_id JOIN courses c ON c.id = m.course_id
     WHERE p.user_id = ? AND c.is_published = 1 ORDER BY p.updated_at DESC LIMIT 1`,
    userId,
  );
  const cert = db.get('SELECT * FROM certificates WHERE user_id = ? ORDER BY id DESC LIMIT 1', userId);
  const rankList = stats.masteryAll();
  const me = rankList.find((r) => r.id === userId);
  return {
    m, act, recentPracticals, recentQuizzes, upcoming, unfinishedExam, lastActive, cert,
    rank: me ? me.rank : null, rankTotal: rankList.length,
    todayLessons, attendancePercent, absentHours: attTotals.absent * 2, pairTimes: uni.pairTimes(), LESSON_TYPES: uni.LESSON_TYPES,
  };
}

router.get('/dashboard', requireStudent, (req, res) => {
  const A = require('../services/academic');
  const upcomingExams = req.user.group_id ? A.examsFor({ groupId: req.user.group_id, from: uni.today() }).slice(0, 4) : [];
  const myDebts = A.debts({ studentId: req.user.id });
  res.render('dashboard', { pageTitle: 'Dashboard', ...dashboardData(req.user.id), target: req.user, viewingOther: false, upcomingExams, myDebts, EK: A.EXAM_KINDS });
});

/**
 * Xodim talaba ma'lumotlarini ko'ra oladimi: o'qituvchi — faqat o'z guruhlari; tyutor — o'zi biriktirilgan guruhlar;
 * boshqa xodimlar — «Talabalar» bo'limiga ruxsati bo'lsa (buxgalter, kadrlar va h.k. — yo'q).
 */
function canViewStudent(user, target) {
  if (!user || target.role !== 'student') return false;
  if (user.isSuper) return true;
  if (user.isTeacher) return !!db.get('SELECT 1 FROM teaching_loads WHERE teacher_id = ? AND group_id = ?', user.id, target.group_id || 0);
  if (!user.isAdmin) return false;
  if (user.staff_role === 'tutor') return !!db.get('SELECT 1 FROM groups WHERE id = ? AND curator_id = ?', target.group_id || 0, user.id);
  return require('../lib/perms').allowed(user, '/admin/students');
}

/** O'qituvchi talabaning dashboardini ko'radi */
router.get('/students/:id', requireStaff, (req, res, next) => {
  const target = db.get("SELECT * FROM users WHERE id = ? AND role = 'student'", toInt(req.params.id));
  if (!target) return next(notFound('Talaba topilmadi'));
  if (!canViewStudent(req.user, target)) return next(forbidden("Talaba ma'lumotlarini ko'rishga ruxsatingiz yo'q"));
  // O'qituvchi faqat o'z guruhlaridagi talabalarni ko'radi
  if (req.user.isTeacher && !db.get('SELECT 1 FROM teaching_loads WHERE teacher_id = ? AND group_id = ?', req.user.id, target.group_id || 0)) {
    return next(forbidden("Bu talaba sizning guruhlaringizda emas"));
  }
  target.displayName = target.full_name || target.username;
  res.render('dashboard', {
    pageTitle: target.displayName, ...dashboardData(target.id), target, viewingOther: true,
    record: uni.studentRecord({ id: target.id, group_id: target.group_id }), GRADE_WORDS: uni.GRADE_WORDS,
  });
});

/* ---------------- Talaba: dars jadvali, davomat, baholar ---------------- */
router.get('/schedule', requireStudent, (req, res) => {
  const sem = uni.currentSemester();
  const items = req.user.group_id ? uni.scheduleFor({ groupId: req.user.group_id }) : [];
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : uni.today();
  res.render('student/schedule', {
    pageTitle: 'Dars jadvali', sem, grid: uni.grid(items), items, week: uni.weekInfo(date, sem), date,
    monday: uni.mondayOf(date), pairs: uni.pairTimes(), U: uni, todayKey: uni.today(),
    changes: uni.weekChanges(uni.mondayOf(date), { groupId: req.user.group_id || -1 }),
  });
});

router.get('/attendance', requireStudent, (req, res) => {
  const rows = uni.attendanceStats({ studentId: req.user.id });
  const recent = db.all(
    `SELECT at.status, s.date, s.pair, s.topic, d.name AS discipline_name, l.lesson_type
     FROM attendance at JOIN attendance_sessions s ON s.id = at.session_id JOIN teaching_loads l ON l.id = s.load_id
     JOIN disciplines d ON d.id = l.discipline_id WHERE at.student_id = ? AND at.status != 'present'
     ORDER BY s.date DESC, s.pair DESC LIMIT 30`,
    req.user.id,
  );
  const sum = rows.reduce((a, r) => ({ total: a.total + r.total, present: a.present + r.present, late: a.late + r.late, absent: a.absent + r.absent, excused: a.excused + r.excused }), { total: 0, present: 0, late: 0, absent: 0, excused: 0 });
  res.render('student/attendance', { pageTitle: 'Davomatim', rows, recent, sum, U: uni, limit: settings.int('absence_limit_percent', 25) });
});

router.get('/grades', requireStudent, (req, res) => {
  const sem = uni.currentSemester();
  res.render('student/grades', { pageTitle: 'Baholarim', sem, record: uni.studentRecord(req.user), scale: uni.gradeScale() });
});

/* ---------------- Reyting ---------------- */
router.get('/leaderboard', requireStudent, (req, res) => {
  const all = stats.masteryAll();
  const group = str(req.query.group, 60);
  const groups = [...new Set(all.map((r) => r.group_name).filter(Boolean))].sort();
  const list = group ? all.filter((r) => r.group_name === group) : all;
  res.render('leaderboard', { pageTitle: 'Reyting', list, groups, group, me: req.user.id });
});

/* ---------------- Profil ---------------- */
router.get('/profile', requireAuth, (req, res) => {
  const u = db.get('SELECT * FROM users WHERE id = ?', req.user.id);
  const counts = {
    lessons: db.value('SELECT COUNT(*) FROM progress WHERE user_id = ? AND completed = 1', u.id),
    exams: db.value('SELECT COUNT(*) FROM exam_sessions WHERE user_id = ? AND is_finished = 1', u.id),
    tasks: db.value('SELECT COUNT(*) FROM submissions WHERE user_id = ?', u.id),
    notes: db.value("SELECT COUNT(*) FROM element_notes WHERE user_id = ? AND body != ''", u.id),
  };
  const notes = db.all(
    `SELECT n.body, n.updated_at, e.id AS element_id, e.title, c.mode FROM element_notes n
     JOIN elements e ON e.id = n.element_id JOIN modules m ON m.id = e.module_id JOIN courses c ON c.id = m.course_id
     WHERE n.user_id = ? ORDER BY n.updated_at DESC LIMIT 6`,
    u.id,
  );
  res.render('profile', { pageTitle: 'Profil', u, counts, notes, errors: {} });
});

router.post('/profile', requireAuth, (req, res) => {
  const full_name = str(req.body.full_name, 150);
  const email = str(req.body.email, 254);
  if (full_name.length < 3) {
    req.flash('error', "To'liq ism kamida 3 belgidan iborat bo'lishi kerak.");
    return res.redirect('/profile');
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    req.flash('error', "Email manzil noto'g'ri.");
    return res.redirect('/profile');
  }
  const phone = str(req.body.phone, 30);
  db.run('UPDATE users SET full_name = ?, email = ?, phone = ? WHERE id = ?', full_name, email, phone, req.user.id);
  req.flash('success', 'Profil yangilandi.');
  res.redirect('/profile');
});

router.post(
  '/profile/password',
  requireAuth,
  rateLimiter({ name: 'pwchange', windowMs: 15 * 60 * 1000, max: 8, key: (req) => `${req.session.userId}` }),
  ah(async (req, res) => {
    const u = db.get('SELECT * FROM users WHERE id = ?', req.user.id);
    const ok = await verifyPassword(String(req.body.current || ''), u.password_hash);
    if (!ok) {
      req.flash('error', "Joriy parol noto'g'ri.");
      return res.redirect('/profile#security');
    }
    const pw = String(req.body.password || '');
    const problem = passwordProblem(pw, u.username);
    if (problem || pw !== String(req.body.password2 || '')) {
      req.flash('error', problem || 'Yangi parollar mos kelmadi.');
      return res.redirect('/profile#security');
    }
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(pw), u.id);
    destroyUserSessions(u.id, req.sessionId);
    audit.log(req, 'password_change', 'users', u.id);
    req.flash('success', "Parol o'zgartirildi. Boshqa qurilmalardagi sessiyalar yopildi.");
    res.redirect('/profile');
  }),
);

/* ---------------- Bildirishnomalar ---------------- */
router.get('/notifications', requireAuth, (req, res) => {
  const total = db.value('SELECT COUNT(*) FROM notifications WHERE user_id = ?', req.user.id);
  const pg = paginate(total, req.query.page, 20);
  const items = db.all(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?',
    req.user.id, pg.perPage, pg.offset,
  );
  res.render('notifications', { pageTitle: 'Bildirishnomalar', items, pg });
});

router.get('/notifications/feed', requireAuth, (req, res) => {
  const items = db.all('SELECT id, title, body, link, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 8', req.user.id);
  res.json({
    unread: db.value('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0', req.user.id),
    items: items.map((n) => ({ ...n, when: fmt.relative(n.created_at) })),
  });
});

router.get('/notifications/:id/open', requireAuth, (req, res) => {
  const n = db.get('SELECT * FROM notifications WHERE id = ? AND user_id = ?', toInt(req.params.id), req.user.id);
  if (!n) return res.redirect('/notifications');
  db.run('UPDATE notifications SET is_read = 1 WHERE id = ?', n.id);
  const link = n.link && n.link.startsWith('/') && !n.link.startsWith('//') ? n.link : '/notifications';
  res.redirect(link);
});

router.post('/notifications/read-all', requireAuth, (req, res) => {
  db.run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', req.user.id);
  if (req.xhr || (req.get('accept') || '').includes('json')) return res.json({ ok: true });
  res.redirect('/notifications');
});

router.post('/notifications/clear', requireAuth, (req, res) => {
  db.run('DELETE FROM notifications WHERE user_id = ? AND is_read = 1', req.user.id);
  req.flash('success', "O'qilgan bildirishnomalar tozalandi.");
  res.redirect('/notifications');
});

/* ---------------- Qidiruv ---------------- */
router.get('/search', requireStudent, (req, res) => {
  const q = str(req.query.q, 100);
  const results = { courses: [], elements: [], subjects: [], assignments: [], folders: [] };
  if (q.length >= 2) {
    const like = likeEscape(q);
    const V = (a) => uni.visibility(a, req.user);
    results.courses = db.all(
      `SELECT c.id, c.title, c.mode, c.description FROM courses c WHERE c.is_published = 1 AND ${V('c').sql} AND (c.title LIKE ? ESCAPE '\\' OR c.description LIKE ? ESCAPE '\\') LIMIT 10`,
      ...V('c').params, like, like,
    );
    results.elements = db.all(
      `SELECT e.id, e.title, c.mode, c.title AS course_title FROM elements e JOIN modules m ON m.id = e.module_id
       JOIN courses c ON c.id = m.course_id WHERE c.is_published = 1 AND ${V('c').sql} AND (e.title LIKE ? ESCAPE '\\' OR e.content LIKE ? ESCAPE '\\') LIMIT 15`,
      ...V('c').params, like, like,
    );
    results.subjects = db.all(`SELECT s.id, s.name, s.description FROM subjects s WHERE s.is_active = 1 AND ${V('s').sql} AND s.name LIKE ? ESCAPE '\\' LIMIT 10`, ...V('s').params, like);
    results.assignments = db.all(`SELECT a.id, a.title, a.task_type FROM assignments a WHERE ${V('a').sql} AND (a.title LIKE ? ESCAPE '\\' OR a.description LIKE ? ESCAPE '\\') LIMIT 10`, ...V('a').params, like, like);
    results.folders = db.all(`SELECT f.id, f.name FROM folders f WHERE ${V('f').sql} AND (f.name LIKE ? ESCAPE '\\' OR f.description LIKE ? ESCAPE '\\') LIMIT 10`, ...V('f').params, like, like);
  }
  const count = Object.values(results).reduce((s, a) => s + a.length, 0);
  res.render('search', { pageTitle: 'Qidiruv', q, results, count });
});

/* ---------------- Sertifikat ---------------- */
function certCode() {
  const raw = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `ILMS-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

router.get('/certificate', requireStudent, (req, res) => {
  const m = stats.mastery(req.user.id);
  let cert = db.get('SELECT * FROM certificates WHERE user_id = ? ORDER BY id DESC LIMIT 1', req.user.id);
  const eligible = m.total_mastery >= m.threshold;
  if (eligible) {
    if (!cert) {
      db.run('INSERT INTO certificates (user_id, code, mastery) VALUES (?, ?, ?)', req.user.id, certCode(), m.total_mastery);
      cert = db.get('SELECT * FROM certificates WHERE user_id = ? ORDER BY id DESC LIMIT 1', req.user.id);
    } else if (m.total_mastery > cert.mastery) {
      db.run("UPDATE certificates SET mastery = ?, issued_at = datetime('now') WHERE id = ?", m.total_mastery, cert.id);
      cert = db.get('SELECT * FROM certificates WHERE id = ?', cert.id);
    }
  }
  const verifyUrl = cert ? `${req.protocol}://${req.get('host')}/verify/${cert.code}` : null;
  res.render('certificate', { pageTitle: 'Sertifikat', m, cert, eligible, verifyUrl, bare: !!(eligible && cert) });
});

router.get('/verify', (req, res) => {
  const code = str(req.query.code, 40).toUpperCase();
  if (code) return res.redirect(`/verify/${encodeURIComponent(code)}`);
  res.render('verify', { pageTitle: 'Sertifikatni tekshirish', cert: null, code: '', searched: false, bare: true });
});

router.get('/verify/:code', (req, res) => {
  const code = str(req.params.code, 40).toUpperCase();
  const cert = db.get(
    `SELECT c.*, u.full_name, u.username FROM certificates c JOIN users u ON u.id = c.user_id WHERE c.code = ?`,
    code,
  );
  res.status(cert ? 200 : 404).render('verify', { pageTitle: 'Sertifikatni tekshirish', cert, code, searched: true, bare: true });
});

/* ---------------- Word (DOCX) eksport ---------------- */
router.get(
  '/export/docx',
  requireAuth,
  ah(async (req, res) => {
    const targetId = req.user.isStaff && req.query.user ? toInt(req.query.user) : req.user.id;
    const target = db.get('SELECT * FROM users WHERE id = ?', targetId);
    if (!target) throw notFound();
    if (req.user.isStaff && !req.query.user) return res.redirect(req.user.isAdmin ? '/admin' : '/teacher');
    if (target.id !== req.user.id && !canViewStudent(req.user, target)) throw forbidden();
    const m = stats.mastery(target.id);
    const exams = db.all(
      `SELECT s.*, sub.name AS subject_name FROM exam_sessions s JOIN subjects sub ON sub.id = s.subject_id
       WHERE s.user_id = ? AND s.is_finished = 1 ORDER BY s.finished_at DESC LIMIT 15`,
      target.id,
    );
    const subs = db.all(
      `SELECT s.*, a.title FROM submissions s JOIN assignments a ON a.id = s.assignment_id
       WHERE s.user_id = ? ORDER BY s.submitted_at DESC LIMIT 15`,
      target.id,
    );
    const buf = await require('../services/report').buildDocx({ user: target, m, exams, subs, siteName: settings.get('site_name', 'ILMS') });
    const safe = (target.username || 'talaba').replace(/[^\w.-]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="Natijalar_${safe}.docx"`);
    res.send(buf);
  }),
);

/* ---------------- Fayllarni himoyalangan yuklab olish ---------------- */
router.get('/files/:id', requireAuth, (req, res, next) => {
  const u = db.get('SELECT * FROM uploads WHERE id = ?', toInt(req.params.id));
  if (!u) return next(notFound('Fayl topilmadi'));
  // Kirish huquqi faylga biriktirilgan yozuv bo'yicha tekshiriladi (IDOR himoyasi); topilmasa — 404 (fayl borligini oshkor qilmaymiz)
  if (!require('../lib/fileAccess').canAccess(req.user, u)) return next(notFound('Fayl topilmadi'));
  const abs = path.resolve(config.UPLOAD_DIR, u.path);
  if (!abs.startsWith(config.UPLOAD_DIR + path.sep) || !fs.existsSync(abs)) return next(notFound('Fayl diskda topilmadi'));
  const inlineOk = /^(image\/(png|jpeg|gif|webp)|application\/pdf|video\/(mp4|webm)|audio\/mpeg)$/.test(u.mime);
  const inline = inlineOk && req.query.inline === '1';
  res.setHeader('Content-Type', inlineOk ? u.mime : 'application/octet-stream');
  res.setHeader('Content-Length', fs.statSync(abs).size);
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.setHeader('Cache-Control', 'private, max-age=3600');
  const encoded = encodeURIComponent(u.original_name);
  const ascii = u.original_name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encoded}`);
  fs.createReadStream(abs).on('error', next).pipe(res);
});

/* ---------------- Chatbot API ---------------- */
const chatLimiter = rateLimiter({ name: 'chat', store: 'memory', windowMs: 60 * 1000, max: 30, message: "Juda tez yozyapsiz — bir daqiqa kuting." });
router.post('/api/chatbot', chatLimiter, (req, res) => {
  const message = str(req.body && req.body.message, 500);
  if (!message) return res.status(400).json({ error: "Xabar bo'sh" });
  res.json(chatbot.reply(message));
});
router.get('/api/chatbot/suggestions', (req, res) => res.json({ suggestions: chatbot.suggestions() }));

module.exports = router;
module.exports.MODES = MODES;
