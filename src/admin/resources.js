'use strict';
/**
 * Boshqaruv resurslari (admin va o'qituvchi panellari uchun umumiy).
 *  - teacher: { scope, owner } — o'qituvchi panelida faqat o'ziga tegishli yozuvlar (scope SQL, `?` = o'qituvchi id)
 *  - field.adminOnly — o'qituvchi formasida ko'rsatilmaydi
 *  - rowLinks(row, base) — qator amallari (base = '/admin' yoki '/teacher')
 */
const db = require('../db');
const { hashPassword, passwordProblem } = require('../lib/security');
const { destroyUserSessions } = require('../lib/session');
const chatbot = require('../services/chatbot');
const { notify, notifyDisciplineStudents } = require('../services/notify');
const A = require('../services/academic');
const uni = require('../services/university');

const MODE_OPTS = { elementar: 'Elementar', adaptive: 'Adaptiv', neural: "Neyrotarmoq" };
const LEVEL_OPTS = { beginner: "Boshlang'ich", intermediate: "O'rta", advanced: 'Yuqori' };
const OPT4 = { 1: '1-variant', 2: '2-variant', 3: '3-variant', 4: '4-variant' };
const LESSON_OPTS = { lecture: "Ma'ruza", practice: 'Amaliy', seminar: 'Seminar', lab: 'Laboratoriya' };
const ROLE_OPTS = { student: 'Talaba', teacher: "O'qituvchi", admin: 'Administrator' };

const userLabel = "COALESCE(NULLIF(full_name, ''), username)";
const OWN_COURSES = 'SELECT id FROM courses WHERE owner_id = ?';
const OWN_MODULES = `SELECT m.id FROM modules m JOIN courses c ON c.id = m.course_id WHERE c.owner_id = ?`;
const OWN_ELEMENTS = `SELECT e.id FROM elements e JOIN modules m ON m.id = e.module_id JOIN courses c ON c.id = m.course_id WHERE c.owner_id = ?`;
const MY_DISCIPLINES = 'SELECT discipline_id FROM teaching_loads WHERE teacher_id = ?';

/** FK manbalari: label — ro'yxatda, option — tanlovda, teacherScope — o'qituvchi uchun cheklov */
const REFS = {
  faculties: { table: 'faculties', label: 'name', option: 'name' },
  departments: { table: 'departments', label: 'name', option: "(SELECT short_name FROM faculties f WHERE f.id = departments.faculty_id) || ' › ' || name" },
  directions: { table: 'directions', label: 'name', option: "CASE WHEN code != '' THEN code || ' — ' ELSE '' END || name" },
  groups: { table: 'groups', label: 'name', option: "name || ' (' || course_year || '-kurs)'" },
  semesters: { table: 'semesters', label: 'name', option: 'name' },
  disciplines: { table: 'disciplines', label: 'name', option: 'name', teacherScope: `id IN (${MY_DISCIPLINES})` },
  loads: {
    table: 'teaching_loads',
    label: "(SELECT name FROM disciplines d WHERE d.id = teaching_loads.discipline_id) || ' · ' || (SELECT name FROM groups g WHERE g.id = teaching_loads.group_id)",
    option: `(SELECT name FROM disciplines d WHERE d.id = teaching_loads.discipline_id) || ' · ' || (SELECT name FROM groups g WHERE g.id = teaching_loads.group_id)
      || ' · ' || CASE lesson_type WHEN 'lecture' THEN 'ma''ruza' WHEN 'practice' THEN 'amaliy' WHEN 'seminar' THEN 'seminar' ELSE 'laboratoriya' END
      || ' · ' || (SELECT COALESCE(NULLIF(full_name, ''), username) FROM users u WHERE u.id = teaching_loads.teacher_id)`,
  },
  teachers: { table: 'users', label: userLabel, option: `${userLabel} || ' (' || username || ')'`, where: "role IN ('teacher', 'admin')" },
  users: { table: 'users', label: userLabel, option: `${userLabel} || ' (' || username || ')'` },
  courses: { table: 'courses', label: 'title', option: "'[' || mode || '] ' || title", teacherScope: 'owner_id = ?' },
  modules: {
    table: 'modules',
    label: 'title',
    option: "(SELECT '[' || c.mode || '] ' || c.title FROM courses c WHERE c.id = modules.course_id) || ' › ' || title",
    teacherScope: `course_id IN (${OWN_COURSES})`,
  },
  elements: {
    table: 'elements',
    label: 'title',
    option: "(SELECT c.title || ' › ' || m.title FROM modules m JOIN courses c ON c.id = m.course_id WHERE m.id = elements.module_id) || ' › ' || title",
    teacherScope: `module_id IN (${OWN_MODULES})`,
  },
  subjects: { table: 'subjects', label: 'name', option: 'name', teacherScope: 'owner_id = ?' },
  assignments: { table: 'assignments', label: 'title', option: 'title', teacherScope: 'created_by = ?' },
  folders: { table: 'folders', label: 'name', option: 'name', teacherScope: 'owner_id = ?' },
  questions: { table: 'questions', label: 'substr(text, 1, 60)', option: 'substr(text, 1, 80)' },
  students: { table: 'users', label: userLabel, option: `${userLabel} || ' (' || COALESCE((SELECT name FROM groups g WHERE g.id = users.group_id), '—') || ')'`, where: "role = 'student'" },
  schedule: {
    table: 'schedule',
    label: `(SELECT g.name || ' · ' || d.name FROM teaching_loads l JOIN groups g ON g.id = l.group_id JOIN disciplines d ON d.id = l.discipline_id WHERE l.id = schedule.load_id)
      || ' · ' || CASE weekday WHEN 1 THEN 'Du' WHEN 2 THEN 'Se' WHEN 3 THEN 'Chor' WHEN 4 THEN 'Pay' WHEN 5 THEN 'Ju' ELSE 'Sha' END || ' ' || pair || '-para'`,
    option: `(SELECT g.name || ' · ' || d.name || ' · ' || COALESCE(NULLIF(u.full_name, ''), u.username) FROM teaching_loads l JOIN groups g ON g.id = l.group_id JOIN disciplines d ON d.id = l.discipline_id JOIN users u ON u.id = l.teacher_id WHERE l.id = schedule.load_id)
      || ' · ' || CASE weekday WHEN 1 THEN 'Du' WHEN 2 THEN 'Se' WHEN 3 THEN 'Chor' WHEN 4 THEN 'Pay' WHEN 5 THEN 'Ju' ELSE 'Sha' END || ' ' || pair || '-para'`,
    where: 'load_id IN (SELECT id FROM teaching_loads WHERE semester_id = (SELECT id FROM semesters WHERE is_current = 1))',
  },
  contracts: { table: 'contracts', label: `(SELECT ${userLabel} FROM users WHERE users.id = contracts.student_id) || ' · ' || academic_year`, option: `(SELECT ${userLabel} FROM users WHERE users.id = contracts.student_id) || ' · ' || academic_year || ' · №' || number` },
  dorm_buildings: { table: 'dorm_buildings', label: 'name', option: 'name' },
  dorm_rooms: { table: 'dorm_rooms', label: "(SELECT name FROM dorm_buildings b WHERE b.id = dorm_rooms.building_id) || ', ' || number || '-xona'", option: "(SELECT name FROM dorm_buildings b WHERE b.id = dorm_rooms.building_id) || ', ' || number || '-xona (' || capacity || ' o''rin)'" },
};

function nextOrder(table, fkCol, fkVal) {
  return (db.value(`SELECT MAX(sort_order) FROM ${table} WHERE ${fkCol} = ?`, fkVal) || 0) + 1;
}

const optionFields = () => [
  { name: 'option1', label: '1-variant', type: 'text', required: true, max: 255 },
  { name: 'option2', label: '2-variant', type: 'text', required: true, max: 255 },
  { name: 'option3', label: '3-variant', type: 'text', required: true, max: 255 },
  { name: 'option4', label: '4-variant', type: 'text', required: true, max: 255 },
  { name: 'correct_option', label: "To'g'ri javob", type: 'select', options: OPT4, required: true, list: true, numeric: true },
];

const disciplineField = (list = true) => ({
  name: 'discipline_id', label: 'Fan', type: 'fk', ref: 'disciplines', list, filter: true,
  help: "Fan tanlansa — faqat shu fan o'qitiladigan guruhlar talabalari ko'radi. Bo'sh — barcha talabalar.",
});
const ownerField = (name = 'owner_id', label = "Mas'ul o'qituvchi") => ({ name, label, type: 'fk', ref: 'teachers', list: true, filter: true, adminOnly: true });

const SOCIAL_CATS = { spiritual: "Ma'naviy-ma'rifiy", sport: 'Sport', science: 'Ilmiy (olimpiada, konferensiya)', volunteer: 'Volontyorlik', culture: 'Madaniy (to‘garak, festival)', reading: 'Kitobxonlik', community: 'Jamoat ishlari' };
const REGIONS = { '': '—', toshkent_sh: 'Toshkent shahri', toshkent: 'Toshkent viloyati', andijon: 'Andijon', buxoro: 'Buxoro', fargona: "Farg'ona", jizzax: 'Jizzax', xorazm: 'Xorazm', namangan: 'Namangan', navoiy: 'Navoiy', qashqadaryo: 'Qashqadaryo', qoraqalpogiston: "Qoraqalpog'iston Resp.", samarqand: 'Samarqand', sirdaryo: 'Sirdaryo', surxondaryo: 'Surxondaryo' };

