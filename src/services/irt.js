'use strict';
/**
 * Savol-javob nazariyasi (Item Response Theory) va kompyuterlashtirilgan adaptiv test (CAT).
 *
 * Model (2PL, logit metrikasi):          P_i(θ) = 1 / (1 + exp(−a_i (θ − b_i)))
 *   Rasch (1PL) — a_i = 1 bo'lgan xususiy hol.
 * Savol axboroti (Fisher):               I_i(θ) = a_i² · P_i(θ) · (1 − P_i(θ))
 * Qobiliyatni baholash — EAP (Bock & Mislevy, 1982):
 *   θ̂ = ∫ θ L(θ) φ(θ) dθ / ∫ L(θ) φ(θ) dθ,   L(θ) = Π P_i(θ)^u_i (1 − P_i(θ))^(1−u_i),   φ — N(0,1) apriori
 *   SE(θ̂) = √( ∫ (θ − θ̂)² L φ dθ / ∫ L φ dθ )          (81 nuqtali kvadratura, θ ∈ [−4; 4])
 * Savol tanlash — maksimal axborot + «randomesque» ta'sirni nazorat (Kingsbury & Zara, 1989): eng informativ 3 tadan tasodifiy.
 * To'xtatish qoidasi: SE(θ̂) ≤ SE* (standart 0.30) va kamida N_min savol, yoki rejalashtirilgan son/bank tugashi.
 * Natija — test xarakteristik funksiyasi (kutilgan to'g'ri javob ulushi butun bank bo'yicha):
 *   Ball(θ̂) = 100 · (1/N) Σ_i P_i(θ̂)
 *
 * Kalibrlash (javoblar yig'ilgach):
 *   b — PROX usuli (Cohen, 1979; Wright & Stone, 1979):
 *       θ_p = ln(r_p / (L − r_p)),  b_i = √(1 + σ_θ²/2.89) · ln((N_i − s_i) / s_i)
 *       (shkala identifikatsiyasi — talabalar bo'yicha markazlash: tanlanma o'rtacha qobiliyati = 0, bu EAP dagi N(0,1) apriori bilan mos).
 *   a — biserial korrelyatsiyadan (Lord & Novick, 1968): r_bis = r_pb · √(pq) / φ(z_p),  a_i = r_bis / √(1 − r_bis²).
 *   So'ng 5 iteratsiyali aniqlashtirish: θ̂ (EAP) ↔ har bir savol uchun logistik MLE (Nyuton–Rafson, ridge-apriori a≈1, b≈0),
 *   shkala har iteratsiyada θ̂ ~ (0; 1) ga keltiriladi.
 */
const db = require('../db');
const settings = require('./settings');
const S = require('../lib/statistics');

const LEVEL_B = { 3: -1, 4: 0, 5: 1 };
const GRID = Array.from({ length: 81 }, (_, k) => -4 + k * 0.1);
const PRIOR = GRID.map((t) => Math.exp(-0.5 * t * t));

const prob = (theta, a, b) => 1 / (1 + Math.exp(-a * (theta - b)));
const info = (theta, a, b) => {
  const p = prob(theta, a, b);
  return a * a * p * (1 - p);
};

/** Savol parametrlari (kalibrlanmagan bo'lsa — daraja bo'yicha boshlang'ich qiymat) */
function params(q) {
  const model = settings.get('irt_model') || '2pl';
  const b = q.irt_b !== null && q.irt_b !== undefined ? q.irt_b : LEVEL_B[q.level] ?? 0;
  const a = model === 'rasch' ? 1 : q.irt_a || 1;
  return { a, b };
}

