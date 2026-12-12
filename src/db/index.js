'use strict';
/**
 * SQLite ulanishi.
 * Birinchi navbatda better-sqlite3 (tez, barqaror) ishlatiladi.
 * U o'rnatilmagan bo'lsa, Node.js ichki `node:sqlite` moduliga (Node >= 22.5) o'tiladi.
 * Ikkala drayver uchun ham bir xil sinxron API: db.get / db.all / db.run / db.exec / db.tx
 */
const fs = require('fs');
const path = require('path');
const config = require('../config');

/* ---- Rejalashtirilgan tiklash: baza ochilishidan OLDIN nusxa joyiga qo'yiladi (joriy holat «-prerestore» sifatida saqlanadi) ---- */
(function applyPendingRestore() {
  const marker = path.join(config.DATA_DIR, 'restore.request');
  if (!fs.existsSync(marker)) return;
  try {
    const { name } = JSON.parse(fs.readFileSync(marker, 'utf8'));
    const dir = path.join(config.DATA_DIR, 'backups');
    const src = path.join(dir, String(name));
    if (!/^ilms-\d{8}-\d{6}(-auto|-prerestore)?\.sqlite$/.test(String(name)) || !fs.existsSync(src)) throw new Error('nusxa topilmadi');
    const p2 = (n) => String(n).padStart(2, '0');
    const d = new Date();
    const keep = path.join(dir, `ilms-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}-prerestore.sqlite`);
    if (fs.existsSync(config.dbFile)) fs.copyFileSync(config.dbFile, keep);
    for (const ext of ['-wal', '-shm']) fs.rmSync(config.dbFile + ext, { force: true });
    fs.copyFileSync(src, config.dbFile);
    console.log(`[ILMS] Baza zaxira nusxadan tiklandi: ${name} (avvalgi holat: ${path.basename(keep)})`);
  } catch (e) {
    console.error('[ILMS] Tiklash bajarilmadi:', e.message);
  } finally {
    fs.rmSync(marker, { force: true });
  }
})();

let raw;
let driver;
try {
  const Better = require('better-sqlite3');
  raw = new Better(config.dbFile);
  driver = 'better-sqlite3';
} catch (e) {
  try {
    // Eksperimental ogohlantirishni bir martalik bostirish
    const origEmit = process.emitWarning;
    process.emitWarning = (w, ...a) => (String(w).includes('SQLite') ? undefined : origEmit.call(process, w, ...a));
    const { DatabaseSync } = require('node:sqlite');
    process.emitWarning = origEmit;
    raw = new DatabaseSync(config.dbFile);
    driver = 'node:sqlite';
  } catch (e2) {
    console.error('\n[ILMS] SQLite drayveri topilmadi.');
    console.error('  1) `npm install better-sqlite3` buyrug\'ini bajaring, yoki');
    console.error('  2) Node.js 22.5+ versiyasidan foydalaning (ichki node:sqlite).\n');
    throw e2;
  }
}

raw.exec('PRAGMA journal_mode = WAL;');
raw.exec('PRAGMA foreign_keys = ON;');
raw.exec('PRAGMA synchronous = NORMAL;');
raw.exec('PRAGMA busy_timeout = 5000;');
raw.exec('PRAGMA temp_store = MEMORY;');

const cache = new Map();
function stmt(sql) {
  let s = cache.get(sql);
  if (!s) {
    s = raw.prepare(sql);
    cache.set(sql, s);
  }
  return s;
}

function norm(params) {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (p instanceof Date) return toSqlDate(p);
    return p;
  });
}

function toSqlDate(d) {
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

function plain(row) {
  // node:sqlite null-prototype obyektlarini oddiy obyektga aylantiradi
  return row ? Object.assign({}, row) : row;
}

let depth = 0;
const db = {
  driver,
  raw,
  get(sql, ...params) {
    return plain(stmt(sql).get(...norm(params)));
  },
  all(sql, ...params) {
    return stmt(sql).all(...norm(params)).map(plain);
  },
  run(sql, ...params) {
    const r = stmt(sql).run(...norm(params));
    return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
  },
  value(sql, ...params) {
    const row = stmt(sql).get(...norm(params));
    if (!row) return null;
    const k = Object.keys(row)[0];
    return row[k];
  },
  exec(sql) {
    raw.exec(sql);
  },
  /** Tranzaksiya (ichma-ich chaqiruvlarda SAVEPOINT ishlatiladi) */
  tx(fn) {
    const name = `sp${depth}`;
    raw.exec(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${name}`);
    depth++;
    try {
      const out = fn();
      depth--;
      raw.exec(depth === 0 ? 'COMMIT' : `RELEASE ${name}`);
      return out;
    } catch (err) {
      depth--;
      raw.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${name}; RELEASE ${name}`);
      throw err;
    }
  },
  /** id ro'yxati uchun "?, ?, ?" */
  placeholders(n) {
    return new Array(n).fill('?').join(', ');
  },
  now() {
    return toSqlDate(new Date());
  },
  toSqlDate,
};

