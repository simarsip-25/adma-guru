/**
 * AdmaGuru Backend API — Cloudflare Workers (worker.js)
 * Bindings yang diperlukan (atur di wrangler.toml):
 *   - DB     : Cloudflare D1 Database (schema.sql)
 *   - FILES  : Cloudflare R2 Bucket
 *   - ALLOWED_ORIGINS : string URL frontend dipisahkan koma
 */

const SESSION_TTL_DAYS = 7;
const RESET_TTL_MINUTES = 30;
const MAX_WORKSPACE_BYTES = 8 * 1024 * 1024; // 8 MB (fallback full PUT)
const MAX_CHUNK_BYTES = 512 * 1024; // 512 KB per chunk
const MAX_PATCH_OPS = 40; // tetap aman di bawah batas 50 query/invocation D1 free
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const PBKDF2_ITERATIONS = 100000;
const BUCKET_KEY_REGEX =
  /^(core|(students|objectives|promes|plans|criteria|journals|notes|remedial|analyses|scores):[a-zA-Z0-9_-]{1,80}|attendance:[a-zA-Z0-9_-]{1,80}:[a-zA-Z0-9_-]{1,80})$/;

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const DEFAULT_WEIGHTS = {
  formatif: 30,
  tugas: 20,
  sts: 25,
  sas: 25,
  merdekaSlm: 60,
  merdekaSts: 15,
  merdekaSas: 25,
  k13Ph: 50,
  k13Pts: 25,
  k13Pas: 25,
};

function getAllowedOrigins(env) {
  const raw = String(env.ALLOWED_ORIGINS || '');
  return raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = (request.headers.get('Origin') || '').replace(/\/+$/, '');
  const allowed = getAllowedOrigins(env);
  const matched = origin && allowed.includes(origin) ? origin : '';
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (matched) {
    headers['Access-Control-Allow-Origin'] = matched;
  }
  return headers;
}

function jsonResponse(request, env, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(request, env),
    },
  });
}

function errorResponse(request, env, message, status = 400) {
  return jsonResponse(request, env, { ok: false, error: message }, status);
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateRandomHex(bytes = 16) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

async function sha256Hex(text) {
  const encoded = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return toHex(digest);
}

async function hashPassword(password, salt) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return toHex(derivedBits);
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function createId(prefix) {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

function validateNewPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return 'Password baru minimal 8 karakter dan maksimal 128 karakter.';
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password baru harus mengandung kombinasi huruf dan angka.';
  }
  return null;
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getClientIp(request) {
  return (
    request.headers.get('CF-Connecting-IP') ||
    (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim() ||
    'unknown'
  );
}

async function checkRateLimit(env, action, identifier, maxAttempts, windowSeconds) {
  const nowSec = Math.floor(Date.now() / 1000);
  const idHash = await sha256Hex(`${action}:${identifier}`);
  const bucketKey = `rl:${action}:${idHash.slice(0, 32)}`;
  const windowEnd = nowSec + windowSeconds;

  try {
    const existing = await env.DB.prepare(
      'SELECT count, window_end FROM rate_limits WHERE bucket_key = ?'
    )
      .bind(bucketKey)
      .first();

    if (!existing || existing.window_end <= nowSec) {
      await env.DB.prepare(
        `INSERT INTO rate_limits (bucket_key, count, window_end)
         VALUES (?, 1, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET count = 1, window_end = excluded.window_end`
      )
        .bind(bucketKey, windowEnd)
        .run();
      return { allowed: true, retryAfter: 0 };
    }

    if (existing.count >= maxAttempts) {
      return { allowed: false, retryAfter: Math.max(1, existing.window_end - nowSec) };
    }

    await env.DB.prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?')
      .bind(bucketKey)
      .run();
    return { allowed: true, retryAfter: 0 };
  } catch (err) {
    console.warn('Rate limit check skipped:', err);
    return { allowed: true, retryAfter: 0 };
  }
}

async function cleanupExpiredAuthRecords(env) {
  const nowIso = new Date().toISOString();
  const nowSec = Math.floor(Date.now() / 1000);
  try {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(nowIso),
      env.DB.prepare('DELETE FROM password_resets WHERE expires_at <= ? OR used_at IS NOT NULL').bind(nowIso),
      env.DB.prepare('DELETE FROM rate_limits WHERE window_end <= ?').bind(nowSec),
    ]);
  } catch {
    // Abaikan jika tabel opsional belum dimigrasi
  }
}

function isEmailResetConfigured(env) {
  return Boolean(
    String(env.RESEND_API_KEY || '').trim() &&
      String(env.EMAIL_FROM || '').trim() &&
      String(env.APP_URL || '').trim()
  );
}

