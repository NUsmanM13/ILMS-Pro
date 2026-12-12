'use strict';
const G = require('../lib/grading');
/**
 * Akademik jarayonlar: qarzlar va qayta topshirish, transkript, o'quv reja, imtihonlar,
 * avtomatik jadval, sababli ma'lumotnomalar, antiplagiat, kontrakt balansi, buyruqlar.
 */
const fs = require('fs');
const path = require('path');
const db = require('../db');
const config = require('../config');
const uni = require('./university');

const r1 = (v) => Math.round(v * 10) / 10;
const nameSql = (a = 'u') => `COALESCE(NULLIF(${a}.full_name, ''), ${a}.username)`;

const RETAKE_STATUS = { scheduled: 'Belgilangan', passed: "O'tdi", failed: "O'tmadi", absent: 'Kelmadi' };
const EXAM_KINDS = { on: 'Oraliq nazorat', yn: 'Yakuniy nazorat', retake: 'Qayta topshirish' };
const EXAM_FORMS = { written: 'Yozma', test: 'Test (kompyuterda)', oral: "Og'zaki", practical: 'Amaliy' };
const CONTROL_TYPES = { exam: 'Imtihon', credit: 'Sinov (reyting)' };
const APPEAL_STATUS = { pending: "Ko'rib chiqilmoqda", accepted: 'Qanoatlantirildi', rejected: 'Rad etildi' };
const APPEAL_COMPONENTS = { jn: 'Joriy nazorat (JN)', on: 'Oraliq nazorat (ON1)', on2: 'Ikkinchi oraliq nazorat (ON2)', yn: 'Yakuniy nazorat (YN)' };
const EXCUSE_KINDS = { medical: "Kasallik (tibbiy ma'lumotnoma)", family: 'Oilaviy sabab', official: 'Rasmiy tadbir / xizmat safari', other: 'Boshqa' };
const EXCUSE_STATUS = { pending: 'Kutilmoqda', approved: 'Tasdiqlandi', rejected: 'Rad etildi' };
const CHANGE_KINDS = { cancel: 'Bekor qilindi', move: "Ko'chirildi", substitute: "O'rinbosar o'qituvchi" };
const STUDENT_STATUS = { active: "O'qiydi", academic_leave: "Akademik ta'tilda", expelled: 'Chetlashtirilgan', graduated: 'Bitirgan', transferred: "Boshqa OTMga o'tgan" };
const ORDER_KINDS = {
  enroll: "O'qishga qabul qilish", transfer_group: "Guruhdan guruhga o'tkazish", next_course: "Keyingi kursga o'tkazish",
  academic_leave: "Akademik ta'til berish", return_leave: "Akademik ta'tildan qaytarish", expel: "O'qishdan chetlashtirish",
  graduate: 'Bitiruvchi (diplom berish)', transfer_out: "Boshqa OTMga o'tkazish", other: 'Boshqa',
};
const CONTRACT_KINDS = { contract: "To'lov-kontrakt", super: 'Super-kontrakt', grant: 'Davlat granti', foreign: 'Xorijiy talaba' };
const PUB_KINDS = { article: 'Maqola', thesis: "Tezis (konferensiya)", monograph: 'Monografiya', textbook: 'Darslik', manual: "O'quv qo'llanma", patent: 'Patent / guvohnoma', other: 'Boshqa' };
const PUB_INDEX = { scopus: 'Scopus', wos: 'Web of Science', oak: 'OAK ro\'yxati', foreign: 'Xorijiy jurnal', local: 'Mahalliy nashr' };

/* =============================== Akademik qarzlar =============================== */

/**
 * Akademik qarzlar: tugagan (yoki qaydnomasi yopilgan) semestrlarda o'tish balidan (56) past
 * yoki yakuniy nazoratga kirmagan natijalar; muvaffaqiyatli qayta topshirilganlari chiqarilmaydi.
 */
