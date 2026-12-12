'use strict';
const G = require('../lib/grading');
/**
 * Universitet boshqaruvi bo'limlari (5.0): kontingent, qabul kvotalari (e-imzo), bitiruvchilar va diplomlar, o'qituvchi KPI,
 * stipendiya, elektron arizalar, so'rovnomalar, ijtimoiy faollik, tyutor kabineti, rektorat dashboardi,
 * statistik hisobotlar, integratsiyalar, QR-davomat.
 */
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');
const { notFound, forbidden, toInt, str, ah } = require('../lib/util');
const { verifyPassword, safeEqual } = require('../lib/security');
const { requireStudent } = require('../middleware/auth');
const { handleUpload, registerUpload } = require('../lib/upload');
const { sendXlsx } = require('../lib/xlsx');
const audit = require('../lib/audit');
const settings = require('../services/settings');
const uni = require('../services/university');
const A = require('../services/academic');
const { notify } = require('../services/notify');
const qr = require('../lib/qr');
const R = require('../admin/resources');

const nameSql = (a = 'u') => `COALESCE(NULLIF(${a}.full_name, ''), ${a}.username)`;
const EDU_FORMS = { kunduzgi: 'Kunduzgi', sirtqi: 'Sirtqi', kechki: 'Kechki', masofaviy: 'Masofaviy' };
const FUNDING = { grant: 'Davlat granti', contract: "To'lov-kontrakt", super: 'Super-kontrakt', '': "Ko'rsatilmagan" };
const APP_KINDS = {
  reference: "O'qish joyidan ma'lumotnoma",
  academic_leave: "Akademik ta'til",
  transfer: "O'qishni ko'chirish",
  restore: "O'qishni tiklash",
  grant: "Grant (o'rin almashtirish) arizasi",
  dorm: 'Talabalar turar joyi',
  retake: "Qayta o'qish (kredit)",
  other: 'Boshqa',
};
const APP_STATUS = { new: 'Yangi', review: "Ko'rib chiqilmoqda", approved: 'Tasdiqlangan', rejected: 'Rad etilgan' };
const SURVEY_KINDS = { scale: 'Shkala (1–5)', choice: 'Variantli', text: 'Erkin javob' };

function students(where = '1=1', params = []) {
  return db.all(
    `SELECT u.*, g.name AS group_name, g.course_year, dir.name AS direction_name, dir.code AS direction_code, dir.degree, f.name AS faculty_name, f.id AS faculty_id
     FROM users u LEFT JOIN groups g ON g.id = u.group_id LEFT JOIN directions dir ON dir.id = g.direction_id LEFT JOIN faculties f ON f.id = dir.faculty_id
     WHERE u.role = 'student' AND ${where} ORDER BY f.name, g.course_year, g.name, u.full_name`,
    ...params,
  );
}
const countBy = (rows, key, labels) => {
  const m = new Map();
  for (const r of rows) { const k = typeof key === 'function' ? key(r) : r[key]; m.set(k, (m.get(k) || 0) + 1); }
  return [...m.entries()].map(([k, n]) => ({ key: k, label: labels ? labels[k] || k || '—' : k || '—', n })).sort((a, b) => b.n - a.n);
};
const respondentHash = (userId, surveyId) => crypto.createHmac('sha256', config.secret).update(`${surveyId}:${userId}`).digest('hex').slice(0, 32);

/* ============================== KPI ============================== */
function teacherKpi() {
  const year = new Date().getFullYear();
  const teachers = db.all(`SELECT u.id, ${nameSql()} AS name, u.degree, u.academic_title, u.rate, d.name AS department FROM users u LEFT JOIN departments d ON d.id = u.department_id WHERE u.role = 'teacher' AND u.is_active = 1 ORDER BY name`);
  const W = { scopus: 10, wos: 10, oak: 5, local: 2, other: 1 };
  return teachers.map((t) => {
    const pubs = db.all('SELECT indexing FROM publications WHERE author_id = ? AND year >= ?', t.id, year - 2);
    const pubScore = Math.min(25, pubs.reduce((s, p) => s + (W[p.indexing] || 1), 0));
    const tr = db.value("SELECT COALESCE(SUM(hours), 0) FROM staff_trainings WHERE user_id = ? AND end_date >= date('now', '-3 years')", t.id);
    const trScore = tr >= 72 ? 10 : Math.round((tr / 72) * 10);
    const att = db.get('SELECT result FROM attestations WHERE user_id = ? ORDER BY date DESC LIMIT 1', t.id);
    const attScore = !att ? 5 : att.result === 'passed' ? 10 : att.result === 'conditional' ? 5 : 0;
    const sess = db.get(
      `SELECT COUNT(*) AS n, SUM(CASE WHEN EXISTS (SELECT 1 FROM attendance a WHERE a.session_id = s.id) THEN 1 ELSE 0 END) AS marked
       FROM attendance_sessions s JOIN teaching_loads l ON l.id = s.load_id WHERE l.teacher_id = ?`, t.id,
    );
    const loadScore = sess.n ? Math.round((sess.marked / sess.n) * 15) : 8;
    const gr = db.get(
      `SELECT COUNT(*) AS n, SUM(CASE WHEN IFNULL(g.jn,0)+IFNULL(g.on_ball,0)+IFNULL(g.on2,0)+IFNULL(g.yn,0) >= ${G.PASS()} THEN 1 ELSE 0 END) AS ok
       FROM grades g JOIN users s ON s.id = g.student_id JOIN teaching_loads l ON l.discipline_id = g.discipline_id AND l.group_id = s.group_id AND l.semester_id = g.semester_id
       WHERE l.teacher_id = ? AND g.yn IS NOT NULL`, t.id,
    );
    const passRate = gr.n ? gr.ok / gr.n : null;
    const passScore = passRate === null ? 8 : Math.round(passRate * 15);
    const sv = db.all(
      `SELECT r.answers FROM survey_responses r JOIN surveys s ON s.id = r.survey_id WHERE s.teacher_id = ?`, t.id,
    );
    const vals = [];
    for (const r of sv) { try { for (const v of Object.values(JSON.parse(r.answers))) if (typeof v === 'number' && v >= 1 && v <= 5) vals.push(v); } catch (_) { /* noop */ } }
    const survey = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    const surveyScore = survey === null ? 8 : Math.round(((survey - 1) / 4) * 15);
    const content = db.value('SELECT COUNT(*) FROM elements e JOIN modules m ON m.id = e.module_id JOIN courses c ON c.id = m.course_id WHERE c.owner_id = ?', t.id)
      + Math.floor(db.value('SELECT COUNT(*) FROM questions q JOIN subjects s ON s.id = q.subject_id WHERE s.owner_id = ?', t.id) / 10);
    const contentScore = Math.min(10, Math.round(content / 5));
    const total = pubScore + trScore + attScore + loadScore + passScore + surveyScore + contentScore;
    return { ...t, pubs: pubs.length, pubScore, trHours: tr, trScore, att: att ? att.result : null, attScore, sessions: sess.n, marked: sess.marked || 0, loadScore, passRate, passScore, survey, surveyN: vals.length, surveyScore, content, contentScore, total };
  }).sort((a, b) => b.total - a.total);
}

