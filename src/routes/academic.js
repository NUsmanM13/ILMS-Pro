'use strict';
/**
 * Universitet modullari (4.0): akademik qarzlar va qayta topshirish, apellyatsiya, transkript va diplom ilovasi,
 * o'quv reja, imtihonlar, sababli ma'lumotnomalar, avtomatik jadval, proktoring, kontrakt, turar joy,
 * kadrlar, ilmiy ishlar, buyruqlar.
 *  admin   — /admin ostida (requireAdmin admin.js da)
 *  teacher — /teacher ostida (requireTeacher teacher.js da)
 *  student — ildizda (requireStudent har bir marshrutda)
 */
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const { requireStudent } = require('../middleware/auth');
const { notFound, forbidden, toInt, str, ah } = require('../lib/util');
const { handleUpload, registerUpload } = require('../lib/upload');
const { readTable, sendXlsx } = require('../lib/xlsx');
const audit = require('../lib/audit');
const uni = require('../services/university');
const A = require('../services/academic');
const settings = require('../services/settings');
const { notify, notifyAdmins } = require('../services/notify');

const nameSql = (a = 'u') => `COALESCE(NULLIF(${a}.full_name, ''), ${a}.username)`;
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const num = (v) => {
  const s = String(v ?? '').trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : NaN;
};
const money = (n) => Math.round(n || 0).toLocaleString('ru-RU').replace(/,/g, ' ');

/* ====================================================================================
 * Umumiy ishlovchilar (admin va o'qituvchi)
 * ==================================================================================== */

/** Qayta topshirishlar ro'yxati (o'qituvchi uchun — o'z fanlari) */
function retakeList(user, { status } = {}) {
  const where = ['1=1'];
  const params = [];
  if (!user.isAdmin) {
    where.push(`(r.teacher_id = ? OR EXISTS (SELECT 1 FROM teaching_loads l WHERE l.teacher_id = ? AND l.discipline_id = r.discipline_id
                 AND l.semester_id = r.semester_id AND l.group_id = st.group_id))`);
    params.push(user.id, user.id);
  }
  if (status) { where.push('r.status = ?'); params.push(status); }
  return db.all(
    `SELECT r.*, d.name AS discipline_name, s.name AS semester_name, ${nameSql('st')} AS student_name, st.student_code, g.name AS group_name,
            ${nameSql('t')} AS teacher_name
     FROM retakes r JOIN disciplines d ON d.id = r.discipline_id JOIN semesters s ON s.id = r.semester_id
     JOIN users st ON st.id = r.student_id LEFT JOIN groups g ON g.id = st.group_id LEFT JOIN users t ON t.id = r.teacher_id
     WHERE ${where.join(' AND ')} ORDER BY CASE r.status WHEN 'scheduled' THEN 0 ELSE 1 END, r.exam_date, student_name LIMIT 500`,
    ...params,
  );
}

function canRetake(user, r) {
  if (user.isAdmin) return true;
  if (r.teacher_id === user.id) return true;
  const st = db.get('SELECT group_id FROM users WHERE id = ?', r.student_id) || {};
  return uni.teacherCan(user, r.discipline_id, st.group_id, r.semester_id);
}

function retakesPage(req, res) {
  const status = ['scheduled', 'passed', 'failed', 'absent'].includes(req.query.status) ? req.query.status : '';
  const items = retakeList(req.user, { status }).map((r) => ({ ...r, scale: uni.gradeScale(r.discipline_id) }));
  res.render('academic/retakes', { pageTitle: 'Qayta topshirish', items, status, RS: A.RETAKE_STATUS });
}

function retakeGrade(req, res, next) {
  const r = db.get('SELECT * FROM retakes WHERE id = ?', toInt(req.params.id));
  if (!r || !canRetake(req.user, r)) return next(notFound('Qayta topshirish topilmadi'));
  const back = `${res.locals.base}/retakes`;
  const absent = req.body.absent === '1';
  const vals = { jn: num(req.body.jn), on: num(req.body.on), yn: num(req.body.yn) };
  if (Object.values(vals).some((v) => Number.isNaN(v))) {
    req.flash('error', "Ballar noto'g'ri kiritildi.");
    return res.redirect(back);
  }
  const out = A.gradeRetake(r.id, { ...vals, status: absent ? 'absent' : undefined });
  if (out.errors) {
    req.flash('error', `Ruxsat etilgan oraliq: ${out.errors.join(', ')}`);
    return res.redirect(back);
  }
  audit.log(req, 'grades', 'retakes', r.id, `${A.RETAKE_STATUS[out.status]} ${out.total ?? ''}`);
  if (out.status !== 'scheduled') {
    const d = db.get('SELECT name FROM disciplines WHERE id = ?', r.discipline_id) || {};
    notify(r.student_id, 'Qayta topshirish natijasi', `${d.name}: ${A.RETAKE_STATUS[out.status]}${out.total !== null ? ` (${out.total} ball)` : ''}`, '/transcript');
  }
  req.flash('success', `Natija saqlandi: ${A.RETAKE_STATUS[out.status]}${out.total !== null && out.total !== undefined ? ` — ${out.total} ball` : ''}.`);
  res.redirect(back);
}

/** Apellyatsiyalar (o'qituvchi — o'z fanlari bo'yicha) */
function appealList(user, status) {
  const where = ['1=1'];
  const params = [];
  if (!user.isAdmin) {
    where.push(`EXISTS (SELECT 1 FROM teaching_loads l WHERE l.teacher_id = ? AND l.discipline_id = a.discipline_id AND l.semester_id = a.semester_id AND l.group_id = st.group_id)`);
    params.push(user.id);
  }
  if (status) { where.push('a.status = ?'); params.push(status); }
  return db.all(
    `SELECT a.*, d.name AS discipline_name, s.name AS semester_name, ${nameSql('st')} AS student_name, g.name AS group_name, st.group_id,
            ${nameSql('rv')} AS reviewer_name
     FROM appeals a JOIN disciplines d ON d.id = a.discipline_id JOIN semesters s ON s.id = a.semester_id JOIN users st ON st.id = a.student_id
     LEFT JOIN groups g ON g.id = st.group_id LEFT JOIN users rv ON rv.id = a.reviewed_by
     WHERE ${where.join(' AND ')} ORDER BY CASE a.status WHEN 'pending' THEN 0 ELSE 1 END, a.id DESC LIMIT 300`,
    ...params,
  ).map((a) => ({ ...a, scale: uni.gradeScale(a.discipline_id) }));
}

function appealsPage(req, res) {
  const status = ['pending', 'accepted', 'rejected'].includes(req.query.status) ? req.query.status : '';
  res.render('academic/appeals', { pageTitle: 'Apellyatsiyalar', items: appealList(req.user, status), status, AS: A.APPEAL_STATUS, AC: A.APPEAL_COMPONENTS });
}

