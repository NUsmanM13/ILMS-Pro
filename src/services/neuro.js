'use strict';
/**
 * NEYROTARMOQ — talaba bilimini modellashtirish va individual ta'lim traektoriyasini tavsiya qilish.
 *
 * Gibrid model (3 qatlam):
 *
 * 1) Bayes bilim kuzatuvi — BKT (Corbett & Anderson, 1995). Har bir (talaba, mavzu) uchun P(L) — mavzuni bilish ehtimoli.
 *      To'g'ri javobdan keyin:  P(L|1) = P(L)(1−S) / [P(L)(1−S) + (1−P(L))·G]
 *      Xato javobdan keyin:     P(L|0) = P(L)·S / [P(L)·S + (1−P(L))(1−G)]
 *      O'rganish o'tishi:       P(L)ₜ₊₁ = P(L|obs) + (1 − P(L|obs))·T
 *      Parametrlar (sozlamalarda): P(L₀)=0.25, T=0.15, S=0.10, G=0.20.
 *
 * 2) Unutish egri chizig'i (Ebbinghaus, 1885) — darajali (power-law) model (Wixted & Ebbesen, 1991; FSRS, Ye, 2022):
 *      R(Δt) = (1 + Δt / (9·Sₛ))⁻¹,  Sₛ — xotira barqarorligi: eslab qolish 90% gacha tushadigan vaqt (kun).
 *      Muvaffaqiyatli takrorlash: Sₛ ← Sₛ·(1 + 0.8·k), k = min(1, 0.3 + Δt/Sₛ) (oraliqli takrorlash effekti);
 *      xato: Sₛ ← max(S₀, Sₛ·0.5);  S₀ = 3 kun.
 *      Samarali o'zlashtirish:  M = P(L₀) + (P(L) − P(L₀))·R(Δt)   (bilim boshlang'ich darajaga qarab so'nadi)
 *
 * 3) Sun'iy neyron tarmoq (ko'p qatlamli perseptron, MLP 8 → 12 → 6 → 1):
 *      h₁ = tanh(W₁x + b₁),  h₂ = tanh(W₂h₁ + b₂),  p̂ = σ(w₃·h₂ + b₃)
 *      Kirishlar x (standartlashtirilgan):
 *        x₁ — oldingi (tayanch) mavzular o'rtacha o'zlashtirishi  M̄_pre
 *        x₂ — tayanch mavzular minimal o'zlashtirishi             min M_pre
 *        x₃ — kurs bo'yicha o'rtacha o'zlashtirish
 *        x₄ — mavzu qiyinligi d = (xato + 1)/(urinish + 2)  (Laplas tekislash, talabaning o'zisiz)
 *        x₅ — mavzuning o'zlashtirish chegarasidan uzoqligi (pozitsiya farqi / N)
 *        x₆ — talabaning umumiy aniqligi (Laplas)
 *        x₇ — oxirgi faollikdan beri o'tgan vaqt ln(1+kun)/ln 31
 *        x₈ — tayanch mavzu belgisi
 *      Maqsad y — mavzu testini birinchi urinishda to'liq to'g'ri yechish.
 *      Yo'qotish: BCE + L2 (λ=10⁻³), optimizator Adam (η=0.01, β₁=0.9, β₂=0.999), ≤ 400 davr, mini-batch 32,
 *        erta to'xtatish: o'qitish to'plamidagi talabalarning 15% i validatsiya, log-loss 40 davr yaxshilanmasa to'xtaydi.
 *      Baholash: talabalar bo'yicha 80/20 ajratish (ma'lumot sizib chiqmasligi uchun),
 *        metrikalar Accuracy, ROC AUC, Log-loss, Brier; taqqoslash bazasi — logistik regressiya va
 *        «BKT + bilim grafi» (mavzu bo'yicha kuzatuv yo'q bo'lsa, apriori = tayanch mavzular o'rtacha M).
 *      Belgilar ahamiyati — permutatsiya usuli (Breiman, 2001): ΔAUC.
 *
 * Tavsiya mantiqi (Vygotskiyning yaqin rivojlanish zonasi + «85% qoidasi», Wilson va boshq., 2019):
 *      Foydalilik U(e) = exp(−(p̂ₑ − p*)² / (2σ²)) · (1 + β·dₑ) · (1 + γ·tₑ),  p* = 0.85, σ = 0.10, β = 0.5, γ = 0.25, tₑ — tayanch belgisi
 *      • «Keyingi mavzu» — tayanchlari tayyor nomzodlar ichida U maksimal; agar p̂ < 0.5 bo'lsa, avval eng zaif tayanch mavzu.
 *      • «Qiyinroq mavzuga o'tish» — keyingi mavzudan oldinda turgan, p̂ ≥ p* − 2σ = 0.65 va barcha tayanchlari M ≥ 0.60 bo'lgan mavzu.
 *      • «O'tkazib yuborish mumkin» — qo'shimcha (tayanch bo'lmagan) mavzu, p̂ ≥ 0.90 (ZPD dan yuqori — «juda oson»).
 *      • «Qayta o'zlashtirish» — o'rganilgan mavzu, M < 0.60 (unutish yoki past o'zlashtirish); ustuvorlik (1 − M)·w, w = 1.5 tayanch uchun.
 *      • «Tayanchni mustahkamlash» — keyingi mavzuda p̂ < 0.50 va eng zaif tayanch mavzu M < 0.70.
 *      • «O'zlashtirilgan» — P(L) ≥ 0.95 (BKT mahorat mezoni).
 */
