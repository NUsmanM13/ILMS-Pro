'use strict';
/**
 * Demo ma'lumotlar — universitet boshqaruvi bo'limlari (5.0):
 * xodim rollari, talabalarning shaxsiy/kontingent maydonlari, qabul kvotalari, magistratura, bitiruvchilar va diplomlar,
 * malaka oshirish, attestatsiya, nashrlar, stipendiya, elektron arizalar, so'rovnomalar, ijtimoiy faollik.
 */
module.exports = function seedOffice(c) {
  const { db, D, T, admin, student, demo, rnd, ago, dirMag, dirInf, depPed, depInf, hash, studentHash } = c;
  const R = () => rnd();
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const now = Date.now();
  const sqlAt = (ms) => db.toSqlDate(new Date(ms));
  const DAY = 86400000;

  /* ---------- Xodimlar (rollar) ---------- */
  const staff = {};
  const addStaff = (username, full_name, role, position, dep = null) => {
    staff[role] = db.run(
      `INSERT INTO users (username, full_name, email, role, password_hash, created_at, department_id, position, staff_role, gender, hire_date)
       VALUES (?, ?, ?, 'admin', ?, ?, ?, ?, ?, ?, ?)`,
      username, full_name, `${username}@ilms.uz`, hash, ago(120), dep, position, role, /a$/.test(full_name.split(' ')[0]) || /ova$/.test(full_name.split(' ')[0]) ? 'f' : 'm', '2015-09-01',
    ).lastInsertRowid;
  };
  addStaff('rektor', 'Yo‘ldoshev Baxtiyor Karimovich', 'rector', 'Rektor');
  addStaff('dekan', 'Sobirov Bahodir Tolibovich', 'dean', 'Pedagogika va psixologiya fakulteti dekani');
  addStaff('registrator', 'Qosimova Dilfuza Anvarovna', 'registrar', 'Registrator ofisi rahbari');
  addStaff('kadrlar', 'Ibragimov Rustam Olimovich', 'hr', 'Kadrlar bo‘limi boshlig‘i');
  addStaff('buxgalter', 'Tursunova Nodira Saidovna', 'accountant', 'Bosh buxgalter');
  addStaff('tyutor', 'Ergasheva Malika Rustamovna', 'tutor', 'Tyutor');
  addStaff('metodist', 'Rahmonov Ulug‘bek Shavkatovich', 'methodist', 'O‘quv-uslubiy bo‘lim metodisti');
  // Tyutorga informatika guruhlari biriktiriladi
  db.run("UPDATE groups SET curator_id = ? WHERE name IN ('IOM-23', 'IOM-24')", staff.tutor);
  // Informatika kafedrasi o'qituvchisi
  const infTeacher = db.run(
    `INSERT INTO users (username, full_name, email, role, password_hash, created_at, department_id, position, degree, academic_title, gender, hire_date, rate, employment)
     VALUES ('s.xolmatov', 'Xolmatov Sardor Rasulovich', 's_xolmatov@ilms.uz', 'teacher', ?, ?, ?, 'Kafedra mudiri, dotsent', 'phd', 'docent', 'm', '2012-09-01', 1, 'main')`,
    hash, ago(200), depInf,
  ).lastInsertRowid;
  db.run("UPDATE users SET password_hash = (SELECT password_hash FROM users WHERE username = 'teacher') WHERE id = ?", infTeacher);

  /* ---------- Talabalar: kontingent maydonlari ---------- */
  const REG = ['toshkent_sh', 'toshkent', 'samarqand', 'buxoro', 'xorazm', 'fargona', 'andijon', 'namangan', 'qashqadaryo', 'surxondaryo', 'navoiy', 'jizzax', 'sirdaryo', 'qoraqalpogiston'];
  const students = db.all("SELECT id, full_name, gender, funding FROM users WHERE role = 'student'");
  students.forEach((s, i) => {
    const pinfl = String(30000000000000 + Math.floor(R() * 69999999999999)).slice(0, 14);
    const cit = i % 29 === 7 ? 'TJ' : i % 31 === 11 ? 'KZ' : i % 37 === 5 ? 'AF' : 'UZ';
    db.run(
      `UPDATE users SET region = ?, edu_form = ?, citizenship = ?, pinfl = ?, passport = ?, social_category = ?, address = ?,
         gender = CASE WHEN gender = '' THEN ? ELSE gender END, funding = CASE WHEN funding = '' THEN ? ELSE funding END,
         birth_date = CASE WHEN birth_date = '' THEN ? ELSE birth_date END WHERE id = ?`,
      pick(REG), i % 17 === 3 ? 'sirtqi' : i % 23 === 5 ? 'kechki' : 'kunduzgi', cit, pinfl, `A${String.fromCharCode(65 + (i % 26))}${String(1000000 + Math.floor(R() * 8999999))}`,
      i % 19 === 4 ? 'orphan' : i % 13 === 6 ? 'low_income' : i % 21 === 2 ? 'youth' : '', `${pick(['Mustaqillik', 'Navoiy', 'Amir Temur', 'Bobur', 'Ibn Sino'])} ko‘chasi, ${1 + (i % 80)}-uy`,
      /a$/.test((s.full_name.split(' ')[0] || '')) ? 'f' : 'm', i % 3 === 0 ? 'grant' : 'contract', `${2003 + (i % 4)}-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 27)).padStart(2, '0')}`, s.id,
    );
  });
  db.run("UPDATE users SET funding = 'grant' WHERE username IN ('usman', 'dilnoza', 'malika', 'madina')");

  /* ---------- Qabul kvotalari ---------- */
  const y = new Date().getFullYear();
  const dirs = db.all('SELECT id FROM directions');
  const OF = require('../src/routes/office');
  dirs.forEach((d, i) => {
    const qid = db.run("INSERT INTO admission_quotas (year, direction_id, edu_form, grant_count, contract_count) VALUES (?, ?, 'kunduzgi', ?, ?)", y, d.id, 15 + i * 5, 60 + i * 20).lastInsertRowid;
    if (i < 2) {
      const q = db.get('SELECT q.*, d.code AS direction_code FROM admission_quotas q LEFT JOIN directions d ON d.id = q.direction_id WHERE q.id = ?', qid);
      const at = ago(10 - i);
      const h = OF.quotaHash(q);
      db.run('UPDATE admission_quotas SET status = ?, signed_by = ?, signed_by_id = ?, signed_at = ?, doc_hash = ?, signature = ? WHERE id = ?',
        i === 0 ? 'sent' : 'signed', 'Yo‘ldoshev Baxtiyor Karimovich', staff.rector, at, h, OF.quotaSignature(h, staff.rector, at), qid);
      db.run("INSERT INTO admission_quotas (year, direction_id, edu_form, grant_count, contract_count) VALUES (?, ?, 'sirtqi', 0, ?)", y, d.id, 40 + i * 10);
    }
  });

  /* ---------- Magistratura ---------- */
  const gM = db.run("INSERT INTO groups (direction_id, name, course_year, language) VALUES (?, 'PNT-M1', 1, 'uz')", dirMag).lastInsertRowid;
  const mags = [['Sayyora Abdurahmonova', 'Raqamli ta’lim muhitida bo‘lajak o‘qituvchilarning didaktik kompetentsiyasini rivojlantirish', 'research', 45],
    ['Jahongir Nurmatov', 'Gamifikatsiya vositalari asosida o‘quvchilarning bilish faolligini oshirish', 'draft', 70],
    ['Muxlisa Tojiboyeva', 'Blum taksonomiyasi asosida o‘quv maqsadlarini loyihalash metodikasi', 'literature', 25]];
  mags.forEach(([n, topic, stage, prog], i) => {
    const uname = n.split(' ')[0].toLowerCase() + '.m';
    const id = db.run(
      `INSERT INTO users (username, full_name, email, role, password_hash, created_at, group_id, student_code, gender, funding, edu_form, enroll_year)
       VALUES (?, ?, ?, 'student', ?, ?, ?, ?, ?, 'contract', 'kunduzgi', ?)`,
      uname, n, `${uname}@ilms.uz`, studentHash, ago(100), gM, String(3412700100 + i), /a$/.test(n.split(' ')[0]) ? 'f' : 'm', y - 1,
    ).lastInsertRowid;
    db.run('INSERT INTO master_theses (student_id, topic, supervisor_id, stage, progress, predefense_date, defense_date) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id, topic, [T.karimov, T.nazarova, T.aliyev][i], stage, prog, `${y + 1}-04-${10 + i}`, `${y + 1}-06-${5 + i}`);
  });

  /* ---------- Bitiruvchilar va diplomlar ---------- */
  const gG = db.run("INSERT INTO groups (direction_id, name, course_year, language) VALUES ((SELECT id FROM directions WHERE name = 'Pedagogika va psixologiya'), 'PP-19', 4, 'uz')").lastInsertRowid;
  const grads = ['Shahzoda Murodova', 'Akmal Raximov', 'Nodira Xasanova', 'Behruz Olimov', 'Gulchehra Islomova'];
  grads.forEach((n, i) => {
    const uname = n.split(' ')[0].toLowerCase() + '.b';
    const id = db.run(
      `INSERT INTO users (username, full_name, email, role, password_hash, created_at, group_id, student_code, gender, funding, status, is_active, enroll_year)
       VALUES (?, ?, ?, 'student', ?, ?, ?, ?, ?, ?, 'graduated', 0, ?)`,
      uname, n, `${uname}@ilms.uz`, studentHash, ago(1500), gG, String(3412100100 + i), /a$/.test(n.split(' ')[0]) ? 'f' : 'm', i % 2 ? 'contract' : 'grant', y - 5,
    ).lastInsertRowid;
    db.run("INSERT INTO diplomas (student_id, series, number, reg_number, issued_at, honors, qualification) VALUES (?, 'B', ?, ?, ?, ?, 'Pedagogika va psixologiya bakalavri')",
      id, String(1234560 + i), `PU-${y - 1}-${String(101 + i).padStart(4, '0')}`, `${y - 1}-07-0${1 + (i % 5)}`, i === 0 || i === 2 ? 1 : 0);
  });

  /* ---------- Kadrlar: ilmiy daraja, malaka oshirish, attestatsiya, nashrlar ---------- */
  const teachers = db.all("SELECT id FROM users WHERE role = 'teacher'").map((t) => t.id);
  const TR = [['Raqamli pedagogika va elektron ta’lim platformalari', 'Bosh ilmiy-metodik markaz', 144], ['Kredit-modul tizimida o‘qitish metodikasi', 'Oliy ta’lim tizimi pedagog kadrlarini qayta tayyorlash markazi', 72],
    ['Pedagogik tajriba-sinov va matematik statistika', 'O‘zMU malaka oshirish markazi', 36], ['Sun’iy intellekt ta’limda', 'IT Park Academy', 72]];
  teachers.forEach((tid, i) => {
    db.run('UPDATE users SET degree = CASE WHEN degree = \'\' THEN ? ELSE degree END, academic_title = CASE WHEN academic_title = \'\' THEN ? ELSE academic_title END, rate = COALESCE(rate, ?), employment = CASE WHEN employment = \'\' THEN \'main\' ELSE employment END, hire_date = CASE WHEN hire_date = \'\' THEN ? ELSE hire_date END WHERE id = ?',
      i % 3 === 0 ? 'phd' : i % 3 === 1 ? '' : 'dsc', i % 2 ? 'docent' : '', [1, 1, 0.5, 1, 1.25][i % 5], `${2008 + i * 2}-09-01`, tid);
    for (let k = 0; k < 1 + (i % 3); k++) {
      const t = TR[(i + k) % TR.length];
      const end = new Date(now - (60 + k * 400 + i * 30) * DAY);
      db.run('INSERT INTO staff_trainings (user_id, title, organization, start_date, end_date, hours, certificate) VALUES (?, ?, ?, ?, ?, ?, ?)',
        tid, t[0], t[1], sqlAt(end.getTime() - 14 * DAY).slice(0, 10), sqlAt(end.getTime()).slice(0, 10), t[2], `MO-${end.getFullYear()}-${1000 + i * 10 + k}`);
    }
    db.run('INSERT INTO attestations (user_id, date, result, next_date, commission) VALUES (?, ?, ?, ?, ?)',
      tid, `${y - 1}-0${3 + (i % 5)}-15`, i === 3 ? 'conditional' : 'passed', `${y + 4}-0${3 + (i % 5)}-15`, 'Universitet attestatsiya komissiyasi');
    if (!db.value('SELECT COUNT(*) FROM publications WHERE author_id = ?', tid)) {
      db.run("INSERT INTO publications (title, author_id, kind, venue, year, indexing) VALUES (?, ?, 'article', ?, ?, ?)",
        'Bo‘lajak o‘qituvchilarning kasbiy kompetentsiyalarini rivojlantirishda raqamli texnologiyalar', tid, 'Pedagogik mahorat jurnali', y, i % 2 ? 'oak' : 'local');
    }
  });

  /* ---------- Elektron arizalar ---------- */
  const st = db.all("SELECT u.id FROM users u WHERE u.role = 'student' AND u.is_active = 1 ORDER BY u.id LIMIT 30").map((x) => x.id);
  const APPS = [['reference', '', 'approved', 'Ma’lumotnoma tayyor.'], ['academic_leave', 'Sog‘lig‘im sababli 2026-2027 o‘quv yilida akademik ta’til berishingizni so‘rayman. Tibbiy xulosa ilova qilinadi.', 'review', ''],
    ['dorm', 'Viloyatdan kelganim sababli talabalar turar joyidan o‘rin ajratishingizni so‘rayman.', 'new', ''], ['grant', 'A’lo baholarim asosida davlat granti o‘rniga o‘tkazishingizni so‘rayman.', 'rejected', 'Grant o‘rinlari semestr yakunida taqsimlanadi — qayta ariza bering.'],
    ['reference', '', 'new', ''], ['transfer', 'Oilaviy sharoitim sababli o‘qishimni sirtqi ta’lim shakliga ko‘chirishingizni so‘rayman.', 'new', ''], ['retake', '«Umumiy psixologiya» fanidan qayta o‘qishga ruxsat so‘rayman.', 'approved', 'Ruxsat berildi, to‘lov kvitansiyasini taqdim eting.']];
  APPS.forEach(([kind, body, status, resp], i) => {
    const sid = i === 0 ? student : st[(i * 5) % st.length];
    const id = db.run('INSERT INTO applications (student_id, kind, body, status, response, created_at) VALUES (?, ?, ?, ?, ?, ?)', sid, kind, body, status, resp, ago(12 - i)).lastInsertRowid;
    if (status !== 'new') db.run("UPDATE applications SET handled_by = ?, handled_at = ?, number = ? WHERE id = ?", staff.registrar, ago(10 - i), status === 'approved' ? `ARZ-${y}-${String(id).padStart(5, '0')}` : '', id);
  });

  /* ---------- So'rovnomalar ---------- */
  const crypto = require('crypto');
  const config = require('../src/config');
  const resp = (uid, sid) => crypto.createHmac('sha256', config.secret).update(`${sid}:${uid}`).digest('hex').slice(0, 32);
  const mkSurvey = (title, desc, teacherId, qs) => {
    const sid = db.run("INSERT INTO surveys (title, description, audience, teacher_id, is_anonymous, is_active, created_by, created_at) VALUES (?, ?, 'student', ?, 1, 1, ?, ?)", title, desc, teacherId, admin, ago(20)).lastInsertRowid;
    return { sid, qids: qs.map(([kind, text, opts], i) => db.run('INSERT INTO survey_questions (survey_id, text, kind, options, sort_order) VALUES (?, ?, ?, ?, ?)', sid, text, kind, opts || '', i).lastInsertRowid), qs };
  };
  const scaleQs = [['scale', 'Mavzular tushunarli va izchil tushuntiriladi'], ['scale', 'O‘qituvchi zamonaviy (interfaol, raqamli) usullardan foydalanadi'], ['scale', 'Baholash adolatli va mezonlari oldindan ma’lum'],
    ['scale', 'Darslarda mustaqil fikrlashga undaladi'], ['choice', 'Darslarga qatnashishingiz', 'Har doim;Ko‘pincha;Ba’zan'], ['text', 'Taklif va istaklaringiz']];
  const tq = new Map([[T.karimov, 0.85], [T.rahimova, 0.7], [T.aliyev, 0.6], [T.nazarova, 0.78]]);
  for (const [tid, q] of tq) {
    const name = db.value('SELECT full_name FROM users WHERE id = ?', tid);
    const s = mkSurvey(`O‘qituvchi talaba nigohida: ${name}`, 'Anonim so‘rovnoma. Natijalar o‘qituvchi KPI reytingida hisobga olinadi.', tid, scaleQs);
    const voters = db.all("SELECT id FROM users WHERE role = 'student' AND is_active = 1 ORDER BY id").map((x) => x.id).filter((_, i) => i % 2 === (tid % 2)).slice(0, 26);
    for (const uid of voters) {
      if (uid === student) continue;
      const ans = {};
      s.qs.forEach(([kind], i) => {
        if (kind === 'scale') ans[s.qids[i]] = Math.max(1, Math.min(5, Math.round(1 + q * 4 + (R() - 0.5) * 1.8)));
        else if (kind === 'choice') ans[s.qids[i]] = R() < q ? 0 : R() < 0.6 ? 1 : 2;
        else if (R() < 0.25) ans[s.qids[i]] = pick(['Amaliy mashg‘ulotlar ko‘proq bo‘lsin', 'Elektron kursdagi testlar foydali', 'Juda yoqdi, rahmat', 'Mustaqil ish uchun ko‘proq vaqt kerak']);
      });
      db.run('INSERT OR IGNORE INTO survey_responses (survey_id, respondent, answers, created_at) VALUES (?, ?, ?, ?)', s.sid, resp(uid, s.sid), JSON.stringify(ans), ago(Math.floor(R() * 15)));
    }
  }
  mkSurvey('Ta’lim sifati va xizmatlar (semestr yakuni)', 'Kutubxona, elektron platforma, dars jadvali va turar joy xizmatlari bo‘yicha fikringiz.', null,
    [['scale', 'Elektron ta’lim platformasi (ILMS) qulay'], ['scale', 'Dars jadvali qulay tuzilgan'], ['choice', 'Eng ko‘p foydalanadigan rejim', 'Elementar;Adaptiv;Neyrotarmoq'], ['text', 'Takliflaringiz']]);

  /* ---------- Ijtimoiy faollik ---------- */
  const SOC = [['spiritual', '«Ma’naviyat oyligi» tadbirida ma’ruza'], ['sport', 'Universitet futbol turniri'], ['science', 'Respublika talabalar ilmiy-amaliy konferensiyasi'], ['volunteer', '«Mehr-shafqat» volontyorlik aksiyasi'],
    ['culture', '«Iste’dodlar festivali»da ishtirok'], ['reading', '«Kitobxon talaba» tanlovi'], ['community', '«Yashil makon» ko‘chat ekish aksiyasi'], ['science', 'Informatika fanidan olimpiada']];
  const allSt = db.all("SELECT id FROM users WHERE role = 'student' AND is_active = 1").map((x) => x.id);
  allSt.forEach((uid, i) => {
    const n = Math.floor(R() * 4);
    for (let k = 0; k < n; k++) {
      const [cat, title] = SOC[(i + k * 3) % SOC.length];
      const status = R() < 0.75 ? 'verified' : R() < 0.5 ? 'pending' : 'rejected';
      db.run('INSERT INTO social_activities (student_id, category, title, date, points, status, verified_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        uid, cat, title, sqlAt(now - (5 + Math.floor(R() * 80)) * DAY).slice(0, 10), cat === 'science' ? 5 : 2 + Math.floor(R() * 3), status, status === 'pending' ? null : staff.tutor, ago(5));
    }
  });
  db.run("INSERT INTO social_activities (student_id, category, title, date, points, status) VALUES (?, 'science', 'Talabalar ilmiy jamiyati yig‘ilishida ma’ruza', ?, 3, 'pending')", student, sqlAt(now - 3 * DAY).slice(0, 10));

  /* ---------- Stipendiya (joriy oy) ---------- */
  const { stipendCandidates } = require('../src/routes/office');
  const month = new Date().toISOString().slice(0, 7);
  const prevMonth = new Date(new Date().setUTCDate(0)).toISOString().slice(0, 7);
  for (const s of stipendCandidates().rows) {
    if (!s.kind) continue;
    db.run('INSERT OR IGNORE INTO stipends (student_id, month, kind, amount, paid) VALUES (?, ?, ?, ?, 1)', s.id, prevMonth, s.kind, s.amount);
    db.run('INSERT OR IGNORE INTO stipends (student_id, month, kind, amount, paid) VALUES (?, ?, ?, ?, 0)', s.id, month, s.kind, s.amount);
  }
  void D; void depPed; void dirInf; void demo;
};
