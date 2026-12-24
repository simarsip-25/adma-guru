import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  Cloud,
  Download,
  FileSpreadsheet,
  FileText,
  HardDrive,
  MessageSquareText,
  Printer,
  RotateCcw,
  Upload,
  UserCheck,
} from 'lucide-react';
import { TeacherProfile, TeacherWorkspaceData } from '../../types';
import { CURRICULUM_TERMS } from '../../lib/curriculum';
import { calculateStudentGrades, DEFAULT_WEIGHTS } from '../../lib/grading';
import { isApiMode } from '../../lib/api';
import { createEmptyWorkspace } from '../../lib/storage';
import {
  downloadJson,
  downloadXlsx,
  formatIndonesianDate,
  formatIndonesianDateLong,
  getTodayISO,
  isSafeLogoDataUrl,
} from '../../lib/utils';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface ReportsViewProps {
  teacher: TeacherProfile;
  workspace: TeacherWorkspaceData;
  activePeriodId: string;
  onUpdateWorkspace: (next: TeacherWorkspaceData) => void;
  onNotify: (msg: string) => void;
}

type ReportType = 'absensi' | 'nilai' | 'jurnal' | 'perangkat' | 'catatan';

function avgOf(values: (number | null | undefined)[]): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
  if (valid.length === 0) return null;
  return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
}

