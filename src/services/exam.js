'use strict';
/**
 * Test markazi dvigateli. Asl mantiq saqlangan va xatolari tuzatilgan:
 *  - simple      : tasodifiy savollar, natija = to'g'ri / jami * 100 (25 savolda har biri 4 ball)
 *  - coefficient : har bir savolning koeffitsiyenti bor, natija = to'plangan / maksimal * 100
 *  - adaptive    : IRT asosidagi kompyuterlashtirilgan adaptiv test (CAT), src/services/irt.js:
 *                  2PL model P(θ) = 1/(1+e^{−a(θ−b)}), θ — EAP (N(0,1) apriori), keyingi savol — maksimal
 *                  Fisher axboroti a²P(1−P); SE(θ) ≤ 0.30 bo'lganda (kamida 5 savol) test to'xtaydi.
 *                  Natija = test xarakteristik funksiyasi: 100·(1/N)·Σ P_i(θ̂) → 2–5 baho.
 * Savollar sessiyada emas, bazada (exam_answers) saqlanadi — sahifani yangilash, orqaga qaytish yoki
 * qayta yuborish natijani buzmaydi; savollar soni fanda mavjud savollardan oshmaydi.
 */
const db = require('../db');
const settings = require('./settings');
const irt = require('./irt');

const TYPES = {
  simple: { key: 'simple', name: 'Oddiy test', desc: "Tasodifiy savollar, har bir to'g'ri javob teng ball", icon: 'quiz', color: 'sky' },
  adaptive: { key: 'adaptive', name: 'Adaptive test', desc: "IRT (2PL) asosida: har bir savol bilim darajangiz θ ni eng aniq o'lchaydigan qilib tanlanadi; aniqlikka erishilgach test to'xtaydi", icon: 'route', color: 'emerald' },
  coefficient: { key: 'coefficient', name: 'Koeffitsiyentli', desc: "Har bir savol o'z vazniga ega — qiyinlari ko'proq ball", icon: 'target', color: 'violet' },
};

function gradeFromPercent(p) {
  return require('../lib/grading').grade5(p);
}

function getSession(id, userId) {
  return db.get(
    `SELECT s.*, sub.name AS subject_name FROM exam_sessions s JOIN subjects sub ON sub.id = s.subject_id
     WHERE s.id = ? AND s.user_id = ?`,
    id, userId,
  );
}

function plannedCount(subject, available) {
  const want = subject.question_count > 0 ? subject.question_count : settings.int('exam_question_count', 25);
  return Math.min(want, available);
}

/** Yangi imtihon boshlash yoki tugallanmaganini davom ettirish */
function start(userId, subject, type) {
  if (!TYPES[type]) throw Object.assign(new Error("Noto'g'ri test turi"), { status: 400 });
  const existing = db.get(
    'SELECT id FROM exam_sessions WHERE user_id = ? AND subject_id = ? AND exam_type = ? AND is_finished = 0 ORDER BY id DESC LIMIT 1',
    userId, subject.id, type,
  );
  if (existing) {
    const s = db.get('SELECT * FROM exam_sessions WHERE id = ?', existing.id);
    if (!isExpired(s)) return { id: existing.id, resumed: true };
    finish(s);
  }
  const available = db.value('SELECT COUNT(*) FROM questions WHERE subject_id = ?', subject.id);
  if (!available) throw Object.assign(new Error("Bu fanda hali savollar yo'q"), { status: 400 });
  const planned = plannedCount(subject, available);

  return db.tx(() => {
    const r = db.run(
      `INSERT INTO exam_sessions (user_id, subject_id, exam_type, planned_questions, current_level, time_limit_min)
       VALUES (?, ?, ?, ?, 3, ?)`,
      userId, subject.id, type, planned, subject.time_limit_min || 0,
    );
    const sid = r.lastInsertRowid;
    if (type !== 'adaptive') {
      const qs = db.all('SELECT id, level, coefficient FROM questions WHERE subject_id = ? ORDER BY RANDOM() LIMIT ?', subject.id, planned);
      qs.forEach((q, i) => {
        db.run(
          'INSERT INTO exam_answers (session_id, position, question_id, level, coefficient) VALUES (?, ?, ?, ?, ?)',
          sid, i + 1, q.id, q.level, q.coefficient,
        );
      });
      const maxPoints = qs.reduce((s, q) => s + q.coefficient, 0);
      db.run('UPDATE exam_sessions SET max_points = ? WHERE id = ?', type === 'coefficient' ? maxPoints : qs.length * (100 / qs.length), sid);
    }
    return { id: sid, resumed: false };
  });
}