const db = require('../db');
const settings = require('./settings');
const S = require('../lib/statistics');

const S0 = 3; // kun
const DAY = 86400000;
const P_STAR_SIGMA = 0.1;
const BETA = 0.5;
const GAMMA = 0.25; // tayanch mavzular ustuvorligi
const P_SKIP = 0.9; // qo'shimcha mavzu «juda oson» chegarasi
const P_ADV = 0.65; // ZPD quyi chegarasi (p* − 2σ, p* = 0.85 da)
const MASTERY = 0.95;
const REVIEW_BELOW = 0.6;
const FEATURES = [
  { key: 'pre_mean', label: "Tayanch mavzular o'rtacha o'zlashtirishi" },
  { key: 'pre_min', label: "Eng zaif tayanch mavzu o'zlashtirishi" },
  { key: 'course_mean', label: "Kurs bo'yicha o'rtacha o'zlashtirish" },
  { key: 'difficulty', label: 'Mavzu qiyinligi (Laplas)' },
  { key: 'gap', label: "O'zlashtirish chegarasidan uzoqlik" },
  { key: 'accuracy', label: 'Talabaning umumiy aniqligi' },
  { key: 'recency', label: "Oxirgi faollikdan o'tgan vaqt" },
  { key: 'essential', label: 'Tayanch mavzu belgisi' },
];

function bktParams() {
  const f = (k, d) => {
    const v = parseFloat(settings.get(k));
    return Number.isFinite(v) ? v : d;
  };
  return { L0: f('bkt_p_init', 0.25), T: f('bkt_p_learn', 0.15), S: f('bkt_p_slip', 0.1), G: f('bkt_p_guess', 0.2), pStar: f('zpd_target', 0.85) };
}

/* ------------------------------ BKT + unutish ------------------------------ */
function bktUpdate(p, correct, P) {
  const post = correct ? (p * (1 - P.S)) / (p * (1 - P.S) + (1 - p) * P.G) : (p * P.S) / (p * P.S + (1 - p) * (1 - P.G));
  return post + (1 - post) * P.T;
}
const retention = (days, stability) => 1 / (1 + Math.max(0, days) / (9 * Math.max(stability, 0.1)));
const effective = (st, nowMs, P) => {
  if (!st) return P.L0;
  const days = (nowMs - st.lastMs) / DAY;
  return P.L0 + (st.p - P.L0) * retention(days, st.stability);
};
/**
 * Bitta test seansi (bir vaqtda berilgan javoblar ketma-ketligi):
 *  1) unutish seans boshida BIR MARTA qo'llanadi;
 *  2) har bir javob bo'yicha BKT posterior + o'rganish o'tishi;
 *  3) xotira barqarorligi (stability) seans uchun BIR MARTA yangilanadi — faqat oldingi seansdan keyin
 *     vaqt o'tgan bo'lsa (oraliqli takrorlash effekti). Bir testning ichidagi 5 ta javob barqarorlikni sun'iy oshirmaydi.
 * outcomes — [true/false, ...] (javoblar tartibida). Jonli ishda ham, modelni qayta o'qitishda ham aynan shu funksiya ishlatiladi.
 */
function observeSession(st, outcomes, nowMs, P) {
  const s = st || { p: P.L0, stability: S0, lastMs: nowMs, n: 0, nc: 0 };
  let p = effective(s, nowMs, P);
  let nc = 0;
  for (const c of outcomes) { p = bktUpdate(p, !!c, P); if (c) nc++; }
  const gapDays = Math.max(0, (nowMs - s.lastMs) / DAY);
  let stability = s.stability;
  if (s.n > 0 && outcomes.length) {
    const acc = nc / outcomes.length;
    if (acc >= 0.6) stability = Math.min(365, stability * (1 + 0.8 * acc * Math.min(1, gapDays / Math.max(stability, 1))));
    else stability = Math.max(S0, stability * 0.5);
  }
  return { p, stability, lastMs: nowMs, n: s.n + outcomes.length, nc: s.nc + nc };
}
/** Testsiz mavzuni yakunlash — faqat o'rganish o'tishi */
function learnOnly(st, nowMs, P) {
  const s = st || { p: P.L0, stability: S0, lastMs: nowMs, n: 0, nc: 0 };
  const prior = effective(s, nowMs, P);
  return { ...s, p: prior + (1 - prior) * P.T, lastMs: nowMs };
}

const toMs = (sqlDate) => new Date(String(sqlDate).replace(' ', 'T') + 'Z').getTime();

/* ------------------------------ Kurs grafi ------------------------------ */
function courseGraph(courseId) {
  const els = db.all(
    `SELECT e.id, e.title, e.is_essential, e.module_id, m.title AS module_title
     FROM elements e JOIN modules m ON m.id = e.module_id WHERE m.course_id = ?
     ORDER BY m.sort_order, m.id, e.sort_order, e.id`,
    courseId,
  );
  const ids = els.map((e) => e.id);
  const explicit = ids.length
    ? db.all(`SELECT element_id, prereq_id FROM element_prereqs WHERE element_id IN (${ids.map(() => '?').join(',')})`, ...ids)
    : [];
  const pre = new Map(els.map((e) => [e.id, []]));
  for (const r of explicit) if (pre.has(r.element_id)) pre.get(r.element_id).push(r.prereq_id);
  // Aniq tayanch berilmagan bo'lsa — kurs tartibidagi oldingi tayanch mavzu (chiziqli graf)
  let lastEssential = null;
  els.forEach((e, i) => {
    e.index = i;
    if (!pre.get(e.id).length && lastEssential) pre.get(e.id).push(lastEssential);
    if (e.is_essential) lastEssential = e.id;
  });
  return { els, pre, byId: new Map(els.map((e) => [e.id, e])), N: els.length };
}

