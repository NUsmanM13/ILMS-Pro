'use strict';
/**
 * Kontent tuzilmasi: Fan (kurs) → Dars (modules) → Reja (lesson_plans) → O'quv element (elements).
 * Uch o'qitish rejimi:
 *  - elementar: qat'iymas (fuzzy) baholash — har bir element testi 0…1 oralig'ida baholanadi
 *               (5 ta savol × 0.2), element μ ≥ fuzzy_pass bo'lsa o'zlashtirilgan; reja, dars va fan
 *               baholari Mamdani xulosasi bilan hisoblanadi (src/services/fuzzy.js). Tartib erkin.
 *  - adaptive : har bir dars uch darajada (1 — oddiy, 2 — o'rtacha, 3 — murakkab). Daraja testidan
 *               adaptive_level_pass % dan ortiq to'g'ri javob — keyingi daraja, 3-darajadan so'ng keyingi dars.
 *  - neural   : elementlar majburiy (1) yoki qo'shimcha (0). Majburiy tayanch element o'zlashtirilmaguncha
 *               unga bog'liq elementlar yopiq. BKT + unutish + neyron tarmoq tavsiyalari (src/services/neuro.js).
 */
const db = require('../db');
const { likeEscape } = require('../lib/util');
const uni = require('./university');
const settings = require('./settings');
const C = require('./content');
const fuzzy = require('./fuzzy');

const LEVELS = { 1: 'Oddiy', 2: "O'rtacha", 3: 'Murakkab' };
function thresholds() {
  const f = (k, d) => { const v = parseFloat(settings.get(k)); return Number.isFinite(v) ? v : d; };
  return { fuzzy: f('fuzzy_pass', 0.6), adaptive: f('adaptive_level_pass', 60) / 100, neural: f('neural_mastery', 0.8) };
}
function passMark(mode) {
  const t = thresholds();
  return mode === 'elementar' ? t.fuzzy : mode === 'adaptive' ? t.adaptive : t.neural;
}

const MODES = {
  elementar: {
    key: 'elementar',
    name: 'Elementar',
    title: 'Elementar kurslar',
    tagline: "Qat'iymas (fuzzy) baholash: har bir o'quv element 0 dan 1 gacha baholanadi, reja, dars va fan bahosi fuzzy qoidalar bilan hisoblanadi",
    icon: 'layers',
    color: 'sky',
    gradient: 'from-sky-500 to-indigo-500',
    textCls: 'text-sky-600 dark:text-sky-400',
    softCls: 'bg-sky-50 text-sky-700 ring-1 ring-sky-100 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/20',
    dotCls: 'bg-sky-500',
    glowCls: 'shadow-sky-500/30',
    unit: 'Kurs',
  },
  adaptive: {
    key: 'adaptive',
    name: 'Adaptiv',
    title: 'Adaptive kurslar',
    tagline: "Har bir dars uch darajada — oddiy, o'rtacha, murakkab: daraja testidan o'tgach keyingi darajaga o'tasiz",
    icon: 'route',
    color: 'emerald',
    gradient: 'from-emerald-500 to-teal-500',
    textCls: 'text-emerald-600 dark:text-emerald-400',
    softCls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/20',
    dotCls: 'bg-emerald-500',
    glowCls: 'shadow-emerald-500/30',
    unit: 'Kurs',
  },
  neural: {
    key: 'neural',
    name: 'Neyrotarmoq',
    title: "Neyrotarmoq kurslari",
    tagline: "Majburiy (1) o'quv elementlarini o'zlashtirmasdan keyingisiga o'tilmaydi; bilim modeli va neyron tarmoq shaxsiy yo'lni tavsiya qiladi",
    icon: 'hub',
    color: 'violet',
    gradient: 'from-violet-500 to-fuchsia-500',
    textCls: 'text-violet-600 dark:text-violet-400',
    softCls: 'bg-violet-50 text-violet-700 ring-1 ring-violet-100 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/20',
    dotCls: 'bg-violet-500',
    glowCls: 'shadow-violet-500/30',
    unit: "Yo'l",
  },
};

function isMode(m) {
  return Object.prototype.hasOwnProperty.call(MODES, m);
}

function coursePercent(c, mode) {
  if (mode === 'neural') return c.essential_count ? Math.floor((c.done_essential / c.essential_count) * 100) : 0;
  return c.elements_count ? Math.floor((c.done_count / c.elements_count) * 100) : 0;
}