const resources = [
  /* ================= UNIVERSITET TUZILMASI ================= */
  {
    key: 'faculties', table: 'faculties', title: 'Fakultetlar', single: 'Fakultet', icon: 'grad', group: 'Tuzilma',
    fields: [
      { name: 'name', label: 'Fakultet nomi', type: 'text', required: true, max: 255, list: true },
      { name: 'short_name', label: 'Qisqa nomi', type: 'text', max: 40, list: true },
      { name: 'dean_name', label: 'Dekan (F.I.Sh)', type: 'text', max: 150, list: true },
    ],
    extraSelect: '(SELECT COUNT(*) FROM departments d WHERE d.faculty_id = t.id) AS deps, (SELECT COUNT(*) FROM directions d WHERE d.faculty_id = t.id) AS dirs',
    extraColumns: [{ name: 'deps', label: 'Kafedralar' }, { name: 'dirs', label: "Yo'nalishlar" }],
    search: ['name', 'short_name', 'dean_name'], order: 't.name',
  },
  {
    key: 'departments', table: 'departments', title: 'Kafedralar', single: 'Kafedra', icon: 'layers', group: 'Tuzilma',
    fields: [
      { name: 'faculty_id', label: 'Fakultet', type: 'fk', ref: 'faculties', required: true, list: true, filter: true },
      { name: 'name', label: 'Kafedra nomi', type: 'text', required: true, max: 255, list: true },
      { name: 'head_name', label: 'Kafedra mudiri', type: 'text', max: 150, list: true },
    ],
    extraSelect: "(SELECT COUNT(*) FROM users u WHERE u.department_id = t.id AND u.role = 'teacher') AS teachers",
    extraColumns: [{ name: 'teachers', label: "O'qituvchilar" }],
    search: ['name', 'head_name'], order: 't.name',
  },
  {
    key: 'directions', table: 'directions', title: "Ta'lim yo'nalishlari", single: "Yo'nalish", icon: 'route', group: 'Tuzilma',
    fields: [
      { name: 'faculty_id', label: 'Fakultet', type: 'fk', ref: 'faculties', required: true, list: true, filter: true },
      { name: 'code', label: 'Shifr', type: 'text', max: 30, list: true },
      { name: 'name', label: "Yo'nalish nomi", type: 'text', required: true, max: 255, list: true },
      { name: 'degree', label: 'Daraja', type: 'select', options: { bakalavr: 'Bakalavriat', magistratura: 'Magistratura' }, required: true, default: 'bakalavr', list: true, filter: true },
    ],
    search: ['name', 'code'], order: 't.name',
  },
  {
    key: 'semesters', table: 'semesters', title: 'Semestrlar', single: 'Semestr', icon: 'calendar', group: 'Tuzilma',
    fields: [
      { name: 'name', label: 'Nomi', type: 'text', required: true, max: 100, list: true, help: "Masalan: 2026–2027 o'quv yili, kuzgi semestr" },
      { name: 'start_date', label: 'Boshlanish sanasi', type: 'date', required: true, list: true },
      { name: 'end_date', label: 'Tugash sanasi', type: 'date', required: true, list: true },
      { name: 'is_current', label: 'Joriy semestr', type: 'bool', default: 0, list: true },
    ],
    order: 't.start_date DESC',
    beforeSave(d, { errors }) {
      if (d.start_date && d.end_date && d.end_date <= d.start_date) errors.end_date = "Tugash sanasi boshlanishidan keyin bo'lishi kerak.";
    },
    afterSave(id, d) {
      if (d.is_current) db.run('UPDATE semesters SET is_current = 0 WHERE id != ?', id);
    },
  },
  {
    key: 'groups', table: 'groups', title: 'Akademik guruhlar', single: 'Guruh', icon: 'users', group: 'Tuzilma',
    fields: [
      { name: 'name', label: 'Guruh nomi', type: 'text', required: true, max: 30, list: true },
      { name: 'direction_id', label: "Yo'nalish", type: 'fk', ref: 'directions', list: true, filter: true },
      { name: 'course_year', label: 'Kurs', type: 'select', options: { 1: '1-kurs', 2: '2-kurs', 3: '3-kurs', 4: '4-kurs', 5: '5-kurs', 6: '6-kurs' }, numeric: true, required: true, default: 1, list: true, filter: true },
      { name: 'language', label: "Ta'lim tili", type: 'select', options: { uz: "O'zbek", ru: 'Rus', en: 'Ingliz' }, required: true, default: 'uz', list: true, filter: true },
      { name: 'curator_id', label: 'Guruh murabbiyi (kurator)', type: 'fk', ref: 'teachers', list: true },
    ],
    extraSelect: "(SELECT COUNT(*) FROM users u WHERE u.group_id = t.id AND u.role = 'student' AND u.is_active = 1) AS students",
    extraColumns: [{ name: 'students', label: 'Talabalar' }],
    search: ['name'], order: 't.course_year, t.name',
    rowLinks: (r, base) => [
      { label: 'Talabalar', href: `${base}/r/users?group_id=${r.id}`, icon: 'users' },
      { label: 'Jadval', href: `${base}/schedule?group=${r.id}`, icon: 'calendar' },
    ],
    beforeSave(d, { isNew, old, errors }) {
      const dup = db.get('SELECT id FROM groups WHERE name = ? AND id != ?', d.name, isNew ? 0 : old.id);
      if (dup) errors.name = 'Bunday nomli guruh mavjud.';
    },
  },
  {
    key: 'disciplines', table: 'disciplines', title: 'Fanlar (o\'quv rejasi)', single: 'Fan', icon: 'book', group: "O'quv jarayoni",
    fields: [
      { name: 'name', label: 'Fan nomi', type: 'text', required: true, max: 255, list: true },
      { name: 'code', label: 'Fan kodi', type: 'text', max: 30, list: true },
      { name: 'department_id', label: 'Kafedra', type: 'fk', ref: 'departments', list: true, filter: true },
      { name: 'credits', label: 'Kredit', type: 'float', min: 0, max: 30, default: 4, list: true },
      { name: 'lecture_hours', label: "Ma'ruza soatlari", type: 'number', min: 0, max: 500, default: 30 },
      { name: 'practice_hours', label: 'Amaliy/seminar soatlari', type: 'number', min: 0, max: 500, default: 30 },
      { name: 'control_type', label: 'Nazorat shakli', type: 'select', options: A.CONTROL_TYPES, required: true, default: 'exam', list: true, filter: true },
      { name: 'jn_max', label: 'JN maksimal bali (bo\'sh — standart)', type: 'float', min: 0, max: 100, help: "Fanga xos taqsimot: JN + ON1 + ON2 + YN = 100. Bo'sh qoldirilsa — Sozlamalardagi standart (40/30/30)." },
      { name: 'on1_max', label: '1-oraliq nazorat (ON1) maksimal bali', type: 'float', min: 0, max: 100 },
      { name: 'on2_max', label: '2-oraliq nazorat (ON2) maksimal bali (0 — yo\'q)', type: 'float', min: 0, max: 100 },
      { name: 'yn_max', label: 'YN maksimal bali', type: 'float', min: 0, max: 100 },
    ],
    beforeSave(d, { errors }) {
      const parts = [d.jn_max, d.on1_max, d.on2_max, d.yn_max];
      if (parts.some((x) => x !== null && x !== undefined && x !== '')) {
        if (d.jn_max == null || d.yn_max == null) errors.jn_max = "Fanga xos taqsimot uchun kamida JN va YN kiriting.";
        else if (Math.abs((d.jn_max || 0) + (d.on1_max || 0) + (d.on2_max || 0) + (d.yn_max || 0) - 100) > 0.01) errors.jn_max = "JN + ON1 + ON2 + YN = 100 bo'lishi kerak.";
      }
    },
    extraSelect: '(SELECT COUNT(DISTINCT group_id) FROM teaching_loads l WHERE l.discipline_id = t.id) AS groups_cnt',
    extraColumns: [{ name: 'groups_cnt', label: 'Guruhlar' }],
    search: ['name', 'code'], order: 't.name',
  },
  {
    key: 'teaching_loads', table: 'teaching_loads', title: "O'quv yuklamasi", single: 'Yuklama', icon: 'clipboard', group: "O'quv jarayoni",
    fields: [
      { name: 'semester_id', label: 'Semestr', type: 'fk', ref: 'semesters', required: true, list: true, filter: true },
      { name: 'discipline_id', label: 'Fan', type: 'fk', ref: 'disciplines', required: true, list: true, filter: true },
      { name: 'group_id', label: 'Guruh', type: 'fk', ref: 'groups', required: true, list: true, filter: true },
      { name: 'teacher_id', label: "O'qituvchi", type: 'fk', ref: 'teachers', required: true, list: true, filter: true },
      { name: 'lesson_type', label: "Mashg'ulot turi", type: 'select', options: LESSON_OPTS, required: true, default: 'lecture', list: true, filter: true },
      { name: 'hours', label: 'Soat', type: 'number', min: 0, max: 500, default: 30, list: true },
    ],
    extraSelect: '(SELECT COUNT(*) FROM schedule s WHERE s.load_id = t.id) AS slots',
    extraColumns: [{ name: 'slots', label: 'Jadvalda' }],
    order: 't.semester_id DESC, t.discipline_id, t.group_id',
    beforeSave(d, { isNew, old, errors }) {
      const dup = db.get(
        'SELECT id FROM teaching_loads WHERE semester_id = ? AND discipline_id = ? AND group_id = ? AND lesson_type = ? AND id != ?',
        d.semester_id, d.discipline_id, d.group_id, d.lesson_type, isNew ? 0 : old.id,
      );
      if (dup) errors.lesson_type = "Bu guruh uchun shu fan va mashg'ulot turi bo'yicha yuklama allaqachon bor.";
    },
  },

  /* ================= O'QUV KONTENTI ================= */
  {
    key: 'courses', table: 'courses', title: 'Kurslar', single: 'Kurs', icon: 'book', group: "O'quv kontenti",
    fileField: 'cover_id',
    teacher: { scope: 't.owner_id = ?', owner: 'owner_id' },
    fields: [
      { name: 'mode', label: "O'qitish rejimi", type: 'select', options: MODE_OPTS, required: true, list: true, filter: true,
        help: "Elementar — erkin tartib; Adaptive — ketma-ket ochiladi; Neyrotarmoq — bilim modeli va shaxsiy tavsiyalar" },
      { name: 'title', label: 'Nomi', type: 'text', required: true, max: 255, list: true },
      disciplineField(),
      ownerField(),
      { name: 'description', label: 'Tavsif', type: 'textarea', max: 5000 },
      { name: 'level', label: 'Daraja', type: 'select', options: LEVEL_OPTS, required: true, list: false, filter: true, default: 'beginner' },
      { name: 'cover_id', label: 'Muqova rasmi', type: 'file', images: true },
      { name: 'is_published', label: 'Nashr qilingan', type: 'bool', default: 1, list: true, filter: true },
    ],
    extraSelect:
      '(SELECT COUNT(*) FROM elements e JOIN modules m ON m.id = e.module_id WHERE m.course_id = t.id) AS elements_count',
    extraColumns: [{ name: 'elements_count', label: 'Darslar' }],
    search: ['title', 'description'], order: 't.id DESC',
    rowLinks: (r, base) => [
      { label: 'Konstruktor', href: `${base}/builder/${r.id}`, icon: 'wrench' },
      { label: "Ko'rish", href: `/learn/${r.mode}/course/${r.id}`, icon: 'eye' },
    ],
  },
  {
    key: 'modules', table: 'modules', title: 'Modullar', single: 'Modul', icon: 'layers', group: "O'quv kontenti",
    teacher: { scope: `t.course_id IN (${OWN_COURSES})` },
    fields: [
      { name: 'course_id', label: 'Kurs', type: 'fk', ref: 'courses', required: true, list: true, filter: true },
      { name: 'title', label: 'Nomi', type: 'text', required: true, max: 255, list: true },
      { name: 'description', label: 'Tavsif', type: 'textarea', max: 2000 },
      { name: 'sort_order', label: 'Tartib raqami', type: 'number', min: 0, list: true, help: "Bo'sh qoldirsangiz, oxiriga qo'shiladi" },
    ],
    extraSelect: '(SELECT COUNT(*) FROM elements e WHERE e.module_id = t.id) AS elements_count',
    extraColumns: [{ name: 'elements_count', label: 'Darslar' }],
    search: ['title'], order: 't.course_id DESC, t.sort_order, t.id',
    beforeSave(d, { isNew }) {
      if (isNew && (d.sort_order === null || d.sort_order === undefined)) d.sort_order = nextOrder('modules', 'course_id', d.course_id);
      if (d.sort_order === null) d.sort_order = 0;
    },
  },
  {
    key: 'elements', table: 'elements', title: 'Darslar', single: 'Dars', icon: 'file', group: "O'quv kontenti",
    teacher: { scope: `t.module_id IN (${OWN_MODULES})` },
    fields: [
      { name: 'module_id', label: 'Modul', type: 'fk', ref: 'modules', required: true, list: true, filter: true },
      { name: 'title', label: 'Sarlavha', type: 'text', required: true, max: 255, list: true },
      { name: 'content', label: 'Dars matni (HTML)', type: 'html', max: 200000,
        help: "HTML teglar qo'llab-quvvatlanadi: <h2>, <p>, <ul>, <table>, <img>… Xavfli kod avtomatik tozalanadi." },
      { name: 'video_url', label: 'Video havola', type: 'url', max: 500, help: 'YouTube yoki Vimeo havolasi' },
      { name: 'is_essential', label: "Tayanch (muhim) element — Neyrotarmoq bilim grafi uchun", type: 'bool', default: 1, list: true, filter: true },
      { name: 'duration_min', label: 'Davomiylik (daqiqa)', type: 'number', min: 1, max: 600, default: 10 },
      { name: 'sort_order', label: 'Tartib raqami', type: 'number', min: 0, list: true },
    ],
    extraSelect: '(SELECT COUNT(*) FROM element_questions q WHERE q.element_id = t.id) AS q_count',
    extraColumns: [{ name: 'q_count', label: 'Savollar' }],
    search: ['title', 'content'], order: 't.module_id DESC, t.sort_order, t.id',
    rowLinks: (r, base) => [{ label: 'Test', href: `${base}/r/element_questions?element_id=${r.id}`, icon: 'quiz' }],
    beforeSave(d, { isNew }) {
      if (isNew && (d.sort_order === null || d.sort_order === undefined)) d.sort_order = nextOrder('elements', 'module_id', d.module_id);
      if (d.sort_order === null) d.sort_order = 0;
    },
  },
  {
    key: 'element_questions', table: 'element_questions', title: 'Dars testlari', single: 'Dars testi', icon: 'quiz', group: "O'quv kontenti",
    teacher: { scope: `t.element_id IN (${OWN_ELEMENTS})` },
    fields: [
      { name: 'element_id', label: 'Dars', type: 'fk', ref: 'elements', required: true, list: true, filter: true },
      { name: 'text', label: 'Savol', type: 'textarea', required: true, max: 1000, list: true },
      ...optionFields(),
      { name: 'explanation', label: 'Izoh (ixtiyoriy)', type: 'textarea', max: 2000 },
    ],
    search: ['text'], order: 't.element_id DESC, t.id',
  },

  /* ================= TEST MARKAZI ================= */
  {
    key: 'subjects', table: 'subjects', title: 'Test banklari', single: 'Test banki', icon: 'grad', group: 'Test markazi',
    teacher: { scope: 't.owner_id = ?', owner: 'owner_id' },
    fields: [
      { name: 'name', label: 'Nomi', type: 'text', required: true, max: 255, list: true },
      disciplineField(),
      ownerField(),
      { name: 'course_id', label: "O'quv bo'limi: fan (kurs)", type: 'fk', ref: 'courses', filter: true, help: 'Test banki qaysi kursga tegishli (oraliq/yakuniy nazorat)' },
      { name: 'module_id', label: "O'quv bo'limi: dars (bob)", type: 'fk', ref: 'modules', list: true, help: 'Bo‘sh — butun kurs bo‘yicha yakuniy test' },
      { name: 'description', label: 'Tavsif', type: 'textarea', max: 3000 },
      { name: 'question_count', label: 'Imtihondagi savollar soni', type: 'number', min: 1, max: 200, default: 25, list: true },
      { name: 'time_limit_min', label: 'Vaqt chegarasi (daqiqa, 0 — cheklanmagan)', type: 'number', min: 0, max: 600, default: 0, list: true },
      { name: 'opens_at', label: 'Ochilish vaqti (bo\'sh — darhol)', type: 'datetime' },
      { name: 'closes_at', label: 'Yopilish vaqti (bo\'sh — muddatsiz)', type: 'datetime', list: true },
      { name: 'max_attempts', label: 'Urinishlar soni (0 — cheksiz)', type: 'number', min: 0, max: 100, default: 0, list: true },
      { name: 'proctoring', label: "Proktoring (kamera suratlari, oynadan chiqish va nusxalash nazorati)", type: 'bool', default: 0, list: true },
      { name: 'snapshot_sec', label: 'Kamera surati oralig\'i (soniya)', type: 'number', min: 15, max: 600, default: 60 },
      { name: 'is_active', label: 'Faol', type: 'bool', default: 1, list: true, filter: true },
    ],
    extraSelect: '(SELECT COUNT(*) FROM questions q WHERE q.subject_id = t.id) AS q_count',
    extraColumns: [{ name: 'q_count', label: 'Savollar' }],
    search: ['name'], order: 't.name',
    rowLinks: (r, base) => [
      { label: 'Savollar', href: `${base}/r/questions?subject_id=${r.id}`, icon: 'list' },
      { label: 'Natijalar', href: `${base}/r/exam_sessions?subject_id=${r.id}`, icon: 'chart' },
    ],
    beforeSave(d, { errors }) {
      if (d.opens_at && d.closes_at && d.closes_at <= d.opens_at) errors.closes_at = "Yopilish vaqti ochilishidan keyin bo'lishi kerak.";
      if (d.module_id) {
        const m = db.get('SELECT course_id FROM modules WHERE id = ?', d.module_id);
        if (m && d.course_id && m.course_id !== d.course_id) errors.module_id = 'Dars tanlangan kursga tegishli emas.';
        if (m && !d.course_id) d.course_id = m.course_id;
      }
    },
  },
  {
    key: 'questions', table: 'questions', title: 'Test savollari', single: 'Savol', icon: 'list', group: 'Test markazi',
    teacher: { scope: 't.subject_id IN (SELECT id FROM subjects WHERE owner_id = ?)' },
    fields: [
      { name: 'subject_id', label: 'Test banki', type: 'fk', ref: 'subjects', required: true, list: true, filter: true },
      { name: 'text', label: 'Savol matni', type: 'textarea', required: true, max: 2000, list: true },
      ...optionFields(),
      { name: 'level', label: 'Daraja (adaptive test uchun)', type: 'select', options: { 3: '3 baholik', 4: '4 baholik', 5: '5 baholik' }, numeric: true, required: true, default: 3, list: true, filter: true },
      { name: 'coefficient', label: 'Koeffitsiyent (ball)', type: 'float', min: 0.1, max: 100, default: 1, list: true },
      { name: 'explanation', label: "Izoh (natijada ko'rsatiladi)", type: 'textarea', max: 2000 },
    ],
    search: ['text'], order: 't.subject_id, t.level, t.id DESC',
    csvImport: true,
  },
  {
    key: 'exam_sessions', table: 'exam_sessions', title: 'Imtihon natijalari', single: 'Imtihon seansi', icon: 'chart', group: 'Test markazi',
    readOnly: true,
    teacher: { scope: 't.subject_id IN (SELECT id FROM subjects WHERE owner_id = ?)' },
    fields: [
      { name: 'user_id', label: 'Talaba', type: 'fk', ref: 'users', list: true, filter: true },
      { name: 'subject_id', label: 'Test banki', type: 'fk', ref: 'subjects', list: true, filter: true },
      { name: 'exam_type', label: 'Turi', type: 'select', options: { simple: 'Oddiy', adaptive: 'Adaptiv', coefficient: 'Koeffitsiyentli' }, list: true, filter: true },
      { name: 'is_finished', label: 'Tugagan', type: 'bool', list: true, filter: true },
      { name: 'correct_answers', label: "To'g'ri", type: 'number', list: true },
      { name: 'total_questions', label: 'Jami', type: 'number', list: true },
      { name: 'score', label: 'Natija %', type: 'float', list: true },
      { name: 'final_grade', label: 'Baho', type: 'number', list: true },
      { name: 'focus_lost', label: 'Oyna almashtirish', type: 'number', list: true },
      { name: 'started_at', label: 'Boshlangan', type: 'datetime', list: true },
    ],
    order: 't.id DESC',
    rowLinks: (r, base) => [{ label: 'Proktoring', href: `${base}/proctor/${r.id}`, icon: 'camera' }],
  },

  /* ================= TOPSHIRIQLAR ================= */
  {
    key: 'assignments', table: 'assignments', title: 'Topshiriqlar', single: 'Topshiriq', icon: 'clipboard', group: 'Topshiriqlar',
    fileField: 'file_id',
    teacher: { scope: 't.created_by = ?', owner: 'created_by' },
    fields: [
      { name: 'title', label: 'Topshiriq nomi', type: 'text', required: true, max: 255, list: true },
      { name: 'task_type', label: 'Turi', type: 'select', options: { practical: "Amaliy mashg'ulot", independent: "Mustaqil ta'lim" }, required: true, list: true, filter: true },
      disciplineField(),
      ownerField('created_by', "Mas'ul o'qituvchi"),
      { name: 'description', label: 'Topshiriq tavsifi', type: 'textarea', required: true, max: 20000 },
      { name: 'file_id', label: 'Topshiriq fayli', type: 'file' },
      { name: 'deadline', label: 'Topshirish muddati', type: 'datetime', list: true },
    ],
    extraSelect: '(SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = t.id) AS subs, (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = t.id AND s.is_graded = 0) AS pending',
    extraColumns: [{ name: 'subs', label: 'Javoblar' }, { name: 'pending', label: 'Kutilmoqda' }],
    search: ['title', 'description'], order: 't.id DESC',
    rowLinks: (r, base) => [{ label: 'Baholash', href: `${base}/grading?assignment=${r.id}&status=all`, icon: 'checkCircle' }],
    afterSave(id, d, { isNew }) {
      if (isNew) notifyDisciplineStudents(d.discipline_id, 'Yangi topshiriq', d.title, `/practical/${id}`);
    },
  },
  {
    key: 'submissions', table: 'submissions', title: 'Talabalar javoblari', single: 'Javob', icon: 'checkCircle', group: 'Topshiriqlar',
    noCreate: true,
    teacher: { scope: 't.assignment_id IN (SELECT id FROM assignments WHERE created_by = ?)' },
    fields: [
      { name: 'assignment_id', label: 'Topshiriq', type: 'fk', ref: 'assignments', list: true, filter: true, readonly: true },
      { name: 'user_id', label: 'Talaba', type: 'fk', ref: 'users', list: true, filter: true, readonly: true },
      { name: 'comment', label: 'Talaba izohi', type: 'textarea', readonly: true },
      { name: 'grade', label: 'Baho (0–100)', type: 'number', min: 0, max: 100, list: true },
      { name: 'teacher_comment', label: "O'qituvchi taqrizi", type: 'textarea', max: 5000 },
      { name: 'is_graded', label: 'Baholangan', type: 'bool', list: true, filter: true },
      { name: 'is_late', label: 'Kechikkan', type: 'bool', list: true, filter: true, readonly: true },
      { name: 'submitted_at', label: 'Topshirilgan', type: 'datetime', list: true, readonly: true },
    ],
    order: 't.is_graded, t.submitted_at DESC',
    rowLinks: (r) => (r.file_id ? [{ label: 'Fayl', href: `/files/${r.file_id}`, icon: 'download' }] : []),
    beforeSave(d, { req, old }) {
      if (d.grade !== null && d.grade !== undefined) {
        d.is_graded = 1;
        if (!old.is_graded || old.grade !== d.grade) {
          d.graded_at = db.now();
          d.graded_by = req.user.id;
        }
      } else {
        d.is_graded = 0;
        d.graded_at = null;
      }
    },
    afterSave(id, d, { old }) {
      if (d.is_graded && (!old.is_graded || old.grade !== d.grade)) {
        const a = db.get('SELECT title FROM assignments WHERE id = ?', old.assignment_id);
        notify(old.user_id, 'Javobingiz baholandi', `«${a ? a.title : ''}» — ${d.grade} ball`, `/practical/${old.assignment_id}`);
      }
    },
  },

  /* ================= FAYLLAR ================= */
  {
    key: 'folders', table: 'folders', title: 'Dars papkalari', single: 'Papka', icon: 'folder', group: 'Materiallar',
    teacher: { scope: 't.owner_id = ?', owner: 'owner_id' },
    fields: [
      { name: 'name', label: 'Mavzu nomi', type: 'text', required: true, max: 255, list: true },
      disciplineField(),
      ownerField(),
      { name: 'description', label: 'Mavzu haqida', type: 'textarea', max: 3000 },
    ],
    extraSelect: '(SELECT COUNT(*) FROM materials m WHERE m.folder_id = t.id) AS mats, (SELECT COUNT(*) FROM folder_submissions s WHERE s.folder_id = t.id) AS subs',
    extraColumns: [{ name: 'mats', label: 'Materiallar' }, { name: 'subs', label: 'Topshirilgan' }],
    search: ['name', 'description'], order: 't.id DESC',
    rowLinks: (r, base) => [
      { label: 'Materiallar', href: `${base}/r/materials?folder_id=${r.id}`, icon: 'file' },
      { label: 'Javoblar', href: `${base}/r/folder_submissions?folder_id=${r.id}`, icon: 'upload' },
    ],
  },
  {
    key: 'materials', table: 'materials', title: 'Materiallar', single: 'Material', icon: 'file', group: 'Materiallar',
    fileField: 'file_id',
    teacher: { scope: 't.folder_id IN (SELECT id FROM folders WHERE owner_id = ?)', owner: 'uploaded_by' },
    fields: [
      { name: 'folder_id', label: 'Papka', type: 'fk', ref: 'folders', required: true, list: true, filter: true },
      { name: 'title', label: 'Nomi', type: 'text', required: true, max: 255, list: true },
      { name: 'file_id', label: 'Fayl', type: 'file', required: true },
      { name: 'is_assignment', label: 'Bu uyga vazifami?', type: 'bool', default: 0, list: true, filter: true },
      { name: 'uploaded_at', label: 'Yuklangan', type: 'datetime', list: true, readonly: true },
    ],
    search: ['title'], order: 't.id DESC',
    rowLinks: (r) => (r.file_id ? [{ label: 'Fayl', href: `/files/${r.file_id}`, icon: 'download' }] : []),
    beforeSave(d, { isNew, req }) {
      if (isNew) d.uploaded_by = req.user.id;
    },
    afterSave(id, d, { isNew }) {
      if (!isNew) return;
      const f = db.get('SELECT * FROM folders WHERE id = ?', d.folder_id);
      if (f) notifyDisciplineStudents(f.discipline_id, d.is_assignment ? 'Yangi uyga vazifa' : 'Yangi material', `«${f.name}»: ${d.title}`, `/drive/folder/${f.id}`);
    },
  },
  {
    key: 'folder_submissions', table: 'folder_submissions', title: 'Uyga vazifa javoblari', single: 'Javob fayli', icon: 'upload', group: 'Materiallar',
    readOnly: true,
    teacher: { scope: 't.folder_id IN (SELECT id FROM folders WHERE owner_id = ?)' },
    fields: [
      { name: 'folder_id', label: 'Papka', type: 'fk', ref: 'folders', list: true, filter: true },
      { name: 'user_id', label: 'Talaba', type: 'fk', ref: 'users', list: true, filter: true },
      { name: 'comment', label: 'Izoh', type: 'textarea', list: true },
      { name: 'uploaded_at', label: 'Yuklangan', type: 'datetime', list: true },
    ],
    order: 't.id DESC',
    rowLinks: (r) => (r.file_id ? [{ label: 'Fayl', href: `/files/${r.file_id}`, icon: 'download' }] : []),
  },

  /* ================= FOYDALANUVCHILAR ================= */
  {
    key: 'users', table: 'users', title: 'Foydalanuvchilar', single: 'Foydalanuvchi', icon: 'users', group: 'Foydalanuvchilar',
    fields: [
      { name: 'full_name', label: "F.I.Sh", type: 'text', required: true, max: 150, list: true },
      { name: 'username', label: 'Login', type: 'text', required: true, max: 150, list: true },
      { name: 'role', label: 'Rol', type: 'select', options: ROLE_OPTS, required: true, default: 'student', list: true, filter: true },
      { name: 'group_id', label: 'Guruh (talabalar uchun)', type: 'fk', ref: 'groups', list: true, filter: true },
      { name: 'student_code', label: 'Talaba ID', type: 'text', max: 40 },
      { name: 'department_id', label: "Kafedra (o'qituvchilar uchun)", type: 'fk', ref: 'departments', filter: true },
      { name: 'position', label: 'Lavozim', type: 'text', max: 100 },
      { name: 'email', label: 'Email', type: 'email', max: 254 },
      { name: 'phone', label: 'Telefon', type: 'text', max: 30 },
      { name: 'status', label: 'Talaba holati', type: 'select', options: A.STUDENT_STATUS, default: 'active', list: true, filter: true },
      { name: 'gender', label: 'Jinsi', type: 'select', options: { '': '—', m: 'Erkak', f: 'Ayol' }, default: '' },
      { name: 'birth_date', label: "Tug'ilgan sana", type: 'date' },
      { name: 'enroll_year', label: "O'qishga kirgan yil", type: 'number', min: 1990, max: 2100 },
      { name: 'funding', label: "Ta'lim shakli (to'lov)", type: 'select', options: { '': '—', grant: 'Davlat granti', contract: "To'lov-kontrakt", super: 'Super-kontrakt' }, default: '', filter: true },
      { name: 'hire_date', label: "Ishga qabul qilingan sana (xodimlar)", type: 'date' },
      { name: 'rate', label: 'Stavka (0.25–1.5)', type: 'float', min: 0, max: 2 },
      { name: 'employment', label: 'Ish turi', type: 'select', options: { '': '—', main: 'Asosiy', internal: "Ichki o'rindosh", external: "Tashqi o'rindosh", hourly: "Soatbay" }, default: '' },
      { name: 'degree', label: 'Ilmiy daraja', type: 'select', options: { '': "Yo'q", phd: 'PhD (falsafa doktori)', dsc: 'DSc (fan doktori)', candidate: 'Fan nomzodi' }, default: '' },
      { name: 'academic_title', label: 'Ilmiy unvon', type: 'select', options: { '': "Yo'q", docent: 'Dotsent', professor: 'Professor', senior: 'Katta ilmiy xodim' }, default: '' },
      { name: 'staff_role', label: "Xodim roli (administratorlar uchun)", type: 'select', options: require('../lib/perms').STAFF_ROLES, default: '', filter: true,
        help: "Bo'sh — to'liq huquqli administrator. Dekanat, buxgalteriya, kadrlar, tyutor va boshqalar faqat o'z bo'limlarini ko'radi." },
      { name: 'citizenship', label: 'Fuqaroligi', type: 'select', options: { UZ: "O'zbekiston", KZ: "Qozog'iston", TJ: 'Tojikiston', KG: "Qirg'iziston", TM: 'Turkmaniston', AF: "Afg'oniston", RU: 'Rossiya', OTHER: 'Boshqa' }, default: 'UZ', filter: true },
      { name: 'region', label: 'Hudud (viloyat)', type: 'select', options: REGIONS, default: '', filter: true },
      { name: 'address', label: 'Doimiy manzil', type: 'text', max: 300 },
      { name: 'edu_form', label: "Ta'lim shakli", type: 'select', options: { kunduzgi: 'Kunduzgi', sirtqi: 'Sirtqi', kechki: 'Kechki', masofaviy: 'Masofaviy' }, default: 'kunduzgi', filter: true },
      { name: 'social_category', label: 'Ijtimoiy toifa', type: 'select', options: { '': "Yo'q", orphan: 'Chin yetim', disabled: "Nogironligi bor", low_income: "Kam ta'minlangan oila", iron: "«Temir daftar»", youth: '«Yoshlar daftari»', women: '«Ayollar daftari»' }, default: '' },
      { name: 'passport', label: 'Pasport seriya-raqami', type: 'text', max: 20 },
      { name: 'pinfl', label: 'JShShIR (PINFL)', type: 'text', max: 14 },
      { name: 'is_active', label: 'Faol', type: 'bool', default: 1, list: true, filter: true },
      { name: 'must_change_password', label: 'Keyingi kirishda parolni almashtirsin', type: 'bool', default: 0 },
      { name: 'password', label: 'Parol', type: 'password', virtual: true, help: "Tahrirlashda bo'sh qoldirsangiz — o'zgarmaydi" },
      { name: 'last_login_at', label: 'Oxirgi kirish', type: 'datetime', list: true, readonly: true },
    ],
    search: ['username', 'full_name', 'email', 'student_code', 'group_name'], order: 't.role, t.full_name',
    // Registrator — faqat talabalar, kadrlar bo'limi — faqat o'qituvchilar (administratorlarni ko'rmaydi, o'chira olmaydi)
    staffScope: { registrar: "t.role = 'student'", hr: "t.role = 'teacher'" },
    rowLinks: (r) => (r.role === 'student' ? [
      { label: 'Natijalar', href: `/students/${r.id}`, icon: 'chart' },
      { label: 'Transkript', href: `/admin/transcript/${r.id}`, icon: 'scroll' },
    ] : []),
    async beforeSave(d, { isNew, req, old, errors }) {
      if (!/^[\w.@+-]{3,150}$/.test(d.username || '')) errors.username = '3–150 belgi: harflar, raqamlar va @ . + - _';
      else {
        const dup = db.get('SELECT id FROM users WHERE username = ? AND id != ?', d.username, isNew ? 0 : old.id);
        if (dup) errors.username = 'Bu login band.';
      }
      if (!d.status) d.status = 'active';
      if (d.pinfl && !/^\d{14}$/.test(d.pinfl)) errors.pinfl = 'JShShIR 14 ta raqamdan iborat.';
      if (d.role !== 'admin') d.staff_role = '';
      // Cheklangan xodim (dekanat, kadrlar …) administrator yaratolmaydi va rollarni o'zgartirolmaydi
      if (req.user.staff_role) {
        const allowedRole = { registrar: 'student', hr: 'teacher' }[req.user.staff_role];
        if (!allowedRole) errors.role = "Foydalanuvchilarni boshqarishga ruxsatingiz yo'q.";
        else if (d.role !== allowedRole || (!isNew && old.role !== allowedRole)) {
          errors.role = allowedRole === 'student' ? "Registrator faqat talaba hisoblarini boshqaradi." : "Kadrlar bo'limi faqat o'qituvchi hisoblarini boshqaradi.";
        }
        d.staff_role = '';
      }
      if (d.role === 'student' && !d.group_id) errors.group_id = 'Talaba uchun guruhni tanlang.';
      if (d.role !== 'student') d.group_id = null;
      if (!isNew && old.id === req.user.id) {
        if (d.role !== 'admin') errors.role = "O'zingizni administrator rolidan chiqara olmaysiz.";
        if (!d.is_active) errors.is_active = "O'z hisobingizni bloklay olmaysiz.";
      }
      const pw = d.password;
      delete d.password;
      if (isNew && !pw) errors.password = 'Yangi foydalanuvchi uchun parol kiriting.';
      if (pw) {
        const p = passwordProblem(pw, d.username);
        if (p) errors.password = p;
        else d.password_hash = await hashPassword(pw);
      }
    },
    afterSave(id, d, { isNew, req }) {
      if (!isNew && (!d.is_active || d.password_hash)) destroyUserSessions(id, id === req.user.id ? req.sessionId : '');
    },
    beforeDelete(row, { req }) {
      if (row.id === req.user.id) return "O'z hisobingizni o'chira olmaysiz.";
      if (req.user.staff_role) {
        const allowedRole = { registrar: 'student', hr: 'teacher' }[req.user.staff_role];
        if (row.role !== allowedRole) return "Bu hisobni o'chirishga ruxsatingiz yo'q.";
      }
      if (row.role === 'admin' && db.value("SELECT COUNT(*) FROM users WHERE role = 'admin'") <= 1) return "Oxirgi administratorni o'chirib bo'lmaydi.";
      return null;
    },
  },
  {
    key: 'bot_knowledge', table: 'bot_knowledge', title: 'Chatbot bilimlari', single: 'Bot bilimi', icon: 'bot', group: 'Tizim',
    fields: [
      { name: 'category', label: 'Kategoriya', type: 'text', max: 100, list: true, filter: true },
      { name: 'keyword', label: "Kalit so'z(lar)", type: 'text', required: true, max: 255, list: true, help: 'Sinonimlarni vergul bilan ajrating' },
      { name: 'answer', label: 'Javob', type: 'textarea', required: true, max: 5000, list: true },
    ],
    search: ['keyword', 'answer', 'category'], order: 't.category, t.keyword',
    afterSave: () => chatbot.invalidate(),
    afterDelete: () => chatbot.invalidate(),
  },
  {
    key: 'progress', table: 'progress', title: 'Kurs progressi', single: 'Progress', icon: 'chart', group: 'Tizim',
    readOnly: true,
    fields: [
      { name: 'user_id', label: 'Talaba', type: 'fk', ref: 'users', list: true, filter: true },
      { name: 'element_id', label: 'Dars', type: 'fk', ref: 'elements', list: true, filter: true },
      { name: 'completed', label: 'Bajarildi', type: 'bool', list: true, filter: true },
      { name: 'attempts', label: 'Urinishlar', type: 'number', list: true },
      { name: 'completed_at', label: 'Bajarilgan vaqt', type: 'datetime', list: true },
    ],
    order: 't.updated_at DESC',
  },
  {
    key: 'certificates', table: 'certificates', title: 'Sertifikatlar', single: 'Sertifikat', icon: 'award', group: 'Tizim',
    readOnly: true,
    fields: [
      { name: 'user_id', label: 'Talaba', type: 'fk', ref: 'users', list: true, filter: true },
      { name: 'code', label: 'Kod', type: 'text', list: true },
      { name: 'mastery', label: "O'zlashtirish %", type: 'number', list: true },
      { name: 'issued_at', label: 'Berilgan', type: 'datetime', list: true },
    ],
    search: ['code'], order: 't.id DESC',
    rowLinks: (r) => [{ label: 'Tekshirish', href: `/verify/${r.code}`, icon: 'shield' }],
  },
  /* ================= AKADEMIK JARAYON (4.0) ================= */
  {
    key: 'curriculum', table: 'curriculum', title: "O'quv reja (semestrlar bo'yicha)", single: "O'quv reja qatori", icon: 'route', group: "O'quv jarayoni",
    fields: [
      { name: 'direction_id', label: "Yo'nalish", type: 'fk', ref: 'directions', required: true, list: true, filter: true },
      { name: 'semester_no', label: 'Semestr (1–12)', type: 'number', min: 1, max: 12, required: true, default: 1, list: true, filter: true, numeric: true },
      { name: 'discipline_id', label: 'Fan', type: 'fk', ref: 'disciplines', required: true, list: true, filter: true },
      { name: 'credits', label: 'Kredit', type: 'float', min: 0, max: 30, default: 4, list: true },
      { name: 'hours', label: 'Jami soat', type: 'number', min: 0, max: 1000, default: 120, list: true },
      { name: 'control_type', label: 'Nazorat shakli', type: 'select', options: A.CONTROL_TYPES, required: true, default: 'exam', list: true },
      { name: 'is_elective', label: 'Tanlov fani', type: 'bool', default: 0, list: true },
    ],
    order: 't.direction_id, t.semester_no, t.id',
    rowLinks: (r) => [{ label: "Reja ko'rinishi", href: `/admin/curriculum/${r.direction_id}`, icon: 'route' }],
    beforeSave(d, { isNew, old, errors }) {
      if (db.get('SELECT id FROM curriculum WHERE direction_id = ? AND semester_no = ? AND discipline_id = ? AND id != ?', d.direction_id, d.semester_no, d.discipline_id, isNew ? 0 : old.id)) errors.discipline_id = "Bu fan shu semestr rejasida allaqachon bor.";
    },
  },
  {
    key: 'exams', table: 'exams', title: 'Imtihonlar jadvali', single: 'Imtihon', icon: 'clock', group: "O'quv jarayoni",
    fields: [
      { name: 'semester_id', label: 'Semestr', type: 'fk', ref: 'semesters', required: true, list: true, filter: true },
      { name: 'group_id', label: 'Guruh', type: 'fk', ref: 'groups', required: true, list: true, filter: true },
      { name: 'discipline_id', label: 'Fan', type: 'fk', ref: 'disciplines', required: true, list: true, filter: true },
      { name: 'kind', label: 'Nazorat turi', type: 'select', options: A.EXAM_KINDS, required: true, default: 'yn', list: true, filter: true },
      { name: 'form', label: 'Shakli', type: 'select', options: A.EXAM_FORMS, required: true, default: 'written', list: true },
      { name: 'exam_date', label: 'Sana', type: 'date', required: true, list: true },
      { name: 'start_time', label: 'Boshlanish vaqti (SS:DD)', type: 'text', required: true, max: 5, default: '09:00', list: true },
      { name: 'duration_min', label: 'Davomiyligi (daqiqa)', type: 'number', min: 10, max: 600, default: 80 },
      { name: 'room', label: 'Xona', type: 'text', max: 30, list: true },
      { name: 'chair_id', label: 'Komissiya raisi', type: 'fk', ref: 'teachers', list: true },
      { name: 'members', label: "Komissiya a'zolari", type: 'textarea', max: 1000, help: "F.I.Sh lar, har biri yangi qatorda" },
      { name: 'note', label: 'Izoh', type: 'textarea', max: 1000 },
    ],
    order: 't.exam_date, t.start_time',
    beforeSave(d, { isNew, old, errors }) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.start_time || '')) return void (errors.start_time = 'Vaqt formati: 09:00');
      const c = A.examConflicts({ id: isNew ? 0 : old.id, groupId: d.group_id, examDate: d.exam_date, startTime: d.start_time, duration: d.duration_min, room: d.room, chairId: d.chair_id });
      if (c.length) errors.exam_date = `To'qnashuv: ${c.join('; ')}`;
    },
    afterSave(id, d, { isNew }) {
      if (!isNew) return;
      const disc = db.get('SELECT name FROM disciplines WHERE id = ?', d.discipline_id) || {};
      for (const s of uni.groupStudents(d.group_id)) notify(s.id, `${A.EXAM_KINDS[d.kind]}: ${disc.name}`, `${d.exam_date}, ${d.start_time}${d.room ? ', ' + d.room + ' xona' : ''}`, '/exams');
    },
  },
  {
    key: 'holidays', table: 'holidays', title: 'Dam olish va bayram kunlari', single: 'Dam olish kuni', icon: 'flag', group: "O'quv jarayoni",
    fields: [
      { name: 'date', label: 'Sana', type: 'date', required: true, list: true },
      { name: 'name', label: 'Nomi', type: 'text', required: true, max: 150, list: true },
    ],
    order: 't.date',
    beforeSave(d, { isNew, old, errors }) {
      if (db.get('SELECT id FROM holidays WHERE date = ? AND id != ?', d.date, isNew ? 0 : old.id)) errors.date = 'Bu sana allaqachon kiritilgan.';
    },
  },
  {
    key: 'lesson_changes', table: 'lesson_changes', title: "Jadval o'zgarishlari", single: "Jadval o'zgarishi", icon: 'repeat', group: "O'quv jarayoni",
    fields: [
      { name: 'schedule_id', label: 'Dars (jadvaldan)', type: 'fk', ref: 'schedule', required: true, list: true },
      { name: 'date', label: 'Dars sanasi', type: 'date', required: true, list: true },
      { name: 'kind', label: "O'zgarish turi", type: 'select', options: A.CHANGE_KINDS, required: true, default: 'substitute', list: true, filter: true },
      { name: 'substitute_id', label: "O'rinbosar o'qituvchi (almashtirishda)", type: 'fk', ref: 'teachers', list: true },
      { name: 'new_date', label: "Yangi sana (ko'chirishda)", type: 'date', list: true },
      { name: 'new_pair', label: 'Yangi para', type: 'number', min: 1, max: 8 },
      { name: 'new_room', label: 'Yangi xona', type: 'text', max: 30 },
      { name: 'reason', label: 'Sabab', type: 'text', max: 255, list: true },
    ],
    order: 't.date DESC',
    beforeSave(d, { isNew, old, errors, req }) {
      const s = db.get('SELECT s.*, l.group_id, l.teacher_id FROM schedule s JOIN teaching_loads l ON l.id = s.load_id WHERE s.id = ?', d.schedule_id);
      if (!s) return void (errors.schedule_id = 'Dars topilmadi.');
      if (uni.weekdayOf(d.date) !== s.weekday) errors.date = `Bu dars ${uni.WEEKDAYS[s.weekday]} kunlari o'tiladi — sana mos emas.`;
      if (db.get('SELECT id FROM lesson_changes WHERE schedule_id = ? AND date = ? AND id != ?', d.schedule_id, d.date, isNew ? 0 : old.id)) errors.date = "Shu dars uchun bu sanada o'zgarish allaqachon bor.";
      if (d.kind === 'substitute') {
        if (!d.substitute_id) errors.substitute_id = "O'rinbosar o'qituvchini tanlang.";
        else if (d.substitute_id === s.teacher_id) errors.substitute_id = "Asosiy o'qituvchining o'zi tanlandi.";
        else {
          const busy = uni.lessonsOn(d.date, { teacherId: d.substitute_id }).find((l) => l.pair === s.pair && l.id !== s.id);
          if (busy) errors.substitute_id = `Bu o'qituvchi shu vaqtda ${busy.group_name} guruhida dars o'tadi.`;
        }
      } else d.substitute_id = null;
      if (d.kind === 'move') {
        if (!d.new_date) errors.new_date = 'Yangi sanani kiriting.';
        else if (uni.holidayOn(d.new_date)) errors.new_date = 'Yangi sana — dam olish kuni.';
        if (!d.new_pair) d.new_pair = s.pair;
        if (d.new_date && !errors.new_date) {
          const clash = uni.lessonsOn(d.new_date, { groupId: s.group_id }).find((l) => l.pair === d.new_pair);
          if (clash) errors.new_pair = `Guruhda bu vaqtda «${clash.discipline_name}» darsi bor.`;
          const tclash = uni.lessonsOn(d.new_date, { teacherId: s.teacher_id }).find((l) => l.pair === d.new_pair);
          if (!clash && tclash) errors.new_pair = `O'qituvchi bu vaqtda ${tclash.group_name} guruhida band.`;
        }
      } else { d.new_date = ''; d.new_pair = null; }
      d.created_by = req.user.id;
    },
    afterSave(id, d) {
      const s = db.get('SELECT s.*, l.group_id, l.teacher_id, dd.name AS dn FROM schedule s JOIN teaching_loads l ON l.id = s.load_id JOIN disciplines dd ON dd.id = l.discipline_id WHERE s.id = ?', d.schedule_id);
      if (!s) return;
      const text = d.kind === 'cancel' ? `${d.date}: «${s.dn}» darsi bekor qilindi` : d.kind === 'move' ? `${d.date}: «${s.dn}» darsi ${d.new_date}, ${d.new_pair}-paraga ko'chirildi` : `${d.date}: «${s.dn}» darsini o'rinbosar o'qituvchi o'tadi`;
      for (const st of uni.groupStudents(s.group_id)) notify(st.id, "Jadvalda o'zgarish", text, '/schedule');
      notify(s.teacher_id, "Jadvalda o'zgarish", text, '/teacher/schedule');
      if (d.substitute_id) notify(d.substitute_id, "Siz o'rinbosar etib tayinlandingiz", text, '/teacher/attendance');
    },
  },
  {
    key: 'absence_excuses', table: 'absence_excuses', title: "Sababli qoldirish ma'lumotnomalari", single: "Ma'lumotnoma", icon: 'file', group: "O'quv jarayoni",
    readOnly: true,
    fields: [
      { name: 'student_id', label: 'Talaba', type: 'fk', ref: 'students', list: true, filter: true },
      { name: 'date_from', label: 'Dan', type: 'date', list: true },
      { name: 'date_to', label: 'Gacha', type: 'date', list: true },
      { name: 'kind', label: 'Sabab turi', type: 'select', options: A.EXCUSE_KINDS, list: true, filter: true },
      { name: 'status', label: 'Holat', type: 'select', options: A.EXCUSE_STATUS, list: true, filter: true },
      { name: 'affected', label: "O'zgargan darslar", type: 'number', list: true },
    ],
    order: 't.id DESC',
    rowLinks: () => [{ label: "Ko'rib chiqish", href: '/admin/excuses', icon: 'checkCircle' }],
  },

  /* ================= MOLIYA, TURAR JOY, KADRLAR, ILMIY ISH, BUYRUQLAR ================= */
  {
    key: 'contracts', table: 'contracts', title: "To'lov-kontrakt shartnomalari", single: 'Shartnoma', icon: 'wallet', group: 'Moliya va turar joy',
    fields: [
      { name: 'student_id', label: 'Talaba', type: 'fk', ref: 'students', required: true, list: true, filter: true },
      { name: 'academic_year', label: "O'quv yili (2026-2027)", type: 'text', required: true, max: 9, list: true, filter: true },
      { name: 'number', label: 'Shartnoma raqami', type: 'text', max: 40, list: true },
      { name: 'kind', label: 'Turi', type: 'select', options: A.CONTRACT_KINDS, required: true, default: 'contract', list: true, filter: true },
      { name: 'amount', label: "Shartnoma summasi (so'm)", type: 'float', min: 0, max: 1e10, required: true, list: true },
      { name: 'discount_percent', label: 'Imtiyoz (%)', type: 'float', min: 0, max: 100, default: 0 },
      { name: 'due_date', label: "To'lov muddati", type: 'date', list: true },
      { name: 'note', label: 'Izoh', type: 'text', max: 255 },
    ],
    extraSelect: '(SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.contract_id = t.id) AS paid',
    extraColumns: [{ name: 'paid', label: "To'langan" }],
    search: ['number'], order: 't.id DESC',
    rowLinks: (r) => [{ label: "To'lovlar", href: `/admin/r/payments?contract_id=${r.id}`, icon: 'wallet' }],
    beforeSave(d, { isNew, old, errors }) {
      if (!/^\d{4}-\d{4}$/.test(d.academic_year || '')) errors.academic_year = 'Format: 2026-2027';
      else if (db.get('SELECT id FROM contracts WHERE student_id = ? AND academic_year = ? AND id != ?', d.student_id, d.academic_year, isNew ? 0 : old.id)) errors.academic_year = "Bu talaba uchun shu o'quv yilida shartnoma bor.";
    },
  },
  {
    key: 'payments', table: 'payments', title: "To'lovlar", single: "To'lov", icon: 'wallet', group: 'Moliya va turar joy',
    fields: [
      { name: 'contract_id', label: 'Shartnoma', type: 'fk', ref: 'contracts', required: true, list: true, filter: true },
      { name: 'amount', label: "Summa (so'm)", type: 'float', min: 1, max: 1e10, required: true, list: true },
      { name: 'paid_at', label: "To'lov sanasi", type: 'date', required: true, list: true },
      { name: 'doc_no', label: "To'lov hujjati raqami", type: 'text', max: 60, list: true },
      { name: 'method', label: "To'lov usuli", type: 'select', options: { bank: 'Bank orqali', card: 'Plastik karta', click: 'Click / Payme', cash: 'Kassa' }, required: true, default: 'bank', list: true },
      { name: 'note', label: 'Izoh', type: 'text', max: 255 },
    ],
    order: 't.paid_at DESC',
    beforeSave(d, { req }) { d.created_by = req.user.id; },
    afterSave(id, d, { isNew }) {
      if (!isNew) return;
      const c = db.get('SELECT * FROM contracts WHERE id = ?', d.contract_id);
      if (c) notify(c.student_id, "To'lov qabul qilindi", `${Math.round(d.amount).toLocaleString('ru-RU')} so'm (${d.paid_at})`, '/contract');
    },
  },
  {
    key: 'dorm_buildings', table: 'dorm_buildings', title: 'Talabalar turar joylari', single: 'Turar joy binosi', icon: 'building', group: 'Moliya va turar joy',
    fields: [
      { name: 'name', label: 'Nomi', type: 'text', required: true, max: 150, list: true },
      { name: 'address', label: 'Manzil', type: 'text', max: 255, list: true },
      { name: 'gender', label: 'Kimlar uchun', type: 'select', options: { mixed: 'Aralash', m: "O'g'il bolalar", f: 'Qiz bolalar' }, default: 'mixed', list: true },
      { name: 'manager', label: 'Mudir (F.I.Sh, telefon)', type: 'text', max: 150, list: true },
      { name: 'monthly_fee', label: "Oylik to'lov (so'm)", type: 'float', min: 0, max: 1e9, default: 0 },
    ],
    extraSelect: '(SELECT COALESCE(SUM(capacity), 0) FROM dorm_rooms r WHERE r.building_id = t.id) AS cap, (SELECT COUNT(*) FROM dorm_residents x JOIN dorm_rooms r ON r.id = x.room_id WHERE r.building_id = t.id AND x.status = \'living\') AS living',
    extraColumns: [{ name: 'cap', label: "O'rinlar" }, { name: 'living', label: 'Yashovchilar' }],
    order: 't.name',
    rowLinks: (r) => [{ label: 'Xonalar', href: `/admin/dorm?building=${r.id}`, icon: 'building' }],
  },
  {
    key: 'dorm_rooms', table: 'dorm_rooms', title: 'Turar joy xonalari', single: 'Xona', icon: 'building', group: 'Moliya va turar joy',
    fields: [
      { name: 'building_id', label: 'Bino', type: 'fk', ref: 'dorm_buildings', required: true, list: true, filter: true },
      { name: 'number', label: 'Xona raqami', type: 'text', required: true, max: 20, list: true },
      { name: 'floor', label: 'Qavat', type: 'number', min: 0, max: 50, default: 1, list: true },
      { name: 'capacity', label: "O'rinlar soni", type: 'number', min: 1, max: 20, default: 4, list: true },
    ],
    extraSelect: "(SELECT COUNT(*) FROM dorm_residents x WHERE x.room_id = t.id AND x.status = 'living') AS living",
    extraColumns: [{ name: 'living', label: 'Band' }],
    order: 't.building_id, t.floor, t.number',
    beforeSave(d, { isNew, old, errors }) {
      if (db.get('SELECT id FROM dorm_rooms WHERE building_id = ? AND number = ? AND id != ?', d.building_id, d.number, isNew ? 0 : old.id)) errors.number = 'Bu binoda shunday xona bor.';
    },
  },
  {
    key: 'dorm_residents', table: 'dorm_residents', title: 'Turar joyga joylashtirish', single: 'Joylashtirish', icon: 'home', group: 'Moliya va turar joy',
    fields: [
      { name: 'student_id', label: 'Talaba', type: 'fk', ref: 'students', required: true, list: true, filter: true },
      { name: 'room_id', label: 'Xona', type: 'fk', ref: 'dorm_rooms', required: true, list: true, filter: true },
      { name: 'check_in', label: 'Joylashgan sana', type: 'date', required: true, list: true },
      { name: 'check_out', label: 'Chiqqan sana', type: 'date', list: true },
      { name: 'status', label: 'Holat', type: 'select', options: { living: 'Yashamoqda', left: 'Chiqib ketgan' }, required: true, default: 'living', list: true, filter: true },
      { name: 'note', label: 'Izoh', type: 'text', max: 255 },
    ],
    order: 't.id DESC',
    beforeSave(d, { isNew, old, errors }) {
      if (d.status === 'living') {
        const room = db.get('SELECT * FROM dorm_rooms WHERE id = ?', d.room_id);
        const busy = db.value("SELECT COUNT(*) FROM dorm_residents WHERE room_id = ? AND status = 'living' AND id != ?", d.room_id, isNew ? 0 : old.id);
        if (room && busy >= room.capacity) errors.room_id = `Xonada bo'sh joy yo'q (${busy}/${room.capacity}).`;
        if (db.get("SELECT id FROM dorm_residents WHERE student_id = ? AND status = 'living' AND id != ?", d.student_id, isNew ? 0 : old.id)) errors.student_id = 'Talaba boshqa xonada yashamoqda — avval u yozuvni «Chiqib ketgan» qiling.';
        const b = room && db.get('SELECT gender FROM dorm_buildings WHERE id = ?', room.building_id);
        const st = db.get('SELECT gender FROM users WHERE id = ?', d.student_id);
        if (b && st && b.gender !== 'mixed' && st.gender && st.gender !== b.gender) errors.room_id = 'Bino talaba jinsiga mos emas.';
      } else if (!d.check_out) d.check_out = uni.today();
    },
  },
  {
    key: 'publications', table: 'publications', title: 'Ilmiy ishlar (nashrlar)', single: 'Nashr', icon: 'book', group: 'Kadrlar va ilmiy ish',
    fileField: 'file_id',
    teacher: { scope: 't.author_id = ?', owner: 'author_id' },
    fields: [
      { name: 'title', label: 'Nomi', type: 'text', required: true, max: 500, list: true },
      { name: 'author_id', label: 'Muallif', type: 'fk', ref: 'teachers', required: true, list: true, filter: true, adminOnly: true },
      { name: 'kind', label: 'Turi', type: 'select', options: A.PUB_KINDS, required: true, default: 'article', list: true, filter: true },
      { name: 'venue', label: 'Jurnal / nashriyot / konferensiya', type: 'text', max: 300, list: true },
      { name: 'year', label: 'Yil', type: 'number', min: 1950, max: 2100, required: true, list: true, filter: true },
      { name: 'indexing', label: 'Indeksatsiya', type: 'select', options: A.PUB_INDEX, required: true, default: 'local', list: true, filter: true },
      { name: 'coauthors', label: 'Hammualliflar', type: 'text', max: 500 },
      { name: 'doi', label: 'DOI', type: 'text', max: 100 },
      { name: 'url', label: 'Havola', type: 'url', max: 500 },
      { name: 'file_id', label: 'Fayl (PDF)', type: 'file' },
    ],
    search: ['title', 'venue', 'coauthors'], order: 't.year DESC, t.id DESC',
  },
  {
    key: 'orders', table: 'orders', title: 'Buyruqlar', single: 'Buyruq', icon: 'scroll', group: 'Kadrlar va ilmiy ish',
    fields: [
      { name: 'number', label: 'Buyruq raqami', type: 'text', required: true, max: 40, list: true },
      { name: 'date', label: 'Sana', type: 'date', required: true, list: true },
      { name: 'kind', label: 'Turi', type: 'select', options: A.ORDER_KINDS, required: true, default: 'transfer_group', list: true, filter: true },
      { name: 'title', label: 'Sarlavha', type: 'text', required: true, max: 255, list: true },
      { name: 'body', label: 'Matn', type: 'textarea', max: 20000 },
      { name: 'signed_by', label: 'Imzolagan (rektor / prorektor)', type: 'text', max: 150 },
      { name: 'applied_at', label: "Qo'llangan", type: 'datetime', list: true, readonly: true },
    ],
    extraSelect: '(SELECT COUNT(*) FROM order_items i WHERE i.order_id = t.id) AS items',
    extraColumns: [{ name: 'items', label: 'Talabalar' }],
    search: ['number', 'title'], order: 't.date DESC, t.id DESC',
    rowLinks: (r) => [{ label: 'Talabalar va qo\'llash', href: `/admin/orders/${r.id}`, icon: 'users' }],
    beforeSave(d, { req, isNew }) { if (isNew) d.created_by = req.user.id; },
    beforeDelete(row) { return row.applied_at ? "Qo'llangan buyruqni o'chirib bo'lmaydi." : null; },
  },
  /* ================= 5.0: Universitet boshqaruvi bo'limlari ================= */
  {
    key: 'admission_quotas', table: 'admission_quotas', title: 'Qabul kvotalari', single: 'Kvota', icon: 'clipboard', group: 'Talabalar',
    fields: [
      { name: 'year', label: "O'quv yili (qabul yili)", type: 'number', min: 2000, max: 2100, required: true, list: true, filter: true },
      { name: 'direction_id', label: "Ta'lim yo'nalishi", type: 'fk', ref: 'directions', required: true, list: true, filter: true },
      { name: 'edu_form', label: "Ta'lim shakli", type: 'select', options: { kunduzgi: 'Kunduzgi', sirtqi: 'Sirtqi', kechki: 'Kechki', masofaviy: 'Masofaviy' }, default: 'kunduzgi', list: true, filter: true },
      { name: 'grant_count', label: 'Davlat granti o‘rinlari', type: 'number', min: 0, max: 5000, default: 0, list: true },
      { name: 'contract_count', label: "To'lov-kontrakt o'rinlari", type: 'number', min: 0, max: 20000, default: 0, list: true },
      { name: 'status', label: 'Holati', type: 'select', options: { draft: 'Loyiha', signed: 'Elektron imzolangan', sent: 'Vazirlikka yuborilgan' }, default: 'draft', list: true, filter: true, readonly: true },
      { name: 'signed_by', label: 'Imzolagan', type: 'text', max: 150, readonly: true, list: true },
      { name: 'note', label: 'Izoh', type: 'textarea', max: 2000 },
    ],
    order: 't.year DESC, t.id',
    rowLinks: (r, base) => (r.status === 'draft' ? [{ label: 'E-imzo bilan imzolash', href: `${base}/quotas/${r.id}/sign`, icon: 'shield' }] : [{ label: 'Hujjat', href: `${base}/quotas/${r.id}/sign`, icon: 'file' }]),
  },
  {
    key: 'diplomas', table: 'diplomas', title: 'Diplomlar reyestri', single: 'Diplom', icon: 'award', group: 'Talabalar',
    fields: [
      { name: 'student_id', label: 'Bitiruvchi', type: 'fk', ref: 'students', required: true, list: true },
      { name: 'series', label: 'Seriya', type: 'text', max: 4, required: true, default: 'B', list: true },
      { name: 'number', label: 'Raqam', type: 'text', max: 20, required: true, list: true },
      { name: 'reg_number', label: 'Qayd raqami', type: 'text', max: 30, list: true },
      { name: 'issued_at', label: 'Berilgan sana', type: 'date', required: true, list: true },
      { name: 'honors', label: 'Imtiyozli (qizil) diplom', type: 'bool', default: 0, list: true, filter: true },
      { name: 'qualification', label: 'Malaka', type: 'text', max: 255 },
    ],
    search: ['number', 'reg_number'], order: 't.issued_at DESC',
    beforeSave(d, { isNew, old, errors }) {
      const dup = db.get('SELECT id FROM diplomas WHERE series = ? AND number = ? AND id != ?', d.series, d.number, isNew ? 0 : old.id);
      if (dup) errors.number = 'Bu seriya va raqamli diplom reyestrda mavjud.';
    },
  },
  {
    key: 'master_theses', table: 'master_theses', title: 'Magistrlik dissertatsiyalari', single: 'Dissertatsiya', icon: 'graduation', group: 'Talabalar',
    fields: [
      { name: 'student_id', label: 'Magistrant', type: 'fk', ref: 'students', required: true, list: true },
      { name: 'topic', label: 'Mavzu', type: 'text', max: 500, required: true, list: true },
      { name: 'supervisor_id', label: 'Ilmiy rahbar', type: 'fk', ref: 'teachers', list: true, filter: true },
      { name: 'stage', label: 'Bosqich', type: 'select', options: { topic: 'Mavzu tasdiqlangan', literature: 'Adabiyotlar tahlili', research: 'Tadqiqot / tajriba', draft: "Qo'lyozma", predefense: 'Dastlabki himoya', defense: 'Himoya', done: 'Himoya qilingan' }, default: 'topic', list: true, filter: true },
      { name: 'progress', label: 'Bajarilish (%)', type: 'number', min: 0, max: 100, default: 0, list: true },
      { name: 'predefense_date', label: 'Dastlabki himoya sanasi', type: 'date' },
      { name: 'defense_date', label: 'Himoya sanasi', type: 'date', list: true },
      { name: 'note', label: 'Izoh', type: 'textarea', max: 3000 },
    ],
    search: ['topic'], order: 't.defense_date, t.id',
  },
  {
    key: 'staff_trainings', table: 'staff_trainings', title: 'Malaka oshirish', single: 'Malaka oshirish', icon: 'medal', group: 'Kadrlar',
    fields: [
      { name: 'user_id', label: "Xodim", type: 'fk', ref: 'teachers', required: true, list: true, filter: true },
      { name: 'title', label: 'Kurs / dastur nomi', type: 'text', max: 300, required: true, list: true },
      { name: 'organization', label: 'Tashkilot', type: 'text', max: 300, list: true },
      { name: 'start_date', label: 'Boshlanish', type: 'date', required: true, list: true },
      { name: 'end_date', label: 'Tugash', type: 'date', required: true, list: true },
      { name: 'hours', label: 'Soat', type: 'number', min: 1, max: 2000, default: 72, list: true },
      { name: 'certificate', label: 'Sertifikat raqami', type: 'text', max: 60 },
    ],
    search: ['title', 'organization'], order: 't.end_date DESC',
    beforeSave(d, { errors }) { if (d.start_date && d.end_date && d.end_date < d.start_date) errors.end_date = 'Tugash sanasi boshlanishdan oldin bo‘lishi mumkin emas.'; },
  },
  {
    key: 'attestations', table: 'attestations', title: 'Attestatsiya', single: 'Attestatsiya', icon: 'shield', group: 'Kadrlar',
    fields: [
      { name: 'user_id', label: 'Xodim', type: 'fk', ref: 'teachers', required: true, list: true, filter: true },
      { name: 'date', label: 'Sana', type: 'date', required: true, list: true },
      { name: 'result', label: 'Natija', type: 'select', options: { passed: 'Lavozimiga munosib', conditional: 'Shartli munosib', failed: 'Munosib emas' }, default: 'passed', list: true, filter: true },
      { name: 'next_date', label: 'Keyingi attestatsiya', type: 'date', list: true },
      { name: 'commission', label: 'Komissiya', type: 'text', max: 300 },
      { name: 'note', label: 'Izoh', type: 'textarea', max: 2000 },
    ],
    order: 't.date DESC',
  },
  {
    key: 'stipends', table: 'stipends', title: 'Stipendiyalar', single: 'Stipendiya', icon: 'wallet', group: 'Moliya',
    fields: [
      { name: 'student_id', label: 'Talaba', type: 'fk', ref: 'students', required: true, list: true },
      { name: 'month', label: 'Oy (YYYY-MM)', type: 'text', max: 7, required: true, list: true, filter: true },
      { name: 'kind', label: 'Turi', type: 'select', options: { basic: 'Asosiy', increased: "Oshirilgan (a'lochi)", social: 'Ijtimoiy', named: 'Nomdor (Prezident/davlat)' }, default: 'basic', list: true, filter: true },
      { name: 'amount', label: "Summa (so'm)", type: 'float', min: 0, max: 100000000, required: true, list: true },
      { name: 'paid', label: "To'langan", type: 'bool', default: 0, list: true, filter: true },
    ],
    order: 't.month DESC, t.id',
    beforeSave(d, { errors }) { if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(d.month || '')) errors.month = 'Format: 2026-09'; },
  },
  {
    key: 'social_activities', table: 'social_activities', title: 'Ijtimoiy faollik', single: 'Faollik', icon: 'heart', group: 'Talabalar',
    fields: [
      { name: 'student_id', label: 'Talaba', type: 'fk', ref: 'students', required: true, list: true },
      { name: 'category', label: "Yo'nalish", type: 'select', options: SOCIAL_CATS, default: 'spiritual', list: true, filter: true },
      { name: 'title', label: 'Tadbir / faoliyat', type: 'text', max: 300, required: true, list: true },
      { name: 'date', label: 'Sana', type: 'date', required: true, list: true },
      { name: 'points', label: 'Ball', type: 'number', min: 0, max: 100, default: 1, list: true },
      { name: 'status', label: 'Holati', type: 'select', options: { pending: 'Tekshirilmoqda', verified: 'Tasdiqlangan', rejected: 'Rad etilgan' }, default: 'pending', list: true, filter: true },
    ],
    search: ['title'], order: 't.date DESC',
  },

];

const byKey = Object.fromEntries(resources.map((r) => [r.key, r]));

/** Panel uchun resurslar guruhlari */
function groupsFor(panel) {
  const list = panel === 'teacher' ? resources.filter((r) => r.teacher) : resources;
  const out = [];
  for (const r of list) {
    let g = out.find((x) => x.name === r.group);
    if (!g) out.push((g = { name: r.group, items: [] }));
    g.items.push(r);
  }
  return out;
}

module.exports = { SOCIAL_CATS, REGIONS, resources, byKey, groupsFor, REFS, MODE_OPTS, LESSON_OPTS, ROLE_OPTS };
