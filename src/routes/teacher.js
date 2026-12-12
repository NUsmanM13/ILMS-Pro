'use strict';
/** O'qituvchi paneli: faqat o'ziga biriktirilgan fanlar, guruhlar, jadval, davomat va baholash */
const express = require('express');
const db = require('../db');
const { requireTeacher } = require('../middleware/auth');
const { notFound, forbidden, toInt } = require('../lib/util');
const uni = require('../services/university');
const stats = require('../services/stats');
const { sendXlsx } = require('../lib/xlsx');

const router = express.Router();
router.use(requireTeacher);
router.use(require('./academic').teacherBadges);
router.use((req, res, next) => {
  res.locals.pendingGrading = db.value(
    'SELECT COUNT(*) FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE a.created_by = ? AND s.is_graded = 0',
    req.user.id,
  );
  next();
});

function myGroups(userId, semId) {
  return db.all(
    `SELECT g.id, g.name, g.course_year,
            GROUP_CONCAT(DISTINCT d.name) AS disciplines,
            (SELECT COUNT(*) FROM users u WHERE u.group_id = g.id AND u.role = 'student' AND u.is_active = 1) AS students
     FROM teaching_loads l JOIN groups g ON g.id = l.group_id JOIN disciplines d ON d.id = l.discipline_id
     WHERE l.teacher_id = ? AND l.semester_id = ? GROUP BY g.id ORDER BY g.course_year, g.name`,
    userId, semId || 0,
  );
}

/* ---------------- Bosh sahifa ---------------- */
router.get('/', (req, res) => {
  const sem = uni.currentSemester();
  const today = uni.today();
  const lessons = uni.lessonsOn(today, { teacherId: req.user.id });
  const tomorrow = uni.addDays(today, 1);
  const tomorrowLessons = uni.lessonsOn(tomorrow, { teacherId: req.user.id });
  const loads = uni.teacherLoads(req.user.id, sem && sem.id);
  const groups = myGroups(req.user.id, sem && sem.id);
  const pending = db.all(
    `SELECT s.id, s.submitted_at, s.is_late, a.title, a.id AS assignment_id, COALESCE(NULLIF(u.full_name, ''), u.username) AS student
     FROM submissions s JOIN assignments a ON a.id = s.assignment_id JOIN users u ON u.id = s.user_id
     WHERE a.created_by = ? AND s.is_graded = 0 ORDER BY s.submitted_at LIMIT 6`,
    req.user.id,
  );
  // Davomati olinmagan o'tgan darslar (oxirgi 7 kun)
  const missing = [];
  for (let i = 1; i <= 7; i++) {
    const d = uni.addDays(today, -i);
    for (const l of uni.lessonsOn(d, { teacherId: req.user.id })) if (!l.session_id) missing.push({ ...l, date: d });
  }
  const att = db.get(
    `SELECT SUM(at.status <> 'excused') AS total, SUM(at.status IN ('present', 'late')) AS ok FROM attendance at JOIN attendance_sessions s ON s.id = at.session_id
     JOIN teaching_loads l ON l.id = s.load_id WHERE l.teacher_id = ? AND s.date >= ?`,
    req.user.id, uni.addDays(today, -13),
  );
  const counts = {
    courses: db.value('SELECT COUNT(*) FROM courses WHERE owner_id = ?', req.user.id),
    subjects: db.value('SELECT COUNT(*) FROM subjects WHERE owner_id = ?', req.user.id),
    assignments: db.value('SELECT COUNT(*) FROM assignments WHERE created_by = ?', req.user.id),
    students: groups.reduce((s, g) => s + g.students, 0),
    hours: loads.reduce((s, l) => s + l.hours, 0),
  };
  res.render('teacher/index', {
    pageTitle: "O'qituvchi kabineti", sem, lessons, tomorrowLessons, loads, groups, pending, missing: missing.slice(0, 8), att, counts,
    pairs: uni.pairTimes(), U: uni, today, week: uni.weekInfo(today, sem),
  });
});

/* ---------------- Dars jadvalim ---------------- */
router.get('/schedule', (req, res) => {
  const sem = uni.currentSemester();
  const items = uni.scheduleFor({ teacherId: req.user.id });
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : uni.today();
  res.render('student/schedule', {
    pageTitle: 'Dars jadvalim', sem, grid: uni.grid(items), items, week: uni.weekInfo(date, sem), date,
    monday: uni.mondayOf(date), pairs: uni.pairTimes(), U: uni, todayKey: uni.today(),
    changes: uni.weekChanges(uni.mondayOf(date), { teacherId: req.user.id }), teacherView: true,
  });
});