/** EAP baho: responses = [{a, b, u}] */
function eap(responses) {
  // Log-ehtimollikda yig'iladi va eng katta qiymatga normallanadi (log-sum-exp) — ko'p savolda ham sonli underflow bo'lmaydi
  const EPS = 1e-12;
  const logw = GRID.map((t, k) => {
    let l = Math.log(PRIOR[k] || EPS);
    for (const r of responses) {
      const p = Math.min(1 - EPS, Math.max(EPS, prob(t, r.a, r.b)));
      l += r.u ? Math.log(p) : Math.log(1 - p);
    }
    return l;
  });
  const mx = Math.max(...logw);
  const w = logw.map((l) => Math.exp(l - mx));
  const tot = S.sum(w);
  const theta = S.sum(GRID.map((t, k) => t * w[k])) / tot;
  const se = Math.sqrt(S.sum(GRID.map((t, k) => (t - theta) ** 2 * w[k])) / tot);
  return { theta, se };
}

/** Keyingi savolni tanlash (maksimal axborot, randomesque k=3) */
function selectNext(theta, candidates) {
  if (!candidates.length) return null;
  const scored = candidates.map((q) => {
    const { a, b } = params(q);
    return { q, a, b, info: info(theta, a, b) };
  }).sort((x, y) => y.info - x.info);
  const top = scored.slice(0, Math.min(3, scored.length));
  return top[Math.floor(Math.random() * top.length)];
}

/** Bank bo'yicha kutilgan ball (test xarakteristik funksiyasi), % */
function expectedScore(theta, bank) {
  if (!bank.length) return 0;
  return (100 * S.sum(bank.map((q) => { const { a, b } = params(q); return prob(theta, a, b); }))) / bank.length;
}

function stopRule() {
  return { seStop: Number(settings.get('irt_se_stop')) || 0.3, minItems: settings.int('irt_min_items', 5) };
}

const probit = (p) => {
  // Φ⁻¹(p) — bisektsiya
  let lo = -8; let hi = 8;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (S.normalCdf(m) < p) lo = m; else hi = m; }
  return (lo + hi) / 2;
};

/**
 * Savollarni kalibrlash (bitta fan banki yoki hammasi).
 * Faqat yakunlangan imtihonlardagi javoblar ishlatiladi. Natija: {items, calibrated, persons}
 */
