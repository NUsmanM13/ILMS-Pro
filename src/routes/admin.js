'use strict';
/** Administrator paneli: universitet tuzilmasi, o'quv jarayoni, foydalanuvchilar va tizim */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const config = require('../config');
const { requireAdmin } = require('../middleware/auth');
const perms = require('../lib/perms');
const { ah, notFound, forbidden, toInt, str, paginate, clamp } = require('../lib/util');
const { hashPassword } = require('../lib/security');
const { destroyUserSessions } = require('../lib/session');
const { handleUpload, discardTemp } = require('../lib/upload');
const { readTable, sendXlsx } = require('../lib/xlsx');
const audit = require('../lib/audit');
const backup = require('../lib/backup');
const stats = require('../services/stats');
const settings = require('../services/settings');
const uni = require('../services/university');

const router = express.Router();
router.use(requireAdmin);
// Xodim rollari (dekanat, buxgalteriya, kadrlar, tyutor …) — faqat ruxsat etilgan bo'limlar
router.use((req, res, next) => {
  if (perms.allowed(req.user, req.originalUrl.split('?')[0])) return next();
  next(forbidden('Bu bo‘lim sizning lavozimingiz uchun yopiq.'));
});
router.use((req, res, next) => {
  res.locals.staffRoleName = perms.STAFF_ROLES[req.user.staff_role || ''];
  res.locals.pendingGrading = db.value('SELECT COUNT(*) FROM submissions WHERE is_graded = 0');
  res.locals.pendingPasswords = db.value("SELECT COUNT(*) FROM password_requests WHERE status = 'pending'");
  res.locals.pendingExcuses = db.value("SELECT COUNT(*) FROM absence_excuses WHERE status = 'pending'");
  res.locals.pendingAppeals = db.value("SELECT COUNT(*) FROM appeals WHERE status = 'pending'");
  res.locals.pendingApps = db.value("SELECT COUNT(*) FROM applications WHERE status = 'new'");
  next();
});

/* ================= Bosh sahifa ================= */
router.get('/', (req, res) => {
  const sem = uni.currentSemester();
  const today = uni.today();
  const counts = {
    faculties: db.value('SELECT COUNT(*) FROM faculties'),
    departments: db.value('SELECT COUNT(*) FROM departments'),
    groups: db.value('SELECT COUNT(*) FROM groups'),
    students: db.value("SELECT COUNT(*) FROM users WHERE role = 'student' AND is_active = 1"),
    teachers: db.value("SELECT COUNT(*) FROM users WHERE role = 'teacher' AND is_active = 1"),
    disciplines: db.value('SELECT COUNT(*) FROM disciplines'),
    loads: sem ? db.value('SELECT COUNT(*) FROM teaching_loads WHERE semester_id = ?', sem.id) : 0,
    slots: sem ? db.value('SELECT COUNT(*) FROM schedule s JOIN teaching_loads l ON l.id = s.load_id WHERE l.semester_id = ?', sem.id) : 0,
  };
  const todayLessons = uni.lessonsOn(today, {});
  const todayAtt = db.get(
    `SELECT SUM(at.status <> 'excused') AS total, SUM(at.status IN ('present', 'late')) AS ok FROM attendance at
     JOIN attendance_sessions s ON s.id = at.session_id WHERE s.date = ?`,
    today,
  );
  const weekAtt = db.get(
    `SELECT SUM(at.status <> 'excused') AS total, SUM(at.status IN ('present', 'late')) AS ok FROM attendance at
     JOIN attendance_sessions s ON s.id = at.session_id WHERE s.date >= ?`,
    uni.addDays(today, -6),
  );
  const daily = db.all(
    `SELECT s.date AS d, SUM(at.status <> 'excused') AS total, SUM(at.status IN ('present', 'late')) AS ok FROM attendance at
     JOIN attendance_sessions s ON s.id = at.session_id WHERE s.date >= ? GROUP BY s.date ORDER BY s.date`,
    uni.addDays(today, -20),
  );
  const risk = uni.attendanceStats({}).filter((r) => r.risk);
  const riskStudents = db.all(
    `SELECT id, full_name, username, group_name FROM users WHERE id IN (${risk.map(() => '?').join(',') || 'NULL'})`,
    ...risk.map((r) => r.student_id),
  ).map((u) => ({ ...u, items: risk.filter((r) => r.student_id === u.id) }));
  const groupsStat = db.all(
    `SELECT g.id, g.name, g.course_year,
       (SELECT COUNT(*) FROM users u WHERE u.group_id = g.id AND u.role = 'student' AND u.is_active = 1) AS students,
       (SELECT ROUND(100.0 * SUM(at.status IN ('present','late')) / NULLIF(SUM(at.status <> 'excused'), 0)) FROM attendance at JOIN attendance_sessions s ON s.id = at.session_id
        JOIN teaching_loads l ON l.id = s.load_id WHERE l.group_id = g.id) AS att
     FROM groups g ORDER BY g.course_year, g.name`,
  );
  const missingAttendance = todayLessons.filter((l) => !l.session_id && l.pair <= currentPairIndex());
  res.render('admin/index', {
    pageTitle: 'Boshqaruv paneli', sem, counts, todayLessons, todayAtt, weekAtt, daily, riskStudents, groupsStat,
    missingAttendance, recentAudit: auditRows(8), platform: stats.platform(), pairs: uni.pairTimes(), U: uni,
    week: uni.weekInfo(today, sem),
  });
});

