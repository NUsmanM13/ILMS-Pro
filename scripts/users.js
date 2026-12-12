'use strict';
/**
 * Foydalanuvchilarni terminaldan boshqarish:
 *   npm run users                          — barcha foydalanuvchilar ro'yxati
 *   npm run users -- password admin Yangi12345!   — parolni o'rnatish (va hisobni faollashtirish)
 *   npm run users -- create ali Parol12345! admin — yangi foydalanuvchi (student|teacher|admin)
 */
const db = require('../src/db');
const config = require('../src/config');
const { hashPassword, passwordProblem } = require('../src/lib/security');

(async () => {
  const [cmd, username, password, role = 'student'] = process.argv.slice(2);
  console.log(`Baza: ${config.dbFile}  (drayver: ${db.driver})\n`);

  if (!cmd || cmd === 'list') {
    const rows = db.all('SELECT id, username, full_name, role, is_active FROM users ORDER BY id');
    if (!rows.length) console.log("Foydalanuvchilar yo'q. `npm start` yoki `npm run seed` ni ishga tushiring.");
    for (const u of rows) console.log(`#${u.id}  ${u.username.padEnd(16)} ${u.role.padEnd(8)} ${u.is_active ? 'faol' : 'BLOKLANGAN'}  ${u.full_name}`);
    return;
  }
  if (!username || !password) {
    console.log("Foydalanish: npm run users -- password <login> <yangi_parol>");
    process.exit(1);
  }
  const problem = passwordProblem(password, username);
  if (problem) {
    console.log('Xato:', problem);
    process.exit(1);
  }
  const hash = await hashPassword(password);
  if (cmd === 'password') {
    const r = db.run('UPDATE users SET password_hash = ?, is_active = 1 WHERE username = ?', hash, username);
    if (!r.changes) {
      console.log(`"${username}" topilmadi. Ro'yxat: npm run users`);
      process.exit(1);
    }
    db.run('DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = ?)', username);
    console.log(`✓ "${username}" paroli yangilandi va hisob faollashtirildi.`);
  } else if (cmd === 'create') {
    if (!['student', 'teacher', 'admin'].includes(role)) {
      console.log('Rol: student | teacher | admin');
      process.exit(1);
    }
    if (db.get('SELECT id FROM users WHERE username = ?', username)) {
      console.log(`"${username}" allaqachon mavjud.`);
      process.exit(1);
    }
    db.run('INSERT INTO users (username, full_name, password_hash, role) VALUES (?, ?, ?, ?)', username, username, hash, role);
    console.log(`✓ "${username}" (${role}) yaratildi.`);
  } else {
    console.log("Noma'lum buyruq. Variantlar: list | password | create");
    process.exit(1);
  }
})();