/** Mavzu qiyinligi: birinchi urinishdagi xatolar ulushi (Laplas tekislash), ixtiyoriy talabani chiqarib */
function difficulties(courseId) {
  const rows = db.all(
    `SELECT element_id, user_id, correct FROM learning_events WHERE course_id = ? AND kind = 'answer' AND first_attempt = 1`,
    courseId,
  );
  const agg = new Map();
  for (const r of rows) {
    const a = agg.get(r.element_id) || { n: 0, w: 0, byUser: new Map() };
    a.n++;
    if (!r.correct) a.w++;
    a.byUser.set(r.user_id, r.correct ? 0 : 1);
    agg.set(r.element_id, a);
  }
  return {
    of(elementId, excludeUser = null) {
      const a = agg.get(elementId);
      if (!a) return 0.5;
      let n = a.n; let w = a.w;
      if (excludeUser !== null && a.byUser.has(excludeUser)) { n -= 1; w -= a.byUser.get(excludeUser); }
      return (w + 1) / (n + 2);
    },
    n(elementId) { return agg.get(elementId)?.n || 0; },
  };
}

/** Joriy holatdan belgilar vektori */
function featuresFor(el, g, state, ctx, nowMs, P, diff, userId) {
  const m = (id) => effective(state.get(id), nowMs, P);
  const pres = g.pre.get(el.id) || [];
  const pm = pres.map(m);
  const attempted = [...state.keys()].filter((id) => g.byId.has(id));
  const courseMean = attempted.length ? S.mean(attempted.map(m)) : P.L0;
  const days = ctx.lastMs ? (nowMs - ctx.lastMs) / DAY : 30;
  return [
    pm.length ? S.mean(pm) : courseMean,
    pm.length ? Math.min(...pm) : courseMean,
    courseMean,
    diff.of(el.id, userId),
    Math.max(0, el.index - ctx.frontier) / Math.max(1, g.N),
    (ctx.correct + 1) / (ctx.total + 2),
    Math.log(1 + Math.max(0, days)) / Math.log(31),
    el.is_essential ? 1 : 0,
  ];
}

/* ------------------------------ Holat (DB) ------------------------------ */
function loadState(userId, courseId) {
  const rows = db.all(
    `SELECT k.* FROM knowledge_state k JOIN elements e ON e.id = k.element_id JOIN modules m ON m.id = e.module_id
     WHERE k.user_id = ? AND m.course_id = ?`,
    userId, courseId,
  );
  return new Map(rows.map((r) => [r.element_id, { p: r.p_know, stability: r.stability, lastMs: toMs(r.last_at), n: r.n_obs, nc: r.n_correct }]));
}
function saveState(userId, elementId, st) {
  db.run(
    `INSERT INTO knowledge_state (user_id, element_id, p_know, n_obs, n_correct, stability, last_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, element_id) DO UPDATE SET p_know = excluded.p_know, n_obs = excluded.n_obs,
       n_correct = excluded.n_correct, stability = excluded.stability, last_at = excluded.last_at`,
    userId, elementId, st.p, st.n, st.nc, st.stability, db.toSqlDate(new Date(st.lastMs)),
  );
}
function userContext(userId, courseId, g) {
  const r = db.get(
    `SELECT COUNT(*) AS total, IFNULL(SUM(correct), 0) AS correct, MAX(created_at) AS last
     FROM learning_events WHERE user_id = ? AND kind = 'answer'`,
    userId,
  );
  const done = new Set(db.all('SELECT element_id FROM progress WHERE user_id = ? AND completed = 1', userId).map((x) => x.element_id));
  let frontier = g.els.findIndex((e) => !done.has(e.id));
  if (frontier < 0) frontier = g.N;
  return { total: r.total, correct: r.correct, lastMs: r.last ? toMs(r.last) : null, frontier, done };
}

/* ------------------------------ Kuzatuv ilgaklari ------------------------------ */
/**
 * Mavzu testi yechilganda chaqiriladi.
 * results: [{id, correct}] — har bir savol BKT kuzatuvi; hodisa: butun test to'liq to'g'ri bo'ldimi.
 */
