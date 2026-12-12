'use strict';
/**
 * Qat'iymas (fuzzy) mantiq asosida o'zlashtirishni baholash — «Elementar» rejim.
 *
 * 1) O'quv element bahosi: μ = to'g'ri javoblar / savollar soni (5 ta savol → 0, 0.2, 0.4, 0.6, 0.8, 1).
 * 2) Lingvistik o'zgaruvchi «o'zlashtirish» — uch term (L. Zadeh, 1965):
 *      past    : trapetsiya (0, 0, 0.30, 0.50)
 *      o'rta   : uchburchak (0.30, 0.55, 0.80)
 *      yuqori  : trapetsiya (0.60, 0.80, 1, 1)
 * 3) Yuqori bosqich (reja ← elementlar, dars ← rejalar, fan ← darslar) Mamdani xulosasi bilan:
 *      kirishlar: A — o'rtacha baho, W — eng zaif bo'lak bahosi;
 *      qoidalar bazasi (AND = min, agregatsiya = max):
 *        A past                    → past
 *        A o'rta  ∧ W past         → past
 *        A o'rta  ∧ W o'rta        → o'rta
 *        A o'rta  ∧ W yuqori       → yuqori
 *        A yuqori ∧ W past         → o'rta
 *        A yuqori ∧ W o'rta        → yuqori
 *        A yuqori ∧ W yuqori       → yuqori
 *      defazzifikatsiya — og'irlik markazi (centroid), [0;1] oralig'ida 101 nuqta;
 *      centroid chegaralari [c(past) ≈ 0,20; c(yuqori) ≈ 0,85] chiziqli ravishda [0;1] ga keltiriladi
 *      (chiqish shkalasini normallashtirish), aks holda «a'lo» baho hech qachon 1 ga yetmaydi.
 * 4) Yakuniy fan bahosi 5 ballik shkalaga: ≥ 0,85 → 5, ≥ 0,70 → 4, ≥ 0,50 → 3, aks holda 2.
 */
const TERMS = {
  low: { label: 'Past', mf: (x) => trap(x, 0, 0, 0.3, 0.5) },
  mid: { label: "O'rta", mf: (x) => tri(x, 0.3, 0.55, 0.8) },
  high: { label: 'Yuqori', mf: (x) => trap(x, 0.6, 0.8, 1, 1) },
};
function tri(x, a, b, c) {
  if (x <= a || x >= c) return 0;
  return x < b ? (x - a) / (b - a) : (c - x) / (c - b);
}
function trap(x, a, b, c, d) {
  if (x < a || x > d) return 0;
  if (x >= b && x <= c) return 1;
  return x < b ? (b === a ? 1 : (x - a) / (b - a)) : (d === c ? 1 : (d - x) / (d - c));
}
function fuzzify(x) {
  return { low: TERMS.low.mf(x), mid: TERMS.mid.mf(x), high: TERMS.high.mf(x) };
}
function label(x) {
  const m = fuzzify(x);
  const k = Object.keys(m).sort((a, b) => m[b] - m[a])[0];
  return { key: k, label: TERMS[k].label, mu: m };
}
const RULES = [
  [['low', null], 'low'],
  [['mid', 'low'], 'low'], [['mid', 'mid'], 'mid'], [['mid', 'high'], 'high'],
  [['high', 'low'], 'mid'], [['high', 'mid'], 'high'], [['high', 'high'], 'high'],
];
/** Mamdani xulosasi: values — bo'laklar baholari (null = hali o'rganilmagan → 0) */
function infer(values) {
  const v = values.map((x) => (x == null ? 0 : x));
  if (!v.length) return { score: 0, ...label(0), A: 0, W: 0, rules: [] };
  const A = v.reduce((a, b) => a + b, 0) / v.length;
  const W = Math.min(...v);
  const fa = fuzzify(A); const fw = fuzzify(W);
  const strength = { low: 0, mid: 0, high: 0 };
  const fired = [];
  for (const [[ta, tw], out] of RULES) {
    const s = Math.min(fa[ta], tw ? fw[tw] : 1);
    if (s > 0) fired.push({ a: ta, w: tw, out, s });
    strength[out] = Math.max(strength[out], s);
  }
  const c = centroid(strength);
  const score = c === null ? A : Math.max(0, Math.min(1, (c - C_MIN) / (C_MAX - C_MIN)));
  return { score, centroid: c, ...label(score), A, W, strength, rules: fired };
}
function centroid(strength) {
  let num = 0; let den = 0;
  for (let i = 0; i <= 100; i++) {
    const x = i / 100;
    const mu = Math.max(Math.min(strength.low, TERMS.low.mf(x)), Math.min(strength.mid, TERMS.mid.mf(x)), Math.min(strength.high, TERMS.high.mf(x)));
    num += x * mu; den += mu;
  }
  return den ? num / den : null;
}
const C_MIN = centroid({ low: 1, mid: 0, high: 0 });
const C_MAX = centroid({ low: 0, mid: 0, high: 1 });
function grade5(score) {
  return score >= 0.85 ? 5 : score >= 0.7 ? 4 : score >= 0.5 ? 3 : 2;
}
const RULE_TEXT = RULES.map(([[a, w], o]) => `Agar A «${TERMS[a].label}»${w ? ` va W «${TERMS[w].label}»` : ''} bo'lsa, natija «${TERMS[o].label}»`);

module.exports = { TERMS, fuzzify, label, infer, grade5, RULES, RULE_TEXT, tri, trap };
