import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  GraduationCap,
  HeartHandshake,
  Info,
  Pencil,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import {
  AssessmentColumn,
  GradeCategory,
  ItemAnalysis,
  RemedialLog,
  TeacherProfile,
  TeacherWorkspaceData,
} from '../../types';
import { CURRICULUM_TERMS, getGradeCategoryLabel } from '../../lib/curriculum';
import {
  calculateStudentGrades,
  DEFAULT_WEIGHTS,
  resolveWeights,
} from '../../lib/grading';
import { createId, downloadXlsx, getTodayISO } from '../../lib/utils';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface AssessmentViewProps {
  teacher: TeacherProfile;
  workspace: TeacherWorkspaceData;
  activePeriodId: string;
  onUpdateWorkspace: (next: TeacherWorkspaceData) => void;
  onNotify: (msg: string) => void;
}

export function AssessmentView({
  teacher,
  workspace,
  activePeriodId,
  onUpdateWorkspace,
  onNotify,
}: AssessmentViewProps) {
  const curriculum = teacher.curriculum;
  const terms = CURRICULUM_TERMS[curriculum];
  const [tab, setTab] = useState<'nilai' | 'formatif' | 'bobot' | 'remedial' | 'analisis'>('nilai');
  // K13 toggle between KI-3 (Pengetahuan) & KI-4 (Keterampilan) or Gabungan Rapor
  const [k13View, setK13View] = useState<'ki3' | 'ki4' | 'rapor'>('ki3');

  const periodClassrooms = useMemo(
    () => workspace.classrooms.filter((c) => c.periodId === activePeriodId),
    [workspace.classrooms, activePeriodId]
  );

  const periodObjectives = useMemo(
    () => workspace.objectives.filter((o) => o.periodId === activePeriodId),
    [workspace.objectives, activePeriodId]
  );

  const [selectedClassId, setSelectedClassId] = useState(periodClassrooms[0]?.id || '');
  const resolvedClassId = periodClassrooms.some((c) => c.id === selectedClassId)
    ? selectedClassId
    : periodClassrooms[0]?.id || '';
  const selectedClass = periodClassrooms.find((c) => c.id === resolvedClassId);

  const classStudents = useMemo(
    () =>
      workspace.students
        .filter((s) => s.classroomId === resolvedClassId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [workspace.students, resolvedClassId]
  );

  const classColumns = useMemo(
    () =>
      workspace.assessmentColumns.filter(
        (c) => c.periodId === activePeriodId && c.classroomId === resolvedClassId
      ),
    [workspace.assessmentColumns, activePeriodId, resolvedClassId]
  );

  // Filtered columns depending on active curriculum & view
  const visibleGradeColumns = useMemo(() => {
    if (curriculum === 'merdeka') {
      if (tab === 'formatif') {
        return classColumns.filter((c) => c.category === 'formatif');
      }
      // Nilai Rapor (Sumatif ONLY — Formatif strictly excluded!)
      return classColumns.filter((c) => c.category !== 'formatif');
    }
    if (curriculum === 'k13') {
      if (k13View === 'ki3') {
        return classColumns.filter((c) => ['formatif', 'sts', 'sas'].includes(c.category));
      }
      if (k13View === 'ki4') {
        return classColumns.filter((c) => ['tugas', 'sumatif_lm'].includes(c.category));
      }
      return [];
    }
    return classColumns;
  }, [classColumns, curriculum, tab, k13View]);

  const weights = useMemo(
    () => resolveWeights(workspace.weightsByPeriod[activePeriodId]),
    [workspace.weightsByPeriod, activePeriodId]
  );

  // Confirm delete state (for columns, remedial logs, and item analyses)
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }>({ open: false, title: '', description: '', onConfirm: () => {} });

  // Mobile grade entry UX state (Per Tugas = fokus 1 kolom, Per Siswa = lihat semua tugas per siswa)
  const [mobileEntryMode, setMobileEntryMode] = useState<'per_tugas' | 'per_siswa'>('per_tugas');
  const [selectedColId, setSelectedColId] = useState('');
  const mobileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const activeColIndex = useMemo(() => {
    const idx = visibleGradeColumns.findIndex((c) => c.id === selectedColId);
    return idx >= 0 ? idx : 0;
  }, [visibleGradeColumns, selectedColId]);
  const activeMobileCol = visibleGradeColumns[activeColIndex] || null;

  const focusNextStudentInput = (currentIndex: number, prefix: string) => {
    const nextStudent = classStudents[currentIndex + 1];
    if (!nextStudent) return;
    const el = mobileInputRefs.current[`${prefix}::${nextStudent.id}`];
    if (el) {
      el.focus();
      el.select();
    }
  };

  const countFilledForCol = (colId: string) =>
    classStudents.reduce((acc, st) => {
      const v = workspace.gradeScores[`${colId}::${st.id}`];
      return v !== null && v !== undefined ? acc + 1 : acc;
    }, 0);

  // Add / edit column modal
  const [colModal, setColModal] = useState(false);
  const [editingColumn, setEditingColumn] = useState<AssessmentColumn | null>(null);
  const [colTitle, setColTitle] = useState('');
  const [colCategory, setColCategory] = useState<GradeCategory>(() =>
    curriculum === 'merdeka' ? 'sumatif_lm' : 'formatif'
  );
  const [colObjectiveCode, setColObjectiveCode] = useState('');
  const [colDate, setColDate] = useState(getTodayISO());

  const openAddColModal = (presetCategory?: GradeCategory) => {
    setEditingColumn(null);
    if (presetCategory) {
      setColCategory(presetCategory);
    } else if (curriculum === 'merdeka') {
      setColCategory(tab === 'formatif' ? 'formatif' : 'sumatif_lm');
    } else if (curriculum === 'k13') {
      setColCategory(k13View === 'ki4' ? 'tugas' : 'formatif');
    } else {
      setColCategory('formatif');
    }
    setColObjectiveCode(periodObjectives[0]?.code || '');
    setColTitle('');
    setColDate(getTodayISO());
    setColModal(true);
  };

  const openEditColModal = (col: AssessmentColumn) => {
    setEditingColumn(col);
    setColCategory(col.category);
    setColTitle(col.title);
    setColObjectiveCode(col.objectiveCode || '');
    setColDate(col.date || getTodayISO());
    setColModal(true);
  };

  const saveColumn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedClassId || !colTitle.trim()) return;
    if (editingColumn) {
      onUpdateWorkspace({
        ...workspace,
        assessmentColumns: workspace.assessmentColumns.map((c) =>
          c.id === editingColumn.id
            ? {
                ...c,
                category: colCategory,
                title: colTitle.trim(),
                objectiveCode: colObjectiveCode.trim() || undefined,
                date: colDate,
              }
            : c
        ),
      });
      setEditingColumn(null);
      setColTitle('');
      setColModal(false);
      onNotify(`Kolom "${colTitle.trim()}" diperbarui. Skor siswa tetap tersimpan.`);
      return;
    }
    const nextCol: AssessmentColumn = {
      id: createId('col'),
      periodId: activePeriodId,
      classroomId: resolvedClassId,
      category: colCategory,
      title: colTitle.trim(),
      objectiveCode: colObjectiveCode.trim() || undefined,
      date: colDate,
      maxScore: 100,
    };
    onUpdateWorkspace({
      ...workspace,
      assessmentColumns: [...workspace.assessmentColumns, nextCol],
    });
    setColTitle('');
    setColModal(false);
    onNotify(`Kolom "${nextCol.title}" ditambahkan.`);
  };

  const deleteColumn = (colId: string) => {
    const nextScores = { ...workspace.gradeScores };
    Object.keys(nextScores).forEach((k) => {
      if (k.startsWith(`${colId}::`)) delete nextScores[k];
    });
    onUpdateWorkspace({
      ...workspace,
      assessmentColumns: workspace.assessmentColumns.filter((c) => c.id !== colId),
      gradeScores: nextScores,
    });
    onNotify('Kolom nilai dihapus.');
  };

  const requestDeleteColumn = (col: AssessmentColumn) => {
    const filled = countFilledForCol(col.id);
    setConfirmState({
      open: true,
      title: `Hapus kolom "${col.title}"?`,
      description:
        filled > 0
          ? `Sebanyak ${filled} nilai siswa yang sudah diinput di kolom ini akan ikut terhapus permanen.`
          : 'Kolom penilaian ini akan dihapus dari kelas aktif.',
      onConfirm: () => deleteColumn(col.id),
    });
  };

  const updateScore = (colId: string, studentId: string, rawVal: string) => {
    const key = `${colId}::${studentId}`;
    if (rawVal.trim() === '') {
      onUpdateWorkspace({
        ...workspace,
        gradeScores: { ...workspace.gradeScores, [key]: null },
      });
      return;
    }
    const num = Math.max(0, Math.min(100, Number(rawVal)));
    if (Number.isNaN(num)) return;
    onUpdateWorkspace({
      ...workspace,
      gradeScores: { ...workspace.gradeScores, [key]: num },
    });
  };

  const getStudentResult = (studentId: string, studentName: string) =>
    calculateStudentGrades({
      curriculum,
      studentId,
      studentName,
      subject: teacher.subject,
      target: selectedClass?.targetScore ?? 75,
      columns: classColumns,
      scores: workspace.gradeScores,
      weights,
    });

  const classStats = useMemo(() => {
    let scoreSum = 0;
    let scoreCount = 0;
    let supportCount = 0;
    let enrichmentCount = 0;
    let actionCount = 0;

    classStudents.forEach((st) => {
      const r = calculateStudentGrades({
        curriculum,
        studentId: st.id,
        studentName: st.name,
        subject: teacher.subject,
        target: selectedClass?.targetScore ?? 75,
        columns: classColumns,
        scores: workspace.gradeScores,
        weights,
      });
      if (r.finalScore !== null) {
        scoreSum += r.finalScore;
        scoreCount++;
      }
      if (r.needsSupport) supportCount++;
      if (r.readyForEnrichment) enrichmentCount++;
      if (r.needsSupport || r.readyForEnrichment) actionCount++;
    });

    const totalSlots = classColumns.length * classStudents.length;
    let totalFilled = 0;
    if (totalSlots > 0) {
      classColumns.forEach((col) => {
        classStudents.forEach((st) => {
          const v = workspace.gradeScores[`${col.id}::${st.id}`];
          if (v !== null && v !== undefined) totalFilled++;
        });
      });
    }

    return {
      avgScore: scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 10) / 10 : null,
      scoredStudents: scoreCount,
      supportCount,
      enrichmentCount,
      actionCount,
      totalFilled,
      totalSlots,
    };
  }, [
    classStudents,
    classColumns,
    workspace.gradeScores,
    weights,
    curriculum,
    teacher.subject,
    selectedClass,
  ]);

  const handleExportClassGradesCsv = () => {
    if (!selectedClass || classStudents.length === 0) return;
    const rows = classStudents.map((st, idx) => {
      const r = getStudentResult(st.id, st.name);
      if (curriculum === 'merdeka') {
        return [
          idx + 1,
          st.nis,
          st.name,
          r.slmAvg ?? '',
          r.stsAvg ?? '',
          r.sasAvg ?? '',
          r.finalScore ?? '',
          r.statusLabel,
          r.description,
        ];
      }
      if (curriculum === 'k13') {
        return [
          idx + 1,
          st.nis,
          st.name,
          r.formatifAvg ?? '',
          r.stsAvg ?? '',
          r.sasAvg ?? '',
          r.finalScore ?? '',
          r.statusLabel,
          r.skillScore ?? '',
          r.skillStatusLabel,
        ];
      }
      return [
        idx + 1,
        st.nis,
        st.name,
        r.formatifAvg ?? '',
        r.tugasAvg ?? '',
        r.stsAvg ?? '',
        r.sasAvg ?? '',
        r.finalScore ?? '',
        r.statusLabel,
      ];
    });
    const headers =
      curriculum === 'merdeka'
        ? ['No', 'NIS', 'Nama Siswa', 'SLM', 'STS', 'SAS', 'Nilai Rapor', 'Interval KKTP', 'Deskripsi']
        : curriculum === 'k13'
        ? ['No', 'NIS', 'Nama Siswa', 'PH', 'PTS', 'PAS', 'Nilai KI-3', 'Predikat KI-3', 'Nilai KI-4', 'Predikat KI-4']
        : [
            'No',
            'NIS',
            'Nama Siswa',
            terms.formatifLabel,
            terms.tugasLabel,
            terms.midExamLabel,
            terms.finalExamLabel,
            'Nilai Akhir',
            'Status',
          ];
    void downloadXlsx(`nilai-${selectedClass.name}`, headers, rows, `Nilai ${selectedClass.name}`)
      .then(() => onNotify(`Nilai kelas ${selectedClass.name} berhasil di-export ke Excel (.xlsx).`))
      .catch(() => onNotify('Gagal membuat file Excel.'));
  };

  // ----- WEIGHTS -----
  const [wDraft, setWDraft] = useState(weights);
  const [wPeriodKey, setWPeriodKey] = useState(activePeriodId);
  if (wPeriodKey !== activePeriodId) {
    setWPeriodKey(activePeriodId);
    setWDraft(resolveWeights(workspace.weightsByPeriod[activePeriodId]));
  }

  const activeWeightSum =
    curriculum === 'merdeka'
      ? wDraft.merdekaSlm + wDraft.merdekaSts + wDraft.merdekaSas
      : curriculum === 'k13'
      ? wDraft.k13Ph + wDraft.k13Pts + wDraft.k13Pas
      : wDraft.formatif + wDraft.tugas + wDraft.sts + wDraft.sas;

  const saveWeights = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeWeightSum !== 100) {
      onNotify(`Total bobot harus tepat 100% (saat ini ${activeWeightSum}%).`);
      return;
    }
    onUpdateWorkspace({
      ...workspace,
      weightsByPeriod: {
        ...workspace.weightsByPeriod,
        [activePeriodId]: { ...wDraft },
      },
    });
    onNotify('Pengaturan bobot penilaian berhasil disimpan.');
  };

  // ----- REMEDIAL & PENGAYAAN -----
  const [remModal, setRemModal] = useState(false);
  const [remStudentId, setRemStudentId] = useState('');
  const [remType, setRemType] = useState<'Remedial' | 'Pengayaan'>('Remedial');
  const [remActivity, setRemActivity] = useState('');
  const [remInit, setRemInit] = useState(0);
  const [remFinal, setRemFinal] = useState(75);
  const [remNotes, setRemNotes] = useState('');

  const openRemForm = (studentId: string, type: 'Remedial' | 'Pengayaan', initialScore: number) => {
    setRemStudentId(studentId);
    setRemType(type);
    setRemInit(initialScore);
    setRemFinal(type === 'Remedial' ? selectedClass?.targetScore ?? 75 : initialScore);
    setRemActivity(
      type === 'Remedial'
        ? curriculum === 'merdeka'
          ? 'Pendampingan ulang & penguatan TP terkait'
          : 'Bimbingan ulang & tes perbaikan'
        : 'Proyek / tantangan lanjutan'
    );
    setRemNotes('');
    setRemModal(true);
  };

  const saveRemLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedClassId || !remStudentId) return;
    const entry: RemedialLog = {
      id: createId('rem'),
      periodId: activePeriodId,
      classroomId: resolvedClassId,
      studentId: remStudentId,
      type: remType,
      date: getTodayISO(),
      activity: remActivity.trim(),
      initialScore: Number(remInit) || 0,
      finalScore: Number(remFinal) || 0,
      notes: remNotes.trim(),
    };
    onUpdateWorkspace({
      ...workspace,
      remedialLogs: [...workspace.remedialLogs, entry],
    });
    setRemModal(false);
    onNotify(`Catatan ${remType} disimpan.`);
  };

  const classRemedialLogs = useMemo(
    () =>
      workspace.remedialLogs
        .filter((r) => r.periodId === activePeriodId && r.classroomId === resolvedClassId)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [workspace.remedialLogs, activePeriodId, resolvedClassId]
  );

  // ----- ITEM ANALYSIS -----
  const [iaModal, setIaModal] = useState(false);
  const [iaTitle, setIaTitle] = useState('');
  const [iaCount, setIaCount] = useState(5);
  const [iaKkm, setIaKkm] = useState(selectedClass?.targetScore ?? 75);
  const classAnalyses = useMemo(
    () =>
      workspace.itemAnalyses.filter(
        (a) => a.periodId === activePeriodId && a.classroomId === resolvedClassId
      ),
    [workspace.itemAnalyses, activePeriodId, resolvedClassId]
  );
  const [selectedIaId, setSelectedIaId] = useState<string>('');
  const activeIa = classAnalyses.find((a) => a.id === selectedIaId) || classAnalyses[0] || null;

  const createItemAnalysis = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedClassId || !iaTitle.trim()) return;
    const qCount = Math.max(2, Math.min(20, Number(iaCount) || 5));
    const responses: Record<string, number[]> = {};
    classStudents.forEach((st) => {
      responses[st.id] = Array(qCount).fill(1);
    });
    const next: ItemAnalysis = {
      id: createId('ia'),
      periodId: activePeriodId,
      classroomId: resolvedClassId,
      title: iaTitle.trim(),
      date: getTodayISO(),
      questionCount: qCount,
      kkm: Number(iaKkm) || 75,
      responses,
    };
    onUpdateWorkspace({
      ...workspace,
      itemAnalyses: [...workspace.itemAnalyses, next],
    });
    setSelectedIaId(next.id);
    setIaTitle('');
    setIaModal(false);
    onNotify(`Analisis butir soal "${next.title}" dibuat.`);
  };

  const toggleIaCell = (studentId: string, qIdx: number) => {
    if (!activeIa) return;
    const row = [...(activeIa.responses[studentId] || Array(activeIa.questionCount).fill(0))];
    row[qIdx] = row[qIdx] === 1 ? 0 : 1;
    const nextIa = {
      ...activeIa,
      responses: { ...activeIa.responses, [studentId]: row },
    };
    onUpdateWorkspace({
      ...workspace,
      itemAnalyses: workspace.itemAnalyses.map((a) => (a.id === activeIa.id ? nextIa : a)),
    });
  };

  const iaStats = useMemo(() => {
    if (!activeIa || classStudents.length === 0) return null;
    const scores = classStudents.map((st) => {
      const arr = activeIa.responses[st.id] || Array(activeIa.questionCount).fill(0);
      const correct = arr.reduce((a, b) => a + b, 0);
      const pct = Math.round((correct / activeIa.questionCount) * 100);
      return { id: st.id, arr, correct, pct };
    });
    const sorted = [...scores].sort((a, b) => b.correct - a.correct);
    const groupSize = Math.max(1, Math.floor(sorted.length / 2));
    const upper = sorted.slice(0, groupSize);
    const lower = sorted.slice(sorted.length - groupSize);

    const perQuestion = Array.from({ length: activeIa.questionCount }, (_, qIdx) => {
      const totalRight = scores.reduce((a, s) => a + (s.arr[qIdx] || 0), 0);
      const tk = totalRight / scores.length;
      const upperRight = upper.reduce((a, s) => a + (s.arr[qIdx] || 0), 0) / groupSize;
      const lowerRight = lower.reduce((a, s) => a + (s.arr[qIdx] || 0), 0) / groupSize;
      const dp = upperRight - lowerRight;
      return {
        num: qIdx + 1,
        tk: Math.round(tk * 100) / 100,
        tkLabel: tk >= 0.7 ? 'Mudah' : tk >= 0.3 ? 'Sedang' : 'Sukar',
        dp: Math.round(dp * 100) / 100,
        dpLabel: dp >= 0.4 ? 'Baik' : dp >= 0.2 ? 'Cukup' : 'Perlu Revisi',
      };
    });

    const passedCount = scores.filter((s) => s.pct >= activeIa.kkm).length;
    const klasikalPct = Math.round((passedCount / scores.length) * 100);
    return { perQuestion, klasikalPct, passedCount, scores };
  }, [activeIa, classStudents]);

  const categoryOptions: { value: GradeCategory; label: string }[] =
    curriculum === 'merdeka'
      ? [
          { value: 'sumatif_lm', label: 'Sumatif Lingkup Materi (Masuk Rapor)' },
          { value: 'sts', label: 'STS — Sumatif Tengah Semester (Masuk Rapor)' },
          { value: 'sas', label: 'SAS — Sumatif Akhir Semester (Masuk Rapor)' },
          { value: 'formatif', label: 'Formatif — Umpan Balik (Tidak Masuk Rapor)' },
        ]
      : curriculum === 'k13'
      ? [
          { value: 'formatif', label: 'Penilaian Harian / UH (KI-3 Pengetahuan)' },
          { value: 'sts', label: 'PTS — Penilaian Tengah Semester (KI-3)' },
          { value: 'sas', label: 'PAS — Penilaian Akhir Semester (KI-3)' },
          { value: 'tugas', label: 'Praktik / Produk / Proyek (KI-4 Keterampilan)' },
        ]
      : [
          { value: 'formatif', label: terms.formatifLabel },
          { value: 'tugas', label: terms.tugasLabel },
          { value: 'sts', label: terms.midExamLabel },
          { value: 'sas', label: terms.finalExamLabel },
        ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Penilaian &amp; Evaluasi</h1>
          <p className="text-sm text-slate-500 mt-1">
            {curriculum === 'merdeka' &&
              'Sesuai Permendikbudristek 21/2022 & PPA: nilai rapor murni dari Asesmen Sumatif; Formatif dipisahkan sebagai umpan balik.'}
            {curriculum === 'k13' &&
              'Sesuai K13: Pengetahuan (KI-3) dan Keterampilan (KI-4) diolah terpisah dengan predikat interval A/B/C/D dari KKM.'}
            {curriculum === 'umum' &&
              'Perhitungan bobot fleksibel 4 komponen menuju nilai akhir dan catatan capaian.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={resolvedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            aria-label="Pilih kelas penilaian"
            className="px-3.5 py-2 text-sm font-medium border border-slate-300 rounded-xl bg-white"
          >
            {periodClassrooms.length === 0 && <option value="">Belum ada kelas</option>}
            {periodClassrooms.map((c) => (
              <option key={c.id} value={c.id}>
                Kelas {c.name} ({terms.masteryLabel} {c.targetScore})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportClassGradesCsv}
            disabled={!selectedClass || classStudents.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">Export Excel</span>
          </button>
        </div>
      </div>

      {/* Cohesive 4-column interactive summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setTab('nilai')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'nilai'
              ? 'border-teal-400 shadow-sm'
              : 'border-slate-200 hover:border-teal-200'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Rata-rata Kelas</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {classStats.avgScore !== null ? classStats.avgScore : '-'}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
              {classStats.scoredStudents}/{classStudents.length} siswa bernilai
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab(curriculum === 'merdeka' ? 'formatif' : 'nilai')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'formatif'
              ? 'border-sky-400 shadow-sm'
              : 'border-slate-200 hover:border-sky-200'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Progres Pengisian</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {classStats.totalSlots > 0
                ? `${Math.round((classStats.totalFilled / classStats.totalSlots) * 100)}%`
                : '-'}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
              {classColumns.length} kolom · {classStats.totalFilled}/{classStats.totalSlots}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('remedial')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'remedial'
              ? 'border-rose-400 shadow-sm'
              : 'border-slate-200 hover:border-rose-200'
          }`}
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              classStats.supportCount > 0
                ? 'bg-rose-50 text-rose-700'
                : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {classStats.supportCount > 0 ? (
              <AlertTriangle className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 truncate">
              {curriculum === 'merdeka' ? 'Perlu Pendampingan' : 'Perlu Remedial'}
            </p>
            <p
              className={`text-2xl font-semibold font-mono tabular-nums mt-0.5 leading-tight ${
                classStats.supportCount > 0 ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {classStats.supportCount}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
              {classStats.enrichmentCount} siap pengayaan
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('remedial')}
          className="text-left bg-white border border-slate-200 hover:border-amber-200 rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <HeartHandshake className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Tindak Lanjut</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {classRemedialLogs.length}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
              {classAnalyses.length} analisis soal
            </p>
          </div>
        </button>
      </div>

      {/* Tabs (horizontal scroll on mobile) */}
      <div className="overflow-x-auto pb-0.5">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          <button
            type="button"
            onClick={() => setTab('nilai')}
            className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              tab === 'nilai'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {curriculum === 'merdeka'
              ? 'Sumatif (Nilai Rapor)'
              : curriculum === 'k13'
              ? 'KI-3 & KI-4'
              : 'Input Nilai & Rekap'}
          </button>
          {curriculum === 'merdeka' && (
            <button
              type="button"
              onClick={() => setTab('formatif')}
              className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                tab === 'formatif'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Formatif (Umpan Balik)
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('bobot')}
            className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              tab === 'bobot'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Bobot Nilai
          </button>
          <button
            type="button"
            onClick={() => setTab('remedial')}
            className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              tab === 'remedial'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {curriculum === 'merdeka' ? 'Pendampingan & Pengayaan' : 'Remedial & Pengayaan'}
          </button>
          <button
            type="button"
            onClick={() => setTab('analisis')}
            className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              tab === 'analisis'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Analisis Butir Soal
          </button>
        </div>
      </div>

      {/* TAB: FORMATIF TERPISAH (KURIKULUM MERDEKA) */}
      {tab === 'formatif' && curriculum === 'merdeka' && (
        <div className="space-y-4">
          <div className="bg-teal-50/60 border border-teal-200 rounded-xl px-4 py-3 flex items-start gap-3 text-xs text-teal-900">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-teal-700" />
            <p className="leading-relaxed">
              Berdasarkan <strong>Panduan Pembelajaran dan Asesmen (PPA)</strong>, asesmen formatif
              bertujuan memantau proses belajar dan memberi umpan balik. Skor di tab ini{' '}
              <strong>tidak digabungkan</strong> ke perhitungan Nilai Akhir Rapor.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">Catatan Asesmen Formatif</h2>
              <button
                type="button"
                onClick={() => openAddColModal('formatif')}
                disabled={!resolvedClassId}
                className="flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Tambah Formatif
              </button>
            </div>
            {classStudents.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">Tambahkan siswa terlebih dahulu di Data Master.</div>
            ) : visibleGradeColumns.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Belum ada kolom formatif. Tambahkan kuis diagnostik, observasi, atau latihan kelas di sini.
              </div>
            ) : (
              <>
                {/* MOBILE VIEW: Zero horizontal scroll & full unwrapped task names */}
                <div className="md:hidden">
                  <div className="p-4 border-b border-slate-100 space-y-3 bg-slate-50/50">
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setMobileEntryMode('per_tugas')}
                        className={`min-h-[38px] text-xs font-medium rounded-md transition-colors ${
                          mobileEntryMode === 'per_tugas'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600'
                        }`}
                      >
                        Input Per Tugas
                      </button>
                      <button
                        type="button"
                        onClick={() => setMobileEntryMode('per_siswa')}
                        className={`min-h-[38px] text-xs font-medium rounded-md transition-colors ${
                          mobileEntryMode === 'per_siswa'
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600'
                        }`}
                      >
                        Lihat Per Siswa
                      </button>
                    </div>

                    {mobileEntryMode === 'per_tugas' && activeMobileCol && (
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={activeColIndex <= 0}
                            onClick={() =>
                              setSelectedColId(visibleGradeColumns[activeColIndex - 1]?.id || '')
                            }
                            aria-label="Tugas sebelumnya"
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-white border border-slate-300 rounded-lg text-slate-700 disabled:opacity-40 shrink-0"
                          >
                            <ChevronLeft className="w-5 h-5" />
                          </button>
                          <select
                            value={activeMobileCol.id}
                            onChange={(e) => setSelectedColId(e.target.value)}
                            aria-label="Pilih tugas formatif"
                            className="flex-1 min-w-0 min-h-[44px] px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900"
                          >
                            {visibleGradeColumns.map((col, idx) => (
                              <option key={col.id} value={col.id}>
                                {idx + 1}. {col.title} ({countFilledForCol(col.id)}/{classStudents.length})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={activeColIndex >= visibleGradeColumns.length - 1}
                            onClick={() =>
                              setSelectedColId(visibleGradeColumns[activeColIndex + 1]?.id || '')
                            }
                            aria-label="Tugas berikutnya"
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-white border border-slate-300 rounded-lg text-slate-700 disabled:opacity-40 shrink-0"
                          >
                            <ChevronRight className="w-5 h-5" />
                          </button>
                        </div>

                        <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <p className="text-sm font-semibold text-slate-900 leading-snug break-words">
                                {activeMobileCol.title}
                              </p>
                              <p className="text-xs text-slate-500 leading-relaxed">
                                {activeMobileCol.objectiveCode && (
                                  <span className="font-mono font-medium text-teal-800 mr-1.5">
                                    {activeMobileCol.objectiveCode}
                                  </span>
                                )}
                                <span className="font-mono tabular-nums">
                                  {countFilledForCol(activeMobileCol.id)}/{classStudents.length} siswa dinilai
                                </span>
                                {activeMobileCol.date && (
                                  <span className="ml-1.5 font-mono tabular-nums">
                                    · {activeMobileCol.date}
                                  </span>
                                )}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditColModal(activeMobileCol)}
                                className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-teal-700 rounded-md hover:bg-slate-100"
                                title="Edit kolom"
                                aria-label={`Edit kolom ${activeMobileCol.title}`}
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeleteColumn(activeMobileCol)}
                                className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50"
                                title="Hapus kolom"
                                aria-label={`Hapus kolom ${activeMobileCol.title}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-teal-600 transition-all"
                              style={{
                                width: `${
                                  classStudents.length > 0
                                    ? Math.round(
                                        (countFilledForCol(activeMobileCol.id) /
                                          classStudents.length) *
                                          100
                                      )
                                    : 0
                                }%`,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {mobileEntryMode === 'per_tugas' && activeMobileCol ? (
                    <div className="divide-y divide-slate-100">
                      {classStudents.map((st, idx) => {
                        const val = workspace.gradeScores[`${activeMobileCol.id}::${st.id}`];
                        return (
                          <div
                            key={st.id}
                            className="px-4 py-3 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-slate-900 leading-snug break-words">
                                <span className="text-xs font-mono tabular-nums text-slate-400 mr-1.5">
                                  {idx + 1}.
                                </span>
                                {st.name}
                              </p>
                              <p className="text-xs font-mono text-slate-400 mt-0.5">{st.nis}</p>
                            </div>
                            <input
                              ref={(el) => {
                                mobileInputRefs.current[`fmt::${st.id}`] = el;
                              }}
                              type="number"
                              inputMode="decimal"
                              enterKeyHint={idx < classStudents.length - 1 ? 'next' : 'done'}
                              min={0}
                              max={100}
                              value={val === null || val === undefined ? '' : val}
                              onChange={(e) => updateScore(activeMobileCol.id, st.id, e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  focusNextStudentInput(idx, 'fmt');
                                }
                              }}
                              placeholder="-"
                              aria-label={`Nilai ${activeMobileCol.title} untuk ${st.name}`}
                              className="w-20 min-h-[44px] px-2 text-center font-mono tabular-nums text-base font-semibold text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 shrink-0"
                            />
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {classStudents.map((st, idx) => {
                        const res = getStudentResult(st.id, st.name);
                        return (
                          <div key={st.id} className="p-4 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 leading-snug break-words">
                                  <span className="text-xs font-mono tabular-nums text-slate-400 mr-1.5">
                                    {idx + 1}.
                                  </span>
                                  {st.name}
                                </p>
                                <p className="text-xs font-mono text-slate-400">{st.nis}</p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-[11px] text-slate-500">Rata-rata</p>
                                <p className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                                  {res.formatifAvg !== null ? res.formatifAvg : '-'}
                                </p>
                              </div>
                            </div>
                            <div className="space-y-2">
                              {visibleGradeColumns.map((col) => {
                                const val = workspace.gradeScores[`${col.id}::${st.id}`];
                                return (
                                  <div
                                    key={col.id}
                                    className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="text-xs font-medium text-slate-800 leading-snug break-words">
                                        {col.title}
                                      </p>
                                      {col.objectiveCode && (
                                        <p className="text-[11px] font-mono text-teal-700 mt-0.5">
                                          {col.objectiveCode}
                                        </p>
                                      )}
                                    </div>
                                    <input
                                      type="number"
                                      inputMode="decimal"
                                      min={0}
                                      max={100}
                                      value={val === null || val === undefined ? '' : val}
                                      onChange={(e) => updateScore(col.id, st.id, e.target.value)}
                                      placeholder="-"
                                      aria-label={`Nilai ${col.title} untuk ${st.name}`}
                                      className="w-20 min-h-[42px] px-2 text-center font-mono tabular-nums text-base text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700 shrink-0"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* DESKTOP VIEW: Full unwrapped column titles */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                      <tr>
                        <th className="px-4 py-3 sticky left-0 bg-slate-50 z-10 min-w-[180px] align-bottom">Nama Siswa</th>
                        {visibleGradeColumns.map((col) => (
                          <th key={col.id} className="px-3 py-2.5 text-center min-w-[140px] max-w-[200px] border-l border-slate-200 align-bottom">
                            <div className="flex items-center justify-end gap-0.5 mb-1">
                              <button
                                type="button"
                                onClick={() => openEditColModal(col)}
                                className="text-slate-400 hover:text-teal-700 p-0.5"
                                title="Edit kolom"
                                aria-label={`Edit kolom ${col.title}`}
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeleteColumn(col)}
                                className="text-slate-400 hover:text-red-600 p-0.5"
                                title="Hapus kolom"
                                aria-label={`Hapus kolom ${col.title}`}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            <div className="text-xs font-semibold text-slate-800 leading-snug break-words">
                              {col.title}
                            </div>
                            {col.objectiveCode && (
                              <div className="text-[11px] font-mono text-teal-700 mt-0.5 break-words">{col.objectiveCode}</div>
                            )}
                          </th>
                        ))}
                        <th className="px-4 py-3 text-right border-l border-slate-200 whitespace-nowrap align-bottom">Rata-rata Pantau</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {classStudents.map((st) => {
                        const res = getStudentResult(st.id, st.name);
                        return (
                          <tr key={st.id} className="hover:bg-slate-50/60">
                            <td className="px-4 py-2 sticky left-0 bg-white z-10">
                              <div className="font-medium text-slate-900">{st.name}</div>
                              <div className="text-xs font-mono text-slate-400">{st.nis}</div>
                            </td>
                            {visibleGradeColumns.map((col) => {
                              const val = workspace.gradeScores[`${col.id}::${st.id}`];
                              return (
                                <td key={col.id} className="px-2 py-2 text-center border-l border-slate-100">
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min={0}
                                    max={100}
                                    value={val === null || val === undefined ? '' : val}
                                    onChange={(e) => updateScore(col.id, st.id, e.target.value)}
                                    placeholder="-"
                                    className="w-16 px-2 py-1 text-center font-mono tabular-nums text-sm border border-slate-200 rounded-md focus:outline-none focus:border-teal-700"
                                  />
                                </td>
                              );
                            })}
                            <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700 border-l border-slate-100">
                              {res.formatifAvg !== null ? res.formatifAvg : '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB: INPUT NILAI (SUMATIF MERDEKA / KI-3 & KI-4 K13 / UMUM) */}
      {tab === 'nilai' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {curriculum === 'k13' && (
                <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
                  {(
                    [
                      ['ki3', 'Pengetahuan (KI-3)'],
                      ['ki4', 'Keterampilan (KI-4)'],
                      ['rapor', 'Rekap Rapor'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setK13View(k)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                        k13View === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}

              <div className="text-xs text-slate-500 flex flex-wrap gap-x-2">
                {curriculum === 'merdeka' && (
                  <>
                    <span>Bobot Rapor (Sumatif):</span>
                    <span className="font-mono tabular-nums text-slate-700">SLM {weights.merdekaSlm}%</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums text-slate-700">STS {weights.merdekaSts}%</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums text-slate-700">SAS {weights.merdekaSas}%</span>
                  </>
                )}
                {curriculum === 'k13' && (
                  <>
                    <span>Bobot KI-3:</span>
                    <span className="font-mono tabular-nums text-slate-700">PH {weights.k13Ph}%</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums text-slate-700">PTS {weights.k13Pts}%</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums text-slate-700">PAS {weights.k13Pas}%</span>
                    <span>·</span>
                    <span>KI-4: 100% Praktik/Proyek</span>
                  </>
                )}
                {curriculum === 'umum' && (
                  <>
                    <span>Bobot:</span>
                    <span className="font-mono tabular-nums text-slate-700">{terms.formatifLabel} {weights.formatif}%</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums text-slate-700">{terms.tugasLabel} {weights.tugas}%</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums text-slate-700">{terms.midExamLabel} {weights.sts}%</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums text-slate-700">{terms.finalExamLabel} {weights.sas}%</span>
                  </>
                )}
              </div>
            </div>

            {!(curriculum === 'k13' && k13View === 'rapor') && (
              <button
                type="button"
                onClick={() => openAddColModal()}
                disabled={!resolvedClassId}
                className="flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                {curriculum === 'merdeka'
                  ? 'Tambah Asesmen Sumatif'
                  : curriculum === 'k13'
                  ? k13View === 'ki4'
                    ? 'Tambah Nilai Praktik (KI-4)'
                    : 'Tambah Nilai KI-3'
                  : 'Tambah Kolom Nilai'}
              </button>
            )}
          </div>

          {classStudents.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Tambahkan kelas dan siswa terlebih dahulu di Data Master.
            </div>
          ) : curriculum === 'k13' && k13View === 'rapor' ? (
            <>
              {/* Mobile K13 Rapor cards */}
              <div className="md:hidden divide-y divide-slate-200">
                {classStudents.map((st, idx) => {
                  const r = getStudentResult(st.id, st.name);
                  return (
                    <div key={st.id} className="p-4 space-y-2.5">
                      <p className="text-sm font-semibold text-slate-900 leading-snug break-words">
                        <span className="text-xs font-mono tabular-nums text-slate-400 mr-1.5">
                          {idx + 1}.
                        </span>
                        {st.name}
                      </p>
                      <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 rounded-lg p-3">
                        <div>
                          <p className="text-slate-500">KI-3 (Pengetahuan)</p>
                          <p className="mt-0.5 font-mono tabular-nums text-base font-semibold text-slate-900">
                            {r.finalScore ?? '-'}
                          </p>
                          <p className={`font-medium ${r.predicate === 'D' ? 'text-red-700' : r.predicate === 'A' ? 'text-green-700' : 'text-slate-700'}`}>
                            {r.statusLabel}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">KI-4 (Keterampilan)</p>
                          <p className="mt-0.5 font-mono tabular-nums text-base font-semibold text-slate-900">
                            {r.skillScore ?? '-'}
                          </p>
                          <p className={`font-medium ${r.skillPredicate === 'D' ? 'text-red-700' : r.skillPredicate === 'A' ? 'text-green-700' : 'text-slate-700'}`}>
                            {r.skillStatusLabel}
                          </p>
                        </div>
                      </div>
                      <div className="text-xs text-slate-600 space-y-1 leading-relaxed">
                        <p><strong className="text-slate-800">KI-3:</strong> {r.description}</p>
                        <p><strong className="text-slate-800">KI-4:</strong> {r.skillDescription}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop K13 Rapor table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-4 py-3 min-w-[180px]">Nama Siswa</th>
                      <th className="px-3 py-3 text-right">KI-3 (Angka)</th>
                      <th className="px-3 py-3 text-center">Predikat KI-3</th>
                      <th className="px-3 py-3 text-right border-l border-slate-200">KI-4 (Angka)</th>
                      <th className="px-3 py-3 text-center">Predikat KI-4</th>
                      <th className="px-4 py-3 min-w-[260px] border-l border-slate-200">Deskripsi Pengetahuan &amp; Keterampilan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classStudents.map((st) => {
                      const r = getStudentResult(st.id, st.name);
                      return (
                        <tr key={st.id} className="align-top hover:bg-slate-50/60">
                          <td className="px-4 py-2.5 font-medium text-slate-900">{st.name}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {r.finalScore ?? '-'}
                          </td>
                          <td className="px-3 py-2.5 text-center font-medium text-xs">
                            <span className={r.predicate === 'D' ? 'text-red-700' : r.predicate === 'A' ? 'text-green-700' : 'text-slate-700'}>
                              {r.statusLabel}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 border-l border-slate-100">
                            {r.skillScore ?? '-'}
                          </td>
                          <td className="px-3 py-2.5 text-center font-medium text-xs">
                            <span className={r.skillPredicate === 'D' ? 'text-red-700' : r.skillPredicate === 'A' ? 'text-green-700' : 'text-slate-700'}>
                              {r.skillStatusLabel}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600 border-l border-slate-100 space-y-1">
                            <p><strong className="text-slate-800">KI-3:</strong> {r.description}</p>
                            <p><strong className="text-slate-800">KI-4:</strong> {r.skillDescription}</p>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : visibleGradeColumns.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Belum ada kolom nilai. Klik tombol Tambah di atas untuk membuat tugas/penilaian baru.
            </div>
          ) : (
            <>
              {/* MOBILE VIEW: Zero horizontal scroll & full unwrapped task names */}
              <div className="md:hidden">
                <div className="p-4 border-b border-slate-100 space-y-3 bg-slate-50/50">
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setMobileEntryMode('per_tugas')}
                      className={`min-h-[38px] text-xs font-medium rounded-md transition-colors ${
                        mobileEntryMode === 'per_tugas'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      Input Per Tugas
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileEntryMode('per_siswa')}
                      className={`min-h-[38px] text-xs font-medium rounded-md transition-colors ${
                        mobileEntryMode === 'per_siswa'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      Lihat Per Siswa
                    </button>
                  </div>

                  {mobileEntryMode === 'per_tugas' && activeMobileCol && (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={activeColIndex <= 0}
                          onClick={() =>
                            setSelectedColId(visibleGradeColumns[activeColIndex - 1]?.id || '')
                          }
                          aria-label="Tugas sebelumnya"
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-white border border-slate-300 rounded-lg text-slate-700 disabled:opacity-40 shrink-0"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <select
                          value={activeMobileCol.id}
                          onChange={(e) => setSelectedColId(e.target.value)}
                          aria-label="Pilih kolom penilaian"
                          className="flex-1 min-w-0 min-h-[44px] px-3 text-sm font-medium bg-white border border-slate-300 rounded-lg text-slate-900"
                        >
                          {visibleGradeColumns.map((col, idx) => (
                            <option key={col.id} value={col.id}>
                              {idx + 1}. {col.title} ({countFilledForCol(col.id)}/{classStudents.length})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={activeColIndex >= visibleGradeColumns.length - 1}
                          onClick={() =>
                            setSelectedColId(visibleGradeColumns[activeColIndex + 1]?.id || '')
                          }
                          aria-label="Tugas berikutnya"
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-white border border-slate-300 rounded-lg text-slate-700 disabled:opacity-40 shrink-0"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </div>

                      <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm font-semibold text-slate-900 leading-snug break-words">
                              {activeMobileCol.title}
                            </p>
                            <p className="text-xs text-slate-500 leading-relaxed break-words">
                              <span>{getGradeCategoryLabel(curriculum, activeMobileCol.category)}</span>
                              {activeMobileCol.objectiveCode && (
                                <span className="font-mono font-medium text-teal-800 ml-1.5">
                                  · {activeMobileCol.objectiveCode}
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-slate-500 font-mono tabular-nums">
                              {countFilledForCol(activeMobileCol.id)}/{classStudents.length} siswa dinilai
                              {activeMobileCol.date && <span> · {activeMobileCol.date}</span>}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditColModal(activeMobileCol)}
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-teal-700 rounded-md hover:bg-slate-100"
                              title="Edit kolom"
                              aria-label={`Edit kolom ${activeMobileCol.title}`}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => requestDeleteColumn(activeMobileCol)}
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50"
                              title="Hapus kolom"
                              aria-label={`Hapus kolom ${activeMobileCol.title}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        <div className="mt-2.5 w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-teal-600 transition-all"
                            style={{
                              width: `${
                                classStudents.length > 0
                                  ? Math.round(
                                      (countFilledForCol(activeMobileCol.id) /
                                        classStudents.length) *
                                        100
                                    )
                                  : 0
                              }%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {mobileEntryMode === 'per_tugas' && activeMobileCol ? (
                  <div className="divide-y divide-slate-100">
                    {classStudents.map((st, idx) => {
                      const val = workspace.gradeScores[`${activeMobileCol.id}::${st.id}`];
                      const r = getStudentResult(st.id, st.name);
                      const scoreSummary =
                        curriculum === 'k13' && k13View === 'ki4' ? r.skillScore : r.finalScore;
                      return (
                        <div
                          key={st.id}
                          className="px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-slate-900 leading-snug break-words">
                              <span className="text-xs font-mono tabular-nums text-slate-400 mr-1.5">
                                {idx + 1}.
                              </span>
                              {st.name}
                            </p>
                            <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                              {st.nis}
                              {scoreSummary !== null && (
                                <span className="ml-2 text-slate-500">
                                  · Akhir: <strong className="text-slate-700">{scoreSummary}</strong>
                                </span>
                              )}
                            </p>
                          </div>
                          <input
                            ref={(el) => {
                              mobileInputRefs.current[`main::${st.id}`] = el;
                            }}
                            type="number"
                            inputMode="decimal"
                            enterKeyHint={idx < classStudents.length - 1 ? 'next' : 'done'}
                            min={0}
                            max={100}
                            value={val === null || val === undefined ? '' : val}
                            onChange={(e) => updateScore(activeMobileCol.id, st.id, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                focusNextStudentInput(idx, 'main');
                              }
                            }}
                            placeholder="-"
                            aria-label={`Nilai ${activeMobileCol.title} untuk ${st.name}`}
                            className="w-20 min-h-[44px] px-2 text-center font-mono tabular-nums text-base font-semibold text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 shrink-0"
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {classStudents.map((st, idx) => {
                      const r = getStudentResult(st.id, st.name);
                      const scoreVal =
                        curriculum === 'k13' && k13View === 'ki4' ? r.skillScore : r.finalScore;
                      const badgeLabel =
                        curriculum === 'k13' && k13View === 'ki4' ? r.skillStatusLabel : r.statusLabel;
                      const descText =
                        curriculum === 'k13' && k13View === 'ki4' ? r.skillDescription : r.description;
                      const isLow =
                        curriculum === 'k13'
                          ? (k13View === 'ki4' ? r.skillPredicate === 'D' : r.predicate === 'D')
                          : r.needsSupport;

                      return (
                        <div key={st.id} className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 leading-snug break-words">
                                <span className="text-xs font-mono tabular-nums text-slate-400 mr-1.5">
                                  {idx + 1}.
                                </span>
                                {st.name}
                              </p>
                              <p className="text-xs font-mono text-slate-400">{st.nis}</p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-base font-mono tabular-nums font-semibold text-slate-900">
                                {scoreVal !== null ? scoreVal : '-'}
                              </p>
                              {scoreVal !== null && (
                                <p
                                  className={`text-[11px] font-medium ${
                                    isLow
                                      ? 'text-red-700'
                                      : scoreVal >= 90
                                      ? 'text-green-700'
                                      : 'text-teal-800'
                                  }`}
                                >
                                  {badgeLabel}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="space-y-2">
                            {visibleGradeColumns.map((col) => {
                              const val = workspace.gradeScores[`${col.id}::${st.id}`];
                              return (
                                <div
                                  key={col.id}
                                  className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-medium text-slate-800 leading-snug break-words">
                                      {col.title}
                                    </p>
                                    <p className="text-[11px] text-slate-500 mt-0.5 break-words">
                                      {getGradeCategoryLabel(curriculum, col.category)}
                                      {col.objectiveCode && (
                                        <span className="font-mono text-teal-700 ml-1">
                                          · {col.objectiveCode}
                                        </span>
                                      )}
                                    </p>
                                  </div>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min={0}
                                    max={100}
                                    value={val === null || val === undefined ? '' : val}
                                    onChange={(e) => updateScore(col.id, st.id, e.target.value)}
                                    placeholder="-"
                                    aria-label={`Nilai ${col.title} untuk ${st.name}`}
                                    className="w-20 min-h-[42px] px-2 text-center font-mono tabular-nums text-base text-slate-900 border border-slate-300 rounded-lg focus:outline-none focus:border-teal-700 shrink-0"
                                  />
                                </div>
                              );
                            })}
                          </div>

                          {descText && descText !== '-' && (
                            <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5 leading-relaxed">
                              {descText}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* DESKTOP VIEW: Full unwrapped column titles */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-4 py-3 sticky left-0 bg-slate-50 z-10 min-w-[180px] align-bottom">Nama Siswa</th>
                      {visibleGradeColumns.map((col) => (
                        <th key={col.id} className="px-3 py-2.5 text-center min-w-[144px] max-w-[210px] border-l border-slate-200 align-bottom">
                          <div className="flex items-center justify-end gap-0.5 mb-1">
                            <button
                              type="button"
                              onClick={() => openEditColModal(col)}
                              className="text-slate-400 hover:text-teal-700 p-0.5"
                              title="Edit kolom"
                              aria-label={`Edit kolom ${col.title}`}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => requestDeleteColumn(col)}
                              className="text-slate-400 hover:text-red-600 p-0.5"
                              title="Hapus kolom"
                              aria-label={`Hapus kolom ${col.title}`}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                          <div className="text-xs font-semibold text-slate-800 leading-snug break-words">
                            {col.title}
                          </div>
                          <div className="text-[11px] font-normal text-slate-500 mt-0.5 leading-snug break-words">
                            {getGradeCategoryLabel(curriculum, col.category)}
                            {col.objectiveCode && (
                              <span className="block font-mono text-teal-700">{col.objectiveCode}</span>
                            )}
                          </div>
                        </th>
                      ))}
                      <th className="px-3 py-3 text-right border-l border-slate-200 whitespace-nowrap align-bottom">
                        {curriculum === 'k13'
                          ? k13View === 'ki4'
                            ? 'Nilai KI-4'
                            : 'Nilai KI-3'
                          : 'Nilai Rapor'}
                      </th>
                      <th className="px-3 py-3 text-center whitespace-nowrap align-bottom">
                        {curriculum === 'merdeka'
                          ? 'Interval KKTP'
                          : curriculum === 'k13'
                          ? 'Predikat'
                          : 'Status'}
                      </th>
                      <th className="px-4 py-3 min-w-[230px] align-bottom">
                        {curriculum === 'merdeka'
                          ? 'Deskripsi Capaian (TP Tertinggi & Terendah)'
                          : curriculum === 'k13'
                          ? k13View === 'ki4'
                            ? 'Deskripsi KI-4'
                            : 'Deskripsi KI-3'
                          : terms.finalReportNote}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classStudents.map((st) => {
                      const r = getStudentResult(st.id, st.name);
                      const scoreVal = curriculum === 'k13' && k13View === 'ki4' ? r.skillScore : r.finalScore;
                      const badgeLabel = curriculum === 'k13' && k13View === 'ki4' ? r.skillStatusLabel : r.statusLabel;
                      const descText = curriculum === 'k13' && k13View === 'ki4' ? r.skillDescription : r.description;
                      const isLow =
                        curriculum === 'k13'
                          ? (k13View === 'ki4' ? r.skillPredicate === 'D' : r.predicate === 'D')
                          : r.needsSupport;

                      return (
                        <tr key={st.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-2 sticky left-0 bg-white z-10">
                            <div className="font-medium text-slate-900">{st.name}</div>
                            <div className="text-xs font-mono text-slate-400">{st.nis}</div>
                          </td>
                          {visibleGradeColumns.map((col) => {
                            const val = workspace.gradeScores[`${col.id}::${st.id}`];
                            return (
                              <td key={col.id} className="px-2 py-2 text-center border-l border-slate-100">
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min={0}
                                  max={100}
                                  value={val === null || val === undefined ? '' : val}
                                  onChange={(e) => updateScore(col.id, st.id, e.target.value)}
                                  placeholder="-"
                                  className="w-16 px-2 py-1 text-center font-mono tabular-nums text-sm border border-slate-200 rounded-md focus:outline-none focus:border-teal-700"
                                />
                              </td>
                            );
                          })}
                          <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 border-l border-slate-100">
                            {scoreVal !== null ? scoreVal : '-'}
                          </td>
                          <td className="px-3 py-2 text-center whitespace-nowrap text-xs font-medium">
                            {scoreVal === null ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              <span
                                className={
                                  isLow
                                    ? 'text-red-700'
                                    : scoreVal >= 90
                                    ? 'text-green-700'
                                    : 'text-teal-800'
                                }
                              >
                                {badgeLabel}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2 text-xs text-slate-600 leading-snug">
                            {descText}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB: BOBOT */}
      {tab === 'bobot' && (
        <form
          onSubmit={saveWeights}
          className="bg-white border border-slate-200 rounded-2xl p-6 max-w-xl space-y-5"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {curriculum === 'merdeka'
                ? 'Bobot Nilai Rapor Sumatif (Kurikulum Merdeka)'
                : curriculum === 'k13'
                ? 'Bobot Nilai Pengetahuan KI-3 (K13)'
                : 'Pengaturan Bobot Nilai Akhir'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              {curriculum === 'merdeka' &&
                'Sesuai PPA, Formatif otomatis 0% (tidak masuk rapor). Atur bobot Sumatif Lingkup Materi, STS, dan SAS hingga total 100% (STS/SAS boleh 0% sesuai kebijakan sekolah).'}
              {curriculum === 'k13' &&
                'Total bobot KI-3 (PH, PTS, PAS) harus 100%. Nilai Keterampilan (KI-4) dihitung terpisah 100% dari komponen Praktik/Produk/Proyek.'}
              {curriculum === 'umum' && 'Total persentase keempat komponen harus tepat 100%.'}
            </p>
          </div>

          {/* Visual stacked proportion bar */}
          <div className="space-y-2">
            <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden flex">
              {curriculum === 'merdeka' && (
                <>
                  <div
                    className="h-full bg-teal-600 transition-all"
                    style={{ width: `${Math.min(wDraft.merdekaSlm, 100)}%` }}
                  />
                  <div
                    className="h-full bg-sky-600 transition-all"
                    style={{ width: `${Math.min(wDraft.merdekaSts, 100)}%` }}
                  />
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${Math.min(wDraft.merdekaSas, 100)}%` }}
                  />
                </>
              )}
              {curriculum === 'k13' && (
                <>
                  <div
                    className="h-full bg-teal-600 transition-all"
                    style={{ width: `${Math.min(wDraft.k13Ph, 100)}%` }}
                  />
                  <div
                    className="h-full bg-sky-600 transition-all"
                    style={{ width: `${Math.min(wDraft.k13Pts, 100)}%` }}
                  />
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${Math.min(wDraft.k13Pas, 100)}%` }}
                  />
                </>
              )}
              {curriculum === 'umum' && (
                <>
                  <div
                    className="h-full bg-teal-600 transition-all"
                    style={{ width: `${Math.min(wDraft.formatif, 100)}%` }}
                  />
                  <div
                    className="h-full bg-sky-600 transition-all"
                    style={{ width: `${Math.min(wDraft.tugas, 100)}%` }}
                  />
                  <div
                    className="h-full bg-amber-500 transition-all"
                    style={{ width: `${Math.min(wDraft.sts, 100)}%` }}
                  />
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${Math.min(wDraft.sas, 100)}%` }}
                  />
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span
                className={`font-mono tabular-nums font-semibold ${
                  activeWeightSum === 100 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {activeWeightSum === 100
                  ? 'Total pas 100%'
                  : `Total ${activeWeightSum}% (${activeWeightSum < 100 ? `kurang ${100 - activeWeightSum}%` : `lebih ${activeWeightSum - 100}%`})`}
              </span>
              <span className="text-slate-500">Proporsi komponen saat ini</span>
            </div>
          </div>

          <div className="space-y-3">
            {curriculum === 'merdeka' && (
              <>
                <div className="flex items-center justify-between gap-4 pb-2 border-b border-slate-100">
                  <span className="text-sm text-slate-500">Formatif (Umpan Balik Proses)</span>
                  <span className="text-xs font-mono text-slate-500">
                    0% (tidak dihitung ke rapor)
                  </span>
                </div>
                {(
                  [
                    ['merdekaSlm', 'Sumatif Lingkup Materi (SLM)', 'bg-teal-600'],
                    ['merdekaSts', 'Sumatif Tengah Semester (STS)', 'bg-sky-600'],
                    ['merdekaSas', 'Sumatif Akhir Semester (SAS)', 'bg-emerald-600'],
                  ] as const
                ).map(([key, label, dotCls]) => (
                  <div key={key} className="flex items-center justify-between gap-4">
                    <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-sm ${dotCls} shrink-0`} />
                      {label}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={wDraft[key]}
                        onChange={(e) =>
                          setWDraft((prev) => ({
                            ...prev,
                            [key]: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-24 px-3 py-1.5 text-right font-mono tabular-nums text-sm border border-slate-300 rounded-lg"
                      />
                      <span className="text-sm text-slate-500 w-4">%</span>
                    </div>
                  </div>
                ))}
              </>
            )}

            {curriculum === 'k13' && (
              <>
                {(
                  [
                    ['k13Ph', 'Penilaian Harian / UH (KI-3)', 'bg-teal-600'],
                    ['k13Pts', 'Penilaian Tengah Semester / PTS (KI-3)', 'bg-sky-600'],
                    ['k13Pas', 'Penilaian Akhir Semester / PAS (KI-3)', 'bg-emerald-600'],
                  ] as const
                ).map(([key, label, dotCls]) => (
                  <div key={key} className="flex items-center justify-between gap-4">
                    <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-sm ${dotCls} shrink-0`} />
                      {label}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={wDraft[key]}
                        onChange={(e) =>
                          setWDraft((prev) => ({
                            ...prev,
                            [key]: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-24 px-3 py-1.5 text-right font-mono tabular-nums text-sm border border-slate-300 rounded-lg"
                      />
                      <span className="text-sm text-slate-500 w-4">%</span>
                    </div>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-100">
                  <span className="text-sm text-slate-500">
                    Keterampilan / Praktik / Proyek (KI-4)
                  </span>
                  <span className="text-xs font-mono text-slate-500">100% terpisah</span>
                </div>
              </>
            )}

            {curriculum === 'umum' &&
              (
                [
                  ['formatif', terms.formatifLabel, 'bg-teal-600'],
                  ['tugas', terms.tugasLabel, 'bg-sky-600'],
                  ['sts', terms.midExamLabel, 'bg-amber-500'],
                  ['sas', terms.finalExamLabel, 'bg-emerald-600'],
                ] as const
              ).map(([key, label, dotCls]) => (
                <div key={key} className="flex items-center justify-between gap-4">
                  <label className="text-sm font-medium text-slate-700 flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-sm ${dotCls} shrink-0`} />
                    {label}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={wDraft[key]}
                      onChange={(e) =>
                        setWDraft((prev) => ({
                          ...prev,
                          [key]: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-24 px-3 py-1.5 text-right font-mono tabular-nums text-sm border border-slate-300 rounded-lg"
                    />
                    <span className="text-sm text-slate-500 w-4">%</span>
                  </div>
                </div>
              ))}
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setWDraft({ ...DEFAULT_WEIGHTS } as Required<typeof DEFAULT_WEIGHTS>)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 underline"
            >
              Reset ke bobot standar
            </button>
            <button
              type="submit"
              disabled={activeWeightSum !== 100}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              Simpan Bobot
            </button>
          </div>
        </form>
      )}

      {/* TAB: REMEDIAL & PENGAYAAN */}
      {tab === 'remedial' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60">
              <h2 className="text-base font-semibold text-slate-900">
                {curriculum === 'merdeka'
                  ? 'Daftar Pendampingan & Pengayaan'
                  : 'Daftar Otomatis Remedial & Pengayaan'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {curriculum === 'merdeka'
                  ? `Perlu penguatan: < ${selectedClass?.targetScore ?? 75} · Pengayaan: ≥ 90`
                  : `Remedial: < ${selectedClass?.targetScore ?? 75} · Pengayaan: ≥ 90`}
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {classStudents.length === 0 ? (
                <p className="p-8 text-sm text-slate-500 text-center">Belum ada data siswa.</p>
              ) : classStats.actionCount === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-slate-800">
                    {classStats.scoredStudents === 0
                      ? 'Belum ada nilai yang dihitung.'
                      : 'Semua siswa sudah mencapai target ketuntasan.'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {classStats.scoredStudents === 0
                      ? 'Input nilai terlebih dahulu agar daftar otomatis muncul.'
                      : 'Tidak ada siswa yang memerlukan remedial atau pengayaan saat ini.'}
                  </p>
                </div>
              ) : (
                classStudents.map((st) => {
                  const r = getStudentResult(st.id, st.name);
                  if (!r.needsSupport && !r.readyForEnrichment) return null;
                  const displayScore = r.finalScore ?? r.skillScore ?? 0;
                  return (
                    <div
                      key={st.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900">{st.name}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {curriculum === 'k13' ? 'KI-3' : 'Nilai'}{' '}
                          <span className="font-mono tabular-nums font-semibold text-slate-800">
                            {displayScore}
                          </span>
                          {curriculum === 'k13' && r.skillScore !== null && (
                            <>
                              {' '}
                              · KI-4 <span className="font-mono tabular-nums">{r.skillScore}</span>
                            </>
                          )}{' '}
                          ·{' '}
                          <span
                            className={
                              r.needsSupport
                                ? 'text-rose-700 font-medium'
                                : 'text-emerald-700 font-medium'
                            }
                          >
                            {r.needsSupport
                              ? curriculum === 'merdeka'
                                ? 'Perlu Pendampingan'
                                : 'Perlu Remedial'
                              : 'Layak Pengayaan'}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          openRemForm(st.id, r.needsSupport ? 'Remedial' : 'Pengayaan', displayScore)
                        }
                        className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 rounded-lg hover:bg-teal-100 whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Catat Tindak Lanjut
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60">
              <h2 className="text-base font-semibold text-slate-900">
                Riwayat Tindak Lanjut ({classRemedialLogs.length})
              </h2>
            </div>
            {classRemedialLogs.length === 0 ? (
              <p className="p-8 text-sm text-slate-500 text-center">
                Belum ada log tindak lanjut tercatat.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {classRemedialLogs.map((r) => {
                  const st = workspace.students.find((x) => x.id === r.studentId);
                  return (
                    <div key={r.id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900">
                          {st?.name || '-'} ·{' '}
                          <span
                            className={
                              r.type === 'Remedial' ? 'text-amber-700' : 'text-emerald-700'
                            }
                          >
                            {r.type}
                          </span>
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">{r.activity}</p>
                        {r.notes && (
                          <p className="text-xs text-slate-500 mt-0.5">{r.notes}</p>
                        )}
                        <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                          {r.date} · {r.initialScore} → {r.finalScore}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            open: true,
                            title: `Hapus riwayat ${r.type}?`,
                            description: `Catatan tindak lanjut untuk ${st?.name || 'siswa ini'} tanggal ${r.date} akan dihapus.`,
                            onConfirm: () => {
                              onUpdateWorkspace({
                                ...workspace,
                                remedialLogs: workspace.remedialLogs.filter((x) => x.id !== r.id),
                              });
                              onNotify('Catatan tindak lanjut dihapus.');
                            },
                          })
                        }
                        className="p-1.5 text-slate-400 hover:text-rose-700 rounded-lg hover:bg-rose-50 shrink-0"
                        aria-label={`Hapus riwayat ${st?.name || ''}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: ANALISIS BUTIR SOAL */}
      {tab === 'analisis' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {classAnalyses.length > 0 && (
                <>
                  <select
                    value={activeIa?.id || ''}
                    onChange={(e) => setSelectedIaId(e.target.value)}
                    aria-label="Pilih analisis butir soal"
                    className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    {classAnalyses.map((ia) => (
                      <option key={ia.id} value={ia.id}>
                        {ia.title} ({ia.questionCount} soal)
                      </option>
                    ))}
                  </select>
                  {activeIa && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          open: true,
                          title: `Hapus analisis "${activeIa.title}"?`,
                          description:
                            'Seluruh isian jawaban siswa pada analisis butir soal ini akan dihapus.',
                          onConfirm: () => {
                            onUpdateWorkspace({
                              ...workspace,
                              itemAnalyses: workspace.itemAnalyses.filter(
                                (a) => a.id !== activeIa.id
                              ),
                            });
                            setSelectedIaId('');
                            onNotify('Analisis butir soal dihapus.');
                          },
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-xl"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus
                    </button>
                  )}
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIaModal(true)}
              disabled={!resolvedClassId || classStudents.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Buat Analisis Soal
            </button>
          </div>

          {!activeIa || !iaStats ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center mx-auto">
                <BarChart3 className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800">
                Belum ada analisis butir soal untuk kelas ini.
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Buat instrumen evaluasi untuk menghitung Tingkat Kesukaran, Daya Pembeda, dan Ketuntasan Klasikal otomatis.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3 sm:gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-slate-500 text-xs block">Ketuntasan Klasikal</span>
                  <span
                    className={`font-mono tabular-nums font-semibold text-xl mt-0.5 block ${
                      iaStats.klasikalPct >= 75 ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {iaStats.klasikalPct}%
                  </span>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-slate-500 text-xs block">Mencapai Target</span>
                  <span className="font-mono tabular-nums font-semibold text-xl text-teal-800 mt-0.5 block">
                    {iaStats.passedCount} / {classStudents.length}
                  </span>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-slate-500 text-xs block">
                    Batas {terms.masteryLabel}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-xl text-slate-900 mt-0.5 block">
                    {activeIa.kkm}
                  </span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/60 text-xs text-slate-500">
                  Ketuk angka <span className="font-mono font-semibold text-teal-800">1</span> (Benar) atau{' '}
                  <span className="font-mono font-semibold text-rose-700">0</span> (Salah) untuk memperbarui jawaban siswa · geser tabel ke kanan bila soal banyak.
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5 sticky left-0 bg-slate-50 z-10 min-w-[155px] border-r border-slate-200">
                          Nama Siswa
                        </th>
                        {Array.from({ length: activeIa.questionCount }, (_, i) => (
                          <th key={i} className="px-2 py-2.5 text-center font-mono min-w-[44px]">
                            S{i + 1}
                          </th>
                        ))}
                        <th className="px-4 py-2.5 text-right border-l border-slate-200 whitespace-nowrap">
                          Skor (%)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {classStudents.map((st) => {
                        const row = iaStats.scores.find((x) => x.id === st.id)!;
                        return (
                          <tr key={st.id} className="hover:bg-slate-50/50">
                            <td className="px-4 py-2 sticky left-0 bg-white z-10 font-medium text-slate-900 border-r border-slate-100">
                              {st.name}
                            </td>
                            {row.arr.map((val, qi) => (
                              <td key={qi} className="px-1 py-1 text-center">
                                <button
                                  type="button"
                                  onClick={() => toggleIaCell(st.id, qi)}
                                  aria-label={`Soal ${qi + 1} ${st.name}: ${val === 1 ? 'Benar' : 'Salah'}`}
                                  className={`w-9 h-9 sm:w-8 sm:h-8 rounded-lg font-mono text-sm font-semibold transition-colors ${
                                    val === 1
                                      ? 'bg-teal-50 text-teal-800 hover:bg-teal-100'
                                      : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                                  }`}
                                >
                                  {val}
                                </button>
                              </td>
                            ))}
                            <td
                              className={`px-4 py-2 text-right font-mono tabular-nums font-semibold border-l border-slate-100 ${
                                row.pct >= activeIa.kkm ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {row.pct}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="bg-slate-50 font-medium border-t border-slate-200">
                        <td className="px-4 py-2.5 sticky left-0 bg-slate-50 z-10 text-slate-700 border-r border-slate-200">
                          Tingkat Kesukaran (TK)
                        </td>
                        {iaStats.perQuestion.map((q) => (
                          <td key={q.num} className="px-1 py-2 text-center font-mono tabular-nums">
                            <div>{q.tk}</div>
                            <div
                              className={`text-[10px] font-sans font-medium ${
                                q.tkLabel === 'Sukar'
                                  ? 'text-amber-700'
                                  : q.tkLabel === 'Mudah'
                                  ? 'text-emerald-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {q.tkLabel}
                            </div>
                          </td>
                        ))}
                        <td />
                      </tr>
                      <tr className="bg-slate-50 font-medium">
                        <td className="px-4 py-2.5 sticky left-0 bg-slate-50 z-10 text-slate-700 border-r border-slate-200">
                          Daya Pembeda (DP)
                        </td>
                        {iaStats.perQuestion.map((q) => (
                          <td key={q.num} className="px-1 py-2 text-center font-mono tabular-nums">
                            <div>{q.dp}</div>
                            <div
                              className={`text-[10px] font-sans font-medium ${
                                q.dpLabel === 'Perlu Revisi'
                                  ? 'text-rose-700'
                                  : q.dpLabel === 'Baik'
                                  ? 'text-emerald-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {q.dpLabel}
                            </div>
                          </td>
                        ))}
                        <td />
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL: ADD / EDIT COLUMN */}
      <Modal
        open={colModal}
        onClose={() => {
          setColModal(false);
          setEditingColumn(null);
        }}
        title={editingColumn ? 'Edit Kolom Penilaian' : 'Tambah Kolom Penilaian'}
        subtitle={editingColumn ? 'Skor siswa yang sudah diinput tetap tersimpan aman.' : undefined}
        maxWidth="max-w-md"
      >
        <form onSubmit={saveColumn} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Jenis Asesmen / Komponen</label>
            <select
              value={colCategory}
              onChange={(e) => setColCategory(e.target.value as GradeCategory)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {categoryOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Judul Penilaian / Lingkup Materi</label>
            <input
              type="text"
              required
              value={colTitle}
              onChange={(e) => setColTitle(e.target.value)}
              placeholder={
                curriculum === 'merdeka'
                  ? 'Mis. Bilangan Bulat / Teks Deskripsi'
                  : curriculum === 'k13'
                  ? 'Mis. PH 1 / Praktik Lab'
                  : 'Mis. Kuis 1 / Tugas Proyek'
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              {terms.codeLabel} Terkait (Opsional — untuk deskripsi rapor otomatis)
            </label>
            <input
              type="text"
              list="objective-codes-list"
              value={colObjectiveCode}
              onChange={(e) => setColObjectiveCode(e.target.value)}
              placeholder={terms.codePlaceholder}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
            {periodObjectives.length > 0 && (
              <datalist id="objective-codes-list">
                {periodObjectives.map((o) => (
                  <option key={o.id} value={o.code}>{o.topic}</option>
                ))}
              </datalist>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Tanggal</label>
            <input type="date" value={colDate} onChange={(e) => setColDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setColModal(false);
                setEditingColumn(null);
              }}
              className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800">
              {editingColumn ? 'Simpan Perubahan' : 'Tambah'}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: REMEDIAL */}
      <Modal open={remModal} onClose={() => setRemModal(false)} title={`Catat ${remType}`} maxWidth="max-w-md">
        <form onSubmit={saveRemLog} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Bentuk Kegiatan</label>
            <input type="text" required value={remActivity} onChange={(e) => setRemActivity(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Nilai Awal</label>
              <input type="number" value={remInit} onChange={(e) => setRemInit(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Nilai Akhir</label>
              <input type="number" value={remFinal} onChange={(e) => setRemFinal(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Catatan</label>
            <textarea rows={2} value={remNotes} onChange={(e) => setRemNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setRemModal(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">Batal</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800">Simpan</button>
          </div>
        </form>
      </Modal>

      {/* MODAL: ITEM ANALYSIS */}
      <Modal open={iaModal} onClose={() => setIaModal(false)} title="Buat Analisis Butir Soal" maxWidth="max-w-md">
        <form onSubmit={createItemAnalysis} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Judul Evaluasi</label>
            <input type="text" required value={iaTitle} onChange={(e) => setIaTitle(e.target.value)} placeholder="Mis. Sumatif Lingkup Materi 1" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Jumlah Soal</label>
              <input type="number" min={2} max={20} value={iaCount} onChange={(e) => setIaCount(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Batas {terms.masteryLabel}</label>
              <input type="number" min={0} max={100} value={iaKkm} onChange={(e) => setIaKkm(Number(e.target.value))} className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setIaModal(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">Batal</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800">Buat</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmState.open}
        onClose={() => setConfirmState((s) => ({ ...s, open: false }))}
        onConfirm={confirmState.onConfirm}
        title={confirmState.title}
        description={confirmState.description}
      />
    </div>
  );
}
