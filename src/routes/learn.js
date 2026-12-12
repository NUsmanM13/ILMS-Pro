'use strict';
const express = require('express');
const db = require('../db');
const { requireAuth, requireStudent } = require('../middleware/auth');
const uni = require('../services/university');
const { notFound, toInt, str } = require('../lib/util');
const L = require('../services/learning');
const { embedUrl } = require('../lib/video');
const { sanitizeHtml } = require('../lib/sanitize');
const neuro = require('../services/neuro');
const C = require('../services/content');
const fuzzy = require('../services/fuzzy');

const router = express.Router();
router.use(requireAuth);

function modeGuard(req, res, next) {
  if (!L.isMode(req.params.mode)) return next(notFound());
  req.mode = req.params.mode;
  res.locals.mode = L.MODES[req.mode];
  next();
}

// Xodimlar kurslarni o'z panelidan boshqaradi; talaba ro'yxat sahifalari ularga ko'rsatilmaydi
function staffToPanel(req, res, next) {
  if (req.user.isStaff) return res.redirect(req.user.isAdmin ? '/admin/r/courses' : '/teacher/r/courses');
  next();
}

/* Uch rejim haqida umumiy sahifa */
router.get('/', staffToPanel, (req, res) => {
  const data = Object.keys(L.MODES).map((k) => {
    const courses = L.listCourses(k, req.user.id, { user: req.user });
    const percent = courses.length ? Math.floor(courses.reduce((s, c) => s + c.percent, 0) / courses.length) : 0;
    return { mode: L.MODES[k], count: courses.length, percent, done: courses.filter((c) => c.percent >= 100).length };
  });
  res.render('learn/index', { pageTitle: "O'quv kurslari", data });
});

router.post('/notes/:elementId', requireStudent, (req, res) => {
  const id = toInt(req.params.elementId);
  if (!db.get('SELECT id FROM elements WHERE id = ?', id)) return res.status(404).json({ error: 'Topilmadi' });
  L.saveNote(req.user.id, id, str(req.body.body, 20000));
  res.json({ ok: true, saved: new Date().toISOString() });
});

router.get('/:mode', modeGuard, staffToPanel, (req, res) => {
  const q = str(req.query.q, 100);
  const status = ['new', 'progress', 'done'].includes(req.query.status) ? req.query.status : '';
  let courses = L.listCourses(req.mode, req.user.id, { search: q, user: req.user });
  const counts = { all: courses.length, new: 0, progress: 0, done: 0 };
  for (const c of courses) counts[c.status]++;
  if (status) courses = courses.filter((c) => c.status === status);
  res.render('learn/list', { pageTitle: L.MODES[req.mode].title, courses, q, status, counts });
});

router.get('/:mode/course/:id', modeGuard, (req, res, next) => {
  const course = L.getCourse(toInt(req.params.id), req.mode, req.user.isStaff);
  if (!course || !uni.canSee(course, req.user)) return next(notFound('Kurs topilmadi'));
  const tree = L.courseTree(course, req.user.id);
  const next_ = L.continueElement(course, tree);
  const analysis = course.mode === 'neural' && !req.user.isStaff ? neuro.analyze(req.user.id, course.id) : null;
  res.render('learn/course', { pageTitle: course.title, course, tree, nextEl: next_, analysis, passMark: L.passMark(course.mode), FUZZY_RULES: fuzzy.RULE_TEXT });
});

router.get('/:mode/course/:id/continue', modeGuard, (req, res, next) => {
  const course = L.getCourse(toInt(req.params.id), req.mode, req.user.isStaff);
  if (!course || !uni.canSee(course, req.user)) return next(notFound('Kurs topilmadi'));
  const tree = L.courseTree(course, req.user.id);
  const el = L.continueElement(course, tree);
  if (!el) {
    req.flash('info', "Bu kursda hali darslar yo'q.");
    return res.redirect(`/learn/${req.mode}/course/${course.id}`);
  }
  res.redirect(`/learn/${req.mode}/element/${el.id}`);
});

