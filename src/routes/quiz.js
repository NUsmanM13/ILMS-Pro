'use strict';
const express = require('express');
const db = require('../db');
const { requireStudent } = require('../middleware/auth');
const uni = require('../services/university');
const { notFound, toInt, str, paginate } = require('../lib/util');
const exam = require('../services/exam');

const router = express.Router();
router.use(requireStudent);

/** Imtihon oynasi holati: ochiq / hali ochilmagan / yopilgan / urinishlar tugagan */
function availability(subject, userId) {
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const used = db.value('SELECT COUNT(*) FROM exam_sessions WHERE user_id = ? AND subject_id = ?', userId, subject.id);
  if (subject.opens_at && now < subject.opens_at) return { ok: false, state: 'soon', label: 'Hali ochilmagan', used };
  if (subject.closes_at && now > subject.closes_at) return { ok: false, state: 'closed', label: 'Yopilgan', used };
  if (subject.max_attempts && used >= subject.max_attempts) return { ok: false, state: 'limit', label: 'Urinishlar tugagan', used };
  return { ok: true, state: 'open', label: 'Ochiq', used, left: subject.max_attempts ? subject.max_attempts - used : null };
}

router.get('/', (req, res) => {
  const uid = req.user.id;
  const subjects = db.all(
    `SELECT s.*,
       (SELECT COUNT(*) FROM questions q WHERE q.subject_id = s.id) AS q_count,
       (SELECT COUNT(*) FROM questions q WHERE q.subject_id = s.id AND q.level = 3) AS l3,
       (SELECT COUNT(*) FROM questions q WHERE q.subject_id = s.id AND q.level = 4) AS l4,
       (SELECT COUNT(*) FROM questions q WHERE q.subject_id = s.id AND q.level = 5) AS l5,
       (SELECT MAX(score) FROM exam_sessions e WHERE e.subject_id = s.id AND e.user_id = ? AND e.is_finished = 1) AS best,
       (SELECT COUNT(*) FROM exam_sessions e WHERE e.subject_id = s.id AND e.user_id = ? AND e.is_finished = 1) AS attempts
     FROM subjects s WHERE s.is_active = 1 AND ${uni.visibility('s', req.user).sql} ORDER BY s.name`,
    uid, uid, ...uni.visibility('s', req.user).params,
  );
  for (const s of subjects) s.avail = availability(s, uid);
  const results = db.all(
    `SELECT e.*, s.name AS subject_name FROM exam_sessions e JOIN subjects s ON s.id = e.subject_id
     WHERE e.user_id = ? AND e.is_finished = 1 ORDER BY e.finished_at DESC LIMIT 6`,
    uid,
  );
  const unfinished = db.all(
    `SELECT e.*, s.name AS subject_name,
       (SELECT COUNT(*) FROM exam_answers a WHERE a.session_id = e.id AND a.answered_at IS NOT NULL) AS answered
     FROM exam_sessions e JOIN subjects s ON s.id = e.subject_id
     WHERE e.user_id = ? AND e.is_finished = 0 ORDER BY e.id DESC`,
    uid,
  );
  const agg = db.get(
    'SELECT COUNT(*) AS total, AVG(score) AS avg, MAX(score) AS best FROM exam_sessions WHERE user_id = ? AND is_finished = 1',
    uid,
  );
  res.render('quiz/index', {
    pageTitle: 'Test markazi',
    subjects, results, unfinished,
    totalExams: agg.total, avgScore: Math.round((agg.avg || 0) * 10) / 10, bestScore: Math.round(agg.best || 0),
    TYPES: exam.TYPES,
  });
});

router.get('/history', (req, res) => {
  const total = db.value('SELECT COUNT(*) FROM exam_sessions WHERE user_id = ? AND is_finished = 1', req.user.id);
  const pg = paginate(total, req.query.page, 15);
  const items = db.all(
    `SELECT e.*, s.name AS subject_name FROM exam_sessions e JOIN subjects s ON s.id = e.subject_id
     WHERE e.user_id = ? AND e.is_finished = 1 ORDER BY e.finished_at DESC LIMIT ? OFFSET ?`,
    req.user.id, pg.perPage, pg.offset,
  );
  res.render('quiz/history', { pageTitle: 'Test tarixi', items, pg, TYPES: exam.TYPES });
});

router.get('/subject/:id', (req, res, next) => {
  const subject = db.get('SELECT * FROM subjects WHERE id = ? AND is_active = 1', toInt(req.params.id));
  if (!subject || !uni.canSee(subject, req.user)) return next(notFound('Fan topilmadi'));
  const avail = availability(subject, req.user.id);
  const levels = db.all('SELECT level, COUNT(*) AS n FROM questions WHERE subject_id = ? GROUP BY level', subject.id);
  const qCount = levels.reduce((s, l) => s + l.n, 0);
  const history = db.all(
    'SELECT * FROM exam_sessions WHERE user_id = ? AND subject_id = ? AND is_finished = 1 ORDER BY finished_at DESC LIMIT 10',
    req.user.id, subject.id,
  );
  res.render('quiz/subject', {
    pageTitle: subject.name, subject, levels, qCount, history, avail,
    leaders: exam.leaderboard(subject.id), TYPES: exam.TYPES,
    planned: Math.min(subject.question_count || 25, qCount),
  });
});