function appealReview(req, res, next) {
  const a = appealList(req.user, '').find((x) => x.id === toInt(req.params.id));
  if (!a) return next(notFound('Apellyatsiya topilmadi'));
  const back = `${res.locals.base}/appeals`;
  if (a.status !== 'pending') { req.flash('error', "Bu ariza allaqachon ko'rib chiqilgan."); return res.redirect(back); }
  const lock = db.get('SELECT 1 FROM gradebook_locks WHERE semester_id = ? AND discipline_id = ? AND group_id = ?', a.semester_id, a.discipline_id, a.group_id);
  const action = req.body.action === 'accept' ? 'accepted' : 'rejected';
  const decision = str(req.body.decision, 2000);
  if (!decision) { req.flash('error', "Qaror matnini (asoslash) yozing."); return res.redirect(back); }
  let newValue = null;
  if (action === 'accepted') {
    newValue = num(req.body.new_value);
    const max = { jn: a.scale.jn, on: a.scale.on1, on2: a.scale.on2, yn: a.scale.yn }[a.component];
    if (!max) { req.flash('error', "Bu fanda ushbu nazorat turi yo'q."); return res.redirect(back); }
    if (newValue === null || Number.isNaN(newValue) || newValue < 0 || newValue > max) { req.flash('error', `Yangi ball 0–${max} oralig'ida bo'lishi kerak.`); return res.redirect(back); }
    if (lock && !req.user.isAdmin) { req.flash('error', "Qaydnoma yopilgan — ballni faqat administrator o'zgartira oladi."); return res.redirect(back); }
  }
  const col = { jn: 'jn', on: 'on_ball', on2: 'on2', yn: 'yn' }[a.component];
  db.tx(() => {
    const g = db.get('SELECT * FROM grades WHERE semester_id = ? AND discipline_id = ? AND student_id = ?', a.semester_id, a.discipline_id, a.student_id);
    const old = g ? g[col] : null;
    if (action === 'accepted') {
      if (g) db.run(`UPDATE grades SET ${col} = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`, newValue, req.user.id, g.id);
      else db.run(`INSERT INTO grades (semester_id, discipline_id, student_id, ${col}, updated_by) VALUES (?, ?, ?, ?, ?)`, a.semester_id, a.discipline_id, a.student_id, newValue, req.user.id);
    }
    db.run("UPDATE appeals SET status = ?, old_value = ?, new_value = ?, decision = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?",
      action, old, newValue, decision, req.user.id, a.id);
  });
  audit.log(req, 'grades', 'appeals', a.id, `${A.APPEAL_STATUS[action]} ${newValue ?? ''}`);
  notify(a.student_id, `Apellyatsiya: ${A.APPEAL_STATUS[action]}`, `${a.discipline_name} — ${decision.slice(0, 120)}`, '/appeals');
  req.flash('success', `Ariza: ${A.APPEAL_STATUS[action]}.`);
  res.redirect(back);
}

/** Proktoring hisobotini ko'rish huquqi */
function proctorSession(user, id) {
  const s = db.get(
    `SELECT es.*, sj.name AS subject_name, sj.owner_id, sj.proctoring, ${nameSql()} AS student_name, g.name AS group_name
     FROM exam_sessions es JOIN subjects sj ON sj.id = es.subject_id JOIN users u ON u.id = es.user_id LEFT JOIN groups g ON g.id = u.group_id
     WHERE es.id = ?`, id,
  );
  if (!s) return null;
  if (!user.isAdmin && s.owner_id !== user.id) return null;
  return s;
}

function proctorPage(req, res, next) {
  const s = proctorSession(req.user, toInt(req.params.id));
  if (!s) return next(notFound('Imtihon topilmadi'));
  const events = db.all('SELECT * FROM exam_events WHERE session_id = ? ORDER BY id', s.id);
  res.render('academic/proctor', { pageTitle: `Proktoring: ${s.student_name}`, s, events });
}

function proctorFile(req, res, next) {
  const ev = db.get('SELECT * FROM exam_events WHERE id = ?', toInt(req.params.ev));
  if (!ev || !ev.file_id || !proctorSession(req.user, ev.session_id)) return next(notFound());
  const up = db.get('SELECT * FROM uploads WHERE id = ?', ev.file_id);
  if (!up) return next(notFound());
  res.set('Cache-Control', 'private, max-age=3600');
  res.type('image/jpeg');
  res.sendFile(path.join(config.UPLOAD_DIR, up.path));
}

/** Transkript / diplom ilovasi (admin; o'qituvchi — o'z guruhlari talabasi) */
function transcriptPage(req, res, next, studentId) {
  const t = A.transcript(studentId);
  if (!t || t.student.role !== 'student') return next(notFound('Talaba topilmadi'));
  const mode = req.query.diploma === '1' ? 'diploma' : 'transcript';
  res.render('academic/transcript', {
    pageTitle: mode === 'diploma' ? 'Diplom ilovasi' : 'Akademik transkript', t, mode,
    bare: req.query.print === '1', print: req.query.print === '1', CT: A.CONTROL_TYPES, SS: A.STUDENT_STATUS,
  });
}

/* ====================================================================================
 * ADMIN
 * ==================================================================================== */
const admin = express.Router();
admin.use((req, res, next) => {
  res.locals.base = '/admin';
  next();
});

/* ---------- Akademik qarzlar ---------- */
admin.get('/debts', (req, res) => {
  const semesters = db.all('SELECT * FROM semesters ORDER BY start_date DESC');
  const groups = db.all('SELECT id, name FROM groups ORDER BY name');
  const semesterId = toInt(req.query.semester) || null;
  const groupId = toInt(req.query.group) || null;
  const items = A.debts({ semesterId, groupId });
  const teachers = db.all(`SELECT id, ${nameSql('users')} AS name FROM users WHERE role IN ('teacher', 'admin') AND is_active = 1 ORDER BY name`);
  if (req.query.format === 'xlsx') {
    const rows = [['Talaba', 'Talaba ID', 'Guruh', 'Semestr', 'Fan', 'Kredit', 'Jami', 'Sabab', 'Urinishlar']];
    items.forEach((d) => rows.push([d.student_name, d.student_code, d.group_name, d.semester_name, d.discipline_name, d.credits, d.total ?? '', d.reason, d.attempts.length]));
    return sendXlsx(res, 'Akademik_qarzdorlar.xlsx', [{ name: 'Qarzdorlar', rows, widths: [30, 14, 10, 34, 34, 8, 8, 22, 10] }]);
  }
  const teacherFor = (d) => (db.get("SELECT teacher_id FROM teaching_loads WHERE semester_id = ? AND discipline_id = ? AND group_id = ? ORDER BY CASE lesson_type WHEN 'lecture' THEN 0 ELSE 1 END LIMIT 1", d.semester_id, d.discipline_id, d.group_id) || {}).teacher_id;
  res.render('academic/debts', { pageTitle: 'Akademik qarzdorlar', items: items.map((d) => ({ ...d, default_teacher: teacherFor(d) })), semesters, groups, semesterId, groupId, teachers, today: uni.today() });
});