function debts({ semesterId, groupId, studentId, disciplineId } = {}) {
  const today = uni.today();
  const where = ['u.role = \'student\'', "COALESCE(u.status, 'active') IN ('active', 'academic_leave')"];
  const params = [];
  if (semesterId) { where.push('k.semester_id = ?'); params.push(semesterId); }
  if (groupId) { where.push('u.group_id = ?'); params.push(groupId); }
  if (studentId) { where.push('k.student_id = ?'); params.push(studentId); }
  if (disciplineId) { where.push('k.discipline_id = ?'); params.push(disciplineId); }
  // Kalitlar: baho yozilgan barcha qatorlar + guruh yuklamasidagi fanlar (baho umuman kiritilmagan talabalar ham qarzdor sanaladi)
  const rows = db.all(
    `WITH keys AS (
       SELECT semester_id, discipline_id, student_id FROM grades
       UNION
       SELECT DISTINCT l.semester_id, l.discipline_id, st.id FROM teaching_loads l JOIN users st ON st.group_id = l.group_id AND st.role = 'student'
     )
     SELECT k.semester_id, k.discipline_id, k.student_id, g.id, g.jn, g.on_ball, g.on2, g.yn, g.updated_at,
            s.name AS semester_name, s.end_date, d.name AS discipline_name, d.credits, ${nameSql()} AS student_name, u.student_code,
            u.group_id, gr.name AS group_name, (g.id IS NULL) AS no_grade,
            (SELECT 1 FROM gradebook_locks lk WHERE lk.semester_id = k.semester_id AND lk.discipline_id = k.discipline_id AND lk.group_id = u.group_id) AS locked
     FROM keys k JOIN semesters s ON s.id = k.semester_id JOIN disciplines d ON d.id = k.discipline_id
     JOIN users u ON u.id = k.student_id LEFT JOIN groups gr ON gr.id = u.group_id
     LEFT JOIN grades g ON g.semester_id = k.semester_id AND g.discipline_id = k.discipline_id AND g.student_id = k.student_id
     WHERE (s.end_date < ? OR EXISTS (SELECT 1 FROM gradebook_locks lk WHERE lk.semester_id = k.semester_id AND lk.discipline_id = k.discipline_id AND lk.group_id = u.group_id))
       AND ${where.join(' AND ')}
     ORDER BY s.start_date DESC, gr.name, student_name, d.name`,
    today, ...params,
  );
  // Qayta topshirishlar — bitta so'rov bilan (N+1 o'rniga)
  const rt = new Map();
  if (rows.length) {
    for (const a of db.all('SELECT * FROM retakes ORDER BY attempt')) {
      const key = `${a.semester_id}:${a.discipline_id}:${a.student_id}`;
      if (!rt.has(key)) rt.set(key, []);
      rt.get(key).push(a);
    }
  }
  const scales = new Map();
  const scaleOf = (id) => { if (!scales.has(id)) scales.set(id, uni.gradeScale(id)); return scales.get(id); };
  const out = [];
  for (const g of rows) {
    const row = uni.computeRow(g, scaleOf(g.discipline_id));
    const failed = row.yn === null || row.total === null || !G.passed(row.total);
    if (!failed) continue;
    const attempts = rt.get(`${g.semester_id}:${g.discipline_id}:${g.student_id}`) || [];
    if (attempts.some((a) => a.status === 'passed')) continue;
    out.push({
      ...g, ...row,
      reason: g.no_grade ? 'Baho kiritilmagan' : row.admitted === false ? "Yakuniyga ruxsat yo'q" : row.yn === null ? 'YN topshirilmagan' : `${G.PASS()} balldan past`,
      attempts, next_attempt: attempts.length + 1, pending: attempts.find((a) => a.status === 'scheduled') || null,
    });
  }
  return out;
}

/** Qayta topshirishni belgilash */
function scheduleRetake({ semesterId, disciplineId, studentId, examDate, teacherId, kind = 'retake' }) {
  const g = db.get('SELECT * FROM grades WHERE semester_id = ? AND discipline_id = ? AND student_id = ?', semesterId, disciplineId, studentId) || {};
  const attempt = (db.value('SELECT MAX(attempt) FROM retakes WHERE semester_id = ? AND discipline_id = ? AND student_id = ?', semesterId, disciplineId, studentId) || 0) + 1;
  return db.run(
    `INSERT INTO retakes (semester_id, discipline_id, student_id, attempt, kind, exam_date, teacher_id, jn, on_ball, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled')`,
    semesterId, disciplineId, studentId, attempt, kind, examDate || '', teacherId || null, g.jn ?? null, (g.on_ball ?? null) === null && g.on2 == null ? null : (g.on_ball || 0) + (g.on2 || 0),
  ).lastInsertRowid;
}