/* ============================== Stipendiya ============================== */
function stipendCandidates() {
  const basic = Number(settings.get('stipend_basic')) || 650000;
  const sem = db.get("SELECT * FROM semesters WHERE end_date < date('now') ORDER BY end_date DESC LIMIT 1") || uni.currentSemester();
  const rows = students("COALESCE(u.status, 'active') = 'active' AND u.is_active = 1");
  // Qarzlar va natijalar butun universitet bo'yicha bir martada hisoblanadi (har talaba uchun alohida so'rov emas)
  const debtMap = A.debtCounts();
  const resMap = sem ? A.finalResultsBySemester(sem.id) : new Map();
  const out = [];
  for (const s of rows) {
    const debts = debtMap.get(s.id) || 0;
    const grades = resMap.get(s.id) || [];
    const avg = grades.length ? grades.reduce((a, g) => a + (g.grade5 || 0), 0) / grades.length : null;
    const allFive = grades.length > 0 && grades.every((g) => g.grade5 === 5);
    let kind = null; let amount = 0; let reason = '';
    if (s.funding === 'grant') {
      if (debts) reason = `Akademik qarzdorlik (${debts})`;
      else if (allFive) { kind = 'increased'; amount = Math.round(basic * 1.2); reason = "Barcha fanlardan «a'lo»"; }
      else { kind = 'basic'; amount = basic; reason = 'Davlat granti, qarzdorlik yo‘q'; }
    } else if (['orphan', 'disabled'].includes(s.social_category)) {
      kind = 'social'; amount = basic; reason = 'Ijtimoiy toifa';
    } else reason = "To'lov-kontrakt asosida";
    out.push({ ...s, debts, avg, kind, amount, reason });
  }
  return { rows: out, basic, semester: sem };
}

/* ============================== Hisobotlar ============================== */
const REPORTS = {
  contingent: "Talabalar kontingenti (yo'nalish × kurs × ta'lim shakli × to'lov turi × jins)",
  attendance: "Davomat yig'ma hisoboti (guruhlar bo'yicha)",
  performance: "O'zlashtirish ko'rsatkichlari (fanlar bo'yicha)",
  finance: "To'lov-kontrakt bo'yicha yig'ma",
  staff: "Professor-o'qituvchilar tarkibi (ilmiy daraja va unvon)",
  social: "Talabalarning ijtimoiy faolligi",
  stipends: 'Stipendiya to‘lovlari',
  applications: 'Elektron arizalar',
};
function reportSheets(key) {
  if (key === 'contingent') {
    const rows = students("COALESCE(u.status, 'active') = 'active'");
    const m = new Map();
    for (const s of rows) {
      const k = [s.faculty_name || '—', `${s.direction_code || ''} ${s.direction_name || '—'}`.trim(), s.course_year || '—', EDU_FORMS[s.edu_form] || s.edu_form, FUNDING[s.funding || ''], s.gender === 'f' ? 'Ayol' : s.gender === 'm' ? 'Erkak' : '—'].join('|');
      m.set(k, (m.get(k) || 0) + 1);
    }
    return [{ name: 'Kontingent', rows: [['Fakultet', "Yo'nalish", 'Kurs', "Ta'lim shakli", "To'lov turi", 'Jinsi', 'Soni'], ...[...m.entries()].map(([k, n]) => [...k.split('|'), n])], widths: [28, 40, 6, 12, 16, 8, 8] }];
  }
  if (key === 'attendance') {
    const rows = db.all(
      `SELECT g.name AS grp, COUNT(*) AS total, SUM(a.status = 'present') AS present, SUM(a.status = 'late') AS late, SUM(a.status = 'absent') AS absent, SUM(a.status = 'excused') AS excused
       FROM attendance a JOIN users u ON u.id = a.student_id JOIN groups g ON g.id = u.group_id GROUP BY g.id ORDER BY g.name`,
    );
    return [{ name: 'Davomat', rows: [['Guruh', 'Jami belgilar', 'Keldi', 'Kechikdi', 'Sababsiz', 'Sababli', 'Davomat %'], ...rows.map((r) => [r.grp, r.total, r.present, r.late, r.absent, r.excused, r.total - r.excused > 0 ? Math.round(((r.present + r.late) / (r.total - r.excused)) * 1000) / 10 : 100])], widths: [14, 12, 10, 10, 10, 10, 10] }];
  }
  if (key === 'performance') {
    const rows = db.all(
      `SELECT d.name AS disc, s.name AS sem, COUNT(*) AS n,
        SUM(CASE WHEN IFNULL(jn,0)+IFNULL(on_ball,0)+IFNULL(on2,0)+IFNULL(yn,0) >= ${G.G5()} THEN 1 ELSE 0 END) AS a5,
        SUM(CASE WHEN IFNULL(jn,0)+IFNULL(on_ball,0)+IFNULL(on2,0)+IFNULL(yn,0) BETWEEN ${G.G4()} AND ${G.G5()} - 0.01 THEN 1 ELSE 0 END) AS a4,
        SUM(CASE WHEN IFNULL(jn,0)+IFNULL(on_ball,0)+IFNULL(on2,0)+IFNULL(yn,0) BETWEEN ${G.PASS()} AND ${G.G4()} - 0.01 THEN 1 ELSE 0 END) AS a3,
        SUM(CASE WHEN IFNULL(jn,0)+IFNULL(on_ball,0)+IFNULL(on2,0)+IFNULL(yn,0) < ${G.PASS()} THEN 1 ELSE 0 END) AS a2
       FROM grades g JOIN disciplines d ON d.id = g.discipline_id JOIN semesters s ON s.id = g.semester_id GROUP BY g.semester_id, g.discipline_id ORDER BY s.start_date, d.name`,
    );
    return [{ name: "O'zlashtirish", rows: [['Semestr', 'Fan', 'Talabalar', '5 (a’lo)', '4 (yaxshi)', '3 (qoniqarli)', '2 (qoniqarsiz)', "O'zlashtirish %", 'Sifat %'],
      ...rows.map((r) => [r.sem, r.disc, r.n, r.a5, r.a4, r.a3, r.a2, r.n ? Math.round(((r.n - r.a2) / r.n) * 1000) / 10 : 0, r.n ? Math.round(((r.a5 + r.a4) / r.n) * 1000) / 10 : 0])], widths: [18, 36, 10, 8, 8, 10, 12, 12, 10] }];
  }
  if (key === 'finance') {
    const rows = db.all(`SELECT c.*, ${nameSql()} AS name, g.name AS grp, (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.contract_id = c.id) AS paid FROM contracts c JOIN users u ON u.id = c.student_id LEFT JOIN groups g ON g.id = u.group_id ORDER BY g.name, name`);
    return [{ name: 'Kontraktlar', rows: [['Talaba', 'Guruh', "O'quv yili", 'Shartnoma №', "Summa", "To'langan", 'Qarzdorlik'], ...rows.map((r) => [r.name, r.grp, r.academic_year, r.number, r.amount, r.paid, Math.max(0, r.amount - r.paid)])], widths: [30, 10, 12, 14, 14, 14, 14] }];
  }
  if (key === 'staff') {
    const rows = db.all(`SELECT ${nameSql()} AS name, d.name AS dep, u.position, u.degree, u.academic_title, u.rate, u.employment FROM users u LEFT JOIN departments d ON d.id = u.department_id WHERE u.role = 'teacher' ORDER BY dep, name`);
    const DEG = { phd: 'PhD', dsc: 'DSc', candidate: 'Fan nomzodi', '': '—' }; const TIT = { docent: 'Dotsent', professor: 'Professor', senior: 'K.i.x.', '': '—' };
    return [{ name: 'Kadrlar', rows: [["F.I.Sh", 'Kafedra', 'Lavozim', 'Ilmiy daraja', 'Unvon', 'Stavka'], ...rows.map((r) => [r.name, r.dep, r.position, DEG[r.degree || ''], TIT[r.academic_title || ''], r.rate])], widths: [30, 30, 20, 12, 12, 8] }];
  }
  if (key === 'social') {
    const rows = db.all(`SELECT ${nameSql()} AS name, g.name AS grp, COUNT(s.id) AS n, COALESCE(SUM(CASE WHEN s.status = 'verified' THEN s.points END), 0) AS pts FROM users u LEFT JOIN groups g ON g.id = u.group_id LEFT JOIN social_activities s ON s.student_id = u.id WHERE u.role = 'student' GROUP BY u.id ORDER BY pts DESC, name`);
    return [{ name: 'Ijtimoiy faollik', rows: [['Talaba', 'Guruh', 'Tadbirlar', 'Tasdiqlangan ball'], ...rows.map((r) => [r.name, r.grp, r.n, r.pts])], widths: [30, 10, 10, 16] }];
  }
  if (key === 'stipends') {
    const rows = db.all(`SELECT s.*, ${nameSql()} AS name, g.name AS grp FROM stipends s JOIN users u ON u.id = s.student_id LEFT JOIN groups g ON g.id = u.group_id ORDER BY s.month DESC, grp, name`);
    return [{ name: 'Stipendiya', rows: [['Oy', 'Talaba', 'Guruh', 'Turi', "Summa (so'm)", "To'langan"], ...rows.map((r) => [r.month, r.name, r.grp, r.kind, r.amount, r.paid ? 'ha' : "yo'q"])], widths: [10, 30, 10, 12, 14, 10] }];
  }
  if (key === 'applications') {
    const rows = db.all(`SELECT a.*, ${nameSql()} AS name, g.name AS grp FROM applications a JOIN users u ON u.id = a.student_id LEFT JOIN groups g ON g.id = u.group_id ORDER BY a.id DESC`);
    return [{ name: 'Arizalar', rows: [['№', 'Sana', 'Talaba', 'Guruh', 'Turi', 'Holati', 'Javob'], ...rows.map((r) => [r.number || r.id, r.created_at, r.name, r.grp, APP_KINDS[r.kind] || r.kind, APP_STATUS[r.status], r.response])], widths: [14, 18, 30, 10, 30, 14, 40] }];
  }
  return null;
}