admin.post('/debts/schedule', (req, res) => {
  const ids = [].concat(req.body.key || []).slice(0, 500);
  const examDate = isDate(req.body.exam_date) ? req.body.exam_date : '';
  if (!ids.length || !examDate) {
    req.flash('error', 'Talabalarni belgilang va qayta topshirish sanasini kiriting.');
    return res.redirect('/admin/debts');
  }
  let n = 0;
  db.tx(() => {
    for (const key of ids) {
      const [sem, disc, st] = String(key).split('-').map(Number);
      if (!sem || !disc || !st) continue;
      if (db.get("SELECT 1 FROM retakes WHERE semester_id = ? AND discipline_id = ? AND student_id = ? AND status = 'scheduled'", sem, disc, st)) continue;
      const teacher = toInt(req.body[`teacher_${key}`]) || toInt(req.body.teacher_id) || null;
      A.scheduleRetake({ semesterId: sem, disciplineId: disc, studentId: st, examDate, teacherId: teacher });
      const d = db.get('SELECT name FROM disciplines WHERE id = ?', disc) || {};
      notify(st, 'Qayta topshirish belgilandi', `${d.name}: ${examDate}`, '/exams');
      if (teacher) notify(teacher, 'Qayta topshirish', `${d.name}: ${examDate}`, '/teacher/retakes');
      n++;
    }
  });
  audit.log(req, 'create', 'retakes', null, `${n} ta`);
  req.flash('success', `${n} ta qayta topshirish belgilandi (${examDate}).`);
  res.redirect('/admin/retakes');
});

admin.get('/retakes', retakesPage);
admin.post('/retakes/:id', retakeGrade);
admin.post('/retakes/:id/delete', (req, res) => {
  db.run("DELETE FROM retakes WHERE id = ? AND status = 'scheduled'", toInt(req.params.id));
  req.flash('success', "Qayta topshirish bekor qilindi.");
  res.redirect('/admin/retakes');
});

/* ---------- Apellyatsiya ---------- */
admin.get('/appeals', appealsPage);
admin.post('/appeals/:id', appealReview);

/* ---------- Transkript va o'quv reja ---------- */
admin.get('/transcript/:id', (req, res, next) => transcriptPage(req, res, next, toInt(req.params.id)));

admin.get('/curriculum/:direction', (req, res, next) => {
  const dir = db.get('SELECT d.*, f.name AS faculty_name FROM directions d LEFT JOIN faculties f ON f.id = d.faculty_id WHERE d.id = ?', toInt(req.params.direction));
  if (!dir) return next(notFound("Yo'nalish topilmadi"));
  const plan = A.curriculumFor(dir.id);
  const directions = db.all('SELECT id, name FROM directions ORDER BY name');
  res.render('academic/curriculum', { pageTitle: `O'quv reja: ${dir.name}`, dir, plan, directions, CT: A.CONTROL_TYPES, studentView: false, status: null });
});
admin.get('/curriculum', (req, res) => {
  const d = db.get('SELECT id FROM directions ORDER BY id LIMIT 1');
  res.redirect(d ? `/admin/curriculum/${d.id}` : '/admin/r/directions');
});

/* ---------- Avtomatik jadval ---------- */
admin.post('/schedule-auto', (req, res) => {
  const groupId = toInt(req.body.group_id);
  const maxPair = Math.min(7, Math.max(2, toInt(req.body.max_pair, 4)));
  const r = A.autoSchedule(groupId, { maxPair });
  audit.log(req, 'schedule', 'groups', groupId, `avto: ${r.placed}`);
  if (r.failed.length) req.flash('error', `Joylashtirilmadi (bo'sh vaqt yo'q): ${r.failed.join(', ')}`);
  req.flash('success', `${r.placed} ta dars avtomatik joylashtirildi.`);
  res.redirect(`/admin/schedule?group=${groupId}`);
});
admin.post('/schedule-clear', (req, res) => {
  const groupId = toInt(req.body.group_id);
  const sem = uni.currentSemester();
  const r = db.run('DELETE FROM schedule WHERE load_id IN (SELECT id FROM teaching_loads WHERE group_id = ? AND semester_id = ?)', groupId, sem ? sem.id : 0);
  audit.log(req, 'delete', 'schedule', groupId, `${r.changes} ta`);
  req.flash('success', `Guruh jadvali tozalandi (${r.changes} ta dars).`);
  res.redirect(`/admin/schedule?group=${groupId}`);
});

/* ---------- Sababli ma'lumotnomalar ---------- */
admin.get('/excuses', (req, res) => {
  const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : '';
  const items = db.all(
    `SELECT e.*, ${nameSql()} AS student_name, g.name AS group_name, up.original_name, ${nameSql('rv')} AS reviewer_name
     FROM absence_excuses e JOIN users u ON u.id = e.student_id LEFT JOIN groups g ON g.id = u.group_id
     LEFT JOIN uploads up ON up.id = e.file_id LEFT JOIN users rv ON rv.id = e.reviewed_by
     WHERE (? = '' OR e.status = ?) ORDER BY CASE e.status WHEN 'pending' THEN 0 ELSE 1 END, e.id DESC LIMIT 300`,
    status, status,
  ).map((e) => ({
    ...e,
    absences: db.value(
      `SELECT COUNT(*) FROM attendance a JOIN attendance_sessions s ON s.id = a.session_id WHERE a.student_id = ? AND a.status = 'absent' AND s.date BETWEEN ? AND ?`,
      e.student_id, e.date_from, e.date_to,
    ),
  }));
  res.render('academic/excuses-admin', { pageTitle: "Sababli qoldirish ma'lumotnomalari", items, status, EK: A.EXCUSE_KINDS, ES: A.EXCUSE_STATUS });
});

admin.post('/excuses/:id/:action', (req, res, next) => {
  const e = db.get('SELECT * FROM absence_excuses WHERE id = ?', toInt(req.params.id));
  if (!e) return next(notFound());
  if (e.status !== 'pending') { req.flash('error', "Bu ma'lumotnoma allaqachon ko'rib chiqilgan."); return res.redirect('/admin/excuses'); }
  const approve = req.params.action === 'approve';
  db.run("UPDATE absence_excuses SET status = ?, comment = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?",
    approve ? 'approved' : 'rejected', str(req.body.comment, 500), req.user.id, e.id);
  const changed = approve ? A.applyExcuse(e.id) : 0;
  audit.log(req, 'attendance', 'absence_excuses', e.id, approve ? `tasdiqlandi, ${changed} ta dars` : 'rad etildi');
  notify(e.student_id, approve ? "Ma'lumotnoma tasdiqlandi" : "Ma'lumotnoma rad etildi",
    approve ? `${e.date_from} — ${e.date_to}: ${changed} ta dars «sababli» deb belgilandi.` : str(req.body.comment, 200) || 'Batafsil — dekanatda.', '/excuses');
  req.flash('success', approve ? `Tasdiqlandi: ${changed} ta NB «sababli» ga o'zgartirildi.` : "Ma'lumotnoma rad etildi.");
  res.redirect('/admin/excuses');
});

/* ---------- Kontrakt (moliya) ---------- */
function financeRows(year, groupId) {
  return db.all(
    `SELECT c.*, ${nameSql()} AS student_name, u.student_code, g.name AS group_name, g.id AS group_id
     FROM contracts c JOIN users u ON u.id = c.student_id LEFT JOIN groups g ON g.id = u.group_id
     WHERE c.academic_year = ? AND (? = 0 OR u.group_id = ?) ORDER BY g.name, student_name`,
    year, groupId || 0, groupId || 0,
  ).map((c) => ({ ...c, ...A.contractBalance(c) }));
}

