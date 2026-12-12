'use strict';
const path = require('path');
const express = require('express');
const compression = require('compression');

const config = require('./config');
const db = require('./db');
const { securityHeaders } = require('./lib/security');
const { sessionMiddleware, flashLocals } = require('./lib/session');
const { loadUser, csrf, forcePasswordChange } = require('./middleware/auth');
const { icon } = require('./lib/icons');
const fmt = require('./lib/format');
const i18n = require('./lib/i18n');
const util = require('./lib/util');
const settings = require('./services/settings');
const { MODES } = require('./services/learning');

/**
 * Statik fayllar versiyasi — CSS va JS mazmunidan olingan xesh.
 * Fayl o'zgarsa manzil (?v=...) ham o'zgaradi, brauzer eski keshni ishlatmaydi.
 */
function assetHash() {
  try {
    const h = require('crypto').createHash('sha1');
    for (const f of ['public/css/app.css', 'public/js/app.js', 'public/js/builder.js', 'public/js/theme.js']) h.update(require('fs').readFileSync(path.join(config.ROOT, f)));
    return h.digest('hex').slice(0, 10);
  } catch {
    return require('../package.json').version;
  }
}

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(config.ROOT, 'views'));
app.set('trust proxy', config.trustProxy ? 1 : false);
app.disable('x-powered-by');
if (config.isProd) app.set('view cache', true);

// Barcha shablonlar uchun yordamchilar
Object.assign(app.locals, {
  icon,
  fmt,
  qs: util.qs,
  MODES,
  md: require('./services/content').md,
  embedUrl: require('./lib/video').embedUrl,
  Q_TYPES: require('./services/content').Q_TYPES,
  grading: require('./lib/grading'),
  oneidOn: () => require('./services/integrations').oneid.configured(),
  assetVersion: assetHash(),
});

app.use(compression());
app.use(securityHeaders);

// Statik fayllar (sessiya va DB so'rovlarisiz, uzoq muddatli kesh bilan)
app.use(
  '/static',
  express.static(path.join(config.ROOT, 'public'), {
    maxAge: config.isProd ? '30d' : 0,
    etag: true,
    index: false,
  }),
);
app.get('/favicon.ico', (req, res) => res.redirect(301, '/static/img/favicon.svg'));
app.get('/robots.txt', (req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /admin\nDisallow: /files\n'));
app.get('/healthz', (req, res) => res.json({ ok: true, driver: db.driver }));

// Umumiy DoS himoyasi (IP bo'yicha): daqiqasiga 600 ta so'rov, shundan o'zgartiruvchi (POST va h.k.) — 120 ta
const { rateLimiter } = require('./lib/security');
const anyLimiter = rateLimiter({ name: 'any', store: 'memory', windowMs: 60000, max: +process.env.RATE_LIMIT_ANY || 600, message: "So'rovlar juda ko'p — bir daqiqadan so'ng qayta urinib ko'ring." });
const writeLimiter = rateLimiter({ name: 'write', store: 'memory', windowMs: 60000, max: +process.env.RATE_LIMIT_WRITE || 120, message: "Juda ko'p amal bajarildi — bir daqiqa kuting." });
app.use((req, res, next) => (req.path === '/healthz' ? next() : anyLimiter(req, res, next)));
app.use((req, res, next) => (['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? next() : writeLimiter(req, res, next)));
// Faqat ma'lum HTTP metodlar (TRACE va boshqalar rad etiladi)
app.use((req, res, next) => (['GET', 'HEAD', 'POST', 'OPTIONS'].includes(req.method) ? next() : res.status(405).type('text/plain').send('Method Not Allowed')));

app.use(express.urlencoded({ extended: false, limit: '2mb', parameterLimit: 2000 }));
app.use(express.json({ limit: '4mb' }));

app.use(sessionMiddleware);
app.use(flashLocals);
app.use(loadUser);
app.use(i18n.middleware);
app.use(csrf);
app.use(forcePasswordChange);

app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.query = req.query || {};
  res.locals.siteName = settings.get('site_name', 'ILMS');
  res.locals.registrationOpen = settings.get('registration_open', '0') === '1';
  // Demo hisoblar faqat demo ma'lumotlar yuklanganda va production'da aniq ruxsat berilganda (ALLOW_DEMO_IN_PROD=1) ko'rsatiladi
  res.locals.showDemo = settings.get('demo_data', '0') === '1' && (!config.isProd || process.env.ALLOW_DEMO_IN_PROD === '1');
  res.locals.universityName = settings.get('university_name', 'ILMS Universiteti');
  res.locals.isActive = (prefix, exact = false) =>
    exact ? req.path === prefix : req.path === prefix || req.path.startsWith(prefix.endsWith('/') ? prefix : prefix + '/');
  res.locals.pageTitle = '';
  res.locals.fmt = fmt.forLang(req.lang);
  res.locals.i18nClient = i18n.clientStrings(req.lang);
  next();
});

// Tilni almashtirish: /lang/oz?next=/dashboard
app.get('/lang/:code', (req, res) => {
  const code = i18n.LANGS[req.params.code] ? req.params.code : i18n.DEFAULT;
  res.cookie('lang', code, { path: '/', maxAge: 365 * 86400 * 1000, sameSite: 'lax', secure: config.secureCookies });
  if (req.user) db.run('UPDATE users SET lang = ? WHERE id = ?', code, req.user.id);
  const next = String(req.query.next || '');
  res.redirect(util.safeNext(next, '/') !== '/' && !next.startsWith('/lang/') ? next : '/');
});

// Marshrutlar
app.use(require('./routes/legacy'));
app.use(require('./routes/auth'));
app.use(require('./routes/core'));
app.use(require('./routes/academic').student);
app.use(require('./routes/office').student);
app.use('/learn', require('./routes/learn'));
app.use('/quiz', require('./routes/quiz'));
app.use('/practical', require('./routes/practical'));
app.use('/drive', require('./routes/drive'));
app.use('/teacher', require('./routes/teacher'));
app.use('/admin', require('./routes/admin'));

// 404
app.use((req, res, next) => next(util.notFound()));

// Xatolarni qayta ishlash
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}\n`, err);
  const wantsJson =
    req.xhr || ((req.get('accept') || '').includes('application/json') && !(req.get('accept') || '').includes('text/html'));
  if (res.headersSent) return;
  if (wantsJson) return res.status(status).json({ error: status >= 500 ? 'Serverda xatolik' : err.message });
  if (err.csrf && req.flash) {
    req.flash('error', err.message);
    return res.redirect(util.back(req, '/'));
  }
  if (err.type === 'entity.too.large') {
    req.flash('error', "Yuborilgan ma'lumot hajmi juda katta.");
    return res.redirect(util.back(req, '/'));
  }
  res.status(status);
  try {
    res.render('error', {
      pageTitle: status === 404 ? 'Topilmadi' : 'Xatolik',
      status,
      message: status >= 500 ? "Serverda kutilmagan xatolik yuz berdi. Iltimos, birozdan so'ng qayta urinib ko'ring." : err.message,
      detail: !config.isProd && status >= 500 ? err.stack : null,
    });
  } catch (e) {
    res.type('text/plain').send(`${status} — ${err.message}`);
  }
});

module.exports = app;
