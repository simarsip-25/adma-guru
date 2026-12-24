import {
  AcademicPeriod,
  AdminOverviewData,
  CurriculumType,
  TeacherProfile,
  TeacherWorkspaceData,
} from '../types';
import { createId, generateSalt, getTodayISO, getTodayIndonesianDay, hashPassword, normalizeWhatsApp } from './utils';
import { DEFAULT_WEIGHTS } from './grading';

export { DEFAULT_WEIGHTS };

const TEACHERS_KEY = 'admaguru_teachers_v1';
const SESSION_KEY = 'admaguru_session_v1';
const APP_SETTINGS_KEY = 'admaguru_app_settings_v1';
const workspaceKey = (teacherId: string) => `admaguru_workspace_v1_${teacherId}`;

export function getLocalAdminWhatsapp(): string {
  try {
    const raw = localStorage.getItem(APP_SETTINGS_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { adminWhatsapp?: string };
    return normalizeWhatsApp(parsed?.adminWhatsapp || '');
  } catch {
    return '';
  }
}

export function saveLocalAdminWhatsapp(rawWhatsapp: string): string {
  const normalized = normalizeWhatsApp(rawWhatsapp);
  localStorage.setItem(APP_SETTINGS_KEY, JSON.stringify({ adminWhatsapp: normalized }));
  return normalized;
}

export function createDefaultPeriod(): AcademicPeriod {
  const year = new Date().getFullYear();
  const month = new Date().getMonth() + 1;
  const isGanjil = month >= 7;
  const academicYear = isGanjil ? `${year}/${year + 1}` : `${year - 1}/${year}`;
  const semester = isGanjil ? 'Ganjil' : 'Genap';
  return {
    id: createId('per'),
    year: academicYear,
    semester,
    label: `${academicYear} - ${semester}`,
  };
}

export function createEmptyWorkspace(period?: AcademicPeriod): TeacherWorkspaceData {
  const p = period ?? createDefaultPeriod();
  return {
    periods: [p],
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
    weightsByPeriod: {
      [p.id]: { ...DEFAULT_WEIGHTS },
    },
    assessmentColumns: [],
    gradeScores: {},
    remedialLogs: [],
    itemAnalyses: [],
  };
}

export function getAllTeachers(): TeacherProfile[] {
  try {
    const raw = localStorage.getItem(TEACHERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const hasExplicitAdmin = parsed.some((t) => Boolean(t?.isAdmin));
    return parsed.map((t, idx) => {
      const isAdmin = hasExplicitAdmin ? Boolean(t?.isAdmin) : idx === 0;
      const modulesUnlocked =
        isAdmin || t?.modulesUnlocked === undefined ? true : Boolean(t.modulesUnlocked);
      return {
        ...t,
        isAdmin,
        modulesUnlocked,
      };
    });
  } catch {
    return [];
  }
}

function saveAllTeachers(teachers: TeacherProfile[]): void {
  localStorage.setItem(TEACHERS_KEY, JSON.stringify(teachers));
}

export function getSessionTeacherId(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setSessionTeacherId(id: string | null): void {
  if (id) {
    localStorage.setItem(SESSION_KEY, id);
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
}

export function validateNewPassword(password: string): string | null {
  if (password.length < 8 || password.length > 128) {
    return 'Password minimal 8 karakter dan maksimal 128 karakter.';
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password harus mengandung kombinasi huruf dan angka.';
  }
  return null;
}

export async function registerTeacher(input: {
  name: string;
  email: string;
  password: string;
  schoolName: string;
  subject: string;
  curriculum: CurriculumType;
  nip?: string;
  whatsapp?: string;
}): Promise<{ ok: true; teacher: TeacherProfile } | { ok: false; error: string }> {
  const email = input.email.trim().toLowerCase();
  const waDigits = (input.whatsapp || '').replace(/[^\d]/g, '');
  if (!input.name.trim()) return { ok: false, error: 'Nama lengkap wajib diisi.' };
  if (!email || !email.includes('@')) return { ok: false, error: 'Masukkan alamat email yang valid.' };
  if (waDigits.length < 9 || waDigits.length > 16) {
    return { ok: false, error: 'Nomor WhatsApp wajib diisi dengan benar (9–16 digit).' };
  }
  const normalizedWa = waDigits.startsWith('0') ? `62${waDigits.slice(1)}` : waDigits;
  const pwError = validateNewPassword(input.password);
  if (pwError) return { ok: false, error: pwError };
  if (!input.schoolName.trim()) return { ok: false, error: 'Nama sekolah wajib diisi.' };
  if (!input.subject.trim()) return { ok: false, error: 'Mata pelajaran utama wajib diisi.' };

  const teachers = getAllTeachers();
  if (teachers.some((t) => t.email.toLowerCase() === email)) {
    return { ok: false, error: 'Email tersebut sudah terdaftar. Silakan masuk menggunakan akun Anda.' };
  }

  const salt = generateSalt();
  const passwordHash = await hashPassword(input.password, salt);
  const initialPeriod = createDefaultPeriod();

  const isFirstLocalAccount = teachers.length === 0;
  const teacher: TeacherProfile = {
    id: createId('guru'),
    name: input.name.trim(),
    email,
    passwordHash,
    salt,
    nip: (input.nip || '').trim(),
    whatsapp: normalizedWa,
    schoolName: input.schoolName.trim(),
    schoolAddress: '',
    schoolLogoUrl: '',
    principalName: '',
    principalNip: '',
    city: 'Indonesia',
    subject: input.subject.trim(),
    curriculum: input.curriculum,
    activePeriodId: initialPeriod.id,
    isAdmin: isFirstLocalAccount,
    modulesUnlocked: isFirstLocalAccount,
    createdAt: new Date().toISOString(),
  };

  saveAllTeachers([...teachers, teacher]);
  saveWorkspace(teacher.id, createEmptyWorkspace(initialPeriod));
  setSessionTeacherId(teacher.id);
  return { ok: true, teacher };
}

export async function loginTeacher(
  emailInput: string,
  password: string
): Promise<{ ok: true; teacher: TeacherProfile } | { ok: false; error: string }> {
  const email = emailInput.trim().toLowerCase();
  const teachers = getAllTeachers();
  const teacher = teachers.find((t) => t.email.toLowerCase() === email);
  if (!teacher) {
    return { ok: false, error: 'Akun dengan email tersebut tidak ditemukan.' };
  }
  const hash = await hashPassword(password, teacher.salt);
  if (hash !== teacher.passwordHash) {
    return { ok: false, error: 'Password yang Anda masukkan tidak sesuai.' };
  }
  setSessionTeacherId(teacher.id);
  return { ok: true, teacher };
}

export function updateTeacherProfile(updated: TeacherProfile): TeacherProfile {
  const teachers = getAllTeachers();
  const next = teachers.map((t) => (t.id === updated.id ? updated : t));
  saveAllTeachers(next);
  return updated;
}

export async function changeTeacherPassword(
  teacherId: string,
  currentPassword: string,
  newPassword: string
): Promise<{ ok: true; teacher: TeacherProfile } | { ok: false; error: string }> {
  const teachers = getAllTeachers();
  const teacher = teachers.find((t) => t.id === teacherId);
  if (!teacher) return { ok: false, error: 'Akun tidak ditemukan.' };
  const currentHash = await hashPassword(currentPassword, teacher.salt);
  if (currentHash !== teacher.passwordHash) {
    return { ok: false, error: 'Password saat ini tidak sesuai.' };
  }
  const pwError = validateNewPassword(newPassword);
  if (pwError) return { ok: false, error: pwError };
  if (currentPassword === newPassword) {
    return { ok: false, error: 'Password baru harus berbeda dari password saat ini.' };
  }
  const newSalt = generateSalt();
  const newHash = await hashPassword(newPassword, newSalt);
  const updated: TeacherProfile = { ...teacher, salt: newSalt, passwordHash: newHash };
  saveAllTeachers(teachers.map((t) => (t.id === teacherId ? updated : t)));
  return { ok: true, teacher: updated };
}

export async function deleteTeacherAccount(
  teacherId: string,
  password: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const teachers = getAllTeachers();
  const teacher = teachers.find((t) => t.id === teacherId);
  if (!teacher) return { ok: false, error: 'Akun tidak ditemukan.' };
  const hash = await hashPassword(password, teacher.salt);
  if (hash !== teacher.passwordHash) {
    return { ok: false, error: 'Password tidak sesuai. Akun tidak jadi dihapus.' };
  }
  saveAllTeachers(teachers.filter((t) => t.id !== teacherId));
  localStorage.removeItem(workspaceKey(teacherId));
  setSessionTeacherId(null);
  return { ok: true };
}

export function createDemoSession(): { teacher: TeacherProfile; workspace: TeacherWorkspaceData } {
  const period = createDefaultPeriod();
  const teacher: TeacherProfile = {
    id: 'demo_guru',
    name: 'Ratna Wulandari, S.Pd.',
    email: 'demo@admaguru.id',
    passwordHash: '',
    salt: '',
    nip: '19910412 201903 2 011',
    whatsapp: '6281234567890',
    schoolName: 'SMP Negeri 1 Nusantara',
    schoolAddress: 'Jl. Pendidikan No. 45, Bandung',
    schoolLogoUrl: '',
    principalName: 'Drs. H. Ahmad Hidayat, M.Pd.',
    principalNip: '19720512 199802 1 002',
    city: 'Bandung',
    subject: 'Matematika',
    curriculum: 'merdeka',
    activePeriodId: period.id,
    isAdmin: false,
    modulesUnlocked: true,
    createdAt: new Date().toISOString(),
  };
  const empty = createEmptyWorkspace(period);
  const sample = buildSampleDataForPeriod(period, teacher.curriculum, teacher.subject);
  const workspace: TeacherWorkspaceData = {
    ...empty,
    classrooms: sample.classrooms || [],
    students: sample.students || [],
    schedules: sample.schedules || [],
    events: sample.events || [],
    objectives: sample.objectives || [],
    promes: sample.promes || [],
    lessonPlans: sample.lessonPlans || [],
    masteryCriteria: sample.masteryCriteria || [],
    journals: sample.journals || [],
    attendance: sample.attendance || [],
    studentNotes: sample.studentNotes || [],
    assessmentColumns: sample.assessmentColumns || [],
    gradeScores: sample.gradeScores || {},
  };
  return { teacher, workspace };
}

export function copyPeriodRoster(
  workspace: TeacherWorkspaceData,
  sourcePeriodId: string,
  targetPeriodId: string
): { nextWorkspace: TeacherWorkspaceData; copiedClasses: number; copiedStudents: number } {
  const sourceClasses = workspace.classrooms.filter((c) => c.periodId === sourcePeriodId);
  if (sourceClasses.length === 0) {
    return { nextWorkspace: workspace, copiedClasses: 0, copiedStudents: 0 };
  }
  const existingTargetNames = new Set(
    workspace.classrooms
      .filter((c) => c.periodId === targetPeriodId)
      .map((c) => c.name.trim().toLowerCase())
  );

  const newClasses: TeacherWorkspaceData['classrooms'] = [];
  const newStudents: TeacherWorkspaceData['students'] = [];
  for (const cls of sourceClasses) {
    if (existingTargetNames.has(cls.name.trim().toLowerCase())) continue;
    const newClassId = createId('kls');
    newClasses.push({
      ...cls,
      id: newClassId,
      periodId: targetPeriodId,
    });
    const clsStudents = workspace.students.filter((s) => s.classroomId === cls.id);
    for (const st of clsStudents) {
      newStudents.push({
        ...st,
        id: createId('sis'),
        classroomId: newClassId,
      });
    }
  }

  if (newClasses.length === 0) {
    return { nextWorkspace: workspace, copiedClasses: 0, copiedStudents: 0 };
  }

  return {
    nextWorkspace: {
      ...workspace,
      classrooms: [...workspace.classrooms, ...newClasses],
      students: [...workspace.students, ...newStudents],
    },
    copiedClasses: newClasses.length,
    copiedStudents: newStudents.length,
  };
}

export function setLocalTeacherActivation(teacherId: string, unlocked: boolean): boolean {
  const teachers = getAllTeachers();
  const target = teachers.find((t) => t.id === teacherId);
  if (!target || (target.isAdmin && !unlocked)) return false;
  saveAllTeachers(
    teachers.map((t) => (t.id === teacherId ? { ...t, modulesUnlocked: unlocked } : t))
  );
  return true;
}

export function getLocalAdminOverview(): AdminOverviewData {
  const teachers = getAllTeachers();
  const summaries = teachers
    .map((t) => {
      const ws = loadWorkspace(t.id);
      return {
        id: t.id,
        name: t.name,
        email: t.email,
        whatsapp: t.whatsapp || '',
        schoolName: t.schoolName,
        subject: t.subject,
        curriculum: t.curriculum,
        isAdmin: Boolean(t.isAdmin),
        modulesUnlocked: Boolean(t.isAdmin || t.modulesUnlocked),
        studentCount: ws.students.length,
        createdAt: t.createdAt,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const totalTeachers = summaries.length;
  const activeTeachers = summaries.filter((t) => t.modulesUnlocked).length;
  return {
    adminWhatsapp: getLocalAdminWhatsapp(),
    teachers: summaries,
    stats: {
      totalTeachers,
      activeTeachers,
      pendingTeachers: totalTeachers - activeTeachers,
      totalChunks: 0,
      totalFiles: 0,
      totalFileBytes: 0,
      activeSessions: getSessionTeacherId() ? 1 : 0,
    },
  };
}

export function loadWorkspace(teacherId: string): TeacherWorkspaceData {
  try {
    const raw = localStorage.getItem(workspaceKey(teacherId));
    if (!raw) {
      const empty = createEmptyWorkspace();
      saveWorkspace(teacherId, empty);
      return empty;
    }
    const parsed = JSON.parse(raw) as Partial<TeacherWorkspaceData>;
    const fallbackPeriod = createDefaultPeriod();
    const periods = Array.isArray(parsed.periods) && parsed.periods.length > 0 ? parsed.periods : [fallbackPeriod];
    return {
      periods,
      classrooms: Array.isArray(parsed.classrooms) ? parsed.classrooms : [],
      students: Array.isArray(parsed.students) ? parsed.students : [],
      schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
      objectives: Array.isArray(parsed.objectives) ? parsed.objectives : [],
      promes: Array.isArray(parsed.promes) ? parsed.promes : [],
      lessonPlans: Array.isArray(parsed.lessonPlans) ? parsed.lessonPlans : [],
      masteryCriteria: Array.isArray(parsed.masteryCriteria) ? parsed.masteryCriteria : [],
      journals: Array.isArray(parsed.journals) ? parsed.journals : [],
      attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
      studentNotes: Array.isArray(parsed.studentNotes) ? parsed.studentNotes : [],
      weightsByPeriod: parsed.weightsByPeriod && typeof parsed.weightsByPeriod === 'object' ? parsed.weightsByPeriod : { [periods[0].id]: { ...DEFAULT_WEIGHTS } },
      assessmentColumns: Array.isArray(parsed.assessmentColumns) ? parsed.assessmentColumns : [],
      gradeScores: parsed.gradeScores && typeof parsed.gradeScores === 'object' ? parsed.gradeScores : {},
      remedialLogs: Array.isArray(parsed.remedialLogs) ? parsed.remedialLogs : [],
      itemAnalyses: Array.isArray(parsed.itemAnalyses) ? parsed.itemAnalyses : [],
    };
  } catch {
    return createEmptyWorkspace();
  }
}

export function saveWorkspace(teacherId: string, data: TeacherWorkspaceData): void {
  localStorage.setItem(workspaceKey(teacherId), JSON.stringify(data));
}

export function buildSampleDataForPeriod(
  period: AcademicPeriod,
  curriculum: CurriculumType,
  subject: string
): Partial<TeacherWorkspaceData> {
  const c1Id = createId('kls');
  const c2Id = createId('kls');
  const today = getTodayISO();
  const todayDay = getTodayIndonesianDay();

  const classrooms = [
    {
      id: c1Id,
      periodId: period.id,
      name: 'VIII-A',
      level: curriculum === 'merdeka' ? 'Kelas VIII / Fase D' : 'Kelas VIII',
      homeroomTeacher: 'Dra. Sri Wahyuni',
      room: 'R. 201',
      targetScore: 75,
    },
    {
      id: c2Id,
      periodId: period.id,
      name: 'VIII-B',
      level: curriculum === 'merdeka' ? 'Kelas VIII / Fase D' : 'Kelas VIII',
      homeroomTeacher: 'Hendra Gunawan, S.Pd.',
      room: 'R. 202',
      targetScore: 75,
    },
  ];

  const namesA = [
    ['Ahmad Fauzan', 'L'],
    ['Anisa Putri Rahayu', 'P'],
    ['Bagas Pratama', 'L'],
    ['Citra Lestari', 'P'],
    ['Dimas Arya Putra', 'L'],
    ['Fitri Handayani', 'P'],
  ] as const;

  const namesB = [
    ['Galih Kurniawan', 'L'],
    ['Intan Permata Sari', 'P'],
    ['M. Rizky Hidayat', 'L'],
    ['Nadia Kusuma', 'P'],
    ['Raka Saputra', 'L'],
    ['Salsa Bella Putri', 'P'],
  ] as const;

  const studentsA = namesA.map(([name, gender], idx) => ({
    id: createId('sis'),
    classroomId: c1Id,
    nis: `2401${String(idx + 1).padStart(2, '0')}`,
    nisn: `009124810${idx + 1}`,
    name,
    gender,
    parentContact: `0812-3456-70${idx + 1}1`,
    notes: '',
  }));

  const studentsB = namesB.map(([name, gender], idx) => ({
    id: createId('sis'),
    classroomId: c2Id,
    nis: `2402${String(idx + 1).padStart(2, '0')}`,
    nisn: `009124820${idx + 1}`,
    name,
    gender,
    parentContact: `0813-8877-20${idx + 1}2`,
    notes: '',
  }));

  const students = [...studentsA, ...studentsB];

  const schedules = [
    {
      id: createId('jdw'),
      periodId: period.id,
      day: todayDay,
      lessonPeriod: '1-2',
      startTime: '07:00',
      endTime: '08:20',
      classroomId: c1Id,
      room: 'R. 201',
      note: 'Pertemuan reguler',
    },
    {
      id: createId('jdw'),
      periodId: period.id,
      day: todayDay,
      lessonPeriod: '3-4',
      startTime: '08:20',
      endTime: '09:40',
      classroomId: c2Id,
      room: 'R. 202',
      note: 'Diskusi & latihan',
    },
    {
      id: createId('jdw'),
      periodId: period.id,
      day: (todayDay === 'Rabu' ? 'Kamis' : 'Rabu') as 'Kamis' | 'Rabu',
      lessonPeriod: '5-6',
      startTime: '10:00',
      endTime: '11:20',
      classroomId: c1Id,
      room: 'Lab / R. 201',
      note: 'Praktik / Proyek',
    },
  ];

  const events = [
    {
      id: createId('evt'),
      periodId: period.id,
      title: 'Awal Semester & Pengenalan Materi',
      startDate: today,
      endDate: today,
      type: 'efektif' as const,
      description: 'Penyampaian kontrak belajar dan pemetaan kesiapan siswa.',
    },
    {
      id: createId('evt'),
      periodId: period.id,
      title: curriculum === 'merdeka' ? 'Sumatif Tengah Semester (STS)' : curriculum === 'k13' ? 'Penilaian Tengah Semester (PTS)' : 'Ujian Tengah Semester (UTS)',
      startDate: today.slice(0, 7) + '-25',
      endDate: today.slice(0, 7) + '-28',
      type: 'ujian' as const,
      description: 'Pelaksanaan asesmen tengah semester sesuai kalender sekolah.',
    },
  ];

  const codePrefix = curriculum === 'merdeka' ? 'TP' : curriculum === 'k13' ? 'KD 3.' : 'K-0';
  const obj1Id = createId('obj');
  const obj2Id = createId('obj');

  const objectives = [
    {
      id: obj1Id,
      periodId: period.id,
      code: `${codePrefix}1`,
      element: curriculum === 'merdeka' ? 'Pemahaman Konsep' : curriculum === 'k13' ? 'KI-3 Pengetahuan' : 'Dasar Teori',
      level: 'Kelas VIII',
      topic: `Konsep Dasar ${subject}`,
      description: `Peserta didik mampu memahami dan menjelaskan prinsip utama pada materi awal ${subject} secara runtut.`,
      allocationJp: 8,
      order: 1,
    },
    {
      id: obj2Id,
      periodId: period.id,
      code: `${codePrefix}2`,
      element: curriculum === 'merdeka' ? 'Penerapan & Analisis' : curriculum === 'k13' ? 'KI-4 Keterampilan' : 'Praktik & Aplikasi',
      level: 'Kelas VIII',
      topic: `Penerapan ${subject} dalam Konteks Nyata`,
      description: `Peserta didik mampu menerapkan konsep ${subject} untuk menyelesaikan studi kasus sehari-hari.`,
      allocationJp: 10,
      order: 2,
    },
  ];

  const promes = [
    {
      id: createId('prm'),
      periodId: period.id,
      objectiveId: obj1Id,
      weeks: period.semester === 'Ganjil' ? ['Jul-W3', 'Jul-W4', 'Agu-W1', 'Agu-W2'] : ['Jan-W2', 'Jan-W3', 'Jan-W4', 'Feb-W1'],
    },
    {
      id: createId('prm'),
      periodId: period.id,
      objectiveId: obj2Id,
      weeks: period.semester === 'Ganjil' ? ['Agu-W3', 'Agu-W4', 'Sep-W1', 'Sep-W2'] : ['Feb-W2', 'Feb-W3', 'Feb-W4', 'Mar-W1'],
    },
  ];

  const lessonPlans = [
    {
      id: createId('rpp'),
      periodId: period.id,
      title: `${curriculum === 'merdeka' ? 'Modul Ajar' : curriculum === 'k13' ? 'RPP' : 'Rencana Ajar'} Bab 1: Konsep Dasar ${subject}`,
      objectiveCode: `${codePrefix}1`,
      classroomIds: [c1Id, c2Id],
      meetingNumber: 'Pertemuan 1–2',
      durationJp: 4,
      learningModel: 'Problem Based Learning (PBL)',
      objectives: `Siswa mampu mengidentifikasi konsep inti ${subject} dan menyelesaikan minimal 4 latihan kontekstual.`,
      openingActivity: 'Salam, doa, presensi, apersepsi mengaitkan pengalaman harian siswa dengan topik.',
      coreActivity: 'Pemaparan masalah pemantik, diskusi kelompok kecil, presentasi singkat hasil kerja.',
      closingActivity: 'Refleksi bersama, penarikan simpulan, dan informasi materi pertemuan selanjutnya.',
      assessment: 'Observasi keaktifan diskusi dan kuis formatif singkat (5 soal).',
      mediaResources: `Buku paket ${subject}, lembar kerja peserta didik, papan tulis & proyektor.`,
      attachmentUrl: '',
      updatedAt: today,
    },
  ];

  const masteryCriteria = [
    {
      id: createId('kktp'),
      periodId: period.id,
      objectiveCode: `${codePrefix}1`,
      level: 'Kelas VIII',
      criteriaText: `Menjelaskan konsep dasar ${subject} dan mengerjakan latihan penerapan.`,
      threshold: 75,
      belowNote: 'Belum mencapai target, perlu bimbingan tambahan pada konsep dasar.',
      sufficientNote: 'Sudah memadai, mampu memahami sebagian besar konsep inti.',
      goodNote: 'Baik, mampu menjelaskan konsep dan menyelesaikan latihan mandiri.',
      excellentNote: 'Sangat baik, mampu menganalisis dan mengembangkan pemahaman lebih lanjut.',
    },
  ];

  const colF1 = createId('col');
  const colT1 = createId('col');
  const colT2 = createId('col');
  const colS1 = createId('col');
  const colA1 = createId('col');

  const assessmentColumns =
    curriculum === 'merdeka'
      ? [
          { id: colF1, periodId: period.id, classroomId: c1Id, category: 'formatif' as const, title: 'Kuis Diagnostik', objectiveCode: `${codePrefix}1`, date: today, maxScore: 100 },
          { id: colT1, periodId: period.id, classroomId: c1Id, category: 'sumatif_lm' as const, title: 'Konsep Dasar', objectiveCode: `${codePrefix}1`, date: today, maxScore: 100 },
          { id: colT2, periodId: period.id, classroomId: c1Id, category: 'sumatif_lm' as const, title: 'Penerapan Kasus', objectiveCode: `${codePrefix}2`, date: today, maxScore: 100 },
          { id: colS1, periodId: period.id, classroomId: c1Id, category: 'sts' as const, title: 'STS', date: today, maxScore: 100 },
          { id: colA1, periodId: period.id, classroomId: c1Id, category: 'sas' as const, title: 'SAS', date: today, maxScore: 100 },
        ]
      : curriculum === 'k13'
      ? [
          { id: colF1, periodId: period.id, classroomId: c1Id, category: 'formatif' as const, title: 'PH 1', objectiveCode: `${codePrefix}1`, date: today, maxScore: 100 },
          { id: colT1, periodId: period.id, classroomId: c1Id, category: 'tugas' as const, title: 'Praktik 1', objectiveCode: 'KD 4.1', date: today, maxScore: 100 },
          { id: colT2, periodId: period.id, classroomId: c1Id, category: 'tugas' as const, title: 'Proyek 2', objectiveCode: 'KD 4.2', date: today, maxScore: 100 },
          { id: colS1, periodId: period.id, classroomId: c1Id, category: 'sts' as const, title: 'PTS', date: today, maxScore: 100 },
          { id: colA1, periodId: period.id, classroomId: c1Id, category: 'sas' as const, title: 'PAS', date: today, maxScore: 100 },
        ]
      : [
          { id: colF1, periodId: period.id, classroomId: c1Id, category: 'formatif' as const, title: 'Kuis 1', objectiveCode: `${codePrefix}1`, date: today, maxScore: 100 },
          { id: colT1, periodId: period.id, classroomId: c1Id, category: 'tugas' as const, title: 'Tugas Proyek 1', objectiveCode: `${codePrefix}1`, date: today, maxScore: 100 },
          { id: colT2, periodId: period.id, classroomId: c1Id, category: 'tugas' as const, title: 'Praktik 2', objectiveCode: `${codePrefix}2`, date: today, maxScore: 100 },
          { id: colS1, periodId: period.id, classroomId: c1Id, category: 'sts' as const, title: 'UTS', date: today, maxScore: 100 },
          { id: colA1, periodId: period.id, classroomId: c1Id, category: 'sas' as const, title: 'UAS', date: today, maxScore: 100 },
        ];

  const gradeScores: Record<string, number | null> = {};
  const sampleMatrix = [
    [88, 92, 84, 85, 90],
    [76, 80, 72, 74, 78],
    [68, 72, 64, 65, 70],
    [94, 96, 88, 91, 95],
    [82, 85, 79, 80, 84],
    [70, 78, 66, 69, 72],
  ];
  studentsA.forEach((st, idx) => {
    gradeScores[`${colF1}::${st.id}`] = sampleMatrix[idx][0];
    gradeScores[`${colT1}::${st.id}`] = sampleMatrix[idx][1];
    gradeScores[`${colT2}::${st.id}`] = sampleMatrix[idx][2];
    gradeScores[`${colS1}::${st.id}`] = sampleMatrix[idx][3];
    gradeScores[`${colA1}::${st.id}`] = sampleMatrix[idx][4];
  });

  const attendanceEntries: Record<string, 'H' | 'S' | 'I' | 'A'> = {};
  studentsA.forEach((st, idx) => {
    attendanceEntries[st.id] = idx === 2 ? 'S' : idx === 5 ? 'I' : 'H';
  });

  const attendance = [
    {
      id: createId('abs'),
      periodId: period.id,
      classroomId: c1Id,
      date: today,
      entries: attendanceEntries,
      notes: { [studentsA[2].id]: 'Demam, surat orang tua' },
    },
  ];

  const journals = [
    {
      id: createId('jrn'),
      periodId: period.id,
      date: today,
      lessonPeriod: '1-2',
      classroomId: c1Id,
      objectiveCode: `${codePrefix}1`,
      material: `Pengantar dan konsep dasar ${subject} serta latihan kelompok`,
      obstacles: '2 siswa perlu penguatan kembali pada langkah pemecahan masalah.',
      followUp: 'Diberikan latihan tambahan di rumah dan review 10 menit di pertemuan berikutnya.',
      status: 'Terlaksana' as const,
      presentCount: 4,
      sickCount: 1,
      permitCount: 1,
      absentCount: 0,
      updatedAt: new Date().toISOString(),
    },
  ];

  const studentNotes = [
    {
      id: createId('cat'),
      periodId: period.id,
      date: today,
      classroomId: c1Id,
      studentId: studentsA[3].id,
      category: 'Keaktifan' as const,
      description: 'Aktif membantu teman kelompok memahami materi dan berani mempresentasikan hasil.',
      followUp: 'Diberi apresiasi verbal dan peran koordinator kelompok.',
      status: 'Selesai' as const,
    },
  ];

  return {
    classrooms,
    students,
    schedules,
    events,
    objectives,
    promes,
    lessonPlans,
    masteryCriteria,
    journals,
    attendance,
    studentNotes,
    assessmentColumns,
    gradeScores,
  };
}