/** Qayta topshirish natijasini kiritish */
function gradeRetake(id, { jn, on, yn, status }) {
  const r = db.get('SELECT * FROM retakes WHERE id = ?', id);
  if (!r) return null;
  const scale = uni.gradeScale(r.discipline_id);
  const errors = [];
  const chk = (v, max, label) => {
    if (v === null) return null;
    if (!Number.isFinite(v) || v < 0 || v > max) errors.push(`${label}: 0–${max}`);
    return v;
  };
  jn = chk(jn, scale.jn, 'JN'); on = chk(on, scale.on, 'ON'); yn = chk(yn, scale.yn, 'YN');
  if (errors.length) return { errors };
  let total = null;
  let st = status;
  if (status === 'absent') total = null;
  else if (yn !== null) {
    total = r1((jn || 0) + (on || 0) + yn);
    st = G.passed(total) ? 'passed' : 'failed';
  } else st = 'scheduled';
  db.run("UPDATE retakes SET jn = ?, on_ball = ?, yn = ?, total = ?, status = ?, updated_at = datetime('now') WHERE id = ?", jn, on, yn, total, st, id);
  return { status: st, total };
}

/** Yakuniy natija (qayta topshirish hisobga olingan holda) */
function finalResult(semesterId, disciplineId, studentId) {
  const g = db.get('SELECT * FROM grades WHERE semester_id = ? AND discipline_id = ? AND student_id = ?', semesterId, disciplineId, studentId) || {};
  const row = uni.computeRow(g, uni.gradeScale(disciplineId));
  const rt = db.get("SELECT * FROM retakes WHERE semester_id = ? AND discipline_id = ? AND student_id = ? AND status = 'passed' ORDER BY attempt DESC LIMIT 1", semesterId, disciplineId, studentId);
  if (rt) {
    const g5 = uni.grade5(rt.total);
    return { ...row, total: rt.total, grade5: g5, word: uni.GRADE_WORDS[g5], retake: rt.attempt };
  }
  return row;
}

/** Semestr bo'yicha barcha yakuniy natijalar — bitta so'rovda (N+1 o'rniga). Qaytaradi: Map(studentId → [natija]) */
function finalResultsBySemester(semesterId) {
  const out = new Map();
  if (!semesterId) return out;
  const passed = new Map(db.all("SELECT * FROM retakes WHERE semester_id = ? AND status = 'passed' ORDER BY attempt", semesterId)
    .map((r) => [`${r.discipline_id}:${r.student_id}`, r]));
  const scales = new Map();
  for (const g of db.all('SELECT * FROM grades WHERE semester_id = ?', semesterId)) {
    if (!scales.has(g.discipline_id)) scales.set(g.discipline_id, uni.gradeScale(g.discipline_id));
    let row = uni.computeRow(g, scales.get(g.discipline_id));
    const rt = passed.get(`${g.discipline_id}:${g.student_id}`);
    if (rt) { const g5 = uni.grade5(rt.total); row = { ...row, total: rt.total, grade5: g5, word: uni.GRADE_WORDS[g5], retake: rt.attempt }; }
    if (!out.has(g.student_id)) out.set(g.student_id, []);
    out.get(g.student_id).push(row);
  }
  return out;
}

/** Qarzlar soni talabalar bo'yicha (Map) — bitta hisob */
function debtCounts(filter = {}) {
  const m = new Map();
  for (const d of debts(filter)) m.set(d.student_id, (m.get(d.student_id) || 0) + 1);
  return m;
}

/* =============================== O'quv reja va transkript =============================== */

/** Talabaning hozirgi semestr raqami (1..12): kurs va semestr mavsumi bo'yicha */
function semesterNo(courseYear, sem = uni.currentSemester()) {
  if (!courseYear) return 1;
  const autumn = sem ? +sem.start_date.slice(5, 7) >= 8 : true;
  return (courseYear - 1) * 2 + (autumn ? 1 : 2);
}