function currentPairIndex() {
  const now = new Intl.DateTimeFormat('en-GB', { timeZone: config.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
  return uni.pairTimes().filter((p) => p.end <= now).length;
}

function auditRows(limit, offset = 0, where = '1=1', params = []) {
  return db.all(
    `SELECT a.*, COALESCE(NULLIF(u.full_name, ''), u.username) AS user_name, u.role FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
     WHERE ${where} ORDER BY a.id DESC LIMIT ? OFFSET ?`,
    ...params, limit, offset,
  );
}

/* ================= Dars jadvali muharriri ================= */
router.get('/schedule', (req, res) => {
  const sem = uni.currentSemester();
  const groups = db.all('SELECT id, name, course_year FROM groups ORDER BY course_year, name');
  const teachers = db.all("SELECT id, COALESCE(NULLIF(full_name, ''), username) AS name FROM users WHERE role = 'teacher' AND is_active = 1 ORDER BY name");
  const rooms = db.all("SELECT DISTINCT room FROM schedule WHERE room != '' ORDER BY room").map((r) => r.room);
  const groupId = toInt(req.query.group) || (req.query.teacher || req.query.room ? null : (groups[0] || {}).id);
  const teacherId = toInt(req.query.teacher);
  const room = str(req.query.room, 30);
  const items = sem ? uni.scheduleFor({ groupId, teacherId, room: room || undefined }) : [];
  const loads = groupId && sem
    ? db.all(
      `SELECT l.*, d.name AS discipline_name, COALESCE(NULLIF(u.full_name, ''), u.username) AS teacher_name,
              (SELECT COUNT(*) FROM schedule s WHERE s.load_id = l.id) AS slots
       FROM teaching_loads l JOIN disciplines d ON d.id = l.discipline_id JOIN users u ON u.id = l.teacher_id
       WHERE l.group_id = ? AND l.semester_id = ? ORDER BY d.name, l.lesson_type`,
      groupId, sem.id,
    )
    : [];
  const editing = toInt(req.query.edit) ? db.get('SELECT * FROM schedule WHERE id = ?', toInt(req.query.edit)) : null;
  const add = /^\d-\d$/.test(req.query.add || '') ? req.query.add.split('-').map(Number) : null;
  res.render('admin/schedule', {
    pageTitle: 'Dars jadvali', sem, groups, teachers, rooms, groupId, teacherId, room, items, grid: uni.grid(items),
    loads, editing, add, pairs: uni.pairTimes(), U: uni, formErrors: res.locals.formErrors || [],
  });
});

function scheduleInput(req) {
  return {
    loadId: toInt(req.body.load_id),
    weekday: clamp(toInt(req.body.weekday, 1), 1, 6),
    pair: clamp(toInt(req.body.pair, 1), 1, uni.pairTimes().length || 7),
    room: str(req.body.room, 30),
    weekType: ['all', 'odd', 'even'].includes(req.body.week_type) ? req.body.week_type : 'all',
  };
}

router.post('/schedule', (req, res) => {
  const v = scheduleInput(req);
  const groupId = toInt(req.body.group_id);
  const back = `/admin/schedule?group=${groupId}`;
  const load = db.get('SELECT * FROM teaching_loads WHERE id = ? AND group_id = ?', v.loadId, groupId);
  if (!load) {
    req.flash('error', "Fan (yuklama) tanlang.");
    return res.redirect(back);
  }
  const errs = uni.conflicts(v);
  if (errs.length) {
    req.flash('error', `To'qnashuv: ${errs.join('; ')}`);
    return res.redirect(`${back}&add=${v.weekday}-${v.pair}`);
  }
  const r = db.run('INSERT INTO schedule (load_id, weekday, pair, room, week_type) VALUES (?, ?, ?, ?, ?)', v.loadId, v.weekday, v.pair, v.room, v.weekType);
  audit.log(req, 'schedule', 'schedule', r.lastInsertRowid, `+ ${uni.WEEKDAYS[v.weekday]}, ${v.pair}-para`);
  req.flash('success', "Dars jadvalga qo'shildi.");
  res.redirect(back);
});

router.post('/schedule/:id', (req, res, next) => {
  const row = db.get('SELECT s.*, l.group_id FROM schedule s JOIN teaching_loads l ON l.id = s.load_id WHERE s.id = ?', toInt(req.params.id));
  if (!row) return next(notFound());
  const v = scheduleInput(req);
  const back = `/admin/schedule?group=${row.group_id}`;
  if (!db.get('SELECT 1 FROM teaching_loads WHERE id = ? AND group_id = ?', v.loadId, row.group_id)) {
    req.flash('error', 'Fan (yuklama) tanlang.');
    return res.redirect(`${back}&edit=${row.id}`);
  }
  const errs = uni.conflicts({ ...v, excludeId: row.id });
  if (errs.length) {
    req.flash('error', `To'qnashuv: ${errs.join('; ')}`);
    return res.redirect(`${back}&edit=${row.id}`);
  }
  db.run('UPDATE schedule SET load_id = ?, weekday = ?, pair = ?, room = ?, week_type = ? WHERE id = ?', v.loadId, v.weekday, v.pair, v.room, v.weekType, row.id);
  audit.log(req, 'schedule', 'schedule', row.id, 'tahrir');
  req.flash('success', 'Jadval yangilandi.');
  res.redirect(back);
});

router.post('/schedule/:id/delete', (req, res) => {
  const row = db.get('SELECT s.*, l.group_id FROM schedule s JOIN teaching_loads l ON l.id = s.load_id WHERE s.id = ?', toInt(req.params.id));
  if (row) {
    db.run('DELETE FROM schedule WHERE id = ?', row.id);
    audit.log(req, 'schedule', 'schedule', row.id, "o'chirildi");
    req.flash('success', "Dars jadvaldan o'chirildi.");
  }
  res.redirect(`/admin/schedule?group=${row ? row.group_id : ''}`);
});

router.get('/schedule/export', (req, res) => {
  const sem = uni.currentSemester();
  const groups = db.all('SELECT id, name FROM groups ORDER BY course_year, name');
  const pairs = uni.pairTimes();
  const sheets = groups.map((g) => {
    const grid = uni.grid(uni.scheduleFor({ groupId: g.id }));
    const rows = [['Para / Vaqt', ...Object.values(uni.WEEKDAYS)]];
    for (const p of pairs) {
      rows.push([`${p.pair}-para ${p.start}–${p.end}`, ...[1, 2, 3, 4, 5, 6].map((d) => (grid[d][p.pair] || [])
        .map((x) => `${x.discipline_name} (${uni.LESSON_TYPES[x.lesson_type]}) ${x.room} — ${x.teacher_name}${x.week_type !== 'all' ? ` [${uni.WEEK_TYPES[x.week_type]}]` : ''}`).join(' / '))]);
    }
    return { name: g.name, rows, widths: [18, 36, 36, 36, 36, 36, 36] };
  });
  sendXlsx(res, `Dars_jadvali_${sem ? sem.name : ''}.xlsx`, sheets.length ? sheets : [{ name: 'Jadval', rows: [['Maʼlumot yoʻq']] }]);
});

/* ================= Davomat ================= */
router.get('/attendance', (req, res) => {
  const groups = db.all('SELECT id, name FROM groups ORDER BY course_year, name');
  const disciplines = db.all('SELECT id, name FROM disciplines ORDER BY name');
  const groupId = toInt(req.query.group);
  const discId = toInt(req.query.discipline);
  const sem = uni.currentSemester();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : (sem ? sem.start_date : uni.addDays(uni.today(), -30));
  const to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '') ? req.query.to : uni.today();
  const statsRows = uni.attendanceStats({ groupId, disciplineId: discId, from, to });
  // Talaba kesimida yig'ish
  const byStudent = new Map();
  for (const r of statsRows) {
    const s = byStudent.get(r.student_id) || { student_id: r.student_id, total: 0, present: 0, late: 0, absent: 0, excused: 0, risky: [] };
    for (const k of ['total', 'present', 'late', 'absent', 'excused']) s[k] += r[k];
    if (r.risk) s.risky.push(r.discipline_name);
    byStudent.set(r.student_id, s);
  }
  const users = new Map(db.all(`SELECT id, full_name, username, group_name, student_code FROM users WHERE role = 'student'`).map((u) => [u.id, u]));
  const list = [...byStudent.values()].map((s) => ({
    ...users.get(s.student_id), ...s,
    percent: s.total ? Math.round(((s.present + s.late) / s.total) * 100) : 100,
    hours: s.absent * 2,
  })).filter((x) => x.username).sort((a, b) => a.percent - b.percent);
  if (req.query.format === 'xlsx') {
    const rows = [['F.I.Sh', 'Guruh', 'Talaba ID', 'Darslar', 'Keldi', 'Kechikdi', 'Sababsiz (NB)', 'Sababli', 'Sababsiz soat', 'Davomat %', 'Xavf ostidagi fanlar']];
    for (const s of list) rows.push([s.full_name || s.username, s.group_name, s.student_code, s.total, s.present, s.late, s.absent, s.excused, s.hours, s.percent, s.risky.join(', ')]);
    return sendXlsx(res, `Davomat_${from}_${to}.xlsx`, [{ name: 'Davomat', rows, widths: [30, 10, 14, 9, 8, 9, 12, 9, 12, 10, 40] }]);
  }
  const sessions = db.all(
    `SELECT s.*, d.name AS discipline_name, g.name AS group_name, l.lesson_type, COALESCE(NULLIF(u.full_name, ''), u.username) AS teacher_name,
            (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id AND a.status = 'absent') AS absent,
            (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id) AS marked
     FROM attendance_sessions s JOIN teaching_loads l ON l.id = s.load_id JOIN disciplines d ON d.id = l.discipline_id
     JOIN groups g ON g.id = l.group_id JOIN users u ON u.id = l.teacher_id
     WHERE s.date BETWEEN ? AND ? ${groupId ? 'AND l.group_id = ?' : ''} ${discId ? 'AND l.discipline_id = ?' : ''}
     ORDER BY s.date DESC, s.pair DESC LIMIT 30`,
    from, to, ...(groupId ? [groupId] : []), ...(discId ? [discId] : []),
  );
  res.render('admin/attendance', {
    pageTitle: 'Davomat hisoboti', groups, disciplines, groupId, discId, from, to, list, sessions, U: uni,
    limit: settings.int('absence_limit_percent', 25),
  });
});

/* ================= Qaydnomalar ================= */
router.get('/gradebooks', (req, res) => {
  const semesters = db.all('SELECT * FROM semesters ORDER BY start_date DESC');
  const sem = semesters.find((s) => s.id === toInt(req.query.semester)) || uni.currentSemester();
  const groupId = toInt(req.query.group);
  const groups = db.all('SELECT id, name FROM groups ORDER BY course_year, name');
  const items = sem ? db.all(
    `SELECT l.discipline_id, l.group_id, d.name AS discipline_name, g.name AS group_name,
            GROUP_CONCAT(DISTINCT COALESCE(NULLIF(u.full_name, ''), u.username)) AS teachers,
            (SELECT COUNT(*) FROM users s WHERE s.group_id = l.group_id AND s.role = 'student' AND s.is_active = 1) AS students,
            (SELECT COUNT(*) FROM grades gr JOIN users s ON s.id = gr.student_id WHERE gr.semester_id = l.semester_id AND gr.discipline_id = l.discipline_id AND s.group_id = l.group_id AND gr.yn IS NOT NULL) AS with_yn,
            (SELECT COUNT(*) FROM grades gr JOIN users s ON s.id = gr.student_id WHERE gr.semester_id = l.semester_id AND gr.discipline_id = l.discipline_id AND s.group_id = l.group_id AND gr.jn IS NOT NULL) AS with_jn,
            (SELECT locked_at FROM gradebook_locks k WHERE k.semester_id = l.semester_id AND k.discipline_id = l.discipline_id AND k.group_id = l.group_id) AS locked_at
     FROM teaching_loads l JOIN disciplines d ON d.id = l.discipline_id JOIN groups g ON g.id = l.group_id JOIN users u ON u.id = l.teacher_id
     WHERE l.semester_id = ? ${groupId ? 'AND l.group_id = ?' : ''}
     GROUP BY l.discipline_id, l.group_id ORDER BY g.name, d.name`,
    sem.id, ...(groupId ? [groupId] : []),
  ) : [];
  res.render('admin/gradebooks', { pageTitle: 'Qaydnomalar', semesters, sem, groups, groupId, items });
});

router.post('/gradebooks/:sem/:disc/:group/lock', (req, res) => {
  const [s, d, g] = [toInt(req.params.sem), toInt(req.params.disc), toInt(req.params.group)];
  if (req.body.action === 'unlock') {
    db.run('DELETE FROM gradebook_locks WHERE semester_id = ? AND discipline_id = ? AND group_id = ?', s, d, g);
    audit.log(req, 'gradebook_unlock', 'disciplines', d, `guruh #${g}`);
    req.flash('success', 'Qaydnoma tahrirlash uchun ochildi.');
  } else {
    db.run('INSERT OR IGNORE INTO gradebook_locks (semester_id, discipline_id, group_id, locked_by) VALUES (?, ?, ?, ?)', s, d, g, req.user.id);
    audit.log(req, 'gradebook_lock', 'disciplines', d, `guruh #${g}`);
    req.flash('success', "Qaydnoma yopildi — o'qituvchilar endi o'zgartira olmaydi.");
  }
  res.redirect(req.get('referer') || '/admin/gradebooks');
});

/* ================= Foydalanuvchilarni import qilish ================= */
const EXPORT_DIR = path.join(config.DATA_DIR, 'exports');
fs.mkdirSync(EXPORT_DIR, { recursive: true });

function loginFrom(fullName) {
  const parts = String(fullName).toLowerCase().replace(/[ʻ'‘’ʼ`]/g, '').normalize('NFKD').replace(/[^\p{L}\s-]/gu, '').split(/\s+/).filter(Boolean);
  if (!parts.length) return 'user';
  const cyr = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 's', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h' };
  const tr = (w) => [...w].map((c) => (cyr[c] !== undefined ? cyr[c] : c)).join('').replace(/[^a-z0-9-]/g, '');
  const first = tr(parts.length > 1 ? parts[1] : parts[0]);
  const last = tr(parts[0]);
  return (parts.length > 1 ? `${first[0] || 'u'}.${last}` : last).slice(0, 40) || 'user';
}

function uniqueLogin(base, taken) {
  let name = base;
  let i = 1;
  while (taken.has(name) || db.get('SELECT 1 FROM users WHERE username = ?', name)) name = `${base}${++i}`;
  taken.add(name);
  return name;
}

function tempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  const bytes = crypto.randomBytes(10);
  for (let i = 0; i < 10; i++) s += chars[bytes[i] % chars.length];
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}

function findCol(header, keys) {
  return header.findIndex((h) => keys.some((k) => String(h).toLowerCase().replace(/[^\p{L}\d]/gu, '').includes(k)));
}

router.get('/import', (req, res) => {
  res.render('admin/import', { pageTitle: 'Foydalanuvchilarni import qilish', result: null, groups: db.all('SELECT name FROM groups ORDER BY name').map((g) => g.name), departments: db.all('SELECT name FROM departments ORDER BY name').map((d) => d.name) });
});

router.post(
  '/import',
  handleUpload('file', { tables: true }),
  ah(async (req, res) => {
    const role = req.query.role === 'teacher' ? 'teacher' : 'student';
    const render = (result) => res.render('admin/import', { pageTitle: 'Foydalanuvchilarni import qilish', result, groups: db.all('SELECT name FROM groups ORDER BY name').map((g) => g.name), departments: db.all('SELECT name FROM departments ORDER BY name').map((d) => d.name) });
    if (!req.file) {
      req.flash('error', 'Excel (.xlsx) yoki CSV faylni tanlang.');
      return res.redirect('/admin/import');
    }
    let rows;
    try {
      rows = readTable(fs.readFileSync(req.file.path), req.file.originalname);
    } catch (e) {
      discardTemp(req.file);
      req.flash('error', `Faylni o'qib bo'lmadi: ${e.message}`);
      return res.redirect('/admin/import');
    }
    discardTemp(req.file);
    if (rows.length < 2) {
      req.flash('error', "Faylda ma'lumot topilmadi (birinchi qator — sarlavha).");
      return res.redirect('/admin/import');
    }
    const header = rows[0];
    const col = {
      name: findCol(header, ['fish', 'fio', 'ism', 'fullname', 'name', 'фио', 'фиш', 'имя']),
      login: findCol(header, ['login', 'username', 'логин']),
      group: findCol(header, ['guruh', 'group', 'группа', 'гуруҳ']),
      code: findCol(header, ['talabaid', 'talabakodi', 'id']),
      email: findCol(header, ['email', 'pochta']),
      phone: findCol(header, ['telefon', 'phone', 'tel', 'телефон']),
      dep: findCol(header, ['kafedra', 'department', 'кафедра']),
      pos: findCol(header, ['lavozim', 'position', 'должность', 'лавозим']),
    };
    if (col.name < 0) {
      req.flash('error', "Sarlavhada «F.I.Sh» ustuni topilmadi.");
      return res.redirect('/admin/import');
    }
    const groupRows = db.all('SELECT id, name FROM groups');
    const groups = new Map(groupRows.map((g) => [g.name.toLowerCase(), g.id]));
    const groupName = new Map(groupRows.map((g) => [g.id, g.name]));
    const deps = new Map(db.all('SELECT id, name FROM departments').map((d) => [d.name.toLowerCase(), d.id]));
    const taken = new Set();
    const created = [];
    const errors = [];
    const prepared = [];
    rows.slice(1).forEach((r, i) => {
      const line = i + 2;
      const fullName = String(r[col.name] || '').trim().replace(/\s+/g, ' ');
      if (fullName.length < 3) return errors.push(`${line}-qator: F.I.Sh bo'sh.`);
      let groupId = null;
      if (role === 'student') {
        const gname = String(r[col.group] || '').trim().toLowerCase();
        groupId = groups.get(gname);
        if (!groupId) return errors.push(`${line}-qator (${fullName}): «${r[col.group] || ''}» guruhi topilmadi.`);
      }
      let login = col.login >= 0 ? String(r[col.login] || '').trim() : '';
      if (login) {
        if (!/^[\w.@+-]{3,150}$/.test(login)) return errors.push(`${line}-qator: «${login}» login noto'g'ri.`);
        if (taken.has(login) || db.get('SELECT 1 FROM users WHERE username = ?', login)) return errors.push(`${line}-qator: «${login}» login band.`);
        taken.add(login);
      } else login = uniqueLogin(loginFrom(fullName), taken);
      const code = col.code >= 0 ? String(r[col.code] || '').trim() : '';
      if (code && role === 'student' && db.get("SELECT 1 FROM users WHERE student_code = ? AND student_code != ''", code)) {
        return errors.push(`${line}-qator: Talaba ID ${code} allaqachon mavjud.`);
      }
      prepared.push({
        fullName, login, groupId, code,
        email: col.email >= 0 ? String(r[col.email] || '').trim() : '',
        phone: col.phone >= 0 ? String(r[col.phone] || '').trim() : '',
        depId: col.dep >= 0 ? deps.get(String(r[col.dep] || '').trim().toLowerCase()) || null : null,
        position: col.pos >= 0 ? String(r[col.pos] || '').trim() : '',
        password: tempPassword(),
      });
    });
    for (const p of prepared) p.hash = await hashPassword(p.password);
    db.tx(() => {
      for (const p of prepared) {
        db.run(
          `INSERT INTO users (username, full_name, email, phone, role, group_id, student_code, department_id, position, password_hash, must_change_password)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
          p.login, p.fullName, p.email, p.phone, role, p.groupId, p.code, p.depId, p.position, p.hash,
        );
        created.push({ full_name: p.fullName, username: p.login, password: p.password, group: role === 'student' ? groupName.get(p.groupId) : '' });
      }
    });
    let token = null;
    if (created.length) {
      token = crypto.randomBytes(16).toString('hex');
      fs.writeFileSync(path.join(EXPORT_DIR, `${token}.json`), JSON.stringify({ role, created, by: req.user.id, at: Date.now() }), { mode: 0o600 });
      audit.log(req, 'import', 'users', null, `${created.length} ta ${role === 'student' ? 'talaba' : "o'qituvchi"}`);
    }
    render({ role, created, errors, token });
  }),
);

/** Yaratilgan login va vaqtinchalik parollarni Excel'da yuklab olish (1 soat amal qiladi) */
router.get('/import/:token/credentials', (req, res, next) => {
  if (!/^[a-f0-9]{32}$/.test(req.params.token)) return next(notFound());
  const file = path.join(EXPORT_DIR, `${req.params.token}.json`);
  if (!fs.existsSync(file)) return next(notFound("Fayl muddati o'tgan"));
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (Date.now() - data.at > 3600 * 1000) {
    fs.unlinkSync(file);
    return next(notFound("Fayl muddati o'tgan"));
  }
  const rows = [['F.I.Sh', 'Guruh', 'Login', 'Vaqtinchalik parol']];
  for (const c of data.created) rows.push([c.full_name, c.group, c.username, c.password]);
  sendXlsx(res, `Loginlar_${data.role}.xlsx`, [{ name: 'Loginlar', rows, widths: [34, 10, 20, 18] }]);
});

// Eski import fayllarini tozalash
setInterval(() => {
  for (const f of fs.readdirSync(EXPORT_DIR)) {
    const p = path.join(EXPORT_DIR, f);
    if (Date.now() - fs.statSync(p).mtimeMs > 3600 * 1000) fs.unlink(p, () => {});
  }
}, 15 * 60 * 1000).unref();

router.get('/import/template', (req, res) => {
  const role = req.query.role === 'teacher' ? 'teacher' : 'student';
  const g = db.get('SELECT name FROM groups ORDER BY id LIMIT 1');
  const d = db.get('SELECT name FROM departments ORDER BY id LIMIT 1');
  const rows = role === 'student'
    ? [['F.I.Sh', 'Guruh', 'Talaba ID', 'Login', 'Email', 'Telefon'], ['Aliyev Vali Karimovich', g ? g.name : 'PP-21', '3412301001', '', 'vali@example.uz', '+998901234567']]
    : [['F.I.Sh', 'Kafedra', 'Lavozim', 'Login', 'Email', 'Telefon'], ['Karimova Nodira Akmalovna', d ? d.name : 'Pedagogika kafedrasi', 'Dotsent', '', 'nodira@example.uz', '+998901234567']];
  sendXlsx(res, role === 'student' ? 'Talabalar_shablon.xlsx' : 'Oqituvchilar_shablon.xlsx', [{ name: 'Shablon', rows, widths: [34, 22, 16, 14, 24, 16] }]);
});

/* ================= Parollarni tiklash ================= */
async function resetPassword(req, userId) {
  const pw = tempPassword();
  db.run('UPDATE users SET password_hash = ?, must_change_password = 1, is_active = 1 WHERE id = ?', await hashPassword(pw), userId);
  destroyUserSessions(userId, '');
  audit.log(req, 'password_reset', 'users', userId);
  return pw;
}

router.get('/password-requests', (req, res) => {
  const items = db.all(
    `SELECT r.*, u.full_name, u.role, u.group_name, COALESCE(NULLIF(h.full_name, ''), h.username) AS handler
     FROM password_requests r LEFT JOIN users u ON u.id = r.user_id LEFT JOIN users h ON h.id = r.handled_by
     ORDER BY r.status = 'pending' DESC, r.id DESC LIMIT 100`,
  );
  res.render('admin/password-requests', { pageTitle: "Parol tiklash so'rovlari", items, temp: req.session.tempPassword || null });
  delete req.session.tempPassword;
});

router.post(
  '/password-requests/:id/:action',
  ah(async (req, res) => {
    const r = db.get('SELECT * FROM password_requests WHERE id = ?', toInt(req.params.id));
    if (!r || r.status !== 'pending') return res.redirect('/admin/password-requests');
    if (req.params.action === 'reset' && r.user_id) {
      const pw = await resetPassword(req, r.user_id);
      req.session.tempPassword = { username: r.username, password: pw };
      db.run("UPDATE password_requests SET status = 'done', handled_by = ?, handled_at = datetime('now') WHERE id = ?", req.user.id, r.id);
    } else {
      db.run("UPDATE password_requests SET status = 'rejected', handled_by = ?, handled_at = datetime('now') WHERE id = ?", req.user.id, r.id);
      req.flash('info', "So'rov rad etildi.");
    }
    res.redirect('/admin/password-requests');
  }),
);

router.post(
  '/users/:id/reset-password',
  ah(async (req, res, next) => {
    const u = db.get('SELECT id, username FROM users WHERE id = ?', toInt(req.params.id));
    if (!u) return next(notFound());
    const pw = await resetPassword(req, u.id);
    req.session.tempPassword = { username: u.username, password: pw };
    res.redirect('/admin/password-requests');
  }),
);

/* ================= Audit jurnali ================= */
router.get('/audit', (req, res) => {
  const where = ['1=1'];
  const params = [];
  if (req.query.action) {
    where.push('a.action = ?');
    params.push(String(req.query.action));
  }
  if (toInt(req.query.user)) {
    where.push('a.user_id = ?');
    params.push(toInt(req.query.user));
  }
  const total = db.value(`SELECT COUNT(*) FROM audit_log a WHERE ${where.join(' AND ')}`, ...params);
  const pg = paginate(total, req.query.page, 40);
  res.render('admin/audit', { pageTitle: 'Audit jurnali', items: auditRows(pg.perPage, pg.offset, where.join(' AND '), params), pg, LABELS: audit.LABELS });
});

/* ================= Zaxira nusxalar ================= */
router.get('/backups', (req, res) => {
  res.render('admin/backups', { pageTitle: 'Zaxira nusxalar', items: backup.list(), dbSize: fs.statSync(config.dbFile).size, keep: settings.int('backup_keep', 14), pending: backup.pendingRestore() });
});

// Tiklash: parol bilan qayta tasdiqlash + nusxa butunligini tekshirish; server qayta ishga tushganda qo'llanadi
router.post('/backups/:name/restore', ah(async (req, res) => {
  const { verifyPassword } = require('../lib/security');
  const me = db.get('SELECT password_hash FROM users WHERE id = ?', req.user.id);
  if (!(await verifyPassword(String(req.body.password || '').slice(0, 200), me && me.password_hash))) {
    audit.log(req, 'restore_failed', '', null, 'parol noto‘g‘ri');
    req.flash('error', "Parol noto'g'ri — tiklash rejalashtirilmadi.");
    return res.redirect('/admin/backups');
  }
  const err = backup.scheduleRestore(req.params.name);
  if (err) { req.flash('error', err); return res.redirect('/admin/backups'); }
  audit.log(req, 'restore', '', null, req.params.name);
  if (process.env.RESTART_ON_RESTORE === '1') {
    req.flash('success', `Tiklash boshlandi: ${req.params.name}. Tizim bir necha soniyada qayta ishga tushadi.`);
    res.redirect('/admin/backups');
    setTimeout(() => process.exit(0), 1500).unref();
    return;
  }
  req.flash('success', `Tiklash rejalashtirildi: ${req.params.name}. Serverni qayta ishga tushiring — baza ochilishidan oldin nusxa qo'llanadi (joriy holat alohida saqlanadi).`);
  res.redirect('/admin/backups');
}));
router.post('/backups/restore/cancel', (req, res) => {
  backup.cancelRestore();
  audit.log(req, 'restore_cancel', '', null, '');
  req.flash('success', 'Rejalashtirilgan tiklash bekor qilindi.');
  res.redirect('/admin/backups');
});

router.post('/backups', (req, res) => {
  const name = backup.create(false);
  audit.log(req, 'backup', '', null, name);
  req.flash('success', `Zaxira nusxa yaratildi: ${name}`);
  res.redirect('/admin/backups');
});

router.get('/backups/:name', (req, res, next) => {
  const p = backup.filePath(req.params.name);
  if (!p) return next(notFound());
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${req.params.name}"`);
  fs.createReadStream(p).pipe(res);
});

router.post('/backups/:name/delete', (req, res) => {
  backup.remove(req.params.name);
  audit.log(req, 'backup_delete', '', null, String(req.params.name).slice(0, 60));
  req.flash('success', "Zaxira nusxa o'chirildi.");
  res.redirect('/admin/backups');
});

/* ================= Talabalar reyting hisoboti ================= */
router.get('/students', (req, res) => {
  const list = stats.masteryAll();
  const group = str(req.query.group, 60);
  const q = str(req.query.q, 60).toLowerCase();
  const groupsList = [...new Set(list.map((r) => r.group_name).filter(Boolean))].sort();
  const filtered = list.filter((r) => (!group || r.group_name === group) && (!q || r.username.toLowerCase().includes(q) || (r.full_name || '').toLowerCase().includes(q)));
  if (req.query.format === 'xlsx') {
    const rows = [["O'rin", 'Login', 'F.I.Sh', 'Guruh', 'Elementar %', 'Adaptive %', 'Neyrotarmoq %', 'Oraliq', 'Joriy', 'Yakuniy', 'Umumiy %']];
    for (const r of filtered) rows.push([r.rank, r.username, r.full_name, r.group_name, r.e_percent, r.a_percent, r.n_percent, r.oraliq, r.joriy, r.yakuniy, r.total]);
    return sendXlsx(res, 'Talabalar_reytingi.xlsx', [{ name: 'Reyting', rows, widths: [7, 16, 30, 10, 11, 11, 9, 8, 8, 8, 10] }]);
  }
  res.render('admin/students', { pageTitle: 'Talabalar reytingi', list: filtered, groups: groupsList, group, q, threshold: settings.int('certificate_threshold', 60) });
});

/* ================= Sozlamalar ================= */
const SETTING_FIELDS = [
  { section: 'Umumiy' },
  { key: 'university_name', label: "Universitet (OTM) to'liq nomi", type: 'text' },
  { key: 'site_name', label: 'Platforma qisqa nomi', type: 'text' },
  { key: 'registration_open', label: "Ochiq ro'yxatdan o'tish (odatda universitetda o'chiq turadi)", type: 'bool' },
  { section: "Baholash (qaydnoma)" },
  { key: 'jn_max', label: 'Joriy nazorat (JN) maksimal bali', type: 'number', min: 0, max: 100 },
  { key: 'on_max', label: 'Oraliq nazorat (ON) maksimal bali', type: 'number', min: 0, max: 100 },
  { key: 'yn_max', label: 'Yakuniy nazorat (YN) maksimal bali', type: 'number', min: 0, max: 100, help: 'JN + ON + YN = 100 bo\'lishi kerak' },
  { key: 'admission_percent', label: 'Yakuniyga ruxsat chegarasi (JN+ON dan %)', type: 'number', min: 0, max: 100 },
  { section: 'Davomat va jadval' },
  { key: 'absence_limit_percent', label: 'Sababsiz qoldirish chegarasi (%) — xavf belgisi', type: 'number', min: 1, max: 100 },
  { key: 'attendance_edit_days', label: "O'qituvchi davomatni necha kun ichida tahrirlay oladi", type: 'number', min: 0, max: 60 },
  { key: 'rate_hours', label: "1 stavka uchun semestrdagi o'quv yuklamasi me'yori (soat)", type: 'number', min: 50, max: 1000 },
  { key: 'pair_times', label: 'Para vaqtlari (vergul bilan: 08:30-09:50,10:00-11:20,...)', type: 'text' },
  { section: 'Platforma (onlayn kurslar)' },
  { key: 'exam_question_count', label: 'Standart savollar soni (imtihon)', type: 'number', min: 1, max: 200 },
  { key: 'certificate_threshold', label: 'Sertifikat uchun minimal natija (%)', type: 'number', min: 1, max: 100 },
  { key: 'final_weight', label: 'Platforma reytingida yakuniy ulushi (%)', type: 'number', min: 0, max: 100 },
  { key: 'allow_late_submissions', label: 'Muddatdan keyin javob qabul qilish', type: 'bool' },
  { section: 'Adaptiv test (IRT / CAT)' },
  { key: 'irt_model', label: 'IRT modeli', type: 'select', options: [['2pl', '2PL (qiyinlik b + farqlash a)'], ['rasch', 'Rasch / 1PL (faqat qiyinlik b)']] },
  { key: 'irt_se_stop', label: "To'xtatish mezoni: SE(θ) ≤", type: 'float', min: 0.15, max: 1, step: 0.05, help: "Kichikroq qiymat — aniqroq o'lchov, lekin ko'proq savol" },
  { key: 'irt_min_items', label: 'Minimal savollar soni (CAT)', type: 'number', min: 1, max: 50 },
  { key: 'irt_min_responses', label: 'Kalibrlash uchun savolga minimal javoblar soni', type: 'number', min: 5, max: 1000 },
  { section: 'Neyrotarmoq (bilimni modellashtirish)' },
  { key: 'bkt_p_init', label: 'BKT: boshlang\'ich bilim ehtimoli P(L₀)', type: 'float', min: 0.01, max: 0.9, step: 0.01 },
  { key: 'bkt_p_learn', label: "BKT: o'zlashtirish ehtimoli P(T)", type: 'float', min: 0.01, max: 0.9, step: 0.01 },
  { key: 'bkt_p_slip', label: 'BKT: adashish ehtimoli P(S)', type: 'float', min: 0.01, max: 0.4, step: 0.01 },
  { key: 'bkt_p_guess', label: 'BKT: taxmin ehtimoli P(G)', type: 'float', min: 0.01, max: 0.4, step: 0.01 },
  { key: 'zpd_target', label: 'Yaqin rivojlanish zonasi: maqsadli muvaffaqiyat ehtimoli p*', type: 'float', min: 0.5, max: 0.95, step: 0.01, help: "«85% qoidasi» (Wilson va boshq., 2019) bo'yicha 0.85" },
  { section: 'Zaxira nusxa' },
  { key: 'backup_auto', label: 'Har kuni avtomatik zaxira nusxa', type: 'bool' },
  { key: 'backup_keep', label: 'Saqlanadigan avtomatik nusxalar soni', type: 'number', min: 3, max: 365 },
];

router.get('/settings', (req, res) => {
  res.render('admin/settings', { pageTitle: 'Sozlamalar', fields: SETTING_FIELDS, values: settings.all(), dbDriver: db.driver });
});

router.post('/settings', (req, res) => {
  const vals = {};
  for (const f of SETTING_FIELDS.filter((x) => x.key)) {
    let v = req.body[f.key];
    if (Array.isArray(v)) v = v[v.length - 1];
    if (f.type === 'bool') v = v === '1' || v === 'on' ? '1' : '0';
    else if (f.type === 'number') {
      const n = toInt(v);
      if (n === null || n < f.min || n > f.max) {
        req.flash('error', `«${f.label}»: ${f.min}–${f.max} oralig'ida son kiriting.`);
        return res.redirect('/admin/settings');
      }
      v = String(n);
    } else if (f.type === 'float') {
      const n = parseFloat(String(v || '').replace(',', '.'));
      if (!Number.isFinite(n) || n < f.min || n > f.max) {
        req.flash('error', `«${f.label}»: ${f.min}–${f.max} oralig'ida son kiriting.`);
        return res.redirect('/admin/settings');
      }
      v = String(n);
    } else if (f.type === 'select') {
      v = f.options.some((o) => o[0] === v) ? v : f.options[0][0];
    } else v = str(v, 300);
    vals[f.key] = v;
  }
  if (+vals.jn_max + +vals.on_max + +vals.yn_max !== 100) {
    req.flash('error', "JN + ON + YN maksimal ballari yig'indisi 100 bo'lishi kerak.");
    return res.redirect('/admin/settings');
  }
  if (!/^(\d{2}:\d{2}-\d{2}:\d{2})(,\s*\d{2}:\d{2}-\d{2}:\d{2}){0,7}$/.test(vals.pair_times)) {
    req.flash('error', "Para vaqtlari formati noto'g'ri. Namuna: 08:30-09:50,10:00-11:20");
    return res.redirect('/admin/settings');
  }
  if (!vals.university_name) vals.university_name = 'ILMS Universiteti';
  if (!vals.site_name) vals.site_name = 'ILMS';
  for (const [k, v] of Object.entries(vals)) settings.set(k, v);
  audit.log(req, 'settings');
  req.flash('success', 'Sozlamalar saqlandi.');
  res.redirect('/admin/settings');
});

// Umumiy CRUD, baholash, konstruktor, davomat va qaydnoma marshrutlari
router.use(require('./academic').admin);
router.use(require('./office').admin);
router.use(require('./science')('admin'));
router.use(require('./builder')('admin'));
router.use(require('./panel')('admin'));

module.exports = router;