router.post('/start', (req, res, next) => {
  const subject = db.get('SELECT * FROM subjects WHERE id = ? AND is_active = 1', toInt(req.body.subject_id));
  if (!subject || !uni.canSee(subject, req.user)) return next(notFound('Fan topilmadi'));
  const type = str(req.body.exam_type, 20);
  const unfinished = db.get('SELECT id FROM exam_sessions WHERE user_id = ? AND subject_id = ? AND exam_type = ? AND is_finished = 0', req.user.id, subject.id, type);
  const avail = availability(subject, req.user.id);
  if (!unfinished && !avail.ok) {
    req.flash('warning', `Imtihon mavjud emas: ${avail.label.toLowerCase()}.`);
    return res.redirect(`/quiz/subject/${subject.id}`);
  }
  if (!exam.TYPES[type]) {
    req.flash('error', "Noto'g'ri test turi tanlandi.");
    return res.redirect(`/quiz/subject/${subject.id}`);
  }
  try {
    const r = exam.start(req.user.id, subject, type);
    if (r.resumed) req.flash('info', 'Tugallanmagan imtihoningiz davom ettirilmoqda.');
    res.redirect(`/quiz/session/${r.id}`);
  } catch (e) {
    if (e.status === 400) {
      req.flash('error', e.message);
      return res.redirect(`/quiz/subject/${subject.id}`);
    }
    next(e);
  }
});

router.get('/session/:id', (req, res, next) => {
  const s = exam.getSession(toInt(req.params.id), req.user.id);
  if (!s) return next(notFound('Imtihon topilmadi'));
  if (s.is_finished) return res.redirect(`/quiz/session/${s.id}/result`);
  const cur = exam.current(s);
  if (!cur) return res.redirect(`/quiz/session/${s.id}/result`);
  const q = cur.question;
  res.render('quiz/take', {
    pageTitle: `${s.subject_name} — test`,
    s,
    cur,
    q: { id: q.id, text: q.text, level: q.level, coefficient: q.coefficient, options: [q.option1, q.option2, q.option3, q.option4] },
    remaining: exam.remainingSeconds(s),
    TYPES: exam.TYPES,
    proctor: db.get('SELECT proctoring, snapshot_sec FROM subjects WHERE id = ?', s.subject_id) || {},
    bare: true,
  });
});

router.post('/session/:id/answer', (req, res, next) => {
  const s = exam.getSession(toInt(req.params.id), req.user.id);
  if (!s) return next(notFound('Imtihon topilmadi'));
  // Proktoring: kamera o'chirilgan bo'lsa (yangi surat kelmayapti) — javob qabul qilinmaydi
  const sub = db.get('SELECT proctoring, snapshot_sec FROM subjects WHERE id = ?', s.subject_id);
  if (sub && sub.proctoring && !s.is_finished) {
    const startedMs = new Date(String(s.started_at).replace(' ', 'T') + 'Z').getTime();
    const grace = Date.now() - startedMs < 60000;
    if (!grace && !require('./academic').cameraAlive(s.id, sub.snapshot_sec || 60)) {
      db.run("INSERT INTO exam_events (session_id, kind, details) VALUES (?, 'camera_denied', 'javob rad etildi')", s.id);
      req.flash('error', "Kamera ishlamayapti — proktoringli imtihonda javob faqat kamera yoqilganda qabul qilinadi. Kameraga ruxsat bering va sahifani yangilang.");
      return res.redirect(`/quiz/session/${s.id}`);
    }
  }
  const r = exam.answer(s, toInt(req.body.position), req.body.option);
  if (r.invalid) req.flash('warning', 'Iltimos, javob variantlaridan birini tanlang.');
  if (r.expired) req.flash('warning', 'Vaqt tugadi — imtihon avtomatik yakunlandi.');
  if (r.finished) return res.redirect(`/quiz/session/${s.id}/result`);
  res.redirect(`/quiz/session/${s.id}`);
});

/** Imtihon paytida boshqa oynaga o'tishni qayd etish (o'qituvchiga ko'rsatiladi) */
router.post('/session/:id/blur', (req, res) => {
  const s = exam.getSession(toInt(req.params.id), req.user.id);
  if (s && !s.is_finished) db.run('UPDATE exam_sessions SET focus_lost = focus_lost + 1 WHERE id = ?', s.id);
  res.json({ ok: true });
});

router.post('/session/:id/finish', (req, res, next) => {
  const s = exam.getSession(toInt(req.params.id), req.user.id);
  if (!s) return next(notFound('Imtihon topilmadi'));
  exam.finish(s);
  res.redirect(`/quiz/session/${s.id}/result`);
});

router.get('/session/:id/result', (req, res, next) => {
  let s = exam.getSession(toInt(req.params.id), req.user.id);
  if (!s) return next(notFound('Imtihon topilmadi'));
  if (!s.is_finished) {
    if (!exam.isExpired(s)) return res.redirect(`/quiz/session/${s.id}`);
    exam.finish(s);
    s = exam.getSession(s.id, req.user.id);
  }
  const review = exam.review(s.id);
  const byLevel = {};
  for (const r of review) {
    byLevel[r.level] = byLevel[r.level] || { total: 0, correct: 0 };
    byLevel[r.level].total++;
    if (r.is_correct) byLevel[r.level].correct++;
  }
  const durationSec = s.finished_at
    ? Math.max(0, Math.round((new Date(s.finished_at.replace(' ', 'T') + 'Z') - new Date(s.started_at.replace(' ', 'T') + 'Z')) / 1000))
    : 0;
  res.render('quiz/result', { pageTitle: 'Natija', s, review, byLevel, durationSec, TYPES: exam.TYPES });
});

module.exports = router;