function curriculumFor(directionId) {
  return db.all(
    `SELECT c.*, d.name AS discipline_name, d.code FROM curriculum c JOIN disciplines d ON d.id = c.discipline_id
     WHERE c.direction_id = ? ORDER BY c.semester_no, d.name`,
    directionId,
  );
}

/** Transkript: barcha semestrlar bo'yicha fanlar, kreditlar, baholar va GPA */
function transcript(studentId) {
  const st = db.get(
    `SELECT u.*, g.name AS group_name, g.course_year, g.direction_id, dir.name AS direction_name, dir.code AS direction_code, dir.degree,
            f.name AS faculty_name
     FROM users u LEFT JOIN groups g ON g.id = u.group_id LEFT JOIN directions dir ON dir.id = g.direction_id
     LEFT JOIN faculties f ON f.id = dir.faculty_id WHERE u.id = ?`,
    studentId,
  );
  if (!st) return null;
  const plan = st.direction_id ? curriculumFor(st.direction_id) : [];
  const planCredits = new Map(plan.map((p) => [p.discipline_id, p]));
  const graded = db.all(
    `SELECT g.semester_id, g.discipline_id, s.name AS semester_name, s.start_date, d.name AS discipline_name, d.code, d.credits, d.control_type
     FROM grades g JOIN semesters s ON s.id = g.semester_id JOIN disciplines d ON d.id = g.discipline_id
     WHERE g.student_id = ? ORDER BY s.start_date, d.name`,
    studentId,
  );
  const semesters = [];
  let sumCredits = 0;
  let sumPoints = 0;
  let earned = 0;
  let sumTotal = 0;
  let cntTotal = 0;
  for (const r of graded) {
    const res = finalResult(r.semester_id, r.discipline_id, studentId);
    const p = planCredits.get(r.discipline_id);
    const credits = p ? p.credits : r.credits;
    let sem = semesters.find((x) => x.id === r.semester_id);
    if (!sem) semesters.push((sem = { id: r.semester_id, name: r.semester_name, items: [], credits: 0 }));
    const item = { ...r, ...res, credits, hours: p ? p.hours : null, control_type: p ? p.control_type : r.control_type };
    sem.items.push(item);
    if (res.grade5) {
      sumCredits += credits;
      sumPoints += res.grade5 * credits;
      if (res.grade5 >= 3) { earned += credits; sem.credits += credits; }
      sumTotal += res.total; cntTotal++;
    }
  }
  const planTotal = plan.reduce((a, p) => a + p.credits, 0);
  return {
    student: st, semesters, plan,
    gpa: sumCredits ? Math.round((sumPoints / sumCredits) * 100) / 100 : null,
    avg: cntTotal ? r1(sumTotal / cntTotal) : null,
    earned, planTotal,
    debts: debts({ studentId }).length,
  };
}

/* =============================== Imtihonlar =============================== */

const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };

/** Imtihon to'qnashuvlari: guruh, xona va komissiya raisi bir vaqtda */
function examConflicts({ id = 0, groupId, examDate, startTime, duration, room, chairId }) {
  const a1 = toMin(startTime);
  const a2 = a1 + (duration || 80);
  const out = [];
  for (const e of db.all(
    `SELECT e.*, g.name AS group_name, d.name AS discipline_name FROM exams e JOIN groups g ON g.id = e.group_id JOIN disciplines d ON d.id = e.discipline_id
     WHERE e.exam_date = ? AND e.id != ?`, examDate, id,
  )) {
    const b1 = toMin(e.start_time);
    const b2 = b1 + e.duration_min;
    if (!(a1 < b2 && b1 < a2)) continue;
    if (e.group_id === groupId) out.push(`${e.group_name} guruhida shu vaqtda «${e.discipline_name}» imtihoni bor`);
    if (room && e.room === room) out.push(`${room} xonasi band (${e.group_name}, «${e.discipline_name}»)`);
    if (chairId && e.chair_id === chairId) out.push(`Komissiya raisi shu vaqtda ${e.group_name} imtihonida`);
  }
  // Shu kuni guruhda imtihondan tashqari ikkinchi imtihon (bir kunda ikki imtihon) — ogohlantirish
  if (db.get('SELECT 1 FROM exams WHERE exam_date = ? AND group_id = ? AND id != ? AND kind = \'yn\'', examDate, groupId, id)) {
    out.push("Guruhda shu kuni boshqa yakuniy imtihon bor (bir kunda bitta YN tavsiya etiladi)");
  }
  return out;
}

