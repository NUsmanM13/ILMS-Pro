'use strict';
/**
 * Pedagogik tajriba-sinov (eksperiment) natijalarini matematik-statistik qayta ishlash.
 *
 * Dizayn: nazorat (NG) va tajriba (TG) guruhlari, aniqlovchi (oldingi, «pre») va yakuniy («post») kesimlar.
 * Hisoblanadigan ko'rsatkichlar:
 *  • Tavsifiy statistika: n, X̄, s, Me, min, max, asimmetriya, ekstsess.
 *  • Bir jinslilik (pre-kesim): Uelch t, Mann–Uitni U, χ² (o'zlashtirish darajalari bo'yicha) — guruhlar dastlab teng bo'lishi kerak.
 *  • Samaradorlik (post-kesim): Uelch t, Mann–Uitni U, χ², Cohen d / Hedges g (95% IO), mezon quvvati.
 *  • Guruh ichidagi o'zgarish: juft t-mezon (pre → post).
 *  • O'sish: Δ = X̄_post − X̄_pre; normallashgan o'sish (Hake, 1998) ⟨g⟩ = (X̄_post − X̄_pre)/(max − X̄_pre).
 *  • Asosiy mezon — o'sishlar farqi (TG o'sishi vs NG o'sishi): Uelch t va Cohen d.
 *  • Samaradorlik koeffitsienti: η = X̄_TG,post / X̄_NG,post;  nisbiy η* = (X̄_TG/X̄_NG)_post / (X̄_TG/X̄_NG)_pre.
 *  • Dispersiyalar tengligi: Levene (Brown–Forsythe) mezoni.
 * O'zlashtirish darajalari (100 ballik shkalaga keltirilgan): past < 56, qoniqarli 56–70, yaxshi 71–85, yuqori ≥ 86.
 */
const db = require('../db');
const S = require('../lib/statistics');

const LEVELS = [
  { key: 'low', label: 'Past', min: 0, max: 56 },
  { key: 'sat', label: 'Qoniqarli', min: 56, max: 71 },
  { key: 'good', label: 'Yaxshi', min: 71, max: 86 },
  { key: 'high', label: 'Yuqori', min: 86, max: Infinity },
];
const STAGES = { planned: 'Rejalashtirilgan', pre: 'Aniqlovchi bosqich', running: 'Shakllantiruvchi bosqich', post: 'Nazorat bosqichi', done: 'Yakunlangan' };

const levelOf = (pct) => LEVELS.findIndex((l) => pct >= l.min && pct < l.max);
const levelCounts = (pcts) => LEVELS.map((_, i) => pcts.filter((p) => levelOf(p) === i).length);

function load(id) {
  const e = db.get(
    `SELECT e.*, d.name AS discipline_name, s.name AS subject_name, COALESCE(NULLIF(u.full_name, ''), u.username) AS owner_name
     FROM experiments e LEFT JOIN disciplines d ON d.id = e.discipline_id LEFT JOIN subjects s ON s.id = e.subject_id
     LEFT JOIN users u ON u.id = e.owner_id WHERE e.id = ?`,
    id,
  );
  if (!e) return null;
  e.groups = db.all(
    `SELECT eg.*, g.name AS group_name FROM experiment_groups eg LEFT JOIN groups g ON g.id = eg.group_id
     WHERE eg.experiment_id = ? ORDER BY eg.role DESC, eg.id`,
    id,
  );
  e.scores = db.all('SELECT * FROM experiment_scores WHERE experiment_id = ? ORDER BY exp_group_id, code, stage', id);
  return e;
}