admin.get('/finance', (req, res) => {
  const years = db.all('SELECT DISTINCT academic_year FROM contracts ORDER BY academic_year DESC').map((r) => r.academic_year);
  const cur = A.currentAcademicYear();
  if (!years.includes(cur)) years.unshift(cur);
  const year = years.includes(req.query.year) ? req.query.year : cur;
  const groupId = toInt(req.query.group) || 0;
  const filter = ['debt', 'paid'].includes(req.query.filter) ? req.query.filter : '';
  let rows = financeRows(year, groupId);
  if (filter === 'debt') rows = rows.filter((r) => r.debt > 0);
  if (filter === 'paid') rows = rows.filter((r) => r.debt === 0);
  const sum = rows.reduce((a, r) => ({ due: a.due + r.due, paid: a.paid + r.paid, debt: a.debt + r.debt }), { due: 0, paid: 0, debt: 0 });
  const byGroup = {};
  for (const r of financeRows(year, 0)) {
    const g = (byGroup[r.group_name || '—'] ||= { due: 0, paid: 0, debt: 0, n: 0 });
    g.due += r.due; g.paid += r.paid; g.debt += r.debt; g.n++;
  }
  if (req.query.format === 'xlsx') {
    const x = [['Talaba', 'Talaba ID', 'Guruh', 'Shartnoma №', 'Turi', 'Summa', 'Imtiyoz %', "To'lanishi kerak", "To'langan", 'Qarz', "To'lov muddati"]];
    rows.forEach((r) => x.push([r.student_name, r.student_code, r.group_name, r.number, A.CONTRACT_KINDS[r.kind], r.amount, r.discount_percent, r.due, r.paid, r.debt, r.due_date]));
    return sendXlsx(res, `Kontrakt_${year}.xlsx`, [{ name: year, rows: x, widths: [30, 14, 10, 14, 16, 14, 10, 16, 14, 14, 14] }]);
  }
  const groups = db.all('SELECT id, name FROM groups ORDER BY name');
  res.render('academic/finance', { pageTitle: "To'lov-kontrakt", rows, sum, byGroup, years, year, groupId, groups, filter, CK: A.CONTRACT_KINDS, money, result: null });
});

admin.post('/finance/import', handleUpload('file', { tables: true }), (req, res) => {
  const year = /^\d{4}-\d{4}$/.test(req.query.year || '') ? req.query.year : A.currentAcademicYear();
  const result = { added: 0, errors: [] };
  if (!req.file) { req.flash('error', 'Excel (.xlsx) yoki CSV faylni tanlang.'); return res.redirect('/admin/finance'); }
  let rows = [];
  try { rows = readTable(fs.readFileSync(req.file.path), req.file.originalname); } catch (e) { result.errors.push(`Faylni o'qib bo'lmadi: ${e.message}`); }
  fs.unlink(req.file.path, () => {});
  const head = (rows[0] || []).map((h) => String(h).toLowerCase().replace(/[^a-zа-яёўқғҳ0-9]/g, ''));
  const col = (keys) => head.findIndex((h) => keys.some((k) => h.includes(k)));
  const c = { who: col(['talabaid', 'talabakodi', 'id', 'login']), amount: col(['summa', 'amount', 'сумма']), date: col(['sana', 'date', 'дата']), doc: col(['hujjat', 'doc', 'raqam', 'документ']) };
  if (c.who < 0 || c.amount < 0) result.errors.push("Sarlavhada «Talaba ID» (yoki «Login») va «Summa» ustunlari bo'lishi kerak.");
  else {
    db.tx(() => {
      rows.slice(1).forEach((r, i) => {
        const who = String(r[c.who] ?? '').trim();
        const amount = Number(String(r[c.amount] ?? '').replace(/\s/g, '').replace(',', '.'));
        let date = c.date >= 0 ? String(r[c.date] ?? '').trim() : uni.today();
        if (/^\d{2}\.\d{2}\.\d{4}$/.test(date)) date = date.split('.').reverse().join('-');
        if (/^\d{5}$/.test(date)) date = new Date(Date.UTC(1899, 11, 30) + Number(date) * 86400000).toISOString().slice(0, 10);
        if (!who) return;
        if (!Number.isFinite(amount) || amount <= 0) return result.errors.push(`${i + 2}-qator: summa noto'g'ri.`);
        if (!isDate(date)) return result.errors.push(`${i + 2}-qator: sana noto'g'ri (YYYY-MM-DD yoki DD.MM.YYYY).`);
        const u = db.get("SELECT id FROM users WHERE role = 'student' AND (student_code = ? OR username = ?)", who, who);
        if (!u) return result.errors.push(`${i + 2}-qator: «${who}» talaba topilmadi.`);
        const ct = db.get('SELECT id FROM contracts WHERE student_id = ? AND academic_year = ?', u.id, year);
        if (!ct) return result.errors.push(`${i + 2}-qator: «${who}» uchun ${year} shartnomasi yo'q.`);
        const doc = c.doc >= 0 ? String(r[c.doc] ?? '').slice(0, 60) : '';
        if (doc && db.get('SELECT 1 FROM payments WHERE contract_id = ? AND doc_no = ?', ct.id, doc)) return result.errors.push(`${i + 2}-qator: ${doc} hujjat allaqachon kiritilgan.`);
        db.run("INSERT INTO payments (contract_id, amount, paid_at, doc_no, method, created_by) VALUES (?, ?, ?, ?, 'bank', ?)", ct.id, amount, date, doc, req.user.id);
        result.added++;
      });
    });
  }
  audit.log(req, 'import', 'payments', null, `${result.added} ta`);
  if (result.errors.length) req.flash('error', `Xatolar (${result.errors.length}): ${result.errors.slice(0, 8).join(' ')}`);
  req.flash('success', `${result.added} ta to'lov import qilindi.`);
  res.redirect(`/admin/finance?year=${year}`);
});

admin.get('/finance/template', (req, res) => {
  sendXlsx(res, "To'lovlar_shablon.xlsx", [{ name: "To'lovlar", rows: [['Talaba ID', 'Summa', 'Sana', 'Hujjat raqami'], ['3412300101', 4500000, uni.today(), 'P-000123']], widths: [16, 14, 14, 18] }]);
});

