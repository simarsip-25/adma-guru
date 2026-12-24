import { CurriculumType, GradeCategory } from '../types';

export interface CurriculumTerms {
  id: CurriculumType;
  name: string;
  shortName: string;
  description: string;
  objectiveTabLabel: string;
  objectiveFullTitle: string;
  codeLabel: string;
  codePlaceholder: string;
  elementLabel: string;
  elementPlaceholder: string;
  levelLabel: string;
  levelPlaceholder: string;
  planLabel: string;
  planShort: string;
  planPlaceholder: string;
  masteryLabel: string;
  masteryFull: string;
  formatifLabel: string;
  sumatifLmLabel: string;
  tugasLabel: string;
  midExamLabel: string;
  finalExamLabel: string;
  finalReportNote: string;
  exampleSummary: string;
}

export const CURRICULUM_TERMS: Record<CurriculumType, CurriculumTerms> = {
  merdeka: {
    id: 'merdeka',
    name: 'Kurikulum Merdeka',
    shortName: 'Kurikulum Merdeka',
    description: 'CP, TP, ATP, KKTP, Modul Ajar, Formatif (umpan balik) & Sumatif (rapor)',
    objectiveTabLabel: 'CP, TP & ATP',
    objectiveFullTitle: 'Capaian, Tujuan & Alur Tujuan Pembelajaran',
    codeLabel: 'Kode TP',
    codePlaceholder: 'TP 1.1',
    elementLabel: 'Elemen CP',
    elementPlaceholder: 'Mis. Pemahaman Konsep / Menyimak',
    levelLabel: 'Fase / Kelas',
    levelPlaceholder: 'Mis. Fase D / VII',
    planLabel: 'Modul Ajar',
    planShort: 'Modul Ajar',
    planPlaceholder: 'Mis. Modul Ajar Bab 1: Bilangan Bulat',
    masteryLabel: 'KKTP',
    masteryFull: 'Kriteria Ketercapaian Tujuan Pembelajaran',
    formatifLabel: 'Formatif (Umpan Balik)',
    sumatifLmLabel: 'Sumatif Lingkup Materi',
    tugasLabel: 'Sumatif Lingkup Materi',
    midExamLabel: 'STS',
    finalExamLabel: 'SAS',
    finalReportNote: 'Deskripsi Capaian Kompetensi',
    exampleSummary: 'CP/TP/ATP · Modul Ajar · KKTP · Sumatif LM, STS, SAS',
  },
  k13: {
    id: 'k13',
    name: 'Kurikulum 2013 (K13)',
    shortName: 'K13',
    description: 'KI, KD, Silabus, KKM, RPP, KI-3 Pengetahuan & KI-4 Keterampilan terpisah',
    objectiveTabLabel: 'KI, KD & Silabus',
    objectiveFullTitle: 'Kompetensi Inti, Kompetensi Dasar & Silabus',
    codeLabel: 'Kode KD',
    codePlaceholder: 'KD 3.1',
    elementLabel: 'Kompetensi Inti',
    elementPlaceholder: 'Mis. KI-3 Pengetahuan / KI-4 Keterampilan',
    levelLabel: 'Kelas / Jenjang',
    levelPlaceholder: 'Mis. Kelas VIII',
    planLabel: 'RPP',
    planShort: 'RPP',
    planPlaceholder: 'Mis. RPP Pertemuan 1: Sistem Gerak',
    masteryLabel: 'KKM',
    masteryFull: 'Kriteria Ketuntasan Minimal',
    formatifLabel: 'PH / UH (KI-3)',
    sumatifLmLabel: 'Praktik / Proyek (KI-4)',
    tugasLabel: 'Praktik / Proyek (KI-4)',
    midExamLabel: 'PTS (KI-3)',
    finalExamLabel: 'PAS (KI-3)',
    finalReportNote: 'Deskripsi KI-3 & KI-4',
    exampleSummary: 'KI/KD/Silabus · RPP · KKM · KI-3 (PH/PTS/PAS) & KI-4',
  },
  umum: {
    id: 'umum',
    name: 'Umum / Fleksibel',
    shortName: 'Umum',
    description: 'Kompetensi, Silabus, Target, Rencana Ajar, UTS & UAS',
    objectiveTabLabel: 'Kompetensi & Silabus',
    objectiveFullTitle: 'Daftar Kompetensi & Silabus Pembelajaran',
    codeLabel: 'Kode',
    codePlaceholder: 'K-01',
    elementLabel: 'Topik / Domain',
    elementPlaceholder: 'Mis. Dasar Teori / Praktikum',
    levelLabel: 'Tingkat / Kelas',
    levelPlaceholder: 'Mis. Kelas X / Tingkat 1',
    planLabel: 'Rencana Ajar',
    planShort: 'Rencana Ajar',
    planPlaceholder: 'Mis. Rencana Pertemuan 1: Pengantar Materi',
    masteryLabel: 'Target Nilai',
    masteryFull: 'Standar Target Ketuntasan Belajar',
    formatifLabel: 'Harian / Kuis',
    sumatifLmLabel: 'Tugas / Praktik',
    tugasLabel: 'Tugas / Praktik',
    midExamLabel: 'UTS',
    finalExamLabel: 'UAS',
    finalReportNote: 'Catatan Capaian Belajar',
    exampleSummary: 'Kompetensi · Rencana Ajar · Target · Kuis, UTS, UAS',
  },
};

export function getGradeCategoryLabel(curriculum: CurriculumType, category: GradeCategory): string {
  const t = CURRICULUM_TERMS[curriculum];
  switch (category) {
    case 'formatif':
      return t.formatifLabel;
    case 'sumatif_lm':
      return t.sumatifLmLabel;
    case 'tugas':
      return t.tugasLabel;
    case 'sts':
      return t.midExamLabel;
    case 'sas':
      return t.finalExamLabel;
  }
}

export function generateAchievementDescription(
  curriculum: CurriculumType,
  score: number | null,
  target: number,
  studentName: string,
  subject: string
): string {
  if (score === null || Number.isNaN(score)) return 'Belum ada nilai lengkap.';
  const firstName = studentName.split(' ')[0] || studentName;
  if (curriculum === 'merdeka') {
    if (score >= 90) {
      return `${firstName} menunjukkan penguasaan sangat baik pada materi ${subject} dan konsisten melampaui KKTP (${target}).`;
    }
    if (score >= target) {
      return `${firstName} telah mencapai tujuan pembelajaran ${subject} dengan baik sesuai kriteria ketercapaian (KKTP ${target}).`;
    }
    return `${firstName} memerlukan pendampingan tambahan dan penguatan pada beberapa tujuan pembelajaran ${subject} (KKTP ${target}).`;
  }
  if (curriculum === 'k13') {
    if (score >= 90) {
      return `Memiliki penguasaan sangat baik dalam memahami dan menerapkan kompetensi dasar ${subject} (KKM ${target}).`;
    }
    if (score >= target) {
      return `Memiliki penguasaan baik dan tuntas dalam kompetensi dasar ${subject} sesuai KKM (${target}).`;
    }
    return `Perlu bimbingan dan remedial pada kompetensi dasar ${subject} yang belum mencapai KKM (${target}).`;
  }
  if (score >= 90) {
    return `${firstName} mencapai hasil sangat memuaskan pada mata pelajaran ${subject} (target ${target}).`;
  }
  if (score >= target) {
    return `${firstName} berhasil menuntaskan target pembelajaran ${subject} (${target}).`;
  }
  return `${firstName} membutuhkan latihan lanjutan untuk mencapai target nilai ${subject} (${target}).`;
}