function calibrate(subjectId = null) {
  const minN = settings.int('irt_min_responses', 20);
  const rows = db.all(
    `SELECT a.session_id, a.question_id, a.is_correct, s.subject_id FROM exam_answers a JOIN exam_sessions s ON s.id = a.session_id
     WHERE s.is_finished = 1 AND a.answered_at IS NOT NULL AND a.question_id IS NOT NULL ${subjectId ? 'AND s.subject_id = ?' : ''}`,
    ...(subjectId ? [subjectId] : []),
  );
  const subjects = [...new Set(rows.map((r) => r.subject_id))];
  let calibrated = 0;
  let persons = 0;
  const report = [];
  for (const sid of subjects) {
    const rs = rows.filter((r) => r.subject_id === sid);
    // Shaxslar: sessiya bo'yicha xom ball
    const bySess = new Map();
    for (const r of rs) {
      const x = bySess.get(r.session_id) || { r: 0, L: 0, items: [] };
      x.r += r.is_correct; x.L += 1; x.items.push(r);
      bySess.set(r.session_id, x);
    }
    const theta = new Map();
    for (const [id, x] of bySess) {
      const rr = Math.min(Math.max(x.r, 0.5), x.L - 0.5); // ekstremal ballarga tuzatish
      theta.set(id, Math.log(rr / (x.L - rr)));
    }
    persons += bySess.size;
    const thetas = [...theta.values()];
    const sig2 = thetas.length > 1 ? S.variance(thetas) : 0;
    const expansion = Math.sqrt(1 + sig2 / 2.89);
    // Savollar
    const byItem = new Map();
    for (const r of rs) {
      const x = byItem.get(r.question_id) || [];
      x.push(r);
      byItem.set(r.question_id, x);
    }
    const est = [];
    for (const [qid, list] of byItem) {
      const N = list.length;
      if (N < minN) continue;
      const s = list.reduce((acc, r) => acc + r.is_correct, 0);
      const sAdj = Math.min(Math.max(s, 0.5), N - 0.5);
      const b = expansion * Math.log((N - sAdj) / sAdj);
      // Nuqtali-biserial: savol javobi va qolgan ball (θ_p) orasidagi korrelyatsiya
      const u = list.map((r) => r.is_correct);
      const tp = list.map((r) => theta.get(r.session_id));
      const p = S.mean(u);
      let a = 1;
      if (p > 0 && p < 1 && S.sd(tp) > 0) {
        const rpb = ((S.mean(tp.filter((_, i) => u[i] === 1)) - S.mean(tp.filter((_, i) => u[i] === 0))) / S.sd(tp)) * Math.sqrt(p * (1 - p) * (N / (N - 1)));
        const rbis = Math.max(-0.95, Math.min(0.95, (rpb * Math.sqrt(p * (1 - p))) / S.normalPdf(probit(p))));
        a = rbis > 0 ? rbis / Math.sqrt(1 - rbis * rbis) : 0.3;
      }
      est.push({ qid, N, p, b, a: Math.max(0.3, Math.min(2.5, a)) });
    }
    if (!est.length) continue;
    // 2-bosqich: navbatma-navbat aniqlashtirish (5 iteratsiya) —
    //   (a) har bir sessiya uchun θ̂ — EAP (joriy parametrlar bilan);
    //   (b) har bir savol uchun logit P = αθ + β ni Nyuton–Rafson usulida maksimal haqiqatga o'xshashlik (ridge λ = 0.5) bilan baholash,
    //       a = α, b = −β/α;  (c) shkala: θ̂ o'rtachasi 0, dispersiyasi 1 ga keltiriladi.
    const par = new Map(est.map((e) => [e.qid, { a: e.a, b: e.b }]));
    const lvl = new Map(db.all(`SELECT id, level, irt_a, irt_b FROM questions WHERE subject_id = ?`, sid).map((q) => [q.id, q]));
    const pOf = (qid) => par.get(qid) || params(lvl.get(qid) || { level: 4 });
    for (let it = 0; it < 5; it++) {
      const th = new Map();
      for (const [id, x] of bySess) th.set(id, eap(x.items.map((r) => ({ ...pOf(r.question_id), u: r.is_correct }))).theta);
      const m = S.mean([...th.values()]); const sd = S.sd([...th.values()]) || 1;
      for (const [id, v] of th) th.set(id, (v - m) / sd);
      for (const e of est) {
        const list = byItem.get(e.qid);
        let al = par.get(e.qid).a; let be = -al * par.get(e.qid).b;
        for (let k = 0; k < 20; k++) {
          let g1 = -0.5 * (al - 1); let g2 = -0.5 * be; let h11 = -0.5; let h12 = 0; let h22 = -0.5;
          for (const r of list) {
            const t = th.get(r.session_id);
            const pp = 1 / (1 + Math.exp(-(al * t + be)));
            const w = pp * (1 - pp);
            g1 += (r.is_correct - pp) * t; g2 += r.is_correct - pp;
            h11 -= w * t * t; h12 -= w * t; h22 -= w;
          }
          const det = h11 * h22 - h12 * h12;
          if (!det) break;
          const d1 = (h22 * g1 - h12 * g2) / det; const d2 = (h11 * g2 - h12 * g1) / det;
          al -= d1; be -= d2;
          if (Math.abs(d1) + Math.abs(d2) < 1e-6) break;
        }
        const a = Math.max(0.3, Math.min(2.5, al));
        par.set(e.qid, { a, b: Math.max(-3, Math.min(3, -be / Math.max(al, 0.05))) });
      }
    }
    db.tx(() => {
      for (const e of est) {
        const p2 = par.get(e.qid);
        db.run("UPDATE questions SET irt_a = ?, irt_b = ?, irt_n = ?, irt_calibrated_at = datetime('now') WHERE id = ?", Math.round(p2.a * 1000) / 1000, Math.round(p2.b * 1000) / 1000, e.N, e.qid);
        calibrated++;
      }
    });
    report.push({ subject_id: sid, items: est.length, persons: bySess.size });
  }
  return { calibrated, persons, report, minN };
}

module.exports = { LEVEL_B, prob, info, params, eap, selectNext, expectedScore, stopRule, calibrate, probit };
