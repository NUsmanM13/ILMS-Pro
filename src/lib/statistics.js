'use strict';
/**
 * Statistik funksiyalar (pedagogik tajriba natijalarini qayta ishlash uchun).
 * Tashqi kutubxonasiz; aniqligi scipy.stats bilan solishtirilgan (test/statistics-check).
 *
 * Taqsimotlar:
 *   normalCdf      — Φ(z), Abramowitz–Stegun 7.1.26 o'rniga erfc ning Chebyshev yaqinlashuvi (|xato| < 1.2e-7)
 *   tCdf           — Styudent t-taqsimoti: F(t; ν) = 1 − ½·I_{ν/(ν+t²)}(ν/2, ½)
 *   chi2Sf         — χ² taqsimotining o'ng dumi: Q(k/2, x/2) (to'liqsiz gamma funksiya)
 * Mezonlar:
 *   welchT         — Uelch t-mezoni (dispersiyalar teng emas), ν — Uelch–Sattertueyt formulasi
 *   studentT       — Styudent t-mezoni (umumlashgan dispersiya)
 *   pairedT        — bog'liq tanlanmalar uchun t-mezon (oldin/keyin)
 *   mannWhitney    — Mann–Uitni U-mezoni (bog'langan rangga tuzatish bilan, normal yaqinlashuv)
 *   chiSquare      — Pirson χ² bir jinslilik mezoni (2×k jadval)
 *   cohenD, hedgesG — ta'sir kuchi
 */

/* ------------------------------ Tavsifiy ------------------------------ */
const sum = (a) => a.reduce((s, x) => s + x, 0);
const mean = (a) => (a.length ? sum(a) / a.length : NaN);
function variance(a) {
  if (a.length < 2) return NaN;
  const m = mean(a);
  return sum(a.map((x) => (x - m) ** 2)) / (a.length - 1);
}
const sd = (a) => Math.sqrt(variance(a));
function median(a) {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const h = Math.floor(s.length / 2);
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}
/** Asimmetriya (tuzatilgan, G1) va ekstsess (tuzatilgan, G2) */
function skewness(a) {
  const n = a.length;
  if (n < 3) return NaN;
  const m = mean(a);
  const m2 = sum(a.map((x) => (x - m) ** 2)) / n;
  const m3 = sum(a.map((x) => (x - m) ** 3)) / n;
  if (!m2) return 0;
  return (Math.sqrt(n * (n - 1)) / (n - 2)) * (m3 / m2 ** 1.5);
}
function kurtosis(a) {
  const n = a.length;
  if (n < 4) return NaN;
  const m = mean(a);
  const m2 = sum(a.map((x) => (x - m) ** 2)) / n;
  const m4 = sum(a.map((x) => (x - m) ** 4)) / n;
  if (!m2) return 0;
  const g2 = m4 / m2 ** 2 - 3;
  return ((n - 1) / ((n - 2) * (n - 3))) * ((n + 1) * g2 + 6);
}
function describe(a) {
  return { n: a.length, mean: mean(a), sd: sd(a), median: median(a), min: a.length ? Math.min(...a) : NaN, max: a.length ? Math.max(...a) : NaN, skew: skewness(a), kurt: kurtosis(a) };
}

