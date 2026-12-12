'use strict';
const db = require('../db');
const { safeEqual, randomToken } = require('../lib/security');
const { forbidden } = require('../lib/util');

/** Sessiyadan foydalanuvchini yuklash */
function loadUser(req, res, next) {
  req.user = null;
  if (req.session.userId) {
    const u = db.get(
      `SELECT id, username, full_name, email, group_name, group_id, department_id, student_code, phone, position, role, is_active,
              must_change_password, lang, created_at, last_login_at, staff_role FROM users WHERE id = ?`,
      req.session.userId,
    );
    if (u && u.is_active) {
      u.isStaff = u.role === 'teacher' || u.role === 'admin';
      u.isAdmin = u.role === 'admin';
      u.isSuper = u.role === 'admin' && !u.staff_role; // to'liq huquqli administrator
      u.isTeacher = u.role === 'teacher';
      u.isStudent = u.role === 'student';
      u.displayName = u.full_name || u.username;
      req.user = u;
    } else {
      delete req.session.userId;
    }
  }
  res.locals.user = req.user;
  res.locals.can = (href) => require('../lib/perms').allowed(req.user, href);
  res.locals.panel = req.user ? (req.user.isAdmin ? 'admin' : req.user.isTeacher ? 'teacher' : 'student') : 'guest';
  res.locals.panelHome = panelHome(req.user);
  if (req.user) {
    res.locals.unreadCount = db.value('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0', req.user.id);
  } else {
    res.locals.unreadCount = 0;
  }
  next();
}

/** Har bir rolning o'z paneli */
function panelHome(user) {
  if (!user) return '/';
  if (user.isAdmin) return '/admin';
  if (user.isTeacher) return '/teacher';
  return '/dashboard';
}

/** Faqat talabalar uchun sahifalar: xodimlar o'z paneliga yo'naltiriladi */
function requireStudent(req, res, next) {
  if (!req.user) return requireAuth(req, res, next);
  if (req.user.isStudent) return next();
  if (req.method === 'GET') return res.redirect(panelHome(req.user));
  return next(forbidden("Bu amal faqat talabalar uchun"));
}

/** Faqat o'qituvchi paneli */
function requireTeacher(req, res, next) {
  if (!req.user) return requireAuth(req, res, next);
  if (req.user.isTeacher) return next();
  if (req.user.isAdmin && req.method === 'GET') return res.redirect('/admin');
  return next(forbidden("Bu bo'lim faqat o'qituvchilar uchun"));
}

/** Vaqtinchalik parol bilan kirgan foydalanuvchi avval parolini almashtirishi shart */
function forcePasswordChange(req, res, next) {
  if (!req.user || !req.user.must_change_password) return next();
  const allowed = ['/change-password', '/logout'];
  if (allowed.includes(req.path) || req.path.startsWith('/static')) return next();
  if (req.method !== 'GET') return next(forbidden('Avval parolingizni almashtiring'));
  return res.redirect('/change-password');
}

function requireAuth(req, res, next) {
  if (req.user) return next();
  if (req.xhr || (req.get('accept') || '').includes('application/json') && !(req.get('accept') || '').includes('text/html')) {
    return res.status(401).json({ error: 'Tizimga kiring' });
  }
  req.flash('info', 'Davom etish uchun tizimga kiring.');
  return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
}

function requireStaff(req, res, next) {
  if (!req.user) return requireAuth(req, res, next);
  if (req.user.isStaff) return next();
  return next(forbidden());
}

function requireAdmin(req, res, next) {
  if (!req.user) return requireAuth(req, res, next);
  if (req.user.isAdmin) return next();
  return next(forbidden('Bu bo\'lim faqat administratorlar uchun'));
}

/**
 * CSRF himoyasi (synchronizer token). Token: formadagi _csrf, X-CSRF-Token sarlavhasi
 * yoki multipart formalar uchun ?_csrf= query parametri.
 */
function csrf(req, res, next) {
  if (!req.session.csrf) req.session.csrf = randomToken(24);
  res.locals.csrfToken = req.session.csrf;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const sent = (req.body && req.body._csrf) || req.get('x-csrf-token') || (req.query && req.query._csrf);
  if (safeEqual(sent, req.session.csrf)) return next();
  const err = new Error("Xavfsizlik tokeni eskirgan. Sahifani yangilab, qayta urinib ko'ring.");
  err.status = 403;
  err.csrf = true;
  return next(err);
}

module.exports = { loadUser, requireAuth, requireStaff, requireAdmin, requireStudent, requireTeacher, forcePasswordChange, panelHome, csrf };
