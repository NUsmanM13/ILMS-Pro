'use strict';
const config = require('./src/config');
const db = require('./src/db');
const app = require('./src/app');

// Baza bo'sh bo'lsa: ishlab chiqish rejimida — demo ma'lumotlar; production'da — faqat bitta administrator
// (tasodifiy kuchli parol bilan, birinchi kirishda almashtirish majburiy). Demo kerak bo'lsa: DEMO_SEED=1
if (!db.value('SELECT COUNT(*) FROM users')) {
  if (config.isProd && process.env.DEMO_SEED !== '1') {
    require('./scripts/bootstrap').bootstrapAdmin();
  } else {
    console.log('[ILMS] Baza bo\'sh — demo ma\'lumotlar yuklanmoqda...');
    require('./scripts/seed').seed();
  }
}
// Production'da demo ma'lumotlar qolgan bo'lsa — hammaga ma'lum parollar ishlamasligi uchun barcha hisoblar parolni almashtirishga majburlanadi
if (config.isProd && db.value("SELECT value FROM settings WHERE key = 'demo_data'") === '1' && process.env.ALLOW_DEMO_IN_PROD !== '1') {
  const n = db.run('UPDATE users SET must_change_password = 1 WHERE must_change_password = 0').changes;
  console.warn(`[ILMS] DIQQAT: production rejimida demo ma'lumotlar topildi — ${n} ta hisob keyingi kirishda parolni almashtiradi.`);
}

// Egasiz qolgan yuklangan fayllarni muntazam tozalash (soatiga bir marta)
const { cleanupOrphans } = require('./src/lib/upload');
setInterval(() => {
  try {
    cleanupOrphans();
  } catch (e) {
    console.error('[cleanup]', e.message);
  }
}, 3600 * 1000).unref();

// Kunlik avtomatik zaxira nusxa (ishga tushganda va har soatda tekshiriladi)
const backup = require('./src/lib/backup');
const runBackup = () => {
  try {
    const name = backup.autoBackup();
    if (name) console.log(`[backup] Avtomatik zaxira nusxa: ${name}`);
  } catch (e) {
    console.error('[backup]', e.message);
  }
};
setTimeout(runBackup, 5000).unref();
setInterval(runBackup, 3600 * 1000).unref();

// To'xtatish uchun: PID fayli va «to'xtatish so'rovi» fayli (toxtatish.bat ishlatadi)
const PID_FILE = require('path').join(config.DATA_DIR, 'server.pid');
const STOP_FILE = require('path').join(config.DATA_DIR, 'stop.request');
const fsx = require('fs');

const server = app.listen(config.port, config.host, () => {
  try { fsx.unlinkSync(STOP_FILE); } catch { /* yo'q */ }
  try { fsx.writeFileSync(PID_FILE, `${process.pid}\r\n${config.port}\r\n`); } catch { /* noop */ }
  setInterval(() => {
    if (fsx.existsSync(STOP_FILE)) shutdown("to'xtatish so'rovi");
  }, 1000).unref();
  console.log(`\n  ILMS ishga tushdi:  http://localhost:${config.port}`);
  console.log(`  SQLite drayveri:    ${db.driver}`);
  console.log(`  Rejim:              ${config.isProd ? 'production' : 'development'}\n`);
});

let stopping = false;
function shutdown(sig) {
  if (stopping) return;
  stopping = true;
  console.log(`\n[ILMS] ${sig} — to'xtatilmoqda...`);
  server.close(() => {
    try {
      db.raw.close();
    } catch { /* noop */ }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('exit', () => {
  try {
    if (fsx.readFileSync(PID_FILE, 'utf8').split(/\r?\n/)[0] === String(process.pid)) fsx.unlinkSync(PID_FILE);
  } catch { /* noop */ }
});