/* ---------------- Davomat ---------------- */
router.get('/attendance', (req, res) => {
  const sem = uni.currentSemester();
  const today = uni.today();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') && req.query.date <= today ? req.query.date : today;
  const lessons = uni.lessonsOn(date, { teacherId: req.user.id });
  const sessions = db.all(
    `SELECT s.*, d.name AS discipline_name, g.name AS group_name, l.lesson_type,
            (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id AND a.status = 'absent') AS absent,
            (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id) AS marked
     FROM attendance_sessions s JOIN teaching_loads l ON l.id = s.load_id JOIN disciplines d ON d.id = l.discipline_id
     JOIN groups g ON g.id = l.group_id WHERE l.teacher_id = ? ORDER BY s.date DESC, s.pair DESC LIMIT 40`,
    req.user.id,
  );
  res.render('teacher/attendance', {
    pageTitle: 'Davomat', date, today, lessons, sessions, loads: uni.teacherLoads(req.user.id, sem && sem.id), pairs: uni.pairTimes(), U: uni,
  });
});

/* ---------------- Qaydnomalar ---------------- */
router.get('/gradebooks', (req, res) => {
  const sem = uni.currentSemester();
  const pairs = sem ? db.all(
    `SELECT DISTINCT l.discipline_id, l.group_id, d.name AS discipline_name, g.name AS group_name,
            (SELECT COUNT(*) FROM users s WHERE s.group_id = l.group_id AND s.role = 'student' AND s.is_active = 1) AS students,
            (SELECT COUNT(*) FROM grades gr JOIN users s ON s.id = gr.student_id WHERE gr.semester_id = l.semester_id AND gr.discipline_id = l.discipline_id AND s.group_id = l.group_id AND gr.jn IS NOT NULL) AS with_jn,
            (SELECT locked_at FROM gradebook_locks k WHERE k.semester_id = l.semester_id AND k.discipline_id = l.discipline_id AND k.group_id = l.group_id) AS locked_at
     FROM teaching_loads l JOIN disciplines d ON d.id = l.discipline_id JOIN groups g ON g.id = l.group_id
     WHERE l.teacher_id = ? AND l.semester_id = ? ORDER BY d.name, g.name`,
    req.user.id, sem.id,
  ) : [];
  res.render('teacher/gradebooks', { pageTitle: 'Qaydnomalar', sem, pairs });
});

/* ---------------- Guruhlarim ---------------- */
router.get('/groups', (req, res) => {
  const sem = uni.currentSemester();
  res.render('teacher/groups', { pageTitle: 'Guruhlarim', sem, groups: myGroups(req.user.id, sem && sem.id) });
});

router.get('/groups/:id', (req, res, next) => {
  const sem = uni.currentSemester();
  const group = db.get('SELECT * FROM groups WHERE id = ?', toInt(req.params.id));
  if (!group) return next(notFound('Guruh topilmadi'));
  const discs = db.all(
    `SELECT DISTINCT d.id, d.name FROM teaching_loads l JOIN disciplines d ON d.id = l.discipline_id
     WHERE l.teacher_id = ? AND l.group_id = ? AND l.semester_id = ? ORDER BY d.name`,
    req.user.id, group.id, sem ? sem.id : 0,
  );
  if (!discs.length) return next(forbidden("Bu guruhda sizga biriktirilgan fan yo'q"));
  const discId = discs.some((d) => d.id === toInt(req.query.discipline)) ? toInt(req.query.discipline) : discs[0].id;
  const students = uni.groupStudents(group.id);
  const att = new Map(uni.attendanceStats({ groupId: group.id, disciplineId: discId }).map((a) => [a.student_id, a]));
  const gb = uni.gradebook(sem.id, discId, group.id);
  const gmap = new Map(gb.rows.map((r) => [r.id, r]));
  const mastery = new Map(stats.masteryAll().map((m) => [m.id, m]));
  const rows = students.map((s) => ({ ...s, att: att.get(s.id) || null, grade: gmap.get(s.id) || {}, m: mastery.get(s.id) || {} }));
  if (req.query.format === 'xlsx') {
    const disc = discs.find((d) => d.id === discId);
    const out = [['F.I.Sh', 'Talaba ID', 'Darslar', 'NB', 'Davomat %', 'JN', 'ON', 'YN', 'Jami', 'Platforma %']];
    for (const r of rows) out.push([r.full_name || r.username, r.student_code, r.att ? r.att.total : 0, r.att ? r.att.absent : 0, r.att ? r.att.percent : '', r.grade.jn ?? '', r.grade.on ?? '', r.grade.yn ?? '', r.grade.total ?? '', r.m.total ?? '']);
    return sendXlsx(res, `${group.name}_${disc.name}.xlsx`, [{ name: group.name, rows: out, widths: [32, 14, 8, 6, 10, 7, 7, 7, 8, 11] }]);
  }
  res.render('teacher/group', { pageTitle: group.name, group, discs, discId, rows, sem, scale: gb.scale });
});

// Kontent, baholash, davomat va qaydnoma (umumiy, faqat o'z yozuvlari)
router.use(require('./academic').teacher);
router.use(require('./office').teacher);
router.use(require('./science')('teacher'));
router.use(require('./builder')('teacher'));
router.use(require('./panel')('teacher'));

module.exports = router;