function examsFor({ groupId, teacherId, semesterId, from } = {}) {
  const where = ['1=1'];
  const params = [];
  if (groupId) { where.push('e.group_id = ?'); params.push(groupId); }
  if (semesterId) { where.push('e.semester_id = ?'); params.push(semesterId); }
  if (from) { where.push('e.exam_date >= ?'); params.push(from); }
  if (teacherId) {
    where.push(`(e.chair_id = ? OR EXISTS (SELECT 1 FROM teaching_loads l WHERE l.teacher_id = ? AND l.discipline_id = e.discipline_id AND l.group_id = e.group_id AND l.semester_id = e.semester_id))`);
    params.push(teacherId, teacherId);
  }
  return db.all(
    `SELECT e.*, g.name AS group_name, d.name AS discipline_name, ${nameSql()} AS chair_name
     FROM exams e JOIN groups g ON g.id = e.group_id JOIN disciplines d ON d.id = e.discipline_id LEFT JOIN users u ON u.id = e.chair_id
     WHERE ${where.join(' AND ')} ORDER BY e.exam_date, e.start_time`,
    ...params,
  );
}

/* =============================== Avtomatik jadval =============================== */

/**
 * Guruh yuklamalarini bo'sh paralarga avtomatik joylashtirish.
 * Har yuklama uchun haftalik paralar soni = ceil(soat / 2 / 15). To'qnashuvlar tekshiriladi.
 * Ma'ruzalar bir xil fan bo'yicha boshqa guruh ma'ruzasi bilan (potok) bir vaqtga qo'yilishga harakat qilinadi.
 */
function autoSchedule(groupId, { maxPair = 4, weeks = 15, rooms = [] } = {}) {
  const sem = uni.currentSemester();
  if (!sem) return { placed: 0, failed: [] };
  const loads = db.all(
    `SELECT l.*, d.name AS discipline_name, (SELECT COUNT(*) FROM schedule s WHERE s.load_id = l.id) AS slots
     FROM teaching_loads l JOIN disciplines d ON d.id = l.discipline_id WHERE l.group_id = ? AND l.semester_id = ?
     ORDER BY CASE l.lesson_type WHEN 'lecture' THEN 0 ELSE 1 END, l.hours DESC`,
    groupId, sem.id,
  );
  const usedRooms = db.all('SELECT DISTINCT room FROM schedule WHERE room != \'\'').map((r) => r.room);
  const roomPool = [...new Set([...rooms, ...usedRooms])];
  if (!roomPool.length) roomPool.push('A-101', 'A-102', 'B-201', 'B-202');
  let placed = 0;
  const failed = [];
  // Kunlar bo'yicha bir tekis taqsimlash: eng kam band kundan boshlab
  const dayLoad = () => {
    const m = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    for (const s of uni.scheduleFor({ groupId, semesterId: sem.id })) m[s.weekday]++;
    return m;
  };
  for (const l of loads) {
    const need = Math.max(1, Math.ceil(l.hours / 2 / weeks)) - l.slots;
    for (let k = 0; k < need; k++) {
      let done = false;
      // Potok: shu fan ma'ruzasi boshqa guruhda allaqachon bo'lsa, o'sha vaqt va xonani sinab ko'ramiz
      if (l.lesson_type === 'lecture') {
        const twin = db.get(
          `SELECT s.* FROM schedule s JOIN teaching_loads l2 ON l2.id = s.load_id
           WHERE l2.discipline_id = ? AND l2.teacher_id = ? AND l2.lesson_type = 'lecture' AND l2.semester_id = ? AND l2.group_id != ?`,
          l.discipline_id, l.teacher_id, sem.id, groupId,
        );
        if (twin && !uni.conflicts({ loadId: l.id, weekday: twin.weekday, pair: twin.pair, room: twin.room, weekType: 'all' }).length) {
          db.run("INSERT INTO schedule (load_id, weekday, pair, room, week_type) VALUES (?, ?, ?, ?, 'all')", l.id, twin.weekday, twin.pair, twin.room);
          placed++; done = true;
        }
      }
      if (done) continue;
      const dl = dayLoad();
      const days = Object.keys(dl).map(Number).sort((a, b) => dl[a] - dl[b] || a - b);
      outer: for (const wd of days) {
        // Bir kunda bir fan ikki marta bo'lmasin
        if (db.get('SELECT 1 FROM schedule s JOIN teaching_loads l2 ON l2.id = s.load_id WHERE l2.group_id = ? AND l2.discipline_id = ? AND l2.semester_id = ? AND s.weekday = ?', groupId, l.discipline_id, sem.id, wd)) continue;
        for (let p = 1; p <= maxPair; p++) {
          for (const room of roomPool) {
            if (!uni.conflicts({ loadId: l.id, weekday: wd, pair: p, room, weekType: 'all' }).length) {
              db.run("INSERT INTO schedule (load_id, weekday, pair, room, week_type) VALUES (?, ?, ?, ?, 'all')", l.id, wd, p, room);
              placed++; done = true;
              break outer;
            }
          }
        }
      }
      if (!done) failed.push(`${l.discipline_name} (${uni.LESSON_TYPES[l.lesson_type]})`);
    }
  }
  return { placed, failed };
}