export function ReportsView({
  teacher,
  workspace,
  activePeriodId,
  onUpdateWorkspace,
  onNotify,
}: ReportsViewProps) {
  const curriculum = teacher.curriculum;
  const terms = CURRICULUM_TERMS[curriculum];
  const apiEnabled = isApiMode();
  const activePeriod = workspace.periods.find((p) => p.id === activePeriodId);

  const [reportType, setReportType] = useState<ReportType>('nilai');
  const [signatureDate, setSignatureDate] = useState(getTodayISO());
  const [resetOpen, setResetOpen] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    workspace: TeacherWorkspaceData;
  } | null>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const periodClassrooms = useMemo(
    () => workspace.classrooms.filter((c) => c.periodId === activePeriodId),
    [workspace.classrooms, activePeriodId]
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

  const weights = workspace.weightsByPeriod[activePeriodId] ?? DEFAULT_WEIGHTS;

  const gradeRows = useMemo(() => {
    const cols = workspace.assessmentColumns.filter(
      (c) => c.periodId === activePeriodId && c.classroomId === resolvedClassId
    );
    const target = selectedClass?.targetScore ?? 75;
    return classStudents.map((st, idx) => {
      const r = calculateStudentGrades({
        curriculum,
        studentId: st.id,
        studentName: st.name,
        subject: teacher.subject,
        target,
        columns: cols,
        scores: workspace.gradeScores,
        weights,
      });
      return { no: idx + 1, student: st, res: r };
    });
  }, [
    workspace.assessmentColumns,
    workspace.gradeScores,
    activePeriodId,
    resolvedClassId,
    classStudents,
    weights,
    selectedClass,
    curriculum,
    teacher.subject,
  ]);

  const gradeAverages = useMemo(() => {
    return {
      slm: avgOf(gradeRows.map((r) => r.res.slmAvg)),
      formatif: avgOf(gradeRows.map((r) => r.res.formatifAvg)),
      tugas: avgOf(gradeRows.map((r) => r.res.tugasAvg)),
      sts: avgOf(gradeRows.map((r) => r.res.stsAvg)),
      sas: avgOf(gradeRows.map((r) => r.res.sasAvg)),
      final: avgOf(gradeRows.map((r) => r.res.finalScore)),
      skill: avgOf(gradeRows.map((r) => r.res.skillScore)),
    };
  }, [gradeRows]);

  const attendanceRows = useMemo(() => {
    const recs = workspace.attendance.filter(
      (a) => a.periodId === activePeriodId && a.classroomId === resolvedClassId
    );
    return classStudents.map((st, idx) => {
      let h = 0,
        s = 0,
        i = 0,
        a = 0;
      recs.forEach((r) => {
        const stt = r.entries[st.id];
        if (stt === 'H') h++;
        if (stt === 'S') s++;
        if (stt === 'I') i++;
        if (stt === 'A') a++;
      });
      const total = h + s + i + a;
      const pct = total > 0 ? Math.round((h / total) * 100) : 0;
      return { no: idx + 1, student: st, h, s, i, a, total, pct };
    });
  }, [workspace.attendance, activePeriodId, resolvedClassId, classStudents]);

  const attendanceTotals = useMemo(() => {
    const h = attendanceRows.reduce((acc, r) => acc + r.h, 0);
    const s = attendanceRows.reduce((acc, r) => acc + r.s, 0);
    const i = attendanceRows.reduce((acc, r) => acc + r.i, 0);
    const a = attendanceRows.reduce((acc, r) => acc + r.a, 0);
    const total = h + s + i + a;
    const pct = total > 0 ? Math.round((h / total) * 100) : null;
    return { h, s, i, a, total, pct };
  }, [attendanceRows]);

  const journalRows = useMemo(
    () =>
      workspace.journals
        .filter(
          (j) =>
            j.periodId === activePeriodId &&
            (!resolvedClassId || j.classroomId === resolvedClassId)
        )
        .sort((a, b) => a.date.localeCompare(b.date)),
    [workspace.journals, activePeriodId, resolvedClassId]
  );

  const objectiveRows = useMemo(
    () =>
      workspace.objectives
        .filter((o) => o.periodId === activePeriodId)
        .sort((a, b) => a.order - b.order),
    [workspace.objectives, activePeriodId]
  );

  const totalObjectiveJp = useMemo(
    () => objectiveRows.reduce((acc, o) => acc + (Number(o.allocationJp) || 0), 0),
    [objectiveRows]
  );

  const noteRows = useMemo(
    () =>
      workspace.studentNotes
        .filter(
          (n) =>
            n.periodId === activePeriodId &&
            (!resolvedClassId || n.classroomId === resolvedClassId)
        )
        .sort((a, b) => a.date.localeCompare(b.date)),
    [workspace.studentNotes, activePeriodId, resolvedClassId]
  );

  const handleExportCsv = async () => {
    const clsName = selectedClass?.name || 'semua';
    try {
      if (reportType === 'nilai') {
        if (curriculum === 'merdeka') {
          await downloadXlsx(
            `leger-nilai-merdeka-${clsName}`,
            [
              'No',
              'NIS',
              'Nama Siswa',
              'Sumatif LM',
              'STS',
              'SAS',
              'Nilai Rapor',
              'Interval KKTP',
              'Deskripsi Capaian Kompetensi',
            ],
            gradeRows.map(({ no, student, res }) => [
              no,
              student.nis,
              student.name,
              res.slmAvg ?? '',
              res.stsAvg ?? '',
              res.sasAvg ?? '',
              res.finalScore ?? '',
              res.statusLabel,
              res.description,
            ]),
            `Leger ${clsName}`
          );
        } else if (curriculum === 'k13') {
          await downloadXlsx(
            `leger-nilai-k13-${clsName}`,
            [
              'No',
              'NIS',
              'Nama Siswa',
              'PH (KI-3)',
              'PTS',
              'PAS',
              'Nilai KI-3',
              'Predikat KI-3',
              'Deskripsi KI-3',
              'Nilai KI-4',
              'Predikat KI-4',
              'Deskripsi KI-4',
            ],
            gradeRows.map(({ no, student, res }) => [
              no,
              student.nis,
              student.name,
              res.formatifAvg ?? '',
              res.stsAvg ?? '',
              res.sasAvg ?? '',
              res.finalScore ?? '',
              res.statusLabel,
              res.description,
              res.skillScore ?? '',
              res.skillStatusLabel,
              res.skillDescription,
            ]),
            `Leger ${clsName}`
          );
        } else {
          await downloadXlsx(
            `leger-nilai-${clsName}`,
            [
              'No',
              'NIS',
              'Nama Siswa',
              terms.formatifLabel,
              terms.tugasLabel,
              terms.midExamLabel,
              terms.finalExamLabel,
              'Nilai Akhir',
              'Status',
              terms.finalReportNote,
            ],
            gradeRows.map(({ no, student, res }) => [
              no,
              student.nis,
              student.name,
              res.formatifAvg ?? '',
              res.tugasAvg ?? '',
              res.stsAvg ?? '',
              res.sasAvg ?? '',
              res.finalScore ?? '',
              res.statusLabel,
              res.description,
            ]),
            `Leger ${clsName}`
          );
        }
      } else if (reportType === 'absensi') {
        await downloadXlsx(
          `rekap-absensi-${clsName}`,
          ['No', 'NIS', 'Nama Siswa', 'Hadir', 'Sakit', 'Izin', 'Alpa', 'Total Pertemuan', 'Persentase (%)'],
          attendanceRows.map((r) => [
            r.no,
            r.student.nis,
            r.student.name,
            r.h,
            r.s,
            r.i,
            r.a,
            r.total,
            r.pct,
          ]),
          `Absensi ${clsName}`
        );
      } else if (reportType === 'jurnal') {
        await downloadXlsx(
          `rekap-jurnal-${clsName}`,
          ['Tanggal', 'Jam Ke-', 'Kelas', terms.codeLabel, 'Materi', 'H/S/I/A', 'Kendala', 'Status'],
          journalRows.map((j) => [
            j.date,
            j.lessonPeriod,
            periodClassrooms.find((c) => c.id === j.classroomId)?.name || '',
            j.objectiveCode,
            j.material,
            `${j.presentCount}/${j.sickCount}/${j.permitCount}/${j.absentCount}`,
            j.obstacles,
            j.status,
          ]),
          'Jurnal Mengajar'
        );
      } else if (reportType === 'perangkat') {
        await downloadXlsx(
          `ringkasan-perangkat`,
          ['Urut', terms.codeLabel, terms.elementLabel, terms.levelLabel, 'Materi', 'Alokasi JP', 'Deskripsi'],
          objectiveRows.map((o) => [
            o.order,
            o.code,
            o.element,
            o.level,
            o.topic,
            o.allocationJp,
            o.description,
          ]),
          'Perangkat Ajar'
        );
      } else {
        await downloadXlsx(
          `catatan-sikap-${clsName}`,
          ['Tanggal', 'Siswa', 'Kategori', 'Deskripsi', 'Tindak Lanjut', 'Status'],
          noteRows.map((n) => [
            n.date,
            workspace.students.find((s) => s.id === n.studentId)?.name || '',
            n.category,
            n.description,
            n.followUp,
            n.status,
          ]),
          'Catatan Sikap'
        );
      }
      onNotify('File Excel (.xlsx) berhasil diunduh.');
    } catch {
      onNotify('Gagal membuat file Excel. Coba lagi.');
    }
  };

  const handleBackupJson = () => {
    downloadJson(`backup-admaguru-${getTodayISO()}.json`, {
      exportedAt: new Date().toISOString(),
      teacherEmail: teacher.email,
      schoolName: teacher.schoolName,
      curriculum: teacher.curriculum,
      workspace,
    });
    onNotify('Backup data JSON berhasil diunduh.');
  };

  const handleSelectRestoreJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const nextWs = parsed.workspace || parsed;
        if (!Array.isArray(nextWs.periods) || !Array.isArray(nextWs.classrooms)) {
          onNotify('Format file backup tidak sesuai.');
          return;
        }
        setPendingRestore({ fileName: file.name, workspace: nextWs as TeacherWorkspaceData });
      } catch {
        onNotify('Gagal membaca file JSON.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const reportTitles: Record<ReportType, string> = {
    nilai:
      curriculum === 'merdeka'
        ? 'Leger Nilai Sumatif & Capaian Kompetensi'
        : curriculum === 'k13'
        ? 'Leger Nilai KI-3 (Pengetahuan) & KI-4 (Keterampilan)'
        : 'Leger Nilai & Capaian Siswa',
    absensi: 'Rekapitulasi Kehadiran Siswa',
    jurnal: 'Laporan Jurnal Mengajar Guru',
    perangkat: `Ringkasan ${terms.objectiveTabLabel} & Prota`,
    catatan: 'Laporan Catatan Sikap & Kejadian Khusus',
  };

  return (
    <div className="space-y-6">
      <div className="no-print space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Laporan &amp; Cetak Dokumen</h1>
            <p className="text-sm text-slate-500 mt-1">
              Siap cetak PDF untuk arsip Wakil Kurikulum, Kepala Sekolah, maupun supervisi guru.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Export Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800 whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Cetak / Simpan PDF
            </button>
          </div>
        </div>

        {/* Interactive 4-column summary strip for active class/period */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => setReportType('nilai')}
            className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
              reportType === 'nilai'
                ? 'border-teal-400 shadow-sm'
                : 'border-slate-200 hover:border-teal-200'
            }`}
          >
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Rata-rata Nilai</p>
              <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
                {gradeAverages.final !== null ? gradeAverages.final : '-'}
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
                {classStudents.length} siswa · {selectedClass?.name || '-'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setReportType('absensi')}
            className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
              reportType === 'absensi'
                ? 'border-emerald-400 shadow-sm'
                : 'border-slate-200 hover:border-emerald-200'
            }`}
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Kehadiran Kelas</p>
              <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
                {attendanceTotals.pct !== null ? `${attendanceTotals.pct}%` : '-'}
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
                H {attendanceTotals.h} · A {attendanceTotals.a}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setReportType('jurnal')}
            className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
              reportType === 'jurnal'
                ? 'border-sky-400 shadow-sm'
                : 'border-slate-200 hover:border-sky-200'
            }`}
          >
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <BookOpenCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Jurnal Kelas</p>
              <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
                {journalRows.length}
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
                {objectiveRows.length} {terms.codeLabel} · {totalObjectiveJp} JP
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setReportType('catatan')}
            className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
              reportType === 'catatan'
                ? 'border-amber-400 shadow-sm'
                : 'border-slate-200 hover:border-amber-200'
            }`}
          >
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <MessageSquareText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Catatan Sikap</p>
              <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
                {noteRows.length}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {noteRows.filter((n) => n.status === 'Dipantau').length} masih dipantau
              </p>
            </div>
          </button>
        </div>

        {/* Report type tabs & controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="overflow-x-auto pb-0.5">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
              {(
                [
                  ['nilai', 'Leger Nilai'],
                  ['absensi', 'Rekap Absensi'],
                  ['jurnal', 'Jurnal Mengajar'],
                  ['perangkat', 'Perangkat Ajar'],
                  ['catatan', 'Catatan Sikap'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setReportType(k)}
                  className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    reportType === k
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {reportType !== 'perangkat' && (
              <select
                value={resolvedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                aria-label="Pilih kelas laporan"
                className="px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              >
                {periodClassrooms.length === 0 && <option value="">Belum ada kelas</option>}
                {periodClassrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    Kelas {c.name}
                  </option>
                ))}
              </select>
            )}
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 bg-white border border-slate-300 rounded-xl px-3 py-1.5">
              <span className="whitespace-nowrap">Tgl. TTD:</span>
              <input
                type="date"
                value={signatureDate}
                onChange={(e) => setSignatureDate(e.target.value || getTodayISO())}
                className="font-mono text-xs text-slate-800 focus:outline-none bg-transparent"
              />
            </label>
          </div>
        </div>
      </div>

      {/* MOBILE PREVIEW CARDS (screen-only on phones; hidden in print so PDF prints clean A4 table) */}
      <div className="md:hidden no-print bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 truncate">
              {reportTitles[reportType]}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pratinjau ringkas HP · versi cetak PDF otomatis memakai format tabel A4 resmi.
            </p>
          </div>
          <FileText className="w-4 h-4 text-teal-700 shrink-0" />
        </div>

        <div className="divide-y divide-slate-100">
          {reportType === 'nilai' &&
            (gradeRows.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">Belum ada data nilai.</p>
            ) : (
              <>
                {gradeRows.map(({ no, student, res }) => (
                  <div key={student.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">
                          <span className="font-mono tabular-nums text-xs text-slate-400 font-normal mr-1.5">
                            {no}.
                          </span>
                          {student.name}
                        </p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          NIS {student.nis || '-'}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-base font-mono tabular-nums font-semibold text-slate-900">
                          {res.finalScore ?? '-'}
                        </p>
                        <p
                          className={`text-[11px] font-medium ${
                            res.needsSupport ? 'text-rose-700' : 'text-teal-700'
                          }`}
                        >
                          {res.statusLabel}
                        </p>
                      </div>
                    </div>
                    {curriculum === 'merdeka' ? (
                      <p className="text-xs font-mono tabular-nums text-slate-600">
                        SLM {res.slmAvg ?? '-'} · STS {res.stsAvg ?? '-'} · SAS {res.sasAvg ?? '-'}
                      </p>
                    ) : curriculum === 'k13' ? (
                      <p className="text-xs font-mono tabular-nums text-slate-600">
                        KI-3: {res.finalScore ?? '-'} ({res.predicate}) · KI-4: {res.skillScore ?? '-'} ({res.skillPredicate})
                      </p>
                    ) : (
                      <p className="text-xs font-mono tabular-nums text-slate-600">
                        {terms.formatifLabel}: {res.formatifAvg ?? '-'} · {terms.tugasLabel}:{' '}
                        {res.tugasAvg ?? '-'} · {terms.midExamLabel}: {res.stsAvg ?? '-'} ·{' '}
                        {terms.finalExamLabel}: {res.sasAvg ?? '-'}
                      </p>
                    )}
                    {res.description && res.description !== '-' && (
                      <p className="text-xs text-slate-600 leading-relaxed">{res.description}</p>
                    )}
                  </div>
                ))}
                <div className="px-4 py-3 bg-slate-50 flex items-center justify-between text-xs font-semibold text-slate-800">
                  <span>Rata-rata Kelas</span>
                  <span className="font-mono tabular-nums">
                    {gradeAverages.final !== null ? gradeAverages.final : '-'}
                  </span>
                </div>
              </>
            ))}

          {reportType === 'absensi' &&
            (attendanceRows.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">Belum ada data kehadiran.</p>
            ) : (
              <>
                {attendanceRows.map((r) => (
                  <div key={r.student.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        <span className="font-mono tabular-nums text-xs text-slate-400 font-normal mr-1.5">
                          {r.no}.
                        </span>
                        {r.student.name}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                        H {r.h} · S {r.s} · I {r.i} · A {r.a}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-mono tabular-nums font-semibold shrink-0 ${
                        r.total > 0 && r.pct < 80 ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {r.total > 0 ? `${r.pct}%` : '-'}
                    </span>
                  </div>
                ))}
                <div className="px-4 py-3 bg-slate-50 flex items-center justify-between text-xs font-semibold text-slate-800">
                  <span>Rata-rata Kelas</span>
                  <span className="font-mono tabular-nums">
                    {attendanceTotals.pct !== null ? `${attendanceTotals.pct}%` : '-'}
                  </span>
                </div>
              </>
            ))}

          {reportType === 'jurnal' &&
            (journalRows.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">Belum ada jurnal mengajar.</p>
            ) : (
              journalRows.map((j) => (
                <div key={j.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-mono tabular-nums">
                      {formatIndonesianDate(j.date)} · Jam ke-{j.lessonPeriod}
                    </span>
                    <span className="font-semibold text-slate-700">{j.status}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-900">{j.material}</p>
                  <p className="text-xs font-mono tabular-nums text-slate-500">
                    H/S/I/A: {j.presentCount}/{j.sickCount}/{j.permitCount}/{j.absentCount}
                    {j.objectiveCode && ` · ${j.objectiveCode}`}
                  </p>
                </div>
              ))
            ))}

          {reportType === 'perangkat' &&
            (objectiveRows.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">Belum ada perangkat ajar.</p>
            ) : (
              <>
                {objectiveRows.map((o, idx) => (
                  <div key={o.id} className="p-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-semibold text-teal-800">
                        {idx + 1}. {o.code}
                      </p>
                      <p className="text-sm font-medium text-slate-900 mt-0.5">{o.topic}</p>
                      {o.description && (
                        <p className="text-xs text-slate-500 mt-0.5">{o.description}</p>
                      )}
                    </div>
                    <span className="text-xs font-mono tabular-nums font-semibold text-slate-800 shrink-0">
                      {o.allocationJp} JP
                    </span>
                  </div>
                ))}
                <div className="px-4 py-3 bg-slate-50 flex items-center justify-between text-xs font-semibold text-slate-800">
                  <span>Total Alokasi JP</span>
                  <span className="font-mono tabular-nums">{totalObjectiveJp} JP</span>
                </div>
              </>
            ))}

          {reportType === 'catatan' &&
            (noteRows.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">Belum ada catatan sikap.</p>
            ) : (
              noteRows.map((n) => (
                <div key={n.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold text-slate-900">
                      {workspace.students.find((s) => s.id === n.studentId)?.name || '-'}
                    </span>
                    <span className="font-medium text-slate-700">{n.status}</span>
                  </div>
                  <p className="text-xs text-slate-500">
                    {formatIndonesianDate(n.date)} · {n.category}
                  </p>
                  <p className="text-sm text-slate-800">{n.description}</p>
                </div>
              ))
            ))}
        </div>
      </div>

      {/* Printable Official A4 Report Surface (hidden on small screen only; always visible on md+ and when printing) */}
      <article className="print-surface hidden md:block bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-6">
        <header className="border-b-2 border-slate-900 pb-4">
          <div className="flex items-center justify-center gap-4">
            {teacher.schoolLogoUrl && isSafeLogoDataUrl(teacher.schoolLogoUrl) && (
              <img
                src={teacher.schoolLogoUrl}
                alt={`Logo ${teacher.schoolName}`}
                className="w-14 h-14 object-contain shrink-0"
              />
            )}
            <div className="text-center">
              <h2 className="text-xl font-bold tracking-tight text-slate-900 uppercase">
                {teacher.schoolName}
              </h2>
              {teacher.schoolAddress && (
                <p className="text-xs text-slate-600 mt-1">{teacher.schoolAddress}</p>
              )}
            </div>
          </div>
          <h3 className="text-base font-semibold text-slate-900 mt-3 text-center">
            {reportTitles[reportType]}
          </h3>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5 text-xs text-slate-700">
          <div className="flex gap-2">
            <span className="w-32 text-slate-500 shrink-0">Mata Pelajaran</span>
            <span>
              : <strong className="text-slate-900">{teacher.subject}</strong>
            </span>
          </div>
          <div className="flex gap-2">
            <span className="w-32 text-slate-500 shrink-0">Kurikulum</span>
            <span>: {terms.name}</span>
          </div>
          <div className="flex gap-2">
            <span className="w-32 text-slate-500 shrink-0">Guru Pengampu</span>
            <span>: {teacher.name}</span>
          </div>
          <div className="flex gap-2">
            <span className="w-32 text-slate-500 shrink-0">Tahun / Semester</span>
            <span className="font-mono tabular-nums">: {activePeriod?.label || '-'}</span>
          </div>
          {reportType !== 'perangkat' && (
            <>
              <div className="flex gap-2">
                <span className="w-32 text-slate-500 shrink-0">Kelas</span>
                <span>: {selectedClass?.name || '-'}</span>
              </div>
              <div className="flex gap-2">
                <span className="w-32 text-slate-500 shrink-0">Batas {terms.masteryLabel}</span>
                <span className="font-mono tabular-nums">: {selectedClass?.targetScore ?? 75}</span>
              </div>
            </>
          )}
        </div>

        <div className="overflow-x-auto">
          {reportType === 'nilai' && curriculum === 'merdeka' && (
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-50 text-slate-800">
                  <th className="border border-slate-300 px-2 py-2 w-8">No</th>
                  <th className="border border-slate-300 px-2 py-2 text-left">NIS</th>
                  <th className="border border-slate-300 px-2 py-2 text-left">Nama Siswa</th>
                  <th className="border border-slate-300 px-2 py-2">SLM</th>
                  <th className="border border-slate-300 px-2 py-2">STS</th>
                  <th className="border border-slate-300 px-2 py-2">SAS</th>
                  <th className="border border-slate-300 px-2 py-2">Nilai Rapor</th>
                  <th className="border border-slate-300 px-2 py-2">KKTP</th>
                  <th className="border border-slate-300 px-2 py-2 text-left">
                    Deskripsi Capaian Kompetensi
                  </th>
                </tr>
              </thead>
              <tbody>
                {gradeRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="border border-slate-300 p-4 text-center text-slate-500"
                    >
                      Belum ada data nilai sumatif.
                    </td>
                  </tr>
                ) : (
                  gradeRows.map(({ no, student, res }) => (
                    <tr key={student.id}>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {no}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-mono tabular-nums">
                        {student.nis || '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-medium text-slate-900">
                        {student.name}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {res.slmAvg ?? '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {res.stsAvg ?? '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {res.sasAvg ?? '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums font-semibold">
                        {res.finalScore ?? '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center">
                        {res.statusLabel}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-[11px] leading-snug">
                        {res.description}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {gradeRows.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <td colSpan={3} className="border border-slate-300 px-2 py-1.5 text-right">
                      Rata-rata Kelas
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {gradeAverages.slm ?? '-'}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {gradeAverages.sts ?? '-'}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {gradeAverages.sas ?? '-'}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {gradeAverages.final ?? '-'}
                    </td>
                    <td colSpan={2} className="border border-slate-300 px-2 py-1.5" />
                  </tr>
                </tfoot>
              )}
            </table>
          )}

          {reportType === 'nilai' && curriculum === 'k13' && (
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-50 text-slate-800">
                  <th className="border border-slate-300 px-2 py-2 w-8" rowSpan={2}>
                    No
                  </th>
                  <th className="border border-slate-300 px-2 py-2 text-left" rowSpan={2}>
                    Nama Siswa
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-center" colSpan={3}>
                    Pengetahuan (KI-3)
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-center" colSpan={3}>
                    Keterampilan (KI-4)
                  </th>
                </tr>
                <tr className="bg-slate-50 text-slate-700">
                  <th className="border border-slate-300 px-2 py-1">Angka</th>
                  <th className="border border-slate-300 px-2 py-1">Pred.</th>
                  <th className="border border-slate-300 px-2 py-1 text-left">Deskripsi</th>
                  <th className="border border-slate-300 px-2 py-1">Angka</th>
                  <th className="border border-slate-300 px-2 py-1">Pred.</th>
                  <th className="border border-slate-300 px-2 py-1 text-left">Deskripsi</th>
                </tr>
              </thead>
              <tbody>
                {gradeRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="border border-slate-300 p-4 text-center text-slate-500"
                    >
                      Belum ada data nilai.
                    </td>
                  </tr>
                ) : (
                  gradeRows.map(({ no, student, res }) => (
                    <tr key={student.id}>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {no}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-medium text-slate-900">
                        {student.name}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums font-semibold">
                        {res.finalScore ?? '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                        {res.predicate}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-[11px] leading-snug">
                        {res.description}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums font-semibold">
                        {res.skillScore ?? '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-semibold">
                        {res.skillPredicate}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-[11px] leading-snug">
                        {res.skillDescription}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {gradeRows.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <td colSpan={2} className="border border-slate-300 px-2 py-1.5 text-right">
                      Rata-rata Kelas
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {gradeAverages.final ?? '-'}
                    </td>
                    <td colSpan={2} className="border border-slate-300 px-2 py-1.5" />
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {gradeAverages.skill ?? '-'}
                    </td>
                    <td colSpan={2} className="border border-slate-300 px-2 py-1.5" />
                  </tr>
                </tfoot>
              )}
            </table>
          )}

          {reportType === 'nilai' && curriculum === 'umum' && (
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-50 text-slate-800">
                  <th className="border border-slate-300 px-2 py-2 w-8">No</th>
                  <th className="border border-slate-300 px-2 py-2 text-left">NIS</th>
                  <th className="border border-slate-300 px-2 py-2 text-left">Nama Siswa</th>
                  <th className="border border-slate-300 px-2 py-2">{terms.formatifLabel}</th>
                  <th className="border border-slate-300 px-2 py-2">{terms.tugasLabel}</th>
                  <th className="border border-slate-300 px-2 py-2">{terms.midExamLabel}</th>
                  <th className="border border-slate-300 px-2 py-2">{terms.finalExamLabel}</th>
                  <th className="border border-slate-300 px-2 py-2">Akhir</th>
                  <th className="border border-slate-300 px-2 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {gradeRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="border border-slate-300 p-4 text-center text-slate-500"
                    >
                      Belum ada data nilai untuk kelas ini.
                    </td>
                  </tr>
                ) : (
                  gradeRows.map(({ no, student, res }) => (
                    <tr key={student.id}>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {no}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-mono tabular-nums">
                        {student.nis || '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-medium text-slate-900">
                        {student.name}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {res.formatifAvg ?? '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {res.tugasAvg ?? '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {res.stsAvg ?? '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {res.sasAvg ?? '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums font-semibold">
                        {res.finalScore ?? '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center">
                        {res.statusLabel}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {gradeRows.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <td colSpan={3} className="border border-slate-300 px-2 py-1.5 text-right">
                      Rata-rata Kelas
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {gradeAverages.formatif ?? '-'}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {gradeAverages.tugas ?? '-'}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {gradeAverages.sts ?? '-'}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {gradeAverages.sas ?? '-'}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {gradeAverages.final ?? '-'}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5" />
                  </tr>
                </tfoot>
              )}
            </table>
          )}

          {reportType === 'absensi' && (
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-50 text-slate-800">
                  <th className="border border-slate-300 px-2 py-2 w-8">No</th>
                  <th className="border border-slate-300 px-2 py-2 text-left">NIS</th>
                  <th className="border border-slate-300 px-2 py-2 text-left">Nama Siswa</th>
                  <th className="border border-slate-300 px-2 py-2">Hadir</th>
                  <th className="border border-slate-300 px-2 py-2">Sakit</th>
                  <th className="border border-slate-300 px-2 py-2">Izin</th>
                  <th className="border border-slate-300 px-2 py-2">Alpa</th>
                  <th className="border border-slate-300 px-2 py-2">Pertemuan</th>
                  <th className="border border-slate-300 px-2 py-2">Kehadiran</th>
                </tr>
              </thead>
              <tbody>
                {attendanceRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="border border-slate-300 p-4 text-center text-slate-500"
                    >
                      Belum ada data kehadiran.
                    </td>
                  </tr>
                ) : (
                  attendanceRows.map((r) => (
                    <tr key={r.student.id}>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {r.no}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-mono tabular-nums">
                        {r.student.nis || '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-medium text-slate-900">
                        {r.student.name}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {r.h}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {r.s}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {r.i}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {r.a}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {r.total}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums font-semibold">
                        {r.total > 0 ? `${r.pct}%` : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {attendanceRows.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <td colSpan={3} className="border border-slate-300 px-2 py-1.5 text-right">
                      Total / Rata-rata Kelas
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {attendanceTotals.h}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {attendanceTotals.s}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {attendanceTotals.i}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {attendanceTotals.a}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {attendanceTotals.total}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {attendanceTotals.pct !== null ? `${attendanceTotals.pct}%` : '-'}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}

          {reportType === 'jurnal' && (
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-50 text-slate-800">
                  <th className="border border-slate-300 px-2 py-2">Tanggal</th>
                  <th className="border border-slate-300 px-2 py-2">Jam</th>
                  <th className="border border-slate-300 px-2 py-2">{terms.codeLabel}</th>
                  <th className="border border-slate-300 px-2 py-2 text-left">
                    Materi Pembelajaran
                  </th>
                  <th className="border border-slate-300 px-2 py-2">H/S/I/A</th>
                  <th className="border border-slate-300 px-2 py-2 text-left">
                    Kendala / Tindak Lanjut
                  </th>
                  <th className="border border-slate-300 px-2 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {journalRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="border border-slate-300 p-4 text-center text-slate-500"
                    >
                      Belum ada jurnal mengajar.
                    </td>
                  </tr>
                ) : (
                  journalRows.map((j) => (
                    <tr key={j.id}>
                      <td className="border border-slate-300 px-2 py-1.5 font-mono tabular-nums whitespace-nowrap">
                        {formatIndonesianDate(j.date)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">
                        {j.lessonPeriod}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-mono">
                        {j.objectiveCode || '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5">{j.material}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums whitespace-nowrap">
                        {j.presentCount}/{j.sickCount}/{j.permitCount}/{j.absentCount}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5">
                        {[j.obstacles, j.followUp].filter(Boolean).join(' · ') || '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center">{j.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {reportType === 'perangkat' && (
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-50 text-slate-800">
                  <th className="border border-slate-300 px-2 py-2 w-10">No</th>
                  <th className="border border-slate-300 px-2 py-2">{terms.codeLabel}</th>
                  <th className="border border-slate-300 px-2 py-2 text-left">
                    {terms.elementLabel}
                  </th>
                  <th className="border border-slate-300 px-2 py-2 text-left">
                    Materi &amp; Deskripsi
                  </th>
                  <th className="border border-slate-300 px-2 py-2 w-16">JP</th>
                </tr>
              </thead>
              <tbody>
                {objectiveRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="border border-slate-300 p-4 text-center text-slate-500"
                    >
                      Belum ada perangkat ajar.
                    </td>
                  </tr>
                ) : (
                  objectiveRows.map((o, idx) => (
                    <tr key={o.id}>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-mono font-medium">
                        {o.code}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5">{o.element || '-'}</td>
                      <td className="border border-slate-300 px-2 py-1.5">
                        <div className="font-semibold text-slate-900">{o.topic}</div>
                        <div className="text-slate-600 mt-0.5">{o.description}</div>
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                        {o.allocationJp}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {objectiveRows.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <td colSpan={4} className="border border-slate-300 px-2 py-1.5 text-right">
                      Total Alokasi JP
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums">
                      {totalObjectiveJp}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}

          {reportType === 'catatan' && (
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-50 text-slate-800">
                  <th className="border border-slate-300 px-2 py-2">Tanggal</th>
                  <th className="border border-slate-300 px-2 py-2 text-left">Nama Siswa</th>
                  <th className="border border-slate-300 px-2 py-2">Kategori</th>
                  <th className="border border-slate-300 px-2 py-2 text-left">
                    Deskripsi Kejadian
                  </th>
                  <th className="border border-slate-300 px-2 py-2 text-left">Tindak Lanjut</th>
                  <th className="border border-slate-300 px-2 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {noteRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="border border-slate-300 p-4 text-center text-slate-500"
                    >
                      Belum ada catatan sikap.
                    </td>
                  </tr>
                ) : (
                  noteRows.map((n) => (
                    <tr key={n.id}>
                      <td className="border border-slate-300 px-2 py-1.5 font-mono whitespace-nowrap">
                        {formatIndonesianDate(n.date)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-medium">
                        {workspace.students.find((s) => s.id === n.studentId)?.name || '-'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center">
                        {n.category}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5">{n.description}</td>
                      <td className="border border-slate-300 px-2 py-1.5">{n.followUp || '-'}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center">{n.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        <footer className="pt-8 grid grid-cols-2 gap-8 text-xs text-slate-800">
          <div>
            <p>Mengetahui,</p>
            <p>Kepala Sekolah</p>
            <div className="h-16" />
            <p className="font-semibold underline">
              {teacher.principalName || '_________________________'}
            </p>
            <p className="font-mono tabular-nums mt-0.5">NIP. {teacher.principalNip || '-'}</p>
          </div>
          <div className="justify-self-end text-left">
            <p>
              {teacher.city || 'Indonesia'}, {formatIndonesianDateLong(signatureDate)}
            </p>
            <p>Guru Mata Pelajaran</p>
            <div className="h-16" />
            <p className="font-semibold underline">{teacher.name}</p>
            <p className="font-mono tabular-nums mt-0.5">NIP. {teacher.nip || '-'}</p>
          </div>
        </footer>
      </article>

      {/* Backup & Restore Panel */}
      <section className="no-print bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                apiEnabled ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {apiEnabled ? <Cloud className="w-5 h-5" /> : <HardDrive className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Backup &amp; Restore Data Akun
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed max-w-2xl">
                {apiEnabled
                  ? 'Data Anda otomatis tersimpan di server cloud (Cloudflare D1 & R2). Anda tetap bisa mengunduh salinan cadangan JSON kapan saja untuk arsip pribadi atau pemulihan cepat.'
                  : 'Saat ini aplikasi berjalan dengan penyimpanan lokal browser. Unduh file cadangan JSON secara berkala agar data aman atau mudah dipindahkan ke perangkat lain.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleBackupJson}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-xl hover:bg-slate-800"
            >
              <Download className="w-4 h-4" />
              Download Backup JSON
            </button>

            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleSelectRestoreJson}
            />
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
            >
              <Upload className="w-4 h-4" />
              Restore dari JSON
            </button>
          </div>
        </div>

        {/* Separated danger zone for Reset */}
        <div className="px-5 sm:px-6 py-4 bg-rose-50/40 border-t border-rose-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-rose-900">Area Berbahaya</p>
              <p className="text-xs text-rose-700/90 mt-0.5">
                Menghapus seluruh kelas, siswa, perangkat ajar, jurnal, presensi, dan nilai pada akun ini.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setResetOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-white border border-rose-200 rounded-xl hover:bg-rose-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Data Akun
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(pendingRestore)}
        onClose={() => setPendingRestore(null)}
        onConfirm={() => {
          if (!pendingRestore) return;
          onUpdateWorkspace(pendingRestore.workspace);
          onNotify(`Backup "${pendingRestore.fileName}" berhasil dipulihkan.`);
          setPendingRestore(null);
        }}
        title="Pulihkan data dari file backup?"
        description={`File "${pendingRestore?.fileName || ''}" akan menggantikan seluruh data kelas, siswa, perangkat ajar, jurnal, absensi, dan nilai saat ini. Pastikan Anda sudah mengunduh cadangan terbaru bila diperlukan.`}
        confirmLabel="Ya, Pulihkan Data"
        danger={false}
      />

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={() => {
          onUpdateWorkspace(createEmptyWorkspace(activePeriod));
          onNotify('Seluruh data administrasi akun ini telah dikosongkan.');
        }}
        title="Kosongkan seluruh data akun ini?"
        description="Tindakan ini akan menghapus seluruh kelas, siswa, perangkat ajar, jurnal, presensi, dan nilai pada akun ini. Pastikan Anda sudah mengunduh Backup JSON jika masih diperlukan."
        confirmLabel="Ya, Reset Data"
      />
    </div>
  );
}
