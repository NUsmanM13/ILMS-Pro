'use strict';
/**
 * O'quv element kontenti (bloklar) va test savollari (6 tur) — tekshirish, normallashtirish, baholash.
 *
 * Bloklar (elements.blocks — JSON massiv):
 *   heading {text, level 2|3}         paragraph {text}            list {items[], ordered}
 *   note {variant: info|tip|warning|definition, title, text}      quote {text, author}
 *   image {file_id|url, caption}      video {url|file_id}          audio {file_id|url}
 *   file {file_id, name}              table {rows[][], header}     code {lang, code}
 *   formula {text}                    accordion {items[{title,text}]}   task {title, items[]}
 *   link {url, text}                  divider {}
 * Matnda yengil belgilash: **qalin**, *kursiv*, `kod`, [matn](https://…) — xavfsiz HTML ga aylantiriladi.
 *
 * Savol turlari (element_questions.qtype + data JSON):
 *   single    {options[], correct: i}           multi {options[], correct: [i…]}
 *   truefalse {correct: true|false}             fill  {answers[]}  (katta-kichik harf, apostrof farqsiz)
 *   order     {items[]} — to'g'ri tartibda saqlanadi, talabaga aralashtirib ko'rsatiladi
 *   match     {pairs[[chap, o'ng]…]} — o'ng ustun aralashtiriladi
 */

const BLOCK_TYPES = ['heading', 'paragraph', 'list', 'note', 'quote', 'image', 'video', 'audio', 'file', 'table', 'code', 'formula', 'accordion', 'task', 'link', 'divider'];
const Q_TYPES = {
  single: 'Bitta javobli',
  multi: 'Bir nechta javobli',
  truefalse: "To'g'ri / noto'g'ri",
  fill: "Bo'sh joyni to'ldirish",
  order: 'Tartiblash',
  match: 'Moslashtirish',
};
const NOTE_VARIANTS = ['info', 'tip', 'warning', 'definition'];

