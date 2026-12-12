'use strict';
/**
 * Admin va o'qituvchi panellari uchun umumiy marshrutlar.
 * panel = 'admin' | 'teacher'. O'qituvchi faqat o'ziga tegishli yozuvlar bilan ishlaydi.
 */
const express = require('express');
const db = require('../db');
const { ah, notFound, forbidden, toInt, str, paginate, clamp } = require('../lib/util');
const { handleUpload, discardTemp } = require('../lib/upload');
const { byKey, groupsFor } = require('../admin/resources');
const crud = require('../admin/crud');
const { notify } = require('../services/notify');
const { MODES } = require('../services/learning');
const { utcToLocalInput } = require('../lib/format');
const { sendXlsx } = require('../lib/xlsx');
const uni = require('../services/university');
const audit = require('../lib/audit');

module.exports = function panelRouter(panel) {
  const router = express.Router();
  const base = `/${panel}`;
  const ctxOf = (req) => ({ panel, user: req.user });

  router.use((req, res, next) => {
    res.locals.base = base;
    res.locals.crudBase = `${base}/r`;
    res.locals.panelGroups = groupsFor(panel);
    next();
  });

  /* ================= Baholash markazi (topshiriqlar) ================= */
  const ownAssign = (req) => (panel === 'teacher' ? { sql: 'a.created_by = ?', params: [req.user.id] } : { sql: '1=1', params: [] });

  router.get('/grading', (req, res) => {
    const status = ['pending', 'graded', 'all'].includes(req.query.status) ? req.query.status : 'pending';
    const assignment = toInt(req.query.assignment);
    const own = ownAssign(req);
    const where = [own.sql];
    const params = [...own.params];
    if (status === 'pending') where.push('s.is_graded = 0');
    if (status === 'graded') where.push('s.is_graded = 1');
    if (assignment) {
      where.push('s.assignment_id = ?');
      params.push(assignment);
    }
    const w = `WHERE ${where.join(' AND ')}`;
    const total = db.value(`SELECT COUNT(*) FROM submissions s JOIN assignments a ON a.id = s.assignment_id ${w}`, ...params);
    const pg = paginate(total, req.query.page, 12);
    const items = db.all(
      `SELECT s.*, a.title, a.deadline, a.task_type, u.full_name, u.username, u.group_name, up.original_name, up.size, up.sha256,
              (SELECT GROUP_CONCAT(COALESCE(NULLIF(u2.full_name, ''), u2.username), ', ') FROM submissions s2 JOIN uploads up2 ON up2.id = s2.file_id
               JOIN users u2 ON u2.id = s2.user_id
               WHERE s2.assignment_id = s.assignment_id AND s2.id != s.id AND up2.sha256 != '' AND up2.sha256 = up.sha256) AS duplicates
       FROM submissions s JOIN assignments a ON a.id = s.assignment_id JOIN users u ON u.id = s.user_id
       LEFT JOIN uploads up ON up.id = s.file_id ${w}
       ORDER BY s.is_graded, s.submitted_at ASC LIMIT ? OFFSET ?`,
      ...params, pg.perPage, pg.offset,
    );
    const assignments = db.all(`SELECT a.id, a.title FROM assignments a WHERE ${own.sql} ORDER BY a.id DESC`, ...own.params);
    // Antiplagiat: bir topshiriq javoblari orasidagi matn o'xshashligi
    const A = require('../services/academic');
    const sims = new Map();
    for (const aid of [...new Set(items.map((i) => i.assignment_id))]) for (const [k, v] of A.similarityFor(aid)) sims.set(k, v);
    const names = new Map(db.all(`SELECT id, COALESCE(NULLIF(full_name, ''), username) AS n FROM users WHERE id IN (${[...sims.values()].map((v) => v.with || 0).join(',') || 0})`).map((u) => [u.id, u.n]));
    items.forEach((i) => { const sm = sims.get(i.id); i.similarity = sm ? { ...sm, with_name: names.get(sm.with) || '' } : null; });
    res.render('panel/grading', { pageTitle: 'Baholash', items, pg, status, assignment, assignments });
  });

  router.post('/grading/:id', (req, res, next) => {
    const own = ownAssign(req);
    const s = db.get(
      `SELECT s.*, a.title FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE s.id = ? AND ${own.sql}`,
      toInt(req.params.id), ...own.params,
    );
    if (!s) return next(notFound());
    const grade = toInt(req.body.grade);
    if (grade === null || grade < 0 || grade > 100) {
      req.flash('error', "Baho 0 dan 100 gacha bo'lgan butun son bo'lishi kerak.");
      return res.redirect(req.get('referer') || `${base}/grading`);
    }
    db.run(
      "UPDATE submissions SET grade = ?, teacher_comment = ?, is_graded = 1, graded_at = datetime('now'), graded_by = ? WHERE id = ?",
      grade, str(req.body.teacher_comment, 5000), req.user.id, s.id,
    );
    notify(s.user_id, 'Javobingiz baholandi', `«${s.title}» — ${grade} ball`, `/practical/${s.assignment_id}`);
    audit.log(req, 'grade_submission', 'submissions', s.id, `${grade} ball`);
    req.flash('success', `Baho qo'yildi: ${grade} ball.`);
    const back = req.get('referer');
    res.redirect(back && back.includes(`${base}/grading`) ? back : `${base}/grading`);
  });

  /* ================= Davomat olish (sessiya) ================= */
  function loadAllowed(req, loadId) {
    const l = db.get('SELECT * FROM teaching_loads WHERE id = ?', loadId);
    if (!l) return null;
    if (panel === 'teacher' && l.teacher_id !== req.user.id) {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : uni.today();
      if (!uni.isSubstitute(req.user.id, l.id, date)) return null;
    }
    return l;
  }

  router.get('/attendance/open', (req, res, next) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : uni.today();
    const load = loadAllowed(req, toInt(req.query.load));
    const pair = clamp(toInt(req.query.pair, 1), 1, 8);
    if (!load) return next(notFound("Yuklama topilmadi"));
    if (uni.holidayOn(date)) {
      req.flash('error', `${date} — dam olish kuni (${uni.holidayOn(date).name}).`);
      return res.redirect(`${base}/attendance`);
    }
    if (date > uni.today()) {
      req.flash('error', "Kelajakdagi sana uchun davomat olib bo'lmaydi.");
      return res.redirect(`${base}/attendance`);
    }
    const sess = uni.openSession({ loadId: load.id, date, pair, scheduleId: toInt(req.query.schedule), userId: req.user.id });
    res.redirect(`${base}/attendance/${sess.id}`);
  });

  router.get('/attendance/:id', (req, res, next) => {
    const sess = uni.sessionDetail(toInt(req.params.id));
    if (!sess || (panel === 'teacher' && !uni.sessionOwner(req.user, sess))) return next(notFound('Dars topilmadi'));
    const students = uni.groupStudents(sess.group_id);
    const marks = new Map(db.all('SELECT * FROM attendance WHERE session_id = ?', sess.id).map((a) => [a.student_id, a]));
    const isNew = marks.size === 0;
    const att = uni.attendanceStats({ groupId: sess.group_id, disciplineId: sess.discipline_id });
    const attMap = new Map(att.map((a) => [a.student_id, a]));
    res.render('panel/attendance-take', {
      pageTitle: 'Davomat', sess, students, marks, isNew, attMap, canEdit: uni.canEditSession(req.user, sess),
      U: uni, pairs: uni.pairTimes(),
    });
  });

  router.post('/attendance/:id', (req, res, next) => {
    const sess = uni.sessionDetail(toInt(req.params.id));
    if (!sess || (panel === 'teacher' && !uni.sessionOwner(req.user, sess))) return next(notFound('Dars topilmadi'));
    if (!uni.canEditSession(req.user, sess)) {
      req.flash('error', "Bu dars davomatini tahrirlash muddati o'tgan. Administratorga murojaat qiling.");
      return res.redirect(`${base}/attendance/${sess.id}`);
    }
    const students = uni.groupStudents(sess.group_id);
    let absent = 0;
    db.tx(() => {
      db.run('UPDATE attendance_sessions SET topic = ? WHERE id = ?', str(req.body.topic, 255), sess.id);
      for (const s of students) {
        let st = req.body[`s_${s.id}`];
        if (Array.isArray(st)) st = st[st.length - 1];
        if (!['present', 'absent', 'late', 'excused'].includes(st)) st = 'present';
        if (st === 'absent') absent++;
        db.run(
          `INSERT INTO attendance (session_id, student_id, status, note) VALUES (?, ?, ?, ?)
           ON CONFLICT(session_id, student_id) DO UPDATE SET status = excluded.status, note = excluded.note`,
          sess.id, s.id, st, str(req.body[`n_${s.id}`], 200),
        );
      }
    });
    audit.log(req, 'attendance', 'attendance_sessions', sess.id, `${sess.group_name}, ${sess.discipline_name}, ${sess.date}: ${absent} NB`);
    req.flash('success', `Davomat saqlandi: ${students.length - absent}/${students.length} talaba darsda.`);
    res.redirect(`${base}/attendance/${sess.id}`);
  });

  router.post('/attendance/:id/delete', (req, res, next) => {
    const sess = uni.sessionDetail(toInt(req.params.id));
    if (!sess || (panel === 'teacher' && !uni.sessionOwner(req.user, sess))) return next(notFound());
    if (!uni.canEditSession(req.user, sess)) return next(forbidden("Tahrirlash muddati o'tgan"));
    db.run('DELETE FROM attendance_sessions WHERE id = ?', sess.id);
    req.flash('success', "Dars yozuvi o'chirildi.");
    res.redirect(`${base}/attendance`);
  });

  /* ================= Qaydnoma (baholash jurnali) ================= */
  function gbContext(req) {
    const sem = db.get('SELECT * FROM semesters WHERE id = ?', toInt(req.params.sem)) || null;
    const disc = db.get('SELECT * FROM disciplines WHERE id = ?', toInt(req.params.disc));
    const group = db.get('SELECT g.*, d.name AS direction_name, f.name AS faculty_name FROM groups g LEFT JOIN directions d ON d.id = g.direction_id LEFT JOIN faculties f ON f.id = d.faculty_id WHERE g.id = ?', toInt(req.params.group));
    if (!sem || !disc || !group) return null;
    if (!uni.teacherCan(req.user, disc.id, group.id, sem.id)) return null;
    return { sem, disc, group };
  }

  router.get('/gradebook/:sem/:disc/:group', (req, res, next) => {
    const c = gbContext(req);
    if (!c) return next(notFound('Qaydnoma topilmadi'));
    const gb = uni.gradebook(c.sem.id, c.disc.id, c.group.id);
    const suggest = req.query.suggest === '1'
      ? Object.fromEntries(gb.rows.map((r) => [r.id, uni.suggestFromPlatform(c.disc.id, r.id, gb.scale)]))
      : null;
    const teachers = db.all(
      `SELECT DISTINCT COALESCE(NULLIF(u.full_name, ''), u.username) AS name FROM teaching_loads l JOIN users u ON u.id = l.teacher_id
       WHERE l.semester_id = ? AND l.discipline_id = ? AND l.group_id = ?`,
      c.sem.id, c.disc.id, c.group.id,
    ).map((t) => t.name);
    const att = new Map(uni.attendanceStats({ groupId: c.group.id, disciplineId: c.disc.id }).map((a) => [a.student_id, a]));
    const view = req.query.print === '1' ? 'panel/gradebook-print' : 'panel/gradebook';
    res.render(view, { pageTitle: `Qaydnoma: ${c.disc.name} — ${c.group.name}`, ...c, ...gb, suggest, teachers, att, GRADE_WORDS: uni.GRADE_WORDS, bare: req.query.print === '1' });
  });

  router.post('/gradebook/:sem/:disc/:group', (req, res, next) => {
    const c = gbContext(req);
    if (!c) return next(notFound('Qaydnoma topilmadi'));
    const gb = uni.gradebook(c.sem.id, c.disc.id, c.group.id);
    const url = `${base}/gradebook/${c.sem.id}/${c.disc.id}/${c.group.id}`;
    if (gb.lock && !req.user.isAdmin) {
      req.flash('error', 'Qaydnoma yopilgan. O\'zgartirish uchun administratorga murojaat qiling.');
      return res.redirect(url);
    }
    const parse = (v, max) => {
      if (Array.isArray(v)) v = v[v.length - 1];
      const s = String(v ?? '').trim().replace(',', '.');
      if (s === '') return { v: null };
      const n = Number(s);
      if (!Number.isFinite(n) || n < 0 || n > max) return { err: true };
      return { v: Math.round(n * 10) / 10 };
    };
    const errs = [];
    db.tx(() => {
      for (const r of gb.rows) {
        const jn = parse(req.body[`jn_${r.id}`], gb.scale.jn);
        const on = parse(req.body[`on_${r.id}`], gb.scale.on1);
        const on2 = gb.scale.on2 ? parse(req.body[`on2_${r.id}`], gb.scale.on2) : { v: null };
        const yn = parse(req.body[`yn_${r.id}`], gb.scale.yn);
        if (jn.err || on.err || on2.err || yn.err) {
          errs.push(r.full_name || r.username);
          continue;
        }
        uni.saveGrade({ semesterId: c.sem.id, disciplineId: c.disc.id, studentId: r.id, jn: jn.v, on: on.v, on2: on2.v, yn: yn.v, userId: req.user.id });
      }
    });
    audit.log(req, 'grades', 'disciplines', c.disc.id, `${c.group.name}, ${c.sem.name}`);
    if (errs.length) req.flash('error', `Noto'g'ri qiymatlar (saqlanmadi): ${errs.join(', ')}. JN 0–${gb.scale.jn}, ON 0–${gb.scale.on}, YN 0–${gb.scale.yn}.`);
    // Yopilgan semestr bo'yicha 55 dan past natijalar — akademik qarz sifatida ko'rinadi (qayta topshirish bo'limida)
    else req.flash('success', 'Qaydnoma saqlandi.');
    res.redirect(url);
  });

  router.get('/gradebook/:sem/:disc/:group/export', (req, res, next) => {
    const c = gbContext(req);
    if (!c) return next(notFound());
    const gb = uni.gradebook(c.sem.id, c.disc.id, c.group.id);
    const two = gb.scale.on2 > 0;
    const head = ['№', 'F.I.Sh', 'Talaba ID', `JN (${gb.scale.jn})`];
    if (two) head.push(`ON1 (${gb.scale.on1})`, `ON2 (${gb.scale.on2})`); else head.push(`ON (${gb.scale.on})`);
    head.push(`YN (${gb.scale.yn})`, 'Jami (100)', 'Baho', "So'z bilan");
    const rows = [head];
    gb.rows.forEach((r, i) => rows.push([i + 1, r.full_name || r.username, r.student_code, r.jn ?? '', ...(two ? [r.on1 ?? '', r.on2 ?? ''] : [r.on ?? '']), r.yn ?? '', r.total ?? '', r.grade5 ?? '', r.word]));
    sendXlsx(res, `Qaydnoma_${c.group.name}_${c.disc.name}.xlsx`, [{ name: c.group.name, rows, widths: [5, 34, 14, 9, 9, ...(two ? [9] : []), 9, 11, 7, 14] }]);
  });

  /* ================= Savollar importi ================= */
  router.get('/r/questions/import', (req, res) => {
    const own = panel === 'teacher' ? db.all('SELECT id, name FROM subjects WHERE owner_id = ? ORDER BY name', req.user.id) : db.all('SELECT id, name FROM subjects ORDER BY name');
    res.render('panel/import-questions', { pageTitle: 'Savollarni import qilish', subjects: own, result: null, text: '', subjectId: toInt(req.query.subject_id) });
  });

  router.post('/r/questions/import', (req, res) => {
    const subjectId = toInt(req.body.subject_id);
    const subjects = panel === 'teacher' ? db.all('SELECT id, name FROM subjects WHERE owner_id = ? ORDER BY name', req.user.id) : db.all('SELECT id, name FROM subjects ORDER BY name');
    const text = String(req.body.text || '').slice(0, 500000);
    const result = { added: 0, errors: [] };
    if (!subjects.some((s) => s.id === subjectId)) result.errors.push('Test bankini tanlang.');
    else {
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      db.tx(() => {
        lines.forEach((line, i) => {
          const p = line.split(line.includes('|') ? '|' : ';').map((x) => x.trim());
          if (p.length < 6) return result.errors.push(`${i + 1}-qator: kamida 6 ta ustun kerak.`);
          const correct = toInt(p[5]);
          const level = p[6] ? toInt(p[6]) : 3;
          const coef = p[7] ? Number(String(p[7]).replace(',', '.')) : 1;
          if (!(correct >= 1 && correct <= 4)) return result.errors.push(`${i + 1}-qator: to'g'ri javob 1–4 bo'lishi kerak.`);
          if (![3, 4, 5].includes(level)) return result.errors.push(`${i + 1}-qator: daraja 3, 4 yoki 5 bo'lishi kerak.`);
          if (!(coef > 0)) return result.errors.push(`${i + 1}-qator: koeffitsiyent musbat son bo'lishi kerak.`);
          if (p.slice(0, 5).some((x) => !x)) return result.errors.push(`${i + 1}-qator: savol va variantlar bo'sh bo'lmasligi kerak.`);
          db.run(
            'INSERT INTO questions (subject_id, text, option1, option2, option3, option4, correct_option, level, coefficient, explanation) VALUES (?,?,?,?,?,?,?,?,?,?)',
            subjectId, p[0], p[1], p[2], p[3], p[4], correct, level, coef, p[8] || '',
          );
          result.added++;
        });
      });
    }
    if (result.added) {
      req.flash('success', `${result.added} ta savol qo'shildi.`);
      audit.log(req, 'import', 'questions', subjectId, `${result.added} ta savol`);
    }
    res.render('panel/import-questions', { pageTitle: 'Savollarni import qilish', subjects, result, text: result.errors.length ? text : '', subjectId });
  });

  /* ================= Umumiy CRUD ================= */
  function resourceGuard(req, res, next) {
    const r = byKey[req.params.res];
    if (!r || (panel === 'teacher' && !r.teacher)) return next(notFound("Bo'lim topilmadi"));
    req.resource = r;
    res.locals.resource = r;
    res.locals.fields = crud.fieldsFor(r, ctxOf(req));
    next();
  }

  function fileMw(req, res, next) {
    const r = req.resource;
    if (!r.fileField) return next();
    const f = r.fields.find((x) => x.name === r.fileField);
    return handleUpload(r.fileField, { images: !!f.images })(req, res, next);
  }

  function formLocals(req, r, values, errors, extra = {}) {
    const ctx = ctxOf(req);
    const options = {};
    for (const f of crud.fieldsFor(r, ctx).filter((x) => x.type === 'fk')) options[f.name] = crud.refOptions(f.ref, ctx);
    const files = {};
    if (r.fileField && values[r.fileField]) files[r.fileField] = db.get('SELECT * FROM uploads WHERE id = ?', values[r.fileField]);
    const v = { ...values };
    for (const f of r.fields.filter((x) => x.type === 'datetime')) if (v[f.name] && !String(v[f.name]).includes('T')) v[f.name] = utcToLocalInput(v[f.name]);
    return { values: v, errors, options, files, ...extra };
  }

  const safeReturn = (v) => {
    const s = String(v || '');
    return s.startsWith(base) && !s.startsWith('//') ? s : null;
  };

  router.get('/r/:res', resourceGuard, (req, res) => {
    const data = crud.list(req.resource, req.query, ctxOf(req));
    const filterOptions = {};
    for (const f of res.locals.fields.filter((x) => x.filter && x.type === 'text')) {
      const sc = crud.scopeOf(req.resource, ctxOf(req));
      filterOptions[f.name] = db.all(`SELECT DISTINCT t.${f.name} AS v FROM ${req.resource.table} t WHERE t.${f.name} != '' AND ${sc.sql} ORDER BY v LIMIT 100`, ...sc.params).map((x) => x.v);
    }
    res.render('panel/list', { pageTitle: req.resource.title, ...data, filterOptions, displayValue: crud.displayValue });
  });

  router.get('/r/:res/export', resourceGuard, (req, res) => {
    sendXlsx(res, `${req.resource.title}.xlsx`, [{ name: req.resource.title, rows: crud.exportRows(req.resource, req.query, ctxOf(req)) }]);
  });

  router.get('/r/:res/new', resourceGuard, (req, res, next) => {
    const r = req.resource;
    if (r.readOnly || r.noCreate) return next(forbidden());
    const values = {};
    for (const f of r.fields) {
      if (req.query[f.name] !== undefined) values[f.name] = req.query[f.name];
      else if (f.default !== undefined) values[f.name] = f.default;
    }
    res.render('panel/form', { pageTitle: `Yangi: ${r.single}`, isNew: true, id: null, ...formLocals(req, r, values, {}), returnTo: str(req.query.return_to, 300) });
  });

  router.post(
    '/r/:res',
    resourceGuard,
    (req, res, next) => (req.resource.readOnly || req.resource.noCreate ? next(forbidden()) : next()),
    fileMw,
    ah(async (req, res) => {
      const r = req.resource;
      const out = await crud.save(r, req, ctxOf(req));
      if (out.errors) {
        discardTemp(req.file);
        return res.status(400).render('panel/form', {
          pageTitle: `Yangi: ${r.single}`, isNew: true, id: null, ...formLocals(req, r, { ...req.body, ...out.data }, out.errors), returnTo: str(req.body.return_to, 300),
        });
      }
      audit.log(req, 'create', r.table, out.id);
      req.flash('success', `${r.single} qo'shildi.`);
      if (req.body._addAnother) return res.redirect(`${base}/r/${r.key}/new`);
      res.redirect(safeReturn(req.body.return_to) || `${base}/r/${r.key}`);
    }),
  );

  router.post('/r/:res/bulk-delete', resourceGuard, (req, res) => {
    const r = req.resource;
    let ids = req.body.ids || [];
    if (!Array.isArray(ids)) ids = [ids];
    let ok = 0;
    const errs = [];
    for (const id of ids.map(toInt).filter(Boolean)) {
      const out = crud.remove(r, req, ctxOf(req), id);
      if (out.error) errs.push(out.error);
      else {
        ok++;
        audit.log(req, 'delete', r.table, id);
      }
    }
    if (ok) req.flash('success', `${ok} ta yozuv o'chirildi.`);
    if (errs.length) req.flash('error', [...new Set(errs)].join(' '));
    res.redirect(`${base}/r/${r.key}`);
  });

  router.get('/r/:res/:id/edit', resourceGuard, (req, res, next) => {
    const r = req.resource;
    if (r.readOnly) return next(forbidden());
    const id = toInt(req.params.id);
    if (!crud.inScope(r, ctxOf(req), id)) return next(notFound('Yozuv topilmadi'));
    const row = db.get(`SELECT * FROM ${r.table} WHERE id = ?`, id);
    delete row.password_hash;
    res.render('panel/form', { pageTitle: `${r.single} #${row.id}`, isNew: false, id: row.id, ...formLocals(req, r, row, {}), returnTo: str(req.query.return_to, 300) });
  });

  router.post(
    '/r/:res/:id',
    resourceGuard,
    (req, res, next) => (req.resource.readOnly ? next(forbidden()) : next()),
    fileMw,
    ah(async (req, res, next) => {
      const r = req.resource;
      const id = toInt(req.params.id);
      const row = db.get(`SELECT * FROM ${r.table} WHERE id = ?`, id);
      const out = row ? await crud.save(r, req, ctxOf(req), { id }) : { forbidden: true };
      if (out.forbidden) {
        discardTemp(req.file);
        return next(notFound('Yozuv topilmadi'));
      }
      if (out.errors) {
        discardTemp(req.file);
        const merged = { ...row, ...req.body, ...out.data };
        delete merged.password_hash;
        return res.status(400).render('panel/form', { pageTitle: `${r.single} #${id}`, isNew: false, id, ...formLocals(req, r, merged, out.errors), returnTo: str(req.body.return_to, 300) });
      }
      audit.log(req, 'update', r.table, id);
      req.flash('success', `${r.single} saqlandi.`);
      res.redirect(safeReturn(req.body.return_to) || `${base}/r/${r.key}`);
    }),
  );

  router.post('/r/:res/:id/delete', resourceGuard, (req, res) => {
    const r = req.resource;
    const out = crud.remove(r, req, ctxOf(req), toInt(req.params.id));
    if (out.error) req.flash('error', out.error);
    else {
      audit.log(req, 'delete', r.table, toInt(req.params.id));
      req.flash('success', `${r.single} o'chirildi.`);
    }
    res.redirect(safeReturn(req.body.return_to) || `${base}/r/${r.key}`);
  });

  return router;
};
