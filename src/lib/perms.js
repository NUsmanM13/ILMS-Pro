'use strict';
/**
 * Boshqaruv paneli xodim rollari (universitet bo'linmalari kabi): users.role = 'admin' bo'lgan xodimga staff_role beriladi.
 * Bo'sh staff_role — to'liq huquqli administrator. Har bir rol uchun ruxsat etilgan yo'l prefikslari.
 */
const STAFF_ROLES = {
  '': 'Administrator (to‘liq huquq)',
  rector: 'Rektorat (rahbariyat)',
  dean: 'Dekanat',
  registrar: 'Registrator ofisi (talabalar bo‘limi)',
  hr: 'Kadrlar bo‘limi',
  accountant: 'Buxgalteriya',
  tutor: 'Tyutor',
  methodist: 'O‘quv-uslubiy bo‘lim',
};

const COMMON = ['/admin/profile'];
const P = {
  rector: ['/admin/rector', '/admin/reports', '/admin/contingent', '/admin/kpi', '/admin/students', '/admin/gradebooks', '/admin/gradebook', '/admin/attendance', '/admin/debts',
    '/admin/finance', '/admin/hr', '/admin/research', '/admin/neuro', '/admin/experiments', '/admin/surveys', '/admin/graduates', '/admin/applications', '/admin/stipends', '/admin/transcript'],
  dean: ['/admin/r/groups', '/admin/r/disciplines', '/admin/r/teaching_loads', '/admin/schedule', '/admin/attendance', '/admin/gradebooks', '/admin/gradebook', '/admin/r/exams', '/admin/debts',
    '/admin/retakes', '/admin/appeals', '/admin/excuses', '/admin/r/lesson_changes', '/admin/r/holidays', '/admin/curriculum', '/admin/r/curriculum', '/admin/r/orders', '/admin/orders',
    '/admin/students', '/admin/contingent', '/admin/applications', '/admin/r/master_theses', '/admin/graduates', '/admin/reports', '/admin/social', '/admin/surveys', '/admin/stipends',
    '/admin/transcript', '/admin/r/exam_sessions', '/admin/rector'],
  registrar: ['/admin/contingent', '/admin/r/users', '/admin/import', '/admin/r/orders', '/admin/orders', '/admin/quotas', '/admin/r/admission_quotas', '/admin/graduates', '/admin/r/diplomas',
    '/admin/applications', '/admin/transcript', '/admin/reports', '/admin/r/groups', '/admin/students', '/admin/integrations'],
  hr: ['/admin/hr', '/admin/r/staff_trainings', '/admin/r/attestations', '/admin/kpi', '/admin/r/users', '/admin/research', '/admin/r/publications', '/admin/reports', '/admin/r/departments'],
  accountant: ['/admin/finance', '/admin/r/contracts', '/admin/r/payments', '/admin/stipends', '/admin/r/stipends', '/admin/dorm', '/admin/r/dorm_', '/admin/reports'],
  tutor: ['/admin/tutor', '/admin/social', '/admin/r/social_activities', '/admin/applications', '/admin/surveys', '/admin/students', '/admin/attendance'],
  methodist: ['/admin/builder', '/admin/r/courses', '/admin/r/modules', '/admin/r/elements', '/admin/r/element_questions', '/admin/r/subjects', '/admin/r/questions', '/admin/r/exam_sessions',
    '/admin/neuro', '/admin/irt', '/admin/experiments', '/admin/curriculum', '/admin/r/curriculum', '/admin/r/disciplines', '/admin/r/folders', '/admin/r/materials', '/admin/surveys', '/admin/kpi'],
};

/** Foydalanuvchi berilgan admin yo'liga kira oladimi */
function allowed(user, path) {
  if (!user || user.role !== 'admin') return false;
  const role = user.staff_role || '';
  if (!role) return true;
  const list = P[role];
  if (!list) return false;
  const p = String(path || '').split('?')[0];
  if (p === '/admin' || p === '/admin/') return true;
  return COMMON.concat(list).some((pre) => p === pre || p.startsWith(pre.endsWith('_') ? pre : pre + '/') || (pre.endsWith('_') && p.startsWith(pre)));
}

module.exports = { STAFF_ROLES, allowed, P };
