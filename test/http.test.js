'use strict';
// HTTP darajasidagi xavfsizlik testlari: production rejimida bo'sh baza → faqat administrator (demo parollarsiz)
const { tempEnv } = require('./helpers');
tempEnv();
process.env.NODE_ENV = 'production';
process.env.ADMIN_PASSWORD = 'Test-Admin-2026!x';
const test = require('node:test');
const assert = require('node:assert/strict');

let base;
let server;
const db = require('../src/db');

test.before(async () => {
  require('../scripts/bootstrap').bootstrapAdmin();
  const app = require('../src/app');
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => new Promise((r) => server.close(r)));

const get = (p, opt = {}) => fetch(base + p, { redirect: 'manual', ...opt });

test("production: demo hisoblar yo'q, faqat administrator (parolni almashtirish majburiy)", () => {
  assert.equal(db.value('SELECT COUNT(*) FROM users'), 1);
  assert.equal(db.value("SELECT must_change_password FROM users WHERE username = 'admin'"), 1);
});

test('xavfsizlik sarlavhalari', async () => {
  const r = await get('/login');
  const h = r.headers;
  assert.match(h.get('content-security-policy'), /default-src 'self'/);
  assert.match(h.get('content-security-policy'), /object-src 'none'/);
  assert.equal(h.get('x-content-type-options'), 'nosniff');
  assert.equal(h.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(h.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(h.get('x-powered-by'), null);
});

test("ruxsat etilmagan HTTP metodlar rad etiladi", async () => {
  for (const m of ['PUT', 'DELETE', 'PATCH']) assert.equal((await get('/login', { method: m })).status, 405, m);
});

test('CSRF tokenisiz POST rad etiladi', async () => {
  const r = await get('/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'username=admin&password=x' });
  assert.ok([403, 400, 302].includes(r.status), String(r.status));
  if (r.status === 302) assert.doesNotMatch(r.headers.get('location'), /^\/(admin|dashboard|teacher|change-password)/, 'CSRF tokenisiz kirish bo\'lmadi');
});

test('himoyalangan sahifalar va fayllar autentifikatsiyasiz ochilmaydi', async () => {
  for (const p of ['/admin', '/dashboard', '/files/1', '/admin/backups', '/teacher']) {
    const r = await get(p);
    assert.ok([302, 401, 403, 404].includes(r.status), `${p} → ${r.status}`);
    if (r.status === 302) assert.match(r.headers.get('location'), /^\/login/);
  }
});

test('open redirect: /lang va login «next» faqat ichki yo\'l', async () => {
  for (const n of ['//evil.com', '/\\evil.com', 'https://evil.com']) {
    const r = await get(`/lang/oz?next=${encodeURIComponent(n)}`);
    assert.equal(r.headers.get('location'), '/', n);
  }
});

async function loginForm() {
  const r = await get('/login');
  const cookie = (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')]).map((c) => c.split(';')[0]).join('; ');
  const html = await r.text();
  const token = (html.match(/name="_csrf" value="([^"]+)"/) || [])[1];
  return { cookie, token };
}

test("hisob bo'yicha bloklash: ko'p muvaffaqiyatsiz urinishdan keyin to'g'ri parol ham qabul qilinmaydi", async () => {
  db.run("INSERT INTO users (username, full_name, role, password_hash) SELECT 'victim', 'V', 'student', password_hash FROM users WHERE username = 'admin'");
  for (let i = 0; i < 16; i++) {
    const { cookie, token } = await loginForm();
    // Har xil «IP» simulyatsiyasi shart emas: hisob hisoblagichi IP'dan mustaqil
    await get('/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie }, body: `_csrf=${encodeURIComponent(token)}&username=victim&password=wrong${i}` });
  }
  const { cookie, token } = await loginForm();
  const r = await get('/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie }, body: `_csrf=${encodeURIComponent(token)}&username=victim&password=${encodeURIComponent(process.env.ADMIN_PASSWORD)}` });
  // IP+login cheklovi (10/15 daq) yoki hisob cheklovi (15/30 daq) — har holda to'g'ri parol bilan ham kirish bo'lmaydi
  assert.ok(r.status === 429 || (r.status === 302 && /^\/login/.test(r.headers.get('location') || '')), `${r.status} ${r.headers.get('location')}`);
  assert.ok(db.value("SELECT count FROM rate_limits WHERE k = 'acct|victim'") >= 10, 'hisob hisoblagichi yuritiladi');
});

test("fayl xavfsizligi: egasiz/begona fayl 404 (IDOR), mavjudligi oshkor qilinmaydi", async () => {
  const fs = require('fs');
  const path = require('path');
  const cfg = require('../src/config');
  fs.writeFileSync(path.join(cfg.UPLOAD_DIR, 'secret.pdf'), '%PDF-1.4 maxfiy');
  const fid = db.run("INSERT INTO uploads (path, original_name, mime, size, owner_id, visibility) VALUES ('secret.pdf', 'tibbiy.pdf', 'application/pdf', 15, (SELECT id FROM users WHERE username = 'admin'), 'private')").lastInsertRowid;
  const st = db.run("INSERT INTO users (username, full_name, role, password_hash) SELECT 'student2', 'S', 'student', password_hash FROM users WHERE username = 'admin'").lastInsertRowid;
  const fa = require('../src/lib/fileAccess');
  assert.equal(fa.canAccess({ id: st, role: 'student', isStaff: false }, db.get('SELECT * FROM uploads WHERE id = ?', fid)), false);
  assert.equal(fa.canAccess({ id: 999, role: 'admin', isAdmin: true, isStaff: true, staff_role: 'accountant', isSuper: false }, db.get('SELECT * FROM uploads WHERE id = ?', fid)), false, 'buxgalter begona faylni ololmaydi');
  assert.equal(fa.canAccess({ id: 999, role: 'admin', isAdmin: true, isStaff: true, staff_role: '', isSuper: true }, db.get('SELECT * FROM uploads WHERE id = ?', fid)), true);
});

test("rate-limit jadvali umumiy (bir nechta jarayon uchun)", () => {
  assert.ok(db.value("SELECT COUNT(*) FROM rate_limits WHERE k LIKE 'acct|%'") >= 1);
});

test('versiyalangan migratsiyalar qo\'llangan', () => {
  assert.deepEqual(db.all('SELECT version FROM schema_migrations ORDER BY version').map((r) => r.version), db.MIGRATIONS.map((m) => m.version));
});
