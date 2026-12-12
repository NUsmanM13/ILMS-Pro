'use strict';
/**
 * Interaktiv kontent konstruktori: Fan → Dars → Reja → O'quv element (bloklar + test savollari).
 * Admin (barcha fanlar) va o'qituvchi (o'z fanlari) paneli uchun: /admin/builder, /teacher/builder
 * JSON API (X-CSRF-Token sarlavhasi bilan):
 *   GET  /builder/:id/api/tree                       — daraxt
 *   POST /builder/:id/api/module|plan|element         — yaratish
 *   POST /builder/:id/api/rename, /delete, /reorder, /duplicate
 *   GET  /builder/:id/api/element/:eid                — element (bloklar + savollar)
 *   POST /builder/:id/api/element/:eid                — saqlash (savollar to'liq almashtiriladi)
 *   POST /builder/:id/api/upload                      — rasm/video/audio/fayl yuklash
 */
const express = require('express');
const db = require('../db');
const { notFound, toInt, str } = require('../lib/util');
const { uploader, registerUpload } = require('../lib/upload');
const audit = require('../lib/audit');
const C = require('../services/content');
const L = require('../services/learning');

module.exports = function builder(panel) {
  const r = express.Router();
  const base = `/${panel}/builder`;
  const scope = (req) => (panel === 'admin' ? { sql: '1=1', p: [] } : { sql: 'c.owner_id = ?', p: [req.user.id] });
  const loadCourse = (req) => {
    const sc = scope(req);
    return db.get(`SELECT c.* FROM courses c WHERE c.id = ? AND ${sc.sql}`, toInt(req.params.id), ...sc.p);
  };
  const jerr = (res, code, msg) => res.status(code).json({ error: msg });

  /* ---------- Fanlar ro'yxati ---------- */
  r.get('/builder', (req, res) => {
    const sc = scope(req);
    const courses = db.all(
      `SELECT c.*, d.name AS discipline_name,
        (SELECT COUNT(*) FROM modules m WHERE m.course_id = c.id) AS n_modules,
        (SELECT COUNT(*) FROM lesson_plans lp JOIN modules m ON m.id = lp.module_id WHERE m.course_id = c.id) AS n_plans,
        (SELECT COUNT(*) FROM elements e JOIN modules m ON m.id = e.module_id WHERE m.course_id = c.id) AS n_elements,
        (SELECT COUNT(*) FROM element_questions q JOIN elements e ON e.id = q.element_id JOIN modules m ON m.id = e.module_id WHERE m.course_id = c.id) AS n_questions
       FROM courses c LEFT JOIN disciplines d ON d.id = c.discipline_id WHERE ${sc.sql} ORDER BY c.mode, c.title`,
      ...sc.p,
    );
    const disciplines = panel === 'admin'
      ? db.all('SELECT id, name FROM disciplines ORDER BY name')
      : db.all('SELECT DISTINCT d.id, d.name FROM disciplines d JOIN teaching_loads l ON l.discipline_id = d.id WHERE l.teacher_id = ? ORDER BY d.name', req.user.id);
    res.render('builder/index', { pageTitle: 'Kontent konstruktori', base, courses, disciplines, MODES: L.MODES });
  });

  r.post('/builder/new', (req, res) => {
    const title = str(req.body.title, 200).trim();
    const mode = L.isMode(req.body.mode) ? req.body.mode : null;
    if (!title || !mode) {
      req.flash('error', 'Fan nomi va o‘qitish rejimini kiriting.');
      return res.redirect(base);
    }
    let disc = toInt(req.body.discipline_id) || null;
    // O'qituvchi faqat o'zi dars beradigan fanga bog'lay oladi
    if (disc && panel !== 'admin' && !db.get('SELECT 1 FROM teaching_loads WHERE teacher_id = ? AND discipline_id = ?', req.user.id, disc)) disc = null;
    if (disc && !db.get('SELECT 1 FROM disciplines WHERE id = ?', disc)) disc = null;
    const id = db.run(
      'INSERT INTO courses (mode, title, description, level, is_published, discipline_id, owner_id) VALUES (?, ?, ?, ?, 0, ?, ?)',
      mode, title, str(req.body.description, 2000), 'beginner', disc, req.user.id,
    ).lastInsertRowid;
    audit.log(req, 'create', 'courses', id, title);
    req.flash('success', 'Fan yaratildi. Endi darslar, rejalar va o‘quv elementlarini qo‘shing.');
    res.redirect(`${base}/${id}`);
  });

  r.post('/builder/:id/publish', (req, res, next) => {
    const c = loadCourse(req);
    if (!c) return next(notFound());
    db.run('UPDATE courses SET is_published = ? WHERE id = ?', c.is_published ? 0 : 1, c.id);
    req.flash('success', c.is_published ? 'Fan qoralamaga qaytarildi.' : 'Fan e’lon qilindi — talabalar ko‘ra oladi.');
    res.redirect(`${base}/${c.id}`);
  });

  /* ---------- Muharrir sahifasi ---------- */
  r.get('/builder/:id', (req, res, next) => {
    const c = loadCourse(req);
    if (!c) return next(notFound('Fan topilmadi'));
    res.render('builder/editor', {
      pageTitle: `Konstruktor: ${c.title}`, base, course: c, mode: L.MODES[c.mode],
      cfg: JSON.stringify({ base: `${base}/${c.id}`, mode: c.mode, courseId: c.id, blockTypes: C.BLOCK_TYPES, qTypes: C.Q_TYPES }),
    });
  });

  /* ---------- API ---------- */
  const api = express.Router({ mergeParams: true });
  api.use((req, res, next) => {
    const c = loadCourse(req);
    if (!c) return jerr(res, 404, 'Fan topilmadi');
    req.course = c;
    next();
  });
  const ownModule = (req, id) => db.get('SELECT * FROM modules WHERE id = ? AND course_id = ?', toInt(id), req.course.id);
  const ownPlan = (req, id) => db.get('SELECT lp.* FROM lesson_plans lp JOIN modules m ON m.id = lp.module_id WHERE lp.id = ? AND m.course_id = ?', toInt(id), req.course.id);
  const ownElement = (req, id) => db.get('SELECT e.* FROM elements e JOIN modules m ON m.id = e.module_id WHERE e.id = ? AND m.course_id = ?', toInt(id), req.course.id);

  function tree(courseId) {
    const modules = db.all('SELECT id, title, description, sort_order FROM modules WHERE course_id = ? ORDER BY sort_order, id', courseId);
    const plans = db.all('SELECT lp.id, lp.module_id, lp.title, lp.sort_order FROM lesson_plans lp JOIN modules m ON m.id = lp.module_id WHERE m.course_id = ? ORDER BY lp.sort_order, lp.id', courseId);
    const els = db.all(
      `SELECT e.id, e.module_id, e.plan_id, e.title, e.level, e.is_essential, e.sort_order,
        (SELECT COUNT(*) FROM element_questions q WHERE q.element_id = e.id) AS n_questions,
        length(e.blocks) AS blocks_len
       FROM elements e JOIN modules m ON m.id = e.module_id WHERE m.course_id = ? ORDER BY e.level, e.sort_order, e.id`, courseId,
    );
    const pm = new Map(plans.map((p) => [p.id, { ...p, elements: [] }]));
    const mm = new Map(modules.map((m) => [m.id, { ...m, plans: [], loose: [] }]));
    for (const p of pm.values()) if (mm.has(p.module_id)) mm.get(p.module_id).plans.push(p);
    for (const e of els) {
      if (e.plan_id && pm.has(e.plan_id)) pm.get(e.plan_id).elements.push(e);
      else if (mm.has(e.module_id)) mm.get(e.module_id).loose.push(e);
    }
    return [...mm.values()];
  }

  api.get('/tree', (req, res) => res.json({ course: { id: req.course.id, title: req.course.title, mode: req.course.mode, is_published: req.course.is_published }, modules: tree(req.course.id) }));

  const nextOrder = (sql, ...p) => (db.value(sql, ...p) ?? -1) + 1;

  api.post('/module', (req, res) => {
    const title = str(req.body.title, 300).trim() || 'Yangi dars';
    const id = db.run('INSERT INTO modules (course_id, title, sort_order) VALUES (?, ?, ?)', req.course.id, title,
      nextOrder('SELECT MAX(sort_order) FROM modules WHERE course_id = ?', req.course.id)).lastInsertRowid;
    if (req.course.mode === 'adaptive' && req.body.levels !== false) {
      // Adaptiv dars: uch daraja avtomatik yaratiladi
      ['Oddiy', "O'rtacha", 'Murakkab'].forEach((n, i) => db.run(
        "INSERT INTO elements (module_id, title, content, is_essential, duration_min, sort_order, level, blocks) VALUES (?, ?, '', 1, 15, ?, ?, '[]')",
        id, `${n} daraja: ${title}`, i + 1, i + 1,
      ));
    }
    res.json({ ok: true, id });
  });

  api.post('/plan', (req, res) => {
    const m = ownModule(req, req.body.module_id);
    if (!m) return jerr(res, 404, 'Dars topilmadi');
    const id = db.run('INSERT INTO lesson_plans (module_id, title, sort_order) VALUES (?, ?, ?)', m.id, str(req.body.title, 300).trim() || 'Yangi reja',
      nextOrder('SELECT MAX(sort_order) FROM lesson_plans WHERE module_id = ?', m.id)).lastInsertRowid;
    res.json({ ok: true, id });
  });

  api.post('/element', (req, res) => {
    const m = ownModule(req, req.body.module_id);
    if (!m) return jerr(res, 404, 'Dars topilmadi');
    const plan = req.body.plan_id ? ownPlan(req, req.body.plan_id) : null;
    if (req.body.plan_id && !plan) return jerr(res, 404, 'Reja topilmadi');
    const level = [1, 2, 3].includes(+req.body.level) ? +req.body.level : 0;
    const id = db.run(
      "INSERT INTO elements (module_id, plan_id, title, content, is_essential, duration_min, sort_order, level, blocks) VALUES (?, ?, ?, '', ?, 10, ?, ?, '[]')",
      m.id, plan ? plan.id : null, str(req.body.title, 300).trim() || 'Yangi o‘quv element', req.course.mode === 'neural' ? 1 : 1,
      nextOrder('SELECT MAX(sort_order) FROM elements WHERE module_id = ? AND IFNULL(plan_id, 0) = ?', m.id, plan ? plan.id : 0), level,
    ).lastInsertRowid;
    res.json({ ok: true, id });
  });

  api.post('/rename', (req, res) => {
    const title = str(req.body.title, 300).trim();
    if (!title) return jerr(res, 400, 'Nom bo‘sh bo‘lmasin');
    const { kind, id } = req.body;
    if (kind === 'module' && ownModule(req, id)) db.run('UPDATE modules SET title = ? WHERE id = ?', title, toInt(id));
    else if (kind === 'plan' && ownPlan(req, id)) db.run('UPDATE lesson_plans SET title = ? WHERE id = ?', title, toInt(id));
    else if (kind === 'element' && ownElement(req, id)) db.run('UPDATE elements SET title = ? WHERE id = ?', title, toInt(id));
    else return jerr(res, 404, 'Topilmadi');
    res.json({ ok: true });
  });

  api.post('/delete', (req, res) => {
    const { kind, id } = req.body;
    if (kind === 'module' && ownModule(req, id)) db.run('DELETE FROM modules WHERE id = ?', toInt(id));
    else if (kind === 'plan' && ownPlan(req, id)) {
      // Reja o'chirilsa, uning elementlari ham o'chadi
      db.tx(() => { db.run('DELETE FROM elements WHERE plan_id = ?', toInt(id)); db.run('DELETE FROM lesson_plans WHERE id = ?', toInt(id)); });
    } else if (kind === 'element' && ownElement(req, id)) db.run('DELETE FROM elements WHERE id = ?', toInt(id));
    else return jerr(res, 404, 'Topilmadi');
    audit.log(req, 'delete', kind === 'module' ? 'modules' : kind === 'plan' ? 'lesson_plans' : 'elements', toInt(id), 'konstruktor');
    res.json({ ok: true });
  });

  /** Tartib: { kind, items: [{ id, module_id?, plan_id? }] } — sudrab tashlashdan keyin yangi tartib */
  api.post('/reorder', (req, res) => {
    const { kind } = req.body;
    const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 2000) : [];
    let bad = false;
    try { db.tx(() => {
      items.forEach((it, i) => {
        if (kind === 'module') {
          if (!ownModule(req, it.id)) { bad = true; return; }
          db.run('UPDATE modules SET sort_order = ? WHERE id = ?', i, toInt(it.id));
        } else if (kind === 'plan') {
          const m = ownModule(req, it.module_id);
          if (!ownPlan(req, it.id) || !m) { bad = true; return; }
          db.run('UPDATE lesson_plans SET sort_order = ?, module_id = ? WHERE id = ?', i, m.id, toInt(it.id));
          db.run('UPDATE elements SET module_id = ? WHERE plan_id = ?', m.id, toInt(it.id));
        } else if (kind === 'element') {
          const m = ownModule(req, it.module_id);
          const p = it.plan_id ? ownPlan(req, it.plan_id) : null;
          if (!ownElement(req, it.id) || !m || (it.plan_id && (!p || p.module_id !== m.id))) { bad = true; return; }
          db.run('UPDATE elements SET sort_order = ?, module_id = ?, plan_id = ? WHERE id = ?', i, m.id, p ? p.id : null, toInt(it.id));
        } else bad = true;
      });
      if (bad) throw new Error('reorder');
    }); } catch (e) {
      if (!bad) throw e;
    }
    if (bad) return jerr(res, 400, 'Noto‘g‘ri tartib');
    res.json({ ok: true });
  });

  api.post('/duplicate', (req, res) => {
    const e = ownElement(req, req.body.id);
    if (!e) return jerr(res, 404, 'Topilmadi');
    const id = db.tx(() => {
      const nid = db.run(
        'INSERT INTO elements (module_id, plan_id, title, content, video_url, is_essential, duration_min, sort_order, level, blocks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        e.module_id, e.plan_id, `${e.title} (nusxa)`, e.content, e.video_url, e.is_essential, e.duration_min, e.sort_order + 1, e.level, e.blocks,
      ).lastInsertRowid;
      db.run('INSERT INTO element_files (element_id, file_id) SELECT ?, file_id FROM element_files WHERE element_id = ?', nid, e.id);
      for (const q of db.all('SELECT * FROM element_questions WHERE element_id = ? ORDER BY sort_order, id', e.id)) {
        db.run('INSERT INTO element_questions (element_id, text, option1, option2, option3, option4, correct_option, explanation, qtype, data, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          nid, q.text, q.option1, q.option2, q.option3, q.option4, q.correct_option, q.explanation, q.qtype, q.data, q.sort_order);
      }
      return nid;
    });
    res.json({ ok: true, id });
  });

  api.get('/element/:eid', (req, res) => {
    const e = ownElement(req, req.params.eid);
    if (!e) return jerr(res, 404, 'Topilmadi');
    const questions = db.all('SELECT * FROM element_questions WHERE element_id = ? ORDER BY sort_order, id', e.id).map(C.normQuestion);
    let blocks = C.parseBlocks(e.blocks);
    // Eski HTML kontent — bir martalik konvertatsiya uchun paragraf sifatida taklif qilinadi
    const legacy = !blocks.length && e.content ? e.content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
    if (legacy) blocks = [{ type: 'paragraph', text: legacy }];
    if (!blocks.length && e.video_url) blocks = [{ type: 'video', url: e.video_url, caption: '' }];
    res.json({
      element: { id: e.id, title: e.title, is_essential: e.is_essential, level: e.level, duration_min: e.duration_min, module_id: e.module_id, plan_id: e.plan_id },
      blocks, questions: questions.map((q) => ({ qtype: q.qtype, text: q.text, data: q.data, explanation: q.explanation })),
      preview: `/learn/${req.course.mode}/element/${e.id}`,
    });
  });

  api.post('/element/:eid', (req, res) => {
    const e = ownElement(req, req.params.eid);
    if (!e) return jerr(res, 404, 'Topilmadi');
    const b = req.body || {};
    const title = str(b.title, 300).trim();
    if (!title) return jerr(res, 400, 'Element nomini kiriting');
    const blocks = C.cleanBlocks(b.blocks);
    const qs = [];
    const errors = [];
    (Array.isArray(b.questions) ? b.questions.slice(0, 100) : []).forEach((raw, i) => {
      const out = C.cleanQuestion(raw);
      if (out.error) errors.push(`${i + 1}-savol: ${out.error}`);
      else qs.push(out.q);
    });
    if (errors.length) return jerr(res, 400, errors.join('; '));
    const level = req.course.mode === 'adaptive' && [1, 2, 3].includes(+b.level) ? +b.level : e.level;
    // Faqat o'zi yuklagan yoki shu elementga avvaldan biriktirilgan fayllarga havola qilish mumkin (begona faylni «o'g'irlash»ning oldi olinadi)
    const linked = new Set(db.all('SELECT file_id FROM element_files WHERE element_id = ?', e.id).map((x) => x.file_id));
    for (const bl of blocks) {
      if (!bl.file_id) continue;
      const up = db.get('SELECT owner_id FROM uploads WHERE id = ?', bl.file_id);
      if (!up || !(up.owner_id === req.user.id || linked.has(bl.file_id) || req.user.isSuper)) bl.file_id = null;
    }
    db.tx(() => {
      db.run(
        "UPDATE elements SET title = ?, blocks = ?, is_essential = ?, level = ?, duration_min = ?, content = CASE WHEN ? THEN '' ELSE content END, video_url = CASE WHEN ? THEN '' ELSE video_url END WHERE id = ?",
        title, JSON.stringify(blocks), b.is_essential ? 1 : 0, level, Math.max(1, Math.min(600, toInt(b.duration_min) || 10)),
        blocks.length ? 1 : 0, blocks.length ? 1 : 0, e.id,
      );
      db.run('DELETE FROM element_files WHERE element_id = ?', e.id);
      for (const fid of C.fileIds(blocks)) db.run('INSERT OR IGNORE INTO element_files (element_id, file_id) VALUES (?, ?)', e.id, fid);
      db.run('DELETE FROM element_questions WHERE element_id = ?', e.id);
      qs.forEach((q, i) => {
        const f = C.dbFields(q);
        db.run('INSERT INTO element_questions (element_id, text, option1, option2, option3, option4, correct_option, explanation, qtype, data, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          e.id, f.text, f.option1, f.option2, f.option3, f.option4, f.correct_option, f.explanation, f.qtype, f.data, i);
      });
    });
    audit.log(req, 'update', 'elements', e.id, `konstruktor: ${blocks.length} blok, ${qs.length} savol`);
    res.json({ ok: true, blocks: blocks.length, questions: qs.length, saved_at: new Date().toISOString() });
  });

  api.post('/upload', (req, res) => {
    uploader().single('file')(req, res, (err) => {
      if (err) return jerr(res, 400, err.code === 'LIMIT_FILE_SIZE' ? 'Fayl hajmi juda katta' : err.message);
      if (!req.file) return jerr(res, 400, 'Fayl tanlanmagan');
      const id = registerUpload(req.file, req.user.id, 'auth');
      res.json({ ok: true, id, url: `/files/${id}?inline=1`, name: req.file.originalname, mime: req.file.mimetype });
    });
  });

  r.use('/builder/:id/api', api);
  return r;
};