function observeQuiz(userId, element, courseId, results, firstAttempt, when = new Date(), passedOverride = null) {
  const P = bktParams();
  const nowMs = when.getTime();
  const g = courseGraph(courseId);
  const el = g.byId.get(element.id);
  let pPred = null;
  try {
    if (el && firstAttempt) {
      const state = loadState(userId, courseId);
      const ctx = userContext(userId, courseId, g);
      const x = featuresFor(el, g, state, ctx, nowMs, P, difficulties(courseId), userId);
      pPred = predict(x, effective(state.get(el.id), nowMs, P));
    }
  } catch (_) { pPred = null; }
  // O'tish — rejim chegarasi bo'yicha (chaqiruvchi beradi); berilmasa — barcha javoblar to'g'ri
  const passed = passedOverride !== null ? !!passedOverride : results.length > 0 && results.every((r) => r.correct);
  const pattern = results.map((r) => (r.correct ? '1' : '0')).join('');
  db.tx(() => {
    const row = db.get('SELECT * FROM knowledge_state WHERE user_id = ? AND element_id = ?', userId, element.id);
    const st = observeSession(row ? { p: row.p_know, stability: row.stability, lastMs: toMs(row.last_at), n: row.n_obs, nc: row.n_correct } : null, results.map((r) => !!r.correct), nowMs, P);
    saveState(userId, element.id, st);
    db.run(
      `INSERT INTO learning_events (user_id, element_id, course_id, kind, correct, first_attempt, p_pred, pattern, created_at)
       VALUES (?, ?, ?, 'answer', ?, ?, ?, ?, ?)`,
      userId, element.id, courseId, passed ? 1 : 0, firstAttempt ? 1 : 0, pPred, pattern, db.toSqlDate(when),
    );
  });
  return { passed, pPred };
}
/** Testsiz mavzu yakunlanganda */
function observeComplete(userId, element, courseId, when = new Date()) {
  const P = bktParams();
  db.tx(() => {
    const row = db.get('SELECT * FROM knowledge_state WHERE user_id = ? AND element_id = ?', userId, element.id);
    const st = learnOnly(row ? { p: row.p_know, stability: row.stability, lastMs: toMs(row.last_at), n: row.n_obs, nc: row.n_correct } : null, when.getTime(), P);
    saveState(userId, element.id, st);
    db.run(
      "INSERT INTO learning_events (user_id, element_id, course_id, kind, created_at) VALUES (?, ?, ?, 'complete', ?)",
      userId, element.id, courseId, db.toSqlDate(when),
    );
  });
}

/* ------------------------------ Neyron tarmoq (MLP) ------------------------------ */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, z))));

function initNet(sizes, rand) {
  const layers = [];
  for (let l = 1; l < sizes.length; l++) {
    const nIn = sizes[l - 1]; const nOut = sizes[l];
    const lim = Math.sqrt(6 / (nIn + nOut)); // Glorot (Xavier) initsializatsiyasi
    layers.push({
      W: Array.from({ length: nOut }, () => Array.from({ length: nIn }, () => (rand() * 2 - 1) * lim)),
      b: new Array(nOut).fill(0),
    });
  }
  return { sizes, layers };
}
function forward(net, x) {
  const acts = [x];
  let a = x;
  net.layers.forEach((L, li) => {
    const last = li === net.layers.length - 1;
    a = L.W.map((row, j) => {
      let z = L.b[j];
      for (let i = 0; i < row.length; i++) z += row[i] * a[i];
      return last ? sigmoid(z) : Math.tanh(z);
    });
    acts.push(a);
  });
  return acts;
}
function trainNet(X, y, { hidden = [12, 6], epochs = 400, lr = 0.01, l2 = 1e-3, batch = 32, seed = 42, val = null, patience = 40 } = {}) {
  const rand = rng(seed);
  const net = initNet([X[0].length, ...hidden, 1], rand);
  const m = net.layers.map((L) => ({ W: L.W.map((r) => r.map(() => 0)), b: L.b.map(() => 0) }));
  const v = net.layers.map((L) => ({ W: L.W.map((r) => r.map(() => 0)), b: L.b.map(() => 0) }));
  const b1 = 0.9; const b2 = 0.999; const eps = 1e-8;
  let t = 0;
  const idx = X.map((_, i) => i);
  // Erta to'xtatish (early stopping): validatsiya log-loss eng kichik bo'lgan holat saqlanadi
  let best = null; let bestLoss = Infinity; let bestEpoch = 0;
  const valLoss = () => {
    let l = 0;
    for (let i = 0; i < val.X.length; i++) {
      const q = Math.min(1 - 1e-7, Math.max(1e-7, predictNet(net, val.X[i])));
      l -= val.y[i] ? Math.log(q) : Math.log(1 - q);
    }
    return l / val.X.length;
  };
  for (let ep = 0; ep < epochs; ep++) {
    if (val && ep % 5 === 0) {
      const l = valLoss();
      if (l < bestLoss - 1e-5) { bestLoss = l; bestEpoch = ep; best = JSON.stringify(net.layers); }
      else if (ep - bestEpoch >= patience) break;
    }
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    for (let s = 0; s < idx.length; s += batch) {
      const bIdx = idx.slice(s, s + batch);
      const gW = net.layers.map((L) => ({ W: L.W.map((r) => r.map(() => 0)), b: L.b.map(() => 0) }));
      for (const k of bIdx) {
        const acts = forward(net, X[k]);
        // chiqish qatlami: dL/dz = p − y (sigmoid + BCE)
        let delta = [acts[acts.length - 1][0] - y[k]];
        for (let l = net.layers.length - 1; l >= 0; l--) {
          const aPrev = acts[l];
          for (let j = 0; j < delta.length; j++) {
            gW[l].b[j] += delta[j];
            for (let i = 0; i < aPrev.length; i++) gW[l].W[j][i] += delta[j] * aPrev[i];
          }
          if (l > 0) {
            const nd = new Array(aPrev.length).fill(0);
            for (let i = 0; i < aPrev.length; i++) {
              let sum = 0;
              for (let j = 0; j < delta.length; j++) sum += net.layers[l].W[j][i] * delta[j];
              nd[i] = sum * (1 - aPrev[i] * aPrev[i]); // tanh'
            }
            delta = nd;
          }
        }
      }
      t++;
      const nb = bIdx.length;
      net.layers.forEach((L, l) => {
        const upd = (val, g, mm, vv) => {
          mm = b1 * mm + (1 - b1) * g;
          vv = b2 * vv + (1 - b2) * g * g;
          const mh = mm / (1 - b1 ** t); const vh = vv / (1 - b2 ** t);
          return [val - (lr * mh) / (Math.sqrt(vh) + eps), mm, vv];
        };
        for (let j = 0; j < L.W.length; j++) {
          for (let i = 0; i < L.W[j].length; i++) {
            const g = gW[l].W[j][i] / nb + l2 * L.W[j][i];
            [L.W[j][i], m[l].W[j][i], v[l].W[j][i]] = upd(L.W[j][i], g, m[l].W[j][i], v[l].W[j][i]);
          }
          const gb = gW[l].b[j] / nb;
          [L.b[j], m[l].b[j], v[l].b[j]] = upd(L.b[j], gb, m[l].b[j], v[l].b[j]);
        }
      });
    }
  }
  if (val) {
    if (valLoss() < bestLoss) bestEpoch = epochs;
    else if (best) net.layers = JSON.parse(best);
    net.bestEpoch = bestEpoch;
    net.valLoss = Math.min(bestLoss, valLoss());
  }
  return net;
}
const predictNet = (net, x) => forward(net, x)[net.layers.length][0];