function loadElementContext(req) {
  const element = L.getElement(toInt(req.params.id), req.mode);
  if (!element || (!element.is_published && !req.user.isStaff)) return null;
  const course = db.get('SELECT * FROM courses WHERE id = ?', element.course_id);
  if (!uni.canSee(course, req.user)) return null;
  const tree = L.courseTree(course, req.user.id);
  const node = tree.flat.find((e) => e.id === element.id);
  return { element, course, tree, node };
}

router.get('/:mode/element/:id', modeGuard, (req, res, next) => {
  const ctx = loadElementContext(req);
  if (!ctx) return next(notFound('Dars topilmadi'));
  const { element, course, tree, node } = ctx;

  // Qulflangan elementga kirish taqiqlanadi (o'qituvchilar bundan mustasno)
  if (node.locked && !req.user.isStaff) {
    if (course.mode === 'neural') {
      const b = node.blockers || [];
      req.flash('warning', `Bu element yopiq: avval majburiy tayanch element(lar)ni o'zlashtiring — ${b.map((x) => `«${x.title}»`).join(', ')}.`);
      return res.redirect(b.length ? `/learn/${req.mode}/element/${b[0].id}` : `/learn/${req.mode}/course/${course.id}`);
    }
    const allowed = tree.flat[tree.firstIncomplete];
    req.flash('warning', 'Bu daraja hali qulflangan. Avval oldingi darajaning testidan o‘ting.');
    return res.redirect(`/learn/${req.mode}/element/${allowed.id}`);
  }

  const seed = (req.user.id * 7919 + element.id * 104729 + (node.attempts || 0)) >>> 0;
  const questions = L.questionsFor(element.id).map((q) => C.forStudent(q, seed));
  const prev = tree.flat[node.index - 1] || null;
  const nextEl = tree.flat[node.index + 1] || null;
  let recommended = null;
  let neuroNode = null;
  if (course.mode === 'neural' && !req.user.isStaff) {
    const an = neuro.analyze(req.user.id, course.id);
    neuroNode = an.nodes.find((n) => n.id === element.id) || null;
    // Joriy mavzuning o'zi takrorlanishi kerak bo'lsa — birinchi navbatda shu
    const rec = an.recs.find((r) => r.element.id === element.id && r.type === 'review') || an.recs.find((r) => r.element.id !== element.id && r.type !== 'skip');
    if (rec) recommended = { id: rec.element.id, title: rec.element.title, kind: rec.title, reason: rec.reason, review: rec.element.completed };
  }

  let quizResult = null;
  if (req.session.lastQuiz && req.session.lastQuiz.elementId === element.id) quizResult = req.session.lastQuiz;
  delete req.session.lastQuiz;

  const moduleIdx = tree.modules.findIndex((m) => m.id === element.module_id);
  res.render('learn/element', {
    pageTitle: element.title,
    element,
    contentHtml: sanitizeHtml(element.content),
    blocks: C.parseBlocks(element.blocks),
    passMark: L.passMark(course.mode),
    retakeMode: course.mode === 'elementar' && node.completed && req.query.retake === '1' && !req.user.isStaff,
    video: embedUrl(element.video_url),
    course,
    tree,
    node,
    questions,
    prev,
    nextEl,
    recommended,
    neuroNode,
    reviewMode: course.mode === 'neural' && node.completed && req.query.review === '1' && !req.user.isStaff,
    quizResult,
    moduleIdx,
    note: L.getNote(req.user.id, element.id),
    bare: true,
  });
});

