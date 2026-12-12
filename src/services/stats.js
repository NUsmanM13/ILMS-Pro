'use strict';
/**
 * Nazorat ballari va umumiy o'zlashtirish (asl tizim mantig'i saqlangan, yagona formula):
 *   Oraliq nazorat = Elementar / Adaptive / Neyrotarmoq (tayanch) progress foizlarining eng yuqorisi
 *   Joriy nazorat  = baholangan amaliy topshiriqlar o'rtacha bahosi (0–100)
 *   Yakuniy nazorat = tugatilgan test sessiyalari o'rtacha natijasi (0–100 %)
 *   Umumiy = ((Oraliq + Joriy) / 2) * (1 - w) + Yakuniy * w,  w = final_weight (standart 50%)
 * Avval dashboard, sertifikat va Word eksportida uch xil formula bor edi — endi hammasi shu funksiyadan.
 */
const db = require('../db');
const settings = require('./settings');
const { localDayKey } = require('../lib/format');

/**
 * Har bir talaba uchun jami elementlar soni — faqat unga ko'rinadigan (guruhiga biriktirilgan
 * fanlar yoki umumiy) nashr qilingan kurslar bo'yicha.
 */
function totalsForGroup(groupId) {
  const t = { elementar: 0, adaptive: 0, neural: 0 };
  for (const r of db.all(
    `SELECT c.mode, COUNT(*) AS total, SUM(e.is_essential) AS essential
     FROM elements e JOIN modules m ON m.id = e.module_id JOIN courses c ON c.id = m.course_id
     WHERE c.is_published = 1
       AND (c.discipline_id IS NULL OR c.discipline_id IN (SELECT discipline_id FROM teaching_loads WHERE group_id = ?))
     GROUP BY c.mode`,
    groupId || 0,
  )) {
    t[r.mode] = r.mode === 'neural' ? r.essential || 0 : r.total || 0;
  }
  return t;
}

function totals() {
  const t = { elementar: 0, adaptive: 0, neural: 0 };
  for (const r of db.all(
    `SELECT c.mode, COUNT(*) AS total, SUM(e.is_essential) AS essential
     FROM elements e JOIN modules m ON m.id = e.module_id JOIN courses c ON c.id = m.course_id
     WHERE c.is_published = 1 GROUP BY c.mode`,
  )) t[r.mode] = r.mode === 'neural' ? r.essential || 0 : r.total || 0;
  return t;
}

const VISIBLE_COURSE = `(c.discipline_id IS NULL OR c.discipline_id IN (SELECT discipline_id FROM teaching_loads WHERE group_id = u.group_id))`;

function pct(done, total) {
  return total > 0 ? Math.floor((done / total) * 100) : 0;
}

function combine(o, j, y) {
  const w = Math.min(100, Math.max(0, settings.int('final_weight', 50))) / 100;
  return Math.floor(((o + j) / 2) * (1 - w) + y * w);
}

/** Bitta foydalanuvchi uchun to'liq ko'rsatkichlar */
function mastery(userId) {
  const gu = db.get('SELECT group_id FROM users WHERE id = ?', userId) || {};
  const t = totalsForGroup(gu.group_id);
  const done = { elementar: 0, adaptive: 0, neural: 0 };
  for (const r of db.all(
    `SELECT c.mode, COUNT(*) AS done, SUM(e.is_essential) AS essential_done
     FROM progress p JOIN users u ON u.id = p.user_id JOIN elements e ON e.id = p.element_id JOIN modules m ON m.id = e.module_id
     JOIN courses c ON c.id = m.course_id
     WHERE p.user_id = ? AND p.completed = 1 AND c.is_published = 1 AND ${VISIBLE_COURSE}
     GROUP BY c.mode`,
    userId,
  )) {
    done[r.mode] = r.mode === 'neural' ? r.essential_done || 0 : r.done || 0;
  }
  const e = pct(done.elementar, t.elementar);
  const a = pct(done.adaptive, t.adaptive);
  const n = pct(done.neural, t.neural);
  const oraliq = Math.max(e, a, n);

  const pr = db.get(
    'SELECT AVG(grade) AS avg, COUNT(*) AS cnt FROM submissions WHERE user_id = ? AND is_graded = 1 AND grade IS NOT NULL',
    userId,
  );
  const ex = db.get('SELECT AVG(score) AS avg, COUNT(*) AS cnt FROM exam_sessions WHERE user_id = ? AND is_finished = 1', userId);
  const joriy = pr.avg || 0;
  const yakuniy = ex.avg || 0;
  const total = combine(oraliq, joriy, yakuniy);
  return {
    e_percent: e, a_percent: a, n_percent: n,
    e_done: done.elementar, e_total: t.elementar,
    a_done: done.adaptive, a_total: t.adaptive,
    n_done: done.neural, n_total: t.neural,
    oraliq_ball: Math.floor(oraliq),
    joriy_ball: Math.floor(joriy),
    yakuniy_ball: Math.floor(yakuniy),
    graded_count: pr.cnt,
    exam_count: ex.cnt,
    total_mastery: total,
    threshold: settings.int('certificate_threshold', 60),
    final_weight: settings.int('final_weight', 50),
  };
}

