'use strict';
/**
 * Production'da bo'sh baza uchun boshlang'ich holat: faqat bitta to'liq huquqli administrator.
 * Parol ADMIN_PASSWORD muhit o'zgaruvchisidan olinadi yoki tasodifiy yaratiladi va BIR MARTA konsolga chiqariladi.
 */
const crypto = require('crypto');
const db = require('../src/db');
const { passwordProblem } = require('../src/lib/security');

function hashSync(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
}

function bootstrapAdmin() {
  const username = process.env.ADMIN_USERNAME || 'admin';
  let pw = process.env.ADMIN_PASSWORD || '';
  if (!pw || passwordProblem(pw, username)) {
    if (pw) console.warn('[ILMS] ADMIN_PASSWORD talablarga javob bermaydi — tasodifiy parol yaratildi.');
    pw = crypto.randomBytes(12).toString('base64url') + '!7a';
  }
  db.run(
    "INSERT INTO users (username, full_name, email, role, password_hash, must_change_password) VALUES (?, 'Administrator', '', 'admin', ?, 1)",
    username, hashSync(pw),
  );
  db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('demo_data', '0')");
  console.log('==============================================================');
  console.log(`[ILMS] Administrator yaratildi: login «${username}»`);
  if (!process.env.ADMIN_PASSWORD) console.log(`[ILMS] Vaqtinchalik parol: ${pw}   (birinchi kirishda almashtiriladi)`);
  console.log('==============================================================');
}

module.exports = { bootstrapAdmin };
