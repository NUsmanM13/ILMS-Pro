'use strict';
/**
 * Boshlang'ich (demo) ma'lumotlar — universitet uchun to'liq to'plam.
 *   npm run seed   — baza bo'sh bo'lsa to'ldiradi
 *   npm run reset  — bazani va yuklangan fayllarni o'chirib, qaytadan yaratadi
 * Semestr sanalari bugungi kunga nisbatan hisoblanadi — demo har doim «jonli» ko'rinadi.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const config = require('../src/config');

if (require.main === module && process.argv.includes('--reset')) {
  for (const f of [config.dbFile, `${config.dbFile}-wal`, `${config.dbFile}-shm`]) if (fs.existsSync(f)) fs.unlinkSync(f);
  if (fs.existsSync(config.UPLOAD_DIR)) fs.rmSync(config.UPLOAD_DIR, { recursive: true, force: true });
  fs.mkdirSync(config.UPLOAD_DIR, { recursive: true });
  console.log('[seed] Baza va fayllar tozalandi.');
}

const db = require('../src/db');
const content = require('./seed-content');
const C = require('../src/services/content');

const plain = (s) => String(s).replace(/<\/?code>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function hashSync(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
}

function ago(days, hours = 0) {
  return db.toSqlDate(new Date(Date.now() - days * 86400000 - hours * 3600000));
}

// Deterministik tasodifiy sonlar (har safar bir xil demo)
let seedState = 20261208;
function rnd() {
  seedState = (seedState * 1103515245 + 12345) % 2147483648;
  return seedState / 2147483648;
}

function writeUpload(name, body, ownerId, visibility = 'auth') {
  const d = new Date();
  const dir = path.join(config.UPLOAD_DIR, String(d.getUTCFullYear()), String(d.getUTCMonth() + 1).padStart(2, '0'));
  fs.mkdirSync(dir, { recursive: true });
  const ext = path.extname(name).slice(1);
  const fname = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dir, fname), body);
  const rel = path.relative(config.UPLOAD_DIR, path.join(dir, fname)).split(path.sep).join('/');
  const mime = { md: 'text/markdown', txt: 'text/plain', py: 'text/x-python', csv: 'text/csv', docx: 'application/octet-stream' }[ext] || 'application/octet-stream';
  const hash = crypto.createHash('sha256').update(body).digest('hex');
  return db.run(
    'INSERT INTO uploads (path, original_name, mime, size, owner_id, visibility, created_at, sha256) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    rel, name, mime, Buffer.byteLength(body), ownerId, visibility, ago(20), hash,
  ).lastInsertRowid;
}

function seed() {
  if (db.value('SELECT COUNT(*) FROM users')) {
    console.log("[seed] Bazada allaqachon ma'lumot bor — o'tkazib yuborildi. Qaytadan yaratish: npm run reset");
    return;
  }
  const uni = require('../src/services/university');
  const settings = require('../src/services/settings');

  db.tx(() => {
    settings.set('university_name', 'Pedagogika universiteti (demo)');
    settings.set('site_name', 'ILMS');
    settings.set('demo_data', '1');

    /* ===== Semestrlar (bugungi kunga nisbatan) ===== */
    const today = uni.today();
    const semStart = uni.mondayOf(uni.addDays(today, -13 * 7));
    const semEnd = uni.addDays(semStart, 20 * 7 - 3);
    const y = +semStart.slice(0, 4);
    const autumn = +semStart.slice(5, 7) >= 8;
    const curName = autumn ? `${y}–${y + 1} o'quv yili, kuzgi semestr` : `${y - 1}–${y} o'quv yili, bahorgi semestr`;
    const prevStart = uni.addDays(semStart, -26 * 7);
    const prevId = db.run('INSERT INTO semesters (name, start_date, end_date, is_current) VALUES (?, ?, ?, 0)',
      autumn ? `${y - 1}–${y} o'quv yili, bahorgi semestr` : `${y - 1}–${y} o'quv yili, kuzgi semestr`, prevStart, uni.addDays(prevStart, 20 * 7)).lastInsertRowid;
    const semId = db.run('INSERT INTO semesters (name, start_date, end_date, is_current) VALUES (?, ?, ?, 1)', curName, semStart, semEnd).lastInsertRowid;

    /* ===== Dam olish va bayram kunlari (O'zbekiston) =====
       Demo «jonli» ko'rinishi uchun bugungi sana bayram bo'lsa, u ro'yxatga kiritilmaydi. */
    const HOLIDAYS = [['01-01', 'Yangi yil'], ['03-08', 'Xotin-qizlar kuni'], ['03-21', "Navro'z bayrami"], ['05-09', 'Xotira va qadrlash kuni'],
      ['09-01', 'Mustaqillik kuni'], ['10-01', "O'qituvchi va murabbiylar kuni"], ['12-08', 'Konstitutsiya kuni']];
    for (let yy = y - 3; yy <= y + 1; yy++) {
      for (const [md, name] of HOLIDAYS) if (`${yy}-${md}` !== today) db.run('INSERT OR IGNORE INTO holidays (date, name) VALUES (?, ?)', `${yy}-${md}`, name);
    }

    /* ===== Tuzilma ===== */
    const fac1 = db.run("INSERT INTO faculties (name, short_name, dean_name) VALUES ('Pedagogika va psixologiya fakulteti', 'PPF', 'Sobirov B.T.')").lastInsertRowid;
    const fac2 = db.run("INSERT INTO faculties (name, short_name, dean_name) VALUES ('Boshlang''ich ta''lim fakulteti', 'BTF', 'Yusupova M.R.')").lastInsertRowid;
    const depPed = db.run("INSERT INTO departments (faculty_id, name, head_name) VALUES (?, 'Pedagogika kafedrasi', 'Karimov D.A.')", fac1).lastInsertRowid;
    const depPsy = db.run("INSERT INTO departments (faculty_id, name, head_name) VALUES (?, 'Psixologiya kafedrasi', 'Nazarova F.S.')", fac1).lastInsertRowid;
    db.run("INSERT INTO departments (faculty_id, name, head_name) VALUES (?, 'Boshlang''ich ta''lim metodikasi kafedrasi', 'Ergasheva N.K.')", fac2);
    const dir1 = db.run("INSERT INTO directions (faculty_id, code, name, degree) VALUES (?, '', 'Pedagogika va psixologiya', 'bakalavr')", fac1).lastInsertRowid;
    db.run("INSERT INTO directions (faculty_id, code, name, degree) VALUES (?, '', 'Boshlang''ich ta''lim', 'bakalavr')", fac2);
    const dirMag = db.run("INSERT INTO directions (faculty_id, code, name, degree) VALUES (?, '70110101', 'Pedagogika nazariyasi va tarixi', 'magistratura')", fac1).lastInsertRowid;
    const fac3 = db.run("INSERT INTO faculties (name, short_name, dean_name) VALUES ('Fizika-matematika va informatika fakulteti', 'FMIF', 'Rasulov A.B.')").lastInsertRowid;
    const depInf = db.run("INSERT INTO departments (faculty_id, name, head_name) VALUES (?, 'Informatika o''qitish metodikasi kafedrasi', 'Xolmatov S.R.')", fac3).lastInsertRowid;
    const dirInf = db.run("INSERT INTO directions (faculty_id, code, name, degree) VALUES (?, '60110700', 'Informatika o''qitish metodikasi', 'bakalavr')", fac3).lastInsertRowid;

    /* ===== Foydalanuvchilar ===== */
    const addUser = (o) => db.run(
      `INSERT INTO users (username, full_name, email, role, password_hash, created_at, group_id, department_id, position, student_code, phone)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      o.username, o.full_name, `${o.username.replace(/\./g, '_')}@ilms.uz`, o.role, hashSync(o.pw), ago(o.days || 40),
      o.group_id || null, o.department_id || null, o.position || '', o.student_code || '', o.phone || '',
    ).lastInsertRowid;

    const admin = addUser({ username: 'admin', full_name: 'Anorgul Ashirova', role: 'admin', pw: 'Admin12345!', position: "O'quv-uslubiy boshqarma", days: 90 });
    const T = {
      karimov: addUser({ username: 'teacher', full_name: 'Karimov Dilshod Akramovich', role: 'teacher', pw: 'Teacher12345!', department_id: depPed, position: 'Dotsent, PhD' }),
      rahimova: addUser({ username: 'g.rahimova', full_name: 'Rahimova Gulnora Shavkatovna', role: 'teacher', pw: 'Teacher12345!', department_id: depPsy, position: "Katta o'qituvchi" }),
      aliyev: addUser({ username: 'sh.aliyev', full_name: 'Aliyev Shoxrux Baxtiyorovich', role: 'teacher', pw: 'Teacher12345!', department_id: depPed, position: "O'qituvchi" }),
      nazarova: addUser({ username: 'f.nazarova', full_name: 'Nazarova Feruza Sobirovna', role: 'teacher', pw: 'Teacher12345!', department_id: depPsy, position: 'Dotsent' }),
    };
    const g1 = db.run('INSERT INTO groups (direction_id, name, course_year, language, curator_id) VALUES (?, ?, 3, ?, ?)', dir1, 'PP-21', 'uz', T.karimov).lastInsertRowid;
    const g2 = db.run('INSERT INTO groups (direction_id, name, course_year, language, curator_id) VALUES (?, ?, 3, ?, ?)', dir1, 'PP-22', 'uz', T.nazarova).lastInsertRowid;
    db.run('INSERT INTO groups (direction_id, name, course_year, language) VALUES (?, ?, 1, ?)', dir1, 'PP-25', 'uz');

    let code = 3412300100;
    const student = addUser({ username: 'usman', full_name: 'Usman Niyazbekov', role: 'student', pw: 'Usman12345!', group_id: g1, student_code: String(++code), days: 30 });
    const demoNames = [
      ['dilnoza', 'Dilnoza Karimova', g1], ['jasur', 'Jasur Toshmatov', g1], ['malika', 'Malika Yusupova', g2],
      ['bekzod', 'Bekzod Aliyev', g2], ['nilufar', 'Nilufar Saidova', g1], ['sardor', 'Sardor Ergashev', g2],
      ['madina', 'Madina Rasulova', g1], ['otabek', 'Otabek Qodirov', g2], ['zarina', 'Zarina Hamidova', g2],
    ];
    const demo = demoNames.map(([u, n, g], i) => addUser({ username: u, full_name: n, role: 'student', pw: 'Student12345!', group_id: g, student_code: String(++code), days: 28 - i }));
    // Sifat koeffitsiyenti: o'zlashtirish va davomat simulyatsiyasi uchun
    const quality = new Map([[student, 0.62], ...demo.map((id, i) => [id, [0.95, 0.85, 0.88, 0.6, 0.78, 0.45, 0.92, 0.66, 0.35][i]])]);

    /* ===== Fanlar va o'quv yuklamasi ===== */
    const discDefs = [
      { name: "Ta'lim nazariyasi", code: 'PED-301', dep: depPed, lec: T.karimov, pr: T.karimov },
      { name: 'Umumiy psixologiya', code: 'PSI-302', dep: depPsy, lec: T.rahimova, pr: T.rahimova },
      { name: 'Yosh davrlari psixologiyasi', code: 'PSI-303', dep: depPsy, lec: T.rahimova, pr: T.nazarova },
      { name: 'Pedagogik texnologiyalar va pedagogik mahorat', code: 'PED-304', dep: depPed, lec: T.aliyev, pr: T.aliyev },
      { name: 'Ijtimoiy psixologiya va pedagogik muloqot', code: 'PSI-305', dep: depPsy, lec: T.nazarova, pr: T.nazarova },
      { name: 'Psixodiagnostika va psixologik maslahat', code: 'PSI-306', dep: depPsy, lec: T.nazarova, pr: T.rahimova },
    ];
    const D = discDefs.map((d) => db.run(
      'INSERT INTO disciplines (department_id, code, name, credits, lecture_hours, practice_hours) VALUES (?, ?, ?, 5, 30, 30)', d.dep, d.code, d.name,
    ).lastInsertRowid);
    const loads = [];
    discDefs.forEach((d, i) => {
      for (const gid of [g1, g2]) {
        loads.push({ id: db.run('INSERT INTO teaching_loads (semester_id, discipline_id, group_id, teacher_id, lesson_type, hours) VALUES (?, ?, ?, ?, ?, 30)', semId, D[i], gid, d.lec, 'lecture').lastInsertRowid, disc: i, group: gid, type: 'lecture', teacher: d.lec });
        loads.push({ id: db.run('INSERT INTO teaching_loads (semester_id, discipline_id, group_id, teacher_id, lesson_type, hours) VALUES (?, ?, ?, ?, ?, 30)', semId, D[i], gid, d.pr, i % 2 ? 'seminar' : 'practice').lastInsertRowid, disc: i, group: gid, type: 'practice', teacher: d.pr });
      }
    });

    /* ===== Dars jadvali (to'qnashuvsiz, ma'ruzalar — potok) ===== */
    const slots = [];
    for (let wd = 1; wd <= 6; wd++) for (let p = 1; p <= 3; p++) slots.push([wd, p]);
    const place = (load, room, prefer = 0) => {
      for (let k = 0; k < slots.length; k++) {
        const [wd, p] = slots[(k + prefer) % slots.length];
        if (!uni.conflicts({ loadId: load.id, weekday: wd, pair: p, room, weekType: 'all' }).length) {
          db.run("INSERT INTO schedule (load_id, weekday, pair, room, week_type) VALUES (?, ?, ?, ?, 'all')", load.id, wd, p, room);
          return [wd, p];
        }
      }
      return null;
    };
    discDefs.forEach((d, i) => {
      const room = `A-${101 + (i % 3)}`;
      const lec1 = loads.find((l) => l.disc === i && l.group === g1 && l.type === 'lecture');
      const lec2 = loads.find((l) => l.disc === i && l.group === g2 && l.type === 'lecture');
      const at = place(lec1, room, i * 3);
      if (at) {
        const ok = !uni.conflicts({ loadId: lec2.id, weekday: at[0], pair: at[1], room, weekType: 'all' }).length;
        if (ok) db.run("INSERT INTO schedule (load_id, weekday, pair, room, week_type) VALUES (?, ?, ?, ?, 'all')", lec2.id, at[0], at[1], room);
        else place(lec2, room, i * 3 + 1);
      }
    });
    loads.filter((l) => l.type === 'practice').forEach((l, k) => place(l, `B-${201 + (k % 4)}`, (k * 5) % slots.length));

    /* ===== Kurslar: «Ta'lim nazariyasi» darsligi (A.I. Ashirova, 2025) asosida — uch rejimda ===== */
    const BOOK = require('./content/talim-nazariyasi.json');
    const allElements = { elementar: [], adaptive: [], neural: [] };
    const topicsByDisc = {};
    // Boshqa fanlar uchun dars mavzulari (davomat jurnali) — avvalgi kontent fayllaridan
    content.courses.forEach((c, ci) => { if (ci) topicsByDisc[ci] = c.modules.flatMap((m) => m.elements.map((e) => e.title.replace(/ \(qo'shimcha\)$/, ''))); });
    topicsByDisc[0] = BOOK.lessons.flatMap((l) => l.plans.map((p) => p.title));
    const badQ = [];
    const insQ = (eid, q, i) => {
      const r = C.cleanQuestion({ ...q, qtype: q.qtype || q.type });
      if (r.error) { badQ.push(r.error); return; }
      const f = C.dbFields(r.q);
      db.run('INSERT INTO element_questions (element_id, text, option1, option2, option3, option4, correct_option, explanation, qtype, data, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        eid, f.text, f.option1, f.option2, f.option3, f.option4, f.correct_option, f.explanation, f.qtype, f.data, i);
    };
    const bookCourse = (mode, title, description, level) => db.run(
      'INSERT INTO courses (mode, title, description, level, is_published, created_at, discipline_id, owner_id) VALUES (?, ?, ?, ?, 1, ?, ?, ?)',
      mode, title, description, level, ago(60), D[0], T.karimov,
    ).lastInsertRowid;
    const src = `Manba: ${BOOK.meta.author}. «${BOOK.meta.title}» darsligi. ${BOOK.meta.publisher}. ISBN ${BOOK.meta.isbn}.`;
    const modulesOf = {};
    for (const [mode, title, desc] of [
      ['elementar', "Ta'lim nazariyasi", `Fan 22 ta darsdan iborat; har bir dars rejalar va o'quv elementlariga bo'lingan. Har bir o'quv element testi 5 ta savoldan iborat va 0 dan 1 gacha baholanadi (qat'iymas mantiq). ${src}`],
      ['neural', "Ta'lim nazariyasi (neyrotarmoq)", `Majburiy (1) o'quv elementlari o'zlashtirilmaguncha ularga bog'liq elementlar yopiq turadi; bilim modeli va neyron tarmoq individual yo'lni tavsiya qiladi. ${src}`],
    ]) {
      const cid = bookCourse(mode, title, desc, 'intermediate');
      modulesOf[mode] = [];
      BOOK.lessons.forEach((l, li) => {
        const mid = db.run('INSERT INTO modules (course_id, title, description, sort_order) VALUES (?, ?, ?, ?)', cid, `${l.roman} bob. ${l.title}`, `Darslik, ${l.page}-bet`, li + 1).lastInsertRowid;
        modulesOf[mode].push(mid);
        l.plans.forEach((p, pi) => {
          const pid = db.run('INSERT INTO lesson_plans (module_id, title, sort_order) VALUES (?, ?, ?)', mid, `${p.num}. ${p.title}`, pi + 1).lastInsertRowid;
          p.elements.forEach((e, ei) => {
            const eid = db.run(
              "INSERT INTO elements (module_id, plan_id, title, content, is_essential, duration_min, sort_order, level, blocks) VALUES (?, ?, ?, '', ?, ?, ?, 0, ?)",
              mid, pid, `${p.num}.${ei + 1}. ${e.title}`, mode === 'neural' ? e.mandatory : 1, e.minutes, ei + 1, JSON.stringify(C.cleanBlocks(e.blocks)),
            ).lastInsertRowid;
            allElements[mode].push(eid);
            e.questions.forEach((q, qi) => insQ(eid, q, qi));
          });
        });
      });
    }
    {
      const cid = bookCourse('adaptive', "Ta'lim nazariyasi (adaptiv)", `Har bir dars uch darajada: oddiy (asosiy tushunchalar), o'rtacha (to'liq mazmun) va murakkab (tahlil, nazorat savollari, amaliy ish). Daraja testidan o'tgach keyingi daraja ochiladi. ${src}`, 'intermediate');
      modulesOf.adaptive = [];
      BOOK.lessons.forEach((l, li) => {
        const mid = db.run('INSERT INTO modules (course_id, title, description, sort_order) VALUES (?, ?, ?, ?)', cid, `${l.roman} bob. ${l.title}`, `Darslik, ${l.page}-bet`, li + 1).lastInsertRowid;
        modulesOf.adaptive.push(mid);
        l.levels.forEach((lv) => {
          const eid = db.run(
            "INSERT INTO elements (module_id, title, content, is_essential, duration_min, sort_order, level, blocks) VALUES (?, ?, '', 1, ?, ?, ?, ?)",
            mid, lv.title, lv.minutes, lv.level, lv.level, JSON.stringify(C.cleanBlocks(lv.blocks)),
          ).lastInsertRowid;
          allElements.adaptive.push(eid);
          lv.questions.forEach((q, qi) => insQ(eid, q, qi));
        });
      });
    }

    // Qo'shimcha: «Umumiy psixologiya» (Rahimova) — o'qituvchi konstruktorda tahrirlashi mumkin bo'lgan kichik kurs
    {
      const pc = content.courses[1];
      const cid = db.run('INSERT INTO courses (mode, title, description, level, is_published, created_at, discipline_id, owner_id) VALUES (?, ?, ?, ?, 1, ?, ?, ?)',
        'elementar', pc.title, pc.description, pc.level, ago(50), D[1], T.rahimova).lastInsertRowid;
      pc.modules.forEach((m, mi) => {
        const mid = db.run('INSERT INTO modules (course_id, title, description, sort_order) VALUES (?, ?, ?, ?)', cid, m.title, m.description || '', mi + 1).lastInsertRowid;
        const pid = db.run('INSERT INTO lesson_plans (module_id, title, sort_order) VALUES (?, ?, 1)', mid, 'Asosiy reja').lastInsertRowid;
        m.elements.forEach((e, ei) => {
          const eid = db.run('INSERT INTO elements (module_id, plan_id, title, content, is_essential, duration_min, sort_order) VALUES (?, ?, ?, ?, 1, ?, ?)', mid, pid, e.title, e.content, 15, ei + 1).lastInsertRowid;
          (e.questions || []).forEach((q, qi) => insQ(eid, { qtype: 'single', text: plain(q.text || q[0]), data: { options: (q.options || q.slice(1, 5)).map(plain), correct: (q.correct ?? q[5] ?? 1) - 1 } }, qi));
        });
      });
    }

    /* ===== Test banklari: darslik boblari bo'yicha + yakuniy test (darslikdagi test savollari) ===== */
    const closes = db.toSqlDate(new Date(`${semEnd}T18:00:00Z`));
    const elementarCourse = db.value("SELECT id FROM courses WHERE mode = 'elementar' ORDER BY id LIMIT 1");
    const subjectIds = BOOK.lessons.map((l, li) => {
      const sid = db.run(
        'INSERT INTO subjects (name, description, question_count, time_limit_min, discipline_id, owner_id, closes_at, max_attempts, course_id, module_id) VALUES (?, ?, ?, ?, ?, ?, ?, 3, ?, ?)',
        `${l.roman} bob. ${l.title}`, `«Ta'lim nazariyasi» darsligi, ${l.roman} bob bo'yicha oraliq nazorat testi.`, Math.min(15, l.bank.length), 20, D[0], T.karimov, closes, elementarCourse, modulesOf.elementar[li],
      ).lastInsertRowid;
      for (const q of l.bank) {
        db.run('INSERT INTO questions (subject_id, text, option1, option2, option3, option4, correct_option, level, coefficient, explanation) VALUES (?,?,?,?,?,?,?,?,?,?)',
          sid, q.text, ...q.options, q.correct + 1, q.level, q.level === 5 ? 1.5 : q.level === 4 ? 1.2 : 1, '');
      }
      return sid;
    });
    {
      const sid = db.run(
        'INSERT INTO subjects (name, description, question_count, time_limit_min, discipline_id, owner_id, closes_at, max_attempts, course_id) VALUES (?, ?, ?, ?, ?, ?, ?, 3, ?)',
        "Ta'lim nazariyasi — yakuniy test", "Darslikning «Test savollari» bo'limi va boblar bo'yicha savollar asosidagi yakuniy nazorat.", 25, 40, D[0], T.karimov, closes, elementarCourse,
      ).lastInsertRowid;
      const pool = BOOK.final_test.concat(BOOK.lessons.flatMap((l) => l.bank.filter((q, i) => i % 6 === 0)));
      for (const q of pool) {
        db.run('INSERT INTO questions (subject_id, text, option1, option2, option3, option4, correct_option, level, coefficient, explanation) VALUES (?,?,?,?,?,?,?,?,?,?)',
          sid, q.text, ...q.options, q.correct + 1, q.level, 1, '');
      }
      subjectIds.push(sid);
    }
    // Boshqa fanlarning test banklari (o'z o'qituvchilariga tegishli)
    [[1, T.rahimova], [2, T.rahimova], [3, T.aliyev]].forEach(([i, owner]) => {
      const sb = content.subjects[i];
      const sid = db.run('INSERT INTO subjects (name, description, question_count, time_limit_min, discipline_id, owner_id, closes_at, max_attempts) VALUES (?, ?, ?, ?, ?, ?, ?, 3)',
        sb.name, sb.description, sb.question_count, sb.time_limit_min, D[i], owner, closes).lastInsertRowid;
      for (const q of sb.questions) db.run('INSERT INTO questions (subject_id, text, option1, option2, option3, option4, correct_option, level, coefficient, explanation) VALUES (?,?,?,?,?,?,?,?,?,?)', sid, plain(q.text), ...q.options.map(plain), q.correct, q.level, q.coefficient, q.explanation || '');
    });

    /* ===== Topshiriqlar ===== */
    const asgDisc = [3, 3, 0, 4, 5, 0, 3, 2, 3, 3];
    const assignmentIds = content.assignments.map((a, i) => {
      const di = asgDisc[i];
      return db.run(
        'INSERT INTO assignments (title, task_type, description, deadline, created_by, created_at, discipline_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
        a.title, a.task_type, a.description, db.toSqlDate(new Date(Date.now() + a.days * 86400000)), discDefs[di].lec, ago(20 - i), D[di],
      ).lastInsertRowid;
    });

    /* ===== Materiallar (papkalar) ===== */
    const folderDisc = [0, 1, 0, 1, 0, 2, 3, 3, 4, 5];
    content.folders.forEach((f, i) => {
      const di = folderDisc[i];
      const fid = db.run('INSERT INTO folders (name, description, created_at, discipline_id, owner_id) VALUES (?, ?, ?, ?, ?)',
        f.name, f.description, ago(70 - i * 6), D[di], discDefs[di].lec).lastInsertRowid;
      for (const m of f.materials) {
        const up = writeUpload(m.file, m.body, discDefs[di].lec, 'auth');
        db.run('INSERT INTO materials (folder_id, title, file_id, is_assignment, uploaded_by, uploaded_at) VALUES (?, ?, ?, ?, ?, ?)',
          fid, m.title, up, m.is_assignment, discDefs[di].lec, ago(69 - i * 6));
      }
    });

    /* ===== Chatbot ===== */
    for (const [category, keyword, answer] of content.bot) db.run('INSERT INTO bot_knowledge (category, keyword, answer) VALUES (?, ?, ?)', category, keyword, answer);
    if (badQ.length) console.warn('Yaroqsiz savollar:', badQ.length, badQ.slice(0, 3));
    for (const g of BOOK.glossary) {
      if (g.def.length < 20) continue;
      db.run('INSERT INTO bot_knowledge (category, keyword, answer) VALUES (?, ?, ?)', "Ta'lim nazariyasi (glossariy)", g.term.toLowerCase(), `${g.term} — ${g.def} (A.I. Ashirova, «Ta'lim nazariyasi», glossariy)`);
    }
    db.run(`INSERT INTO bot_knowledge (category, keyword, answer) VALUES ('Platforma', 'dars jadvali, jadval', 'Dars jadvalingiz «Dars jadvali» bo''limida: kunlar va paralar bo''yicha, toq/juft haftalar ko''rsatilgan. Bugungi darslar bosh sahifada ham chiqadi.')`);
    db.run(`INSERT INTO bot_knowledge (category, keyword, answer) VALUES ('Platforma', 'davomat, nb, qoldirilgan', '«Davomatim» bo''limida har bir fan bo''yicha qatnashish foizi, sababsiz (NB) va sababli qoldirilgan darslar ko''rsatiladi. Har bir para — 2 akademik soat.')`);
    db.run(`INSERT INTO bot_knowledge (category, keyword, answer) VALUES ('Baholash', 'qaydnoma, jn, on, yn, reyting qaydnomasi', 'Reyting qaydnomasi: Joriy nazorat (JN) 40, Oraliq nazorat (ON) 30, Yakuniy nazorat (YN) 30 ball — jami 100. 86+ a''lo, 71+ yaxshi, 55+ qoniqarli. Yakuniyga ruxsat uchun JN+ON kamida 55% bo''lishi kerak. «Baholarim» bo''limida ko''ring.')`);

    /* ===== Davomat (semestr boshidan kechagacha) ===== */
    const allStudents = [student, ...demo];
    const groupOf = new Map(db.all("SELECT id, group_id FROM users WHERE role = 'student'").map((u) => [u.id, u.group_id]));
    const sched = db.all('SELECT s.*, l.group_id, l.teacher_id FROM schedule s JOIN teaching_loads l ON l.id = s.load_id');
    const discOfLoad = new Map(loads.map((l) => [l.id, l.disc]));
    const topicIdx = {};
    for (let d = semStart; d < today; d = uni.addDays(d, 1)) {
      const wd = uni.weekdayOf(d);
      if (wd > 6 || uni.holidayOn(d)) continue;
      for (const s of sched.filter((x) => x.weekday === wd)) {
        const di = discOfLoad.get(s.load_id);
        topicIdx[s.load_id] = (topicIdx[s.load_id] || 0) + 1;
        const topics = topicsByDisc[di] || [];
        const topic = topics[(topicIdx[s.load_id] - 1) % Math.max(1, topics.length)] || '';
        const sid = db.run('INSERT INTO attendance_sessions (load_id, schedule_id, date, pair, topic, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          s.load_id, s.id, d, s.pair, topic, s.teacher_id, `${d} 09:00:00`).lastInsertRowid;
        for (const st of allStudents.filter((u) => groupOf.get(u) === s.group_id)) {
          const q = quality.get(st);
          const r = rnd();
          const absentP = 0.02 + (1 - q) * 0.22;
          const status = r < absentP ? 'absent' : r < absentP + 0.03 ? 'excused' : r < absentP + 0.08 ? 'late' : 'present';
          db.run('INSERT INTO attendance (session_id, student_id, status) VALUES (?, ?, ?)', sid, st, status);
        }
      }
    }

    /* ===== Qaydnomalar: JN va ON (semestr davom etmoqda — YN hali qo'yilmagan) ===== */
    const scale = uni.gradeScale();
    for (const st of allStudents) {
      const q = quality.get(st);
      D.forEach((did, i) => {
        const jitter = () => (rnd() - 0.5) * 0.2;
        const jn = Math.max(0, Math.min(scale.jn, Math.round((q + jitter()) * scale.jn)));
        const on = i < 4 ? Math.max(0, Math.min(scale.on, Math.round((q + jitter()) * scale.on))) : null;
        db.run('INSERT INTO grades (semester_id, discipline_id, student_id, jn, on_ball, yn, updated_by) VALUES (?, ?, ?, ?, ?, NULL, ?)',
          semId, did, st, jn, on, discDefs[i].lec);
      });
    }

    /* ===== Onlayn platforma faolligi ===== */
    const complete = (uid, eid, daysAgo, score = null) => db.run(
      'INSERT OR IGNORE INTO progress (user_id, element_id, completed, attempts, completed_at, updated_at, score, last_score) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      uid, eid, score === null || score >= 0.6 ? 1 : 0, 1 + (eid % 2), score === null || score >= 0.6 ? ago(daysAgo, eid % 9) : null, ago(daysAgo, eid % 9), score, score,
    );
    // Fuzzy ball (0, 0.2 … 1): o'zlashtirish sifatiga bog'liq
    const fuzzyScore = (uid) => { const q = quality.get(uid) ?? 0.6; const k = Math.max(0, Math.min(5, Math.round(q * 5 + (rnd() - 0.45) * 2.2))); return k / 5; };
    const exam = (uid, sid, type, score, correct, total, grade, daysAgo) => db.run(
      `INSERT INTO exam_sessions (user_id, subject_id, exam_type, started_at, finished_at, is_finished, planned_questions, total_questions,
         correct_answers, score, raw_points, max_points, final_grade, focus_lost) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 100, ?, ?)`,
      uid, sid, type, ago(daysAgo, 1), ago(daysAgo), total, total, correct, score, score, grade, Math.floor(rnd() * 2),
    );
    const submit = (uid, aid, grade, daysAgo) => {
      const up = writeUpload(`javob_${uid}_${aid}.docx`, `Talaba javobi #${uid}-${aid}\n`, uid, 'private');
      const a = db.get('SELECT created_by FROM assignments WHERE id = ?', aid);
      db.run(
        `INSERT INTO submissions (assignment_id, user_id, file_id, comment, grade, teacher_comment, graded_at, graded_by, is_graded, submitted_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        aid, uid, up, 'Topshiriq bajarildi.', grade, grade !== null ? "Yaxshi ish! Nazariy asoslashni kuchaytiring." : '',
        grade !== null ? ago(Math.max(0, daysAgo - 1)) : null, grade !== null ? a.created_by : null, grade !== null ? 1 : 0, ago(daysAgo), ago(daysAgo),
      );
    };

    allElements.elementar.slice(0, 14).forEach((e, i) => complete(student, e, 12 - (i % 12), [1, 0.8, 1, 0.6, 0.8, 1, 0.4, 0.8, 1, 0.6, 0.8, 0.2, 1, 0.8][i]));
    allElements.adaptive.slice(0, 3).forEach((e, i) => complete(student, e, 5 - i));
    allElements.neural.slice(0, 2).forEach((e, i) => complete(student, e, 3 - i));
    exam(student, subjectIds[0], 'simple', 55, 11, 20, 2, 4);
    submit(student, assignmentIds[0], 78, 3);
    submit(student, assignmentIds[5], null, 1);

    const profiles = [
      { el: 1.0, ad: 0.9, ne: 1.0, ex: [[0, 'coefficient', 92, 18, 20, 5], [1, 'simple', 85, 17, 20, 4]], sub: [[0, 96], [1, 92], [5, 95]] },
      { el: 0.8, ad: 1.0, ne: 0.7, ex: [[2, 'adaptive', 80, 16, 20, 5]], sub: [[0, 88], [2, 84]] },
      { el: 0.9, ad: 0.6, ne: 0.8, ex: [[1, 'simple', 75, 15, 20, 4], [3, 'coefficient', 78, 15, 20, 4]], sub: [[0, 90], [6, null]] },
      { el: 0.5, ad: 0.3, ne: 0.4, ex: [[0, 'simple', 60, 12, 20, 3]], sub: [[1, 70]] },
      { el: 0.7, ad: 0.5, ne: 0.6, ex: [[3, 'adaptive', 70, 14, 20, 4]], sub: [[2, 82], [5, null]] },
      { el: 0.3, ad: 0.1, ne: 0.2, ex: [[1, 'simple', 45, 9, 20, 2]], sub: [[0, 65]] },
      { el: 1.0, ad: 0.7, ne: 0.9, ex: [[0, 'adaptive', 85, 17, 20, 5], [2, 'simple', 80, 16, 20, 4]], sub: [[0, 94], [3, 89]] },
      { el: 0.6, ad: 0.4, ne: 0.5, ex: [[2, 'coefficient', 66, 13, 20, 3]], sub: [[1, null]] },
      { el: 0.2, ad: 0.0, ne: 0.1, ex: [], sub: [] },
    ];
    demo.forEach((uid, i) => {
      const p = profiles[i];
      // Semestr davomida: elementar fanning ~1/4 qismi, adaptivning ~1/3 qismi o'rganilgan
      allElements.elementar.slice(0, Math.round(60 * p.el)).forEach((e, k) => complete(uid, e, 14 - (k % 12), fuzzyScore(uid)));
      allElements.adaptive.slice(0, Math.round(24 * p.ad)).forEach((e, k) => complete(uid, e, 14 - (k % 12), 0.6 + Math.round(rnd() * 2) * 0.2));
      p.ex.forEach(([si, type, score, c, t, g], k) => exam(uid, subjectIds[si], type, score, c, t, g, 9 - k * 3));
      p.sub.forEach(([ai, g], k) => submit(uid, assignmentIds[ai], g, 7 - k));
    });

    /* ===== Universitet modullari: o'quv reja, oldingi semestrlar, qarzlar, imtihonlar, moliya, turar joy, kadrlar, buyruqlar ===== */
    require('./seed-extra')({
      db, uni, today, y, autumn, semStart, semEnd, semId, prevId, prevStart, D, discDefs, loads, demo, student, admin, T,
      g1, g2, dir1, depPed, depPsy, quality, subjectIds, rnd, ago, writeUpload,
    });

    /* ===== Ilmiy-tahliliy modullar: neyrotarmoq tarixi, IRT, pedagogik tajriba (sintetik demo) ===== */
    require('./seed-science')({ db, semId, D, T, student, demo, quality, subjectIds, dir1: dirInf, today, hash: hashSync('Student12345!') });
    require('./seed-office')({ db, uni, semId, prevId, D, T, admin, student, demo, quality, rnd, ago, dir1, dirMag, dirInf, depPed, depInf, g1, g2, today, hash: hashSync('Staff12345!'), studentHash: hashSync('Student12345!') });

    /* ===== Bildirishnomalar va audit ===== */
    const firstTask = content.assignments[0].title.replace(/'/g, "''");
    db.run(`INSERT INTO notifications (user_id, title, body, link, created_at) VALUES (?, 'Javobingiz baholandi', '«${firstTask}» — 78 ball', ?, ?)`, student, `/practical/${assignmentIds[0]}`, ago(2));
    db.run("INSERT INTO notifications (user_id, title, body, link, created_at) VALUES (?, 'Xush kelibsiz!', 'Dars jadvali, davomat va baholaringiz kabinetingizda.', '/dashboard', ?)", student, ago(25));
    db.run("INSERT INTO notifications (user_id, title, body, link, created_at) VALUES (?, 'Yangi javob', 'Usman Niyazbekov: «Referat: Sharq mutafakkirlarining pedagogik merosi»', '/teacher/grading', ?)", T.karimov, ago(1));
    db.run("INSERT INTO notifications (user_id, title, body, link, created_at) VALUES (?, 'Tizim tayyor', 'Universitet tuzilmasi, jadval va demo ma''lumotlar yuklandi.', '/admin', ?)", admin, ago(0));
    db.run("INSERT INTO password_requests (username, user_id, note, created_at) VALUES ('otabek', ?, 'PP-22 guruhi, parolni unutdim', ?)", demo[7], ago(0, 2));
    db.run("INSERT INTO audit_log (user_id, action, entity, details, created_at) VALUES (?, 'settings', '', 'Boshlang''ich sozlash', ?)", admin, ago(0, 3));
  });

  console.log("[seed] Tayyor. Kirish ma'lumotlari:");
  console.log('   admin      / Admin12345!    — Anorgul Ashirova (bosh administrator)');
  console.log('   usman      / Usman12345!    — Usman Niyazbekov (test talaba, PP-21)');
  console.log("   teacher    / Teacher12345!  — Karimov D.A. (o'qituvchi)");
  console.log("   g.rahimova, sh.aliyev, f.nazarova / Teacher12345! — boshqa o'qituvchilar");
  console.log('   rektor, dekan, registrator, kadrlar, buxgalter, tyutor, metodist / Staff12345! — xodim rollari');
}

module.exports = { seed };

if (require.main === module) seed();