/* ============================== Kvota imzosi ============================== */
function quotaHash(q) {
  const doc = `Kvota|${q.year}|${q.direction_code || ''}|${q.edu_form}|${q.grant_count}|${q.contract_count}|${q.note || ''}`;
  return crypto.createHash('sha256').update(doc).digest('hex');
}
/** Ichki elektron imzo: server kaliti bilan HMAC-SHA256 (hujjat xeshi + imzolovchi + vaqt). E-IMZO ulanganda ERI bilan almashtiriladi */
function quotaSignature(docHash, userId, at) {
  return crypto.createHmac('sha256', config.secret).update(`quota-sign:${docHash}:${userId}:${at}`).digest('hex');
}

/* ============================== QR-davomat ============================== */
function qrToken(sessionId, windowIdx) {
  return crypto.createHmac('sha256', config.secret).update(`qr:${sessionId}:${windowIdx}`).digest('hex').slice(0, 16);
}
const qrWindow = () => Math.max(10, Number(settings.get('qr_window_sec')) || 30);
const qrIdx = () => Math.floor(Date.now() / 1000 / qrWindow());
/** QR havola uchun tashqi manzil: sozlama («public_url») yoki PUBLIC_URL, bo'lmasa so'rov manzili */
function publicBase(req) {
  const fromCfg = String(settings.get('public_url') || process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[\w.-]+(:\d+)?$/.test(fromCfg)) return fromCfg;
  return `${req.protocol}://${req.get('host')}`;
}
/** IP universitet tarmog'idanmi (sozlama «qr_allowed_ips»: vergul bilan prefikslar, masalan «10.,192.168.1.»; bo'sh — cheklanmaydi) */
function ipAllowed(ip) {
  const list = String(settings.get('qr_allowed_ips') || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!list.length) return true;
  const clean = String(ip || '').replace(/^::ffff:/, '');
  return list.some((pre) => clean.startsWith(pre));
}
/** Qurilma identifikatori (imzolangan cookie) — bitta telefondan bir nechta talabani qayd etishning oldini olish */
function deviceId(req, res) {
  const raw = String((req.cookies && req.cookies.ilms_dev) || '');
  const [id, sig] = raw.split('.');
  const mac = (v) => crypto.createHmac('sha256', config.secret).update(`dev:${v}`).digest('hex').slice(0, 24);
  if (id && /^[0-9a-f]{32}$/.test(id) && safeEqual(sig, mac(id))) return id;
  const nid = crypto.randomBytes(16).toString('hex');
  res.cookie('ilms_dev', `${nid}.${mac(nid)}`, { httpOnly: true, sameSite: 'lax', secure: config.secureCookies, maxAge: 400 * 86400000, path: '/' });
  return nid;
}

/* ========================================================================= */
const admin = express.Router();

admin.get('/contingent', (req, res) => {
  const f = {
    faculty: toInt(req.query.faculty) || 0, course: toInt(req.query.course) || 0, form: EDU_FORMS[req.query.form] ? req.query.form : '',
    funding: FUNDING[req.query.funding] !== undefined && req.query.funding ? req.query.funding : '', status: A.STUDENT_STATUS[req.query.status] ? req.query.status : 'active',
  };
  const where = ["COALESCE(u.status, 'active') = ?"]; const p = [f.status];
  if (f.faculty) { where.push('f.id = ?'); p.push(f.faculty); }
  if (f.course) { where.push('g.course_year = ?'); p.push(f.course); }
  if (f.form) { where.push('u.edu_form = ?'); p.push(f.form); }
  if (f.funding) { where.push('u.funding = ?'); p.push(f.funding); }
  const rows = students(where.join(' AND '), p);
  if (req.query.export === 'xlsx') {
    return sendXlsx(res, 'kontingent.xlsx', [{ name: 'Talabalar', rows: [['F.I.Sh', 'Talaba ID', 'JShShIR', 'Fakultet', "Yo'nalish", 'Kurs', 'Guruh', "Ta'lim shakli", "To'lov", 'Jinsi', 'Fuqarolik', 'Hudud', 'Holati'],
      ...rows.map((s) => [s.full_name, s.student_code, s.pinfl, s.faculty_name, s.direction_name, s.course_year, s.group_name, EDU_FORMS[s.edu_form] || s.edu_form, FUNDING[s.funding || ''], s.gender === 'f' ? 'Ayol' : s.gender === 'm' ? 'Erkak' : '', s.citizenship, R.REGIONS[s.region] || '', A.STUDENT_STATUS[s.status || 'active']])], widths: [30, 12, 16, 26, 30, 6, 10, 12, 16, 8, 10, 18, 12] }]);
  }
  const breakdown = {
    faculty: countBy(rows, 'faculty_name'), course: countBy(rows, (r) => (r.course_year ? `${r.course_year}-kurs` : '—')),
    form: countBy(rows, 'edu_form', EDU_FORMS), funding: countBy(rows, (r) => r.funding || '', FUNDING), gender: countBy(rows, (r) => r.gender || '', { m: 'Erkak', f: 'Ayol', '': '—' }),
    citizenship: countBy(rows, 'citizenship'), region: countBy(rows, (r) => r.region || '', R.REGIONS), social: countBy(rows.filter((r) => r.social_category), 'social_category', { orphan: 'Chin yetim', disabled: 'Nogironligi bor', low_income: "Kam ta'minlangan", iron: '«Temir daftar»', youth: '«Yoshlar daftari»', women: '«Ayollar daftari»' }),
  };
  const statusCounts = countBy(db.all("SELECT COALESCE(status, 'active') AS status FROM users WHERE role = 'student'"), 'status', A.STUDENT_STATUS);
  res.render('office/contingent', { pageTitle: 'Talabalar kontingenti', rows: rows.slice(0, 300), total: rows.length, breakdown, statusCounts, f, faculties: db.all('SELECT id, name FROM faculties ORDER BY name'), EDU_FORMS, FUNDING, STATUS: A.STUDENT_STATUS });
});