/* ---------- Turar joy ---------- */
admin.get('/dorm', (req, res) => {
  const buildings = db.all('SELECT * FROM dorm_buildings ORDER BY name');
  const bId = toInt(req.query.building) || (buildings[0] || {}).id || 0;
  const rooms = db.all('SELECT * FROM dorm_rooms WHERE building_id = ? ORDER BY floor, number', bId).map((r) => ({
    ...r,
    residents: db.all(
      `SELECT x.*, ${nameSql()} AS name, g.name AS group_name FROM dorm_residents x JOIN users u ON u.id = x.student_id LEFT JOIN groups g ON g.id = u.group_id
       WHERE x.room_id = ? AND x.status = 'living' ORDER BY name`, r.id,
    ),
  }));
  const stats = buildings.map((b) => ({
    ...b,
    cap: db.value('SELECT COALESCE(SUM(capacity), 0) FROM dorm_rooms WHERE building_id = ?', b.id),
    living: db.value("SELECT COUNT(*) FROM dorm_residents x JOIN dorm_rooms r ON r.id = x.room_id WHERE r.building_id = ? AND x.status = 'living'", b.id),
  }));
  const waiting = db.all(
    `SELECT u.id, ${nameSql()} AS name, g.name AS group_name FROM users u LEFT JOIN groups g ON g.id = u.group_id
     WHERE u.role = 'student' AND u.is_active = 1 AND COALESCE(u.status, 'active') = 'active'
       AND NOT EXISTS (SELECT 1 FROM dorm_residents x WHERE x.student_id = u.id AND x.status = 'living') ORDER BY name LIMIT 500`,
  );
  if (req.query.format === 'xlsx') {
    const x = [['Bino', 'Xona', 'Qavat', 'Talaba', 'Guruh', 'Joylashgan']];
    const b = buildings.find((y) => y.id === bId) || {};
    rooms.forEach((r) => r.residents.forEach((p) => x.push([b.name, r.number, r.floor, p.name, p.group_name, p.check_in])));
    return sendXlsx(res, 'Turar_joy.xlsx', [{ name: 'Yashovchilar', rows: x, widths: [24, 8, 7, 30, 10, 12] }]);
  }
  res.render('academic/dorm', { pageTitle: 'Talabalar turar joyi', buildings: stats, bId, rooms, waiting, today: uni.today() });
});

admin.post('/dorm/place', (req, res) => {
  const roomId = toInt(req.body.room_id);
  const studentId = toInt(req.body.student_id);
  const room = db.get('SELECT * FROM dorm_rooms WHERE id = ?', roomId);
  const back = `/admin/dorm?building=${room ? room.building_id : ''}`;
  if (!room || !studentId) { req.flash('error', 'Xona va talabani tanlang.'); return res.redirect(back); }
  const busy = db.value("SELECT COUNT(*) FROM dorm_residents WHERE room_id = ? AND status = 'living'", roomId);
  if (busy >= room.capacity) { req.flash('error', "Xonada bo'sh joy yo'q."); return res.redirect(back); }
  if (db.get("SELECT 1 FROM dorm_residents WHERE student_id = ? AND status = 'living'", studentId)) { req.flash('error', 'Talaba allaqachon joylashtirilgan.'); return res.redirect(back); }
  const b = db.get('SELECT gender FROM dorm_buildings WHERE id = ?', room.building_id);
  const st = db.get('SELECT gender FROM users WHERE id = ?', studentId) || {};
  if (b.gender !== 'mixed' && st.gender && st.gender !== b.gender) { req.flash('error', 'Bino talaba jinsiga mos emas.'); return res.redirect(back); }
  db.run("INSERT INTO dorm_residents (room_id, student_id, check_in, status) VALUES (?, ?, ?, 'living')", roomId, studentId, uni.today());
  notify(studentId, 'Turar joyga joylashtirildingiz', `${room.number}-xona`, '/dorm');
  audit.log(req, 'create', 'dorm_residents', studentId, `${room.number}`);
  req.flash('success', 'Talaba joylashtirildi.');
  res.redirect(back);
});

admin.post('/dorm/checkout/:id', (req, res) => {
  const x = db.get('SELECT x.*, r.building_id FROM dorm_residents x JOIN dorm_rooms r ON r.id = x.room_id WHERE x.id = ?', toInt(req.params.id));
  if (x) db.run("UPDATE dorm_residents SET status = 'left', check_out = ? WHERE id = ?", uni.today(), x.id);
  req.flash('success', 'Talaba turar joydan chiqarildi.');
  res.redirect(`/admin/dorm?building=${x ? x.building_id : ''}`);
});

/* ---------- Kadrlar ---------- */
const DEGREE = { phd: 'PhD', dsc: 'DSc', candidate: 'Fan nomzodi' };
const TITLE = { docent: 'Dotsent', professor: 'Professor', senior: 'Katta ilmiy xodim' };
const EMPLOY = { main: 'Asosiy', internal: "Ichki o'rindosh", external: "Tashqi o'rindosh", hourly: 'Soatbay' };

admin.get('/hr', (req, res) => {
  const sem = uni.currentSemester();
  const depId = toInt(req.query.department) || 0;
  const norm = settings.int('rate_hours', 300);
  const staff = db.all(
    `SELECT u.*, d.name AS department_name,
            (SELECT COALESCE(SUM(l.hours), 0) FROM teaching_loads l WHERE l.teacher_id = u.id AND l.semester_id = ?) AS load_hours,
            (SELECT COUNT(*) FROM publications p WHERE p.author_id = u.id) AS pubs,
            (SELECT COUNT(*) FROM publications p WHERE p.author_id = u.id AND p.indexing IN ('scopus', 'wos')) AS pubs_int
     FROM users u LEFT JOIN departments d ON d.id = u.department_id
     WHERE u.role IN ('teacher', 'admin') AND (? = 0 OR u.department_id = ?) ORDER BY d.name, u.full_name`,
    sem ? sem.id : 0, depId, depId,
  ).map((u) => ({ ...u, norm_hours: Math.round((u.rate || 0) * norm), load_percent: u.rate ? Math.round((u.load_hours / ((u.rate || 1) * norm)) * 100) : null }));
  const teachers = staff.filter((u) => u.role === 'teacher');
  const sum = {
    total: teachers.length,
    degreed: teachers.filter((u) => u.degree).length,
    professors: teachers.filter((u) => u.academic_title === 'professor').length,
    docents: teachers.filter((u) => u.academic_title === 'docent').length,
  };
  if (req.query.format === 'xlsx') {
    const x = [['F.I.Sh', 'Kafedra', 'Lavozim', 'Ilmiy daraja', 'Ilmiy unvon', 'Ish turi', 'Stavka', 'Ishga kirgan', 'Yuklama (soat)', 'Me\'yor (soat)', 'Nashrlar', 'Scopus/WoS']];
    staff.forEach((u) => x.push([u.full_name || u.username, u.department_name || '', u.position, DEGREE[u.degree] || '', TITLE[u.academic_title] || '', EMPLOY[u.employment] || '', u.rate ?? '', u.hire_date, u.load_hours, u.norm_hours, u.pubs, u.pubs_int]));
    return sendXlsx(res, 'Kadrlar.xlsx', [{ name: 'Xodimlar', rows: x, widths: [32, 28, 20, 12, 12, 14, 8, 12, 12, 12, 9, 10] }]);
  }
  const departments = db.all('SELECT id, name FROM departments ORDER BY name');
  res.render('academic/hr', { pageTitle: 'Kadrlar', staff, sum, departments, depId, sem, norm, DEGREE, TITLE, EMPLOY });
});

