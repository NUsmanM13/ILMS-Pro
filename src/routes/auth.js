'use strict';
const express = require('express');
const db = require('../db');
const { hashPassword, verifyPassword, passwordProblem, rateLimiter } = require('../lib/security');
const { ah, str, safeNext } = require('../lib/util');
const settings = require('../services/settings');
const { notifyAdmins } = require('../services/notify');
const { panelHome } = require('../middleware/auth');
const audit = require('../lib/audit');

const router = express.Router();

const loginLimiter = rateLimiter({
  name: 'login',
  windowMs: 15 * 60 * 1000,
  max: 10,
  key: (req) => `${req.ip}|${String((req.body && req.body.username) || '').toLowerCase()}`,
  message: "Juda ko'p muvaffaqiyatsiz urinish. 15 daqiqadan so'ng qayta urinib ko'ring.",
});
const registerLimiter = rateLimiter({ name: 'register', windowMs: 60 * 60 * 1000, max: 10 });
// Hisob bo'yicha bloklash: bitta login uchun turli IP'lardan 15 ta muvaffaqiyatsiz urinish → 30 daqiqa (taqsimlangan brute-force himoyasi)
const accountLimiter = rateLimiter({ name: 'acct', windowMs: 30 * 60 * 1000, max: 15 });

// Foydalanuvchi topilmaganda ham bir xil vaqt sarflash uchun haqiqiy "soxta" xesh
let dummyHash = null;
hashPassword('ilms-dummy-password').then((h) => (dummyHash = h));

function logIn(req, user) {
  req.sessionCtl.regenerate();
  req.session.userId = user.id;
  db.run("UPDATE users SET last_login_at = datetime('now') WHERE id = ?", user.id);
}

router.get('/login', (req, res) => {
  if (req.user) return res.redirect(panelHome(req.user));
  res.render('auth/login', { pageTitle: 'Kirish', next: safeNext(req.query.next, ''), values: {}, errors: {} });
});

/* ---------------- OneID orqali kirish (JShShIR bo'yicha mavjud hisobga bog'lanadi) ---------------- */
router.get('/auth/oneid', (req, res) => {
  const I = require('../services/integrations');
  if (!I.oneid.configured()) { req.flash('error', 'OneID orqali kirish hozircha ulanmagan.'); return res.redirect('/login'); }
  const state = require('crypto').randomBytes(16).toString('hex');
  req.session.oneidState = { state, at: Date.now() };
  res.redirect(I.oneid.authorizeUrl(state));
});
router.get('/auth/oneid/callback', loginLimiter, ah(async (req, res) => {
  const I = require('../services/integrations');
  const saved = req.session.oneidState;
  delete req.session.oneidState;
  const { safeEqual } = require('../lib/security');
  if (!saved || Date.now() - saved.at > 10 * 60000 || !safeEqual(saved.state, String(req.query.state || ''))) {
    req.flash('error', 'OneID sessiyasi eskirgan — qaytadan urinib ko‘ring.');
    return res.redirect('/login');
  }
  let who;
  try {
    who = await I.oneid.identify(str(req.query.code, 500));
  } catch (e) {
    audit.log(req, 'login_failed', 'users', null, `OneID: ${e.message}`);
    req.flash('error', `OneID orqali kirib bo'lmadi: ${e.message}`);
    return res.redirect('/login');
  }
  const user = db.get('SELECT * FROM users WHERE pinfl = ? AND pinfl <> \'\'', who.pin);
  if (!user || !user.is_active) {
    audit.log(req, 'login_failed', 'users', user ? user.id : null, 'OneID: hisob topilmadi');
    req.flash('error', "Bu JShShIR bilan faol hisob topilmadi. Registrator ofisiga murojaat qiling.");
    return res.redirect('/login');
  }
  logIn(req, user);
  req.user = { id: user.id };
  audit.log(req, 'login', 'users', user.id, 'OneID');
  res.redirect(user.role === 'admin' ? '/admin' : user.role === 'teacher' ? '/teacher' : '/dashboard');
}));