router.post('/:mode/element/:id/answer', requireStudent, modeGuard, (req, res, next) => {
  const ctx = loadElementContext(req);
  if (!ctx) return next(notFound('Dars topilmadi'));
  const { element, node } = ctx;
  const url = `/learn/${req.mode}/element/${element.id}`;
  if (node.locked && !req.user.isStaff) return res.redirect(url);
  const isReview = node.completed && ctx.course.mode === 'neural';
  const isRetake = node.completed && ctx.course.mode === 'elementar';
  if (node.completed && !isReview && !isRetake) {
    req.flash('info', 'Bu daraja allaqachon o‘zlashtirilgan.');
    return res.redirect(url);
  }
  const firstAttempt = !node.attempts;
  const r = L.checkAnswers(req.user.id, element, req.body || {}, ctx.course.mode);
  if (!r.total) {
    req.flash('info', "Bu darsda test yo'q.");
    return res.redirect(url);
  }
  neuro.observeQuiz(req.user.id, element, ctx.course.id, r.results, firstAttempt, new Date(), r.passed);
  if (isReview) {
    const st = neuro.analyze(req.user.id, ctx.course.id).nodes.find((n) => n.id === element.id);
    req.flash(r.passed ? 'success' : 'warning', `Takrorlash: ${r.total} tadan ${r.correctCount} ta to'g'ri. Bilish ehtimoli P(L) = ${Math.round((st ? st.pKnow : 0) * 100)}%, xotira barqarorligi ${st && st.stability ? st.stability.toFixed(1) : '—'} kun.`);
    return res.redirect(r.passed ? url : `${url}?review=1#quiz`);
  }
  // Adaptiv: ketma-ket 2 marta o'ta olmasa — pastroq darajani takrorlash tavsiyasi
  let lowerLevel = null;
  if (ctx.course.mode === 'adaptive' && !r.passed && element.level > 1 && node.attempts + 1 >= 2) {
    const low = ctx.tree.flat.find((e) => e.module_id === element.module_id && e.level === element.level - 1);
    if (low) lowerLevel = { id: low.id, title: low.title };
  }
  req.session.lastQuiz = {
    elementId: element.id,
    passed: r.passed,
    correctCount: r.correctCount,
    total: r.total,
    score: r.score,
    fuzzy: ctx.course.mode === 'elementar' ? fuzzy.label(r.score) : null,
    lowerLevel,
    // To'g'ri javoblar faqat o'zlashtirilgandan keyin ko'rsatiladi (aks holda test ma'nosini yo'qotadi)
    results: Object.fromEntries(r.results.map((x) => [x.id, { correct: x.correct, right: r.passed ? x.right : '' }])),
  };
  const sc = ctx.course.mode === 'elementar' ? `μ = ${r.score.toFixed(1)}` : `${Math.round(r.score * 100)}%`;
  if (r.passed) req.flash('success', `Natija: ${r.correctCount}/${r.total} (${sc}) — o'zlashtirildi ✅`);
  else req.flash('error', `Natija: ${r.correctCount}/${r.total} (${sc}). Chegaraga yetmadi — materialni qayta o'qing va yana urinib ko'ring.`);
  res.redirect(`${url}#quiz`);
});

router.post('/:mode/element/:id/complete', requireStudent, modeGuard, (req, res, next) => {
  const ctx = loadElementContext(req);
  if (!ctx) return next(notFound('Dars topilmadi'));
  const { element, node } = ctx;
  const url = `/learn/${req.mode}/element/${element.id}`;
  if (node.locked && !req.user.isStaff) return res.redirect(url);
  if (node.question_count > 0) {
    req.flash('warning', 'Darsni yakunlash uchun testni yeching.');
    return res.redirect(`${url}#quiz`);
  }
  L.markCompleted(req.user.id, element.id);
  neuro.observeComplete(req.user.id, element, ctx.course.id);
  req.flash('success', 'Dars bajarildi deb belgilandi ✅');
  const nextEl = ctx.tree.flat[node.index + 1];
  res.redirect(nextEl ? `/learn/${req.mode}/element/${nextEl.id}` : url);
});

module.exports = router;