/* =============================== Sababli ma'lumotnoma =============================== */

/** Tasdiqlangan ma'lumotnoma: davrdagi «NB» belgilarini «sababli» ga almashtirish */
function applyExcuse(excuseId) {
  const e = db.get('SELECT * FROM absence_excuses WHERE id = ?', excuseId);
  if (!e) return 0;
  const r = db.run(
    `UPDATE attendance SET status = 'excused' WHERE student_id = ? AND status = 'absent'
     AND session_id IN (SELECT id FROM attendance_sessions WHERE date BETWEEN ? AND ?)`,
    e.student_id, e.date_from, e.date_to,
  );
  db.run('UPDATE absence_excuses SET affected = ? WHERE id = ?', r.changes || 0, e.id);
  return r.changes || 0;
}

/* =============================== Antiplagiat =============================== */

/** Fayl matnini chiqarish: txt/md/py/csv/html, docx (word/document.xml), pdf (oddiy matn oqimlari) */
function extractText(absPath, name, preloaded = null) {
  const ext = path.extname(name || absPath).toLowerCase();
  let buf;
  if (preloaded) buf = preloaded;
  else try { buf = fs.readFileSync(absPath); } catch { return ''; }
  if (buf.length > 30 * 1024 * 1024) return '';
  if (['.txt', '.md', '.py', '.csv', '.html', '.htm', '.js', '.java', '.c', '.cpp', '.rtf'].includes(ext)) return buf.toString('utf8');
  if (ext === '.docx' || ext === '.odt' || ext === '.pptx') {
    const xml = zipEntries(buf).filter((e) => /^(word\/document|content|ppt\/slides\/slide\d+)\.xml$/.test(e.name)).map((e) => e.data.toString('utf8')).join(' ');
    return xml.replace(/<\/w:p>|<\/text:p>|<\/a:p>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  }
  if (ext === '.pdf') {
    // Siqilgan oqimlarni ochib, (matn) Tj / [..] TJ operatorlaridan matn yig'amiz
    const s = buf.toString('latin1');
    let out = '';
    const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let m;
    const SZ = require('../lib/safezip');
    const bud = SZ.budget();
    let streams = 0;
    while ((m = re.exec(s)) && streams++ < 5000) {
      let data = Buffer.from(m[1], 'latin1');
      try { data = SZ.inflate(data, bud, false); } catch (e) { if (e instanceof SZ.ZipLimitError) break; /* siqilmagan oqim */ }
      const txt = data.toString('latin1');
      for (const t of txt.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj|\[((?:[^\]])*)\]\s*TJ/g)) {
        const raw = t[1] !== undefined ? t[1] : (t[2].match(/\(((?:\\.|[^\\)])*)\)/g) || []).map((x) => x.slice(1, -1)).join('');
        out += raw.replace(/\\([()\\])/g, '$1') + ' ';
      }
      out += '\n';
    }
    return out;
  }
  return '';
}

/** ZIP (docx/odt/pptx) ichidagi XML fayllar — xavfsiz o'quvchi orqali */
function zipEntries(buf) {
  try { return require('../lib/safezip').readZip(buf, (n) => /\.xml$/.test(n)); } catch { return []; }
}

