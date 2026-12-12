'use strict';
/**
 * Tailwind CSS v4 ni CLI'siz yig'ish (zaxira usul).
 * Odatiy usul: npm run build:css  (@tailwindcss/cli)
 * Bu skript: node scripts/build-css.js  — `tailwindcss` paketining compile() API'sidan foydalanadi.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const INPUT = path.join(ROOT, 'src/styles/app.css');
const OUTPUT = path.join(ROOT, 'public/css/app.css');

function resolveTailwind() {
  try {
    return require.resolve('tailwindcss/package.json', { paths: [ROOT, ...(process.env.TW_PATH ? [process.env.TW_PATH] : [])] });
  } catch {
    console.error('tailwindcss topilmadi: npm install');
    process.exit(1);
  }
}

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, exts, out);
    else if (exts.includes(path.extname(e.name))) out.push(p);
  }
  return out;
}

async function main() {
  const twPkg = resolveTailwind();
  const twDir = path.dirname(twPkg);
  const { compile } = require(path.join(twDir, 'dist/lib.js'));
  const css = fs.readFileSync(INPUT, 'utf8');

  const compiler = await compile(css, {
    base: path.dirname(INPUT),
    async loadStylesheet(id, base) {
      let file;
      if (id === 'tailwindcss') file = path.join(twDir, 'index.css');
      else if (id.startsWith('tailwindcss/')) file = path.join(twDir, id.slice('tailwindcss/'.length));
      else file = path.resolve(base, id);
      if (!path.extname(file)) file += '.css';
      return { path: file, base: path.dirname(file), content: fs.readFileSync(file, 'utf8') };
    },
    async loadModule() {
      throw new Error('Plaginlar qo\'llab-quvvatlanmaydi');
    },
  });

  // Nomzod klasslarni manba fayllardan yig'ish
  const files = [
    ...walk(path.join(ROOT, 'views'), ['.ejs']),
    ...walk(path.join(ROOT, 'public/js'), ['.js']),
    ...walk(path.join(ROOT, 'src'), ['.js']),
  ];
  const candidates = new Set();
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const tok of src.split(/[\s"'`<>={}();,\\]+/)) {
      if (tok && tok.length < 120 && /^[!@a-z0-9\-[\]:/.%#_*&>+~]+$/i.test(tok)) candidates.add(tok.replace(/^[.]+|[.]+$/g, ''));
    }
    // Ixtiyoriy qiymatlar ichida qavslar: lg:h-[calc(100vh-4rem)], pb-[env(safe-area-inset-bottom)]
    for (const m of src.matchAll(/[!@a-z0-9\-:/.%#_]*\[[^\]\s"'`<>{};]*\([^\]\s"'`<>{};]*\][a-z0-9\-/:._%]*/gi)) candidates.add(m[0]);
  }
  const out = compiler.build([...candidates]);
  const minified = out
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n+/g, '\n');
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, minified);
  console.log(`CSS tayyor: ${path.relative(ROOT, OUTPUT)} (${(minified.length / 1024).toFixed(1)} KB, ${candidates.size} nomzod)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
