'use strict';
/**
 * Statik tekshiruv (tashqi bog'liqliksiz): sintaksis, xavfli konstruksiyalar va EJS'da himoyasiz chiqishlar.
 * Ishlatish: npm run lint
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const walk = (dir, ext) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
  const p = path.join(dir, d.name);
  if (d.isDirectory()) return ['node_modules', 'data', 'uploads', '.git'].includes(d.name) ? [] : walk(p, ext);
  return ext.includes(path.extname(d.name)) ? [p] : [];
});
const rel = (p) => path.relative(ROOT, p);
const problems = [];

// 1) JavaScript sintaksisi
for (const f of walk(ROOT, ['.js'])) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { problems.push(`${rel(f)}: sintaksis xatosi\n${String(e.stderr).split('\n').slice(0, 4).join('\n')}`); }
}

// 2) Server kodida xavfli konstruksiyalar
const BANNED = [
  [/\beval\s*\(/, 'eval()'], [/new Function\s*\(/, 'new Function()'], [/require\(['"]child_process['"]\)/, 'child_process'],
  [/\.innerHTML\s*=\s*(?!['"`]\s*['"`])[^;]*\+/, 'innerHTML ga birlashtirilgan satr (XSS xavfi)'],
  [/Math\.random\(\)[^;\n]*(token|secret|password|salt)/i, 'kriptografik qiymat uchun Math.random()'],
];
for (const f of [...walk(path.join(ROOT, 'src'), ['.js']), ...walk(path.join(ROOT, 'public', 'js'), ['.js'])]) {
  const src = fs.readFileSync(f, 'utf8');
  src.split('\n').forEach((line, i) => {
    for (const [re, what] of BANNED) {
      if (!re.test(line)) continue;
      // innerHTML: qiymatlar esc() (HTML ekranlash) yoki T() (ishonchli tarjima) orqali bo'lsa yoki «lint-ok» izohi bilan — ruxsat
      if (what.startsWith('innerHTML') && /\besc\(|\bT\(|lint-ok/.test(line)) continue;
      problems.push(`${rel(f)}:${i + 1}: taqiqlangan: ${what}`);
    }
  });
}

// 3) EJS: «<%-» (ekranlanmagan chiqish) faqat ishonchli yordamchilar uchun
const RAW_OK = /^<%-\s*(include\(|icon\(|link\(|md\(|err\(|f\.(type|min|max)\b|on\b|locked\b|hasFile\b|locals\.(i|accept)\b|emptyAction\b|actions\b|contentHtml\b|descriptionHtml\b|JSON\.stringify\(|locals\.i18nClient\b)/;
for (const f of walk(path.join(ROOT, 'views'), ['.ejs'])) {
  const src = fs.readFileSync(f, 'utf8');
  const re = /<%-[^%]*%>/g;
  let m;
  while ((m = re.exec(src))) {
    if (!RAW_OK.test(m[0])) {
      const line = src.slice(0, m.index).split('\n').length;
      problems.push(`${rel(f)}:${line}: ekranlanmagan EJS chiqishi: ${m[0].slice(0, 80)}`);
    }
  }
}

// 4) SQL: shablon satrida foydalanuvchi kiritmasi (req.body/req.query) bevosita
for (const f of walk(path.join(ROOT, 'src'), ['.js'])) {
  const src = fs.readFileSync(f, 'utf8');
  const re = /`[^`]*\$\{[^}]*req\.(body|query|params)[^}]*\}[^`]*`/g;
  let m;
  while ((m = re.exec(src))) {
    if (/SELECT|INSERT|UPDATE|DELETE/i.test(m[0])) problems.push(`${rel(f)}:${src.slice(0, m.index).split('\n').length}: SQL so'rovida bevosita req.* qiymati`);
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} ta muammo topildi.`);
  process.exit(1);
}
console.log('Lint: muammo topilmadi ✓');
