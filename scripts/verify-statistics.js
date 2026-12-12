'use strict';
/**
 * Statistik modul aniqligini tekshirish: src/lib/statistics.js natijalari SciPy 1.18 (scipy.stats)
 * bilan bir xil ma'lumotlarda hisoblangan etalon qiymatlar bilan solishtiriladi.
 * Ishga tushirish:  node scripts/verify-statistics.js
 */
const S = require('../src/lib/statistics');

const REF = {
  a: [72, 65, 80, 77, 60, 85, 69, 74, 88, 71, 66, 79],
  b: [61, 58, 66, 71, 55, 63, 59, 62, 70, 57, 64],
  pre: [60, 55, 70, 68, 52, 74, 61, 63, 75, 60, 58, 66],
  // scipy.stats.ttest_ind(a, b, equal_var=False)
  welch: [4.004058176970557, 0.0007933106605557315],
  // scipy.stats.ttest_ind(a, b)
  student: [3.9230271272526105, 0.0007808218945400713],
  // scipy.stats.ttest_rel(a, pre)
  paired: [19.606121493043958, 6.614850120557518e-10],
  // scipy.stats.mannwhitneyu(a, b, alternative='two-sided', method='asymptotic')
  mw: [117.0, 0.00187342829884136],
  // scipy.stats.chi2_contingency(tbl, correction=False)
  chi: [[[1, 3, 5, 3], [4, 5, 2, 0]], 6.554626623376623, 0.08753288151162586, 3],
  // scipy.stats.levene(a, b, center='median')
  levene: [2.5918653576437594, 0.12234411142199232],
  // scipy.stats.skew(a, bias=False), scipy.stats.kurtosis(a, bias=False)
  skew: 0.12790697414780464,
  kurt: -0.6125172827687462,
  tcrit: [2.228138851986274, 10], // t.ppf(0.975, 10)
  chi2crit: [7.814727903251179, 3], // chi2.ppf(0.95, 3)
  ninv: 1.959963984540054, // norm.ppf(0.975)
};

const rows = [];
const chk = (name, got, exp, tol = 1e-6) => {
  const err = Math.abs(got - exp);
  rows.push({ name, got, exp, err, ok: err <= tol });
};
const w = S.welchT(REF.a, REF.b);
chk('Uelch t', w.t, REF.welch[0]); chk('Uelch p', w.p, REF.welch[1]);
const st = S.studentT(REF.a, REF.b);
chk('Styudent t', st.t, REF.student[0]); chk('Styudent p', st.p, REF.student[1]);
const pt = S.pairedT(REF.pre, REF.a);
chk('Juft t', pt.t, REF.paired[0]); chk('Juft p', pt.p, REF.paired[1], 1e-12);
const mw = S.mannWhitney(REF.a, REF.b);
chk('Mann–Uitni U', mw.U1, REF.mw[0]); chk('Mann–Uitni p', mw.p, REF.mw[1]);
const ch = S.chiSquare(REF.chi[0]);
chk('Pirson χ²', ch.chi2, REF.chi[1]); chk('χ² p', ch.p, REF.chi[2]); chk('χ² df', ch.df, REF.chi[3]);
const lv = S.levene(REF.a, REF.b);
chk('Levene W', lv.W, REF.levene[0]); chk('Levene p', lv.p, REF.levene[1]);
chk('Asimmetriya', S.skewness(REF.a), REF.skew); chk('Ekstsess', S.kurtosis(REF.a), REF.kurt);
chk('t kritik (0.05; 10)', S.tCritical(0.05, REF.tcrit[1]), REF.tcrit[0], 1e-5);
chk('χ² kritik (0.05; 3)', S.chi2Critical(0.05, REF.chi2crit[1]), REF.chi2crit[0], 1e-5);
chk('Φ⁻¹(0.975)', S.normalInv(0.975), REF.ninv, 1e-6);

const pad = (x, n) => String(x).padEnd(n);
for (const r of rows) console.log(`${r.ok ? '✓' : '✗'} ${pad(r.name, 22)} ${pad(r.got.toPrecision(10), 18)} SciPy: ${pad(r.exp.toPrecision(10), 18)} |Δ| = ${r.err.toExponential(1)}`);
const bad = rows.filter((r) => !r.ok).length;
console.log(bad ? `\n${bad} ta nomuvofiqlik!` : `\nBarcha ${rows.length} ta ko'rsatkich SciPy bilan mos ✓`);
process.exit(bad ? 1 : 0);
