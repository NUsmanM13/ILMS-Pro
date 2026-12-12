'use strict';
/**
 * Universitet o'quv jarayoni: semestr, dars jadvali, davomat, qaydnoma (JN/ON/YN), ko'rinish huquqlari.
 */
const db = require('../db');
const settings = require('./settings');
const { localDayKey } = require('../lib/format');

const WEEKDAYS = { 1: 'Dushanba', 2: 'Seshanba', 3: 'Chorshanba', 4: 'Payshanba', 5: 'Juma', 6: 'Shanba' };
const WEEKDAYS_SHORT = { 1: 'Du', 2: 'Se', 3: 'Chor', 4: 'Pay', 5: 'Ju', 6: 'Sha' };
const LESSON_TYPES = { lecture: "Ma'ruza", practice: 'Amaliy', seminar: 'Seminar', lab: 'Laboratoriya' };
const LESSON_COLORS = {
  lecture: 'bg-brand-50 text-brand-800 ring-brand-200',
  practice: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  seminar: 'bg-amber-50 text-amber-800 ring-amber-200',
  lab: 'bg-sky-50 text-sky-800 ring-sky-200',
};
const WEEK_TYPES = { all: 'Har hafta', odd: 'Toq haftalar', even: 'Juft haftalar' };
const ATT_STATUS = {
  present: { label: 'Keldi', short: '+', cls: 'bg-emerald-500 text-white' },
  late: { label: 'Kechikdi', short: 'K', cls: 'bg-amber-400 text-white' },
  absent: { label: 'Kelmadi', short: 'NB', cls: 'bg-rose-500 text-white' },
  excused: { label: 'Sababli', short: 'S', cls: 'bg-sky-500 text-white' },
};

/* ---------------- Vaqt ---------------- */
function pairTimes() {
  return settings.get('pair_times', '').split(',').map((s) => s.trim()).filter(Boolean)
    .map((s, i) => {
      const [start, end] = s.split('-');
      return { pair: i + 1, start, end };
    });
}

function today() {
  return localDayKey(new Date());
}