/* --- Qabul kvotasi: elektron imzo --- */
admin.get('/quotas/:id/sign', (req, res, next) => {
  const q = db.get('SELECT q.*, d.name AS direction_name, d.code AS direction_code FROM admission_quotas q LEFT JOIN directions d ON d.id = q.direction_id WHERE q.id = ?', toInt(req.params.id));
  if (!q) return next(notFound());
  const hash = quotaHash(q);
  // Imzo yaxlitligi: hujjat imzolangandan keyin o'zgargan bo'lsa yoki imzo soxta bo'lsa — ogohlantirish
  const integrity = q.signature ? (q.doc_hash === hash && safeEqual(q.signature, quotaSignature(q.doc_hash, q.signed_by_id, q.signed_at)) ? 'ok' : 'broken') : null;
  res.render('office/quota-sign', { pageTitle: 'Qabul kvotasi hujjati', q, hash, integrity, EDU_FORMS, eimzo: settings.get('integ_eimzo_url') || '' });
});
admin.post('/quotas/:id/sign', ah(async (req, res, next) => {
  const q = db.get('SELECT q.*, d.code AS direction_code FROM admission_quotas q LEFT JOIN directions d ON d.id = q.direction_id WHERE q.id = ?', toInt(req.params.id));
  if (!q) return next(notFound());
  if (req.body.action === 'send' && q.status === 'signed') {
    const r = await require('../services/integrations').sendQuota(q);
    db.run("UPDATE admission_quotas SET status = 'sent' WHERE id = ?", q.id);
    audit.log(req, 'send', 'admission_quotas', q.id, r.ok ? 'vazirlik API' : 'qo‘lda');
    req.flash(r.ok ? 'success' : 'info', r.ok ? 'Kvota hujjati vazirlik axborot tizimiga yuborildi.' : `Hujjat yuborildi deb belgilandi. ${r.message}`);
  } else if (q.status === 'draft') {
    // Qayta autentifikatsiya: imzolash uchun foydalanuvchi o'z parolini kiritadi (sessiya o'g'irlansa ham imzo qo'yib bo'lmaydi)
    const me = db.get('SELECT password_hash FROM users WHERE id = ?', req.user.id);
    if (!(await verifyPassword(str(req.body.password, 200), me && me.password_hash))) {
      audit.log(req, 'sign_failed', 'admission_quotas', q.id, 'parol noto‘g‘ri');
      req.flash('error', "Parol noto'g'ri — hujjat imzolanmadi.");
      return res.redirect(`/admin/quotas/${q.id}/sign`);
    }
    const at = db.toSqlDate(new Date());
    const docHash = quotaHash(q);
    db.run("UPDATE admission_quotas SET status = 'signed', signed_by = ?, signed_by_id = ?, signed_at = ?, doc_hash = ?, signature = ? WHERE id = ? AND status = 'draft'",
      req.user.displayName, req.user.id, at, docHash, quotaSignature(docHash, req.user.id, at), q.id);
    audit.log(req, 'sign', 'admission_quotas', q.id, `${q.year} kvota, SHA-256 ${docHash.slice(0, 16)}…`);
    req.flash('success', 'Hujjat tasdiqlandi va imzolandi.');
  }
  res.redirect(`/admin/quotas/${q.id}/sign`);
}));

/* --- Bitiruvchilar --- */
admin.get('/graduates', (req, res) => {
  const rows = students("(COALESCE(u.status, 'active') = 'graduated' OR g.course_year = 4)").map((s) => ({ ...s, diploma: db.get('SELECT * FROM diplomas WHERE student_id = ? ORDER BY id DESC LIMIT 1', s.id) }));
  if (req.query.export === 'xlsx') {
    return sendXlsx(res, 'bitiruvchilar.xlsx', [{ name: 'Bitiruvchilar', rows: [['F.I.Sh', 'Guruh', "Yo'nalish", 'Holati', 'Diplom', 'Qayd raqami', 'Sana', 'Imtiyozli'], ...rows.map((s) => [s.full_name, s.group_name, s.direction_name, A.STUDENT_STATUS[s.status || 'active'], s.diploma ? `${s.diploma.series} ${s.diploma.number}` : '', s.diploma ? s.diploma.reg_number : '', s.diploma ? s.diploma.issued_at : '', s.diploma && s.diploma.honors ? 'ha' : ''])], widths: [30, 10, 30, 12, 14, 14, 12, 10] }]);
  }
  res.render('office/graduates', { pageTitle: 'Bitiruvchilar va diplomlar', rows, STATUS: A.STUDENT_STATUS });
});

/* --- O'qituvchi KPI --- */
admin.get('/kpi', (req, res) => {
  const rows = teacherKpi();
  if (req.query.export === 'xlsx') {
    return sendXlsx(res, 'kpi.xlsx', [{ name: 'KPI', rows: [["F.I.Sh", 'Kafedra', 'Nashrlar', 'Malaka', 'Attestatsiya', 'Yuklama', "O'zlashtirish", "So'rovnoma", 'Kontent', 'JAMI'], ...rows.map((r) => [r.name, r.department, r.pubScore, r.trScore, r.attScore, r.loadScore, r.passScore, r.surveyScore, r.contentScore, r.total])], widths: [30, 30, 10, 10, 12, 10, 12, 12, 10, 8] }]);
  }
  res.render('office/kpi', { pageTitle: "Professor-o'qituvchilar KPI reytingi", rows });
});

/* --- Stipendiya --- */
admin.get('/stipends', (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : new Date().toISOString().slice(0, 7);
  const c = stipendCandidates();
  const existing = db.all(`SELECT s.*, ${nameSql()} AS name, g.name AS grp FROM stipends s JOIN users u ON u.id = s.student_id LEFT JOIN groups g ON g.id = u.group_id WHERE s.month = ? ORDER BY grp, name`, month);
  res.render('office/stipends', { pageTitle: 'Stipendiya hisob-kitobi', month, c, existing, total: existing.reduce((a, r) => a + r.amount, 0) });
});
admin.post('/stipends/generate', (req, res) => {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(req.body.month || '') ? req.body.month : null;
  if (!month) { req.flash('error', 'Oyni tanlang.'); return res.redirect('/admin/stipends'); }
  const c = stipendCandidates();
  let n = 0;
  db.tx(() => {
    for (const s of c.rows) {
      if (!s.kind) continue;
      n += db.run('INSERT OR IGNORE INTO stipends (student_id, month, kind, amount) VALUES (?, ?, ?, ?)', s.id, month, s.kind, s.amount).changes;
    }
  });
  audit.log(req, 'generate', 'stipends', null, `${month}: ${n}`);
  req.flash('success', `${month} uchun ${n} ta stipendiya yozuvi yaratildi.`);
  res.redirect(`/admin/stipends?month=${month}`);
});
admin.post('/stipends/pay', (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.body.month || '') ? req.body.month : null;
  if (month) db.run('UPDATE stipends SET paid = 1 WHERE month = ?', month);
  req.flash('success', "Barcha yozuvlar to'langan deb belgilandi.");
  res.redirect(`/admin/stipends?month=${month || ''}`);
});