function compare(a, b, alpha) {
  if (a.length < 2 || b.length < 2) return null;
  const welch = S.welchT(a, b, alpha);
  const mw = S.mannWhitney(a, b);
  const d = S.cohenD(a, b);
  const g = S.hedgesG(a, b);
  const ci = S.dCI(d, a.length, b.length, alpha);
  const lev = S.levene(a, b);
  // Normallikdan kuchli og'ish yoki kichik tanlanma bo'lsa — noparametrik mezon asosiy
  const nonNormal = Math.abs(S.skewness(a)) > 1 || Math.abs(S.skewness(b)) > 1 || a.length < 15 || b.length < 15;
  const main = nonNormal ? { name: 'Mann–Uitni U', p: mw.p } : { name: 'Uelch t', p: welch.p };
  return { welch, mw, d, g, ci, lev, nonNormal, main, power: S.power(d, a.length, b.length, alpha), needN: S.requiredN(d, alpha) };
}

function analyze(e) {
  const alpha = e.alpha || 0.05;
  const max = e.max_score || 100;
  const role = new Map(e.groups.map((g) => [g.id, g.role]));
  const by = { experimental: { pre: new Map(), post: new Map() }, control: { pre: new Map(), post: new Map() } };
  for (const s of e.scores) {
    const r = role.get(s.exp_group_id);
    if (r) by[r][s.stage].set(s.code, (s.score / max) * 100);
  }
  const arr = (m) => [...m.values()];
  const out = { alpha, max, groups: {}, stages: {}, gain: null, ready: false };
  for (const r of ['experimental', 'control']) {
    const pre = arr(by[r].pre); const post = arr(by[r].post);
    const codes = [...by[r].pre.keys()].filter((c) => by[r].post.has(c));
    const preP = codes.map((c) => by[r].pre.get(c)); const postP = codes.map((c) => by[r].post.get(c));
    const gains = codes.map((c) => by[r].post.get(c) - by[r].pre.get(c));
    const ng = codes.filter((c) => by[r].pre.get(c) < 100).map((c) => (by[r].post.get(c) - by[r].pre.get(c)) / (100 - by[r].pre.get(c)));
    out.groups[r] = {
      pre: S.describe(pre), post: S.describe(post),
      preLevels: levelCounts(pre), postLevels: levelCounts(post),
      paired: codes.length >= 2 ? S.pairedT(preP, postP, alpha) : null,
      gains, pairedN: codes.length,
      delta: pre.length && post.length ? S.mean(post) - S.mean(pre) : null,
      hake: pre.length && post.length && S.mean(pre) < 100 ? (S.mean(post) - S.mean(pre)) / (100 - S.mean(pre)) : null,
      hakeIndividual: ng.length ? S.mean(ng) : null,
    };
  }
  for (const st of ['pre', 'post']) {
    const a = arr(by.experimental[st]); const b = arr(by.control[st]);
    const cmp = compare(a, b, alpha);
    const chi = a.length && b.length ? S.chiSquare([levelCounts(a), levelCounts(b)]) : null;
    out.stages[st] = cmp ? { ...cmp, chi } : null;
  }
  const gE = out.groups.experimental.gains; const gC = out.groups.control.gains;
  out.gain = gE.length >= 2 && gC.length >= 2 ? compare(gE, gC, alpha) : null;
  const mPost = (r) => out.groups[r].post.mean; const mPre = (r) => out.groups[r].pre.mean;
  out.eta = Number.isFinite(mPost('experimental')) && mPost('control') ? mPost('experimental') / mPost('control') : null;
  out.etaRel = out.eta && Number.isFinite(mPre('experimental')) && mPre('control') ? out.eta / (mPre('experimental') / mPre('control')) : null;
  out.ready = !!(out.stages.post && out.stages.pre);
  out.conclusions = interpret(out);
  return out;
}

const f2 = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : x.toFixed(2));
const fp = (p) => (p < 0.001 ? 'p < 0.001' : `p = ${p.toFixed(3)}`);
const fpa = (p, a) => (p < 0.001 ? 'p < 0.001' : `p = ${p.toFixed(3)} ${p < a ? '<' : '≥'} ${a}`);

