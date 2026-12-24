import { AssessmentColumn, CurriculumType, GradeWeights } from '../types';

export const DEFAULT_WEIGHTS: GradeWeights = {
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

export function resolveWeights(raw?: GradeWeights): Required<GradeWeights> {
  return {
    formatif: raw?.formatif ?? DEFAULT_WEIGHTS.formatif,
    tugas: raw?.tugas ?? DEFAULT_WEIGHTS.tugas,
    sts: raw?.sts ?? DEFAULT_WEIGHTS.sts,
    sas: raw?.sas ?? DEFAULT_WEIGHTS.sas,
    merdekaSlm: raw?.merdekaSlm ?? DEFAULT_WEIGHTS.merdekaSlm!,
    merdekaSts: raw?.merdekaSts ?? DEFAULT_WEIGHTS.merdekaSts!,
    merdekaSas: raw?.merdekaSas ?? DEFAULT_WEIGHTS.merdekaSas!,
    k13Ph: raw?.k13Ph ?? DEFAULT_WEIGHTS.k13Ph!,
    k13Pts: raw?.k13Pts ?? DEFAULT_WEIGHTS.k13Pts!,
    k13Pas: raw?.k13Pas ?? DEFAULT_WEIGHTS.k13Pas!,
  };
}

export interface K13Predicate {
  grade: 'A' | 'B' | 'C' | 'D' | '-';
  label: string;
}

/**
 * Menghitung predikat A/B/C/D K13 berdasarkan rumus interval KKM resmi:
 * interval = (100 - KKM) / 3
 */
export function getK13Predicate(score: number | null, kkm: number): K13Predicate {
  if (score === null || Number.isNaN(score)) return { grade: '-', label: '-' };
  const safeKkm = Math.max(0, Math.min(99, kkm));
  const interval = (100 - safeKkm) / 3;
  const minB = safeKkm + interval;
  const minA = safeKkm + interval * 2;
  if (score < safeKkm) return { grade: 'D', label: 'Perlu Bimbingan' };
  if (score < minB) return { grade: 'C', label: 'Cukup' };
  if (score < minA) return { grade: 'B', label: 'Baik' };
  return { grade: 'A', label: 'Sangat Baik' };
}

/**
 * Interval ketercapaian KKTP Kurikulum Merdeka (deskriptif, bukan lulus/gagal tunggal).
 */
export function getMerdekaKktpInterval(score: number | null, target: number): {
  label: 'Perlu Bimbingan' | 'Cukup' | 'Baik' | 'Sangat Baik' | '-';
  needsSupport: boolean;
  readyForEnrichment: boolean;
} {
  if (score === null || Number.isNaN(score)) {
    return { label: '-', needsSupport: false, readyForEnrichment: false };
  }
  const lowCut = Math.max(0, target - 15);
  if (score < lowCut) {
    return { label: 'Perlu Bimbingan', needsSupport: true, readyForEnrichment: false };
  }
  if (score < target) {
    return { label: 'Cukup', needsSupport: true, readyForEnrichment: false };
  }
  if (score < 90) {
    return { label: 'Baik', needsSupport: false, readyForEnrichment: false };
  }
  return { label: 'Sangat Baik', needsSupport: false, readyForEnrichment: true };
}

export interface StudentGradeResult {
  // Averages per component
  formatifAvg: number | null;
  slmAvg: number | null; // Merdeka Sumatif LM (also includes legacy 'tugas')
  tugasAvg: number | null; // K13 KI-4 / Umum Tugas
  stsAvg: number | null;
  sasAvg: number | null;

  // Primary report score (Merdeka: Sumatif Rapor; K13: KI-3 Pengetahuan; Umum: Weighted Final)
  finalScore: number | null;
  // Secondary report score (used only for K13 KI-4 Keterampilan)
  skillScore: number | null;

  // Status / predicate
  statusLabel: string; // e.g. "Baik" (Merdeka), "B (Baik)" (K13), "Tuntas" (Umum)
  skillStatusLabel: string; // K13 KI-4 predicate label
  predicate: 'A' | 'B' | 'C' | 'D' | '-';
  skillPredicate: 'A' | 'B' | 'C' | 'D' | '-';
  needsSupport: boolean;
  readyForEnrichment: boolean;

  // Automated descriptions
  description: string; // Merdeka capaian TP tertinggi/terendah, K13 deskripsi KI-3, or Umum
  skillDescription: string; // K13 deskripsi KI-4
  target: number;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function avgOfScores(
  cols: AssessmentColumn[],
  studentId: string,
  scores: Record<string, number | null>
): number | null {
  const vals = cols
    .map((c) => scores[`${c.id}::${studentId}`])
    .filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
  if (vals.length === 0) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function weightedAverage(items: { val: number | null; weight: number }[]): number | null {
  const active = items.filter((i) => i.val !== null && i.weight > 0);
  if (active.length === 0) return null;
  const wSum = active.reduce((acc, i) => acc + i.weight, 0);
  if (wSum <= 0) return null;
  return round1(active.reduce((acc, i) => acc + (i.val! * i.weight) / wSum, 0));
}

function findMinMaxTopic(
  cols: AssessmentColumn[],
  studentId: string,
  scores: Record<string, number | null>
): { best: { label: string; score: number } | null; worst: { label: string; score: number } | null } {
  const items = cols
    .map((c) => {
      const val = scores[`${c.id}::${studentId}`];
      if (typeof val !== 'number' || Number.isNaN(val)) return null;
      const label = c.objectiveCode ? `${c.objectiveCode} (${c.title})` : c.title;
      return { label, score: val };
    })
    .filter((x): x is { label: string; score: number } => x !== null);

  if (items.length === 0) return { best: null, worst: null };
  const sorted = [...items].sort((a, b) => b.score - a.score);
  return {
    best: sorted[0],
    worst: sorted.length > 1 ? sorted[sorted.length - 1] : null,
  };
}

export function calculateStudentGrades(params: {
  curriculum: CurriculumType;
  studentId: string;
  studentName: string;
  subject: string;
  target: number;
  columns: AssessmentColumn[];
  scores: Record<string, number | null>;
  weights?: GradeWeights;
}): StudentGradeResult {
  const { curriculum, studentId, studentName, subject, target, columns, scores } = params;
  const w = resolveWeights(params.weights);
  const firstName = studentName.split(' ')[0] || studentName;

  const formatifCols = columns.filter((c) => c.category === 'formatif');
  const slmCols = columns.filter((c) => c.category === 'sumatif_lm' || (curriculum === 'merdeka' && c.category === 'tugas'));
  const tugasCols = columns.filter((c) => c.category === 'tugas' || (curriculum === 'k13' && c.category === 'sumatif_lm'));
  const stsCols = columns.filter((c) => c.category === 'sts');
  const sasCols = columns.filter((c) => c.category === 'sas');

  const formatifAvgRaw = avgOfScores(formatifCols, studentId, scores);
  const slmAvgRaw = avgOfScores(slmCols, studentId, scores);
  const tugasAvgRaw = avgOfScores(tugasCols, studentId, scores);
  const stsAvgRaw = avgOfScores(stsCols, studentId, scores);
  const sasAvgRaw = avgOfScores(sasCols, studentId, scores);

  const formatifAvg = formatifAvgRaw !== null ? round1(formatifAvgRaw) : null;
  const slmAvg = slmAvgRaw !== null ? round1(slmAvgRaw) : null;
  const tugasAvg = tugasAvgRaw !== null ? round1(tugasAvgRaw) : null;
  const stsAvg = stsAvgRaw !== null ? round1(stsAvgRaw) : null;
  const sasAvg = sasAvgRaw !== null ? round1(sasAvgRaw) : null;

  // --- KURIKULUM MERDEKA (Permendikbudristek 21/2022 & PPA) ---
  // Formatif STRICTLY excluded from Nilai Akhir Rapor!
  if (curriculum === 'merdeka') {
    const finalScore = weightedAverage([
      { val: slmAvgRaw, weight: w.merdekaSlm },
      { val: stsAvgRaw, weight: w.merdekaSts },
      { val: sasAvgRaw, weight: w.merdekaSas },
    ]);
    const interval = getMerdekaKktpInterval(finalScore, target);
    const { best, worst } = findMinMaxTopic(slmCols, studentId, scores);

    let description = 'Belum ada nilai asesmen sumatif.';
    if (finalScore !== null) {
      if (best && worst && best.label !== worst.label) {
        const bestVerb = best.score >= 90 ? 'sangat baik' : 'baik';
        const worstPart =
          worst.score < target
            ? `Perlu penguatan dan pendampingan pada ${worst.label}.`
            : `Dapat ditingkatkan lagi pada ${worst.label}.`;
        description = `${firstName} menunjukkan penguasaan ${bestVerb} dalam ${best.label}. ${worstPart}`;
      } else if (best) {
        if (best.score >= target) {
          description = `${firstName} menunjukkan penguasaan ${best.score >= 90 ? 'sangat baik' : 'baik'} dalam ${best.label}.`;
        } else {
          description = `${firstName} perlu penguatan pada ${best.label} untuk mencapai kriteria ketercapaian (${target}).`;
        }
      } else {
        description =
          finalScore >= 90
            ? `${firstName} menunjukkan penguasaan sangat baik pada asesmen sumatif ${subject}.`
            : finalScore >= target
            ? `${firstName} telah mencapai kriteria ketercapaian tujuan pembelajaran ${subject}.`
            : `${firstName} perlu pendampingan dan penguatan pada materi sumatif ${subject}.`;
      }
    }

    return {
      formatifAvg,
      slmAvg,
      tugasAvg: null,
      stsAvg,
      sasAvg,
      finalScore,
      skillScore: null,
      statusLabel: interval.label,
      skillStatusLabel: '-',
      predicate: '-',
      skillPredicate: '-',
      needsSupport: interval.needsSupport,
      readyForEnrichment: interval.readyForEnrichment,
      description,
      skillDescription: '',
      target,
    };
  }

  // --- KURIKULUM 2013 / K13 (Permendikbud 23/2016) ---
  // Pengetahuan (KI-3) and Keterampilan (KI-4) strictly SEPARATE with A/B/C/D predicates!
  if (curriculum === 'k13') {
    const knowledgeScore = weightedAverage([
      { val: formatifAvgRaw, weight: w.k13Ph },
      { val: stsAvgRaw, weight: w.k13Pts },
      { val: sasAvgRaw, weight: w.k13Pas },
    ]);
    const skillScore = tugasAvg;

    const kPred = getK13Predicate(knowledgeScore, target);
    const sPred = getK13Predicate(skillScore, target);

    const kTopic = findMinMaxTopic(formatifCols, studentId, scores);
    let kDesc = 'Belum ada nilai Pengetahuan (KI-3).';
    if (knowledgeScore !== null) {
      if (kTopic.best && kTopic.worst && kTopic.best.label !== kTopic.worst.label) {
        kDesc = `Memiliki penguasaan ${kPred.label.toLowerCase()} pada ${kTopic.best.label}, dan perlu peningkatan pada ${kTopic.worst.label}.`;
      } else if (kTopic.best) {
        kDesc = `Memiliki penguasaan ${kPred.label.toLowerCase()} pada kompetensi pengetahuan ${kTopic.best.label}.`;
      } else {
        kDesc = `Memiliki penguasaan ${kPred.label.toLowerCase()} pada pengetahuan ${subject} (predikat ${kPred.grade}).`;
      }
    }

    const sTopic = findMinMaxTopic(tugasCols, studentId, scores);
    let sDesc = 'Belum ada nilai Keterampilan (KI-4).';
    if (skillScore !== null) {
      if (sTopic.best && sTopic.worst && sTopic.best.label !== sTopic.worst.label) {
        sDesc = `Terampil (${sPred.label.toLowerCase()}) pada ${sTopic.best.label}, perlu latihan lebih lanjut pada ${sTopic.worst.label}.`;
      } else if (sTopic.best) {
        sDesc = `Memiliki keterampilan ${sPred.label.toLowerCase()} dalam ${sTopic.best.label}.`;
      } else {
        sDesc = `Memiliki keterampilan ${sPred.label.toLowerCase()} pada mata pelajaran ${subject} (predikat ${sPred.grade}).`;
      }
    }

    const needsSupport =
      (knowledgeScore !== null && knowledgeScore < target) ||
      (skillScore !== null && skillScore < target);
    const readyForEnrichment =
      (knowledgeScore !== null && knowledgeScore >= 90) ||
      (skillScore !== null && skillScore >= 90);

    return {
      formatifAvg,
      slmAvg: null,
      tugasAvg,
      stsAvg,
      sasAvg,
      finalScore: knowledgeScore,
      skillScore,
      statusLabel: knowledgeScore !== null ? `${kPred.grade} (${kPred.label})` : '-',
      skillStatusLabel: skillScore !== null ? `${sPred.grade} (${sPred.label})` : '-',
      predicate: kPred.grade,
      skillPredicate: sPred.grade,
      needsSupport,
      readyForEnrichment,
      description: kDesc,
      skillDescription: sDesc,
      target,
    };
  }

  // --- UMUM / FLEKSIBEL ---
  const umumFinal = weightedAverage([
    { val: formatifAvgRaw, weight: w.formatif },
    { val: tugasAvgRaw !== null ? tugasAvgRaw : slmAvgRaw, weight: w.tugas },
    { val: stsAvgRaw, weight: w.sts },
    { val: sasAvgRaw, weight: w.sas },
  ]);

  let description = 'Belum ada nilai lengkap.';
  if (umumFinal !== null) {
    if (umumFinal >= 90) {
      description = `${firstName} mencapai hasil sangat memuaskan pada mata pelajaran ${subject} (target ${target}).`;
    } else if (umumFinal >= target) {
      description = `${firstName} berhasil menuntaskan target pembelajaran ${subject} (${target}).`;
    } else {
      description = `${firstName} membutuhkan latihan lanjutan untuk mencapai target nilai ${subject} (${target}).`;
    }
  }

  return {
    formatifAvg,
    slmAvg: null,
    tugasAvg: tugasAvg !== null ? tugasAvg : slmAvg,
    stsAvg,
    sasAvg,
    finalScore: umumFinal,
    skillScore: null,
    statusLabel: umumFinal === null ? '-' : umumFinal >= target ? 'Tuntas' : 'Belum Tuntas',
    skillStatusLabel: '-',
    predicate: '-',
    skillPredicate: '-',
    needsSupport: umumFinal !== null && umumFinal < target,
    readyForEnrichment: umumFinal !== null && umumFinal >= 90,
    description,
    skillDescription: '',
    target,
  };
}
