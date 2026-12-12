'use strict';
/**
 * Bilimlar bazasiga asoslangan chatbot (asl mantiq: kalit so'z xabar ichida bo'lsa — javob).
 * Takomillashtirildi:
 *  - bitta yozuvda vergul bilan bir nechta sinonim kalit so'z
 *  - apostrof turlari (ʻ ’ ` ') va katta-kichik harf normallashtiriladi
 *  - eng aniq (eng uzun) moslik tanlanadi, birinchi uchragani emas
 *  - aniq moslik bo'lmasa — so'zlar kesishmasi bo'yicha eng yaqin javob
 *  - o'xshash mavzular takliflar sifatida qaytariladi
 *  - bilimlar xotirada keshlanadi (har so'rovda butun jadval o'qilmaydi)
 */
const db = require('../db');

let cache = null;
let cacheAt = 0;

function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[ʻʼ’‘`´']/g, "'")
    .replace(/[^\p{L}\p{N}'+#.\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const reCache = new Map();
/**
 * Kalit so'z so'z boshidan mos kelishi kerak (o'zbek qo'shimchalari uchun oxiri ochiq):
 * «tarbiya» → «tarbiyaning» ✓, lekin «iq» → «aniqlash» ✗. 3 belgigacha kalitlar — faqat to'liq so'z.
 */
function matches(msg, key) {
  let re = reCache.get(key);
  if (!re) {
    const esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    re = new RegExp(`(^|[^\\p{L}\\p{N}'])${esc}${key.length <= 3 ? "(?=$|[^\\p{L}\\p{N}'])" : ''}`, 'u');
    reCache.set(key, re);
  }
  return re.test(msg);
}

function tokens(s) {
  return normalize(s).split(' ').filter((w) => w.length > 2);
}

function load() {
  if (cache && Date.now() - cacheAt < 30000) return cache;
  cache = db.all('SELECT id, category, keyword, answer FROM bot_knowledge').map((k) => ({
    ...k,
    keys: String(k.keyword).split(/[,;|]/).map(normalize).filter(Boolean),
  }));
  cacheAt = Date.now();
  return cache;
}

function invalidate() {
  cache = null;
  reCache.clear();
}

const GREETINGS = ['salom', 'assalomu', 'hello', 'hi', 'привет', 'hayrli'];
const THANKS = ['rahmat', 'raxmat', 'tashakkur', 'thanks', 'спасибо'];

function reply(message) {
  const msg = normalize(message);
  if (!msg) return { reply: 'Savolingizni yozing 🙂', suggestions: suggestions() };
  const kb = load();

  // 1) Aniq moslik: kalit so'z xabar ichida — eng uzuni g'olib
  let best = null;
  for (const k of kb) {
    for (const key of k.keys) {
      if (key && matches(msg, key) && (!best || key.length > best.len)) best = { k, len: key.length };
    }
  }
  if (best) {
    return { reply: best.k.answer, category: best.k.category, suggestions: related(best.k) };
  }

  const words = msg.split(' ');
  if (words.some((w) => GREETINGS.some((g) => w.startsWith(g)))) {
    return {
      reply: "Assalomu alaykum! Men ILMS yordamchisiman. Platforma, kurslar, testlar yoki atamalar haqida so'rang.",
      suggestions: suggestions(),
    };
  }
  if (words.some((w) => THANKS.some((g) => w.startsWith(g)))) {
    return { reply: 'Arzimaydi! Yana savollar bo\'lsa, bemalol yozing.', suggestions: [] };
  }

  // 2) Noaniq moslik: so'zlar kesishmasi
  const mt = new Set(tokens(msg));
  let fuzzy = null;
  for (const k of kb) {
    const kt = new Set([...k.keys.flatMap((x) => x.split(' ')), ...tokens(k.category)].filter((w) => w.length > 2));
    let score = 0;
    for (const w of mt) {
      for (const t of kt) {
        if (w === t) score += 2;
        else if (w.length > 4 && t.length > 4 && (w.startsWith(t.slice(0, 5)) || t.startsWith(w.slice(0, 5)))) score += 1;
      }
    }
    if (score > 0 && (!fuzzy || score > fuzzy.score)) fuzzy = { k, score };
  }
  if (fuzzy && fuzzy.score >= 2) {
    return { reply: fuzzy.k.answer, category: fuzzy.k.category, suggestions: related(fuzzy.k), fuzzy: true };
  }

  return {
    reply:
      "Kechirasiz, bu termin bo'yicha menda ma'lumot yo'q. Iltimos, boshqacharoq so'rab ko'ring yoki administratorga murojaat qiling.",
    suggestions: suggestions(),
  };
}

function related(k) {
  return load()
    .filter((x) => x.id !== k.id && k.category && x.category === k.category)
    .slice(0, 3)
    .map((x) => x.keys[0]);
}

function suggestions() {
  const kb = load();
  const picked = [];
  const seen = new Set();
  for (const k of kb) {
    if (seen.has(k.category)) continue;
    seen.add(k.category);
    picked.push(k.keys[0]);
    if (picked.length >= 4) break;
  }
  return picked.filter(Boolean);
}

module.exports = { reply, suggestions, invalidate, normalize };