/* --- Elektron arizalar --- */
function tutorGroupIds(user) {
  return db.all('SELECT id FROM groups WHERE curator_id = ?', user.id).map((g) => g.id);
}
function appScope(req) {
  if (req.user.staff_role === 'tutor') {
    const ids = tutorGroupIds(req.user);
    return { sql: ids.length ? `u.group_id IN (${ids.join(',')})` : '0', p: [] };
  }
  return { sql: '1=1', p: [] };
}
admin.get('/applications', (req, res) => {
  const sc = appScope(req);
  const status = APP_STATUS[req.query.status] ? req.query.status : '';
  const kind = APP_KINDS[req.query.kind] ? req.query.kind : '';
  const rows = db.all(
    `SELECT a.*, ${nameSql()} AS name, g.name AS grp FROM applications a JOIN users u ON u.id = a.student_id LEFT JOIN groups g ON g.id = u.group_id
     WHERE ${sc.sql} ${status ? 'AND a.status = ?' : ''} ${kind ? 'AND a.kind = ?' : ''} ORDER BY CASE a.status WHEN 'new' THEN 0 WHEN 'review' THEN 1 ELSE 2 END, a.id DESC LIMIT 300`,
    ...sc.p, ...(status ? [status] : []), ...(kind ? [kind] : []),
  );
  const counts = countBy(db.all(`SELECT a.status FROM applications a JOIN users u ON u.id = a.student_id WHERE ${sc.sql}`, ...sc.p), 'status', APP_STATUS);
  res.render('office/applications', { pageTitle: 'Elektron arizalar', rows, counts, status, kind, APP_KINDS, APP_STATUS });
});
admin.get('/applications/:id', (req, res, next) => {
  const sc = appScope(req);
  const a = db.get(`SELECT a.*, ${nameSql()} AS name, u.student_code, g.name AS grp, up.original_name, ${nameSql('h')} AS handler FROM applications a JOIN users u ON u.id = a.student_id LEFT JOIN groups g ON g.id = u.group_id LEFT JOIN uploads up ON up.id = a.file_id LEFT JOIN users h ON h.id = a.handled_by WHERE a.id = ? AND ${sc.sql}`, toInt(req.params.id), ...sc.p);
  if (!a) return next(notFound());
  res.render('office/application', { pageTitle: `Ariza №${a.number || a.id}`, a, APP_KINDS, APP_STATUS });
});
admin.post('/applications/:id', (req, res, next) => {
  const sc = appScope(req);
  const a = db.get(`SELECT a.* FROM applications a JOIN users u ON u.id = a.student_id WHERE a.id = ? AND ${sc.sql}`, toInt(req.params.id), ...sc.p);
  if (!a) return next(notFound());
  const status = APP_STATUS[req.body.status] ? req.body.status : a.status;
  const response = str(req.body.response, 3000);
  if (status === 'rejected' && !response) { req.flash('error', 'Rad etish sababini yozing.'); return res.redirect(`/admin/applications/${a.id}`); }
  const number = a.number || (status === 'approved' ? `ARZ-${new Date().getFullYear()}-${String(a.id).padStart(5, '0')}` : '');
  db.run("UPDATE applications SET status = ?, response = ?, handled_by = ?, handled_at = datetime('now'), number = ? WHERE id = ?", status, response, req.user.id, number, a.id);
  notify(a.student_id, `Arizangiz: ${APP_STATUS[status]}`, `${APP_KINDS[a.kind] || a.kind}${response ? ' — ' + response : ''}`, `/applications/${a.id}`);
  audit.log(req, 'update', 'applications', a.id, status);
  req.flash('success', 'Ariza holati yangilandi, talabaga bildirishnoma yuborildi.');
  res.redirect(`/admin/applications/${a.id}`);
});
admin.get('/applications/:id/print', (req, res, next) => {
  const a = db.get('SELECT * FROM applications WHERE id = ?', toInt(req.params.id));
  if (!a || a.status !== 'approved') return next(notFound());
  res.render('office/reference', { pageTitle: "Ma'lumotnoma", a, st: (A.transcript(a.student_id) || {}).student || db.get('SELECT * FROM users WHERE id = ?', a.student_id), APP_KINDS, uni: settings.get('university_name'), bare: true });
});

/* --- So'rovnomalar --- */
function parseSurveyQuestions(text) {
  const out = [];
  for (const line of String(text || '').split('\n')) {
    const l = line.trim();
    if (!l) continue;
    const [k, q, opts] = l.split('|').map((x) => (x || '').trim());
    if (SURVEY_KINDS[k] && q) out.push({ kind: k, text: q.slice(0, 500), options: k === 'choice' ? (opts || '').split(';').map((x) => x.trim()).filter(Boolean).slice(0, 10).join(';') : '' });
    else out.push({ kind: 'scale', text: l.slice(0, 500), options: '' });
  }
  return out.filter((q) => q.kind !== 'choice' || q.options.split(';').length >= 2);
}
function surveyResults(sv) {
  const qs = db.all('SELECT * FROM survey_questions WHERE survey_id = ? ORDER BY sort_order, id', sv.id);
  const resp = db.all('SELECT answers FROM survey_responses WHERE survey_id = ?', sv.id).map((r) => { try { return JSON.parse(r.answers); } catch (_) { return {}; } });
  return {
    n: resp.length,
    questions: qs.map((q) => {
      const vals = resp.map((r) => r[q.id]).filter((v) => v !== undefined && v !== '');
      if (q.kind === 'scale') {
        const dist = [1, 2, 3, 4, 5].map((k) => vals.filter((v) => v === k).length);
        return { ...q, n: vals.length, mean: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, dist };
      }
      if (q.kind === 'choice') {
        const opts = q.options.split(';');
        return { ...q, n: vals.length, opts, dist: opts.map((_, i) => vals.filter((v) => v === i).length) };
      }
      return { ...q, n: vals.length, texts: vals.slice(-30) };
    }),
  };
}
admin.get('/surveys', (req, res) => {
  const rows = db.all(`SELECT s.*, ${nameSql()} AS teacher_name, (SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id = s.id) AS n, (SELECT COUNT(*) FROM survey_questions q WHERE q.survey_id = s.id) AS nq FROM surveys s LEFT JOIN users u ON u.id = s.teacher_id ORDER BY s.id DESC`);
  res.render('office/surveys', { pageTitle: "So'rovnomalar", rows, teachers: db.all(`SELECT id, ${nameSql('users')} AS name FROM users WHERE role = 'teacher' ORDER BY name`), SURVEY_KINDS });
});
admin.post('/surveys', (req, res) => {
  const title = str(req.body.title, 300).trim();
  const qs = parseSurveyQuestions(req.body.questions);
  if (!title || !qs.length) { req.flash('error', "Sarlavha va kamida bitta savol kiriting."); return res.redirect('/admin/surveys'); }
  const audience = ['student', 'teacher', 'all'].includes(req.body.audience) ? req.body.audience : 'student';
  const id = db.tx(() => {
    const sid = db.run('INSERT INTO surveys (title, description, audience, teacher_id, is_anonymous, closes_at, created_by) VALUES (?, ?, ?, ?, 1, ?, ?)',
      title, str(req.body.description, 2000), audience, toInt(req.body.teacher_id) || null, /^\d{4}-\d{2}-\d{2}$/.test(req.body.closes_at || '') ? req.body.closes_at : null, req.user.id).lastInsertRowid;
    qs.forEach((q, i) => db.run('INSERT INTO survey_questions (survey_id, text, kind, options, sort_order) VALUES (?, ?, ?, ?, ?)', sid, q.text, q.kind, q.options, i));
    return sid;
  });
  audit.log(req, 'create', 'surveys', id, title);
  req.flash('success', "So'rovnoma yaratildi.");
  res.redirect(`/admin/surveys/${id}`);
});
admin.get('/surveys/:id', (req, res, next) => {
  const sv = db.get(`SELECT s.*, ${nameSql()} AS teacher_name FROM surveys s LEFT JOIN users u ON u.id = s.teacher_id WHERE s.id = ?`, toInt(req.params.id));
  if (!sv) return next(notFound());
  res.render('office/survey-results', { pageTitle: sv.title, sv, R: surveyResults(sv), base: '/admin' });
});
admin.post('/surveys/:id/toggle', (req, res) => {
  db.run('UPDATE surveys SET is_active = 1 - is_active WHERE id = ?', toInt(req.params.id));
  res.redirect(`/admin/surveys/${toInt(req.params.id)}`);
});
admin.post('/surveys/:id/delete', (req, res) => {
  db.run('DELETE FROM surveys WHERE id = ?', toInt(req.params.id));
  req.flash('success', "So'rovnoma o'chirildi.");
  res.redirect('/admin/surveys');
});