router.post(
  '/login',
  loginLimiter,
  ah(async (req, res) => {
    const username = str(req.body.username, 150);
    const password = String(req.body.password || '');
    if (accountLimiter.isBlocked(username.toLowerCase())) {
      audit.log(req, 'login_blocked', 'users', null, username);
      return res.status(429).render('auth/login', {
        pageTitle: 'Kirish', next: safeNext(req.body.next, ''), values: { username },
        errors: { form: "Bu hisobga juda ko'p muvaffaqiyatsiz urinish bo'ldi — 30 daqiqadan so'ng qayta urinib ko'ring yoki parolni tiklang." },
      });
    }
    const user = db.get('SELECT * FROM users WHERE username = ?', username);
    // Vaqt bo'yicha hujumlarning oldini olish uchun foydalanuvchi topilmasa ham xesh tekshiriladi
    const ok = await verifyPassword(password, user ? user.password_hash : dummyHash);
    const next = safeNext(req.body.next, '');
    if (!user || !ok) {
      accountLimiter.hitKey(username.toLowerCase());
      audit.log(req, 'login_failed', 'users', user ? user.id : null, username);
      return res.status(400).render('auth/login', {
        pageTitle: 'Kirish', next, values: { username },
        errors: { form: "Foydalanuvchi nomi yoki parol noto'g'ri." },
      });
    }
    if (!user.is_active) {
      return res.status(403).render('auth/login', {
        pageTitle: 'Kirish', next, values: { username },
        errors: { form: 'Hisobingiz bloklangan. Administratorga murojaat qiling.' },
      });
    }
    loginLimiter.reset(req);
    accountLimiter.clearKey(username.toLowerCase());
    logIn(req, user);
    req.user = { id: user.id };
    audit.log(req, 'login', 'users', user.id);
    req.flash('success', `Xush kelibsiz, ${user.full_name || user.username}!`);
    if (user.must_change_password) return res.redirect('/change-password');
    // Rolga mos panel; «next» faqat shu rolga tegishli bo'lsa ishlatiladi
    const home = user.role === 'admin' ? '/admin' : user.role === 'teacher' ? '/teacher' : '/dashboard';
    const okNext = next && (user.role === 'admin' ? next.startsWith('/admin') : user.role === 'teacher' ? next.startsWith('/teacher') || next.startsWith('/learn') : !next.startsWith('/admin') && !next.startsWith('/teacher'));
    res.redirect(okNext ? next : home);
  }),
);

router.get('/register', (req, res) => {
  if (req.user) return res.redirect(panelHome(req.user));
  if (settings.get('registration_open', '0') !== '1') {
    req.flash('info', "Ro'yxatdan o'tish vaqtincha yopilgan. Administratorga murojaat qiling.");
    return res.redirect('/login');
  }
  res.render('auth/register', { pageTitle: "Ro'yxatdan o'tish", values: {}, errors: {}, groups: db.all('SELECT id, name FROM groups ORDER BY name') });
});

router.post(
  '/register',
  registerLimiter,
  ah(async (req, res) => {
    if (settings.get('registration_open', '0') !== '1') return res.redirect('/login');
    const values = {
      username: str(req.body.username, 150),
      full_name: str(req.body.full_name, 150),
      email: str(req.body.email, 254),
      group_id: parseInt(req.body.group_id, 10) || null,
    };
    const password = String(req.body.password || '');
    const password2 = String(req.body.password2 || '');
    const errors = {};
    if (!/^[\w.@+-]{3,150}$/.test(values.username))
      errors.username = "3–150 belgi: harflar, raqamlar va @ . + - _ belgilari.";
    else if (db.get('SELECT id FROM users WHERE username = ?', values.username))
      errors.username = 'Bu foydalanuvchi nomi band.';
    if (values.full_name.length < 3) errors.full_name = "To'liq ismingizni kiriting.";
    if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = "Email manzil noto'g'ri.";
    if (!values.group_id || !db.get('SELECT id FROM groups WHERE id = ?', values.group_id)) errors.group_id = 'Guruhingizni tanlang.';
    const pp = passwordProblem(password, values.username);
    if (pp) errors.password = pp;
    else if (password !== password2) errors.password2 = 'Parollar mos kelmadi.';
    if (Object.keys(errors).length) {
      return res.status(400).render('auth/register', { pageTitle: "Ro'yxatdan o'tish", values, errors, groups: db.all('SELECT id, name FROM groups ORDER BY name') });
    }
    const hash = await hashPassword(password);
    const r = db.run(
      "INSERT INTO users (username, full_name, email, group_id, password_hash, role) VALUES (?, ?, ?, ?, ?, 'student')",
      values.username, values.full_name, values.email, values.group_id, hash,
    );
    const user = db.get('SELECT * FROM users WHERE id = ?', r.lastInsertRowid);
    logIn(req, user);
    notifyAdmins('Yangi talaba', `${values.full_name} (${values.username}) ro'yxatdan o'tdi.`, `/admin/r/users/${user.id}/edit`);
    req.flash('success', "Ro'yxatdan muvaffaqiyatli o'tdingiz! O'qishni boshlang 🚀");
    res.redirect('/dashboard');
  }),
);

