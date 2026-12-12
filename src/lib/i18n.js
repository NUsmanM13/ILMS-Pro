'use strict';
/**
 * Ko'p tillilik (i18n).
 *
 * Manba til — o'zbek (lotin). Shablonlar va xabarlar lotin o'zbekchada yoziladi, tayyor HTML esa
 * tanlangan tilga o'giriladi:
 *   uz  — o'zbek (lotin), manba
 *   oz  — o'zbek (kirill): to'liq transliteratsiya (interfeys ham, o'quv kontenti ham)
 * Chet so'zlar va nomlar uchun istisnolar: src/i18n/oz-exceptions.js
 * Tarjima qilinmasligi kerak bo'lgan joylar: <script>, <style>, <pre>, <code>, <textarea>,
 * translate="no" atributli elementlar ichida.
 */
const fs = require('fs');
const path = require('path');

const LANGS = {
  uz: { code: 'uz', html: 'uz', name: "O'zbekcha", short: 'UZ' },
  oz: { code: 'oz', html: 'uz-Cyrl', name: 'Ўзбекча', short: 'ЎЗ' },
};
const DEFAULT = 'uz';

/* ======================= Normalizatsiya ======================= */
const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#x27;': "'", '&#34;': '"', '&nbsp;': ' ' };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|nbsp|#39|#x27|#34);/g, (m) => ENT[m]);
const encodeText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const encodeAttr = (s) => encodeText(s).replace(/"/g, '&quot;');
const norm = (s) => s.replace(/[ʻʼ’‘`]/g, "'").replace(/\s+/g, ' ').trim();

/* ======================= Lotin → kirill ======================= */
const SINGLE = {
  a: 'а', b: 'б', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о',
  p: 'п', q: 'қ', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', x: 'х', y: 'й', z: 'з',
};
const VOWELS = new Set('aeiouAEIOU');
const APOS = "'ʻʼ’‘`";
const KEEP_WORDS = new Set(['ilms', 'pro', 'excel', 'word', 'pdf', 'docx', 'xlsx', 'csv', 'png', 'jpg', 'jpeg', 'svg', 'mp4', 'zip', 'txt', 'md', 'py',
  'js', 'node', 'sqlite', 'json', 'html', 'http', 'https', 'www', 'id', 'ip', 'api', 'url', 'email', 'e-mail', 'telegram', 'youtube', 'vimeo', 'google', 'sha']);

function upperLike(src, out) {
  if (src === src.toUpperCase() && src !== src.toLowerCase()) return src.length > 1 && src.slice(1) !== src.slice(1).toUpperCase() ? out.charAt(0).toUpperCase() + out.slice(1) : out.toUpperCase();
  if (src.charAt(0) === src.charAt(0).toUpperCase() && src.charAt(0) !== src.charAt(0).toLowerCase()) return out.charAt(0).toUpperCase() + out.slice(1);
  return out;
}

let EXC = null;
function translitWord(w) {
  const lower = w.toLowerCase();
  if (KEEP_WORDS.has(lower)) return w;
  if (!EXC) EXC = require('../i18n/oz-exceptions');
  const ex = EXC[lower.replace(/[ʻʼ’‘`]/g, "'")];
  if (ex) return upperLike(w, ex);
  if (/c(?!h)|w/i.test(w)) return w; // o'zbek alifbosida yo'q harflar — chet so'z
  // Qisqartmalar va aralash registrli chet so'zlar: ILMS, JN, PhD, YouTube, SQLite
  if (/[A-Z]/.test(w.slice(1)) && !(w === w.toUpperCase() && w.replace(/['ʻʼ’‘`]/g, '').length > 5)) return w;
  let out = '';
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    const lc = c.toLowerCase();
    const n1 = (w[i + 1] || '').toLowerCase();
    const n2 = w[i + 2] || '';
    const isUp = c !== lc;
    const up = (s) => (isUp ? s.toUpperCase() : s);
    if ((lc === 'o' || lc === 'g') && APOS.includes(w[i + 1] || '#')) {
      out += up(lc === 'o' ? 'ў' : 'ғ');
      i++;
      continue;
    }
    if (lc === 's' && n1 === 'h') { out += up('ш'); i++; continue; }
    if (lc === 'c' && n1 === 'h') { out += up('ч'); i++; continue; }
    if (lc === 'y' && 'oaue'.includes(n1) && n1 && !APOS.includes(n2 || '#')) {
      out += up({ o: 'ё', a: 'я', u: 'ю', e: 'е' }[n1]);
      i++;
      continue;
    }
    if (lc === 'e') {
      const prev = w[i - 1];
      out += up(i === 0 || (prev && VOWELS.has(prev)) ? 'э' : 'е');
      continue;
    }
    if (APOS.includes(c)) { out += i < w.length - 1 ? 'ъ' : c; continue; }
    out += SINGLE[lc] ? up(SINGLE[lc]) : c;
  }
  return out;
}

// Matematik belgilar: P(L), SE(θ̂), p̂, X̄, ⟨g⟩, χ², Sₛ, ν va h.k. — lotin harflari formulada o'zgarmaydi
const MATH_CHUNK = /[\u0300-\u036f\u0370-\u03ff\u2080-\u209c\u00b2\u00b3\u00b9\u2070-\u207f\u27e8\u27e9]|^[A-Za-z]{1,3}\(|^[A-Za-z]\)?[,;:.]?$/;
function translit(text) {
  // URL, email, fayl nomlari, kodga o'xshash bo'laklarni o'zgartirmaymiz
  return text.replace(/\S+/g, (chunk, off) => {
    if (/[@\\/_=<>{}]|:\/\/|\.(js|sqlite|xlsx|docx|csv|pdf|png|jpg|svg|md|txt|py|zip|json)\b/i.test(chunk)) return chunk;
    if (MATH_CHUNK.test(chunk) && (!/^[A-Za-z]\)?[,;:.]?$/.test(chunk) || /^\s*[=<>≥≤≈−+·]/.test(text.slice(off + chunk.length)) || /[=<>≥≤≈·]\s*$/.test(text.slice(0, off)))) return chunk;
    if (/^[A-Z]-\d/.test(chunk)) return chunk; // xona: A-101
    return chunk.replace(/[A-Za-z]+(?:['ʻʼ’‘`][A-Za-z]+)*['ʻʼ’‘`]?/g, (word) => {
      // "o'" yoki "g'" so'z oxirida bo'lishi mumkin
      return translitWord(word);
    });
  });
}

/* ======================= Tarjima ======================= */

const CACHE = { oz: new Map() };
function translateText(raw, lang) {
  if (lang === DEFAULT || !raw) return raw;
  const c = CACHE[lang];
  if (c && c.has(raw)) return c.get(raw);
  const out = translateUncached(raw, lang);
  if (c && raw.length < 500) {
    if (c.size > 20000) c.clear();
    c.set(raw, out);
  }
  return out;
}

function translateUncached(raw, lang) {
  if (lang !== 'oz' || !/[A-Za-z]/.test(raw)) return raw;
  return translit(raw);
}

/** Oddiy matnni tarjima qilish (flash, JSON xabarlar, Excel sarlavhalari uchun) */
function t(str, lang) {
  if (!lang || lang === DEFAULT || str == null) return str;
  return translateText(String(str), lang);
}

/* ======================= HTML o'girish ======================= */
const SKIP_TAGS = new Set(['script', 'style', 'pre', 'code', 'textarea', 'svg', 'kbd']);
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-confirm', 'data-loading', 'data-tip', 'content', 'data-empty', 'data-label'];
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'use', 'stop', 'ellipse']);

function translateAttrs(tag, lang) {
  return tag.replace(/\s([a-z-]+)="([^"]*)"/g, (all, name, val) => {
    if (!val) return all;
    let translate = ATTRS.includes(name);
    if (name === 'content' && !/^<meta[^>]+name="(description)"/.test(tag)) translate = false;
    if (name === 'value' && /^<(input|button)[^>]*type="(submit|button)"/.test(tag)) translate = true;
    if (!translate) return all;
    return ` ${name}="${encodeAttr(translateText(decode(val), lang))}"`;
  });
}

function translateHtml(html, lang) {
  if (!lang || lang === DEFAULT || typeof html !== 'string') return html;
  let out = '';
  let i = 0;
  const stack = []; // [tagName, skip]
  let skipDepth = 0;
  const re = /<!--[\s\S]*?-->|<!DOCTYPE[^>]*>|<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let m;
  while ((m = re.exec(html))) {
    const text = html.slice(i, m.index);
    if (text) out += skipDepth ? text : text.replace(/^([\s\S]*)$/, (t0) => (/[A-Za-z]/.test(t0) ? encodeText(translateText(decode(t0), lang)) : t0));
    const tag = m[0];
    const name = (m[1] || '').toLowerCase();
    i = re.lastIndex;
    if (!name) { out += tag; continue; }
    if (tag[1] === '/') {
      // yopuvchi teg
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k][0] === name) {
          for (let j = stack.length - 1; j >= k; j--) if (stack[j][1]) skipDepth--;
          stack.length = k;
          break;
        }
      }
      out += tag;
      continue;
    }
    const selfClose = /\/>$/.test(tag) || VOID.has(name);
    const skip = SKIP_TAGS.has(name) || /\stranslate="no"/.test(tag) || /\sclass="[^"]*\bfont-mono\b/.test(tag);
    out += skipDepth ? tag : translateAttrs(tag, lang);
    if (!selfClose) {
      stack.push([name, skip]);
      if (skip) skipDepth++;
      if (name === 'script' || name === 'style' || name === 'textarea') {
        // ichki matnni teg yopilguncha o'tkazib yuboramiz
        const close = html.toLowerCase().indexOf(`</${name}`, i);
        if (close > -1) {
          out += html.slice(i, close);
          i = close;
          re.lastIndex = close;
        }
      }
    }
  }
  out += skipDepth ? html.slice(i) : html.slice(i).replace(/[^<]+$/, (t0) => (/[A-Za-z]/.test(t0) ? encodeText(translateText(decode(t0), lang)) : t0));
  return out.replace(/<html lang="uz"/, `<html lang="${LANGS[lang].html}"`);
}

/* ======================= Middleware ======================= */
function pickLang(req) {
  const q = req.query && req.query.lang;
  if (q && LANGS[q]) return q;
  const c = (req.headers.cookie || '').match(/(?:^|;\s*)lang=([a-z]{2})/);
  if (c && LANGS[c[1]]) return c[1];
  if (req.user && req.user.lang && LANGS[req.user.lang]) return req.user.lang;
  const al = String(req.headers['accept-language'] || '').toLowerCase();
  if (/^uz-cyrl/.test(al)) return 'oz';
  return DEFAULT;
}

function middleware(req, res, next) {
  const lang = pickLang(req);
  req.lang = lang;
  res.locals.lang = lang;
  res.locals.LANGS = LANGS;
  res.locals.t = (s) => t(s, lang);
  if (lang !== DEFAULT) {
    const send = res.send.bind(res);
    res.send = (body) => {
      const type = String(res.get('Content-Type') || '');
      if (typeof body === 'string' && (!type || type.includes('text/html')) && /^\s*</.test(body)) body = translateHtml(body, lang);
      return send(body);
    };
    const json = res.json.bind(res);
    res.json = (obj) => {
      const walk = (o, depth) => {
        if (!o || typeof o !== 'object' || depth > 3) return;
        if (Array.isArray(o)) return o.forEach((x) => walk(x, depth + 1));
        for (const k of Object.keys(o)) {
          if (typeof o[k] === 'string' && ['error', 'message', 'title', 'label', 'body', 'reply', 'text', 'suggestions'].includes(k)) o[k] = t(o[k], lang);
          else if (typeof o[k] === 'object') walk(o[k], depth + 1);
        }
        if (Array.isArray(o.suggestions)) o.suggestions = o.suggestions.map((x) => (typeof x === 'string' ? t(x, lang) : x));
      };
      walk(obj, 0);
      return json(obj);
    };
  }
  next();
}

/** Mijoz JS uchun matnlar */
const CLIENT_KEYS = ['Xatolik', 'Yopish', "Bildirishnomalar yo'q 🎉", "Yuklab bo'lmadi", 'Nusxa olindi', 'Nusxa oling:', 'Saqlanmoqda…', 'Saqlandi ✓',
  "Saqlab bo'lmadi", 'Yozilmoqda…', "Ko'rish", 'Tahrirlash', "Aloqa xatosi. Qayta urinib ko'ring."];
function clientStrings(lang) {
  const o = {};
  if (lang !== DEFAULT) for (const k of CLIENT_KEYS) o[k] = t(k, lang);
  return JSON.stringify(o).replace(/</g, '\\u003c');
}

module.exports = { LANGS, DEFAULT, middleware, translateHtml, translateText, t, translit, clientStrings, pickLang };
