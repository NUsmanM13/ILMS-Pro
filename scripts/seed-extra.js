'use strict';
/**
 * Demo ma'lumotlar — universitet modullari (4.0):
 * o'quv reja (8 semestr), oldingi semestrlar baholari, akademik qarzlar va qayta topshirish, fanga xos shkala (ON1+ON2),
 * imtihonlar jadvali, jadval o'zgarishlari, ma'lumotnomalar, apellyatsiya, kontrakt va to'lovlar, turar joy,
 * kadrlar ma'lumotlari, ilmiy ishlar, buyruqlar, proktoring.
 */
module.exports = function seedExtra(c) {
  const { db, uni, today, semStart, semEnd, semId, prevId, prevStart, D, discDefs, demo, student, admin, T, g1, g2, dir1, depPed, depPsy, quality, subjectIds, rnd, ago, writeUpload } = c;
  const allStudents = [student, ...demo];
  const g3 = db.value("SELECT id FROM groups WHERE name = 'PP-25'");
  const semName = (start) => {
    const yy = +start.slice(0, 4);
    return +start.slice(5, 7) >= 8 ? `${yy}–${yy + 1} o'quv yili, kuzgi semestr` : `${yy - 1}–${yy} o'quv yili, bahorgi semestr`;
  };
  const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(v * 10) / 10));

  /* ---------- Oldingi semestrlar (3-kurs kuzgi = 5-semestr; 1–4 semestrlar o'tgan) ---------- */
  const past = { 4: prevId };
  for (const no of [3, 2, 1]) {
    const start = uni.addDays(prevStart, -26 * 7 * (4 - no));
    past[no] = db.run('INSERT INTO semesters (name, start_date, end_date, is_current) VALUES (?, ?, ?, 0)', semName(start), start, uni.addDays(start, 20 * 7)).lastInsertRowid;
  }

  /* ---------- Fanlar va o'quv reja (240 kredit) ---------- */
  const PLAN = {
    1: [['Falsafa', 6], ["O'zbekistonning eng yangi tarixi", 6], ['Xorijiy til (ingliz tili) I', 6], ['Pedagogikaga kirish', 6], ['Informatika va axborot texnologiyalari', 6]],
    2: [["Ta'lim tarixi va pedagogik fikrlar", 6], ['Psixologiyaga kirish', 6], ['Xorijiy til (ingliz tili) II', 6], ['Odam anatomiyasi va fiziologiyasi', 6], ['Huquqshunoslik', 6]],
    3: [['Didaktika', 6], ['Rivojlanish psixologiyasi', 6], ['Tarbiya nazariyasi va metodikasi', 6], ['Pedagogik psixologiya', 6], ['Sotsiologiya', 6]],
    4: [['Maxsus pedagogika', 6], ['Shaxs psixologiyasi', 6], ["Ta'lim menejmenti", 6], ['Kognitiv psixologiya', 6], ['Ilmiy tadqiqot metodologiyasi', 6]],
    6: [['Oila pedagogikasi va psixologiyasi', 6], ["Inklyuziv ta'lim", 6], ['Psixologik treninglar', 6], ["Ta'limda raqamli texnologiyalar", 6], ['Kasbiy etika', 6]],
    7: [['Pedagogik kvalimetriya', 6], ['Konfliktologiya', 6], ['Qiyosiy pedagogika', 6], ['Pedagogik amaliyot', 12]],
    8: [['Ta\'lim sifatini boshqarish', 6], ['Bitiruv oldi malakaviy amaliyot', 12], ['Bitiruv malakaviy ishi', 12]],
  };
  const discBySem = { 5: D.map((id) => ({ id, credits: 5 })) };
  let codeN = 100;
  for (const [no, list] of Object.entries(PLAN)) {
    discBySem[no] = list.map(([name, cr], i) => {
      const dep = /psixolog|Shaxs|Kognitiv|Rivojlanish|trening|Konflikt/i.test(name) ? depPsy : depPed;
      const ctrl = /amaliyot|Bitiruv|Kasbiy etika|Huquq|Sotsiolog/i.test(name) ? 'credit' : 'exam';
      const id = db.run('INSERT INTO disciplines (department_id, code, name, credits, lecture_hours, practice_hours, control_type) VALUES (?, ?, ?, ?, ?, ?, ?)',
        dep, `${dep === depPsy ? 'PSI' : 'PED'}-${no}${String(++codeN).slice(-2)}`, name, cr, cr * 5, cr * 5, ctrl).lastInsertRowid;
      return { id, credits: cr, ctrl, i };
    });
  }
  for (const [no, list] of Object.entries(discBySem)) {
    for (const d of list) db.run('INSERT INTO curriculum (direction_id, semester_no, discipline_id, credits, hours, control_type, is_elective) VALUES (?, ?, ?, ?, ?, ?, ?)',
      dir1, +no, d.id, d.credits, d.credits * 30, d.ctrl || 'exam', +no >= 6 && d.i === 2 ? 1 : 0);
  }

  /* ---------- Oldingi semestrlar baholari ---------- */
  const zarina = demo[8];
  const sardor = demo[5];
  for (const st of allStudents) {
    const q = 0.58 + quality.get(st) * 0.38;
    for (const no of [1, 2, 3, 4]) {
      for (const d of discBySem[no]) {
        const j = () => (rnd() - 0.5) * 0.16;
        db.run('INSERT INTO grades (semester_id, discipline_id, student_id, jn, on_ball, yn, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          past[no], d.id, st, clamp((q + j()) * 40, 40), clamp((q + j()) * 30, 30), clamp((q + j()) * 30, 30), admin, ago(200 - no * 30));
      }
    }
  }
  // Ataylab akademik qarzlar: Zarina — 2 ta, Sardor — 1 ta (qayta topshirib o'tgan)
  const kog = discBySem[4][3].id;
  const pedPsy = discBySem[3][3].id;
  const tadq = discBySem[4][4].id;
  db.run('UPDATE grades SET jn = 18, on_ball = 12, yn = 11 WHERE semester_id = ? AND discipline_id = ? AND student_id = ?', past[4], kog, zarina);
  db.run('UPDATE grades SET jn = 14, on_ball = 9, yn = NULL WHERE semester_id = ? AND discipline_id = ? AND student_id = ?', past[3], pedPsy, zarina);
  db.run('UPDATE grades SET jn = 20, on_ball = 14, yn = 12 WHERE semester_id = ? AND discipline_id = ? AND student_id = ?', past[4], tadq, sardor);
  db.run(`INSERT INTO retakes (semester_id, discipline_id, student_id, attempt, exam_date, teacher_id, jn, on_ball, yn, total, status, created_at, updated_at)
          VALUES (?, ?, ?, 1, ?, ?, 20, 14, 26, 60, 'passed', ?, ?)`, past[4], tadq, sardor, uni.addDays(semStart, 14), T.aliyev, ago(80), ago(75));
  db.run(`INSERT INTO retakes (semester_id, discipline_id, student_id, attempt, exam_date, teacher_id, jn, on_ball, status)
          VALUES (?, ?, ?, 1, ?, ?, 18, 12, 'scheduled')`, past[4], kog, zarina, uni.addDays(today, 6), T.nazarova);
  // Oldingi semestr qaydnomalari yopilgan
  for (const no of [1, 2, 3, 4]) for (const d of discBySem[no]) for (const g of [g1, g2]) {
    db.run('INSERT INTO gradebook_locks (semester_id, discipline_id, group_id, locked_by, locked_at) VALUES (?, ?, ?, ?, ?)', past[no], d.id, g, admin, ago(220 - no * 30));
  }

  /* ---------- Fanga xos shkala: Psixodiagnostika — JN 30 + ON1 20 + ON2 20 + YN 30 ---------- */
  db.run('UPDATE disciplines SET jn_max = 30, on1_max = 20, on2_max = 20, yn_max = 30 WHERE id = ?', D[5]);
  for (const st of allStudents) {
    const q = quality.get(st);
    db.run('UPDATE grades SET jn = ?, on_ball = ?, on2 = NULL WHERE semester_id = ? AND discipline_id = ? AND student_id = ?',
      clamp((q + (rnd() - 0.5) * 0.2) * 30, 30), clamp((q + (rnd() - 0.5) * 0.2) * 20, 20), semId, D[5], st);
  }

  /* ---------- Imtihonlar jadvali (joriy semestr) ---------- */
  const finalsFrom = uni.addDays(semEnd, -16);
  D.forEach((did, i) => {
    let date = uni.addDays(finalsFrom, i * 2);
    while (uni.weekdayOf(date) > 6 || uni.holidayOn(date)) date = uni.addDays(date, 1);
    const chair = discDefs[i].lec;
    const members = Object.values(T).filter((t) => t !== chair).slice(0, 2).map((t) => db.value("SELECT full_name FROM users WHERE id = ?", t)).join('\n');
    [[g1, '09:00', `A-${101 + (i % 3)}`], [g2, '13:30', `A-${101 + (i % 3)}`]].forEach(([g, time, room]) => {
      db.run(`INSERT INTO exams (semester_id, discipline_id, group_id, kind, exam_date, start_time, duration_min, room, form, chair_id, members)
              VALUES (?, ?, ?, 'yn', ?, ?, 80, ?, ?, ?, ?)`, semId, did, g, date, time, room, i === 2 ? 'test' : i === 4 ? 'oral' : 'written', chair, members);
    });
  });
  // Psixodiagnostika: 2-oraliq nazorat
  let on2Date = uni.addDays(today, 8);
  while (uni.weekdayOf(on2Date) > 6 || uni.holidayOn(on2Date)) on2Date = uni.addDays(on2Date, 1);
  for (const [g, time] of [[g1, '10:00'], [g2, '14:00']]) {
    db.run("INSERT INTO exams (semester_id, discipline_id, group_id, kind, exam_date, start_time, duration_min, room, form, chair_id) VALUES (?, ?, ?, 'on', ?, ?, 80, 'B-203', 'test', ?)", semId, D[5], g, on2Date, time, T.nazarova);
  }

  /* ---------- Jadval o'zgarishlari: bugun o'rinbosar, kelasi hafta bekor qilish va ko'chirish ---------- */
  const todayLessons = uni.lessonsOn(today, {});
  const sub = todayLessons.find((l) => l.teacher_id === T.karimov) || todayLessons[0];
  if (sub) {
    const free = Object.values(T).find((t) => t !== sub.teacher_id && !uni.lessonsOn(today, { teacherId: t }).some((x) => x.pair === sub.pair));
    if (free) db.run("INSERT INTO lesson_changes (schedule_id, date, kind, substitute_id, reason, created_by) VALUES (?, ?, 'substitute', ?, ?, ?)", sub.id, today, free, "Asosiy o'qituvchi malaka oshirishda", admin);
  }
  const nextMon = uni.addDays(uni.mondayOf(today), 7);
  const nl = uni.lessonsOn(nextMon, { groupId: g1 });
  if (nl[0]) db.run("INSERT INTO lesson_changes (schedule_id, date, kind, reason, created_by) VALUES (?, ?, 'cancel', ?, ?)", nl[0].id, nextMon, 'Fakultet ilmiy kengashi', admin);
  if (nl[1]) {
    const sat = uni.addDays(nextMon, 5);
    const used = new Set(uni.lessonsOn(sat, { groupId: g1 }).map((l) => l.pair));
    const tUsed = new Set(uni.lessonsOn(sat, { teacherId: nl[1].teacher_id }).map((l) => l.pair));
    const pair = [4, 5, 3, 6].find((p) => !used.has(p) && !tUsed.has(p));
    if (pair && !uni.holidayOn(sat)) db.run("INSERT INTO lesson_changes (schedule_id, date, kind, new_date, new_pair, new_room, reason, created_by) VALUES (?, ?, 'move', ?, ?, 'A-103', ?, ?)", nl[1].id, nextMon, sat, pair, "O'qituvchi xizmat safarida", admin);
  }

  /* ---------- Sababli qoldirish ma'lumotnomalari ---------- */
  const absentDays = (st) => db.all("SELECT DISTINCT s.date FROM attendance a JOIN attendance_sessions s ON s.id = a.session_id WHERE a.student_id = ? AND a.status = 'absent' ORDER BY s.date DESC LIMIT 3", st).map((r) => r.date);
  const malika = demo[2];
  const md = absentDays(malika);
  if (md.length) {
    const f = writeUpload('malumotnoma_086.pdf', '%PDF-1.4\n% Tibbiy ma\'lumotnoma (demo)\n', malika, 'private');
    db.run("INSERT INTO absence_excuses (student_id, date_from, date_to, kind, reason, file_id, created_at) VALUES (?, ?, ?, 'medical', ?, ?, ?)", malika, md[md.length - 1], md[0], "Shamollash, poliklinika ma'lumotnomasi 086-shakl", f, ago(1));
  }
  const ud = absentDays(student);
  if (ud.length) {
    const f = writeUpload('malumotnoma.pdf', '%PDF-1.4\n% Ma\'lumotnoma (demo)\n', student, 'private');
    const id = db.run("INSERT INTO absence_excuses (student_id, date_from, date_to, kind, reason, file_id, status, reviewed_by, reviewed_at, created_at) VALUES (?, ?, ?, 'official', 'Respublika olimpiadasida ishtirok', ?, 'approved', ?, ?, ?)",
      student, ud[ud.length - 1], ud[ud.length - 1], f, admin, ago(10), ago(11)).lastInsertRowid;
    const r = db.run("UPDATE attendance SET status = 'excused' WHERE student_id = ? AND status = 'absent' AND session_id IN (SELECT id FROM attendance_sessions WHERE date = ?)", student, ud[ud.length - 1]);
    db.run('UPDATE absence_excuses SET affected = ? WHERE id = ?', r.changes || 0, id);
  }

  /* ---------- Apellyatsiya ---------- */
  db.run("INSERT INTO appeals (student_id, semester_id, discipline_id, component, reason, created_at) VALUES (?, ?, ?, 'jn', ?, ?)", student, semId, D[1],
    "Joriy nazorat bo'yicha 3-amaliy mashg'ulotdagi taqdimotim hisobga olinmagan. Taqdimot o'z vaqtida topshirilgan va guruhda himoya qilingan, iltimos qayta ko'rib chiqing.", ago(1));
  const jasur = demo[1];
  db.run(`INSERT INTO appeals (student_id, semester_id, discipline_id, component, reason, status, old_value, new_value, decision, reviewed_by, reviewed_at, created_at)
          VALUES (?, ?, ?, 'yn', ?, 'accepted', 22, 25, ?, ?, ?, ?)`, jasur, prevId, discBySem[4][0].id,
    "Yakuniy yozma ishdagi 4-savolga javobim to'liq baholanmagan deb hisoblayman.", "Komissiya xulosasi: 4-savolga javob to'liq, +3 ball.", T.karimov, ago(60), ago(62));

  /* ---------- Talabalar shaxsiy ma'lumotlari ---------- */
  const gender = ['m', 'f', 'm', 'f', 'm', 'f', 'm', 'f', 'm', 'f'];
  const funding = ['contract', 'grant', 'contract', 'contract', 'grant', 'contract', 'contract', 'grant', 'super', 'contract'];
  const enrollYear = +semStart.slice(0, 4) - 2;
  allStudents.forEach((st, i) => db.run('UPDATE users SET gender = ?, funding = ?, enroll_year = ?, birth_date = ? WHERE id = ?',
    gender[i], funding[i], enrollYear, `${enrollYear - 18}-${String(1 + (i % 12)).padStart(2, '0')}-${String(3 + i * 2).padStart(2, '0')}`, st));
  for (const [u, g] of [['yangi.talaba', 'm']]) db.run('UPDATE users SET gender = ? WHERE username = ?', g, u);

  /* ---------- Kontrakt va to'lovlar ---------- */
  const yy = +semStart.slice(0, 4);
  const curYear = `${yy}-${yy + 1}`;
  const prevYear = `${yy - 1}-${yy}`;
  let cn = 1000;
  allStudents.forEach((st, i) => {
    if (funding[i] === 'grant') return;
    const amount = funding[i] === 'super' ? 25200000 : 12600000;
    const disc = i === 3 ? 25 : 0;
    const prev = db.run("INSERT INTO contracts (student_id, academic_year, number, kind, amount, discount_percent, due_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
      st, prevYear, `K-${++cn}`, funding[i], amount * 0.92, disc, `${yy}-05-01`).lastInsertRowid;
    db.run("INSERT INTO payments (contract_id, amount, paid_at, doc_no, method, created_by) VALUES (?, ?, ?, ?, 'bank', ?)", prev, amount * 0.92 * (1 - disc / 100), `${yy - 1}-10-15`, `P-${cn}1`, admin);
    const cur = db.run("INSERT INTO contracts (student_id, academic_year, number, kind, amount, discount_percent, due_date) VALUES (?, ?, ?, ?, ?, ?, ?)",
      st, curYear, `K-${++cn}`, funding[i], amount, disc, `${yy + 1}-05-01`).lastInsertRowid;
    const due = amount * (1 - disc / 100);
    const paidShare = [0.5, 0, 1, 0.25, 0, 0.5, 1, 0, 0.25, 0.75][i];
    if (paidShare >= 0.25) db.run("INSERT INTO payments (contract_id, amount, paid_at, doc_no, method, created_by) VALUES (?, ?, ?, ?, ?, ?)", cur, Math.round(due * Math.min(paidShare, 0.5)), uni.addDays(semStart, 20), `P-${cn}1`, i % 2 ? 'click' : 'bank', admin);
    if (paidShare > 0.5) db.run("INSERT INTO payments (contract_id, amount, paid_at, doc_no, method, created_by) VALUES (?, ?, ?, ?, 'bank', ?)", cur, Math.round(due * (paidShare - 0.5)), uni.addDays(today, -12), `P-${cn}2`, admin);
  });

  /* ---------- Turar joy ---------- */
  const b1 = db.run("INSERT INTO dorm_buildings (name, address, gender, manager, monthly_fee) VALUES ('1-son talabalar turar joyi', 'Universitet shaharchasi, 3-uy', 'm', 'Tursunov A. (+998 90 111 22 33)', 150000)").lastInsertRowid;
  const b2 = db.run("INSERT INTO dorm_buildings (name, address, gender, manager, monthly_fee) VALUES ('2-son talabalar turar joyi', 'Universitet shaharchasi, 5-uy', 'f', 'Qosimova N. (+998 90 444 55 66)', 150000)").lastInsertRowid;
  const rooms = {};
  for (const [b, list] of [[b1, ['101', '102', '103', '201', '202', '203']], [b2, ['101', '102', '201', '202']]]) {
    for (const n of list) rooms[`${b}-${n}`] = db.run('INSERT INTO dorm_rooms (building_id, number, floor, capacity) VALUES (?, ?, ?, ?)', b, n, +n[0], n.endsWith('3') ? 2 : 4).lastInsertRowid;
  }
  const checkIn = uni.addDays(semStart, -3);
  for (const [st, key] of [[student, `${b1}-101`], [jasur, `${b1}-101`], [sardor, `${b1}-102`], [demo[0], `${b2}-101`], [malika, `${b2}-101`], [zarina, `${b2}-201`]]) {
    db.run("INSERT INTO dorm_residents (room_id, student_id, check_in, status) VALUES (?, ?, ?, 'living')", rooms[key], st, checkIn);
  }
  db.run("INSERT INTO dorm_residents (room_id, student_id, check_in, check_out, status) VALUES (?, ?, ?, ?, 'left')", rooms[`${b1}-201`], student, uni.addDays(prevStart, -10), uni.addDays(prevStart, 140));

  /* ---------- Kadrlar ---------- */
  const hr = [
    [admin, '2014-09-01', 1, 'phd', 'docent', 'main'],
    [T.karimov, '2012-09-01', 1, 'phd', 'docent', 'main'],
    [T.rahimova, '2016-09-01', 1, '', '', 'main'],
    [T.aliyev, '2021-09-01', 0.75, '', '', 'main'],
    [T.nazarova, '2009-09-01', 1.25, 'dsc', 'professor', 'main'],
  ];
  for (const [id, hire, rate, deg, title, emp] of hr) db.run('UPDATE users SET hire_date = ?, rate = ?, degree = ?, academic_title = ?, employment = ? WHERE id = ?', hire, rate, deg, title, emp, id);
  db.run("UPDATE users SET position = 'Professor, DSc' WHERE id = ?", T.nazarova);

  /* ---------- Ilmiy ishlar ---------- */
  const pubs = [
    [T.karimov, "Talabalarning kasbiy kompetensiyasini rivojlantirishda interfaol metodlarning o'rni", 'article', 'Pedagogika (ilmiy-nazariy jurnal)', yy, 'oak'],
    [T.karimov, 'Didactic conditions of developing critical thinking of future teachers', 'article', 'European Journal of Research and Reflection in Educational Sciences', yy - 1, 'foreign'],
    [T.karimov, 'Umumiy pedagogika', 'textbook', "Fan va texnologiya nashriyoti", yy - 2, 'local'],
    [T.rahimova, "O'smirlarda xavotirlanish darajasini diagnostika qilish", 'article', 'Psixologiya', yy, 'oak'],
    [T.rahimova, 'Yosh davrlari psixologiyasi', 'manual', "O'quv qo'llanma", yy - 1, 'local'],
    [T.aliyev, "Raqamli ta'lim muhitida pedagogik texnologiyalar", 'thesis', "Xalqaro ilmiy-amaliy konferensiya to'plami", yy, 'local'],
    [T.aliyev, 'Gamification in higher education: a case study', 'thesis', 'International Conference on Education and Technology', yy, 'foreign'],
    [T.nazarova, 'Psychological well-being of university students: a cross-sectional study', 'article', 'International Journal of Instruction', yy, 'scopus'],
    [T.nazarova, 'Emotional intelligence and academic achievement among pre-service teachers', 'article', 'Frontiers in Psychology', yy - 1, 'wos'],
    [T.nazarova, 'Psixodiagnostika va psixologik maslahat asoslari', 'monograph', 'Universitet nashriyoti', yy - 2, 'local'],
    [T.nazarova, "Talabalar psixologik holatini baholash bo'yicha dasturiy ta'minot", 'patent', 'Intellektual mulk agentligi, DGU', yy - 1, 'local'],
    [admin, "Oliy ta'lim muassasasida o'quv jarayonini raqamlashtirish tajribasi", 'article', "Oliy ta'lim", yy, 'oak'],
  ];
  for (const [a, title, kind, venue, year, idx] of pubs) db.run('INSERT INTO publications (author_id, title, kind, venue, year, indexing, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', a, title, kind, venue, year, idx, ago(30));

  /* ---------- Buyruqlar ---------- */
  const enrollOrder = db.run(`INSERT INTO orders (number, date, kind, title, body, signed_by, applied_at, applied_by, created_by)
    VALUES ('245-T', ?, 'enroll', ?, ?, 'Rektor', ?, ?, ?)`, `${enrollYear}-08-25`, "Bakalavriat 1-kursiga talabalikka qabul qilish to'g'risida",
  "Qabul komissiyasi qarori asosida quyidagilar «Pedagogika va psixologiya» yo'nalishi 1-kursiga talabalikka qabul qilinsin.", `${enrollYear}-08-25 10:00:00`, admin, admin).lastInsertRowid;
  for (const st of allStudents) {
    const u = db.get('SELECT group_id FROM users WHERE id = ?', st);
    db.run("INSERT INTO order_items (order_id, student_id, new_group_id, prev_status) VALUES (?, ?, ?, 'active')", enrollOrder, st, u.group_id);
  }
  const leave = db.run(`INSERT INTO orders (number, date, kind, title, body, signed_by, created_by)
    VALUES ('318-T', ?, 'academic_leave', ?, ?, 'Rektor', ?)`, today, "Akademik ta'til berish to'g'risida", "Talabaning arizasi va tibbiy xulosa asosida bir yil muddatga akademik ta'til berilsin.", admin).lastInsertRowid;
  db.run("INSERT INTO order_items (order_id, student_id, note) VALUES (?, ?, 'Shaxsiy arizasi va VKK xulosasi')", leave, g3 ? db.value("SELECT id FROM users WHERE group_id = ? AND role = 'student' LIMIT 1", g3) || zarina : zarina);

  /* ---------- Proktoring ---------- */
  db.run('UPDATE subjects SET proctoring = 1, snapshot_sec = 60 WHERE id = ?', subjectIds[0]);
  for (const s of db.all('SELECT id, focus_lost, finished_at FROM exam_sessions WHERE subject_id = ?', subjectIds[0])) {
    for (let k = 0; k < s.focus_lost; k++) db.run("INSERT INTO exam_events (session_id, kind, created_at) VALUES (?, 'blur', ?)", s.id, s.finished_at);
  }
  const anyS = db.get('SELECT id, finished_at FROM exam_sessions WHERE subject_id = ? ORDER BY id LIMIT 1', subjectIds[0]);
  if (anyS) db.run("INSERT INTO exam_events (session_id, kind, created_at) VALUES (?, 'copy', ?)", anyS.id, anyS.finished_at);
};
