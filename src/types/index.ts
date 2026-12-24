export type CurriculumType = 'merdeka' | 'k13' | 'umum';

export type DayOfWeek = 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu';

export type AttendanceStatus = 'H' | 'S' | 'I' | 'A';

export type SemesterLabel = 'Ganjil' | 'Genap';

export interface TeacherProfile {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  salt: string;
  nip: string;
  schoolName: string;
  schoolAddress: string;
  principalName: string;
  principalNip: string;
  city: string;
  subject: string;
  curriculum: CurriculumType;
  activePeriodId: string;
  whatsapp?: string;
  schoolLogoUrl?: string;
  isAdmin?: boolean;
  modulesUnlocked?: boolean;
  createdAt: string;
}

export interface AcademicPeriod {
  id: string;
  year: string; // e.g., "2026/2027"
  semester: SemesterLabel;
  label: string; // e.g., "2026/2027 - Ganjil"
}

export interface Classroom {
  id: string;
  periodId: string;
  name: string; // e.g., "VII-A" or "X-1"
  level: string; // e.g., "Kelas VII / Fase D"
  homeroomTeacher: string;
  room: string;
  targetScore: number; // default KKM / KKTP
}

export interface Student {
  id: string;
  classroomId: string;
  nis: string;
  nisn: string;
  name: string;
  gender: 'L' | 'P';
  parentContact: string;
  notes: string;
}

export interface TeachingSchedule {
  id: string;
  periodId: string;
  day: DayOfWeek;
  lessonPeriod: string; // e.g., "1-2"
  startTime: string; // e.g., "07:00"
  endTime: string; // e.g., "08:30"
  classroomId: string;
  room: string;
  note: string;
}

export type CalendarEventType = 'efektif' | 'libur' | 'ujian' | 'kegiatan';

export interface AcademicEvent {
  id: string;
  periodId: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  type: CalendarEventType;
  description: string;
}

export interface CurriculumObjective {
  id: string;
  periodId: string;
  code: string; // e.g., "TP 1.1" or "KD 3.1"
  element: string; // Elemen / Kompetensi Inti / Domain
  level: string; // Kelas / Fase
  topic: string;
  description: string;
  allocationJp: number;
  order: number;
}

export interface PromesEntry {
  id: string;
  periodId: string;
  objectiveId: string;
  // Array of week keys like "2026-07-W3"
  weeks: string[];
}

export interface LessonPlan {
  id: string;
  periodId: string;
  title: string;
  objectiveCode: string;
  classroomIds: string[];
  meetingNumber: string;
  durationJp: number;
  learningModel: string;
  objectives: string;
  openingActivity: string;
  coreActivity: string;
  closingActivity: string;
  assessment: string;
  mediaResources: string;
  attachmentUrl: string;
  updatedAt: string;
}

export interface MasteryCriteria {
  id: string;
  periodId: string;
  objectiveCode: string;
  level: string;
  criteriaText: string;
  threshold: number; // KKTP/KKM score
  belowNote: string;
  sufficientNote: string;
  goodNote: string;
  excellentNote: string;
}

export interface TeachingJournal {
  id: string;
  periodId: string;
  date: string; // YYYY-MM-DD
  lessonPeriod: string;
  classroomId: string;
  objectiveCode: string;
  material: string;
  obstacles: string;
  followUp: string;
  status: 'Terlaksana' | 'Ditunda' | 'Diganti';
  presentCount: number;
  sickCount: number;
  permitCount: number;
  absentCount: number;
  updatedAt: string;
}

export interface AttendanceRecord {
  id: string;
  periodId: string;
  classroomId: string;
  date: string; // YYYY-MM-DD
  // Map studentId -> status
  entries: Record<string, AttendanceStatus>;
  notes: Record<string, string>;
}

export type IncidentCategory = 'Keaktifan' | 'Prestasi' | 'Kedisiplinan' | 'Bimbingan Khusus';

export interface StudentNote {
  id: string;
  periodId: string;
  date: string;
  classroomId: string;
  studentId: string;
  category: IncidentCategory;
  description: string;
  followUp: string;
  status: 'Dipantau' | 'Selesai';
}

export type GradeCategory = 'formatif' | 'sumatif_lm' | 'tugas' | 'sts' | 'sas';

export interface GradeWeights {
  // Umum (flexible 4-component)
  formatif: number;
  tugas: number;
  sts: number;
  sas: number;
  // Kurikulum Merdeka (Sumatif only — Formatif strictly excluded from rapor)
  merdekaSlm?: number;
  merdekaSts?: number;
  merdekaSas?: number;
  // K13 Pengetahuan (KI-3) — Keterampilan (KI-4) comes 100% from tugas/praktik/proyek
  k13Ph?: number;
  k13Pts?: number;
  k13Pas?: number;
}

export interface AssessmentColumn {
  id: string;
  periodId: string;
  classroomId: string;
  category: GradeCategory;
  title: string; // e.g., "Sumatif LM 1", "PH 1", "Praktik 1"
  objectiveCode?: string; // Optional TP / KD code for auto rapor description
  date: string;
  maxScore: number;
}

export interface GradeEntry {
  // key: `${columnId}::${studentId}`
  scores: Record<string, number | null>;
}

export interface RemedialLog {
  id: string;
  periodId: string;
  classroomId: string;
  studentId: string;
  type: 'Remedial' | 'Pengayaan';
  date: string;
  activity: string;
  initialScore: number;
  finalScore: number;
  notes: string;
}

export interface ItemAnalysis {
  id: string;
  periodId: string;
  classroomId: string;
  title: string;
  date: string;
  questionCount: number;
  kkm: number;
  // Map studentId -> array of 0 or 1 per question
  responses: Record<string, number[]>;
}

export interface TeacherWorkspaceData {
  periods: AcademicPeriod[];
  classrooms: Classroom[];
  students: Student[];
  schedules: TeachingSchedule[];
  events: AcademicEvent[];
  objectives: CurriculumObjective[];
  promes: PromesEntry[];
  lessonPlans: LessonPlan[];
  masteryCriteria: MasteryCriteria[];
  journals: TeachingJournal[];
  attendance: AttendanceRecord[];
  studentNotes: StudentNote[];
  weightsByPeriod: Record<string, GradeWeights>;
  assessmentColumns: AssessmentColumn[];
  gradeScores: Record<string, number | null>;
  remedialLogs: RemedialLog[];
  itemAnalyses: ItemAnalysis[];
}

export interface AdminTeacherSummary {
  id: string;
  name: string;
  email: string;
  whatsapp: string;
  schoolName: string;
  subject: string;
  curriculum: CurriculumType;
  isAdmin: boolean;
  modulesUnlocked: boolean;
  studentCount?: number;
  createdAt: string;
}

export interface AdminOverviewData {
  adminWhatsapp: string;
  teachers: AdminTeacherSummary[];
  stats: {
    totalTeachers: number;
    activeTeachers: number;
    pendingTeachers: number;
    totalChunks: number;
    totalFiles: number;
    totalFileBytes: number;
    activeSessions: number;
  };
}

export type AppRoute =
  | 'dashboard'
  | 'profil'
  | 'master'
  | 'perencanaan'
  | 'pelaksanaan'
  | 'penilaian'
  | 'laporan'
  | 'admin';
