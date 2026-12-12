'use strict';
/**
 * Demo ma'lumotlar — ilmiy-tahliliy modullar (4.2):
 *  • IOM-23 (tajriba) va IOM-24 (nazorat) guruhlari — «Informatika o'qitish metodikasi», 2-kurs, 24 tadan talaba;
 *  • Neyrotarmoq kurslari bo'yicha o'quv tarixi (learning_events, knowledge_state, progress) —
 *    talabalar yashirin qobiliyati θ va mavzular qiyinligi asosidagi generativ model bilan sintez qilingan;
 *  • bilim grafi (element_prereqs), MLP modelini o'qitish;
 *  • test banklari uchun javoblar (2PL modeldan), IRT kalibrlash va adaptiv (CAT) sessiyalar;
 *  • pedagogik tajriba-sinov (TG = PP-23, NG = PP-24), aniqlovchi va nazorat bosqichlari.
 * DIQQAT: bu ma'lumotlar SINTETIK — tizim imkoniyatlarini namoyish qilish uchun. Dissertatsiya uchun real tajriba
 * ma'lumotlari to'planishi kerak.
 */
module.exports = function seedScience(c) {
  const { db, semId, D, T, student, demo, quality, subjectIds, dir1, hash, today } = c;
  const neuro = require('../src/services/neuro');
  const L = require('../src/services/learning');
  const irt = require('../src/services/irt');
  const exam = require('../src/services/exam');

  // Alohida deterministik generator (asosiy seed ketma-ketligini buzmaslik uchun)
  const rand = neuro.rng(4242);
  const gauss = () => { let u = 0; let v = 0; while (!u) u = rand(); while (!v) v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const sig = (z) => 1 / (1 + Math.exp(-z));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const DAY = 86400000;
  const now = Date.now();
  const sqlAt = (ms) => db.toSqlDate(new Date(ms));

  /* ---------------- 1. Kogorta: PP-23 va PP-24 ---------------- */
  const FIRST_M = ['Azizbek', 'Bobur', 'Doniyor', 'Eldor', 'Farrux', 'Ibrohim', 'Javohir', 'Kamron', 'Mirjalol', 'Nodirbek', 'Otabek', 'Rustam', 'Sherzod', 'Temur', 'Ulugbek', 'Xurshid', 'Yusuf', 'Zafar'];
  const FIRST_F = ['Barno', 'Dildora', 'Feruza', 'Gulnoza', 'Hilola', 'Iroda', 'Kamola', 'Laylo', 'Madina', 'Nargiza', 'Oydin', 'Parizod', 'Robiya', 'Sevara', 'Shahnoza', 'Umida', 'Xolida', 'Zarina'];
  const LAST = ['Abdullayev', 'Ahmedov', 'Boboyev', 'Davletov', 'Ergashev', 'Fayzullayev', 'Gaybullayev', 'Hamroyev', 'Ismoilov', 'Jurayev', 'Kadirov', 'Latipov', 'Mamatov', 'Nazarov', 'Olimov', 'Qodirov', 'Rahimov', 'Sobirov', 'Tursunov', 'Usmonov', 'Xoliqov', 'Yoqubov', "Zokirov", 'Mirzayev'];
  const g23 = db.run('INSERT INTO groups (direction_id, name, course_year, language, curator_id) VALUES (?, ?, 2, ?, ?)', dir1, 'IOM-23', 'uz', T.karimov).lastInsertRowid;
  const g24 = db.run('INSERT INTO groups (direction_id, name, course_year, language, curator_id) VALUES (?, ?, 2, ?, ?)', dir1, 'IOM-24', 'uz', T.aliyev).lastInsertRowid;
  for (const gid of [g23, g24]) {
    db.run("INSERT INTO teaching_loads (semester_id, discipline_id, group_id, teacher_id, lesson_type, hours) VALUES (?, ?, ?, ?, 'lecture', 30)", semId, D[0], gid, T.karimov);
  }
  const ability = new Map();
  let code = 3412300500;
  const usedNames = new Set();
  const cohort = { [g23]: [], [g24]: [] };
  for (const gid of [g23, g24]) {
    for (let i = 0; i < 24; i++) {
      const female = rand() < 0.62; // pedagogika yo'nalishida qizlar ulushi yuqori
      let full; let uname;
      do {
        const first = (female ? FIRST_F : FIRST_M)[Math.floor(rand() * 18)];
        let last = LAST[Math.floor(rand() * LAST.length)];
        if (female) last = last.replace(/ov$/, 'ova').replace(/yev$/, 'yeva').replace(/ev$/, 'eva');
        full = `${first} ${last}`;
        uname = `${first.toLowerCase()}.${last.toLowerCase().replace(/[^a-z]/g, '')}`;
      } while (usedNames.has(uname));
      usedNames.add(uname);
      const id = db.run(
        `INSERT INTO users (username, full_name, email, role, password_hash, created_at, group_id, student_code, gender, enroll_year, funding)
         VALUES (?, ?, ?, 'student', ?, ?, ?, ?, ?, ?, ?)`,
        uname, full, `${uname.replace(/\./g, '_')}@ilms.uz`, hash, sqlAt(now - 400 * DAY), gid, String(++code), female ? 'f' : 'm',
        new Date().getFullYear() - 1, rand() < 0.3 ? 'grant' : 'contract',
      ).lastInsertRowid;
      ability.set(id, gauss());
      cohort[gid].push(id);
    }
  }
  // Mavjud demo talabalar uchun θ — sifat ko'rsatkichidan
  for (const id of [student, ...demo]) ability.set(id, id === student ? 1.3 : ((quality.get(id) ?? 0.6) - 0.62) * 5);

  /* ---------------- 2. Bilim grafi (neyrotarmoq kurslari) ---------------- */
  const neuralCourses = db.all("SELECT id FROM courses WHERE mode = 'neural' ORDER BY id").map((r) => r.id);
  const adaptiveCourses = db.all("SELECT id FROM courses WHERE mode = 'adaptive' ORDER BY id").map((r) => r.id);
  for (const cid of neuralCourses) {
    const els = neuro.courseGraph(cid).els;
    let lastEss = null; let prevEss = null;
    els.forEach((e, i) => {
      if (lastEss) db.run('INSERT OR IGNORE INTO element_prereqs (element_id, prereq_id) VALUES (?, ?)', e.id, lastEss);
      if (i >= 4 && i % 3 === 1 && prevEss && prevEss !== lastEss) db.run('INSERT OR IGNORE INTO element_prereqs (element_id, prereq_id) VALUES (?, ?)', e.id, prevEss);
      if (e.is_essential) { prevEss = lastEss; lastEss = e.id; }
    });
  }

  /* ---------------- 3. O'quv tarixi simulyatsiyasi ---------------- */
  // Haqiqiy (yashirin) dunyo modeli: P(to'g'ri) = σ(1.3·θ − bₑ + 2.4·(K̄_pre − 0.5) + 0.4)
  const qByEl = new Map();
  for (const r of db.all('SELECT element_id, COUNT(*) AS n FROM element_questions GROUP BY element_id')) qByEl.set(r.element_id, r.n);
  const trueB = new Map();
  const upsertProgress = (uid, eid, ms, passed, score = null) => {
    db.run(
      `INSERT INTO progress (user_id, element_id, completed, attempts, completed_at, updated_at, score, last_score) VALUES (?, ?, ?, 1, ?, ?, ?, ?)
       ON CONFLICT(user_id, element_id) DO UPDATE SET attempts = progress.attempts + 1,
         completed = MAX(progress.completed, excluded.completed),
         score = CASE WHEN excluded.score IS NULL THEN progress.score ELSE MAX(IFNULL(progress.score, 0), excluded.score) END, last_score = excluded.last_score,
         completed_at = COALESCE(progress.completed_at, excluded.completed_at), updated_at = excluded.updated_at`,
      uid, eid, passed ? 1 : 0, passed ? sqlAt(ms) : null, sqlAt(ms), score, score,
    );
  };
  function simulate(uid, cid, opts = {}) {
    const g = neuro.courseGraph(cid);
    for (const e of g.els) if (!trueB.has(e.id)) trueB.set(e.id, -1.1 + 2.2 * (e.index / Math.max(1, g.N - 1)) + gauss() * 0.35 - (e.is_essential ? 0 : 0.3));
    const th = ability.get(uid) ?? 0;
    const K = new Map(); // haqiqiy bilim va oxirgi mashq vaqti
    const know = (id, t) => { const k = K.get(id); if (!k) return 0.1; return 0.1 + (k.v - 0.1) * Math.exp(-(t - k.t) / DAY / k.s); };
    let t = opts.startMs ?? now - (35 + Math.floor(rand() * 45)) * DAY;
    const reach = opts.reach ?? clamp(Math.round(22 + 8 * th + gauss() * 5), 6, Math.min(45, g.N));
    const mode = db.value('SELECT mode FROM courses WHERE id = ?', cid);
    const pass = L.passMark(mode);
    let done = 0;
    const learned = [];
    for (const e of g.els) {
      if (done >= reach || t > now - 3600000) break;
      // Kuchli talabalar ba'zi qo'shimcha (0) elementlarni o'tkazib yuboradi
      if (mode === 'neural' && !e.is_essential && th > 0.6 && rand() < 0.45) continue;
      const nq = qByEl.get(e.id) || 0;
      let ok = false;
      for (let attempt = 0; attempt < 6; attempt++) {
        const pre = (g.pre.get(e.id) || []).map((p) => know(p, t));
        const kPre = pre.length ? pre.reduce((a, b) => a + b, 0) / pre.length : 0.5;
        const p = sig(1.3 * th - trueB.get(e.id) + 2.4 * (kPre - 0.5) + 0.9 + attempt * 0.9);
        const when = new Date(t);
        if (nq) {
          const results = Array.from({ length: nq }, (_, i) => ({ id: i, correct: rand() < (i ? Math.min(0.97, p + 0.1) : p) }));
          const score = results.filter((r) => r.correct).length / nq;
          const passed = score + 1e-9 >= pass;
          neuro.observeQuiz(uid, { id: e.id }, cid, results, attempt === 0, when, passed);
          upsertProgress(uid, e.id, t, passed, score);
          const k = K.get(e.id) || { v: 0.1, t, s: 4 };
          K.set(e.id, passed ? { v: 0.95, t, s: k.s * 1.8 } : { v: Math.min(0.9, k.v + 0.3), t, s: Math.max(3, k.s * 0.7) });
          t += (0.2 + rand() * 1.2) * 3600000;
          if (passed) { learned.push({ e, t }); ok = true; break; }
          t += rand() < 0.5 ? DAY * (0.5 + rand() * 2) : 3600000;
        } else {
          neuro.observeComplete(uid, { id: e.id }, cid, when);
          upsertProgress(uid, e.id, t, true, null);
          K.set(e.id, { v: 0.8, t, s: 4 });
          ok = true;
          break;
        }
      }
      // Majburiy element o'zlashtirilmasa — keyingi elementlar yopiq (talaba to'xtaydi)
      if (!ok && (mode !== 'neural' || e.is_essential)) break;
      done++;
      t += rand() < 0.6 ? (0.3 + rand() * 0.6) * DAY : (1 + rand() * 5) * DAY;
    }
    // Oraliqli takrorlash: bir qism talabalar o'rganilgan mavzular testini keyinroq qayta yechadi
    const pReview = opts.review ?? 0.15 + 0.35 * sig(th);
    for (const { e, t: t0 } of learned) {
      let tr = t0;
      for (let rep = 0; rep < 3 && rand() < pReview; rep++) {
        tr += (2 + rand() * 12) * DAY;
        if (tr > now - 3600000) break;
        const nq = qByEl.get(e.id) || 0;
        if (!nq) break;
        const k = K.get(e.id);
        const pr = sig(1.3 * th - trueB.get(e.id) + 2.4 * ((k ? know(e.id, tr) : 0.1) - 0.5) + 1.2);
        const results = Array.from({ length: nq }, (_, i) => ({ id: i, correct: rand() < pr }));
        neuro.observeQuiz(uid, { id: e.id }, cid, results, false, new Date(tr), results.filter((r) => r.correct).length / nq >= L.passMark('neural'));
        upsertProgress(uid, e.id, tr, true, results.filter((r) => r.correct).length / nq);
        const ok = results.every((r) => r.correct);
        K.set(e.id, ok ? { v: 0.97, t: tr, s: (k ? k.s : 4) * 1.8 } : { v: 0.8, t: tr, s: Math.max(3, (k ? k.s : 4) * 0.7) });
      }
    }
  }
  // Neyrotarmoq kurslaridagi eski (hodisasiz) progressni tozalab, barcha talabalar uchun simulyatsiya
  const allStudents = db.all("SELECT id FROM users WHERE role = 'student'").map((r) => r.id);
  for (const cid of neuralCourses) {
    db.run('DELETE FROM progress WHERE element_id IN (SELECT e.id FROM elements e JOIN modules m ON m.id = e.module_id WHERE m.course_id = ?)', cid);
  }
  for (const uid of allStudents) {
    if (uid === student) continue;
    for (const cid of neuralCourses) simulate(uid, cid);
  }
  // Kogorta talabalari adaptiv kurslarni ham o'qigan (bu kurslarda boshqa progress yo'q)
  for (const gid of [g23, g24]) for (const uid of cohort[gid]) for (const cid of adaptiveCourses) simulate(uid, cid);
  // Usman: 1-kursni 40 kun oldin boshlagan (unutish → takrorlash tavsiyasi), 2-kursda 3 ta mavzu
  simulate(student, neuralCourses[0], { startMs: now - 80 * DAY, reach: 16, review: 0.25 });

  /* ---------------- 4. Test banklari: 2PL javoblar, kalibrlash, CAT ---------------- */
  const cohortAll = [...cohort[g23], ...cohort[g24]];
  for (const sid of subjectIds.slice(0, 2)) {
    const qs = db.all('SELECT id, level, correct_option FROM questions WHERE subject_id = ?', sid)
      .map((q) => ({ ...q, b: irt.LEVEL_B[q.level] - 0.6 + gauss() * 0.45, a: 0.9 + rand() * 1.2 }));
    for (let k = 0; k < 64; k++) {
      const uid = cohortAll[k % cohortAll.length];
      const th = ability.get(uid) + gauss() * 0.2;
      const pick = [...qs].sort(() => rand() - 0.5).slice(0, 20);
      const start = now - (20 + Math.floor(rand() * 40)) * DAY;
      const sess = db.run(
        `INSERT INTO exam_sessions (user_id, subject_id, exam_type, planned_questions, current_level, started_at, time_limit_min) VALUES (?, ?, 'simple', 20, 3, ?, 0)`,
        uid, sid, sqlAt(start),
      ).lastInsertRowid;
      pick.forEach((q, i) => {
        const ok = rand() < sig(q.a * (th - q.b));
        const sel = ok ? q.correct_option : (q.correct_option % 4) + 1;
        db.run(
          'INSERT INTO exam_answers (session_id, position, question_id, level, coefficient, selected_option, is_correct, answered_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?)',
          sess, i + 1, q.id, q.level, sel, ok ? 1 : 0, sqlAt(start + (i + 1) * 40000),
        );
      });
      exam.finish(db.get('SELECT * FROM exam_sessions WHERE id = ?', sess));
      db.run('UPDATE exam_sessions SET finished_at = ? WHERE id = ?', sqlAt(start + 21 * 40000), sess);
    }
    irt.calibrate(sid);
    // Adaptiv (CAT) sessiyalar — haqiqiy algoritm orqali
    const truth = new Map(qs.map((q) => [q.id, q]));
    for (const uid of [...cohort[g23].slice(0, 6), ...cohort[g24].slice(0, 6)]) {
      const subj = db.get('SELECT * FROM subjects WHERE id = ?', sid);
      const { id } = exam.start(uid, subj, 'adaptive');
      const th = ability.get(uid);
      for (let guard = 0; guard < 40; guard++) {
        const s = db.get('SELECT * FROM exam_sessions WHERE id = ?', id);
        const cur = exam.current(s);
        if (!cur) break;
        const q = truth.get(cur.question.id);
        const ok = rand() < sig(q.a * (th - q.b));
        const r = exam.answer(s, cur.position, ok ? cur.question.correct_option : (cur.question.correct_option % 4) + 1);
        if (r.finished) break;
      }
      const t0 = now - (2 + Math.floor(rand() * 15)) * DAY;
      db.run('UPDATE exam_sessions SET started_at = ?, finished_at = ? WHERE id = ?', sqlAt(t0), sqlAt(t0 + 9 * 60000), id);
    }
  }

  /* ---------------- 5. Pedagogik tajriba-sinov ---------------- */
  const expId = db.run(
    `INSERT INTO experiments (title, hypothesis, method, discipline_id, subject_id, max_score, alpha, stage, start_date, end_date, owner_id, created_at)
     VALUES (?, ?, ?, ?, ?, 100, 0.05, 'done', ?, ?, ?, ?)`,
    "Innovatsion yondashuv (neyrotarmoq asosidagi individual ta'lim traektoriyasi) orqali bo'lajak informatika o'qituvchilarining kasbiy kompetentsiyalarini rivojlantirish",
    "Agar talabalar o'quv jarayonida BKT, unutish modeli va neyron tarmoq bashoratiga asoslangan individual tavsiyalar (qiyinroq mavzuga o'tish, qayta o'zlashtirish, tayanch mavzuni mustahkamlash) bilan ishlasa, bo'lajak informatika o'qituvchilarining kasbiy kompetentsiyalari (kognitiv va faoliyat komponentlari) an'anaviy chiziqli kurs bilan o'qigan talabalarnikiga nisbatan statistik ahamiyatli darajada yuqori bo'ladi.",
    "Tajriba guruhi (IOM-23) «Ta'lim nazariyasi» fanini «Neyrotarmoq» rejimida (majburiy elementlar, bilim modeli va neyron tarmoq tavsiyalari) individual traektoriya bo'yicha o'rgandi; nazorat guruhi (IOM-24) xuddi shu mazmunni an'anaviy chiziqli tartibda o'rgandi. Aniqlovchi va nazorat kesimlari — kasbiy kompetentsiya testi (100 ball).",
    D[0], subjectIds[0], db.toSqlDate(new Date(now - 70 * DAY)).slice(0, 10), db.toSqlDate(new Date(now - 5 * DAY)).slice(0, 10), T.karimov, sqlAt(now - 72 * DAY),
  ).lastInsertRowid;
  // Tajriba ballari uchun alohida generator (simulyatsiyadagi vaqtga bog'liq tasodifiy chaqiruvlardan mustaqil)
  const xr = neuro.rng(1987);
  const xg = () => { let u = 0; while (!u) u = xr(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * xr()); };
  const egId = db.run("INSERT INTO experiment_groups (experiment_id, group_id, role) VALUES (?, ?, 'experimental')", expId, g23).lastInsertRowid;
  const cgId = db.run("INSERT INTO experiment_groups (experiment_id, group_id, role) VALUES (?, ?, 'control')", expId, g24).lastInsertRowid;
  for (const [gid, egid, role] of [[g23, egId, 'experimental'], [g24, cgId, 'control']]) {
    // Kodlar ro'yxat sahifasidagi tartibga mos (ism bo'yicha)
    const roster = db.all("SELECT id FROM users WHERE group_id = ? AND role = 'student' ORDER BY COALESCE(NULLIF(full_name, ''), username)", gid);
    roster.forEach((u, i) => {
      const th = ability.get(u.id);
      const pre = clamp(Math.round(60 + 9 * th + xg() * 6), 20, 98);
      const gain = role === 'experimental' ? 17 + xg() * 6 : 6 + xg() * 6;
      const post = clamp(Math.round(pre + gain), 20, 100);
      const codeS = `${role === 'experimental' ? 'T' : 'N'}${egid}-${String(i + 1).padStart(2, '0')}`;
      db.run('INSERT INTO experiment_scores (experiment_id, exp_group_id, student_id, code, stage, score) VALUES (?, ?, ?, ?, ?, ?)', expId, egid, u.id, codeS, 'pre', pre);
      db.run('INSERT INTO experiment_scores (experiment_id, exp_group_id, student_id, code, stage, score) VALUES (?, ?, ?, ?, ?, ?)', expId, egid, u.id, codeS, 'post', post);
      // Qaydnoma (joriy semestr, 1-fan) — avtomatik to'ldirish uchun mos ballar
      db.run('INSERT OR IGNORE INTO grades (semester_id, discipline_id, student_id, jn, on_ball, yn, updated_by) VALUES (?, ?, ?, ?, ?, NULL, ?)',
        semId, D[0], u.id, Math.round(post * 0.3), Math.round(post * 0.2), T.karimov);
    });
  }

  /* ---------------- 6. Neyron tarmoqni o'qitish ---------------- */
  const out = neuro.train({ seed: 42 });
  if (out.ok) console.log(`[seed] Neyrotarmoq: ${out.samples} kuzatuv, test AUC = ${out.metrics.test.auc.toFixed(3)} (logistik ${out.metrics.logistic.auc.toFixed(3)}, BKT ${out.metrics.bkt.auc.toFixed(3)})`);
  else console.log(`[seed] Neyrotarmoq o'qitilmadi: ${out.reason}`);
  void today;
};