function ensureColumn(table, column, def) {
  const cols = db.all(`PRAGMA table_info(${table})`).map((c) => c.name);
  if (!cols.includes(column)) raw.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
}

/**
 * Versiyalangan migratsiyalar: har biri bir marta bajariladi va schema_migrations jadvalida qayd etiladi.
 * (Ustun qo'shish kabi idempotent o'zgarishlar migrate() da qoladi.)
 */
const MIGRATIONS = [
  {
    version: 1,
    name: "element_questions: 6 tur uchun NOT NULL/CHECK cheklovlarini yumshatish",
    up() {
      const info = db.all('PRAGMA table_info(element_questions)');
      const co = info.find((c) => c.name === 'correct_option');
      if (co && !co.notnull) return; // yangi sxema
      raw.exec(`
        CREATE TABLE element_questions_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          element_id INTEGER NOT NULL REFERENCES elements(id) ON DELETE CASCADE,
          text TEXT NOT NULL,
          option1 TEXT NOT NULL DEFAULT '', option2 TEXT NOT NULL DEFAULT '', option3 TEXT NOT NULL DEFAULT '', option4 TEXT NOT NULL DEFAULT '',
          correct_option INTEGER CHECK (correct_option IS NULL OR correct_option BETWEEN 1 AND 4),
          explanation TEXT NOT NULL DEFAULT '',
          qtype TEXT NOT NULL DEFAULT 'single' CHECK (qtype IN ('single', 'multi', 'truefalse', 'fill', 'order', 'match')),
          data TEXT NOT NULL DEFAULT '',
          sort_order INTEGER NOT NULL DEFAULT 0
        );
        INSERT INTO element_questions_new (id, element_id, text, option1, option2, option3, option4, correct_option, explanation, qtype, data, sort_order)
          SELECT id, element_id, text, option1, option2, option3, option4,
                 CASE WHEN COALESCE(qtype, 'single') = 'single' THEN correct_option ELSE NULL END, explanation,
                 CASE WHEN qtype IN ('single', 'multi', 'truefalse', 'fill', 'order', 'match') THEN qtype ELSE 'single' END, COALESCE(data, ''), COALESCE(sort_order, 0)
          FROM element_questions;
        DROP TABLE element_questions;
        ALTER TABLE element_questions_new RENAME TO element_questions;
        CREATE INDEX IF NOT EXISTS idx_eq_element ON element_questions(element_id, sort_order);
      `);
    },
  },
  {
    version: 2,
    name: "element_files: bloklardagi fayl havolalarini jadvalga ko'chirish",
    up() {
      for (const e of db.all("SELECT id, blocks FROM elements WHERE blocks LIKE '%file_id%'")) {
        let blocks = [];
        try { blocks = JSON.parse(e.blocks); } catch { blocks = []; }
        for (const b of Array.isArray(blocks) ? blocks : []) {
          if (b && Number.isInteger(b.file_id) && db.get('SELECT 1 FROM uploads WHERE id = ?', b.file_id)) {
            db.run('INSERT OR IGNORE INTO element_files (element_id, file_id) VALUES (?, ?)', e.id, b.file_id);
          }
        }
      }
    },
  },
  {
    version: 3,
    name: 'Integratsiya kalitlarini shifrlash (AES-256-GCM)',
    up() {
      const box = require('../lib/secretbox');
      for (const k of ['integ_oneid_secret', 'integ_edu_token', 'integ_eimzo_key', 'integ_sms_password']) {
        const r = db.get('SELECT value FROM settings WHERE key = ?', k);
        if (r && r.value && !r.value.startsWith(box.PREFIX)) db.run('UPDATE settings SET value = ? WHERE key = ?', box.seal(r.value), k);
      }
    },
  },
];

function runVersioned() {
  raw.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
  const done = new Set(db.all('SELECT version FROM schema_migrations').map((r) => r.version));
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    raw.exec('PRAGMA foreign_keys = OFF');
    try {
      db.tx(() => {
        m.up();
        db.run('INSERT INTO schema_migrations (version, name) VALUES (?, ?)', m.version, m.name);
      });
    } finally {
      raw.exec('PRAGMA foreign_keys = ON');
    }
  }
}