router.post('/logout', (req, res) => {
  if (req.user) audit.log(req, 'logout', 'users', req.user.id);
  req.sessionCtl.destroy();
  res.redirect('/login');
});

/* ---------- Parolni unutganlar: administratorga so'rov ---------- */
const forgotLimiter = rateLimiter({ name: 'forgot', windowMs: 60 * 60 * 1000, max: 5 });
router.get('/forgot', (req, res) => {
  if (req.user) return res.redirect(panelHome(req.user));
  res.render('auth/forgot', { pageTitle: 'Parolni tiklash', sent: false, values: {} });
});

router.post('/forgot', forgotLimiter, (req, res) => {
  const username = str(req.body.username, 150);
  const note = str(req.body.note, 500);
  if (!username) {
    req.flash('error', 'Login kiriting.');
    return res.redirect('/forgot');
  }
  const u = db.get('SELECT id FROM users WHERE username = ?', username);
  // Foydalanuvchi mavjudligini oshkor qilmaslik uchun javob har doim bir xil
  if (u && !db.get("SELECT id FROM password_requests WHERE user_id = ? AND status = 'pending'", u.id)) {
    db.run('INSERT INTO password_requests (username, user_id, note) VALUES (?, ?, ?)', username, u.id, note);
    const admins = db.all("SELECT id FROM users WHERE role = 'admin' AND is_active = 1");
    for (const a of admins) {
      db.run("INSERT INTO notifications (user_id, title, body, link) VALUES (?, 'Parol tiklash so''rovi', ?, '/admin/password-requests')", a.id, `${username}: ${note || 'izohsiz'}`);
    }
  }
  res.render('auth/forgot', { pageTitle: 'Parolni tiklash', sent: true, values: {} });
});

/* ---------- Majburiy parol almashtirish (vaqtinchalik parol bilan kirganda) ---------- */
router.get('/change-password', (req, res) => {
  if (!req.user) return res.redirect('/login');
  res.render('auth/change-password', { pageTitle: "Parolni o'zgartirish", errors: {} });
});

router.post(
  '/change-password',
  ah(async (req, res) => {
    if (!req.user) return res.redirect('/login');
    const u = db.get('SELECT * FROM users WHERE id = ?', req.user.id);
    const pw = String(req.body.password || '');
    const errors = {};
    const ok = await verifyPassword(String(req.body.current || ''), u.password_hash);
    if (!ok) errors.current = "Joriy (vaqtinchalik) parol noto'g'ri.";
    const p = passwordProblem(pw, u.username);
    if (p) errors.password = p;
    else if (pw !== String(req.body.password2 || '')) errors.password2 = 'Parollar mos kelmadi.';
    else if (ok && (await verifyPassword(pw, u.password_hash))) errors.password = "Yangi parol eskisidan farq qilishi kerak.";
    if (Object.keys(errors).length) return res.status(400).render('auth/change-password', { pageTitle: "Parolni o'zgartirish", errors });
    db.run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', await hashPassword(pw), u.id);
    audit.log(req, 'password_change', 'users', u.id);
    req.flash('success', "Parol o'zgartirildi. Xush kelibsiz!");
    res.redirect(panelHome(req.user));
  }),
);

module.exports = router;