/** YYYY-MM-DD → 1 (Du) … 7 (Ya) */
function weekdayOf(dateStr) {
  const d = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function mondayOf(dateStr) {
  return addDays(dateStr, 1 - weekdayOf(dateStr));
}

/* ---------------- Semestr ---------------- */
function currentSemester() {
  return (
    db.get('SELECT * FROM semesters WHERE is_current = 1 ORDER BY id DESC LIMIT 1') ||
    db.get('SELECT * FROM semesters WHERE ? BETWEEN start_date AND end_date ORDER BY id DESC LIMIT 1', today()) ||
    db.get('SELECT * FROM semesters ORDER BY end_date DESC LIMIT 1')
  );
}

/** Semestr boshidan hisoblangan hafta raqami va uning juft/toqligi */
function weekInfo(dateStr = today(), sem = currentSemester()) {
  if (!sem) return { number: 1, parity: 'odd' };
  const start = mondayOf(sem.start_date);
  const diff = Math.floor((new Date(`${mondayOf(dateStr)}T12:00:00Z`) - new Date(`${start}T12:00:00Z`)) / (7 * 86400000));
  const number = Math.max(1, diff + 1);
  return { number, parity: number % 2 === 1 ? 'odd' : 'even' };
}

/* ---------------- Ko'rinish (talaba qaysi kontentni ko'radi) ---------------- */
/**
 * Talaba o'z guruhiga yuklamada biriktirilgan fanlar kontentini va hech qaysi fanga
 * bog'lanmagan umumiy kontentni ko'radi. SQL bo'lagi va parametrlarini qaytaradi.
 */
function visibility(alias, user) {
  if (!user || user.isStaff) return { sql: '1=1', params: [] };
  return {
    sql: `(${alias}.discipline_id IS NULL OR ${alias}.discipline_id IN (SELECT discipline_id FROM teaching_loads WHERE group_id = ?))`,
    params: [user.group_id || 0],
  };
}

function canSee(row, user) {
  if (!row) return false;
  if (!user || user.isStaff || !row.discipline_id) return true;
  return !!db.get('SELECT 1 FROM teaching_loads WHERE group_id = ? AND discipline_id = ?', user.group_id || 0, row.discipline_id);
}

/* ---------------- Dars jadvali ---------------- */
const SCHEDULE_SELECT = `
  SELECT s.*, l.lesson_type, l.discipline_id, l.group_id, l.teacher_id, l.semester_id,
         d.name AS discipline_name, g.name AS group_name,
         COALESCE(NULLIF(u.full_name, ''), u.username) AS teacher_name
  FROM schedule s
  JOIN teaching_loads l ON l.id = s.load_id
  JOIN disciplines d ON d.id = l.discipline_id
  JOIN groups g ON g.id = l.group_id
  JOIN users u ON u.id = l.teacher_id`;

function scheduleFor({ groupId, teacherId, room, semesterId } = {}) {
  const sem = semesterId || (currentSemester() || {}).id || 0;
  const where = ['l.semester_id = ?'];
  const params = [sem];
  if (groupId) {
    where.push('l.group_id = ?');
    params.push(groupId);
  }
  if (teacherId) {
    where.push('l.teacher_id = ?');
    params.push(teacherId);
  }
  if (room) {
    where.push('s.room = ?');
    params.push(room);
  }
  return db.all(`${SCHEDULE_SELECT} WHERE ${where.join(' AND ')} ORDER BY s.weekday, s.pair, g.name`, ...params);
}

/** Jadvalni [kun][para] → [darslar] ko'rinishidagi to'rga aylantirish */
function grid(items) {
  const g = {};
  for (let d = 1; d <= 6; d++) g[d] = {};
  for (const it of items) {
    (g[it.weekday][it.pair] = g[it.weekday][it.pair] || []).push(it);
  }
  return g;
}

function weekTypesOverlap(a, b) {
  return a === 'all' || b === 'all' || a === b;
}

/**
 * Jadval to'qnashuvlarini tekshirish: guruh, o'qituvchi va xona bir vaqtda band bo'lmasligi kerak.
 * Istisno: bir o'qituvchining bir fandan bir xonadagi ma'ruzasi bir necha guruhga birga (potok) o'tilishi mumkin.
 */
function conflicts({ loadId, weekday, pair, room, weekType, excludeId = 0 }) {
  const load = db.get('SELECT * FROM teaching_loads WHERE id = ?', loadId);
  if (!load) return ["O'quv yuklamasi topilmadi"];
  const same = db.all(
    `${SCHEDULE_SELECT} WHERE l.semester_id = ? AND s.weekday = ? AND s.pair = ? AND s.id != ?`,
    load.semester_id, weekday, pair, excludeId,
  ).filter((x) => weekTypesOverlap(x.week_type, weekType));
  const errs = [];
  for (const x of same) {
    const isStream = x.teacher_id === load.teacher_id && x.discipline_id === load.discipline_id
      && x.lesson_type === 'lecture' && load.lesson_type === 'lecture' && x.room === room && x.group_id !== load.group_id;
    if (x.group_id === load.group_id) errs.push(`${x.group_name} guruhida bu vaqtda «${x.discipline_name}» darsi bor`);
    else if (x.teacher_id === load.teacher_id && !isStream) errs.push(`${x.teacher_name} bu vaqtda ${x.group_name} guruhida dars o'tadi`);
    else if (room && x.room === room && !isStream) errs.push(`${room} xonasi bu vaqtda band (${x.group_name}, «${x.discipline_name}»)`);
  }
  return [...new Set(errs)];
}

/** O'qituvchining berilgan sanadagi darslari (hafta juftligi hisobga olinadi) */
/** Sana bayram/dam olish kunimi */
function holidayOn(dateStr) {
  return db.get('SELECT * FROM holidays WHERE date = ?', dateStr) || null;
}

/**
 * Sanadagi darslar: jadval + o'zgarishlar (bekor qilish, ko'chirish, o'rinbosar) + bayramlar.
 * teacherId bo'yicha filtr «amaldagi» o'qituvchiga (o'rinbosar bo'lsa — unga) qo'llanadi.
 */
function lessonsOn(dateStr, { teacherId, groupId, includeCancelled = false } = {}) {
  const sem = currentSemester();
  if (!sem || dateStr < sem.start_date || dateStr > sem.end_date) return [];
  if (holidayOn(dateStr)) return [];
  const wd = weekdayOf(dateStr);
  const parity = weekInfo(dateStr, sem).parity;
  const all = scheduleFor({ groupId, semesterId: sem.id });
  const changes = new Map(db.all('SELECT * FROM lesson_changes WHERE date = ?', dateStr).map((c) => [c.schedule_id, c]));
  const out = [];
  if (wd <= 6) {
    for (const s of all) {
      if (s.weekday !== wd || !(s.week_type === 'all' || s.week_type === parity)) continue;
      const ch = changes.get(s.id);
      if (ch && (ch.kind === 'cancel' || ch.kind === 'move')) {
        if (includeCancelled) out.push({ ...s, cancelled: true, change: ch });
        continue;
      }
      out.push(ch && ch.kind === 'substitute' ? { ...s, substitute: true, change: ch, original_teacher_id: s.teacher_id, original_teacher_name: s.teacher_name, teacher_id: ch.substitute_id } : s);
    }
  }
  // Boshqa kundan shu kunga ko'chirilgan darslar
  for (const ch of db.all("SELECT * FROM lesson_changes WHERE kind = 'move' AND new_date = ?", dateStr)) {
    const s = all.find((x) => x.id === ch.schedule_id);
    if (s) out.push({ ...s, pair: ch.new_pair || s.pair, room: ch.new_room || s.room, moved: true, change: ch });
  }
  const subs = out.filter((l) => l.substitute);
  if (subs.length) {
    const names = new Map(db.all(`SELECT id, COALESCE(NULLIF(full_name, ''), username) AS n FROM users WHERE id IN (${subs.map(() => '?').join(',')})`, ...subs.map((l) => l.teacher_id)).map((u) => [u.id, u.n]));
    subs.forEach((l) => { l.teacher_name = names.get(l.teacher_id) || l.teacher_name; });
  }
  return out
    .filter((l) => !teacherId || l.teacher_id === teacherId)
    .sort((a, b) => a.pair - b.pair)
    .map((s) => {
      if (s.cancelled) return { ...s, session_id: null };
      const sess = db.get('SELECT id FROM attendance_sessions WHERE load_id = ? AND date = ? AND pair = ?', s.load_id, dateStr, s.pair);
      return { ...s, session_id: sess ? sess.id : null };
    });
}

/** Hafta (dushanba–shanba) davomidagi bayramlar va jadval o'zgarishlari */
function weekChanges(monday, { groupId, teacherId } = {}) {
  const out = [];
  for (let i = 0; i < 6; i++) {
    const d = addDays(monday, i);
    const h = holidayOn(d);
    if (h) { out.push({ date: d, kind: 'holiday', text: h.name }); continue; }
    for (const l of lessonsOn(d, { groupId, includeCancelled: true })) {
      const mine = !teacherId || l.teacher_id === teacherId || l.original_teacher_id === teacherId || (l.change && l.change.substitute_id === teacherId);
      if (!mine) continue;
      if (l.cancelled && l.change.kind === 'cancel') out.push({ date: d, kind: 'cancel', lesson: l });
      else if (l.cancelled && l.change.kind === 'move') out.push({ date: d, kind: 'move', lesson: l });
      else if (l.moved) out.push({ date: d, kind: 'moved_in', lesson: l });
      else if (l.substitute) out.push({ date: d, kind: 'substitute', lesson: l });
    }
  }
  if (teacherId) {
    // O'qituvchi boshqa guruhda o'rinbosar bo'lgan darslar
    for (let i = 0; i < 6; i++) {
      const d = addDays(monday, i);
      for (const l of lessonsOn(d, { teacherId })) if (l.substitute && !out.some((x) => x.lesson && x.lesson.id === l.id && x.date === d)) out.push({ date: d, kind: 'substitute', lesson: l });
    }
  }
  return out;
}

/** O'qituvchi shu sanada shu yuklama bo'yicha o'rinbosarmi */
function isSubstitute(userId, loadId, dateStr) {
  return !!db.get(
    `SELECT 1 FROM lesson_changes c JOIN schedule s ON s.id = c.schedule_id
     WHERE c.kind = 'substitute' AND c.substitute_id = ? AND s.load_id = ? AND c.date = ?`,
    userId, loadId, dateStr,
  );
}

/* ---------------- O'qituvchi huquqlari ---------------- */
function teacherLoads(teacherId, semesterId = (currentSemester() || {}).id) {
  return db.all(
    `SELECT l.*, d.name AS discipline_name, g.name AS group_name, g.course_year
     FROM teaching_loads l JOIN disciplines d ON d.id = l.discipline_id JOIN groups g ON g.id = l.group_id
     WHERE l.teacher_id = ? AND l.semester_id = ? ORDER BY d.name, g.name, l.lesson_type`,
    teacherId, semesterId || 0,
  );
}

/** O'qituvchi + fan + guruh juftligiga ruxsat bormi */
function teacherCan(user, disciplineId, groupId, semesterId = (currentSemester() || {}).id) {
  if (user.isAdmin) return true;
  return !!db.get(
    'SELECT 1 FROM teaching_loads WHERE teacher_id = ? AND discipline_id = ? AND group_id = ? AND semester_id = ?',
    user.id, disciplineId, groupId, semesterId || 0,
  );
}

function groupStudents(groupId) {
  return db.all(
    "SELECT id, username, full_name, student_code FROM users WHERE group_id = ? AND role = 'student' AND is_active = 1 AND COALESCE(status, 'active') = 'active' ORDER BY full_name, username",
    groupId,
  );
}

/* ---------------- Davomat ---------------- */
function openSession({ loadId, date, pair, scheduleId = null, userId }) {
  let s = db.get('SELECT * FROM attendance_sessions WHERE load_id = ? AND date = ? AND pair = ?', loadId, date, pair);
  if (!s) {
    db.run(
      'INSERT INTO attendance_sessions (load_id, schedule_id, date, pair, created_by) VALUES (?, ?, ?, ?, ?)',
      loadId, scheduleId, date, pair, userId,
    );
    s = db.get('SELECT * FROM attendance_sessions WHERE load_id = ? AND date = ? AND pair = ?', loadId, date, pair);
  }
  return s;
}

function sessionDetail(id) {
  return db.get(
    `SELECT a.*, l.discipline_id, l.group_id, l.teacher_id, l.lesson_type, l.semester_id, d.name AS discipline_name, g.name AS group_name,
            COALESCE(NULLIF(u.full_name, ''), u.username) AS teacher_name
     FROM attendance_sessions a JOIN teaching_loads l ON l.id = a.load_id JOIN disciplines d ON d.id = l.discipline_id
     JOIN groups g ON g.id = l.group_id JOIN users u ON u.id = l.teacher_id WHERE a.id = ?`,
    id,
  );
}

/** Davomat yozuvini shu o'qituvchi ochishi/tahrirlashi mumkinmi (asosiy o'qituvchi yoki o'rinbosar) */
function sessionOwner(user, sess) {
  return user.isAdmin || sess.teacher_id === user.id || isSubstitute(user.id, sess.load_id, sess.date);
}

function canEditSession(user, sess) {
  if (user.isAdmin) return true;
  if (sess.teacher_id !== user.id && !isSubstitute(user.id, sess.load_id, sess.date)) return false;
  const days = settings.int('attendance_edit_days', 7);
  const limit = addDays(today(), -days);
  return sess.date >= limit && sess.date <= today();
}

/**
 * Talabalarning fan bo'yicha davomat statistikasi.
 * Har bir para 2 akademik soat hisoblanadi.
 */
function attendanceStats({ studentId, groupId, disciplineId, from, to } = {}) {
  const where = ['1=1'];
  const params = [];
  if (studentId) {
    where.push('at.student_id = ?');
    params.push(studentId);
  }
  if (groupId) {
    where.push('l.group_id = ?');
    params.push(groupId);
  }
  if (disciplineId) {
    where.push('l.discipline_id = ?');
    params.push(disciplineId);
  }
  if (from) {
    where.push('s.date >= ?');
    params.push(from);
  }
  if (to) {
    where.push('s.date <= ?');
    params.push(to);
  }
  const rows = db.all(
    `SELECT at.student_id, l.discipline_id, d.name AS discipline_name,
            COUNT(*) AS total,
            SUM(at.status = 'present') AS present, SUM(at.status = 'late') AS late,
            SUM(at.status = 'absent') AS absent, SUM(at.status = 'excused') AS excused
     FROM attendance at JOIN attendance_sessions s ON s.id = at.session_id
     JOIN teaching_loads l ON l.id = s.load_id JOIN disciplines d ON d.id = l.discipline_id
     WHERE ${where.join(' AND ')}
     GROUP BY at.student_id, l.discipline_id ORDER BY d.name`,
    ...params,
  );
  const limit = settings.int('absence_limit_percent', 25);
  for (const r of rows) {
    // Sababli qoldirilgan darslar davomat foizini pasaytirmaydi (maxrajdan chiqariladi)
    const counted = r.total - (r.excused || 0);
    r.percent = counted > 0 ? Math.round(((r.present + r.late) / counted) * 100) : 100;
    r.missed_hours = (r.absent + r.excused) * 2;
    r.unexcused_hours = r.absent * 2;
    r.absent_percent = r.total ? Math.round((r.absent / r.total) * 100) : 0;
    r.risk = r.absent_percent >= limit;
  }
  return rows;
}

/* ---------------- Qaydnoma (JN / ON / YN) ---------------- */
/**
 * Baholash shkalasi. Fanga alohida taqsimot berilgan bo'lsa (disciplines.jn_max …), o'shani,
 * aks holda sozlamalardagi standartni qaytaradi. ON ikki qismga bo'linishi mumkin (ON1 + ON2).
 */
function gradeScale(disciplineId) {
  const d = disciplineId ? db.get('SELECT jn_max, on1_max, on2_max, yn_max FROM disciplines WHERE id = ?', disciplineId) : null;
  const custom = d && d.jn_max !== null && d.jn_max !== undefined && d.yn_max !== null;
  const jn = custom ? d.jn_max : settings.int('jn_max', 40);
  const on1 = custom ? d.on1_max || 0 : settings.int('on_max', 30);
  const on2 = custom ? d.on2_max || 0 : 0;
  const yn = custom ? d.yn_max : settings.int('yn_max', 30);
  return { jn, on1, on2, on: on1 + on2, yn, admission: settings.int('admission_percent', 55), custom: !!custom };
}

function grade5(total) {
  return require('../lib/grading').grade5(total);
}

const GRADE_WORDS = { 5: "A'lo", 4: 'Yaxshi', 3: 'Qoniqarli', 2: 'Qoniqarsiz' };

function computeRow(g, scale = gradeScale()) {
  const jn = g.jn ?? null;
  const on1 = g.on_ball ?? null;
  const on2 = scale.on2 ? g.on2 ?? null : null;
  const on = on1 === null && on2 === null ? null : Math.round(((on1 || 0) + (on2 || 0)) * 10) / 10;
  const yn = g.yn ?? null;
  const filled = [jn, on, yn].filter((x) => x !== null);
  const total = filled.length ? Math.round(((jn || 0) + (on || 0) + (yn || 0)) * 10) / 10 : null;
  // Yakuniy nazoratga ruxsat: JN + ON belgilangan foizdan kam bo'lmasligi kerak
  const preMax = scale.jn + scale.on;
  const admitted = jn === null && on === null ? null : (jn || 0) + (on || 0) >= (preMax * scale.admission) / 100;
  const g5 = yn === null ? null : grade5(total);
  return { jn, on1, on2, on, yn, total, grade5: g5, word: g5 ? GRADE_WORDS[g5] : '', admitted };
}

function gradebook(semesterId, disciplineId, groupId) {
  const scale = gradeScale(disciplineId);
  const students = groupStudents(groupId);
  const map = new Map(
    db.all('SELECT * FROM grades WHERE semester_id = ? AND discipline_id = ?', semesterId, disciplineId).map((g) => [g.student_id, g]),
  );
  const rows = students.map((s) => ({ ...s, ...computeRow(map.get(s.id) || {}, scale), updated_at: (map.get(s.id) || {}).updated_at }));
  const lock = db.get(
    `SELECT k.*, COALESCE(NULLIF(u.full_name, ''), u.username) AS locked_by_name FROM gradebook_locks k LEFT JOIN users u ON u.id = k.locked_by
     WHERE k.semester_id = ? AND k.discipline_id = ? AND k.group_id = ?`,
    semesterId, disciplineId, groupId,
  );
  return { rows, scale, lock };
}

/**
 * Platforma natijalaridan qaydnomani taklif qilish:
 *  JN ← fan topshiriqlari o'rtacha bahosi, ON ← fan kurslari progressi, YN ← fan testlaridagi eng yaxshi natija
 */
function suggestFromPlatform(disciplineId, studentId, scale = gradeScale(disciplineId)) {
  const sub = db.get(
    `SELECT AVG(s.grade) AS avg FROM submissions s JOIN assignments a ON a.id = s.assignment_id
     WHERE a.discipline_id = ? AND s.user_id = ? AND s.is_graded = 1`,
    disciplineId, studentId,
  );
  // Fan bir necha rejimda (elementar / adaptiv / neyrotarmoq) taklif qilinadi — talaba bittasini tanlaydi,
  // shuning uchun ON eng yuqori o'zlashtirilgan kurs bo'yicha olinadi (barcha kurslar yig'indisi emas)
  const perCourse = db.all(
    `SELECT c.id, COUNT(e.id) AS total, SUM(CASE WHEN p.completed = 1 THEN 1 ELSE 0 END) AS done
     FROM elements e JOIN modules m ON m.id = e.module_id JOIN courses c ON c.id = m.course_id
     LEFT JOIN progress p ON p.element_id = e.id AND p.user_id = ?
     WHERE c.discipline_id = ? AND c.is_published = 1 AND (c.mode != 'neural' OR e.is_essential = 1)
     GROUP BY c.id HAVING COUNT(e.id) > 0`,
    studentId, disciplineId,
  );
  const best = perCourse.reduce((m, c) => Math.max(m, (c.done || 0) / c.total), -1);
  const prog = best >= 0 ? { total: 1, done: best } : null;
  const exam = db.get(
    `SELECT MAX(es.score) AS best FROM exam_sessions es JOIN subjects sj ON sj.id = es.subject_id
     WHERE sj.discipline_id = ? AND es.user_id = ? AND es.is_finished = 1`,
    disciplineId, studentId,
  );
  const r1 = (v) => Math.round(v * 10) / 10;
  return {
    jn: sub && sub.avg !== null ? r1((sub.avg / 100) * scale.jn) : null,
    on: prog && prog.total ? r1(((prog.done || 0) / prog.total) * scale.on1) : null,
    on2: prog && prog.total && scale.on2 ? r1(((prog.done || 0) / prog.total) * scale.on2) : null,
    yn: exam && exam.best !== null ? r1((exam.best / 100) * scale.yn) : null,
  };
}

function saveGrade({ semesterId, disciplineId, studentId, jn, on, on2 = null, yn, userId }) {
  db.run(
    `INSERT INTO grades (semester_id, discipline_id, student_id, jn, on_ball, on2, yn, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(semester_id, discipline_id, student_id) DO UPDATE SET
       jn = excluded.jn, on_ball = excluded.on_ball, on2 = excluded.on2, yn = excluded.yn, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    semesterId, disciplineId, studentId, jn, on, on2, yn, userId,
  );
}

/** Talabaning semestrdagi barcha fanlari bo'yicha baholari va davomati */
function studentRecord(user, semesterId = (currentSemester() || {}).id) {
  const discs = db.all(
    `SELECT DISTINCT d.id, d.name, d.credits, d.code,
            (SELECT GROUP_CONCAT(DISTINCT COALESCE(NULLIF(u.full_name, ''), u.username)) FROM teaching_loads l2 JOIN users u ON u.id = l2.teacher_id
             WHERE l2.discipline_id = d.id AND l2.group_id = ? AND l2.semester_id = ?) AS teachers
     FROM teaching_loads l JOIN disciplines d ON d.id = l.discipline_id
     WHERE l.group_id = ? AND l.semester_id = ? ORDER BY d.name`,
    user.group_id || 0, semesterId || 0, user.group_id || 0, semesterId || 0,
  );
  const att = new Map(attendanceStats({ studentId: user.id }).map((a) => [a.discipline_id, a]));
  return discs.map((d) => {
    const scale = gradeScale(d.id);
    const g = db.get('SELECT * FROM grades WHERE semester_id = ? AND discipline_id = ? AND student_id = ?', semesterId, d.id, user.id) || {};
    return { ...d, ...computeRow(g, scale), scale, attendance: att.get(d.id) || null };
  });
}

module.exports = {
  holidayOn, isSubstitute, sessionOwner, weekChanges,
  WEEKDAYS, WEEKDAYS_SHORT, LESSON_TYPES, LESSON_COLORS, WEEK_TYPES, ATT_STATUS, GRADE_WORDS,
  pairTimes, today, weekdayOf, addDays, mondayOf, currentSemester, weekInfo,
  visibility, canSee, scheduleFor, grid, conflicts, lessonsOn,
  teacherLoads, teacherCan, groupStudents,
  openSession, sessionDetail, canEditSession, attendanceStats,
  gradeScale, grade5, computeRow, gradebook, suggestFromPlatform, saveGrade, studentRecord,
};
