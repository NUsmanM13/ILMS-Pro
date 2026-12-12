'use strict';
/**
 * Fayllarga kirish siyosati (IDOR himoyasi).
 * Har bir fayl qaysi yozuvga biriktirilganiga qarab tekshiriladi: faylni faqat shu yozuvni ko'ra oladigan foydalanuvchi oladi.
 * Hech qayerga biriktirilmagan fayl faqat egasi va to'liq huquqli administratorga ochiq.
 */
const db = require('../db');
const perms = require('./perms');
const uni = require('../services/university');

const teaches = (user, disciplineId, groupId) => !!db.get(
  `SELECT 1 FROM teaching_loads WHERE teacher_id = ? AND discipline_id = ?${groupId ? ' AND group_id = ?' : ''}`,
  ...[user.id, disciplineId || 0].concat(groupId ? [groupId] : []),
);
const staffMay = (user, adminPath) => user.isAdmin && perms.allowed(user, adminPath);

/** Faylga havola qilayotgan yozuvlar (kontekstlar) */
function contexts(fileId) {
  const out = [];
  const add = (kind, rows) => rows.forEach((r) => out.push({ kind, ...r }));
  add('cover', db.all('SELECT id, discipline_id, is_published, owner_id FROM courses WHERE cover_id = ?', fileId));
  add('element', db.all(
    `SELECT c.id AS course_id, c.discipline_id, c.is_published, c.owner_id FROM element_files ef
     JOIN elements e ON e.id = ef.element_id JOIN modules m ON m.id = e.module_id JOIN courses c ON c.id = m.course_id WHERE ef.file_id = ?`, fileId));
  add('assignment', db.all('SELECT id, discipline_id, created_by FROM assignments WHERE file_id = ?', fileId));
  add('submission', db.all(
    `SELECT s.user_id, a.created_by, a.discipline_id, u.group_id FROM submissions s JOIN assignments a ON a.id = s.assignment_id
     JOIN users u ON u.id = s.user_id WHERE s.file_id = ?`, fileId));
  add('material', db.all('SELECT f.id, f.discipline_id, f.owner_id FROM materials m JOIN folders f ON f.id = m.folder_id WHERE m.file_id = ?', fileId));
  add('folder_submission', db.all(
    'SELECT fs.user_id, f.owner_id, f.discipline_id FROM folder_submissions fs JOIN folders f ON f.id = fs.folder_id WHERE fs.file_id = ?', fileId));
  add('appeal', db.all('SELECT a.student_id, a.discipline_id, u.group_id FROM appeals a JOIN users u ON u.id = a.student_id WHERE a.file_id = ?', fileId));
  add('excuse', db.all('SELECT e.student_id, u.group_id FROM absence_excuses e JOIN users u ON u.id = e.student_id WHERE e.file_id = ?', fileId));
  add('proctor', db.all(
    `SELECT s.user_id, sub.owner_id, sub.discipline_id FROM exam_events ev JOIN exam_sessions s ON s.id = ev.session_id
     JOIN subjects sub ON sub.id = s.subject_id WHERE ev.file_id = ?`, fileId));
  add('application', db.all('SELECT a.student_id, u.group_id FROM applications a JOIN users u ON u.id = a.student_id WHERE a.file_id = ?', fileId));
  add('publication', db.all('SELECT author_id FROM publications WHERE file_id = ?', fileId));
  return out;
}

function allowedIn(ctx, user) {
  const isCurator = (groupId) => !!db.get('SELECT 1 FROM groups WHERE id = ? AND curator_id = ?', groupId || 0, user.id);
  switch (ctx.kind) {
    case 'cover':
      return true; // kurs muqovasi — kirgan har bir foydalanuvchiga
    case 'element':
      if (user.isStaff) return ctx.owner_id === user.id || user.isTeacher || staffMay(user, '/admin/builder');
      return ctx.is_published === 1 && uni.canSee(ctx, user);
    case 'assignment':
      if (user.isStaff) return ctx.created_by === user.id || user.isTeacher || staffMay(user, '/admin/r/assignments');
      return uni.canSee(ctx, user);
    case 'material':
      if (user.isStaff) return ctx.owner_id === user.id || user.isTeacher || staffMay(user, '/admin/r/materials');
      return uni.canSee(ctx, user);
    case 'submission':
      return ctx.user_id === user.id || ctx.created_by === user.id || (user.isTeacher && teaches(user, ctx.discipline_id, ctx.group_id));
    case 'folder_submission':
      return ctx.user_id === user.id || ctx.owner_id === user.id;
    case 'appeal':
      return ctx.student_id === user.id || (user.isTeacher && teaches(user, ctx.discipline_id, ctx.group_id)) || staffMay(user, '/admin/appeals');
    case 'excuse':
      return ctx.student_id === user.id || staffMay(user, '/admin/excuses') || (user.isAdmin && isCurator(ctx.group_id));
    case 'proctor':
      // Proktoring suratlari — faqat test egasi (o'qituvchi) va imtihon jarayonini boshqaruvchi xodim
      return ctx.owner_id === user.id || staffMay(user, '/admin/r/exam_sessions');
    case 'application':
      return ctx.student_id === user.id || (staffMay(user, '/admin/applications') && (user.staff_role !== 'tutor' || isCurator(ctx.group_id)));
    case 'publication':
      return user.isStaff || ctx.author_id === user.id;
    default:
      return false;
  }
}

/** Foydalanuvchi faylni yuklab ola oladimi */
function canAccess(user, upload) {
  if (!user || !upload) return false;
  if (upload.owner_id === user.id || user.isSuper) return true;
  return contexts(upload.id).some((c) => allowedIn(c, user));
}

module.exports = { canAccess, contexts };