/* --- Ijtimoiy faollik (tyutor tasdiqlaydi) --- */
admin.get('/social', (req, res) => {
  const sc = appScope(req);
  const pending = db.all(`SELECT s.*, ${nameSql()} AS name, g.name AS grp FROM social_activities s JOIN users u ON u.id = s.student_id LEFT JOIN groups g ON g.id = u.group_id WHERE s.status = 'pending' AND ${sc.sql} ORDER BY s.date DESC`, ...sc.p);
  const ranking = db.all(
    `SELECT u.id, ${nameSql()} AS name, g.name AS grp, COUNT(s.id) AS n, COALESCE(SUM(s.points), 0) AS pts FROM users u LEFT JOIN groups g ON g.id = u.group_id
     JOIN social_activities s ON s.student_id = u.id AND s.status = 'verified' WHERE ${sc.sql} GROUP BY u.id ORDER BY pts DESC LIMIT 30`, ...sc.p,
  );
  const byCat = countBy(db.all(`SELECT s.category FROM social_activities s JOIN users u ON u.id = s.student_id WHERE s.status = 'verified' AND ${sc.sql}`, ...sc.p), 'category', R.SOCIAL_CATS);
  res.render('office/social', { pageTitle: 'Ijtimoiy faollik', pending, ranking, byCat, CATS: R.SOCIAL_CATS });
});
admin.post('/social/:id', (req, res, next) => {
  const sc = appScope(req);
  const s = db.get(`SELECT s.* FROM social_activities s JOIN users u ON u.id = s.student_id WHERE s.id = ? AND ${sc.sql}`, toInt(req.params.id), ...sc.p);
  if (!s) return next(notFound());
  const status = req.body.status === 'verified' ? 'verified' : 'rejected';
  const points = Math.max(0, Math.min(100, toInt(req.body.points) ?? s.points));
  db.run('UPDATE social_activities SET status = ?, points = ?, verified_by = ? WHERE id = ?', status, points, req.user.id, s.id);
  notify(s.student_id, status === 'verified' ? 'Faolligingiz tasdiqlandi' : 'Faollik rad etildi', `${s.title} (${points} ball)`, '/social');
  res.redirect('/admin/social');
});

/* --- Tyutor kabineti --- */
admin.get('/tutor', (req, res) => {
  const groups = req.user.staff_role === 'tutor'
    ? db.all('SELECT g.*, (SELECT COUNT(*) FROM users u WHERE u.group_id = g.id AND u.role = \'student\') AS n FROM groups g WHERE g.curator_id = ? ORDER BY g.name', req.user.id)
    : db.all('SELECT g.*, (SELECT COUNT(*) FROM users u WHERE u.group_id = g.id AND u.role = \'student\') AS n FROM groups g ORDER BY g.name LIMIT 20');
  const ids = groups.map((g) => g.id);
  const inGroups = ids.length ? `u.group_id IN (${ids.join(',')})` : '0';
  const studentsList = db.all(
    `SELECT u.id, ${nameSql()} AS name, u.social_category, u.funding, g.name AS grp,
       (SELECT COUNT(*) FROM attendance a WHERE a.student_id = u.id AND a.status = 'absent') AS absent,
       (SELECT COALESCE(SUM(points), 0) FROM social_activities s WHERE s.student_id = u.id AND s.status = 'verified') AS pts,
       (SELECT COUNT(*) FROM applications a WHERE a.student_id = u.id AND a.status IN ('new', 'review')) AS apps
     FROM users u LEFT JOIN groups g ON g.id = u.group_id WHERE u.role = 'student' AND ${inGroups} ORDER BY grp, name`,
  );
  const debtMap = A.debtCounts();
  studentsList.forEach((s) => { s.debts = debtMap.get(s.id) || 0; });
  res.render('office/tutor', { pageTitle: 'Tyutor kabineti', groups, studentsList });
});

/* --- Rektorat dashboardi --- */
admin.get('/rector', (req, res) => {
  const st = students("COALESCE(u.status, 'active') = 'active'");
  const teachers = db.all("SELECT degree, academic_title FROM users WHERE role = 'teacher' AND is_active = 1");
  const att = db.get("SELECT SUM(status <> 'excused') AS n, SUM(status IN ('present', 'late')) AS ok FROM attendance");
  const gr = db.get(`SELECT COUNT(*) AS n, SUM(CASE WHEN IFNULL(jn,0)+IFNULL(on_ball,0)+IFNULL(on2,0)+IFNULL(yn,0) >= ${G.PASS()} THEN 1 ELSE 0 END) AS ok, SUM(CASE WHEN IFNULL(jn,0)+IFNULL(on_ball,0)+IFNULL(on2,0)+IFNULL(yn,0) >= ${G.G4()} THEN 1 ELSE 0 END) AS good FROM grades WHERE yn IS NOT NULL`);
  const fin = db.get('SELECT COALESCE(SUM(amount), 0) AS due, (SELECT COALESCE(SUM(amount), 0) FROM payments) AS paid FROM contracts');
  const k = {
    students: st.length, teachers: teachers.length,
    degreeShare: teachers.length ? teachers.filter((t) => t.degree).length / teachers.length : 0,
    attendance: att.n ? att.ok / att.n : null, success: gr.n ? gr.ok / gr.n : null, quality: gr.n ? gr.good / gr.n : null,
    debts: A.debts({}).length, contractPaid: fin.due ? fin.paid / fin.due : null, fin,
    stipendMonth: db.value("SELECT COALESCE(SUM(amount), 0) FROM stipends WHERE month = strftime('%Y-%m', 'now')"),
    apps: db.value("SELECT COUNT(*) FROM applications WHERE status IN ('new', 'review')"),
    pubs: db.value("SELECT COUNT(*) FROM publications WHERE year = CAST(strftime('%Y', 'now') AS INTEGER)"),
    foreign: st.filter((s) => s.citizenship && s.citizenship !== 'UZ').length,
  };
  const byFaculty = countBy(st, 'faculty_name');
  const byCourse = countBy(st, (r) => (r.course_year ? `${r.course_year}-kurs` : '—')).sort((a, b) => String(a.key).localeCompare(String(b.key)));
  const byForm = countBy(st, 'edu_form', EDU_FORMS);
  const byFunding = countBy(st, (r) => r.funding || '', FUNDING);
  const kpiTop = teacherKpi().slice(0, 5);
  res.render('office/rector', { pageTitle: 'Rektorat paneli', k, byFaculty, byCourse, byForm, byFunding, kpiTop });
});

/* --- Hisobotlar --- */
admin.get('/reports', (req, res) => res.render('office/reports', { pageTitle: 'Statistik hisobotlar', REPORTS }));
admin.get('/reports/:key.xlsx', (req, res, next) => {
  const sheets = reportSheets(req.params.key);
  if (!sheets) return next(notFound());
  audit.log(req, 'export', 'reports', null, req.params.key);
  sendXlsx(res, `hisobot-${req.params.key}.xlsx`, sheets);
});