/** Matn «barmoq izi»: 5 so'zlik bo'laklar (shingle) xeshlari */
function fingerprint(text) {
  const words = String(text).toLowerCase().replace(/[ʻʼ’‘`]/g, "'").match(/[\p{L}\p{N}']+/gu) || [];
  if (words.length < 8) return '';
  const set = new Set();
  for (let i = 0; i + 5 <= words.length; i++) {
    let h = 2166136261;
    const sh = words.slice(i, i + 5).join(' ');
    for (let j = 0; j < sh.length; j++) { h ^= sh.charCodeAt(j); h = Math.imul(h, 16777619); }
    set.add((h >>> 0).toString(36));
    if (set.size >= 4000) break;
  }
  return [...set].join(',');
}

function fingerprintUpload(uploadId) {
  const u = db.get('SELECT * FROM uploads WHERE id = ?', uploadId);
  if (!u) return '';
  return fingerprint(extractText(path.join(config.UPLOAD_DIR, u.path), u.original_name));
}

/** Ikki «barmoq izi» to'plami orasidagi o'xshashlik (kichik to'plamga nisbatan, %) */
function overlapPct(a, b) {
  if (!a.size || !b.size) return 0;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  let inter = 0;
  for (const x of small) if (big.has(x)) inter++;
  return Math.round((inter / small.size) * 100);
}
const fpSet = (fp) => new Set(fp && fp !== '-' ? fp.split(',') : []);

/**
 * Javobni antiplagiat tahlilidan o'tkazish (fon rejimida, faylni asinxron o'qib): barmoq izi bir marta hisoblanadi,
 * natija (eng o'xshash javob, %) bazada saqlanadi. Baholash sahifasi faqat tayyor natijani o'qiydi — O(N²) hisob yo'q.
 */
async function analyseSubmission(subId) {
  const s = db.get('SELECT s.id, s.assignment_id, s.user_id, s.file_id, u.path, u.original_name FROM submissions s LEFT JOIN uploads u ON u.id = s.file_id WHERE s.id = ?', subId);
  if (!s || !s.file_id || !s.path) return null;
  let buf;
  try { buf = await fs.promises.readFile(path.join(config.UPLOAD_DIR, s.path)); } catch { buf = null; }
  const fp = buf ? fingerprint(extractText('', s.original_name, buf)) || '-' : '-';
  const mine = fpSet(fp);
  let best = { pct: 0, with: null };
  for (const o of db.all("SELECT id, user_id, fingerprint, similarity_pct FROM submissions WHERE assignment_id = ? AND id <> ? AND fingerprint NOT IN ('', '-')", s.assignment_id, s.id)) {
    const pct = overlapPct(mine, fpSet(o.fingerprint));
    if (pct > best.pct) best = { pct, with: o.user_id };
    // Ikkinchi tomon uchun ham eng yuqori o'xshashlik yangilanadi
    if (pct > (o.similarity_pct || 0)) db.run('UPDATE submissions SET similarity_pct = ?, similarity_with = ? WHERE id = ?', pct, s.user_id, o.id);
  }
  db.run("UPDATE submissions SET fingerprint = ?, similarity_pct = ?, similarity_with = ?, similarity_at = datetime('now') WHERE id = ?", fp, mine.size ? best.pct : null, best.with, s.id);
  return best;
}

/** Tahlil qilinmagan javoblarni fon navbatida ketma-ket tahlil qilish (sahifa ochilishini kutmasdan) */
const queue = new Set();
let draining = false;
function queueAnalysis(ids) {
  for (const id of ids) queue.add(id);
  if (draining) return;
  draining = true;
  (async () => {
    while (queue.size) {
      const id = queue.values().next().value;
      queue.delete(id);
      try { await analyseSubmission(id); } catch (_) { /* noop */ }
      await new Promise((r) => setImmediate(r));
    }
    draining = false;
  })();
}

/** Bitta topshiriq javoblari orasidagi o'xshashlik — saqlangan natijalardan (tahlil qilinmaganlari navbatga qo'yiladi) */
function similarityFor(assignmentId) {
  const subs = db.all('SELECT id, user_id, file_id, fingerprint, similarity_pct, similarity_with FROM submissions WHERE assignment_id = ?', assignmentId);
  const pending = subs.filter((x) => x.file_id && !x.fingerprint).map((x) => x.id);
  if (pending.length) queueAnalysis(pending);
  const result = new Map();
  for (const x of subs) {
    const analysed = !!x.fingerprint && x.fingerprint !== '-';
    result.set(x.id, { percent: x.similarity_pct || 0, with: x.similarity_with, analysed, pending: !x.fingerprint && !!x.file_id });
  }
  return result;
}

/* =============================== Kontrakt =============================== */

function contractBalance(c) {
  const due = r1((c.amount || 0) * (1 - (c.discount_percent || 0) / 100));
  const paid = db.value('SELECT COALESCE(SUM(amount), 0) FROM payments WHERE contract_id = ?', c.id) || 0;
  return { due, paid, debt: Math.max(0, r1(due - paid)), percent: due ? Math.min(100, Math.round((paid / due) * 100)) : 100 };
}

function currentAcademicYear(sem = uni.currentSemester()) {
  const d = sem ? sem.start_date : uni.today();
  const y = +d.slice(0, 4);
  return +d.slice(5, 7) >= 8 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

/* =============================== Buyruqlar =============================== */

/** Buyruqni qo'llash: talabalar statusi va guruhini o'zgartirish */
function applyOrder(orderId, userId) {
  const o = db.get('SELECT * FROM orders WHERE id = ?', orderId);
  if (!o || o.applied_at) return { error: "Buyruq topilmadi yoki allaqachon qo'llangan." };
  const items = db.all('SELECT * FROM order_items WHERE order_id = ?', orderId);
  if (!items.length) return { error: "Buyruqqa talabalar qo'shilmagan." };
  const statusFor = { enroll: 'active', academic_leave: 'academic_leave', return_leave: 'active', expel: 'expelled', graduate: 'graduated', transfer_out: 'transferred' };
  db.tx(() => {
    for (const it of items) {
      const u = db.get('SELECT * FROM users WHERE id = ?', it.student_id);
      if (!u) continue;
      db.run('UPDATE order_items SET prev_group_id = ?, prev_status = ? WHERE id = ?', u.group_id, u.status || 'active', it.id);
      if (o.kind === 'transfer_group' || (o.kind === 'enroll' && it.new_group_id) || (o.kind === 'return_leave' && it.new_group_id)) {
        if (it.new_group_id) db.run('UPDATE users SET group_id = ? WHERE id = ?', it.new_group_id, u.id);
      }
      if (o.kind === 'next_course' && it.new_group_id) db.run('UPDATE users SET group_id = ? WHERE id = ?', it.new_group_id, u.id);
      if (statusFor[o.kind]) {
        db.run('UPDATE users SET status = ? WHERE id = ?', statusFor[o.kind], u.id);
        // Chetlashtirilgan / bitirgan / o'tgan talaba tizimga kira olmaydi (arxivda qoladi)
        if (['expelled', 'graduated', 'transferred'].includes(statusFor[o.kind])) db.run('UPDATE users SET is_active = 0 WHERE id = ?', u.id);
        if (statusFor[o.kind] === 'active') db.run('UPDATE users SET is_active = 1 WHERE id = ?', u.id);
      }
    }
    db.run("UPDATE orders SET applied_at = datetime('now'), applied_by = ? WHERE id = ?", userId, orderId);
  });
  return { applied: items.length };
}

module.exports = {
  finalResultsBySemester, debtCounts,
  RETAKE_STATUS, EXAM_KINDS, EXAM_FORMS, CONTROL_TYPES, APPEAL_STATUS, APPEAL_COMPONENTS, EXCUSE_KINDS, EXCUSE_STATUS, CHANGE_KINDS,
  STUDENT_STATUS, ORDER_KINDS, CONTRACT_KINDS, PUB_KINDS, PUB_INDEX,
  debts, scheduleRetake, gradeRetake, finalResult, semesterNo, curriculumFor, transcript,
  examConflicts, examsFor, autoSchedule, applyExcuse,
  extractText, fingerprint, fingerprintUpload, similarityFor, analyseSubmission, queueAnalysis,
  contractBalance, currentAcademicYear, applyOrder,
};