function migrate() {
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  raw.exec(schema);
  // Eski (v2.0) bazalarni yangilash — mavjud ma'lumotlar saqlanadi
  const cols = {
    users: [
      ['group_id', 'INTEGER REFERENCES groups(id) ON DELETE SET NULL'],
      ['department_id', 'INTEGER REFERENCES departments(id) ON DELETE SET NULL'],
      ['student_code', "TEXT NOT NULL DEFAULT ''"],
      ['phone', "TEXT NOT NULL DEFAULT ''"],
      ['position', "TEXT NOT NULL DEFAULT ''"],
      ['must_change_password', 'INTEGER NOT NULL DEFAULT 0'],
    ],
    courses: [['discipline_id', 'INTEGER REFERENCES disciplines(id) ON DELETE SET NULL'], ['owner_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL']],
    subjects: [
      ['discipline_id', 'INTEGER REFERENCES disciplines(id) ON DELETE SET NULL'], ['owner_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL'],
      ['opens_at', 'TEXT'], ['closes_at', 'TEXT'], ['max_attempts', 'INTEGER NOT NULL DEFAULT 0'],
    ],
    assignments: [['discipline_id', 'INTEGER REFERENCES disciplines(id) ON DELETE SET NULL']],
    folders: [['discipline_id', 'INTEGER REFERENCES disciplines(id) ON DELETE SET NULL'], ['owner_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL']],
    uploads: [['sha256', "TEXT NOT NULL DEFAULT ''"]],
    exam_sessions: [['focus_lost', 'INTEGER NOT NULL DEFAULT 0']],
    // 4.0: baholash shkalasi fanga, ON2, proktoring, kadrlar, talaba statusi, antiplagiat
    disciplines: [['jn_max', 'REAL'], ['on1_max', 'REAL'], ['on2_max', 'REAL'], ['yn_max', 'REAL'], ['control_type', "TEXT NOT NULL DEFAULT 'exam'"]],
    grades: [['on2', 'REAL']],
    subjects_proctor: [],
    submissions: [['fingerprint', "TEXT NOT NULL DEFAULT ''"]],
    // 4.2: IRT (adaptiv test)
    questions: [['irt_a', 'REAL NOT NULL DEFAULT 1'], ['irt_b', 'REAL'], ['irt_n', 'INTEGER NOT NULL DEFAULT 0'], ['irt_calibrated_at', 'TEXT']],
    exam_answers: [['theta_after', 'REAL'], ['se_after', 'REAL'], ['info', 'REAL']],
  };
  cols.exam_sessions.push(['theta', 'REAL'], ['theta_se', 'REAL']);
  // 5.0: reja, blokli kontent, savol turlari, fuzzy ball, xodim rollari, kontingent maydonlari, test banki ↔ o'quv bo'limi
  cols.elements = [['plan_id', 'INTEGER REFERENCES lesson_plans(id) ON DELETE SET NULL'], ['blocks', "TEXT NOT NULL DEFAULT ''"], ['level', 'INTEGER NOT NULL DEFAULT 0']];
  cols.element_questions = [['qtype', "TEXT NOT NULL DEFAULT 'single'"], ['data', "TEXT NOT NULL DEFAULT ''"], ['sort_order', 'INTEGER NOT NULL DEFAULT 0']];
  cols.progress = [['score', 'REAL'], ['last_score', 'REAL']];
  cols.subjects.push(['course_id', 'INTEGER REFERENCES courses(id) ON DELETE SET NULL'], ['module_id', 'INTEGER REFERENCES modules(id) ON DELETE SET NULL']);
  cols.attendance_sessions = [['qr_open_until', 'TEXT']];
  cols.users.push(
    ['staff_role', "TEXT NOT NULL DEFAULT ''"], ['citizenship', "TEXT NOT NULL DEFAULT 'UZ'"], ['region', "TEXT NOT NULL DEFAULT ''"],
    ['address', "TEXT NOT NULL DEFAULT ''"], ['edu_form', "TEXT NOT NULL DEFAULT 'kunduzgi'"], ['social_category', "TEXT NOT NULL DEFAULT ''"],
    ['passport', "TEXT NOT NULL DEFAULT ''"], ['pinfl', "TEXT NOT NULL DEFAULT ''"],
  );
  cols.subjects.push(['proctoring', 'INTEGER NOT NULL DEFAULT 0'], ['snapshot_sec', 'INTEGER NOT NULL DEFAULT 60']);
  delete cols.subjects_proctor;
  cols.users.push(
    ['status', "TEXT NOT NULL DEFAULT 'active'"], ['gender', "TEXT NOT NULL DEFAULT ''"], ['birth_date', "TEXT NOT NULL DEFAULT ''"],
    ['hire_date', "TEXT NOT NULL DEFAULT ''"], ['rate', 'REAL'], ['degree', "TEXT NOT NULL DEFAULT ''"], ['academic_title', "TEXT NOT NULL DEFAULT ''"],
    ['employment', "TEXT NOT NULL DEFAULT ''"], ['enroll_year', 'INTEGER'], ['funding', "TEXT NOT NULL DEFAULT ''"],
  );
  // 5.1: imzo yaxlitligi, QR qurilma nazorati
  cols.admission_quotas = [['signed_by_id', 'INTEGER REFERENCES users(id) ON DELETE SET NULL'], ['doc_hash', "TEXT NOT NULL DEFAULT ''"], ['signature', "TEXT NOT NULL DEFAULT ''"]];
  cols.qr_checkins = [['device', "TEXT NOT NULL DEFAULT ''"]];
  cols.learning_events = [['pattern', "TEXT NOT NULL DEFAULT ''"]];
  cols.submissions.push(['similarity_pct', 'INTEGER'], ['similarity_with', 'INTEGER REFERENCES users(id) ON DELETE SET NULL'], ['similarity_at', 'TEXT']);
  ensureColumn('users', 'lang', "TEXT NOT NULL DEFAULT ''");
  db.MIGRATIONS = MIGRATIONS;
  for (const [t, list] of Object.entries(cols)) for (const [c, d] of list) ensureColumn(t, c, d);
  raw.exec(`
    CREATE INDEX IF NOT EXISTS idx_users_group ON users(group_id, role);
    CREATE INDEX IF NOT EXISTS idx_courses_disc ON courses(discipline_id);
    CREATE INDEX IF NOT EXISTS idx_subjects_disc ON subjects(discipline_id);
    CREATE INDEX IF NOT EXISTS idx_assign_disc ON assignments(discipline_id);
    CREATE INDEX IF NOT EXISTS idx_folders_disc ON folders(discipline_id);
    CREATE INDEX IF NOT EXISTS idx_uploads_hash ON uploads(sha256);
    -- Talabaning guruh nomini guruh jadvali bilan sinxron saqlash
    CREATE TRIGGER IF NOT EXISTS trg_users_group_ins AFTER INSERT ON users WHEN NEW.group_id IS NOT NULL BEGIN
      UPDATE users SET group_name = (SELECT name FROM groups WHERE id = NEW.group_id) WHERE id = NEW.id;
    END;
    CREATE TRIGGER IF NOT EXISTS trg_users_group_upd AFTER UPDATE OF group_id ON users BEGIN
      UPDATE users SET group_name = COALESCE((SELECT name FROM groups WHERE id = NEW.group_id), '') WHERE id = NEW.id;
    END;
    CREATE TRIGGER IF NOT EXISTS trg_groups_rename AFTER UPDATE OF name ON groups BEGIN
      UPDATE users SET group_name = NEW.name WHERE group_id = NEW.id;
    END;
    CREATE TRIGGER IF NOT EXISTS trg_groups_delete AFTER DELETE ON groups BEGIN
      UPDATE users SET group_name = '' WHERE group_id IS NULL AND group_name = OLD.name;
    END;
  `);
  // Standart sozlamalar
  const defaults = {
    site_name: 'ILMS',
    exam_question_count: '25',
    certificate_threshold: '60',
    final_weight: '50',
    adaptive_pass_percent: '60',
    allow_late_submissions: '1',
    registration_open: '0',
    university_name: 'ILMS Universiteti',
    jn_max: '40',
    on_max: '30',
    yn_max: '30',
    admission_percent: '55',
    absence_limit_percent: '25',
    attendance_edit_days: '7',
    rate_hours: '300',
    irt_model: '2pl',
    fuzzy_pass: '0.6',
    adaptive_level_pass: '60',
    neural_mastery: '0.8',
    stipend_basic: '650000',
    qr_window_sec: '30',
    irt_se_stop: '0.3',
    irt_min_items: '5',
    irt_min_responses: '20',
    bkt_p_init: '0.25',
    bkt_p_learn: '0.15',
    bkt_p_slip: '0.10',
    bkt_p_guess: '0.20',
    zpd_target: '0.85',
    pair_times: '08:30-09:50,10:00-11:20,11:30-12:50,13:30-14:50,15:00-16:20,16:30-17:50,18:00-19:20',
    backup_auto: '1',
    backup_keep: '14',
  };
  for (const [k, v] of Object.entries(defaults)) {
    db.run('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', k, v);
  }
}

module.exports = db;
migrate();
runVersioned();