function interpret(o) {
  const out = [];
  const pre = o.stages.pre; const post = o.stages.post;
  if (pre) {
    out.push(pre.main.p >= o.alpha
      ? { ok: true, text: `Aniqlovchi bosqichda tajriba va nazorat guruhlari o'rtasida statistik ahamiyatli farq yo'q (${pre.main.name}, ${fpa(pre.main.p, o.alpha)}). Guruhlar dastlab bir jinsli — tajriba natijalarini taqqoslash to'g'ri.` }
      : { ok: false, text: `Aniqlovchi bosqichda guruhlar bir jinsli emas (${pre.main.name}, ${fpa(pre.main.p, o.alpha)}). Asosiy xulosa uchun o'sishlar (post − pre) farqiga tayanish lozim.` });
    if (pre.chi && !pre.chi.valid) out.push({ ok: null, text: `χ² mezoni uchun kutilgan chastotalarning bir qismi 5 dan kichik (min E = ${f2(pre.chi.minE)}) — χ² natijasini ehtiyotkorlik bilan talqin qiling.` });
  }
  if (post) {
    const sig = post.main.p < o.alpha;
    out.push(sig
      ? { ok: true, text: `Nazorat bosqichida tajriba guruhi natijalari nazorat guruhinikidan statistik ahamiyatli yuqori (${post.main.name}, ${fpa(post.main.p, o.alpha)}; Uelch t = ${f2(post.welch.t)}, ν = ${f2(post.welch.df)}).` }
      : { ok: false, text: `Nazorat bosqichida guruhlar orasidagi farq statistik ahamiyatli emas (${post.main.name}, ${fp(post.main.p)}). Gipoteza tasdiqlanmadi yoki tanlanma hajmi yetarli emas.` });
    out.push({ ok: Math.abs(post.d) >= 0.5, text: `Ta'sir kuchi: Cohen d = ${f2(post.d)} (95% IO [${f2(post.ci.lo)}; ${f2(post.ci.hi)}]), Hedges g = ${f2(post.g)} — ${S.effectLabel(post.d)} ta'sir (Cohen, 1988 mezoni: 0.2 / 0.5 / 0.8).` });
    out.push({ ok: post.power >= 0.8, text: `Mezon quvvati 1 − β = ${f2(post.power)}${post.power < 0.8 ? `; 80% quvvat uchun har bir guruhda kamida ${post.needN} nafar talaba kerak` : ''}.` });
    if (post.lev.p < o.alpha) out.push({ ok: null, text: `Levene mezoni bo'yicha dispersiyalar teng emas (${fp(post.lev.p)}) — shu sababli Styudent emas, Uelch mezoni qo'llanildi.` });
  }
  if (o.gain) {
    out.push(o.gain.main.p < o.alpha
      ? { ok: true, text: `Tajriba guruhidagi o'sish nazorat guruhidagidan ahamiyatli katta (${o.gain.main.name}, ${fp(o.gain.main.p)}; d = ${f2(o.gain.d)}).` }
      : { ok: false, text: `O'sishlar farqi statistik ahamiyatli emas (${o.gain.main.name}, ${fp(o.gain.main.p)}).` });
  }
  const hE = o.groups.experimental.hake; const hC = o.groups.control.hake;
  if (hE !== null && hC !== null) out.push({ ok: hE > hC, text: `Normallashgan o'sish (Hake): TG ⟨g⟩ = ${f2(hE)}, NG ⟨g⟩ = ${f2(hC)} (0.3 dan past — past, 0.3–0.7 — o'rta, 0.7 dan yuqori — yuqori samaradorlik).` });
  if (o.eta) out.push({ ok: o.eta > 1, text: `Samaradorlik koeffitsienti η = X̄_TG / X̄_NG = ${f2(o.eta)}${o.etaRel ? `; dastlabki farqni hisobga olgan holda η* = ${f2(o.etaRel)}` : ''}. η > 1 — tajriba metodikasi samarali.` });
  return out;
}

module.exports = { LEVELS, STAGES, levelOf, load, analyze, f2, fp };