function metrics(p, y) {
  const n = y.length;
  const clip = (q) => Math.min(1 - 1e-7, Math.max(1e-7, q));
  return {
    n,
    accuracy: S.mean(p.map((q, i) => ((q >= 0.5 ? 1 : 0) === y[i] ? 1 : 0))),
    auc: S.auc(p, y),
    logloss: -S.mean(p.map((q, i) => (y[i] ? Math.log(clip(q)) : Math.log(1 - clip(q))))),
    brier: S.mean(p.map((q, i) => (q - y[i]) ** 2)),
  };
}

/* ---------- O'quv to'plamini qayta tiklash: hodisalarni xronologik qayta o'ynash (ma'lumot sizishisiz) ---------- */
function buildDataset() {
  const P = bktParams();
  const events = db.all(
    `SELECT le.*, e.id AS eid FROM learning_events le JOIN elements e ON e.id = le.element_id
     WHERE le.kind IN ('answer', 'complete') ORDER BY le.user_id, le.created_at, le.id`,
  );
  const graphs = new Map();
  const diffs = new Map();
  const getG = (cid) => { if (!graphs.has(cid)) graphs.set(cid, courseGraph(cid)); return graphs.get(cid); };
  const getD = (cid) => { if (!diffs.has(cid)) diffs.set(cid, difficulties(cid)); return diffs.get(cid); };
  const rows = [];
  let cur = null; let state; let ctxByUser; let done;
  for (const ev of events) {
    if (cur !== ev.user_id) { cur = ev.user_id; state = new Map(); ctxByUser = { total: 0, correct: 0, lastMs: null }; done = new Map(); }
    const g = getG(ev.course_id);
    const el = g.byId.get(ev.element_id);
    if (!el) continue;
    const nowMs = toMs(ev.created_at);
    if (ev.kind === 'answer') {
      if (ev.first_attempt) {
        const dset = done.get(ev.course_id) || new Set();
        let frontier = g.els.findIndex((e) => !dset.has(e.id));
        if (frontier < 0) frontier = g.N;
        const x = featuresFor(el, g, state, { ...ctxByUser, frontier }, nowMs, P, getD(ev.course_id), ev.user_id);
        // Bazaviy model: BKT + bilim grafi — mavzu bo'yicha kuzatuv bo'lmasa, tayanch mavzular o'zlashtirishi apriori sifatida
        const own = state.get(el.id);
        const m = own ? effective(own, nowMs, P) : x[0];
        rows.push({ user: ev.user_id, x, y: ev.correct ? 1 : 0, bkt: m * (1 - P.S) + (1 - m) * P.G });
      }
      // Jonli ish bilan aynan bir xil yangilanish: savol darajasidagi natijalar (pattern) seans sifatida qayta o'ynaladi
      const outcomes = ev.pattern ? [...ev.pattern].map((c) => c === '1') : [!!ev.correct];
      state.set(el.id, observeSession(state.get(el.id), outcomes, nowMs, P));
      ctxByUser.total++; if (ev.correct) ctxByUser.correct++;
      if (ev.correct) { const d = done.get(ev.course_id) || new Set(); d.add(el.id); done.set(ev.course_id, d); }
    } else {
      state.set(el.id, learnOnly(state.get(el.id), nowMs, P));
      const d = done.get(ev.course_id) || new Set(); d.add(el.id); done.set(ev.course_id, d);
    }
    ctxByUser.lastMs = nowMs;
  }
  return rows;
}

let activeCache = null;
function activeModel() {
  if (activeCache && activeCache.at > Date.now() - 60000) return activeCache.model;
  const r = db.get('SELECT * FROM neural_models WHERE is_active = 1 ORDER BY id DESC LIMIT 1');
  const model = r ? { id: r.id, created_at: r.created_at, samples: r.samples, ...JSON.parse(r.weights), metrics: JSON.parse(r.metrics) } : null;
  activeCache = { at: Date.now(), model };
  return model;
}
function standardize(x, scaler) {
  return x.map((v, i) => (v - scaler.mean[i]) / (scaler.sd[i] || 1));
}
/** Muvaffaqiyat ehtimoli: o'qitilgan MLP, bo'lmasa BKT bashorati */
function predict(x, mastery) {
  const model = activeModel();
  if (model && model.net) return predictNet(model.net, standardize(x, model.scaler));
  const P = bktParams();
  return mastery * (1 - P.S) + (1 - mastery) * P.G;
}