/* ---------- Ilmiy ishlar ---------- */
admin.get('/research', (req, res) => {
  const year = toInt(req.query.year) || 0;
  const list = db.all(
    `SELECT p.*, ${nameSql()} AS author_name, d.name AS department_name FROM publications p JOIN users u ON u.id = p.author_id
     LEFT JOIN departments d ON d.id = u.department_id WHERE (? = 0 OR p.year = ?) ORDER BY p.year DESC, p.id DESC`,
    year, year,
  );
  if (req.query.format === 'xlsx') {
    const x = [['Muallif', 'Kafedra', 'Nomi', 'Turi', 'Nashr', 'Yil', 'Indeksatsiya', 'Hammualliflar', 'DOI']];
    list.forEach((p) => x.push([p.author_name, p.department_name || '', p.title, A.PUB_KINDS[p.kind], p.venue, p.year, A.PUB_INDEX[p.indexing], p.coauthors, p.doi]));
    return sendXlsx(res, 'Ilmiy_ishlar.xlsx', [{ name: 'Nashrlar', rows: x, widths: [28, 26, 50, 14, 30, 6, 14, 30, 20] }]);
  }
  const byIndex = {};
  const byKind = {};
  const byDep = {};
  for (const p of list) {
    byIndex[p.indexing] = (byIndex[p.indexing] || 0) + 1;
    byKind[p.kind] = (byKind[p.kind] || 0) + 1;
    byDep[p.department_name || '—'] = (byDep[p.department_name || '—'] || 0) + 1;
  }
  const years = db.all('SELECT DISTINCT year FROM publications ORDER BY year DESC').map((r) => r.year);
  res.render('academic/research', { pageTitle: 'Ilmiy ishlar', list, byIndex, byKind, byDep, years, year, PK: A.PUB_KINDS, PI: A.PUB_INDEX });
});

/* ---------- Buyruqlar ---------- */
function orderCtx(id) {
  const o = db.get('SELECT * FROM orders WHERE id = ?', id);
  if (!o) return null;
  o.items = db.all(
    `SELECT i.*, ${nameSql()} AS student_name, u.student_code, u.status, g.name AS group_name, ng.name AS new_group_name, pg.name AS prev_group_name
     FROM order_items i JOIN users u ON u.id = i.student_id LEFT JOIN groups g ON g.id = u.group_id
     LEFT JOIN groups ng ON ng.id = i.new_group_id LEFT JOIN groups pg ON pg.id = i.prev_group_id WHERE i.order_id = ? ORDER BY student_name`,
    o.id,
  );
  return o;
}

admin.get('/orders/:id', (req, res, next) => {
  const o = orderCtx(toInt(req.params.id));
  if (!o) return next(notFound('Buyruq topilmadi'));
  const students = db.all(`SELECT u.id, ${nameSql()} AS name, g.name AS group_name, u.status FROM users u LEFT JOIN groups g ON g.id = u.group_id WHERE u.role = 'student' ORDER BY name`);
  const groups = db.all('SELECT id, name, course_year FROM groups ORDER BY name');
  res.render('academic/order', {
    pageTitle: `Buyruq № ${o.number}`, o, students, groups, OK: A.ORDER_KINDS, SS: A.STUDENT_STATUS,
    bare: req.query.print === '1', print: req.query.print === '1', universityName: settings.get('university_name'),
  });
});

admin.post('/orders/:id/items', (req, res, next) => {
  const o = db.get('SELECT * FROM orders WHERE id = ?', toInt(req.params.id));
  if (!o) return next(notFound());
  if (o.applied_at) { req.flash('error', "Qo'llangan buyruqni o'zgartirib bo'lmaydi."); return res.redirect(`/admin/orders/${o.id}`); }
  const ids = [].concat(req.body.student_id || []).map(toInt).filter(Boolean);
  const newGroup = toInt(req.body.new_group_id) || null;
  if (['transfer_group', 'next_course'].includes(o.kind) && !newGroup) { req.flash('error', 'Yangi guruhni tanlang.'); return res.redirect(`/admin/orders/${o.id}`); }
  let n = 0;
  for (const id of ids) {
    if (db.get('SELECT 1 FROM order_items WHERE order_id = ? AND student_id = ?', o.id, id)) continue;
    db.run('INSERT INTO order_items (order_id, student_id, new_group_id, note) VALUES (?, ?, ?, ?)', o.id, id, newGroup, str(req.body.note, 255));
    n++;
  }
  req.flash('success', `${n} ta talaba qo'shildi.`);
  res.redirect(`/admin/orders/${o.id}`);
});

admin.post('/orders/:id/items/:item/delete', (req, res) => {
  db.run('DELETE FROM order_items WHERE id = ? AND order_id = ? AND (SELECT applied_at FROM orders WHERE id = ?) IS NULL', toInt(req.params.item), toInt(req.params.id), toInt(req.params.id));
  res.redirect(`/admin/orders/${toInt(req.params.id)}`);
});

admin.post('/orders/:id/apply', (req, res) => {
  const r = A.applyOrder(toInt(req.params.id), req.user.id);
  if (r.error) req.flash('error', r.error);
  else {
    audit.log(req, 'update', 'orders', toInt(req.params.id), `qo'llandi: ${r.applied}`);
    req.flash('success', `Buyruq qo'llandi: ${r.applied} ta talaba ma'lumoti yangilandi.`);
  }
  res.redirect(`/admin/orders/${toInt(req.params.id)}`);
});

/* ---------- Proktoring ---------- */
admin.get('/proctor/:id', proctorPage);
admin.get('/proctor-file/:ev', proctorFile);

/* ====================================================================================
 * O'QITUVCHI
 * ==================================================================================== */
const teacher = express.Router();
function teacherBadges(req, res, next) {
  res.locals.pendingRetakes = db.value(
    `SELECT COUNT(*) FROM retakes r JOIN users st ON st.id = r.student_id WHERE r.status = 'scheduled' AND (r.teacher_id = ? OR EXISTS (
       SELECT 1 FROM teaching_loads l WHERE l.teacher_id = ? AND l.discipline_id = r.discipline_id AND l.semester_id = r.semester_id AND l.group_id = st.group_id))`,
    req.user.id, req.user.id,
  );
  res.locals.pendingAppealsT = appealList(req.user, 'pending').length;
  next();
}
teacher.use((req, res, next) => {
  res.locals.base = '/teacher';
  next();
});
teacher.get('/retakes', retakesPage);
teacher.post('/retakes/:id', retakeGrade);
teacher.get('/appeals', appealsPage);
teacher.post('/appeals/:id', appealReview);
teacher.get('/exams', (req, res) => {
  const items = A.examsFor({ teacherId: req.user.id, from: uni.addDays(uni.today(), -30) });
  res.render('academic/exams', { pageTitle: 'Imtihonlar', items, retakes: retakeList(req.user, { status: 'scheduled' }), EK: A.EXAM_KINDS, EF: A.EXAM_FORMS, studentView: false });
});
teacher.get('/transcript/:id', (req, res, next) => {
  const st = db.get("SELECT group_id FROM users WHERE id = ? AND role = 'student'", toInt(req.params.id));
  const sem = uni.currentSemester();
  if (!st || !db.get('SELECT 1 FROM teaching_loads WHERE teacher_id = ? AND group_id = ? AND semester_id = ?', req.user.id, st.group_id, sem ? sem.id : 0)) return next(forbidden('Bu talaba sizning guruhlaringizda emas'));
  transcriptPage(req, res, next, toInt(req.params.id));
});
teacher.get('/proctor/:id', proctorPage);
teacher.get('/proctor-file/:ev', proctorFile);

/* ====================================================================================
 * TALABA
 * ==================================================================================== */
const student = express.Router();