function deadlineMs(s) {
  if (!s.time_limit_min) return null;
  return new Date(s.started_at.replace(' ', 'T') + 'Z').getTime() + s.time_limit_min * 60000;
}

function isExpired(s) {
  const d = deadlineMs(s);
  return d !== null && Date.now() > d + 5000; // 5 soniya tarmoq kechikishi uchun
}

function remainingSeconds(s) {
  const d = deadlineMs(s);
  return d === null ? null : Math.max(0, Math.floor((d - Date.now()) / 1000));
}

function answeredCount(sid) {
  return db.value('SELECT COUNT(*) FROM exam_answers WHERE session_id = ? AND answered_at IS NOT NULL', sid);
}

/**
 * Joriy (javob berilmagan) savolni qaytaradi. Imtihon tugagan bo'lsa null.
 */
function current(s) {
  if (s.is_finished) return null;
  if (isExpired(s)) {
    finish(s);
    return null;
  }
  let row = db.get(
    'SELECT * FROM exam_answers WHERE session_id = ? AND answered_at IS NULL ORDER BY position LIMIT 1',
    s.id,
  );
  if (!row && s.exam_type === 'adaptive') {
    const answered = answeredCount(s.id);
    const stop = irt.stopRule();
    const precise = answered >= stop.minItems && s.theta_se !== null && s.theta_se !== undefined && s.theta_se <= stop.seStop;
    if (answered < s.planned_questions && !precise) {
      const pool = db.all(
        `SELECT id, level, coefficient, irt_a, irt_b FROM questions
         WHERE subject_id = ? AND id NOT IN (SELECT question_id FROM exam_answers WHERE session_id = ? AND question_id IS NOT NULL)`,
        s.subject_id, s.id,
      );
      const pick = irt.selectNext(s.theta ?? 0, pool);
      if (pick) {
        db.run(
          'INSERT INTO exam_answers (session_id, position, question_id, level, coefficient, info) VALUES (?, ?, ?, ?, ?, ?)',
          s.id, answered + 1, pick.q.id, pick.q.level, pick.q.coefficient, Math.round(pick.info * 10000) / 10000,
        );
        row = db.get('SELECT * FROM exam_answers WHERE session_id = ? AND position = ?', s.id, answered + 1);
      } else {
        db.run('UPDATE exam_sessions SET planned_questions = ? WHERE id = ?', answered, s.id);
        s.planned_questions = answered;
      }
    } else if (precise && answered < s.planned_questions) {
      // Aniqlikka erishildi — test erta to'xtaydi
      db.run('UPDATE exam_sessions SET planned_questions = ? WHERE id = ?', answered, s.id);
      s.planned_questions = answered;
    }
  }
  if (!row) {
    finish(s);
    return null;
  }
  const q = db.get('SELECT * FROM questions WHERE id = ?', row.question_id);
  if (!q) {
    // Savol o'chirib yuborilgan bo'lsa — o'tkazib yuboramiz (xato deb hisoblanadi)
    db.run("UPDATE exam_answers SET answered_at = datetime('now'), is_correct = 0 WHERE id = ?", row.id);
    return current(db.get('SELECT * FROM exam_sessions WHERE id = ?', s.id));
  }
  return { row, question: q, position: row.position, total: s.planned_questions, answered: answeredCount(s.id) };
}

/** Javobni qabul qilish. Pozitsiya mos kelmasa (eski sahifa, qayta yuborish) — e'tiborsiz */
function answer(s, position, option) {
  if (s.is_finished) return { finished: true };
  if (isExpired(s)) {
    finish(s);
    return { finished: true, expired: true };
  }
  const row = db.get('SELECT * FROM exam_answers WHERE session_id = ? AND position = ? AND answered_at IS NULL', s.id, position);
  if (!row) return { stale: true };
  const opt = parseInt(option, 10);
  if (!(opt >= 1 && opt <= 4)) return { invalid: true };
  const q = db.get('SELECT correct_option, level FROM questions WHERE id = ?', row.question_id);
  const correct = !!q && q.correct_option === opt;
  db.tx(() => {
    db.run(
      "UPDATE exam_answers SET selected_option = ?, is_correct = ?, answered_at = datetime('now') WHERE id = ?",
      opt, correct ? 1 : 0, row.id,
    );
    if (s.exam_type === 'adaptive') {
      const est = adaptiveEstimate(s.id);
      const lvl = est.theta < -0.5 ? 3 : est.theta < 0.5 ? 4 : 5;
      db.run('UPDATE exam_answers SET theta_after = ?, se_after = ? WHERE id = ?', est.theta, est.se, row.id);
      db.run('UPDATE exam_sessions SET theta = ?, theta_se = ?, current_level = ? WHERE id = ?', est.theta, est.se, lvl, s.id);
    }
  });
  const fresh = db.get('SELECT * FROM exam_sessions WHERE id = ?', s.id);
  const stop = irt.stopRule();
  const n = answeredCount(s.id);
  const precise = fresh.exam_type === 'adaptive' && n >= stop.minItems && fresh.theta_se <= stop.seStop;
  if (n >= fresh.planned_questions || precise) {
    if (precise) db.run('UPDATE exam_sessions SET planned_questions = ? WHERE id = ?', n, s.id);
    finish(db.get('SELECT * FROM exam_sessions WHERE id = ?', s.id));
    return { finished: true, correct };
  }
  return { finished: false, correct };
}