/** Modelni o'qitish: MLP + logistik regressiya bazasi + BKT bazasi, talabalar bo'yicha 80/20 */
function train({ seed = 42, epochs = 400 } = {}) {
  const rows = buildDataset();
  if (rows.length < 40) return { ok: false, reason: `O'qitish uchun kamida 40 ta kuzatuv kerak (hozir ${rows.length}).`, samples: rows.length };
  const users = [...new Set(rows.map((r) => r.user))].sort((a, b) => a - b);
  const rand = rng(seed + 7);
  const shuffled = users.map((u) => [rand(), u]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const nTest = Math.max(1, Math.round(shuffled.length * 0.2));
  const testUsers = new Set(shuffled.slice(0, nTest));
  const tr = rows.filter((r) => !testUsers.has(r.user));
  const te = rows.filter((r) => testUsers.has(r.user));
  const k = tr[0].x.length;
  const scaler = { mean: [], sd: [] };
  for (let i = 0; i < k; i++) {
    const col = tr.map((r) => r.x[i]);
    scaler.mean.push(S.mean(col));
    scaler.sd.push(S.sd(col) || 1);
  }
  const Xtr = tr.map((r) => standardize(r.x, scaler)); const ytr = tr.map((r) => r.y);
  const Xte = te.map((r) => standardize(r.x, scaler)); const yte = te.map((r) => r.y);
  // O'qitish to'plamidan talabalar bo'yicha 15% — validatsiya (erta to'xtatish uchun)
  // Validatsiya talabalari tasodifiy (seed bilan takrorlanadigan) tanlanadi — ro'yxat boshidagilar emas
  const randV = rng(seed + 13);
  const trUsers = [...new Set(tr.map((r) => r.user))].map((u) => [randV(), u]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const valUsers = new Set(trUsers.slice(0, Math.max(1, Math.round(trUsers.length * 0.15))));
  const fitIdx = tr.map((r, i) => (valUsers.has(r.user) ? -1 : i)).filter((i) => i >= 0);
  const valIdx = tr.map((r, i) => (valUsers.has(r.user) ? i : -1)).filter((i) => i >= 0);
  const val = { X: valIdx.map((i) => Xtr[i]), y: valIdx.map((i) => ytr[i]) };
  const net = trainNet(fitIdx.map((i) => Xtr[i]), fitIdx.map((i) => ytr[i]), { seed, epochs, val });
  const logit = trainNet(fitIdx.map((i) => Xtr[i]), fitIdx.map((i) => ytr[i]), { hidden: [], seed, epochs, val }); // logistik regressiya = yashirin qatlamsiz tarmoq
  const pNet = Xte.map((x) => predictNet(net, x));
  const mNet = metrics(pNet, yte);
  const mLog = metrics(Xte.map((x) => predictNet(logit, x)), yte);
  const mBkt = metrics(te.map((r) => r.bkt), yte);
  const mTrain = metrics(Xtr.map((x) => predictNet(net, x)), ytr);
  // Permutatsion ahamiyat (test to'plamida, 5 marta o'rtacha)
  const importance = FEATURES.map((f, i) => {
    const drops = [];
    for (let rep = 0; rep < 5; rep++) {
      const col = Xte.map((x) => x[i]);
      for (let a = col.length - 1; a > 0; a--) { const b = Math.floor(rand() * (a + 1)); [col[a], col[b]] = [col[b], col[a]]; }
      const p = Xte.map((x, j) => predictNet(net, x.map((v, c) => (c === i ? col[j] : v))));
      drops.push((mNet.auc ?? 0.5) - (S.auc(p, yte) ?? 0.5));
    }
    return { key: f.key, label: f.label, delta: S.mean(drops) };
  });
  // Kalibrlash jadvali (ishonchlilik diagrammasi): 5 ta interval
  const bins = Array.from({ length: 5 }, (_, b) => ({ lo: b / 5, hi: (b + 1) / 5, n: 0, pSum: 0, ySum: 0 }));
  pNet.forEach((p, i) => { const b = bins[Math.min(4, Math.floor(p * 5))]; b.n++; b.pSum += p; b.ySum += yte[i]; });
  const calibration = bins.map((b) => ({ lo: b.lo, hi: b.hi, n: b.n, pred: b.n ? b.pSum / b.n : null, obs: b.n ? b.ySum / b.n : null }));
  // Talabalar bo'yicha 5 qismli kross-validatsiya (barqarorlikni baholash)
  const cv = { mlp: [], logistic: [], bkt: [] };
  const folds = 5;
  for (let f = 0; f < folds; f++) {
    const teU = new Set(shuffled.filter((_, i) => i % folds === f));
    const trR = rows.filter((r) => !teU.has(r.user)); const teR = rows.filter((r) => teU.has(r.user));
    if (!trR.length || !teR.length) continue;
    const sc = { mean: [], sd: [] };
    for (let i = 0; i < k; i++) { const col = trR.map((r) => r.x[i]); sc.mean.push(S.mean(col)); sc.sd.push(S.sd(col) || 1); }
    const tu = [...new Set(trR.map((r) => r.user))];
    const vu = new Set(tu.slice(0, Math.max(1, Math.round(tu.length * 0.15))));
    const fit = trR.filter((r) => !vu.has(r.user)); const vr = trR.filter((r) => vu.has(r.user));
    const opt = { seed: seed + f, epochs, val: { X: vr.map((r) => standardize(r.x, sc)), y: vr.map((r) => r.y) } };
    const nF = trainNet(fit.map((r) => standardize(r.x, sc)), fit.map((r) => r.y), opt);
    const lF = trainNet(fit.map((r) => standardize(r.x, sc)), fit.map((r) => r.y), { ...opt, hidden: [] });
    const yT = teR.map((r) => r.y);
    cv.mlp.push(S.auc(teR.map((r) => predictNet(nF, standardize(r.x, sc))), yT));
    cv.logistic.push(S.auc(teR.map((r) => predictNet(lF, standardize(r.x, sc))), yT));
    cv.bkt.push(S.auc(teR.map((r) => r.bkt), yT));
  }
  const cvSummary = Object.fromEntries(Object.entries(cv).map(([kk, v]) => [kk, { folds: v, mean: S.mean(v), sd: S.sd(v) }]));
  cvSummary.mlpVsLogistic = S.pairedT(cv.logistic, cv.mlp);
  cvSummary.mlpVsBkt = S.pairedT(cv.bkt, cv.mlp);

  const met = {
    cv: cvSummary,
    train: mTrain, test: mNet, logistic: mLog, bkt: mBkt, importance, calibration,
    split: { trainSamples: tr.length, testSamples: te.length, trainStudents: users.length - nTest, testStudents: nTest, positiveRate: S.mean(rows.map((r) => r.y)) },
    architecture: '8 → 12 (tanh) → 6 (tanh) → 1 (sigmoid)', epochs, bestEpoch: net.bestEpoch, valSamples: val.X.length, seed,
  };
  db.tx(() => {
    db.run('UPDATE neural_models SET is_active = 0');
    db.run('INSERT INTO neural_models (samples, weights, metrics, is_active) VALUES (?, ?, ?, 1)', rows.length, JSON.stringify({ net, scaler }), JSON.stringify(met));
  });
  activeCache = null;
  return { ok: true, samples: rows.length, metrics: met };
}

/* ------------------------------ Tavsiyalar ------------------------------ */
const pct = (x) => `${Math.round(x * 100)}%`;
function analyze(userId, courseId, now = new Date()) {
  const P = bktParams();
  const nowMs = now.getTime();
  const g = courseGraph(courseId);
  const state = loadState(userId, courseId);
  const ctx = userContext(userId, courseId, g);
  const diff = difficulties(courseId);
  const nodes = g.els.map((el) => {
    const st = state.get(el.id);
    const M = effective(st, nowMs, P);
    const days = st ? (nowMs - st.lastMs) / DAY : null;
    const x = featuresFor(el, g, state, ctx, nowMs, P, diff, userId);
    const pHat = predict(x, M);
    const pres = (g.pre.get(el.id) || []).map((id) => ({ id, title: g.byId.get(id)?.title, M: effective(state.get(id), nowMs, P) }));
    const completed = ctx.done.has(el.id);
    const status = st && st.p >= MASTERY && M >= MASTERY - 0.1 ? 'mastered' : completed && M < REVIEW_BELOW ? 'review' : completed ? 'learned' : st ? 'learning' : 'new';
    const U = Math.exp(-((pHat - P.pStar) ** 2) / (2 * P_STAR_SIGMA ** 2)) * (1 + BETA * x[3]) * (el.is_essential ? 1 + GAMMA : 1);
    return { ...el, M, pKnow: st ? st.p : P.L0, R: st ? retention(days, st.stability) : null, stability: st ? st.stability : null, days, nObs: st ? st.n : 0, pHat, difficulty: x[3], pres, completed, status, U };
  });
  const frontier = ctx.frontier;
  const recs = [];

  // 1. Qayta o'zlashtirish
  nodes.filter((n) => n.completed && n.M < REVIEW_BELOW)
    .map((n) => ({ n, pr: (1 - n.M) * (n.is_essential ? 1.5 : 1) }))
    .sort((a, b) => b.pr - a.pr).slice(0, 3)
    .forEach(({ n, pr }) => recs.push({
      type: 'review', element: n, priority: pr,
      title: "Qayta o'zlashtirish",
      reason: `Samarali o'zlashtirish M = ${pct(n.M)} < 60%` + (n.R !== null ? ` (eslab qolish R = ${pct(n.R)}, ${Math.round(n.days)} kun oldin, barqarorlik ${n.stability.toFixed(1)} kun)` : ''),
    }));

  // 2. O'tkazib yuborish mumkin (qo'shimcha mavzu, bilim mavjud)
  const skips = nodes.filter((n) => !n.completed && !n.is_essential && n.pHat >= P_SKIP).slice(0, 3);
  const skipIds = new Set(skips.map((n) => n.id));

  // 3. Keyingi qadam: tayanchlari tayyor nomzodlar orasida eng yuqori foydalilik U
  const cand = nodes.filter((n) => !n.completed && !skipIds.has(n.id));
  const ready = cand.filter((n) => n.pres.every((p) => p.M >= 0.5 || ctx.done.has(p.id)));
  const best = [...(ready.length ? ready : cand)].sort((a, b) => b.U - a.U || a.index - b.index)[0];
  if (best) {
    // Muvaffaqiyat ehtimoli past (p̂ < 0.5) — avval eng zaif tayanch mavzu
    const weak = best.pHat < 0.5 && best.pres.length ? [...best.pres].sort((a, b) => a.M - b.M)[0] : null;
    if (weak && weak.M < 0.7) {
      const wn = nodes.find((n) => n.id === weak.id);
      const i = recs.findIndex((r) => r.element.id === weak.id);
      if (i >= 0) recs.splice(i, 1);
      recs.unshift({ type: 'remediate', element: wn, priority: 3,
        title: 'Tayanch mavzuni mustahkamlash',
        reason: `«${best.title}» uchun bashorat p̂ = ${pct(best.pHat)} < 50%; eng zaif tayanch mavzu M = ${pct(weak.M)} — avval uni takrorlang` });
      recs.splice(1, 0, { type: 'next', element: best, priority: 2,
        title: "Keyingi mavzu (tayanch mustahkamlangach)",
        reason: `Foydalilik U = ${best.U.toFixed(2)}, p̂ = ${pct(best.pHat)}, qiyinlik d = ${best.difficulty.toFixed(2)}` });
    } else {
      // Oradagi bajarilmagan mavzular o'tkazib yuborilsa — bu qiyinroq mavzuga to'g'ridan-to'g'ri o'tish
      const jumped = nodes.filter((n) => !n.completed && n.index < best.index);
      recs.unshift(jumped.length
        ? { type: 'advance', element: best, priority: 2.5,
          title: "Qiyinroq mavzuga to'g'ridan-to'g'ri o'tish",
          reason: `${jumped.length} ta oraliq mavzu (${jumped.map((n) => n.index + 1).join(', ')}) o'tkazib yuboriladi: p̂ = ${pct(best.pHat)} yaqin rivojlanish zonasida, qiyinlik d = ${best.difficulty.toFixed(2)}, U = ${best.U.toFixed(2)}` }
        : { type: 'next', element: best, priority: 2,
          title: 'Keyingi tavsiya etilgan mavzu',
          reason: `Eng yuqori pedagogik foydalilik U = ${best.U.toFixed(2)} (p̂ = ${pct(best.pHat)}, qiyinlik d = ${best.difficulty.toFixed(2)})` });
    }
  }

  // 4. Qiyinroq mavzuga to'g'ridan-to'g'ri o'tish (ZPD): navbatdagidan oldinda, p̂ ≥ p* − σ, tayanchlari M ≥ 0.80
  cand.filter((n) => n !== best && n.index > (best ? best.index : frontier) && n.pHat >= P_ADV && n.pres.every((p) => p.M >= REVIEW_BELOW))
    .sort((a, b) => b.U - a.U || b.difficulty - a.difficulty).slice(0, 3)
    .forEach((n) => recs.push({ type: 'advance', element: n, priority: n.U,
      title: "Qiyinroq mavzuga o'tish",
      reason: `p̂ = ${pct(n.pHat)} — yaqin rivojlanish zonasida (p* = ${pct(P.pStar)}), qiyinlik d = ${n.difficulty.toFixed(2)}, foydalilik U = ${n.U.toFixed(2)}; oradagi mavzularni o'tkazib, to'g'ridan-to'g'ri o'tish mumkin — tayanch mavzular o'zlashtirilgan` }));

  skips.forEach((n) => recs.push({ type: 'skip', element: n, priority: n.pHat,
    title: "O'tkazib yuborish mumkin",
    reason: `Qo'shimcha mavzu, bashorat p̂ = ${pct(n.pHat)} ≥ ${pct(P_SKIP)} — yaqin rivojlanish zonasidan yuqori (juda oson), bilim yetarli` }));

  const model = activeModel();
  const mastered = nodes.filter((n) => n.status === 'mastered').length;
  return {
    nodes, recs, frontier,
    summary: {
      mean: S.mean(nodes.map((n) => n.M)), mastered, review: nodes.filter((n) => n.status === 'review').length,
      total: nodes.length, accuracy: (ctx.correct + 1) / (ctx.total + 2), attempts: ctx.total,
    },
    model: model ? { id: model.id, created_at: model.created_at, auc: model.metrics.test.auc, samples: model.samples } : null,
    params: P,
  };
}

/** Guruh/kurs bo'yicha o'zlashtirish matritsasi (o'qituvchi uchun) */
function classMatrix(courseId, userIds, now = new Date()) {
  const P = bktParams();
  const g = courseGraph(courseId);
  const nowMs = now.getTime();
  return {
    elements: g.els,
    rows: userIds.map((u) => {
      const st = loadState(u.id, courseId);
      return { user: u, cells: g.els.map((e) => (st.has(e.id) ? effective(st.get(e.id), nowMs, P) : null)) };
    }),
  };
}

module.exports = {
  FEATURES, bktParams, bktUpdate, retention, effective, observe: (st, c, now, P) => observeSession(st, [!!c], now, P), learnOnly, courseGraph, difficulties,
  resetCache() { activeCache = null; },
  observeQuiz, observeSession, observeComplete, train, activeModel, analyze, classMatrix, buildDataset, trainNet, predictNet, metrics, rng,
  invalidate: () => { activeCache = null; },
};