student.get('/exams', requireStudent, (req, res) => {
  const items = req.user.group_id ? A.examsFor({ groupId: req.user.group_id, from: uni.addDays(uni.today(), -60) }) : [];
  const retakes = db.all(
    `SELECT r.*, d.name AS discipline_name, s.name AS semester_name, ${nameSql('t')} AS teacher_name FROM retakes r
     JOIN disciplines d ON d.id = r.discipline_id JOIN semesters s ON s.id = r.semester_id LEFT JOIN users t ON t.id = r.teacher_id
     WHERE r.student_id = ? ORDER BY r.exam_date DESC`, req.user.id,
  );
  res.render('academic/exams', { pageTitle: 'Imtihonlar jadvali', items, retakes, EK: A.EXAM_KINDS, EF: A.EXAM_FORMS, RS: A.RETAKE_STATUS, studentView: true, debts: A.debts({ studentId: req.user.id }) });
});

student.get('/transcript', requireStudent, (req, res, next) => transcriptPage(req, res, next, req.user.id));

student.get('/curriculum', requireStudent, (req, res) => {
  const g = req.user.group_id ? db.get('SELECT g.*, d.name AS direction_name, d.id AS dir_id FROM groups g LEFT JOIN directions d ON d.id = g.direction_id WHERE g.id = ?', req.user.group_id) : null;
  const plan = g && g.dir_id ? A.curriculumFor(g.dir_id) : [];
  const t = A.transcript(req.user.id);
  const done = new Map();
  for (const s of t.semesters) for (const it of s.items) done.set(it.discipline_id, it);
  const debtIds = new Set(A.debts({ studentId: req.user.id }).map((d) => d.discipline_id));
  const sem = uni.currentSemester();
  const current = new Set(sem ? db.all('SELECT DISTINCT discipline_id FROM teaching_loads WHERE group_id = ? AND semester_id = ?', req.user.group_id || 0, sem.id).map((r) => r.discipline_id) : []);
  const status = Object.fromEntries(plan.map((p) => {
    const it = done.get(p.discipline_id);
    if (debtIds.has(p.discipline_id)) return [p.id, { key: 'debt', it }];
    if (current.has(p.discipline_id)) return [p.id, { key: 'current', it }];
    if (it && it.grade5 >= 3) return [p.id, { key: 'done', it }];
    return [p.id, { key: 'future', it: null }];
  }));
  res.render('academic/curriculum', { pageTitle: "O'quv rejam", dir: g ? { name: g.direction_name || '—', faculty_name: '' } : { name: '—' }, plan, directions: [], CT: A.CONTROL_TYPES, studentView: true, status, myNo: A.semesterNo(g && g.course_year) });
});

student.get('/appeals', requireStudent, (req, res) => {
  const items = db.all(
    `SELECT a.*, d.name AS discipline_name, s.name AS semester_name FROM appeals a JOIN disciplines d ON d.id = a.discipline_id
     JOIN semesters s ON s.id = a.semester_id WHERE a.student_id = ? ORDER BY a.id DESC`, req.user.id,
  );
  const record = uni.studentRecord(req.user);
  const sem = uni.currentSemester();
  res.render('academic/appeals-student', { pageTitle: 'Apellyatsiya', items, record, sem, AS: A.APPEAL_STATUS, AC: A.APPEAL_COMPONENTS, errors: {}, values: {} });
});

student.post('/appeals', requireStudent, handleUpload('file'), (req, res) => {
  const sem = uni.currentSemester();
  const disc = toInt(req.body.discipline_id);
  const component = ['jn', 'on', 'on2', 'yn'].includes(req.body.component) ? req.body.component : '';
  const reason = str(req.body.reason, 3000);
  const allowed = sem && db.get('SELECT 1 FROM teaching_loads WHERE semester_id = ? AND discipline_id = ? AND group_id = ?', sem.id, disc, req.user.group_id || 0);
  let err = '';
  if (!allowed) err = 'Fanni tanlang.';
  else if (!component) err = 'Nazorat turini tanlang.';
  else if (component === 'on2' && !uni.gradeScale(disc).on2) err = "Bu fanda ikkinchi oraliq nazorat (ON2) yo'q.";
  else if (reason.length < 20) err = "Asosni batafsil yozing (kamida 20 belgi).";
  else if (db.get("SELECT 1 FROM appeals WHERE student_id = ? AND semester_id = ? AND discipline_id = ? AND component = ? AND status = 'pending'", req.user.id, sem.id, disc, component)) err = "Bu nazorat bo'yicha arizangiz ko'rib chiqilmoqda.";
  if (err) {
    if (req.file) fs.unlink(req.file.path, () => {});
    req.flash('error', err);
    return res.redirect('/appeals');
  }
  const fileId = req.file ? registerUpload(req.file, req.user.id, 'private') : null;
  db.run('INSERT INTO appeals (student_id, semester_id, discipline_id, component, reason, file_id) VALUES (?, ?, ?, ?, ?, ?)', req.user.id, sem.id, disc, component, reason, fileId);
  const d = db.get('SELECT name FROM disciplines WHERE id = ?', disc) || {};
  for (const t of db.all('SELECT DISTINCT teacher_id FROM teaching_loads WHERE semester_id = ? AND discipline_id = ? AND group_id = ?', sem.id, disc, req.user.group_id)) {
    notify(t.teacher_id, 'Yangi apellyatsiya', `${req.user.displayName}: ${d.name} (${A.APPEAL_COMPONENTS[component]})`, '/teacher/appeals');
  }
  notifyAdmins('Yangi apellyatsiya', `${req.user.displayName}: ${d.name}`, '/admin/appeals');
  req.flash('success', "Apellyatsiya arizasi yuborildi. Natija bildirishnoma orqali keladi.");
  res.redirect('/appeals');
});

student.get('/excuses', requireStudent, (req, res) => {
  const items = db.all('SELECT e.*, up.original_name FROM absence_excuses e LEFT JOIN uploads up ON up.id = e.file_id WHERE e.student_id = ? ORDER BY e.id DESC', req.user.id);
  const absences = db.all(
    `SELECT s.date, s.pair, d.name AS discipline_name FROM attendance a JOIN attendance_sessions s ON s.id = a.session_id
     JOIN teaching_loads l ON l.id = s.load_id JOIN disciplines d ON d.id = l.discipline_id
     WHERE a.student_id = ? AND a.status = 'absent' ORDER BY s.date DESC, s.pair LIMIT 60`, req.user.id,
  );
  res.render('academic/excuses-student', { pageTitle: "Sababli qoldirish", items, absences, EK: A.EXCUSE_KINDS, ES: A.EXCUSE_STATUS, today: uni.today() });
});