/** Kurslar ro'yxati — barcha statistikalar bitta so'rovda (N+1 yo'q) */
function listCourses(mode, userId, { search = '', includeDrafts = false, user = null } = {}) {
  const params = [userId, userId, mode];
  let where = 'c.mode = ?';
  if (!includeDrafts) where += ' AND c.is_published = 1';
  if (user) {
    const v = uni.visibility('c', user);
    where += ` AND ${v.sql}`;
    params.push(...v.params);
  }
  if (search) {
    where += " AND (c.title LIKE ? ESCAPE '\\' OR c.description LIKE ? ESCAPE '\\')";
    params.push(likeEscape(search), likeEscape(search));
  }
  const rows = db.all(
    `WITH el AS (
       SELECT e.id, e.is_essential, e.duration_min, m.course_id FROM elements e JOIN modules m ON m.id = e.module_id
     ),
     agg AS (
       SELECT el.course_id,
              COUNT(*) AS elements_count,
              SUM(el.is_essential) AS essential_count,
              SUM(el.duration_min) AS total_minutes,
              SUM(CASE WHEN p.completed = 1 THEN 1 ELSE 0 END) AS done_count,
              SUM(CASE WHEN p.completed = 1 AND el.is_essential = 1 THEN 1 ELSE 0 END) AS done_essential
       FROM el LEFT JOIN progress p ON p.element_id = el.id AND p.user_id = ?
       GROUP BY el.course_id
     ),
     mods AS (SELECT course_id, COUNT(*) AS modules_count FROM modules GROUP BY course_id),
     learners AS (
       SELECT el.course_id, COUNT(DISTINCT p.user_id) AS learners
       FROM progress p JOIN el ON el.id = p.element_id WHERE p.completed = 1 AND p.user_id != ?
       GROUP BY el.course_id
     )
     SELECT c.*, IFNULL(mods.modules_count, 0) AS modules_count,
            IFNULL(agg.elements_count, 0) AS elements_count, IFNULL(agg.essential_count, 0) AS essential_count,
            IFNULL(agg.total_minutes, 0) AS total_minutes, IFNULL(agg.done_count, 0) AS done_count,
            IFNULL(agg.done_essential, 0) AS done_essential, IFNULL(learners.learners, 0) AS learners,
            d.name AS discipline_name, COALESCE(NULLIF(ow.full_name, ''), ow.username) AS owner_name
     FROM courses c
     LEFT JOIN disciplines d ON d.id = c.discipline_id
     LEFT JOIN users ow ON ow.id = c.owner_id
     LEFT JOIN agg ON agg.course_id = c.id
     LEFT JOIN mods ON mods.course_id = c.id
     LEFT JOIN learners ON learners.course_id = c.id
     WHERE ${where}
     ORDER BY c.created_at DESC, c.id DESC`,
    ...params,
  );
  for (const c of rows) {
    c.percent = coursePercent(c, mode);
    c.status = c.percent >= 100 ? 'done' : c.done_count > 0 ? 'progress' : 'new';
  }
  return rows;
}

/**
 * Kursning to'liq daraxti: darslar → rejalar → elementlar (+ progress, ball, qulf holati, tartib indeksi)
 */
