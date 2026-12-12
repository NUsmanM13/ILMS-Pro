-- ILMS ma'lumotlar bazasi sxemasi (barcha vaqtlar UTC, 'YYYY-MM-DD HH:MM:SS')

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name     TEXT NOT NULL DEFAULT '',
  email         TEXT NOT NULL DEFAULT '',
  group_name    TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'teacher', 'admin')),
  is_active     INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT,
  group_id      INTEGER REFERENCES groups(id) ON DELETE SET NULL,
  department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  student_code  TEXT NOT NULL DEFAULT '',
  phone         TEXT NOT NULL DEFAULT '',
  position      TEXT NOT NULL DEFAULT '',
  must_change_password INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  user_id    INTEGER,
  data       TEXT NOT NULL DEFAULT '{}',
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS uploads (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  path          TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime          TEXT NOT NULL DEFAULT 'application/octet-stream',
  size          INTEGER NOT NULL DEFAULT 0,
  owner_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  visibility    TEXT NOT NULL DEFAULT 'auth' CHECK (visibility IN ('auth', 'private')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  sha256        TEXT NOT NULL DEFAULT ''
);

-- ===== O'quv kurslari: elementar / adaptive / neural =====
CREATE TABLE IF NOT EXISTS courses (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  mode         TEXT NOT NULL CHECK (mode IN ('elementar', 'adaptive', 'neural')),
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  cover_id     INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  level        TEXT NOT NULL DEFAULT 'beginner' CHECK (level IN ('beginner', 'intermediate', 'advanced')),
  is_published INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
  owner_id     INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_courses_mode ON courses(mode, is_published);

CREATE TABLE IF NOT EXISTS modules (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id   INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_modules_course ON modules(course_id, sort_order);

CREATE TABLE IF NOT EXISTS elements (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id    INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  content      TEXT NOT NULL DEFAULT '',
  video_url    TEXT NOT NULL DEFAULT '',
  is_essential INTEGER NOT NULL DEFAULT 1,
  duration_min INTEGER NOT NULL DEFAULT 10,
  sort_order   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_elements_module ON elements(module_id, sort_order);

CREATE TABLE IF NOT EXISTS element_questions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  element_id     INTEGER NOT NULL REFERENCES elements(id) ON DELETE CASCADE,
  text           TEXT NOT NULL,
  option1        TEXT NOT NULL DEFAULT '',
  option2        TEXT NOT NULL DEFAULT '',
  option3        TEXT NOT NULL DEFAULT '',
  option4        TEXT NOT NULL DEFAULT '',
  -- Faqat «single» turidagi savollar uchun (boshqa turlar «data» JSON'da saqlanadi)
  correct_option INTEGER CHECK (correct_option IS NULL OR correct_option BETWEEN 1 AND 4),
  explanation    TEXT NOT NULL DEFAULT '',
  qtype          TEXT NOT NULL DEFAULT 'single' CHECK (qtype IN ('single', 'multi', 'truefalse', 'fill', 'order', 'match')),
  data           TEXT NOT NULL DEFAULT '',
  sort_order     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_eq_element ON element_questions(element_id);

CREATE TABLE IF NOT EXISTS progress (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  element_id   INTEGER NOT NULL REFERENCES elements(id) ON DELETE CASCADE,
  completed    INTEGER NOT NULL DEFAULT 0,
  attempts     INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, element_id)
);
CREATE INDEX IF NOT EXISTS idx_progress_element ON progress(element_id);
CREATE INDEX IF NOT EXISTS idx_progress_user_done ON progress(user_id, completed);

CREATE TABLE IF NOT EXISTS element_notes (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  element_id INTEGER NOT NULL REFERENCES elements(id) ON DELETE CASCADE,
  body       TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, element_id)
);

-- ===== Test markazi =====
CREATE TABLE IF NOT EXISTS subjects (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  question_count INTEGER NOT NULL DEFAULT 25,
  time_limit_min INTEGER NOT NULL DEFAULT 0,
  is_active      INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  discipline_id  INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
  owner_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  opens_at       TEXT,
  closes_at      TEXT,
  max_attempts   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS questions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id     INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  text           TEXT NOT NULL,
  option1        TEXT NOT NULL,
  option2        TEXT NOT NULL,
  option3        TEXT NOT NULL,
  option4        TEXT NOT NULL,
  correct_option INTEGER NOT NULL CHECK (correct_option BETWEEN 1 AND 4),
  level          INTEGER NOT NULL DEFAULT 3 CHECK (level IN (3, 4, 5)),
  coefficient    REAL NOT NULL DEFAULT 1.0 CHECK (coefficient > 0),
  explanation    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_questions_subject ON questions(subject_id, level);

CREATE TABLE IF NOT EXISTS exam_sessions (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id        INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  exam_type         TEXT NOT NULL CHECK (exam_type IN ('simple', 'adaptive', 'coefficient')),
  started_at        TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at       TEXT,
  is_finished       INTEGER NOT NULL DEFAULT 0,
  planned_questions INTEGER NOT NULL DEFAULT 0,
  total_questions   INTEGER NOT NULL DEFAULT 0,
  correct_answers   INTEGER NOT NULL DEFAULT 0,
  score             REAL NOT NULL DEFAULT 0,
  raw_points        REAL NOT NULL DEFAULT 0,
  max_points        REAL NOT NULL DEFAULT 0,
  final_grade       INTEGER,
  current_level     INTEGER NOT NULL DEFAULT 3,
  time_limit_min    INTEGER NOT NULL DEFAULT 0,
  focus_lost        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_exam_user ON exam_sessions(user_id, is_finished);
CREATE INDEX IF NOT EXISTS idx_exam_subject ON exam_sessions(subject_id, is_finished);

CREATE TABLE IF NOT EXISTS exam_answers (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id      INTEGER NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  position        INTEGER NOT NULL,
  question_id     INTEGER REFERENCES questions(id) ON DELETE SET NULL,
  level           INTEGER NOT NULL DEFAULT 3,
  coefficient     REAL NOT NULL DEFAULT 1,
  selected_option INTEGER,
  is_correct      INTEGER NOT NULL DEFAULT 0,
  answered_at     TEXT,
  UNIQUE (session_id, position)
);

-- ===== Amaliy va mustaqil topshiriqlar =====
CREATE TABLE IF NOT EXISTS assignments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL,
  task_type   TEXT NOT NULL DEFAULT 'practical' CHECK (task_type IN ('practical', 'independent')),
  description TEXT NOT NULL DEFAULT '',
  file_id     INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  deadline    TEXT,
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS submissions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id   INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_id         INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  comment         TEXT NOT NULL DEFAULT '',
  grade           INTEGER CHECK (grade IS NULL OR grade BETWEEN 0 AND 100),
  teacher_comment TEXT NOT NULL DEFAULT '',
  graded_at       TEXT,
  graded_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  is_graded       INTEGER NOT NULL DEFAULT 0,
  is_late         INTEGER NOT NULL DEFAULT 0,
  submitted_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (assignment_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_sub_user ON submissions(user_id, is_graded);

-- ===== Fayllar tizimi (Drive) =====
CREATE TABLE IF NOT EXISTS folders (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
  owner_id    INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS materials (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  folder_id     INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  file_id       INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  is_assignment INTEGER NOT NULL DEFAULT 0,
  uploaded_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  uploaded_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_materials_folder ON materials(folder_id);

CREATE TABLE IF NOT EXISTS folder_submissions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  folder_id   INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_id     INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  comment     TEXT NOT NULL DEFAULT '',
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_fsub_folder ON folder_submissions(folder_id, user_id);

-- ===== Chatbot, sertifikat, bildirishnomalar =====
CREATE TABLE IF NOT EXISTS bot_knowledge (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  category   TEXT NOT NULL DEFAULT '',
  keyword    TEXT NOT NULL,
  answer     TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS certificates (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code      TEXT NOT NULL UNIQUE,
  mastery   INTEGER NOT NULL,
  issued_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cert_user ON certificates(user_id);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  link       TEXT NOT NULL DEFAULT '',
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read);

-- ===== Universitet tuzilmasi =====
CREATE TABLE IF NOT EXISTS faculties (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  short_name TEXT NOT NULL DEFAULT '',
  dean_name  TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS departments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  faculty_id INTEGER NOT NULL REFERENCES faculties(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  head_name  TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS directions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  faculty_id INTEGER NOT NULL REFERENCES faculties(id) ON DELETE CASCADE,
  code       TEXT NOT NULL DEFAULT '',
  name       TEXT NOT NULL,
  degree     TEXT NOT NULL DEFAULT 'bakalavr' CHECK (degree IN ('bakalavr', 'magistratura'))
);

CREATE TABLE IF NOT EXISTS semesters (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date   TEXT NOT NULL,
  is_current INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS groups (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  direction_id INTEGER REFERENCES directions(id) ON DELETE SET NULL,
  name         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  course_year  INTEGER NOT NULL DEFAULT 1 CHECK (course_year BETWEEN 1 AND 6),
  language     TEXT NOT NULL DEFAULT 'uz' CHECK (language IN ('uz', 'ru', 'en')),
  curator_id   INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS disciplines (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  department_id  INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  code           TEXT NOT NULL DEFAULT '',
  name           TEXT NOT NULL,
  credits        REAL NOT NULL DEFAULT 4,
  lecture_hours  INTEGER NOT NULL DEFAULT 30,
  practice_hours INTEGER NOT NULL DEFAULT 30
);

CREATE TABLE IF NOT EXISTS teaching_loads (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  semester_id   INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  discipline_id INTEGER NOT NULL REFERENCES disciplines(id) ON DELETE CASCADE,
  group_id      INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  teacher_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_type   TEXT NOT NULL DEFAULT 'lecture' CHECK (lesson_type IN ('lecture', 'practice', 'seminar', 'lab')),
  hours         INTEGER NOT NULL DEFAULT 30,
  UNIQUE (semester_id, discipline_id, group_id, lesson_type)
);
CREATE INDEX IF NOT EXISTS idx_loads_group ON teaching_loads(group_id, semester_id);
CREATE INDEX IF NOT EXISTS idx_loads_teacher ON teaching_loads(teacher_id, semester_id);

CREATE TABLE IF NOT EXISTS schedule (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  load_id   INTEGER NOT NULL REFERENCES teaching_loads(id) ON DELETE CASCADE,
  weekday   INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 6),
  pair      INTEGER NOT NULL CHECK (pair BETWEEN 1 AND 8),
  room      TEXT NOT NULL DEFAULT '',
  week_type TEXT NOT NULL DEFAULT 'all' CHECK (week_type IN ('all', 'odd', 'even'))
);
CREATE INDEX IF NOT EXISTS idx_schedule_slot ON schedule(weekday, pair);

CREATE TABLE IF NOT EXISTS attendance_sessions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  load_id     INTEGER NOT NULL REFERENCES teaching_loads(id) ON DELETE CASCADE,
  schedule_id INTEGER REFERENCES schedule(id) ON DELETE SET NULL,
  date        TEXT NOT NULL,
  pair        INTEGER NOT NULL DEFAULT 1,
  topic       TEXT NOT NULL DEFAULT '',
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (load_id, date, pair)
);
CREATE INDEX IF NOT EXISTS idx_att_sessions_date ON attendance_sessions(date);

CREATE TABLE IF NOT EXISTS attendance (
  session_id INTEGER NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status     TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'absent', 'late', 'excused')),
  note       TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (session_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_att_student ON attendance(student_id, status);

CREATE TABLE IF NOT EXISTS grades (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  semester_id   INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  discipline_id INTEGER NOT NULL REFERENCES disciplines(id) ON DELETE CASCADE,
  student_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  jn            REAL,
  on_ball       REAL,
  yn            REAL,
  updated_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (semester_id, discipline_id, student_id)
);

CREATE TABLE IF NOT EXISTS gradebook_locks (
  semester_id   INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  discipline_id INTEGER NOT NULL REFERENCES disciplines(id) ON DELETE CASCADE,
  group_id      INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  locked_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  locked_at     TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (semester_id, discipline_id, group_id)
);

CREATE TABLE IF NOT EXISTS password_requests (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  username   TEXT NOT NULL,
  user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
  note       TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'rejected')),
  handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  handled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,
  entity     TEXT NOT NULL DEFAULT '',
  entity_id  INTEGER,
  details    TEXT NOT NULL DEFAULT '',
  ip         TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_log(created_at);

-- ======================= 4.0: universitet modullari =======================

-- O'quv reja (yo'nalish bo'yicha barcha semestrlar)
CREATE TABLE IF NOT EXISTS curriculum (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  direction_id INTEGER NOT NULL REFERENCES directions(id) ON DELETE CASCADE,
  semester_no INTEGER NOT NULL,
  discipline_id INTEGER NOT NULL REFERENCES disciplines(id) ON DELETE CASCADE,
  credits REAL NOT NULL DEFAULT 4,
  hours INTEGER NOT NULL DEFAULT 120,
  control_type TEXT NOT NULL DEFAULT 'exam',
  is_elective INTEGER NOT NULL DEFAULT 0,
  UNIQUE (direction_id, semester_no, discipline_id)
);

-- Imtihonlar jadvali (ON, YN, qayta topshirish)
CREATE TABLE IF NOT EXISTS exams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  discipline_id INTEGER NOT NULL REFERENCES disciplines(id) ON DELETE CASCADE,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'yn',
  exam_date TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '09:00',
  duration_min INTEGER NOT NULL DEFAULT 80,
  room TEXT NOT NULL DEFAULT '',
  form TEXT NOT NULL DEFAULT 'written',
  chair_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  members TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Akademik qarzlar bo'yicha qayta topshirish
CREATE TABLE IF NOT EXISTS retakes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  discipline_id INTEGER NOT NULL REFERENCES disciplines(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt INTEGER NOT NULL DEFAULT 1,
  kind TEXT NOT NULL DEFAULT 'retake',
  exam_date TEXT NOT NULL DEFAULT '',
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  jn REAL, on_ball REAL, yn REAL,
  total REAL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (semester_id, discipline_id, student_id, attempt)
);

-- Apellyatsiya
CREATE TABLE IF NOT EXISTS appeals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  discipline_id INTEGER NOT NULL REFERENCES disciplines(id) ON DELETE CASCADE,
  component TEXT NOT NULL DEFAULT 'yn',
  reason TEXT NOT NULL,
  file_id INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  old_value REAL, new_value REAL,
  decision TEXT NOT NULL DEFAULT '',
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Dam olish / bayram kunlari
CREATE TABLE IF NOT EXISTS holidays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

-- Darsni bekor qilish, ko'chirish, o'qituvchini almashtirish
CREATE TABLE IF NOT EXISTS lesson_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  schedule_id INTEGER NOT NULL REFERENCES schedule(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  kind TEXT NOT NULL,
  new_date TEXT NOT NULL DEFAULT '',
  new_pair INTEGER,
  new_room TEXT NOT NULL DEFAULT '',
  substitute_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (schedule_id, date)
);

-- Sababli qoldirish uchun ma'lumotnomalar
CREATE TABLE IF NOT EXISTS absence_excuses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date_from TEXT NOT NULL,
  date_to TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'medical',
  reason TEXT NOT NULL DEFAULT '',
  file_id INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  comment TEXT NOT NULL DEFAULT '',
  affected INTEGER NOT NULL DEFAULT 0,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Test proktoringi hodisalari va kamera suratlari
CREATE TABLE IF NOT EXISTS exam_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  file_id INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- To'lov-kontrakt
CREATE TABLE IF NOT EXISTS contracts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  academic_year TEXT NOT NULL,
  number TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'contract',
  amount REAL NOT NULL DEFAULT 0,
  discount_percent REAL NOT NULL DEFAULT 0,
  due_date TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (student_id, academic_year)
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  amount REAL NOT NULL,
  paid_at TEXT NOT NULL,
  doc_no TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT 'bank',
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Talabalar turar joyi
CREATE TABLE IF NOT EXISTS dorm_buildings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT 'mixed',
  manager TEXT NOT NULL DEFAULT '',
  monthly_fee REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS dorm_rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building_id INTEGER NOT NULL REFERENCES dorm_buildings(id) ON DELETE CASCADE,
  number TEXT NOT NULL,
  floor INTEGER NOT NULL DEFAULT 1,
  capacity INTEGER NOT NULL DEFAULT 4,
  UNIQUE (building_id, number)
);
CREATE TABLE IF NOT EXISTS dorm_residents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL REFERENCES dorm_rooms(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  check_in TEXT NOT NULL,
  check_out TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'living',
  note TEXT NOT NULL DEFAULT ''
);

-- Ilmiy ishlar (nashrlar)
CREATE TABLE IF NOT EXISTS publications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'article',
  venue TEXT NOT NULL DEFAULT '',
  year INTEGER NOT NULL,
  indexing TEXT NOT NULL DEFAULT 'local',
  coauthors TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  doi TEXT NOT NULL DEFAULT '',
  file_id INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Buyruqlar (talaba harakati)
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT NOT NULL,
  date TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  signed_by TEXT NOT NULL DEFAULT '',
  applied_at TEXT,
  applied_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  new_group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
  prev_group_id INTEGER,
  prev_status TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_exams_group ON exams(group_id, exam_date);
CREATE INDEX IF NOT EXISTS idx_retakes_student ON retakes(student_id);
CREATE INDEX IF NOT EXISTS idx_appeals_status ON appeals(status);
CREATE INDEX IF NOT EXISTS idx_changes_date ON lesson_changes(date);
CREATE INDEX IF NOT EXISTS idx_excuses_status ON absence_excuses(status);
CREATE INDEX IF NOT EXISTS idx_events_session ON exam_events(session_id);
CREATE INDEX IF NOT EXISTS idx_payments_contract ON payments(contract_id);
CREATE INDEX IF NOT EXISTS idx_residents_student ON dorm_residents(student_id);
CREATE INDEX IF NOT EXISTS idx_pub_author ON publications(author_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

-- ============ 4.2: Neyrotarmoq (bilimni modellashtirish) ============
CREATE TABLE IF NOT EXISTS learning_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  element_id INTEGER NOT NULL REFERENCES elements(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('view','answer','complete')),
  correct INTEGER,
  question_id INTEGER,
  first_attempt INTEGER NOT NULL DEFAULT 0,
  p_pred REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_le_user ON learning_events(user_id, course_id, created_at);
CREATE INDEX IF NOT EXISTS idx_le_el ON learning_events(element_id);

CREATE TABLE IF NOT EXISTS knowledge_state (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  element_id INTEGER NOT NULL REFERENCES elements(id) ON DELETE CASCADE,
  p_know REAL NOT NULL,
  n_obs INTEGER NOT NULL DEFAULT 0,
  n_correct INTEGER NOT NULL DEFAULT 0,
  stability REAL NOT NULL DEFAULT 3,
  last_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, element_id)
);

CREATE TABLE IF NOT EXISTS element_prereqs (
  element_id INTEGER NOT NULL REFERENCES elements(id) ON DELETE CASCADE,
  prereq_id INTEGER NOT NULL REFERENCES elements(id) ON DELETE CASCADE,
  PRIMARY KEY (element_id, prereq_id)
);

CREATE TABLE IF NOT EXISTS neural_models (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  samples INTEGER NOT NULL DEFAULT 0,
  weights TEXT NOT NULL,
  metrics TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
);

-- ============ 4.2: Pedagogik tajriba ============
CREATE TABLE IF NOT EXISTS experiments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  hypothesis TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT '',
  discipline_id INTEGER REFERENCES disciplines(id) ON DELETE SET NULL,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  max_score REAL NOT NULL DEFAULT 100,
  alpha REAL NOT NULL DEFAULT 0.05,
  stage TEXT NOT NULL DEFAULT 'planned' CHECK (stage IN ('planned','pre','running','post','done')),
  start_date TEXT,
  end_date TEXT,
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS experiment_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  experiment_id INTEGER NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
  role TEXT NOT NULL CHECK (role IN ('control','experimental')),
  label TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS experiment_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  experiment_id INTEGER NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  exp_group_id INTEGER NOT NULL REFERENCES experiment_groups(id) ON DELETE CASCADE,
  student_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('pre','post')),
  score REAL NOT NULL,
  UNIQUE (experiment_id, code, stage)
);
CREATE INDEX IF NOT EXISTS idx_es_exp ON experiment_scores(experiment_id, stage);

-- ============ 5.0: Fan → Dars → Reja → O'quv element ============
CREATE TABLE IF NOT EXISTS lesson_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  module_id INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_plans_module ON lesson_plans(module_id, sort_order);

-- ============ 5.0: Universitet boshqaruvi bo'limlari ============
CREATE TABLE IF NOT EXISTS admission_quotas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  year INTEGER NOT NULL,
  direction_id INTEGER REFERENCES directions(id) ON DELETE CASCADE,
  edu_form TEXT NOT NULL DEFAULT 'kunduzgi',
  grant_count INTEGER NOT NULL DEFAULT 0,
  contract_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','signed','sent')),
  signed_by TEXT NOT NULL DEFAULT '',
  signed_at TEXT,
  note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS diplomas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  series TEXT NOT NULL DEFAULT 'B',
  number TEXT NOT NULL,
  reg_number TEXT NOT NULL DEFAULT '',
  issued_at TEXT NOT NULL,
  honors INTEGER NOT NULL DEFAULT 0,
  qualification TEXT NOT NULL DEFAULT '',
  UNIQUE (series, number)
);
CREATE TABLE IF NOT EXISTS master_theses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  supervisor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'topic' CHECK (stage IN ('topic','literature','research','draft','predefense','defense','done')),
  progress INTEGER NOT NULL DEFAULT 0,
  predefense_date TEXT,
  defense_date TEXT,
  note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS staff_trainings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  organization TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  hours INTEGER NOT NULL DEFAULT 72,
  certificate TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS attestations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  result TEXT NOT NULL DEFAULT 'passed' CHECK (result IN ('passed','conditional','failed')),
  next_date TEXT,
  commission TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS stipends (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'basic',
  amount REAL NOT NULL DEFAULT 0,
  paid INTEGER NOT NULL DEFAULT 0,
  UNIQUE (student_id, month, kind)
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  file_id INTEGER REFERENCES uploads(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','review','approved','rejected')),
  response TEXT NOT NULL DEFAULT '',
  handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  handled_at TEXT,
  number TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_apps_student ON applications(student_id, status);
CREATE TABLE IF NOT EXISTS surveys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT 'student' CHECK (audience IN ('student','teacher','all')),
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  is_anonymous INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  closes_at TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS survey_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  survey_id INTEGER NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'scale' CHECK (kind IN ('scale','choice','text')),
  options TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS survey_responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  survey_id INTEGER NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  respondent TEXT NOT NULL,
  answers TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (survey_id, respondent)
);
CREATE TABLE IF NOT EXISTS social_activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
  verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_social_student ON social_activities(student_id, status);
CREATE TABLE IF NOT EXISTS qr_checkins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES attendance_sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  ip TEXT NOT NULL DEFAULT '',
  UNIQUE (session_id, student_id)
);

-- ============ 5.1: Element bloklaridagi fayllar (fayllarga kirish huquqi va tozalash uchun) ============
CREATE TABLE IF NOT EXISTS element_files (
  element_id INTEGER NOT NULL REFERENCES elements(id) ON DELETE CASCADE,
  file_id INTEGER NOT NULL REFERENCES uploads(id) ON DELETE CASCADE,
  PRIMARY KEY (element_id, file_id)
);
CREATE INDEX IF NOT EXISTS idx_element_files_file ON element_files(file_id);

-- 5.1: umumiy rate-limit hisoblagichlari (bir nechta jarayon uchun)
CREATE TABLE IF NOT EXISTS rate_limits (k TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0, reset INTEGER NOT NULL);
-- 5.1: versiyalangan migratsiyalar jurnali
CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT (datetime('now')));
-- 5.1: fon vazifalari (neyron tarmoqni o'qitish va h.k.)
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', params TEXT NOT NULL DEFAULT '{}',
  result TEXT NOT NULL DEFAULT '', error TEXT NOT NULL DEFAULT '', created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), started_at TEXT, finished_at TEXT
);