/* --- Integratsiyalar --- */
const INTEG = [
  { key: 'oneid', title: 'OneID (yagona identifikatsiya tizimi)', fields: [['integ_oneid_client', 'Client ID'], ['integ_oneid_secret', 'Client secret'], ['integ_oneid_redirect', 'Qaytish manzili (…/auth/oneid/callback)'], ['integ_oneid_url', 'Avtorizatsiya manzili (ixtiyoriy)']] },
  { key: 'edu', title: 'Vazirlik axborot tizimi API', fields: [['integ_edu_url', 'API manzili (https://…)'], ['integ_edu_token', 'Kirish tokeni (Bearer)']] },
  { key: 'eimzo', title: 'E-IMZO (elektron raqamli imzo)', fields: [['integ_eimzo_url', 'E-IMZO server manzili'], ['integ_eimzo_key', 'API kalit']] },
  { key: 'sms', title: 'SMS xabarnoma (Eskiz)', fields: [['integ_sms_login', 'Login (email)'], ['integ_sms_password', 'Parol'], ['integ_sms_from', 'Yuboruvchi nomi'], ['integ_sms_url', 'API manzili (ixtiyoriy)']] },
  { key: 'net', title: 'Tarmoq va QR-davomat', fields: [['public_url', 'Tizimning tashqi manzili (https://talim.univ.uz)'], ['qr_allowed_ips', "QR uchun ruxsat etilgan IP prefikslar (10.,192.168.)"]] },
];
const OPTIONAL = new Set(['integ_oneid_url', 'integ_sms_url', 'public_url', 'qr_allowed_ips', 'integ_sms_from']);
admin.get('/integrations', (req, res) => {
  const I = require('../services/integrations');
  const vals = {};
  for (const g of INTEG) for (const [k] of g.fields) vals[k] = I.val(k);
  const configured = Object.fromEntries(INTEG.map((g) => [g.key, g.fields.filter(([k]) => !OPTIONAL.has(k)).every(([k]) => vals[k])]));
  res.render('office/integrations', { pageTitle: 'Integratsiyalar', INTEG, vals, configured, SECRET: I.SECRET_KEYS, test: req.session.integTest || null });
  delete req.session.integTest;
});
admin.post('/integrations', (req, res) => {
  const I = require('../services/integrations');
  const errors = [];
  for (const g of INTEG) {
    for (const [k] of g.fields) {
      if (req.body[k] === undefined) continue;
      const v = str(req.body[k], 500).trim();
      if (I.SECRET_KEYS.includes(k)) {
        if (v.startsWith('••••')) continue; // o'zgartirilmagan maxfiy qiymat
        settings.setSecret(k, v);
        continue;
      }
      if (/_url$|_redirect$/.test(k) && v && !/^https:\/\/[^\s]+$/.test(v) && !(k === 'public_url' && /^http:\/\/[^\s]+$/.test(v))) { errors.push(`${k}: faqat https:// manzil`); continue; }
      if (k === 'qr_allowed_ips' && v && !/^[\d.:a-f, ]+$/i.test(v)) { errors.push('IP prefikslar formati noto‘g‘ri'); continue; }
      settings.set(k, v);
    }
  }
  audit.log(req, 'update', 'settings', null, 'integratsiyalar');
  req.flash(errors.length ? 'error' : 'success', errors.length ? errors.join('; ') : 'Integratsiya sozlamalari saqlandi (maxfiy kalitlar shifrlangan holda).');
  res.redirect('/admin/integrations');
});
admin.post('/integrations/test/:key', ah(async (req, res) => {
  const key = String(req.params.key);
  if (!INTEG.some((g) => g.key === key)) return res.redirect('/admin/integrations');
  const r = await require('../services/integrations').test(key);
  audit.log(req, 'test', 'settings', null, `${key}: ${r.ok ? 'ok' : r.message}`);
  req.session.integTest = { key, ...r };
  res.redirect('/admin/integrations');
}));
admin.get('/integrations/export/students.json', (req, res) => {
  const rows = students("COALESCE(u.status, 'active') = 'active'");
  res.setHeader('Content-Disposition', 'attachment; filename="talabalar.json"');
  res.json({
    generated_at: new Date().toISOString(), university: settings.get('university_name'), count: rows.length,
    items: rows.map((s) => ({
      student_id_number: s.student_code, pinfl: s.pinfl || null, full_name: s.full_name, gender: s.gender || null, birth_date: s.birth_date || null,
      citizenship: s.citizenship, province: s.region || null, faculty: s.faculty_name, specialty: { code: s.direction_code, name: s.direction_name },
      level: s.course_year, group: s.group_name, education_form: s.edu_form, payment_form: s.funding || null, education_type: s.degree, status: s.status || 'active',
    })),
  });
});

/* ========================================================================= */
const teacher = express.Router();
function ownSession(req) {
  const sess = uni.sessionDetail(toInt(req.params.id));
  if (!sess || !uni.sessionOwner(req.user, sess)) return null;
  return sess;
}
teacher.get('/attendance/:id/qr', (req, res, next) => {
  const sess = ownSession(req);
  if (!sess) return next(notFound('Dars topilmadi'));
  if (sess.date !== uni.today()) { req.flash('warning', 'QR-davomat faqat bugungi dars uchun.'); return res.redirect(`/teacher/attendance/${sess.id}`); }
  const open = sess.qr_open_until && sess.qr_open_until > db.toSqlDate(new Date());
  res.render('office/qr-teacher', { pageTitle: 'QR-davomat', sess, open, windowSec: qrWindow() });
});
teacher.post('/attendance/:id/qr', (req, res, next) => {
  const sess = ownSession(req);
  if (!sess) return next(notFound());
  const min = Math.max(1, Math.min(60, toInt(req.body.minutes) || 10));
  const until = req.body.action === 'close' ? null : db.toSqlDate(new Date(Date.now() + min * 60000));
  db.tx(() => {
    db.run('UPDATE attendance_sessions SET qr_open_until = ? WHERE id = ?', until, sess.id);
    // Ochilishda: barcha talabalar «kelmadi» deb belgilanadi, QR skanerlaganlar «keldi» bo'ladi
    if (until && !db.value('SELECT COUNT(*) FROM attendance WHERE session_id = ?', sess.id)) {
      for (const s of uni.groupStudents(sess.group_id)) db.run("INSERT OR IGNORE INTO attendance (session_id, student_id, status, note) VALUES (?, ?, 'absent', 'QR')", sess.id, s.id);
    }
  });
  req.flash('success', until ? `QR-kod ${min} daqiqaga ochildi.` : 'QR-davomat yopildi.');
  res.redirect(until ? `/teacher/attendance/${sess.id}/qr` : `/teacher/attendance/${sess.id}`);
});
teacher.get('/attendance/:id/qr.json', (req, res) => {
  const sess = ownSession(req);
  if (!sess) return res.status(404).json({ error: 'Topilmadi' });
  const open = sess.qr_open_until && sess.qr_open_until > db.toSqlDate(new Date());
  const idx = qrIdx();
  const base = publicBase(req);
  const url = `${base}/qr/${sess.id}/${qrToken(sess.id, idx)}`;
  const checked = db.all(
    `SELECT ${nameSql()} AS name, c.created_at, c.ip,
       (SELECT COUNT(*) FROM qr_checkins c2 WHERE c2.session_id = c.session_id AND c2.ip = c.ip AND c.ip <> '') AS same_ip
     FROM qr_checkins c JOIN users u ON u.id = c.student_id WHERE c.session_id = ? ORDER BY c.id DESC`, sess.id,
  ).map((c) => ({ name: c.name, created_at: c.created_at, suspicious: c.same_ip > 3 }));
  res.json({
    open: !!open, until: sess.qr_open_until, svg: open ? qr.svg(url, { scale: 6 }) : '', url: open ? url : '',
    local_host: /\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(base),
    expires_in: qrWindow() - (Math.floor(Date.now() / 1000) % qrWindow()), checked, total: uni.groupStudents(sess.group_id).length,
  });
});
teacher.get('/surveys', (req, res) => {
  const rows = db.all('SELECT s.*, (SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id = s.id) AS n FROM surveys s WHERE s.teacher_id = ? OR s.created_by = ? ORDER BY s.id DESC', req.user.id, req.user.id);
  res.render('office/teacher-surveys', { pageTitle: "So'rovnoma natijalari", rows });
});
teacher.get('/surveys/:id', (req, res, next) => {
  const sv = db.get(`SELECT s.*, ${nameSql()} AS teacher_name FROM surveys s LEFT JOIN users u ON u.id = s.teacher_id WHERE s.id = ? AND (s.teacher_id = ? OR s.created_by = ?)`, toInt(req.params.id), req.user.id, req.user.id);
  if (!sv) return next(notFound());
  res.render('office/survey-results', { pageTitle: sv.title, sv, R: surveyResults(sv), base: '/teacher' });
});

