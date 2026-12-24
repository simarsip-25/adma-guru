-- Schema Cloudflare D1 (SQLite) untuk AdmaGuru
-- Jalankan:
--   npx wrangler d1 execute admaguru-db --local --file=./schema.sql
--   npx wrangler d1 execute admaguru-db --remote --file=./schema.sql

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS teachers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  nip TEXT NOT NULL DEFAULT '',
  school_name TEXT NOT NULL,
  school_address TEXT NOT NULL DEFAULT '',
  principal_name TEXT NOT NULL DEFAULT '',
  principal_nip TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT 'Indonesia',
  subject TEXT NOT NULL,
  curriculum TEXT NOT NULL CHECK (curriculum IN ('merdeka', 'k13', 'umum')),
  active_period_id TEXT NOT NULL,
  whatsapp TEXT NOT NULL DEFAULT '',
  school_logo TEXT NOT NULL DEFAULT '',
  is_admin INTEGER NOT NULL DEFAULT 0,
  modules_unlocked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- Jika database D1 sudah terlanjur dibuat sebelumnya, jalankan sekali:
--   ALTER TABLE teachers ADD COLUMN whatsapp TEXT NOT NULL DEFAULT '';
--   ALTER TABLE teachers ADD COLUMN school_logo TEXT NOT NULL DEFAULT '';
--   ALTER TABLE teachers ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;
--   ALTER TABLE teachers ADD COLUMN modules_unlocked INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_teachers_email ON teachers(email);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_teacher ON sessions(teacher_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

-- Tabel penyimpanan terpecah (chunked) agar tidak terkena batas ukuran 2 MB per guru.
-- Setiap kelas (siswa/absensi), semester (perangkat/jurnal/catatan/remedial/analisis),
-- dan kolom nilai disimpan sebagai 1 baris ringkas terpisah.
CREATE TABLE IF NOT EXISTS workspace_chunks (
  teacher_id TEXT NOT NULL,
  bucket_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (teacher_id, bucket_key),
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
);

-- Tabel legacy (disimpan sementara untuk migrasi otomatis akun lama ke workspace_chunks)
CREATE TABLE IF NOT EXISTS teacher_workspaces (
  teacher_id TEXT PRIMARY KEY,
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_teacher_workspaces_updated ON teacher_workspaces(updated_at);

CREATE TABLE IF NOT EXISTS uploaded_files (
  id TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  related_type TEXT NOT NULL DEFAULT 'modul',
  related_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_uploaded_files_teacher ON uploaded_files(teacher_id);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  teacher_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_password_resets_teacher ON password_resets(teacher_id);
CREATE INDEX IF NOT EXISTS idx_password_resets_expires ON password_resets(expires_at);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_end INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON rate_limits(window_end);