function courseTree(course, userId) {
  const modules = db.all('SELECT * FROM modules WHERE course_id = ? ORDER BY sort_order, id', course.id);
  const plans = db.all('SELECT lp.* FROM lesson_plans lp JOIN modules m ON m.id = lp.module_id WHERE m.course_id = ? ORDER BY lp.sort_order, lp.id', course.id);
  const elements = db.all(
    `SELECT e.id, e.module_id, e.plan_id, e.title, e.is_essential, e.duration_min, e.sort_order, e.video_url, e.level,
            IFNULL(p.completed, 0) AS completed, IFNULL(p.attempts, 0) AS attempts, p.completed_at, p.score, p.last_score,
            (SELECT COUNT(*) FROM element_questions q WHERE q.element_id = e.id) AS question_count
     FROM elements e
     JOIN modules m ON m.id = e.module_id
     LEFT JOIN lesson_plans lp ON lp.id = e.plan_id
     LEFT JOIN progress p ON p.element_id = e.id AND p.user_id = ?
     WHERE m.course_id = ?
     ORDER BY m.sort_order, m.id, COALESCE(lp.sort_order, -1), COALESCE(lp.id, 0), e.level, e.sort_order, e.id`,
    userId, course.id,
  );
  const byModule = new Map(modules.map((m) => [m.id, Object.assign(m, { elements: [], plans: [], loose: [] })]));
  const byPlan = new Map();
  for (const p of plans) {
    const m = byModule.get(p.module_id);
    if (!m) continue;
    p.elements = [];
    m.plans.push(p);
    byPlan.set(p.id, p);
  }
  const flat = [];
  for (const e of elements) {
    e.index = flat.length;
    e.completed = !!e.completed;
    flat.push(e);
    const m = byModule.get(e.module_id);
    m.elements.push(e);
    if (e.plan_id && byPlan.has(e.plan_id)) byPlan.get(e.plan_id).elements.push(e);
    else m.loose.push(e);
  }
  const firstIncomplete = flat.findIndex((e) => !e.completed);
  if (course.mode === 'adaptive') {
    // Darajalar va darslar ketma-ket ochiladi
    for (const e of flat) e.locked = !e.completed && firstIncomplete !== -1 && e.index > firstIncomplete;
  } else if (course.mode === 'neural') {
    // Majburiy tayanch elementlar o'zlashtirilmaguncha bog'liq elementlar yopiq
    const neuro = require('./neuro');
    const g = neuro.courseGraph(course.id);
    const byId = new Map(flat.map((e) => [e.id, e]));
    for (const e of flat) {
      const blockers = (g.pre.get(e.id) || []).map((id) => byId.get(id)).filter((p) => p && p.is_essential && !p.completed);
      e.locked = !e.completed && blockers.length > 0;
      e.blockers = blockers.map((p) => ({ id: p.id, title: p.title }));
    }
  } else {
    for (const e of flat) e.locked = false;
  }
  for (const m of modules) {
    m.total = m.elements.length;
    m.done = m.elements.filter((e) => e.completed).length;
    m.essentialTotal = m.elements.filter((e) => e.is_essential).length;
    m.essentialDone = m.elements.filter((e) => e.is_essential && e.completed).length;
    m.percent = m.total ? Math.floor((m.done / m.total) * 100) : 0;
    for (const p of m.plans) {
      p.total = p.elements.length;
      p.done = p.elements.filter((e) => e.completed).length;
    }
  }
  const total = flat.length;
  const done = flat.filter((e) => e.completed).length;
  const essentialTotal = flat.filter((e) => e.is_essential).length;
  const essentialDone = flat.filter((e) => e.is_essential && e.completed).length;
  const percent =
    course.mode === 'neural'
      ? essentialTotal ? Math.floor((essentialDone / essentialTotal) * 100) : 0
      : total ? Math.floor((done / total) * 100) : 0;
  const tree = { modules, flat, total, done, essentialTotal, essentialDone, percent, firstIncomplete };
  if (course.mode === 'elementar') tree.fuzzy = fuzzyReport(tree);
  return tree;
}

/** Fuzzy hisobot: element μ → reja → dars → fan (Mamdani) */
function fuzzyReport(tree) {
  const elScore = (e) => (e.score == null ? (e.completed && !e.question_count ? 1 : null) : e.score);
  const modules = tree.modules.map((m) => {
    const groups = m.plans.filter((p) => p.elements.length).map((p) => ({ id: p.id, title: p.title, values: p.elements.map(elScore) }));
    if (m.loose.length) groups.unshift({ id: 0, title: m.title, values: m.loose.map(elScore) });
    const plans = groups.map((g) => ({ ...g, result: fuzzy.infer(g.values), attempted: g.values.filter((v) => v != null).length }));
    const result = fuzzy.infer(plans.map((p) => p.result.score));
    return { id: m.id, title: m.title, plans, result, attempted: plans.some((p) => p.attempted) };
  });
  const result = fuzzy.infer(modules.map((m) => m.result.score));
  const weak = tree.flat.filter((e) => e.score != null && e.score < passMark('elementar')).sort((a, b) => a.score - b.score).slice(0, 5);
  return { modules, result, grade: fuzzy.grade5(result.score), weak, pass: passMark('elementar') };
}