/* ========================================================================= */
const student = express.Router();
/* QR-davomat: talaba telefon kamerasi bilan skanerlaydi */
student.get('/qr/:sid/:token', (req, res, next) => {
  if (!req.user) return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
  if (!req.user.isStudent) return next(forbidden('QR-davomat faqat talabalar uchun.'));
  const sess = uni.sessionDetail(toInt(req.params.sid));
  let result = { ok: false, msg: 'Dars topilmadi.' };
  if (sess) {
    const now = db.toSqlDate(new Date());
    const idx = qrIdx();
    const token = String(req.params.token || '');
    const valid = /^[0-9a-f]{16}$/.test(token) && [idx, idx - 1].some((i) => safeEqual(qrToken(sess.id, i), token));
    const inGroup = uni.groupStudents(sess.group_id).some((s) => s.id === req.user.id);
    const dev = deviceId(req, res);
    const devUsed = db.get('SELECT 1 FROM qr_checkins WHERE session_id = ? AND device = ? AND student_id <> ?', sess.id, dev, req.user.id);
    if (!sess.qr_open_until || sess.qr_open_until < now) result = { ok: false, msg: 'QR-davomat yopilgan yoki muddati tugagan.' };
    else if (!valid) result = { ok: false, msg: "QR-kod eskirgan — ekrandagi yangi kodni skanerlang." };
    else if (!inGroup) result = { ok: false, msg: 'Siz bu dars guruhida emassiz.' };
    else if (!ipAllowed(req.ip)) result = { ok: false, msg: "QR-davomat faqat universitet tarmog'i (Wi-Fi) orqali qabul qilinadi." };
    else if (devUsed) result = { ok: false, msg: "Bu qurilmadan boshqa talaba allaqachon qayd etilgan — o'z telefoningizdan skanerlang." };
    else {
      db.tx(() => {
        db.run("INSERT INTO attendance (session_id, student_id, status, note) VALUES (?, ?, 'present', 'QR') ON CONFLICT(session_id, student_id) DO UPDATE SET status = 'present', note = 'QR'", sess.id, req.user.id);
        db.run('INSERT OR IGNORE INTO qr_checkins (session_id, student_id, ip, device) VALUES (?, ?, ?, ?)', sess.id, req.user.id, String(req.ip || '').slice(0, 60), dev);
      });
      result = { ok: true, msg: `Davomat qayd etildi: ${sess.discipline_name}, ${sess.pair}-para.` };
    }
  }
  res.status(result.ok ? 200 : 400).render('office/qr-student', { pageTitle: 'QR-davomat', result, sess });
});

student.get('/applications', requireStudent, (req, res) => {
  const rows = db.all('SELECT * FROM applications WHERE student_id = ? ORDER BY id DESC', req.user.id);
  res.render('office/my-applications', { pageTitle: 'Elektron arizalar', rows, APP_KINDS, APP_STATUS });
});
student.post('/applications', requireStudent, handleUpload('file'), (req, res) => {
  const kind = APP_KINDS[req.body.kind] ? req.body.kind : null;
  const body = str(req.body.body, 4000).trim();
  if (!kind || (kind !== 'reference' && body.length < 10)) {
    req.flash('error', 'Ariza turini tanlang va mazmunini yozing (kamida 10 belgi).');
    return res.redirect('/applications');
  }
  const open = db.value("SELECT COUNT(*) FROM applications WHERE student_id = ? AND kind = ? AND status IN ('new', 'review')", req.user.id, kind);
  if (open) { req.flash('warning', 'Bu turdagi arizangiz ko‘rib chiqilmoqda.'); return res.redirect('/applications'); }
  const fileId = req.file ? registerUpload(req.file, req.user.id, 'private') : null;
  const id = db.run('INSERT INTO applications (student_id, kind, body, file_id) VALUES (?, ?, ?, ?)', req.user.id, kind, body, fileId).lastInsertRowid;
  audit.log(req, 'create', 'applications', id, kind);
  req.flash('success', 'Ariza yuborildi. Holatini shu sahifada kuzatishingiz mumkin.');
  res.redirect('/applications');
});
student.get('/applications/:id/print', requireStudent, (req, res, next) => {
  const a = db.get("SELECT * FROM applications WHERE id = ? AND student_id = ? AND status = 'approved'", toInt(req.params.id), req.user.id);
  if (!a) return next(notFound());
  res.render('office/reference', { pageTitle: "Ma'lumotnoma", a, st: (A.transcript(a.student_id) || {}).student || req.user, APP_KINDS, uni: settings.get('university_name'), bare: true });
});
student.get('/applications/:id', requireStudent, (req, res) => res.redirect('/applications'));

function surveyForUser(user) {
  const aud = user.isStudent ? "('student', 'all')" : "('teacher', 'all')";
  return db.all(
    `SELECT s.*, ${nameSql()} AS teacher_name FROM surveys s LEFT JOIN users u ON u.id = s.teacher_id
     WHERE s.is_active = 1 AND s.audience IN ${aud} AND (s.closes_at IS NULL OR s.closes_at >= date('now')) ORDER BY s.id DESC`,
  ).map((s) => ({ ...s, done: !!db.get('SELECT 1 FROM survey_responses WHERE survey_id = ? AND respondent = ?', s.id, respondentHash(user.id, s.id)) }));
}
student.get('/surveys', (req, res, next) => {
  if (!req.user) return next();
  res.render('office/my-surveys', { pageTitle: "So'rovnomalar", rows: surveyForUser(req.user) });
});
student.get('/surveys/:id', (req, res, next) => {
  if (!req.user) return next();
  const sv = surveyForUser(req.user).find((s) => s.id === toInt(req.params.id));
  if (!sv) return next(notFound("So'rovnoma topilmadi yoki yopilgan"));
  const qs = db.all('SELECT * FROM survey_questions WHERE survey_id = ? ORDER BY sort_order, id', sv.id);
  res.render('office/survey-take', { pageTitle: sv.title, sv, qs });
});
student.post('/surveys/:id', (req, res, next) => {
  if (!req.user) return next();
  const sv = surveyForUser(req.user).find((s) => s.id === toInt(req.params.id));
  if (!sv) return next(notFound());
  if (sv.done) { req.flash('info', "Siz bu so'rovnomada qatnashgansiz."); return res.redirect('/surveys'); }
  const qs = db.all('SELECT * FROM survey_questions WHERE survey_id = ?', sv.id);
  const ans = {};
  for (const q of qs) {
    const v = req.body[`q_${q.id}`];
    if (q.kind === 'scale') { const n = toInt(v); if (n >= 1 && n <= 5) ans[q.id] = n; }
    else if (q.kind === 'choice') { const n = toInt(v); if (n !== null && n >= 0 && n < q.options.split(';').length) ans[q.id] = n; }
    else if (v) ans[q.id] = str(v, 1000).trim();
  }
  const missing = qs.filter((q) => q.kind !== 'text' && ans[q.id] === undefined).length;
  if (missing) { req.flash('error', `${missing} ta savolga javob berilmagan.`); return res.redirect(`/surveys/${sv.id}`); }
  db.run('INSERT OR IGNORE INTO survey_responses (survey_id, respondent, answers) VALUES (?, ?, ?)', sv.id, respondentHash(req.user.id, sv.id), JSON.stringify(ans));
  req.flash('success', "Rahmat! Javoblaringiz anonim tarzda qabul qilindi.");
  res.redirect('/surveys');
});

student.get('/social', requireStudent, (req, res) => {
  const rows = db.all('SELECT * FROM social_activities WHERE student_id = ? ORDER BY date DESC', req.user.id);
  const pts = rows.filter((r) => r.status === 'verified').reduce((a, r) => a + r.points, 0);
  const rank = db.value(
    `SELECT COUNT(*) + 1 FROM (SELECT student_id, SUM(points) AS p FROM social_activities WHERE status = 'verified' GROUP BY student_id) t WHERE t.p > ?`, pts,
  );
  res.render('office/my-social', { pageTitle: 'Ijtimoiy faolligim', rows, pts, rank, CATS: R.SOCIAL_CATS });
});
student.post('/social', requireStudent, (req, res) => {
  const cat = R.SOCIAL_CATS[req.body.category] ? req.body.category : null;
  const title = str(req.body.title, 300).trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.body.date || '') ? req.body.date : null;
  if (!cat || title.length < 5 || !date || date > uni.today()) { req.flash('error', "Yo'nalish, tadbir nomi (kamida 5 belgi) va o'tgan sanani kiriting."); return res.redirect('/social'); }
  db.run('INSERT INTO social_activities (student_id, category, title, date, points) VALUES (?, ?, ?, ?, 1)', req.user.id, cat, title, date);
  req.flash('success', 'Faollik yuborildi — tyutor tasdiqlagach reytingga qo‘shiladi.');
  res.redirect('/social');
});

module.exports = { admin, teacher, student, teacherKpi, stipendCandidates, reportSheets, REPORTS, APP_KINDS, APP_STATUS, qrToken, qrIdx, quotaHash, quotaSignature, surveyResults, respondentHash };