/* ------------------------------ Maxsus funksiyalar ------------------------------ */
function gammaln(x) {
  // Lanczos yaqinlashuvi (g = 7, n = 9)
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - gammaln(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Regulyarlangan to'liqsiz beta funksiya I_x(a, b) — uzluksiz kasr (Lentz) */
function betainc(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(gammaln(a + b) - gammaln(a) - gammaln(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx, aa, bb) => {
    const FPMIN = 1e-300;
    let c = 1;
    let d = 1 - ((aa + bb) * xx) / (aa + 1);
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 300; m++) {
      const m2 = 2 * m;
      let aa1 = (m * (bb - m) * xx) / ((aa + m2 - 1) * (aa + m2));
      d = 1 + aa1 * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa1 / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa1 = (-(aa + m) * (aa + bb + m) * xx) / ((aa + m2) * (aa + m2 + 1));
      d = 1 + aa1 * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa1 / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 3e-14) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (bt * cf(x, a, b)) / a : 1 - (bt * cf(1 - x, b, a)) / b;
}

/** Regulyarlangan yuqori to'liqsiz gamma Q(a, x) */
function gammaincQ(a, x) {
  if (x <= 0) return 1;
  if (x < a + 1) {
    // qator
    let ap = a; let s = 1 / a; let del = s;
    for (let n = 1; n < 500; n++) { ap += 1; del *= x / ap; s += del; if (Math.abs(del) < Math.abs(s) * 1e-15) break; }
    return 1 - s * Math.exp(-x + a * Math.log(x) - gammaln(a));
  }
  // uzluksiz kasr
  const FPMIN = 1e-300;
  let b = x + 1 - a; let c = 1 / FPMIN; let d = 1 / b; let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a); b += 2;
    d = an * d + b; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return Math.exp(-x + a * Math.log(x) - gammaln(a)) * h;
}

function erfc(x) {
  // Numerical Recipes erfcc (Chebyshev), nisbiy xato < 1.2e-7
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807
    + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}
const normalCdf = (z) => 0.5 * erfc(-z / Math.SQRT2);
const normalPdf = (z) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);

function tCdf(t, df) {
  const x = df / (df + t * t);
  const p = 0.5 * betainc(x, df / 2, 0.5);
  return t >= 0 ? 1 - p : p;
}
/** Ikki tomonlama p-qiymat */
const tTwoSided = (t, df) => 2 * (1 - tCdf(Math.abs(t), df));
/** t-taqsimot kritik qiymati (ikki tomonlama, alfa) — bisektsiya */
function tCritical(alpha, df) {
  let lo = 0; let hi = 100;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (tTwoSided(mid, df) > alpha) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
const chi2Sf = (x, k) => gammaincQ(k / 2, x / 2);
function chi2Critical(alpha, k) {
  let lo = 0; let hi = 500;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (chi2Sf(mid, k) > alpha) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/* ------------------------------ Mezonlar ------------------------------ */
/** Uelch t-mezoni: t = (x̄₁ − x̄₂) / √(s₁²/n₁ + s₂²/n₂); ν = (s₁²/n₁ + s₂²/n₂)² / [(s₁²/n₁)²/(n₁−1) + (s₂²/n₂)²/(n₂−1)] */
function welchT(a, b, alpha = 0.05) {
  const n1 = a.length; const n2 = b.length;
  if (n1 < 2 || n2 < 2) return null;
  const v1 = variance(a) / n1; const v2 = variance(b) / n2;
  const se = Math.sqrt(v1 + v2);
  const diff = mean(a) - mean(b);
  const t = se ? diff / se : 0;
  const df = (v1 + v2) ** 2 / ((v1 ** 2) / (n1 - 1) + (v2 ** 2) / (n2 - 1));
  const p = tTwoSided(t, df);
  const tc = tCritical(alpha, df);
  return { t, df, p, diff, se, tCrit: tc, ci: [diff - tc * se, diff + tc * se] };
}
/** Styudent t-mezoni (dispersiyalar teng deb faraz qilinadi) */
function studentT(a, b, alpha = 0.05) {
  const n1 = a.length; const n2 = b.length;
  if (n1 < 2 || n2 < 2) return null;
  const sp2 = ((n1 - 1) * variance(a) + (n2 - 1) * variance(b)) / (n1 + n2 - 2);
  const se = Math.sqrt(sp2 * (1 / n1 + 1 / n2));
  const diff = mean(a) - mean(b);
  const t = se ? diff / se : 0;
  const df = n1 + n2 - 2;
  return { t, df, p: tTwoSided(t, df), diff, se, tCrit: tCritical(alpha, df) };
}
/** Juft t-mezoni: d = keyin − oldin; t = d̄ / (s_d/√n) */
function pairedT(pre, post, alpha = 0.05) {
  const d = post.map((x, i) => x - pre[i]).filter((x) => Number.isFinite(x));
  const n = d.length;
  if (n < 2) return null;
  const se = sd(d) / Math.sqrt(n);
  const t = se ? mean(d) / se : 0;
  const df = n - 1;
  const tc = tCritical(alpha, df);
  return { t, df, p: tTwoSided(t, df), meanDiff: mean(d), se, tCrit: tc, ci: [mean(d) - tc * se, mean(d) + tc * se] };
}
/** Mann–Uitni U-mezoni: U₁ = R₁ − n₁(n₁+1)/2; z = (U − n₁n₂/2) / σ_U (bog'langan ranglarga tuzatish bilan) */
function mannWhitney(a, b) {
  const n1 = a.length; const n2 = b.length;
  if (!n1 || !n2) return null;
  const all = [...a.map((v) => ({ v, g: 1 })), ...b.map((v) => ({ v, g: 2 }))].sort((x, y) => x.v - y.v);
  const N = all.length;
  let i = 0; let tieSum = 0;
  while (i < N) {
    let j = i;
    while (j + 1 < N && all[j + 1].v === all[i].v) j++;
    const r = (i + j + 2) / 2;
    for (let k = i; k <= j; k++) all[k].r = r;
    const tcount = j - i + 1;
    tieSum += tcount ** 3 - tcount;
    i = j + 1;
  }
  const R1 = sum(all.filter((x) => x.g === 1).map((x) => x.r));
  const U1 = R1 - (n1 * (n1 + 1)) / 2;
  const U2 = n1 * n2 - U1;
  const mu = (n1 * n2) / 2;
  const sigma = Math.sqrt(((n1 * n2) / 12) * ((N + 1) - tieSum / (N * (N - 1))));
  const z = sigma ? (U1 - mu - Math.sign(U1 - mu) * 0.5) / sigma : 0; // uzluksizlikka tuzatish
  return { U: Math.min(U1, U2), U1, z, p: 2 * (1 - normalCdf(Math.abs(z))) };
}
/** Pirson χ² bir jinslilik mezoni: χ² = Σ (O − E)² / E, E = (satr jami · ustun jami) / N */
function chiSquare(table) {
  const rows = table.length; const cols = table[0].length;
  const rs = table.map((r) => sum(r));
  const cs = Array.from({ length: cols }, (_, j) => sum(table.map((r) => r[j])));
  const N = sum(rs);
  // Bo'sh ustunlarni olib tashlaymiz (E = 0)
  const keep = cs.map((c) => c > 0);
  let chi2 = 0; let minE = Infinity;
  const expected = table.map((r, i) => r.map((_, j) => (rs[i] * cs[j]) / N));
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    if (!keep[j]) continue;
    const E = expected[i][j];
    minE = Math.min(minE, E);
    chi2 += (table[i][j] - E) ** 2 / E;
  }
  const df = (rows - 1) * (keep.filter(Boolean).length - 1);
  return { chi2, df, p: df > 0 ? chi2Sf(chi2, df) : 1, expected, minE, valid: minE >= 5, crit: df > 0 ? chi2Critical(0.05, df) : null };
}
/** Cohen d = (x̄₁ − x̄₂) / s_p; Hedges g = d · J, J = 1 − 3/(4(n₁+n₂) − 9) */
function cohenD(a, b) {
  const n1 = a.length; const n2 = b.length;
  if (n1 < 2 || n2 < 2) return null;
  const sp = Math.sqrt(((n1 - 1) * variance(a) + (n2 - 1) * variance(b)) / (n1 + n2 - 2));
  return sp ? (mean(a) - mean(b)) / sp : 0;
}
function hedgesG(a, b) {
  const d = cohenD(a, b);
  if (d === null) return null;
  return d * (1 - 3 / (4 * (a.length + b.length) - 9));
}
const effectLabel = (d) => {
  const x = Math.abs(d);
  return x < 0.2 ? 'ahamiyatsiz' : x < 0.5 ? 'kichik' : x < 0.8 ? "o'rta" : 'katta';
};
/** Fisher F-taqsimotining o'ng dumi: P(F > f) = I_{d₂/(d₂+d₁f)}(d₂/2, d₁/2) */
const fSf = (f, d1, d2) => (f <= 0 ? 1 : betainc(d2 / (d2 + d1 * f), d2 / 2, d1 / 2));
/** Levene mezoni (Brown–Forsythe varianti, mediana atrofida) — dispersiyalar tengligi */
function levene(...groups) {
  const z = groups.map((g) => { const m = median(g); return g.map((x) => Math.abs(x - m)); });
  const N = sum(z.map((g) => g.length)); const k = z.length;
  const grand = mean(z.flat());
  const ssb = sum(z.map((g) => g.length * (mean(g) - grand) ** 2));
  const ssw = sum(z.map((g) => sum(g.map((x) => (x - mean(g)) ** 2))));
  const d1 = k - 1; const d2 = N - k;
  const W = ssw ? (ssb / d1) / (ssw / d2) : 0;
  return { W, df1: d1, df2: d2, p: fSf(W, d1, d2) };
}
/** Normal taqsimot kvantili Φ⁻¹(p) — Acklam yaqinlashuvi + Nyuton tuzatish */
function normalInv(p) {
  if (p <= 0) return -Infinity; if (p >= 1) return Infinity;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425; let q; let x;
  if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  else if (p <= 1 - pl) { q = p - 0.5; const r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
  else { q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const e = normalCdf(x) - p; const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
  return x - u / (1 + (x * u) / 2);
}
/** Cohen d ning standart xatosi va 95% ishonch oralig'i (Hedges & Olkin, 1985) */
function dCI(d, n1, n2, alpha = 0.05) {
  const se = Math.sqrt((n1 + n2) / (n1 * n2) + (d * d) / (2 * (n1 + n2)));
  const z = normalInv(1 - alpha / 2);
  return { se, lo: d - z * se, hi: d + z * se };
}
/** Ikki tanlanmali mezon quvvati (normal yaqinlashuv): 1 − β = Φ(|d|·√(n₁n₂/(n₁+n₂)) − z_{1−α/2}) */
function power(d, n1, n2, alpha = 0.05) {
  return normalCdf(Math.abs(d) * Math.sqrt((n1 * n2) / (n1 + n2)) - normalInv(1 - alpha / 2));
}
/** Har bir guruhga kerakli hajm: n = 2·((z_{1−α/2} + z_{1−β}) / d)² */
function requiredN(d, alpha = 0.05, pw = 0.8) {
  if (!d) return Infinity;
  return Math.ceil(2 * ((normalInv(1 - alpha / 2) + normalInv(pw)) / Math.abs(d)) ** 2);
}

/** ROC AUC (Mann–Uitni orqali): AUC = U₁ / (n₁·n₂) */
function auc(scores, labels) {
  const pos = scores.filter((_, i) => labels[i] === 1);
  const neg = scores.filter((_, i) => labels[i] === 0);
  if (!pos.length || !neg.length) return null;
  const mw = mannWhitney(pos, neg);
  return mw.U1 / (pos.length * neg.length);
}

module.exports = {
  sum, mean, variance, sd, median, skewness, kurtosis, describe,
  gammaln, betainc, gammaincQ, normalCdf, normalPdf, tCdf, tTwoSided, tCritical, chi2Sf, chi2Critical,
  welchT, studentT, pairedT, fSf, levene, normalInv, dCI, power, requiredN, mannWhitney, chiSquare, cohenD, hedgesG, effectLabel, auc,
};