/** Barcha talabalar uchun (reyting) — guruhlangan so'rovlar bilan, N+1 siz */
function masteryAll({ role = 'student' } = {}) {
  const users = db.all(
    'SELECT id, username, full_name, group_name, group_id, created_at FROM users WHERE role = ? AND is_active = 1',
    role,
  );
  const groupTotals = new Map();
  const totalsOf = (gid) => {
    if (!groupTotals.has(gid)) groupTotals.set(gid, totalsForGroup(gid));
    return groupTotals.get(gid);
  };
  const prog = new Map();
  for (const r of db.all(
    `SELECT p.user_id, c.mode, COUNT(*) AS done, SUM(e.is_essential) AS essential_done
     FROM progress p JOIN users u ON u.id = p.user_id JOIN elements e ON e.id = p.element_id JOIN modules m ON m.id = e.module_id
     JOIN courses c ON c.id = m.course_id
     WHERE p.completed = 1 AND c.is_published = 1 AND ${VISIBLE_COURSE}
     GROUP BY p.user_id, c.mode`,
  )) {
    if (!prog.has(r.user_id)) prog.set(r.user_id, {});
    prog.get(r.user_id)[r.mode] = r.mode === 'neural' ? r.essential_done || 0 : r.done || 0;
  }
  const grades = new Map(
    db.all('SELECT user_id, AVG(grade) AS avg FROM submissions WHERE is_graded = 1 AND grade IS NOT NULL GROUP BY user_id')
      .map((r) => [r.user_id, r.avg]),
  );
  const exams = new Map(
    db.all('SELECT user_id, AVG(score) AS avg, COUNT(*) AS cnt FROM exam_sessions WHERE is_finished = 1 GROUP BY user_id')
      .map((r) => [r.user_id, r]),
  );
  const out = users.map((u) => {
    const t = totalsOf(u.group_id);
    const p = prog.get(u.id) || {};
    const e = pct(p.elementar || 0, t.elementar);
    const a = pct(p.adaptive || 0, t.adaptive);
    const n = pct(p.neural || 0, t.neural);
    const o = Math.max(e, a, n);
    const j = grades.get(u.id) || 0;
    const y = (exams.get(u.id) || {}).avg || 0;
    return {
      ...u,
      e_percent: e, a_percent: a, n_percent: n,
      oraliq: Math.floor(o), joriy: Math.floor(j), yakuniy: Math.floor(y),
      exams: (exams.get(u.id) || {}).cnt || 0,
      total: combine(o, j, y),
    };
  });
  out.sort((x, y) => y.total - x.total || y.yakuniy - x.yakuniy || x.username.localeCompare(y.username));
  out.forEach((r, i) => (r.rank = i + 1));
  return out;
}

/** So'nggi N kunlik faollik (bajarilgan darslar, testlar, topshiriqlar) */
function activity(userId, days = 14) {
  const since = db.toSqlDate(new Date(Date.now() - (days + 1) * 86400000));
  const rows = [
    ...db.all("SELECT completed_at AS t, 'lesson' AS k FROM progress WHERE user_id = ? AND completed = 1 AND completed_at >= ?", userId, since),
    ...db.all("SELECT finished_at AS t, 'exam' AS k FROM exam_sessions WHERE user_id = ? AND is_finished = 1 AND finished_at >= ?", userId, since),
    ...db.all("SELECT submitted_at AS t, 'task' AS k FROM submissions WHERE user_id = ? AND submitted_at >= ?", userId, since),
  ];
  const map = new Map();
  const list = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = localDayKey(d);
    const item = { key, day: key.slice(8), lesson: 0, exam: 0, task: 0, total: 0 };
    map.set(key, item);
    list.push(item);
  }
  for (const r of rows) {
    const d = new Date(String(r.t).replace(' ', 'T') + 'Z');
    const item = map.get(localDayKey(d));
    if (item) {
      item[r.k]++;
      item.total++;
    }
  }
  // Uzluksiz faollik (streak)
  let streak = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].total > 0) streak++;
    else if (i === list.length - 1) continue; // bugun hali faollik bo'lmasa, streak uzilmaydi
    else break;
  }
  const max = Math.max(1, ...list.map((x) => x.total));
  return { days: list, max, streak, sum: list.reduce((s, x) => s + x.total, 0) };
}

/** Platforma bo'yicha umumiy ko'rsatkichlar (admin va bosh sahifa) */
function platform() {
  return {
    students: db.value("SELECT COUNT(*) FROM users WHERE role = 'student' AND is_active = 1"),
    teachers: db.value("SELECT COUNT(*) FROM users WHERE role IN ('teacher','admin') AND is_active = 1"),
    courses: db.value('SELECT COUNT(*) FROM courses WHERE is_published = 1'),
    elements: db.value('SELECT COUNT(*) FROM elements e JOIN modules m ON m.id = e.module_id JOIN courses c ON c.id = m.course_id WHERE c.is_published = 1'),
    questions: db.value('SELECT COUNT(*) FROM questions'),
    subjects: db.value('SELECT COUNT(*) FROM subjects WHERE is_active = 1'),
    exams: db.value('SELECT COUNT(*) FROM exam_sessions WHERE is_finished = 1'),
    assignments: db.value('SELECT COUNT(*) FROM assignments'),
    pending: db.value('SELECT COUNT(*) FROM submissions WHERE is_graded = 0'),
    certificates: db.value('SELECT COUNT(*) FROM certificates'),
    materials: db.value('SELECT COUNT(*) FROM materials'),
  };
}

module.exports = { mastery, masteryAll, activity, platform, totals, totalsForGroup };