/** Natijalarni hisoblab, sessiyani yakunlash */
function finish(s) {
  if (s.is_finished) return s;
  const rows = db.all('SELECT * FROM exam_answers WHERE session_id = ? ORDER BY position', s.id);
  const total = Math.max(s.planned_questions, rows.filter((r) => r.answered_at).length);
  const correctRows = rows.filter((r) => r.is_correct);
  const correct = correctRows.length;
  let score = 0;
  let raw = 0;
  let max = 0;
  let grade = null;
  if (s.exam_type === 'coefficient') {
    raw = correctRows.reduce((sum, r) => sum + r.coefficient, 0);
    max = rows.reduce((sum, r) => sum + r.coefficient, 0);
    score = max > 0 ? (raw / max) * 100 : 0;
    grade = gradeFromPercent(score);
  } else if (s.exam_type === 'adaptive') {
    // IRT: θ̂ (EAP) → test xarakteristik funksiyasi bo'yicha kutilgan ball
    const est = adaptiveEstimate(s.id);
    const bank = db.all('SELECT level, irt_a, irt_b FROM questions WHERE subject_id = ?', s.subject_id);
    score = irt.expectedScore(est.theta, bank);
    raw = correct;
    max = rows.filter((r) => r.answered_at).length || total;
    grade = gradeFromPercent(score);
    db.run('UPDATE exam_sessions SET theta = ?, theta_se = ? WHERE id = ?', est.theta, est.se, s.id);
  } else {
    score = total > 0 ? (correct / total) * 100 : 0;
    raw = correct * (total > 0 ? 100 / total : 0);
    max = 100;
    grade = gradeFromPercent(score);
  }
  score = Math.round(score * 10) / 10;
  db.run(
    `UPDATE exam_sessions SET is_finished = 1, finished_at = datetime('now'), total_questions = ?, correct_answers = ?,
       score = ?, raw_points = ?, max_points = ?, final_grade = ? WHERE id = ? AND is_finished = 0`,
    total, correct, score, Math.round(raw * 100) / 100, Math.round(max * 100) / 100, grade, s.id,
  );
  return db.get('SELECT * FROM exam_sessions WHERE id = ?', s.id);
}

/** Javob berilgan savollar bo'yicha θ (EAP) va SE */
function adaptiveEstimate(sessionId) {
  const rows = db.all(
    `SELECT a.is_correct, q.level, q.irt_a, q.irt_b FROM exam_answers a JOIN questions q ON q.id = a.question_id
     WHERE a.session_id = ? AND a.answered_at IS NOT NULL`,
    sessionId,
  );
  return irt.eap(rows.map((r) => ({ ...irt.params(r), u: r.is_correct ? 1 : 0 })));
}

function review(sessionId) {
  return db.all(
    `SELECT a.*, q.text, q.option1, q.option2, q.option3, q.option4, q.correct_option, q.explanation, q.irt_a, q.irt_b
     FROM exam_answers a LEFT JOIN questions q ON q.id = a.question_id
     WHERE a.session_id = ? ORDER BY a.position`,
    sessionId,
  );
}

/** Fan bo'yicha reyting: har bir foydalanuvchining eng yaxshi natijasi */
function leaderboard(subjectId, limit = 10) {
  return db.all(
    `SELECT u.id, u.username, u.full_name, MAX(s.score) AS best, COUNT(*) AS attempts
     FROM exam_sessions s JOIN users u ON u.id = s.user_id
     WHERE s.subject_id = ? AND s.is_finished = 1 AND u.role = 'student'
     GROUP BY u.id ORDER BY best DESC, attempts ASC LIMIT ?`,
    subjectId, limit,
  );
}

module.exports = { adaptiveEstimate, TYPES, start, current, answer, finish, review, getSession, leaderboard, remainingSeconds, isExpired, gradeFromPercent };
