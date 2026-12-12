'use strict';
/**
 * Ilmiy-tahliliy modullar (admin va o'qituvchi paneli):
 *   /neuro              — Neyrotarmoq modeli: metrikalar, qayta o'qitish, belgilar ahamiyati, guruh o'zlashtirish xaritasi
 *   /neuro/graph/:id    — kurs bilim grafi (tayanch mavzular) tahriri
 *   /irt                — test banklari IRT kalibrlash, savol parametrlari, test axborot funksiyasi
 *   /experiments        — pedagogik tajriba-sinov: guruhlar, ballar, statistik tahlil, hisobot
 */
const express = require('express');
const fs = require('fs');
const db = require('../db');
const { notFound, toInt, str } = require('../lib/util');
const { handleUpload } = require('../lib/upload');
const { readTable, sendXlsx } = require('../lib/xlsx');
const audit = require('../lib/audit');
const neuro = require('../services/neuro');
const irt = require('../services/irt');
const X = require('../services/experiment');
const S = require('../lib/statistics');

const nameSql = (a = 'u') => `COALESCE(NULLIF(${a}.full_name, ''), ${a}.username)`;
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

module.exports = function science(panel) {
  const r = express.Router();
  const base = `/${panel}`;
  const courseScope = (req) => (panel === 'admin' ? { sql: '1=1', p: [] } : { sql: 'c.owner_id = ?', p: [req.user.id] });
  const subjectScope = (req) => (panel === 'admin' ? { sql: '1=1', p: [] } : { sql: 's.owner_id = ?', p: [req.user.id] });

  /* ============================ NEYROTARMOQ ============================ */
  r.get('/neuro', (req, res) => {
    const sc = courseScope(req);
    const courses = db.all(`SELECT c.id, c.title, c.mode FROM courses c WHERE ${sc.sql} ORDER BY c.mode = 'neural' DESC, c.title`, ...sc.p);
    const courseId = toInt(req.query.course) || (courses.find((c) => c.mode === 'neural') || courses[0] || {}).id || null;
    const model = neuro.activeModel();
    const history = db.all('SELECT id, created_at, samples, metrics, is_active FROM neural_models ORDER BY id DESC LIMIT 10')
      .map((m) => ({ ...m, metrics: JSON.parse(m.metrics) }));
    const stats = db.get(
      `SELECT COUNT(*) AS events, COUNT(DISTINCT user_id) AS students, IFNULL(SUM(kind = 'answer' AND first_attempt = 1), 0) AS samples
       FROM learning_events`,
    );
    let matrix = null;
    let groups = [];
    let groupId = toInt(req.query.group) || 0;
    if (courseId && courses.some((c) => c.id === courseId)) {
      groups = db.all(
        `SELECT DISTINCT g.id, g.name FROM knowledge_state k JOIN users u ON u.id = k.user_id JOIN groups g ON g.id = u.group_id
         JOIN elements e ON e.id = k.element_id JOIN modules m ON m.id = e.module_id WHERE m.course_id = ? ORDER BY g.name`,
        courseId,
      );
      const users = db.all(
        `SELECT DISTINCT u.id, ${nameSql()} AS name FROM knowledge_state k JOIN users u ON u.id = k.user_id
         JOIN elements e ON e.id = k.element_id JOIN modules m ON m.id = e.module_id
         WHERE m.course_id = ? AND (? = 0 OR u.group_id = ?) ORDER BY name LIMIT 60`,
        courseId, groupId, groupId,
      );
      matrix = neuro.classMatrix(courseId, users);
      matrix.colMean = matrix.elements.map((_, j) => {
        const v = matrix.rows.map((row) => row.cells[j]).filter((x) => x !== null);
        return v.length ? S.mean(v) : null;
      });
    }
    const jobs = require('../workers/jobs');
    const job = (req.query.job && jobs.get(toInt(req.query.job))) || jobs.running('neuro.train') || null;
    res.render('science/neuro', {
      pageTitle: 'Neyrotarmoq modeli', base, panel, courses, courseId, model, history, stats, matrix, groups, groupId, job,
      FEATURES: neuro.FEATURES, params: neuro.bktParams(),
    });
  });

  // O'qitish fon vazifasi sifatida (Worker Thread) — server bloklanmaydi; holat sahifada avtomatik yangilanadi
  r.post('/neuro/train', (req, res) => {
    const jobs = require('../workers/jobs');
    const j = jobs.start('neuro.train', { seed: toInt(req.body.seed) || 42 }, req.user.id, (status, out) => {
      if (status === 'done' && out && out.ok) neuro.resetCache && neuro.resetCache();
    });
    audit.log(req, 'neuro.train', 'jobs', j.id, j.already ? 'allaqachon bajarilmoqda' : 'boshlandi');
    req.flash('info', j.already ? "Model allaqachon o'qitilmoqda — natija tayyor bo'lgach shu sahifada ko'rinadi." : "Model o'qitish fon rejimida boshlandi. Sahifa natija tayyor bo'lgach yangilanadi.");
    res.redirect(`${base}/neuro?job=${j.id}`);
  });
  r.get('/neuro/job/:id.json', (req, res) => {
    const j = require('../workers/jobs').get(toInt(req.params.id));
    if (!j || j.kind !== 'neuro.train') return res.status(404).json({ error: 'Topilmadi' });
    res.json({ id: j.id, status: j.status, result: j.result, error: j.error });
  });

  r.get('/neuro/student/:uid/:cid', (req, res, next) => {
    const sc = courseScope(req);
    const course = db.get(`SELECT c.* FROM courses c WHERE c.id = ? AND ${sc.sql}`, toInt(req.params.cid), ...sc.p);
    const student = db.get(`SELECT u.id, ${nameSql()} AS name, g.name AS group_name FROM users u LEFT JOIN groups g ON g.id = u.group_id WHERE u.id = ? AND u.role = 'student'`, toInt(req.params.uid));
    if (!course || !student) return next(notFound());
    const analysis = neuro.analyze(student.id, course.id);
    res.render('science/neuro-student', { pageTitle: `${student.name}: bilim modeli`, base, course, student, analysis });
  });

  r.get('/neuro/graph/:id', (req, res, next) => {
    const sc = courseScope(req);
    const course = db.get(`SELECT c.* FROM courses c WHERE c.id = ? AND ${sc.sql}`, toInt(req.params.id), ...sc.p);
    if (!course) return next(notFound('Kurs topilmadi'));
    const g = neuro.courseGraph(course.id);
    const explicit = new Set(db.all(
      `SELECT element_id || ':' || prereq_id AS k FROM element_prereqs WHERE element_id IN (SELECT e.id FROM elements e JOIN modules m ON m.id = e.module_id WHERE m.course_id = ?)`,
      course.id,
    ).map((x) => x.k));
    res.render('science/graph', { pageTitle: `Bilim grafi: ${course.title}`, base, course, g, explicit });
  });

  r.post('/neuro/graph/:id', (req, res, next) => {
    const sc = courseScope(req);
    const course = db.get(`SELECT c.* FROM courses c WHERE c.id = ? AND ${sc.sql}`, toInt(req.params.id), ...sc.p);
    if (!course) return next(notFound('Kurs topilmadi'));
    const g = neuro.courseGraph(course.id);
    let n = 0;
    db.tx(() => {
      for (const el of g.els) {
        db.run('DELETE FROM element_prereqs WHERE element_id = ?', el.id);
        let v = req.body[`pre_${el.id}`];
        if (v === undefined) continue;
        if (!Array.isArray(v)) v = [v];
        for (const pid of [...new Set(v.map(toInt))]) {
          const p = g.byId.get(pid);
          if (!p || p.index >= el.index) continue; // faqat oldingi mavzular (sikl bo'lmasligi uchun)
          db.run('INSERT INTO element_prereqs (element_id, prereq_id) VALUES (?, ?)', el.id, pid);
          n++;
        }
      }
    });
    audit.log(req, 'neuro.graph', 'courses', course.id, `${n} ta bog'lanish`);
    req.flash('success', `Bilim grafi saqlandi: ${n} ta tayanch bog'lanish.`);
    res.redirect(`${base}/neuro/graph/${course.id}`);
  });

  /* ============================ IRT ============================ */
  r.get('/irt', (req, res) => {
    const sc = subjectScope(req);
    const subjects = db.all(
      `SELECT s.id, s.name, COUNT(q.id) AS items, IFNULL(SUM(q.irt_b IS NOT NULL), 0) AS calibrated
       FROM subjects s LEFT JOIN questions q ON q.subject_id = s.id WHERE ${sc.sql} GROUP BY s.id ORDER BY s.name`,
      ...sc.p,
    );
    const subjectId = toInt(req.query.subject) || (subjects[0] || {}).id || null;
    let items = [];
    let tif = null;
    let sessions = null;
    if (subjectId && subjects.some((s) => s.id === subjectId)) {
      items = db.all(
        `SELECT q.id, q.text, q.level, q.irt_a, q.irt_b, q.irt_n, q.irt_calibrated_at,
                (SELECT COUNT(*) FROM exam_answers a JOIN exam_sessions s ON s.id = a.session_id WHERE a.question_id = q.id AND s.is_finished = 1 AND a.answered_at IS NOT NULL) AS n,
                (SELECT AVG(a.is_correct) FROM exam_answers a JOIN exam_sessions s ON s.id = a.session_id WHERE a.question_id = q.id AND s.is_finished = 1 AND a.answered_at IS NOT NULL) AS p
         FROM questions q WHERE q.subject_id = ? ORDER BY COALESCE(q.irt_b, q.level - 4), q.id`,
        subjectId,
      ).map((q) => ({ ...q, ...irt.params(q) }));
      // Test axborot funksiyasi I(θ) = Σ a²P(1−P) va o'lchov xatosi SE(θ) = 1/√I(θ)
      const grid = Array.from({ length: 61 }, (_, k) => -3 + k * 0.1);
      tif = grid.map((t) => {
        const I = S.sum(items.map((q) => irt.info(t, q.a, q.b)));
        return { t, I, se: I > 0 ? 1 / Math.sqrt(I) : null };
      });
      sessions = db.get(
        `SELECT COUNT(*) AS n, AVG(theta) AS theta, AVG(theta_se) AS se, AVG(total_questions) AS len
         FROM exam_sessions WHERE subject_id = ? AND exam_type = 'adaptive' AND is_finished = 1 AND theta IS NOT NULL`,
        subjectId,
      );
    }
    res.render('science/irt', { pageTitle: 'IRT kalibrlash', base, subjects, subjectId, items, tif, sessions });
  });

  r.post('/irt/calibrate', (req, res) => {
    const sc = subjectScope(req);
    const sid = toInt(req.body.subject_id);
    if (!db.get(`SELECT s.id FROM subjects s WHERE s.id = ? AND ${sc.sql}`, sid, ...sc.p)) {
      req.flash('error', 'Fan topilmadi.');
      return res.redirect(`${base}/irt`);
    }
    const out = irt.calibrate(sid);
    audit.log(req, 'irt.calibrate', 'subjects', sid, `${out.calibrated} savol`);
    if (out.calibrated) req.flash('success', `${out.calibrated} ta savol kalibrlandi (${out.persons} ta imtihon sessiyasi asosida: PROX + EAP–MLE iteratsiyalari).`);
    else req.flash('warning', `Kalibrlash uchun har bir savolga kamida ${out.minN} ta javob kerak. Hozircha yetarli ma'lumot yo'q.`);
    res.redirect(`${base}/irt?subject=${sid}`);
  });

  /* ============================ TAJRIBA-SINOV ============================ */
  const expScope = (req) => (panel === 'admin' ? { sql: '1=1', p: [] } : { sql: 'e.owner_id = ?', p: [req.user.id] });
  const loadOwn = (req) => {
    const sc = expScope(req);
    const id = toInt(req.params.id);
    if (!db.get(`SELECT e.id FROM experiments e WHERE e.id = ? AND ${sc.sql}`, id, ...sc.p)) return null;
    return X.load(id);
  };
  const formData = (req) => ({
    disciplines: panel === 'admin'
      ? db.all('SELECT id, name FROM disciplines ORDER BY name')
      : db.all('SELECT DISTINCT d.id, d.name FROM disciplines d JOIN teaching_loads l ON l.discipline_id = d.id WHERE l.teacher_id = ? ORDER BY d.name', req.user.id),
    subjects: panel === 'admin' ? db.all('SELECT id, name FROM subjects ORDER BY name') : db.all('SELECT id, name FROM subjects WHERE owner_id = ? ORDER BY name', req.user.id),
    groups: panel === 'admin'
      ? db.all('SELECT id, name FROM groups ORDER BY name')
      : db.all('SELECT DISTINCT g.id, g.name FROM groups g JOIN teaching_loads l ON l.group_id = g.id WHERE l.teacher_id = ? ORDER BY g.name', req.user.id),
  });

  r.get('/experiments', (req, res) => {
    const sc = expScope(req);
    const items = db.all(
      `SELECT e.*, ${nameSql()} AS owner_name,
        (SELECT GROUP_CONCAT(COALESCE(g.name, eg.label), ', ') FROM experiment_groups eg LEFT JOIN groups g ON g.id = eg.group_id WHERE eg.experiment_id = e.id AND eg.role = 'experimental') AS eg_names,
        (SELECT GROUP_CONCAT(COALESCE(g.name, eg.label), ', ') FROM experiment_groups eg LEFT JOIN groups g ON g.id = eg.group_id WHERE eg.experiment_id = e.id AND eg.role = 'control') AS cg_names,
        (SELECT COUNT(*) FROM experiment_scores s WHERE s.experiment_id = e.id) AS n_scores
       FROM experiments e LEFT JOIN users u ON u.id = e.owner_id WHERE ${sc.sql} ORDER BY e.id DESC`,
      ...sc.p,
    );
    res.render('science/experiments', { pageTitle: 'Pedagogik tajriba-sinov', base, items, STAGES: X.STAGES });
  });

  r.get('/experiments/new', (req, res) => {
    res.render('science/experiment-form', { pageTitle: 'Yangi tajriba-sinov', base, e: { alpha: 0.05, max_score: 100, stage: 'planned', groups: [] }, ...formData(req), STAGES: X.STAGES, errors: {} });
  });

  function readForm(req, fd) {
    const b = req.body || {};
    const e = {
      title: str(b.title, 300), hypothesis: str(b.hypothesis, 4000), method: str(b.method, 4000),
      discipline_id: toInt(b.discipline_id) || null, subject_id: toInt(b.subject_id) || null,
      max_score: parseFloat(String(b.max_score || '').replace(',', '.')), alpha: parseFloat(String(b.alpha || '').replace(',', '.')),
      stage: X.STAGES[b.stage] ? b.stage : 'planned', start_date: isDate(b.start_date) ? b.start_date : null, end_date: isDate(b.end_date) ? b.end_date : null,
    };
    const toArr = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]).map(toInt).filter(Boolean);
    const eg = toArr(b.eg_groups); const cg = toArr(b.cg_groups);
    const errors = {};
    if (!e.title) errors.title = 'Mavzuni kiriting';
    if (!(e.max_score > 0 && e.max_score <= 1000)) errors.max_score = '1–1000 oralig\'ida';
    if (![0.01, 0.05, 0.1].includes(e.alpha)) errors.alpha = '0,01; 0,05 yoki 0,10';
    if (!eg.length) errors.eg_groups = 'Kamida bitta tajriba guruhi';
    if (!cg.length) errors.cg_groups = 'Kamida bitta nazorat guruhi';
    if (eg.some((x) => cg.includes(x))) errors.cg_groups = 'Bir guruh ikkala tomonda bo\'lishi mumkin emas';
    const allowed = new Set(fd.groups.map((g) => g.id));
    if ([...eg, ...cg].some((x) => !allowed.has(x))) errors.eg_groups = 'Ruxsat etilmagan guruh';
    if (e.discipline_id && !fd.disciplines.some((d) => d.id === e.discipline_id)) e.discipline_id = null;
    if (e.subject_id && !fd.subjects.some((d) => d.id === e.subject_id)) e.subject_id = null;
    return { e, eg, cg, errors };
  }

  r.post('/experiments/new', (req, res) => {
    const fd = formData(req);
    const { e, eg, cg, errors } = readForm(req, fd);
    if (Object.keys(errors).length) {
      e.groups = [...eg.map((id) => ({ group_id: id, role: 'experimental' })), ...cg.map((id) => ({ group_id: id, role: 'control' }))];
      return res.status(400).render('science/experiment-form', { pageTitle: 'Yangi tajriba-sinov', base, e, ...fd, STAGES: X.STAGES, errors });
    }
    const id = db.tx(() => {
      const ins = db.run(
        `INSERT INTO experiments (title, hypothesis, method, discipline_id, subject_id, max_score, alpha, stage, start_date, end_date, owner_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        e.title, e.hypothesis, e.method, e.discipline_id, e.subject_id, e.max_score, e.alpha, e.stage, e.start_date, e.end_date, req.user.id,
      ).lastInsertRowid;
      for (const g of eg) db.run("INSERT INTO experiment_groups (experiment_id, group_id, role) VALUES (?, ?, 'experimental')", ins, g);
      for (const g of cg) db.run("INSERT INTO experiment_groups (experiment_id, group_id, role) VALUES (?, ?, 'control')", ins, g);
      return ins;
    });
    audit.log(req, 'create', 'experiments', id, e.title);
    req.flash('success', 'Tajriba-sinov yaratildi. Endi aniqlovchi bosqich ballarini kiriting.');
    res.redirect(`${base}/experiments/${id}`);
  });

  r.get('/experiments/:id/edit', (req, res, next) => {
    const e = loadOwn(req);
    if (!e) return next(notFound('Tajriba topilmadi'));
    res.render('science/experiment-form', { pageTitle: 'Tajribani tahrirlash', base, e, ...formData(req), STAGES: X.STAGES, errors: {} });
  });

  r.post('/experiments/:id/edit', (req, res, next) => {
    const old = loadOwn(req);
    if (!old) return next(notFound('Tajriba topilmadi'));
    const fd = formData(req);
    // Mavjud guruhlarni (boshqa o'qituvchi guruhlari bo'lsa ham) saqlashga ruxsat
    for (const g of old.groups) if (g.group_id && !fd.groups.some((x) => x.id === g.group_id)) fd.groups.push({ id: g.group_id, name: g.group_name });
    const { e, eg, cg, errors } = readForm(req, fd);
    if (Object.keys(errors).length) {
      e.id = old.id;
      e.groups = [...eg.map((id) => ({ group_id: id, role: 'experimental' })), ...cg.map((id) => ({ group_id: id, role: 'control' }))];
      return res.status(400).render('science/experiment-form', { pageTitle: 'Tajribani tahrirlash', base, e, ...fd, STAGES: X.STAGES, errors });
    }
    db.tx(() => {
      db.run(
        `UPDATE experiments SET title = ?, hypothesis = ?, method = ?, discipline_id = ?, subject_id = ?, max_score = ?, alpha = ?, stage = ?, start_date = ?, end_date = ? WHERE id = ?`,
        e.title, e.hypothesis, e.method, e.discipline_id, e.subject_id, e.max_score, e.alpha, e.stage, e.start_date, e.end_date, old.id,
      );
      const want = new Map([...eg.map((g) => [g, 'experimental']), ...cg.map((g) => [g, 'control'])]);
      for (const g of old.groups) {
        if (!g.group_id || !want.has(g.group_id)) db.run('DELETE FROM experiment_groups WHERE id = ?', g.id);
        else { if (want.get(g.group_id) !== g.role) db.run('UPDATE experiment_groups SET role = ? WHERE id = ?', want.get(g.group_id), g.id); want.delete(g.group_id); }
      }
      for (const [g, role] of want) db.run('INSERT INTO experiment_groups (experiment_id, group_id, role) VALUES (?, ?, ?)', old.id, g, role);
    });
    audit.log(req, 'update', 'experiments', old.id, e.title);
    req.flash('success', 'Saqlandi.');
    res.redirect(`${base}/experiments/${old.id}`);
  });

  r.post('/experiments/:id/delete', (req, res, next) => {
    const e = loadOwn(req);
    if (!e) return next(notFound());
    db.run('DELETE FROM experiments WHERE id = ?', e.id);
    audit.log(req, 'delete', 'experiments', e.id, e.title);
    req.flash('success', "Tajriba o'chirildi.");
    res.redirect(`${base}/experiments`);
  });

  /** Ishtirokchilar jadvali: guruh talabalari + kiritilgan ballar */
  function roster(e) {
    const codes = new Map();
    const rows = [];
    for (const g of e.groups) {
      const students = g.group_id
        ? db.all(`SELECT u.id, ${nameSql()} AS name FROM users u WHERE u.group_id = ? AND u.role = 'student' AND u.is_active = 1 AND IFNULL(u.status, 'active') = 'active' ORDER BY name`, g.group_id)
        : [];
      students.forEach((s, i) => {
        const code = `${g.role === 'experimental' ? 'T' : 'N'}${g.id}-${String(i + 1).padStart(2, '0')}`;
        codes.set(s.id, code);
        rows.push({ eg: g, student: s, code });
      });
    }
    const sc = new Map(e.scores.map((s) => [`${s.code}|${s.stage}`, s]));
    // Ro'yxatda yo'q, lekin ball kiritilgan (import qilingan yoki chiqib ketgan) ishtirokchilar
    const known = new Set(rows.map((x) => x.code));
    for (const s of e.scores) {
      if (known.has(s.code)) continue;
      known.add(s.code);
      rows.push({ eg: e.groups.find((g) => g.id === s.exp_group_id), student: null, code: s.code });
    }
    for (const row of rows) { row.pre = sc.get(`${row.code}|pre`)?.score ?? null; row.post = sc.get(`${row.code}|post`)?.score ?? null; }
    return rows;
  }

  r.get('/experiments/:id', (req, res, next) => {
    const e = loadOwn(req);
    if (!e) return next(notFound('Tajriba topilmadi'));
    const rows = roster(e);
    const a = X.analyze(e);
    res.render('science/experiment', { pageTitle: e.title, base, e, rows, a, X, S, STAGES: X.STAGES, print: req.query.print === '1' });
  });

  /** Ballarni qo'lda kiritish */
  r.post('/experiments/:id/scores', (req, res, next) => {
    const e = loadOwn(req);
    if (!e) return next(notFound());
    const rows = roster(e);
    let saved = 0; let bad = 0;
    db.tx(() => {
      for (const row of rows) {
        if (!row.eg) continue;
        for (const st of ['pre', 'post']) {
          const raw = req.body[`${st}_${row.code}`];
          if (raw === undefined) continue;
          const v = String(raw).trim().replace(',', '.');
          if (v === '') { db.run('DELETE FROM experiment_scores WHERE experiment_id = ? AND code = ? AND stage = ?', e.id, row.code, st); continue; }
          const n = Number(v);
          if (!Number.isFinite(n) || n < 0 || n > e.max_score) { bad++; continue; }
          db.run(
            `INSERT INTO experiment_scores (experiment_id, exp_group_id, student_id, code, stage, score) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(experiment_id, code, stage) DO UPDATE SET score = excluded.score, exp_group_id = excluded.exp_group_id`,
            e.id, row.eg.id, row.student ? row.student.id : null, row.code, st, Math.round(n * 100) / 100,
          );
          saved++;
        }
      }
    });
    if (bad) req.flash('warning', `${bad} ta qiymat 0–${e.max_score} oralig'ida emas — saqlanmadi.`);
    req.flash('success', `${saved} ta ball saqlandi.`);
    res.redirect(`${base}/experiments/${e.id}#scores`);
  });

  /** Avtomatik to'ldirish: test markazi natijalari yoki qaydnoma (JN+ON+YN) */
  r.post('/experiments/:id/autofill', (req, res, next) => {
    const e = loadOwn(req);
    if (!e) return next(notFound());
    const stage = req.body.stage === 'post' ? 'post' : 'pre';
    const source = req.body.source === 'gradebook' ? 'gradebook' : 'tests';
    const from = isDate(req.body.from) ? req.body.from : '0000-01-01';
    const to = isDate(req.body.to) ? req.body.to : '9999-12-31';
    const rows = roster(e).filter((x) => x.student && x.eg);
    let n = 0;
    db.tx(() => {
      for (const row of rows) {
        let v = null;
        if (source === 'tests') {
          if (!e.subject_id) break;
          const s = db.get(
            `SELECT score FROM exam_sessions WHERE user_id = ? AND subject_id = ? AND is_finished = 1 AND date(finished_at) BETWEEN ? AND ?
             ORDER BY finished_at ${stage === 'pre' ? 'ASC' : 'DESC'} LIMIT 1`,
            row.student.id, e.subject_id, from, to,
          );
          if (s) v = (s.score / 100) * e.max_score;
        } else {
          if (!e.discipline_id) break;
          const g = db.get(
            `SELECT IFNULL(jn, 0) + IFNULL(on_ball, 0) + IFNULL(on2, 0) + IFNULL(yn, 0) AS total FROM grades
             WHERE student_id = ? AND discipline_id = ? ORDER BY semester_id DESC LIMIT 1`,
            row.student.id, e.discipline_id,
          );
          if (g) v = (g.total / 100) * e.max_score;
        }
        if (v === null) continue;
        db.run(
          `INSERT INTO experiment_scores (experiment_id, exp_group_id, student_id, code, stage, score) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(experiment_id, code, stage) DO UPDATE SET score = excluded.score`,
          e.id, row.eg.id, row.student.id, row.code, stage, Math.round(v * 100) / 100,
        );
        n++;
      }
    });
    if ((source === 'tests' && !e.subject_id) || (source === 'gradebook' && !e.discipline_id)) {
      req.flash('warning', source === 'tests' ? "Avval tajribaga test bankini (fan) biriktiring." : 'Avval tajribaga fanni biriktiring.');
    } else req.flash(n ? 'success' : 'info', n ? `${n} ta ball avtomatik to'ldirildi (${stage === 'pre' ? 'aniqlovchi' : 'nazorat'} bosqich).` : "Tanlangan davrda natijalar topilmadi.");
    res.redirect(`${base}/experiments/${e.id}#scores`);
  });

  /** Excel import: Kod | Rol (T/N) | Oldin | Keyin */
  r.post('/experiments/:id/import', handleUpload('file', { tables: true }), (req, res, next) => {
    const e = loadOwn(req);
    if (!e) return next(notFound());
    if (!req.file) { req.flash('error', 'Excel (.xlsx) yoki CSV faylni tanlang.'); return res.redirect(`${base}/experiments/${e.id}#scores`); }
    let rows = [];
    try { rows = readTable(fs.readFileSync(req.file.path), req.file.originalname); } catch (err) { req.flash('error', `Faylni o'qib bo'lmadi: ${err.message}`); }
    fs.unlink(req.file.path, () => {});
    const head = (rows[0] || []).map((h) => String(h).toLowerCase().replace(/[^a-zа-яёўқғҳ0-9]/g, ''));
    const col = (keys) => head.findIndex((h) => keys.some((k) => h.includes(k)));
    const c = { code: col(['kod', 'code', 'id']), role: col(['rol', 'guruh', 'role', 'group']), pre: col(['oldin', 'pre', 'aniqlov', 'boshl']), post: col(['keyin', 'post', 'nazorat', 'yakun']) };
    if (c.code < 0 || c.role < 0 || (c.pre < 0 && c.post < 0)) {
      req.flash('error', "Sarlavhada «Kod», «Rol» (T — tajriba, N — nazorat) va «Oldin»/«Keyin» ustunlari bo'lishi kerak.");
      return res.redirect(`${base}/experiments/${e.id}#scores`);
    }
    const egByRole = { experimental: e.groups.find((g) => g.role === 'experimental'), control: e.groups.find((g) => g.role === 'control') };
    let n = 0; const errs = [];
    db.tx(() => {
      rows.slice(1).forEach((row, i) => {
        const code = String(row[c.code] ?? '').trim().slice(0, 40);
        if (!code) return;
        const rr = String(row[c.role] ?? '').trim().toLowerCase();
        const role = /^(t|tg|e|eg|taj|exp)/.test(rr) ? 'experimental' : /^(n|ng|c|cg|naz|con)/.test(rr) ? 'control' : null;
        if (!role || !egByRole[role]) { errs.push(`${i + 2}-qator: rol noma'lum`); return; }
        for (const st of ['pre', 'post']) {
          if (c[st] < 0) continue;
          const v = String(row[c[st]] ?? '').trim().replace(',', '.');
          if (v === '') continue;
          const num = Number(v);
          if (!Number.isFinite(num) || num < 0 || num > e.max_score) { errs.push(`${i + 2}-qator: ${v} noto'g'ri ball`); continue; }
          db.run(
            `INSERT INTO experiment_scores (experiment_id, exp_group_id, code, stage, score) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(experiment_id, code, stage) DO UPDATE SET score = excluded.score, exp_group_id = excluded.exp_group_id`,
            e.id, egByRole[role].id, code, st, num,
          );
          n++;
        }
      });
    });
    req.flash(n ? 'success' : 'warning', `${n} ta ball import qilindi.${errs.length ? ` Xatolar: ${errs.slice(0, 5).join('; ')}` : ''}`);
    res.redirect(`${base}/experiments/${e.id}#scores`);
  });

  /** Hisobot: anonimlashtirilgan ma'lumotlar + statistik jadval (Excel) */
  r.get('/experiments/:id/export', (req, res, next) => {
    const e = loadOwn(req);
    if (!e) return next(notFound());
    const a = X.analyze(e);
    const rows = roster(e).filter((x) => x.pre !== null || x.post !== null);
    const f = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '' : Math.round(x * 1000) / 1000);
    const desc = (label, d) => [label, d.n, f(d.mean), f(d.sd), f(d.median), f(d.min), f(d.max), f(d.skew), f(d.kurt)];
    const cmpRows = (label, c) => (c ? [
      [label],
      ['Uelch t', f(c.welch.t), 'ν', f(c.welch.df), 'p', f(c.welch.p)],
      ['Mann–Uitni U', f(c.mw.U), 'z', f(c.mw.z), 'p', f(c.mw.p)],
      ['Cohen d', f(c.d), '95% IO', `${f(c.ci.lo)} … ${f(c.ci.hi)}`, 'Hedges g', f(c.g)],
      ['Levene W', f(c.lev.W), 'p', f(c.lev.p)],
      ...(c.chi ? [['Pirson χ²', f(c.chi.chi2), 'df', c.chi.df, 'p', f(c.chi.p)]] : []),
      ['Quvvat 1−β', f(c.power)],
      [],
    ] : [[label, "ma'lumot yetarli emas"], []]);
    sendXlsx(res, `tajriba-${e.id}.xlsx`, [
      {
        name: "Ma'lumotlar",
        rows: [['Kod', 'Guruh', 'Rol', `Oldin (max ${e.max_score})`, `Keyin (max ${e.max_score})`, "O'sish"],
          ...rows.map((x) => [x.code, x.eg?.group_name || x.eg?.label || '', x.eg?.role === 'experimental' ? 'TG' : 'NG', x.pre ?? '', x.post ?? '', x.pre !== null && x.post !== null ? Math.round((x.post - x.pre) * 100) / 100 : ''])],
        widths: [12, 14, 6, 14, 14, 10],
      },
      {
        name: 'Statistika',
        rows: [
          [e.title], [`Ahamiyatlilik darajasi α = ${e.alpha}; ballar 100 ballik shkalaga keltirilgan`], [],
          ['Guruh / bosqich', 'n', 'X̄', 's', 'Me', 'min', 'max', 'Asimmetriya', 'Ekstsess'],
          desc('TG — oldin', a.groups.experimental.pre), desc('TG — keyin', a.groups.experimental.post),
          desc('NG — oldin', a.groups.control.pre), desc('NG — keyin', a.groups.control.post), [],
          ['Darajalar', ...X.LEVELS.map((l) => l.label)],
          ['TG — oldin', ...a.groups.experimental.preLevels], ['TG — keyin', ...a.groups.experimental.postLevels],
          ['NG — oldin', ...a.groups.control.preLevels], ['NG — keyin', ...a.groups.control.postLevels], [],
          ...cmpRows('Aniqlovchi bosqich (TG vs NG)', a.stages.pre),
          ...cmpRows('Nazorat bosqichi (TG vs NG)', a.stages.post),
          ...cmpRows("O'sishlar (TG vs NG)", a.gain),
          ['Juft t (TG oldin→keyin)', f(a.groups.experimental.paired?.t), 'p', f(a.groups.experimental.paired?.p)],
          ['Juft t (NG oldin→keyin)', f(a.groups.control.paired?.t), 'p', f(a.groups.control.paired?.p)],
          ['Hake ⟨g⟩ TG', f(a.groups.experimental.hake), 'NG', f(a.groups.control.hake)],
          ['Samaradorlik koeffitsienti η', f(a.eta), 'η*', f(a.etaRel)], [],
          ['Xulosalar'], ...a.conclusions.map((c) => [c.text]),
        ],
        widths: [34, 10, 10, 10, 10, 10, 10, 12, 10],
      },
    ]);
  });

  return r;
};