async function sendPasswordResetEmail(env, toEmail, teacherName, rawToken) {
  const appUrl = String(env.APP_URL || '').trim().replace(/\/+$/, '');
  const resetLink = `${appUrl}/?reset_token=${encodeURIComponent(rawToken)}`;
  const safeName = escapeHtml(teacherName || 'Guru');
  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #0f172a; max-width: 520px; margin: 0 auto;">
      <h2 style="color: #0f766e; margin-bottom: 8px;">Reset Password AdmaGuru</h2>
      <p>Halo ${safeName},</p>
      <p>Kami menerima permintaan untuk mengatur ulang password akun AdmaGuru Anda. Klik tombol di bawah ini untuk membuat password baru:</p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(resetLink)}" style="display:inline-block;padding:12px 20px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">
          Atur Ulang Password
        </a>
      </p>
      <p style="font-size: 13px; color: #475569;">Tautan ini berlaku selama ${RESET_TTL_MINUTES} menit dan hanya dapat digunakan satu kali. Abaikan email ini jika Anda tidak merasa meminta reset password.</p>
    </div>
  `;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${String(env.RESEND_API_KEY).trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: String(env.EMAIL_FROM).trim(),
      to: [toEmail],
      subject: 'Reset Password Akun AdmaGuru',
      html,
    }),
  });
  return res.ok;
}

function sanitizeFileName(name) {
  const base = String(name || 'lampiran')
    .replace(/[/\\]+/g, '_')
    .replace(/[^a-zA-Z0-9._\- ]+/g, '_')
    .trim();
  return base.slice(0, 120) || 'lampiran';
}

function normalizeWhatsApp(raw) {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
}

function isValidWhatsApp(raw) {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  return digits.length >= 9 && digits.length <= 16;
}

function isSafeLogoDataUrl(raw) {
  const str = String(raw || '').trim();
  if (!str) return true;
  if (str.length > 150000) return false;
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(str);
}

function isAdminEmail(email, env) {
  const raw = String(env.ADMIN_EMAIL || '');
  if (!raw.trim()) return false;
  const target = String(email || '').trim().toLowerCase();
  return raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .includes(target);
}

function isAdminRow(row, env) {
  if (!row) return false;
  return Number(row.is_admin) === 1 || isAdminEmail(row.email, env);
}

async function getAdminWhatsapp(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'admin_whatsapp'")
      .first();
    return row ? String(row.value || '') : '';
  } catch {
    return '';
  }
}

function publicTeacher(row, env = {}) {
  const isAdmin = isAdminRow(row, env);
  const modulesUnlocked = isAdmin || row.modules_unlocked === undefined ? true : Number(row.modules_unlocked) === 1;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    nip: row.nip || '',
    whatsapp: row.whatsapp || '',
    schoolName: row.school_name,
    schoolAddress: row.school_address || '',
    schoolLogoUrl: row.school_logo || '',
    principalName: row.principal_name || '',
    principalNip: row.principal_nip || '',
    city: row.city || 'Indonesia',
    subject: row.subject,
    curriculum: row.curriculum,
    activePeriodId: row.active_period_id,
    isAdmin,
    modulesUnlocked,
    createdAt: row.created_at,
  };
}

function createInitialWorkspace() {
  const now = new Date();
  const year = now.getFullYear();
  const isGanjil = now.getMonth() + 1 >= 7;
  const academicYear = isGanjil ? `${year}/${year + 1}` : `${year - 1}/${year}`;
  const semester = isGanjil ? 'Ganjil' : 'Genap';
  const period = {
    id: createId('per'),
    year: academicYear,
    semester,
    label: `${academicYear} - ${semester}`,
  };
  return {
    period,
    workspace: {
      periods: [period],
      classrooms: [],
      students: [],
      schedules: [],
      events: [],
      objectives: [],
      promes: [],
      lessonPlans: [],
      masteryCriteria: [],
      journals: [],
      attendance: [],
      studentNotes: [],
      weightsByPeriod: { [period.id]: { ...DEFAULT_WEIGHTS } },
      assessmentColumns: [],
      gradeScores: {},
      remedialLogs: [],
      itemAnalyses: [],
    },
  };
}

function safeChunkId(raw, fallback = '_none') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  return (cleaned || fallback).slice(0, 80);
}

function groupByKey(items, getKey) {
  const map = {};
  for (const item of items || []) {
    const k = getKey(item);
    if (!map[k]) map[k] = [];
    map[k].push(item);
  }
  return map;
}

function splitWorkspaceToChunks(workspace) {
  const chunks = {};
  chunks.core = JSON.stringify({
    periods: workspace.periods || [],
    classrooms: workspace.classrooms || [],
    schedules: workspace.schedules || [],
    events: workspace.events || [],
    weightsByPeriod: workspace.weightsByPeriod || {},
    assessmentColumns: workspace.assessmentColumns || [],
  });

  for (const [cid, list] of Object.entries(groupByKey(workspace.students, (s) => safeChunkId(s.classroomId)))) {
    chunks[`students:${cid}`] = JSON.stringify(list);
  }
  for (const [pid, list] of Object.entries(groupByKey(workspace.objectives, (o) => safeChunkId(o.periodId)))) {
    chunks[`objectives:${pid}`] = JSON.stringify(list);
  }
  for (const [pid, list] of Object.entries(groupByKey(workspace.promes, (p) => safeChunkId(p.periodId)))) {
    chunks[`promes:${pid}`] = JSON.stringify(list);
  }
  for (const [pid, list] of Object.entries(groupByKey(workspace.lessonPlans, (lp) => safeChunkId(lp.periodId)))) {
    chunks[`plans:${pid}`] = JSON.stringify(list);
  }
  for (const [pid, list] of Object.entries(groupByKey(workspace.masteryCriteria, (m) => safeChunkId(m.periodId)))) {
    chunks[`criteria:${pid}`] = JSON.stringify(list);
  }
  for (const [pid, list] of Object.entries(groupByKey(workspace.journals, (j) => safeChunkId(j.periodId)))) {
    chunks[`journals:${pid}`] = JSON.stringify(list);
  }
  for (const [pid, list] of Object.entries(groupByKey(workspace.studentNotes, (n) => safeChunkId(n.periodId)))) {
    chunks[`notes:${pid}`] = JSON.stringify(list);
  }
  for (const [pid, list] of Object.entries(groupByKey(workspace.remedialLogs, (r) => safeChunkId(r.periodId)))) {
    chunks[`remedial:${pid}`] = JSON.stringify(list);
  }
  for (const [pid, list] of Object.entries(groupByKey(workspace.itemAnalyses, (a) => safeChunkId(a.periodId)))) {
    chunks[`analyses:${pid}`] = JSON.stringify(list);
  }
  for (const [suffix, list] of Object.entries(
    groupByKey(workspace.attendance, (a) => `${safeChunkId(a.periodId)}:${safeChunkId(a.classroomId)}`)
  )) {
    chunks[`attendance:${suffix}`] = JSON.stringify(
      list.map((rec) => ({
        id: rec.id,
        date: rec.date,
        entries: rec.entries || {},
        notes: rec.notes || {},
      }))
    );
  }

  const scoresByCol = {};
  for (const [fullKey, val] of Object.entries(workspace.gradeScores || {})) {
    if (val === null || val === undefined) continue;
    const sep = fullKey.indexOf('::');
    if (sep <= 0) continue;
    const colId = safeChunkId(fullKey.slice(0, sep));
    const stuId = fullKey.slice(sep + 2);
    if (!stuId) continue;
    if (!scoresByCol[colId]) scoresByCol[colId] = {};
    scoresByCol[colId][stuId] = val;
  }
  for (const [colId, map] of Object.entries(scoresByCol)) {
    const sorted = {};
    for (const stuId of Object.keys(map).sort()) {
      sorted[stuId] = map[stuId];
    }
    chunks[`scores:${colId}`] = JSON.stringify(sorted);
  }

  return chunks;
}

function assembleChunksToWorkspace(rows) {
  const ws = {
    periods: [],
    classrooms: [],
    students: [],
    schedules: [],
    events: [],
    objectives: [],
    promes: [],
    lessonPlans: [],
    masteryCriteria: [],
    journals: [],
    attendance: [],
    studentNotes: [],
    weightsByPeriod: {},
    assessmentColumns: [],
    gradeScores: {},
    remedialLogs: [],
    itemAnalyses: [],
  };

  for (const row of rows || []) {
    const key = row.bucket_key;
    let data;
    try {
      data = JSON.parse(row.data_json);
    } catch {
      continue;
    }

    if (key === 'core' && data && typeof data === 'object') {
      ws.periods = Array.isArray(data.periods) ? data.periods : [];
      ws.classrooms = Array.isArray(data.classrooms) ? data.classrooms : [];
      ws.schedules = Array.isArray(data.schedules) ? data.schedules : [];
      ws.events = Array.isArray(data.events) ? data.events : [];
      ws.weightsByPeriod = data.weightsByPeriod && typeof data.weightsByPeriod === 'object' ? data.weightsByPeriod : {};
      ws.assessmentColumns = Array.isArray(data.assessmentColumns) ? data.assessmentColumns : [];
      continue;
    }

    if (key.startsWith('students:') && Array.isArray(data)) {
      ws.students.push(...data);
    } else if (key.startsWith('objectives:') && Array.isArray(data)) {
      ws.objectives.push(...data);
    } else if (key.startsWith('promes:') && Array.isArray(data)) {
      ws.promes.push(...data);
    } else if (key.startsWith('plans:') && Array.isArray(data)) {
      ws.lessonPlans.push(...data);
    } else if (key.startsWith('criteria:') && Array.isArray(data)) {
      ws.masteryCriteria.push(...data);
    } else if (key.startsWith('journals:') && Array.isArray(data)) {
      ws.journals.push(...data);
    } else if (key.startsWith('notes:') && Array.isArray(data)) {
      ws.studentNotes.push(...data);
    } else if (key.startsWith('remedial:') && Array.isArray(data)) {
      ws.remedialLogs.push(...data);
    } else if (key.startsWith('analyses:') && Array.isArray(data)) {
      ws.itemAnalyses.push(...data);
    } else if (key.startsWith('attendance:') && Array.isArray(data)) {
      const parts = key.split(':');
      const periodId = parts[1] || '';
      const classroomId = parts[2] || '';
      for (const rec of data) {
        ws.attendance.push({
          id: rec.id,
          periodId,
          classroomId,
          date: rec.date,
          entries: rec.entries || {},
          notes: rec.notes || {},
        });
      }
    } else if (key.startsWith('scores:') && data && typeof data === 'object') {
      const colId = key.slice(7);
      for (const [stuId, val] of Object.entries(data)) {
        if (val !== null && val !== undefined) {
          ws.gradeScores[`${colId}::${stuId}`] = val;
        }
      }
    }
  }

  return ws;
}

async function runChunkBatch(env, statements, chunkSize = 35) {
  for (let i = 0; i < statements.length; i += chunkSize) {
    await env.DB.batch(statements.slice(i, i + chunkSize));
  }
}

async function createSession(env, teacherId) {
  const token = generateRandomHex(32);
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, teacher_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  )
    .bind(tokenHash, teacherId, expires.toISOString(), now.toISOString())
    .run();
  return { token, expiresAt: expires.toISOString() };
}

async function authenticateRequest(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const rawToken = auth.slice(7).trim();
  if (!rawToken || rawToken.length < 20) return null;

  const tokenHash = await sha256Hex(rawToken);
  const session = await env.DB.prepare(
    'SELECT s.token_hash, s.teacher_id, s.expires_at, t.* FROM sessions s INNER JOIN teachers t ON t.id = s.teacher_id WHERE s.token_hash = ?'
  )
    .bind(tokenHash)
    .first();

  if (!session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  return { tokenHash, teacherRow: session };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const method = request.method.toUpperCase();

    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    try {
      // Health check
      if (path === '/api/health' && method === 'GET') {
        return jsonResponse(request, env, { ok: true, service: 'admaguru-api' });
      }

      // Public app configuration (hanya nomor WA admin untuk tombol aktivasi)
      if (path === '/api/config/public' && method === 'GET') {
        const adminWhatsapp = await getAdminWhatsapp(env);
        return jsonResponse(request, env, { ok: true, adminWhatsapp });
      }

      // --- AUTH: REGISTER ---
      if (path === '/api/auth/register' && method === 'POST') {
        const ip = getClientIp(request);
        const rl = await checkRateLimit(env, 'register', ip, 5, 3600);
        if (!rl.allowed) {
          return errorResponse(
            request,
            env,
            'Terlalu banyak percobaan pendaftaran dari jaringan ini. Coba lagi beberapa saat lagi.',
            429
          );
        }

        const body = await request.json().catch(() => null);
        if (!body) return errorResponse(request, env, 'Format JSON tidak valid.', 400);

        const name = String(body.name || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const schoolName = String(body.schoolName || '').trim();
        const subject = String(body.subject || '').trim();
        const nip = String(body.nip || '').trim();
        const rawWhatsapp = String(body.whatsapp || '').trim();
        const curriculum = String(body.curriculum || 'merdeka');

        if (!name || name.length > 150) return errorResponse(request, env, 'Nama lengkap wajib diisi.');
        if (!email || !email.includes('@') || email.length > 180) {
          return errorResponse(request, env, 'Alamat email tidak valid.');
        }
        if (!isValidWhatsApp(rawWhatsapp)) {
          return errorResponse(request, env, 'Nomor WhatsApp wajib diisi dengan benar (9–16 digit).');
        }
        const whatsapp = normalizeWhatsApp(rawWhatsapp);
        const pwError = validateNewPassword(password);
        if (pwError) {
          return errorResponse(request, env, pwError);
        }
        if (!schoolName || schoolName.length > 180) {
          return errorResponse(request, env, 'Nama sekolah wajib diisi.');
        }
        if (!subject || subject.length > 120) {
          return errorResponse(request, env, 'Mata pelajaran utama wajib diisi.');
        }
        if (!['merdeka', 'k13', 'umum'].includes(curriculum)) {
          return errorResponse(request, env, 'Pilihan kurikulum tidak valid.');
        }

        const existing = await env.DB.prepare('SELECT id FROM teachers WHERE email = ?')
          .bind(email)
          .first();
        if (existing) {
          return errorResponse(request, env, 'Email tersebut sudah terdaftar.', 409);
        }

        const teacherId = createId('guru');
        const salt = generateRandomHex(16);
        const passwordHash = await hashPassword(password, salt);
        const createdAt = new Date().toISOString();
        const { period, workspace } = createInitialWorkspace();

        const initialChunks = splitWorkspaceToChunks(workspace);
        const envAdmin = isAdminEmail(email, env) ? 1 : 0;
        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO teachers (
              id, name, email, password_hash, salt, nip, whatsapp, school_name, school_address,
              school_logo, principal_name, principal_nip, city, subject, curriculum, active_period_id,
              is_admin, modules_unlocked, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', '', '', '', 'Indonesia', ?, ?, ?, ?, ?, ?)`
          ).bind(
            teacherId,
            name,
            email,
            passwordHash,
            salt,
            nip,
            whatsapp,
            schoolName,
            subject,
            curriculum,
            period.id,
            envAdmin,
            envAdmin,
            createdAt
          ),
          env.DB.prepare(
            'INSERT INTO workspace_chunks (teacher_id, bucket_key, data_json, updated_at) VALUES (?, ?, ?, ?)'
          ).bind(teacherId, 'core', initialChunks.core, createdAt),
        ]);

        const session = await createSession(env, teacherId);
        const teacherRow = await env.DB.prepare('SELECT * FROM teachers WHERE id = ?')
          .bind(teacherId)
          .first();

        return jsonResponse(
          request,
          env,
          { ok: true, token: session.token, teacher: publicTeacher(teacherRow, env), workspace },
          201
        );
      }

      // --- AUTH: LOGIN ---
      if (path === '/api/auth/login' && method === 'POST') {
        const ip = getClientIp(request);
        const ipRl = await checkRateLimit(env, 'login_ip', ip, 10, 900);
        if (!ipRl.allowed) {
          return errorResponse(
            request,
            env,
            'Terlalu banyak percobaan masuk. Demi keamanan, tunggu sekitar 15 menit lalu coba lagi.',
            429
          );
        }

        const body = await request.json().catch(() => null);
        if (!body) return errorResponse(request, env, 'Format JSON tidak valid.', 400);

        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        if (!email || !password) {
          return errorResponse(request, env, 'Email dan password wajib diisi.', 400);
        }

        const emailRl = await checkRateLimit(env, 'login_email', email, 8, 900);
        if (!emailRl.allowed) {
          return errorResponse(
            request,
            env,
            'Akun sementara dikunci karena terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.',
            429
          );
        }

        const row = await env.DB.prepare('SELECT * FROM teachers WHERE email = ?')
          .bind(email)
          .first();
        if (!row) {
          return errorResponse(request, env, 'Email atau password tidak sesuai.', 401);
        }

        const computedHash = await hashPassword(password, row.salt);
        if (!timingSafeEqual(computedHash, row.password_hash)) {
          return errorResponse(request, env, 'Email atau password tidak sesuai.', 401);
        }

        await cleanupExpiredAuthRecords(env);
        const session = await createSession(env, row.id);
        return jsonResponse(request, env, {
          ok: true,
          token: session.token,
          teacher: publicTeacher(row, env),
        });
      }

      // --- AUTH: FORGOT PASSWORD ---
      if (path === '/api/auth/forgot-password' && method === 'POST') {
        const ip = getClientIp(request);
        const rl = await checkRateLimit(env, 'forgot', ip, 5, 900);
        if (!rl.allowed) {
          return errorResponse(
            request,
            env,
            'Terlalu banyak permintaan reset password. Tunggu sekitar 15 menit lalu coba lagi.',
            429
          );
        }

        const body = await request.json().catch(() => null);
        const email = String(body?.email || '').trim().toLowerCase();
        if (!email || !email.includes('@') || email.length > 180) {
          return errorResponse(request, env, 'Masukkan alamat email yang valid.', 400);
        }

        if (!isEmailResetConfigured(env)) {
          return errorResponse(
            request,
            env,
            'Pengiriman email reset password belum diaktifkan pada server ini. Silakan hubungi pengelola aplikasi.',
            503
          );
        }

        await cleanupExpiredAuthRecords(env);
        const row = await env.DB.prepare('SELECT id, name, email FROM teachers WHERE email = ?')
          .bind(email)
          .first();

        if (row) {
          const rawToken = generateRandomHex(32);
          const tokenHash = await sha256Hex(rawToken);
          const now = new Date();
          const expires = new Date(now.getTime() + RESET_TTL_MINUTES * 60 * 1000);
          await env.DB.prepare(
            'INSERT INTO password_resets (token_hash, teacher_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
          )
            .bind(tokenHash, row.id, expires.toISOString(), now.toISOString())
            .run();
          await sendPasswordResetEmail(env, row.email, row.name, rawToken).catch(() => false);
        }

        return jsonResponse(request, env, {
          ok: true,
          message:
            'Jika email tersebut terdaftar, tautan untuk mengatur ulang password telah dikirim ke kotak masuk (periksa juga folder Spam).',
        });
      }

      // --- AUTH: RESET PASSWORD ---
      if (path === '/api/auth/reset-password' && method === 'POST') {
        const ip = getClientIp(request);
        const rl = await checkRateLimit(env, 'reset', ip, 10, 900);
        if (!rl.allowed) {
          return errorResponse(
            request,
            env,
            'Terlalu banyak percobaan reset password. Coba lagi dalam 15 menit.',
            429
          );
        }

        const body = await request.json().catch(() => null);
        const rawToken = String(body?.token || '').trim();
        const newPassword = String(body?.newPassword || '');

        if (!rawToken || rawToken.length < 20) {
          return errorResponse(request, env, 'Tautan reset password tidak valid.', 400);
        }
        const pwError = validateNewPassword(newPassword);
        if (pwError) {
          return errorResponse(request, env, pwError, 400);
        }

        const tokenHash = await sha256Hex(rawToken);
        const resetRow = await env.DB.prepare(
          'SELECT token_hash, teacher_id, expires_at, used_at FROM password_resets WHERE token_hash = ?'
        )
          .bind(tokenHash)
          .first();

        if (!resetRow || resetRow.used_at || new Date(resetRow.expires_at).getTime() <= Date.now()) {
          return errorResponse(
            request,
            env,
            'Tautan reset password tidak valid atau sudah kedaluwarsa. Silakan minta ulang.',
            400
          );
        }

        const salt = generateRandomHex(16);
        const passwordHash = await hashPassword(newPassword, salt);
        const usedAt = new Date().toISOString();

        await env.DB.batch([
          env.DB.prepare('UPDATE teachers SET password_hash = ?, salt = ? WHERE id = ?').bind(
            passwordHash,
            salt,
            resetRow.teacher_id
          ),
          env.DB.prepare('UPDATE password_resets SET used_at = ? WHERE token_hash = ?').bind(
            usedAt,
            tokenHash
          ),
          env.DB.prepare('DELETE FROM sessions WHERE teacher_id = ?').bind(resetRow.teacher_id),
        ]);

        return jsonResponse(request, env, {
          ok: true,
          message: 'Password berhasil diperbarui. Silakan masuk menggunakan password baru Anda.',
        });
      }

      // --- PROTECTED ROUTES ---
      const authCtx = await authenticateRequest(request, env);
      if (!authCtx) {
        return errorResponse(request, env, 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.', 401);
      }
      const { tokenHash, teacherRow } = authCtx;
      const teacherId = teacherRow.id;

      // --- AUTH: LOGOUT ---
      if (path === '/api/auth/logout' && method === 'POST') {
        await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
        return jsonResponse(request, env, { ok: true });
      }

      // --- AUTH: ME ---
      if (path === '/api/auth/me' && method === 'GET') {
        return jsonResponse(request, env, { ok: true, teacher: publicTeacher(teacherRow, env) });
      }

      // --- AUTH: CHANGE PASSWORD ---
      if (path === '/api/auth/change-password' && method === 'POST') {
        const body = await request.json().catch(() => null);
        const currentPassword = String(body?.currentPassword || '');
        const newPassword = String(body?.newPassword || '');

        if (!currentPassword) {
          return errorResponse(request, env, 'Password saat ini wajib diisi.', 400);
        }
        const pwError = validateNewPassword(newPassword);
        if (pwError) {
          return errorResponse(request, env, pwError, 400);
        }
        if (currentPassword === newPassword) {
          return errorResponse(request, env, 'Password baru harus berbeda dari password saat ini.', 400);
        }

        const computedCurrent = await hashPassword(currentPassword, teacherRow.salt);
        if (!timingSafeEqual(computedCurrent, teacherRow.password_hash)) {
          return errorResponse(request, env, 'Password saat ini tidak sesuai.', 401);
        }

        const newSalt = generateRandomHex(16);
        const newHash = await hashPassword(newPassword, newSalt);
        await env.DB.batch([
          env.DB.prepare('UPDATE teachers SET password_hash = ?, salt = ? WHERE id = ?').bind(
            newHash,
            newSalt,
            teacherId
          ),
          // Keluarkan sesi di perangkat lain, pertahankan sesi aktif saat ini
          env.DB.prepare('DELETE FROM sessions WHERE teacher_id = ? AND token_hash != ?').bind(
            teacherId,
            tokenHash
          ),
        ]);

        return jsonResponse(request, env, { ok: true, message: 'Password berhasil diperbarui.' });
      }

      // --- ACCOUNT: DELETE PERMANENTLY ---
      if (path === '/api/account' && method === 'DELETE') {
        const body = await request.json().catch(() => null);
        const password = String(body?.password || '');
        if (!password) {
          return errorResponse(request, env, 'Masukkan password untuk mengonfirmasi penghapusan akun.', 400);
        }

        const computed = await hashPassword(password, teacherRow.salt);
        if (!timingSafeEqual(computed, teacherRow.password_hash)) {
          return errorResponse(request, env, 'Password tidak sesuai. Akun tidak jadi dihapus.', 401);
        }

        if (env.FILES) {
          const filesRes = await env.DB.prepare('SELECT r2_key FROM uploaded_files WHERE teacher_id = ?')
            .bind(teacherId)
            .all();
          for (const row of filesRes.results || []) {
            if (row.r2_key) {
              await env.FILES.delete(row.r2_key).catch(() => {});
            }
          }
        }

        const deleteStmts = [
          env.DB.prepare('DELETE FROM sessions WHERE teacher_id = ?').bind(teacherId),
          env.DB.prepare('DELETE FROM uploaded_files WHERE teacher_id = ?').bind(teacherId),
          env.DB.prepare('DELETE FROM workspace_chunks WHERE teacher_id = ?').bind(teacherId),
          env.DB.prepare('DELETE FROM teacher_workspaces WHERE teacher_id = ?').bind(teacherId),
        ];
        try {
          await env.DB.prepare('DELETE FROM password_resets WHERE teacher_id = ?').bind(teacherId).run();
        } catch {
          // Abaikan jika tabel password_resets belum dimigrasi
        }
        deleteStmts.push(env.DB.prepare('DELETE FROM teachers WHERE id = ?').bind(teacherId));
        await env.DB.batch(deleteStmts);

        return jsonResponse(request, env, { ok: true, message: 'Akun dan seluruh data telah dihapus.' });
      }

      // --- PROFILE UPDATE ---
      if (path === '/api/profile' && method === 'PUT') {
        const body = await request.json().catch(() => null);
        if (!body) return errorResponse(request, env, 'Format JSON tidak valid.');

        const curriculum = String(body.curriculum || teacherRow.curriculum);
        if (!['merdeka', 'k13', 'umum'].includes(curriculum)) {
          return errorResponse(request, env, 'Pilihan kurikulum tidak valid.');
        }

        const name = String(body.name || teacherRow.name).trim().slice(0, 150);
        const nip = String(body.nip ?? teacherRow.nip).trim().slice(0, 60);
        const rawWhatsapp = body.whatsapp !== undefined ? String(body.whatsapp || '').trim() : String(teacherRow.whatsapp || '');
        if (rawWhatsapp && !isValidWhatsApp(rawWhatsapp)) {
          return errorResponse(request, env, 'Format nomor WhatsApp tidak valid (9–16 digit).');
        }
        const whatsapp = rawWhatsapp ? normalizeWhatsApp(rawWhatsapp) : '';
        const schoolName = String(body.schoolName || teacherRow.school_name).trim().slice(0, 180);
        const schoolAddress = String(body.schoolAddress ?? teacherRow.school_address).trim().slice(0, 300);
        const schoolLogoUrl =
          body.schoolLogoUrl !== undefined
            ? String(body.schoolLogoUrl || '').trim()
            : String(teacherRow.school_logo || '');
        if (!isSafeLogoDataUrl(schoolLogoUrl)) {
          return errorResponse(
            request,
            env,
            'Logo sekolah harus berupa gambar PNG, JPEG, atau WebP berukuran kecil.'
          );
        }
        const principalName = String(body.principalName ?? teacherRow.principal_name).trim().slice(0, 150);
        const principalNip = String(body.principalNip ?? teacherRow.principal_nip).trim().slice(0, 60);
        const city = String(body.city ?? teacherRow.city).trim().slice(0, 100);
        const subject = String(body.subject || teacherRow.subject).trim().slice(0, 120);
        const activePeriodId = String(body.activePeriodId || teacherRow.active_period_id).trim().slice(0, 80);

        await env.DB.prepare(
          `UPDATE teachers
           SET name = ?, nip = ?, whatsapp = ?, school_name = ?, school_address = ?,
               school_logo = ?, principal_name = ?, principal_nip = ?, city = ?, subject = ?,
               curriculum = ?, active_period_id = ?
           WHERE id = ?`
        )
          .bind(
            name,
            nip,
            whatsapp,
            schoolName,
            schoolAddress,
            schoolLogoUrl,
            principalName,
            principalNip,
            city,
            subject,
            curriculum,
            activePeriodId,
            teacherId
          )
          .run();

        const updated = await env.DB.prepare('SELECT * FROM teachers WHERE id = ?')
          .bind(teacherId)
          .first();
        return jsonResponse(request, env, { ok: true, teacher: publicTeacher(updated, env) });
      }

      // --- ADMIN ROUTES (khusus administrator) ---
      if (path.startsWith('/api/admin/')) {
        if (!isAdminRow(teacherRow, env)) {
          return errorResponse(request, env, 'Akses ditolak. Halaman ini khusus administrator.', 403);
        }

        if (path === '/api/admin/overview' && method === 'GET') {
          const [teachersRes, chunkCountRow, filesStatsRow, sessionsRow, adminWhatsapp] =
            await Promise.all([
              env.DB.prepare(
                `SELECT id, name, email, whatsapp, school_name, subject, curriculum,
                        is_admin, modules_unlocked, created_at
                 FROM teachers ORDER BY created_at DESC LIMIT 1000`
              ).all(),
              env.DB.prepare('SELECT COUNT(*) AS cnt FROM workspace_chunks')
                .first()
                .catch(() => ({ cnt: 0 })),
              env.DB.prepare(
                'SELECT COUNT(*) AS cnt, COALESCE(SUM(size_bytes), 0) AS total_bytes FROM uploaded_files'
              )
                .first()
                .catch(() => ({ cnt: 0, total_bytes: 0 })),
              env.DB.prepare('SELECT COUNT(*) AS cnt FROM sessions WHERE expires_at > ?')
                .bind(new Date().toISOString())
                .first()
                .catch(() => ({ cnt: 0 })),
              getAdminWhatsapp(env),
            ]);

          const teachers = (teachersRes.results || []).map((t) => {
            const adminFlag = isAdminRow(t, env);
            const unlockedFlag = adminFlag || Number(t.modules_unlocked) === 1;
            return {
              id: t.id,
              name: t.name,
              email: t.email,
              whatsapp: t.whatsapp || '',
              schoolName: t.school_name,
              subject: t.subject,
              curriculum: t.curriculum,
              isAdmin: adminFlag,
              modulesUnlocked: unlockedFlag,
              createdAt: t.created_at,
            };
          });

          const totalTeachers = teachers.length;
          const activeTeachers = teachers.filter((t) => t.modulesUnlocked).length;
          const pendingTeachers = totalTeachers - activeTeachers;

          return jsonResponse(request, env, {
            ok: true,
            adminWhatsapp,
            teachers,
            stats: {
              totalTeachers,
              activeTeachers,
              pendingTeachers,
              totalChunks: Number(chunkCountRow?.cnt || 0),
              totalFiles: Number(filesStatsRow?.cnt || 0),
              totalFileBytes: Number(filesStatsRow?.total_bytes || 0),
              activeSessions: Number(sessionsRow?.cnt || 0),
            },
          });
        }

        if (path === '/api/admin/settings' && method === 'PUT') {
          const body = await request.json().catch(() => null);
          const rawWa = String(body?.adminWhatsapp || '').trim();
          if (rawWa && !isValidWhatsApp(rawWa)) {
            return errorResponse(request, env, 'Nomor WhatsApp administrator tidak valid (9–16 digit).', 400);
          }
          const normalized = rawWa ? normalizeWhatsApp(rawWa) : '';
          await env.DB.prepare(
            `INSERT INTO app_settings (key, value, updated_at)
             VALUES ('admin_whatsapp', ?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
          )
            .bind(normalized, new Date().toISOString())
            .run();
          return jsonResponse(request, env, {
            ok: true,
            adminWhatsapp: normalized,
          });
        }

        const activateMatch = path.match(/^\/api\/admin\/teachers\/([a-zA-Z0-9_-]+)\/activation$/);
        if (activateMatch && method === 'PUT') {
          const targetId = activateMatch[1];
          const body = await request.json().catch(() => null);
          if (typeof body?.modulesUnlocked !== 'boolean') {
            return errorResponse(request, env, 'Status aktivasi tidak valid.', 400);
          }
          const targetRow = await env.DB.prepare(
            'SELECT id, email, is_admin FROM teachers WHERE id = ?'
          )
            .bind(targetId)
            .first();
          if (!targetRow) {
            return errorResponse(request, env, 'Akun guru tidak ditemukan.', 404);
          }
          if (isAdminRow(targetRow, env) && !body.modulesUnlocked) {
            return errorResponse(request, env, 'Akun administrator tidak dapat dikunci.', 400);
          }
          await env.DB.prepare('UPDATE teachers SET modules_unlocked = ? WHERE id = ?')
            .bind(body.modulesUnlocked ? 1 : 0, targetId)
            .run();
          return jsonResponse(request, env, {
            ok: true,
            teacherId: targetId,
            modulesUnlocked: body.modulesUnlocked,
          });
        }

        return errorResponse(request, env, 'Endpoint admin tidak ditemukan.', 404);
      }

      // --- WORKSPACE READ (chunked + auto-migrasi dari tabel legacy) ---
      if (path === '/api/workspace' && method === 'GET') {
        const chunkRes = await env.DB.prepare(
          'SELECT bucket_key, data_json, updated_at FROM workspace_chunks WHERE teacher_id = ?'
        )
          .bind(teacherId)
          .all();
        const rows = chunkRes.results || [];

        if (rows.length > 0) {
          let latestUpdatedAt = '';
          for (const r of rows) {
            if (r.updated_at && r.updated_at > latestUpdatedAt) latestUpdatedAt = r.updated_at;
          }
          return jsonResponse(request, env, {
            ok: true,
            workspace: assembleChunksToWorkspace(rows),
            updatedAt: latestUpdatedAt || new Date().toISOString(),
            storageMode: 'chunked',
            chunkCount: rows.length,
          });
        }

        // Cek apakah akun lama masih tersimpan di teacher_workspaces -> migrasi otomatis sekali jalan
        const legacyRow = await env.DB.prepare(
          'SELECT data_json, updated_at FROM teacher_workspaces WHERE teacher_id = ?'
        )
          .bind(teacherId)
          .first()
          .catch(() => null);

        if (legacyRow) {
          const legacyWs = JSON.parse(legacyRow.data_json);
          const migratedChunks = splitWorkspaceToChunks(legacyWs);
          const nowIso = new Date().toISOString();
          const stmts = Object.entries(migratedChunks).map(([key, dataJson]) =>
            env.DB.prepare(
              `INSERT INTO workspace_chunks (teacher_id, bucket_key, data_json, updated_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(teacher_id, bucket_key) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
            ).bind(teacherId, key, dataJson, nowIso)
          );
          await runChunkBatch(env, stmts);
          return jsonResponse(request, env, {
            ok: true,
            workspace: legacyWs,
            updatedAt: nowIso,
            storageMode: 'migrated',
            chunkCount: stmts.length,
          });
        }

        // Akun baru tanpa chunk
        const { workspace } = createInitialWorkspace();
        const initialChunks = splitWorkspaceToChunks(workspace);
        const nowIso = new Date().toISOString();
        await env.DB.prepare(
          'INSERT INTO workspace_chunks (teacher_id, bucket_key, data_json, updated_at) VALUES (?, ?, ?, ?)'
        )
          .bind(teacherId, 'core', initialChunks.core, nowIso)
          .run();
        return jsonResponse(request, env, {
          ok: true,
          workspace,
          updatedAt: nowIso,
          storageMode: 'chunked',
          chunkCount: 1,
        });
      }

      // --- WORKSPACE DELTA PATCH (hanya simpan potongan yang berubah) ---
      if (path === '/api/workspace/chunks' && method === 'PATCH') {
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== 'object') {
          return errorResponse(request, env, 'Format JSON tidak valid.', 400);
        }
        const upserts = Array.isArray(body.upserts) ? body.upserts : [];
        const deletes = Array.isArray(body.deletes) ? body.deletes : [];

        if (upserts.length + deletes.length === 0) {
          return jsonResponse(request, env, { ok: true, applied: 0 });
        }
        if (upserts.length + deletes.length > MAX_PATCH_OPS) {
          return errorResponse(
            request,
            env,
            `Jumlah perubahan dalam satu request maksimal ${MAX_PATCH_OPS} bagian.`,
            400
          );
        }

        const nowIso = new Date().toISOString();
        const stmts = [];

        for (const item of upserts) {
          const key = String(item?.key || '').trim();
          const dataJson = typeof item?.dataJson === 'string' ? item.dataJson : '';
          if (!BUCKET_KEY_REGEX.test(key)) {
            return errorResponse(request, env, `Kunci penyimpanan tidak valid: ${key}`, 400);
          }
          if (!dataJson || dataJson.length > MAX_CHUNK_BYTES) {
            return errorResponse(
              request,
              env,
              `Ukuran bagian "${key}" melebihi batas 512 KB.`,
              413
            );
          }
          try {
            JSON.parse(dataJson);
          } catch {
            return errorResponse(request, env, `Format JSON bagian "${key}" tidak valid.`, 400);
          }
          stmts.push(
            env.DB.prepare(
              `INSERT INTO workspace_chunks (teacher_id, bucket_key, data_json, updated_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(teacher_id, bucket_key) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
            ).bind(teacherId, key, dataJson, nowIso)
          );
        }

        for (const rawKey of deletes) {
          const key = String(rawKey || '').trim();
          if (!BUCKET_KEY_REGEX.test(key) || key === 'core') continue;
          stmts.push(
            env.DB.prepare(
              'DELETE FROM workspace_chunks WHERE teacher_id = ? AND bucket_key = ?'
            ).bind(teacherId, key)
          );
        }

        if (stmts.length > 0) {
          await env.DB.batch(stmts);
        }
        return jsonResponse(request, env, { ok: true, updatedAt: nowIso, applied: stmts.length });
      }

      // --- WORKSPACE FULL SAVE (kompatibilitas mundur — otomatis dipecah ke chunks) ---
      if (path === '/api/workspace' && method === 'PUT') {
        const rawText = await request.text();
        if (rawText.length > MAX_WORKSPACE_BYTES) {
          return errorResponse(request, env, 'Ukuran data melebihi batas 8 MB.', 413);
        }
        let parsed;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          return errorResponse(request, env, 'Format JSON tidak valid.');
        }
        const workspace = parsed.workspace || parsed;
        if (!workspace || !Array.isArray(workspace.periods)) {
          return errorResponse(request, env, 'Struktur data workspace tidak valid.');
        }
        const updatedAt = new Date().toISOString();
        const nextChunks = splitWorkspaceToChunks(workspace);

        const existingRes = await env.DB.prepare(
          'SELECT bucket_key FROM workspace_chunks WHERE teacher_id = ?'
        )
          .bind(teacherId)
          .all();
        const existingKeys = new Set((existingRes.results || []).map((r) => r.bucket_key));

        const stmts = [];
        for (const [key, dataJson] of Object.entries(nextChunks)) {
          stmts.push(
            env.DB.prepare(
              `INSERT INTO workspace_chunks (teacher_id, bucket_key, data_json, updated_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(teacher_id, bucket_key) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
            ).bind(teacherId, key, dataJson, updatedAt)
          );
        }
        for (const oldKey of existingKeys) {
          if (!(oldKey in nextChunks) && oldKey !== 'core') {
            stmts.push(
              env.DB.prepare(
                'DELETE FROM workspace_chunks WHERE teacher_id = ? AND bucket_key = ?'
              ).bind(teacherId, oldKey)
            );
          }
        }
        await runChunkBatch(env, stmts);
        return jsonResponse(request, env, { ok: true, updatedAt, chunkCount: Object.keys(nextChunks).length });
      }

      // --- R2 FILES: LIST ---
      if (path === '/api/files' && method === 'GET') {
        const rows = await env.DB.prepare(
          `SELECT id, original_name, mime_type, size_bytes, related_type, related_id, created_at
           FROM uploaded_files WHERE teacher_id = ? ORDER BY created_at DESC LIMIT 200`
        )
          .bind(teacherId)
          .all();
        return jsonResponse(request, env, {
          ok: true,
          files: (rows.results || []).map((f) => ({
            id: f.id,
            originalName: f.original_name,
            mimeType: f.mime_type,
            sizeBytes: f.size_bytes,
            relatedType: f.related_type,
            relatedId: f.related_id,
            createdAt: f.created_at,
          })),
        });
      }

      // --- R2 FILES: UPLOAD ---
      if (path === '/api/files' && method === 'POST') {
        if (!env.FILES) {
          return errorResponse(request, env, 'Binding R2 FILES belum dikonfigurasi.', 500);
        }
        const formData = await request.formData();
        const file = formData.get('file');
        if (!file || typeof file === 'string') {
          return errorResponse(request, env, 'File lampiran wajib dipilih.');
        }
        if (file.size > MAX_FILE_BYTES) {
          return errorResponse(request, env, 'Ukuran file maksimal 10 MB.', 413);
        }
        const mimeType = file.type || 'application/octet-stream';
        if (!ALLOWED_MIME_TYPES.has(mimeType)) {
          return errorResponse(
            request,
            env,
            'Format file tidak didukung. Gunakan PDF, Word, Excel, PowerPoint, CSV, TXT, atau gambar.'
          );
        }

        const fileId = createId('file');
        const safeName = sanitizeFileName(file.name);
        const r2Key = `${teacherId}/${fileId}-${safeName}`;
        const relatedType = String(formData.get('relatedType') || 'modul').slice(0, 40);
        const relatedId = String(formData.get('relatedId') || '').slice(0, 80);
        const createdAt = new Date().toISOString();

        await env.FILES.put(r2Key, await file.arrayBuffer(), {
          httpMetadata: { contentType: mimeType },
        });

        await env.DB.prepare(
          `INSERT INTO uploaded_files (
            id, teacher_id, r2_key, original_name, mime_type, size_bytes, related_type, related_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            fileId,
            teacherId,
            r2Key,
            safeName,
            mimeType,
            file.size,
            relatedType,
            relatedId,
            createdAt
          )
          .run();

        return jsonResponse(
          request,
          env,
          {
            ok: true,
            file: {
              id: fileId,
              originalName: safeName,
              mimeType,
              sizeBytes: file.size,
              relatedType,
              relatedId,
              createdAt,
            },
          },
          201
        );
      }

      // --- R2 FILES: DOWNLOAD / DELETE BY ID ---
      const fileMatch = path.match(/^\/api\/files\/([a-zA-Z0-9_-]+)$/);
      if (fileMatch) {
        const fileId = fileMatch[1];
        const meta = await env.DB.prepare(
          'SELECT * FROM uploaded_files WHERE id = ? AND teacher_id = ?'
        )
          .bind(fileId, teacherId)
          .first();
        if (!meta) return errorResponse(request, env, 'File tidak ditemukan.', 404);

        if (method === 'GET') {
          const obj = await env.FILES.get(meta.r2_key);
          if (!obj) return errorResponse(request, env, 'Objek file tidak ditemukan di R2.', 404);
          return new Response(obj.body, {
            status: 200,
            headers: {
              'Content-Type': meta.mime_type || 'application/octet-stream',
              'Content-Disposition': `attachment; filename="${sanitizeFileName(meta.original_name)}"`,
              'X-Content-Type-Options': 'nosniff',
              ...corsHeaders(request, env),
            },
          });
        }

        if (method === 'DELETE') {
          await env.FILES.delete(meta.r2_key);
          await env.DB.prepare('DELETE FROM uploaded_files WHERE id = ? AND teacher_id = ?')
            .bind(fileId, teacherId)
            .run();
          return jsonResponse(request, env, { ok: true });
        }
      }

      return errorResponse(request, env, 'Endpoint tidak ditemukan.', 404);
    } catch (err) {
      console.error('Worker error:', err);
      return errorResponse(request, env, 'Terjadi kesalahan pada server.', 500);
    }
  },
};
