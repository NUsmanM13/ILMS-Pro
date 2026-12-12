'use strict';
/**
 * Simulyatsion tadqiqot (Monte-Karlo): IRT asosidagi kompyuterlashtirilgan adaptiv test (CAT)
 * va an'anaviy (tasodifiy savollar) test o'lchov aniqligini taqqoslash.
 *
 * Dizayn: 2PL savollar banki (K = 120, a ~ U(0.8; 2.0), b ~ N(0; 1)), N = 1000 sinaluvchi, θ ~ N(0; 1).
 *   A) Tasodifiy test — 20 ta tasodifiy savol, θ̂ — EAP.
 *   B) CAT, qat'iy uzunlik — 20 savol, maksimal Fisher axboroti, θ̂ — EAP.
 *   C) CAT, o'zgaruvchan uzunlik — SE(θ̂) ≤ 0.30 bo'lganda to'xtaydi (kamida 5, ko'pi bilan 40 savol).
 * Ko'rsatkichlar: RMSE = √(Σ(θ̂ − θ)²/N), bias = Σ(θ̂ − θ)/N, r(θ, θ̂), o'rtacha test uzunligi, o'rtacha SE.
 * Ishga tushirish:  node scripts/simulation-cat.js [N] [seed]
 */
const { eap, info, prob } = require('../src/services/irt');
const S = require('../src/lib/statistics');

const N = +(process.argv[2] || 1000);
let seed = +(process.argv[3] || 2026);
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const gauss = () => { let u = 0; while (!u) u = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand()); };

const bank = Array.from({ length: 120 }, (_, i) => ({ id: i, a: 0.8 + rand() * 1.2, b: gauss() }));
const answer = (theta, q) => (rand() < prob(theta, q.a, q.b) ? 1 : 0);

function run(theta, mode) {
  const used = new Set();
  const resp = [];
  let est = { theta: 0, se: 1 };
  const maxLen = mode === 'cat-se' ? 40 : 20;
  while (resp.length < maxLen) {
    let q;
    if (mode === 'random') {
      do q = bank[Math.floor(rand() * bank.length)]; while (used.has(q.id));
    } else {
      const cand = bank.filter((x) => !used.has(x.id)).map((x) => ({ x, I: info(est.theta, x.a, x.b) })).sort((p, r) => r.I - p.I).slice(0, 3);
      q = cand[Math.floor(rand() * cand.length)].x; // randomesque (k = 3)
    }
    used.add(q.id);
    resp.push({ a: q.a, b: q.b, u: answer(theta, q) });
    est = eap(resp);
    if (mode === 'cat-se' && resp.length >= 5 && est.se <= 0.3) break;
  }
  return { ...est, len: resp.length };
}

const modes = { random: "Tasodifiy test (20 savol)", 'cat-20': 'CAT, 20 savol', 'cat-se': 'CAT, SE ≤ 0.30 (5–40 savol)' };
const out = {};
const thetas = Array.from({ length: N }, gauss);
for (const m of Object.keys(modes)) {
  const r = thetas.map((t) => run(t, m));
  const err = r.map((x, i) => x.theta - thetas[i]);
  const mt = S.mean(thetas); const me = S.mean(r.map((x) => x.theta));
  const cov = S.mean(r.map((x, i) => (x.theta - me) * (thetas[i] - mt)));
  out[m] = {
    rmse: Math.sqrt(S.mean(err.map((e) => e * e))), bias: S.mean(err),
    r: (cov * N / (N - 1)) / (S.sd(thetas) * S.sd(r.map((x) => x.theta))),
    len: S.mean(r.map((x) => x.len)), se: S.mean(r.map((x) => x.se)), sq: err.map((e) => e * e),
  };
}
console.log(`Monte-Karlo: N = ${N}, bank = ${bank.length} savol (2PL)\n`);
console.log('Rejim'.padEnd(32), 'RMSE'.padStart(7), 'Bias'.padStart(8), 'r(θ,θ̂)'.padStart(9), 'Uzunlik'.padStart(9), 'SE'.padStart(7));
for (const [m, label] of Object.entries(modes)) {
  const o = out[m];
  console.log(label.padEnd(32), o.rmse.toFixed(3).padStart(7), o.bias.toFixed(3).padStart(8), o.r.toFixed(3).padStart(9), o.len.toFixed(1).padStart(9), o.se.toFixed(3).padStart(7));
}
// Kvadratik xatolar bo'yicha juft t-mezon: CAT-20 vs tasodifiy (bir xil sinaluvchilar)
const pt = S.pairedT(out.random.sq, out['cat-20'].sq);
console.log(`\nKvadratik xato farqi (CAT-20 − tasodifiy): juft t = ${pt.t.toFixed(2)}, ν = ${pt.df}, ${pt.p < 1e-4 ? 'p < 0.0001' : `p = ${pt.p.toFixed(4)}`}`);
console.log(`Savollar tejami (SE ≤ 0.30 rejimi, tasodifiy 20 savolga nisbatan aniqlik: RMSE ${out['cat-se'].rmse.toFixed(3)} vs ${out.random.rmse.toFixed(3)}): o'rtacha ${out['cat-se'].len.toFixed(1)} savol.`);