/** Davom ettirish uchun keyingi element (rejimga mos) */
function continueElement(course, tree) {
  const { flat } = tree;
  if (!flat.length) return null;
  if (course.mode === 'neural') {
    return flat.find((e) => e.is_essential && !e.completed && !e.locked) || flat.find((e) => !e.completed && !e.locked) || flat[0];
  }
  return flat.find((e) => !e.completed && !e.locked) || flat[0];
}

function getCourse(id, mode, includeDrafts) {
  const c = db.get('SELECT * FROM courses WHERE id = ? AND mode = ?', id, mode);
  if (!c || (!c.is_published && !includeDrafts)) return null;
  return c;
}

function getElement(id, mode) {
  return db.get(
    `SELECT e.*, m.title AS module_title, m.course_id, c.mode, c.title AS course_title, c.is_published, lp.title AS plan_title
     FROM elements e JOIN modules m ON m.id = e.module_id JOIN courses c ON c.id = m.course_id LEFT JOIN lesson_plans lp ON lp.id = e.plan_id
     WHERE e.id = ? AND c.mode = ?`,
    id, mode,
  );
}

function questionsFor(elementId) {
  return db.all('SELECT * FROM element_questions WHERE element_id = ? ORDER BY sort_order, id', elementId).map(C.normQuestion);
}

/** Foydalanuvchi elementni bajarganini belgilash (idempotent) */
function markCompleted(userId, elementId) {
  db.run(
    `INSERT INTO progress (user_id, element_id, completed, attempts, completed_at, updated_at)
     VALUES (?, ?, 1, 1, datetime('now'), datetime('now'))
     ON CONFLICT(user_id, element_id) DO UPDATE SET
       completed = 1,
       completed_at = COALESCE(progress.completed_at, datetime('now')),
       updated_at = datetime('now')`,
    userId, elementId,
  );
}

function recordAttempt(userId, elementId) {
  db.run(
    `INSERT INTO progress (user_id, element_id, completed, attempts, updated_at) VALUES (?, ?, 0, 1, datetime('now'))
     ON CONFLICT(user_id, element_id) DO UPDATE SET attempts = progress.attempts + 1, updated_at = datetime('now')`,
    userId, elementId,
  );
}

/**
 * Test javoblarini tekshirish (6 turdagi savol). body — forma maydonlari.
 * Ball μ = to'g'ri / jami. O'tish chegarasi rejimga bog'liq (passMark).
 */
function checkAnswers(userId, element, body, mode) {
  const questions = questionsFor(element.id);
  const results = questions.map((q) => {
    const ans = C.readAnswer(q, body || {});
    return { id: q.id, qtype: q.qtype, answer: ans, correct: C.grade(q, ans), right: C.answerText(q) };
  });
  const correctCount = results.filter((r) => r.correct).length;
  const total = questions.length;
  const score = total ? correctCount / total : 0;
  const passed = total > 0 && score + 1e-9 >= passMark(mode || element.mode);
  db.tx(() => {
    db.run(
      `INSERT INTO progress (user_id, element_id, completed, attempts, score, last_score, completed_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?, CASE WHEN ? = 1 THEN datetime('now') END, datetime('now'))
       ON CONFLICT(user_id, element_id) DO UPDATE SET attempts = progress.attempts + 1,
         completed = MAX(progress.completed, excluded.completed),
         score = MAX(IFNULL(progress.score, 0), excluded.score), last_score = excluded.last_score,
         completed_at = COALESCE(progress.completed_at, excluded.completed_at), updated_at = datetime('now')`,
      userId, element.id, passed ? 1 : 0, score, score, passed ? 1 : 0,
    );
  });
  return { passed, correctCount, total, score, results, pass: passMark(mode || element.mode) };
}

function getNote(userId, elementId) {
  const r = db.get('SELECT body, updated_at FROM element_notes WHERE user_id = ? AND element_id = ?', userId, elementId);
  return r || { body: '', updated_at: null };
}

function saveNote(userId, elementId, body) {
  if (!body) {
    db.run('DELETE FROM element_notes WHERE user_id = ? AND element_id = ?', userId, elementId);
    return;
  }
  db.run(
    `INSERT INTO element_notes (user_id, element_id, body, updated_at) VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(user_id, element_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
    userId, elementId, body,
  );
}

module.exports = {
  LEVELS, thresholds, passMark, fuzzyReport,
  MODES, isMode, listCourses, courseTree, continueElement, getCourse, getElement, questionsFor,
  markCompleted, checkAnswers, getNote, saveNote, coursePercent,
};
