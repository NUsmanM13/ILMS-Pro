'use strict';
const express = require('express');
const db = require('../db');
const { requireStudent } = require('../middleware/auth');
const uni = require('../services/university');
const { notFound, toInt, str, likeEscape, forbidden } = require('../lib/util');
const { handleUpload, registerUpload, removeUpload, discardTemp } = require('../lib/upload');
const { notify } = require('../services/notify');

const router = express.Router();
router.use(requireStudent);

router.get('/', (req, res) => {
  const q = str(req.query.q, 100);
  const v = uni.visibility('f', req.user);
  const params = [req.user.id, ...v.params];
  let where = `WHERE ${v.sql}`;
  if (q) {
    where += " AND (f.name LIKE ? ESCAPE '\\' OR f.description LIKE ? ESCAPE '\\')";
    params.push(likeEscape(q), likeEscape(q));
  }
  const folders = db.all(
    `SELECT f.*,
       (SELECT COUNT(*) FROM materials m WHERE m.folder_id = f.id) AS materials_count,
       (SELECT COUNT(*) FROM materials m WHERE m.folder_id = f.id AND m.is_assignment = 1) AS tasks_count,
       (SELECT COUNT(*) FROM folder_submissions s WHERE s.folder_id = f.id AND s.user_id = ?) AS my_count,
       (SELECT COUNT(*) FROM folder_submissions s WHERE s.folder_id = f.id) AS all_count,
       (SELECT MAX(uploaded_at) FROM materials m WHERE m.folder_id = f.id) AS last_upload,
       d.name AS discipline_name
     FROM folders f LEFT JOIN disciplines d ON d.id = f.discipline_id ${where} ORDER BY f.created_at DESC, f.id DESC`,
    ...params,
  );
  res.render('drive/list', { pageTitle: 'Fayllar tizimi', folders, q });
});

router.get('/folder/:id', (req, res, next) => {
  const folder = db.get('SELECT * FROM folders WHERE id = ?', toInt(req.params.id));
  if (!folder || !uni.canSee(folder, req.user)) return next(notFound('Papka topilmadi'));
  const materials = db.all(
    `SELECT m.*, u.original_name, u.size, u.mime, uu.full_name AS uploader
     FROM materials m LEFT JOIN uploads u ON u.id = m.file_id LEFT JOIN users uu ON uu.id = m.uploaded_by
     WHERE m.folder_id = ? ORDER BY m.is_assignment DESC, m.uploaded_at DESC`,
    folder.id,
  );
  // Talaba faqat o'z javobini ko'radi, o'qituvchi esa hammanikini
  const submissions = db.all(
    `SELECT s.*, u.original_name, u.size, us.username, us.full_name
     FROM folder_submissions s LEFT JOIN uploads u ON u.id = s.file_id JOIN users us ON us.id = s.user_id
     WHERE s.folder_id = ? AND s.user_id = ? ORDER BY s.uploaded_at DESC`,
    folder.id, req.user.id,
  );
  res.render('drive/detail', { pageTitle: folder.name, folder, materials, submissions });
});

router.post('/folder/:id/submit', handleUpload('homework_file'), (req, res) => {
  const id = toInt(req.params.id);
  const folder = db.get('SELECT * FROM folders WHERE id = ?', id);
  const url = `/drive/folder/${id}`;
  if (!folder || !uni.canSee(folder, req.user)) {
    discardTemp(req.file);
    req.flash('error', 'Papka topilmadi');
    return res.redirect('/drive');
  }
  if (!req.file) {
    req.flash('error', 'Vazifa faylini tanlang.');
    return res.redirect(url);
  }
  const fileId = registerUpload(req.file, req.user.id, 'private');
  db.run(
    'INSERT INTO folder_submissions (folder_id, user_id, file_id, comment) VALUES (?, ?, ?, ?)',
    id, req.user.id, fileId, str(req.body.comment, 2000),
  );
  if (folder.owner_id) notify(folder.owner_id, 'Uyga vazifa topshirildi', `${req.user.displayName} → «${folder.name}»`, '/teacher/r/folder_submissions');
  req.flash('success', 'Vazifa topshirildi!');
  res.redirect(url);
});

router.post('/submission/:id/delete', (req, res, next) => {
  const s = db.get('SELECT * FROM folder_submissions WHERE id = ?', toInt(req.params.id));
  if (!s) return res.redirect('/drive');
  if (s.user_id !== req.user.id) return next(forbidden());
  db.run('DELETE FROM folder_submissions WHERE id = ?', s.id);
  removeUpload(s.file_id);
  req.flash('success', "Fayl o'chirildi.");
  res.redirect(`/drive/folder/${s.folder_id}`);
});

module.exports = router;