const s = (v, max = 20000) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
const isUrl = (u) => /^https?:\/\/[^\s<>"']+$/i.test(String(u || ''));
const intOrNull = (v) => (Number.isInteger(+v) && +v > 0 ? +v : null);

function cleanBlock(b) {
  if (!b || typeof b !== 'object' || !BLOCK_TYPES.includes(b.type)) return null;
  switch (b.type) {
    case 'heading': return { type: 'heading', text: s(b.text, 300), level: b.level === 2 ? 2 : 3 };
    case 'paragraph': return { type: 'paragraph', text: s(b.text) };
    case 'list': return { type: 'list', ordered: !!b.ordered, items: (Array.isArray(b.items) ? b.items : []).map((x) => s(x, 2000)).filter(Boolean).slice(0, 100) };
    case 'note': return { type: 'note', variant: NOTE_VARIANTS.includes(b.variant) ? b.variant : 'info', title: s(b.title, 200), text: s(b.text, 5000) };
    case 'quote': return { type: 'quote', text: s(b.text, 3000), author: s(b.author, 200) };
    case 'image': return { type: 'image', file_id: intOrNull(b.file_id), url: isUrl(b.url) ? b.url : '', caption: s(b.caption, 300) };
    case 'video': return { type: 'video', file_id: intOrNull(b.file_id), url: isUrl(b.url) ? b.url : '', caption: s(b.caption, 300) };
    case 'audio': return { type: 'audio', file_id: intOrNull(b.file_id), url: isUrl(b.url) ? b.url : '', caption: s(b.caption, 300) };
    case 'file': return { type: 'file', file_id: intOrNull(b.file_id), name: s(b.name, 200) };
    case 'table': {
      const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 60).map((r) => (Array.isArray(r) ? r : []).slice(0, 12).map((c) => s(c, 500)));
      return { type: 'table', header: b.header !== false, rows };
    }
    case 'code': return { type: 'code', lang: s(b.lang, 30).replace(/[^a-z0-9+#-]/gi, ''), code: s(b.code, 20000) };
    case 'formula': return { type: 'formula', text: s(b.text, 2000) };
    case 'accordion': return { type: 'accordion', items: (Array.isArray(b.items) ? b.items : []).slice(0, 40).map((x) => ({ title: s(x && x.title, 300), text: s(x && x.text, 8000) })).filter((x) => x.title || x.text) };
    case 'task': return { type: 'task', title: s(b.title, 300), items: (Array.isArray(b.items) ? b.items : []).map((x) => s(x, 2000)).filter(Boolean).slice(0, 50) };
    case 'link': return isUrl(b.url) ? { type: 'link', url: b.url, text: s(b.text, 300) } : null;
    case 'divider': return { type: 'divider' };
    default: return null;
  }
}

function cleanBlocks(arr) {
  return (Array.isArray(arr) ? arr : []).slice(0, 300).map(cleanBlock).filter(Boolean);
}

function parseBlocks(json) {
  if (!json) return [];
  try { return cleanBlocks(JSON.parse(json)); } catch (_) { return []; }
}

/** Matndagi xavfsiz belgilash → HTML */
function esc(t) {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function md(text) {
  let h = esc(text || '');
  h = h.replace(/`([^`\n]+)`/g, '<code class="rounded bg-slate-100 px-1 py-0.5 text-[0.9em] dark:bg-slate-800">$1</code>');
  h = h.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  h = h.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  h = h.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="text-brand-600 underline">$1</a>');
  return h.replace(/\n/g, '<br>');
}

/** Elementning matn ko'rinishi (qidiruv, plagiat, neyrotarmoq uchun) */
function blocksText(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.text) out.push(b.title ? `${b.title}. ${b.text}` : b.text);
    if (b.items) for (const it of b.items) out.push(typeof it === 'string' ? it : `${it.title} ${it.text}`);
    if (b.rows) for (const r of b.rows) out.push(r.join(' '));
    if (b.code) out.push(b.code);
  }
  return out.join('\n');
}

/* ------------------------------ Savollar ------------------------------ */
function legacyData(q) {
  return { options: [q.option1, q.option2, q.option3, q.option4].filter((x) => x !== '' && x != null), correct: Math.max(0, (q.correct_option || 1) - 1) };
}

/** DB qatoridan normallashgan savol */
function normQuestion(q) {
  let data = null;
  if (q.data) { try { data = JSON.parse(q.data); } catch (_) { data = null; } }
  const qtype = Q_TYPES[q.qtype] ? q.qtype : 'single';
  if (!data) data = legacyData(q);
  return { id: q.id, qtype, text: q.text, explanation: q.explanation || '', data };
}

/** Konstruktordan kelgan savolni tekshirish. Qaytaradi {q} yoki {error} */
function cleanQuestion(raw) {
  const qtype = Q_TYPES[raw && raw.qtype] ? raw.qtype : null;
  if (!qtype) return { error: "Savol turi noto'g'ri" };
  const text = s(raw.text, 4000).trim();
  if (!text) return { error: 'Savol matni bo‘sh' };
  const d = raw.data || {};
  const explanation = s(raw.explanation, 2000);
  const opts = (Array.isArray(d.options) ? d.options : []).map((x) => s(x, 1000).trim()).filter(Boolean).slice(0, 10);
  let data;
  switch (qtype) {
    case 'single': {
      const c = +d.correct;
      if (opts.length < 2) return { error: `«${text.slice(0, 40)}»: kamida 2 ta variant kerak` };
      if (!(Number.isInteger(c) && c >= 0 && c < opts.length)) return { error: `«${text.slice(0, 40)}»: to'g'ri javobni belgilang` };
      data = { options: opts, correct: c };
      break;
    }
    case 'multi': {
      const c = [...new Set((Array.isArray(d.correct) ? d.correct : []).map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < opts.length).sort((a, b) => a - b);
      if (opts.length < 3) return { error: `«${text.slice(0, 40)}»: kamida 3 ta variant kerak` };
      if (!c.length) return { error: `«${text.slice(0, 40)}»: kamida bitta to'g'ri javob belgilang` };
      data = { options: opts, correct: c };
      break;
    }
    case 'truefalse': data = { correct: d.correct === true || d.correct === 'true' }; break;
    case 'fill': {
      const a = (Array.isArray(d.answers) ? d.answers : []).map((x) => s(x, 200).trim()).filter(Boolean).slice(0, 10);
      if (!a.length) return { error: `«${text.slice(0, 40)}»: kamida bitta to'g'ri javob kiriting` };
      data = { answers: a };
      break;
    }
    case 'order': {
      const it = (Array.isArray(d.items) ? d.items : []).map((x) => s(x, 500).trim()).filter(Boolean).slice(0, 12);
      if (it.length < 3) return { error: `«${text.slice(0, 40)}»: tartiblash uchun kamida 3 ta band kerak` };
      data = { items: it };
      break;
    }
    case 'match': {
      const p = (Array.isArray(d.pairs) ? d.pairs : []).map((x) => [s(x && x[0], 300).trim(), s(x && x[1], 500).trim()]).filter((x) => x[0] && x[1]).slice(0, 10);
      if (p.length < 2) return { error: `«${text.slice(0, 40)}»: kamida 2 ta juftlik kerak` };
      data = { pairs: p };
      break;
    }
    default: return { error: "Savol turi noto'g'ri" };
  }
  return { q: { qtype, text, data, explanation } };
}

/** DB ga yoziladigan maydonlar (eski 4 variantli ustunlar bilan moslik) */
function dbFields(q) {
  const o = q.qtype === 'single' || q.qtype === 'multi' ? q.data.options : [];
  // correct_option faqat 4 variantgacha bo'lgan «single» savollarda (eski hisobotlar uchun); qolganlarida NULL
  const corr = q.qtype === 'single' && q.data.correct < 4 ? q.data.correct + 1 : null;
  return { text: q.text, option1: o[0] || '', option2: o[1] || '', option3: o[2] || '', option4: o[3] || '', correct_option: corr, qtype: q.qtype, data: JSON.stringify(q.data), explanation: q.explanation || '' };
}

const normAns = (x) => String(x == null ? '' : x).toLowerCase().replace(/[’‘'ʻʼ`]/g, "'").replace(/\s+/g, ' ').trim();

/** Bitta savolni baholash. body — forma maydonlari (q_<id>, q_<id>_m<i>, q_<id>_p<i>) */
function readAnswer(q, body) {
  const k = `q_${q.id}`;
  switch (q.qtype) {
    case 'multi': return q.data.options.map((_, i) => (body[`${k}_m${i}`] ? i : -1)).filter((i) => i >= 0);
    case 'match': return q.data.pairs.map((_, i) => (body[`${k}_p${i}`] === undefined || body[`${k}_p${i}`] === '' ? null : +body[`${k}_p${i}`]));
    case 'order': return String(body[k] || '').split(',').filter((x) => x !== '').map(Number);
    default: return body[k] === undefined ? null : body[k];
  }
}

function grade(q, ans) {
  const d = q.data;
  switch (q.qtype) {
    case 'single': return ans !== null && ans !== '' && +ans === d.correct;
    case 'multi': return Array.isArray(ans) && ans.length === d.correct.length && ans.every((v, i) => v === d.correct[i]);
    case 'truefalse': return ans === 'true' ? d.correct === true : ans === 'false' ? d.correct === false : false;
    case 'fill': return ans !== null && d.answers.some((a) => normAns(a) === normAns(ans));
    case 'order': return Array.isArray(ans) && ans.length === d.items.length && ans.every((v, i) => v === i);
    case 'match': return Array.isArray(ans) && ans.length === d.pairs.length && ans.every((v, i) => v === i);
    default: return false;
  }
}

/** Talabaga ko'rsatish uchun (to'g'ri javobsiz, aralashtirilgan, deterministik — sessiya kaliti bilan) */
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffledIdx(n, seed) {
  const r = seeded(seed); const idx = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  // tasodifan to'g'ri tartib chiqsa — bir marta suramiz
  if (n > 1 && idx.every((v, i) => v === i)) idx.push(idx.shift());
  return idx;
}
function forStudent(q, seed) {
  const d = q.data;
  const base = { id: q.id, qtype: q.qtype, text: q.text };
  switch (q.qtype) {
    case 'single': case 'multi': return { ...base, options: d.options };
    case 'truefalse': case 'fill': return base;
    case 'order': return { ...base, items: shuffledIdx(d.items.length, seed + q.id).map((i) => ({ i, text: d.items[i] })) };
    case 'match': return { ...base, left: d.pairs.map((p) => p[0]), right: shuffledIdx(d.pairs.length, seed + q.id * 7).map((i) => ({ i, text: d.pairs[i][1] })) };
    default: return base;
  }
}
/** To'g'ri javobni o'qiladigan ko'rinishda (natijalar sahifasi uchun) */
function answerText(q) {
  const d = q.data;
  switch (q.qtype) {
    case 'single': return d.options[d.correct];
    case 'multi': return d.correct.map((i) => d.options[i]).join('; ');
    case 'truefalse': return d.correct ? "To'g'ri" : "Noto'g'ri";
    case 'fill': return d.answers[0];
    case 'order': return d.items.join(' → ');
    case 'match': return d.pairs.map((p) => `${p[0]} — ${p[1]}`).join('; ');
    default: return '';
  }
}

/** Bloklardagi fayl identifikatorlari (element_files jadvali uchun) */
function fileIds(blocks) {
  const out = new Set();
  for (const b of blocks || []) if (b && Number.isInteger(b.file_id) && b.file_id > 0) out.add(b.file_id);
  return [...out];
}

module.exports = {
  fileIds,
  BLOCK_TYPES, Q_TYPES, NOTE_VARIANTS, cleanBlock, cleanBlocks, parseBlocks, md, esc, blocksText,
  normQuestion, cleanQuestion, dbFields, readAnswer, grade, forStudent, answerText, normAns,
};