student.post('/excuses', requireStudent, handleUpload('file'), (req, res) => {
  const from = req.body.date_from;
  const to = req.body.date_to || from;
  const kind = A.EXCUSE_KINDS[req.body.kind] ? req.body.kind : 'other';
  let err = '';
  if (!isDate(from) || !isDate(to) || to < from) err = "Sanalarni to'g'ri kiriting.";
  else if (from > uni.today()) err = "Kelajakdagi sana uchun ma'lumotnoma topshirib bo'lmaydi.";
  else if (uni.addDays(from, 60) < to) err = "Bir ma'lumotnoma 60 kundan oshmasligi kerak.";
  else if (!req.file) err = "Ma'lumotnoma faylini (skaner yoki rasm) yuklang.";
  if (err) {
    if (req.file) fs.unlink(req.file.path, () => {});
    req.flash('error', err);
    return res.redirect('/excuses');
  }
  const fileId = registerUpload(req.file, req.user.id, 'private');
  db.run('INSERT INTO absence_excuses (student_id, date_from, date_to, kind, reason, file_id) VALUES (?, ?, ?, ?, ?, ?)', req.user.id, from, to, kind, str(req.body.reason, 1000), fileId);
  notifyAdmins("Yangi ma'lumotnoma", `${req.user.displayName}: ${from} — ${to}`, '/admin/excuses');
  req.flash('success', "Ma'lumotnoma yuborildi. Dekanat tasdiqlagach, NB belgilari «sababli» ga o'zgaradi.");
  res.redirect('/excuses');
});

student.get('/contract', requireStudent, (req, res) => {
  const items = db.all('SELECT * FROM contracts WHERE student_id = ? ORDER BY academic_year DESC', req.user.id).map((c) => ({
    ...c, ...A.contractBalance(c), payments: db.all('SELECT * FROM payments WHERE contract_id = ? ORDER BY paid_at DESC', c.id),
  }));
  res.render('academic/contract-student', { pageTitle: "To'lov-kontrakt", items, CK: A.CONTRACT_KINDS, money });
});

student.get('/dorm', requireStudent, (req, res) => {
  const cur = db.get(
    `SELECT x.*, r.number, r.floor, r.capacity, b.name AS building, b.address, b.manager, b.monthly_fee FROM dorm_residents x
     JOIN dorm_rooms r ON r.id = x.room_id JOIN dorm_buildings b ON b.id = r.building_id WHERE x.student_id = ? AND x.status = 'living'`, req.user.id,
  );
  const mates = cur ? db.all(
    `SELECT ${nameSql()} AS name, g.name AS group_name FROM dorm_residents x JOIN users u ON u.id = x.student_id LEFT JOIN groups g ON g.id = u.group_id
     WHERE x.room_id = ? AND x.status = 'living' AND x.student_id != ?`, cur.room_id, req.user.id,
  ) : [];
  const history = db.all(
    `SELECT x.*, r.number, b.name AS building FROM dorm_residents x JOIN dorm_rooms r ON r.id = x.room_id JOIN dorm_buildings b ON b.id = r.building_id
     WHERE x.student_id = ? AND x.status = 'left' ORDER BY x.check_in DESC`, req.user.id,
  );
  res.render('academic/dorm-student', { pageTitle: 'Turar joy', cur, mates, history, money });
});

/* ---------- Proktoring: hodisalar va kamera suratlari ---------- */
function ownSession(req) {
  const s = db.get('SELECT es.*, sj.proctoring FROM exam_sessions es JOIN subjects sj ON sj.id = es.subject_id WHERE es.id = ? AND es.user_id = ?', toInt(req.params.id), req.user.id);
  return s && !s.is_finished ? s : null;
}
const EVENT_KINDS = new Set(['blur', 'fullscreen_exit', 'copy', 'paste', 'contextmenu', 'camera_denied', 'camera_ok', 'devtools', 'start']);
/** Proktoringli testda kamera ishlayotganini tekshirish: oxirgi surat 3 ta interval ichida bo'lishi kerak */
function cameraAlive(sessionId, snapSec) {
  const last = db.value("SELECT MAX(created_at) FROM exam_events WHERE session_id = ? AND kind = 'snapshot'", sessionId);
  if (!last) return false;
  return Date.now() - new Date(last.replace(' ', 'T') + 'Z').getTime() <= Math.max(45, snapSec * 3) * 1000;
}

student.post('/quiz/session/:id/event', requireStudent, (req, res) => {
  const s = ownSession(req);
  if (!s) return res.status(404).json({ ok: false });
  const kind = EVENT_KINDS.has(req.body.kind) ? req.body.kind : null;
  if (!kind) return res.status(400).json({ ok: false });
  const recent = db.value("SELECT COUNT(*) FROM exam_events WHERE session_id = ? AND created_at > datetime('now', '-1 minute')", s.id);
  if (recent > 40) return res.status(429).json({ ok: false });
  db.run('INSERT INTO exam_events (session_id, kind, details) VALUES (?, ?, ?)', s.id, kind, str(req.body.details, 200));
  if (kind === 'blur' || kind === 'fullscreen_exit') db.run('UPDATE exam_sessions SET focus_lost = focus_lost + 1 WHERE id = ?', s.id);
  // Qoidabuzarliklar chegarasi (sozlama «proctor_max_violations», 0 — cheklanmagan): oshsa imtihon avtomatik yakunlanadi
  const limit = settings.int('proctor_max_violations', 8);
  const violations = db.value("SELECT COUNT(*) FROM exam_events WHERE session_id = ? AND kind IN ('blur', 'fullscreen_exit', 'devtools', 'camera_denied', 'copy', 'paste')", s.id);
  if (limit > 0 && violations >= limit) {
    db.run("INSERT INTO exam_events (session_id, kind, details) VALUES (?, 'terminated', ?)", s.id, `${violations} ta qoidabuzarlik`);
    require('../services/exam').finish(db.get('SELECT * FROM exam_sessions WHERE id = ?', s.id));
    return res.json({ ok: true, terminated: true, redirect: `/quiz/session/${s.id}/result` });
  }
  res.json({ ok: true, violations, limit });
});

student.post('/quiz/session/:id/snapshot', requireStudent, ah(async (req, res) => {
  const s = ownSession(req);
  if (!s || !s.proctoring) return res.status(404).json({ ok: false });
  const m = String(req.body.image || '').match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return res.status(400).json({ ok: false });
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 500 || buf.length > 200 * 1024 || buf[0] !== 0xff || buf[1] !== 0xd8) return res.status(400).json({ ok: false });
  const count = db.value("SELECT COUNT(*) FROM exam_events WHERE session_id = ? AND kind = 'snapshot'", s.id);
  if (count >= 300) return res.json({ ok: true, skipped: true });
  const d = new Date();
  const dir = path.join(config.UPLOAD_DIR, 'proctor', String(d.getUTCFullYear()), String(d.getUTCMonth() + 1).padStart(2, '0'));
  await fs.promises.mkdir(dir, { recursive: true });
  const name = `${crypto.randomBytes(16).toString('hex')}.jpg`;
  await fs.promises.writeFile(path.join(dir, name), buf, { mode: 0o640 });
  const rel = path.relative(config.UPLOAD_DIR, path.join(dir, name)).split(path.sep).join('/');
  const up = db.run("INSERT INTO uploads (path, original_name, mime, size, owner_id, visibility) VALUES (?, ?, 'image/jpeg', ?, ?, 'private')", rel, `snapshot_${s.id}.jpg`, buf.length, req.user.id).lastInsertRowid;
  db.run("INSERT INTO exam_events (session_id, kind, file_id) VALUES (?, 'snapshot', ?)", s.id, up);
  res.json({ ok: true });
}));

module.exports = {
  cameraAlive, admin, teacher, student, teacherBadges };
