import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  FolderPlus,
  GraduationCap,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppRoute, CalendarEventType, TeacherProfile, TeacherWorkspaceData } from '../../types';
import { CURRICULUM_TERMS } from '../../lib/curriculum';
import { formatIndonesianDate, getTodayISO, getTodayIndonesianDay } from '../../lib/utils';
import { calculateStudentGrades, DEFAULT_WEIGHTS } from '../../lib/grading';

interface DashboardViewProps {
  teacher: TeacherProfile;
  workspace: TeacherWorkspaceData;
  activePeriodId: string;
  onNavigate: (route: AppRoute, subTab?: string, classroomId?: string) => void;
  onLoadSampleData: () => void;
}

const EVENT_TYPE_META: Record<
  CalendarEventType,
  { label: string; dot: string; text: string }
> = {
  efektif: { label: 'Efektif', dot: 'bg-emerald-500', text: 'text-emerald-700' },
  libur: { label: 'Libur', dot: 'bg-rose-500', text: 'text-rose-700' },
  ujian: { label: 'Ujian', dot: 'bg-amber-500', text: 'text-amber-700' },
  kegiatan: { label: 'Kegiatan', dot: 'bg-sky-500', text: 'text-sky-700' },
};

export function DashboardView({
  teacher,
  workspace,
  activePeriodId,
  onNavigate,
  onLoadSampleData,
}: DashboardViewProps) {
  const terms = CURRICULUM_TERMS[teacher.curriculum];
  const todayISO = getTodayISO();
  const todayDay = getTodayIndonesianDay();
  const activePeriod = workspace.periods.find((p) => p.id === activePeriodId);
  const [chartLevelFilter, setChartLevelFilter] = useState('all');

  const periodClassrooms = useMemo(
    () => workspace.classrooms.filter((c) => c.periodId === activePeriodId),
    [workspace.classrooms, activePeriodId]
  );

  const periodClassroomIds = useMemo(
    () => new Set(periodClassrooms.map((c) => c.id)),
    [periodClassrooms]
  );

  const periodStudents = useMemo(
    () => workspace.students.filter((s) => periodClassroomIds.has(s.classroomId)),
    [workspace.students, periodClassroomIds]
  );

  const periodSchedules = useMemo(
    () => workspace.schedules.filter((s) => s.periodId === activePeriodId),
    [workspace.schedules, activePeriodId]
  );

  const todaySchedules = useMemo(
    () =>
      periodSchedules
        .filter((s) => s.day === todayDay)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [periodSchedules, todayDay]
  );

  const periodJournals = useMemo(
    () => workspace.journals.filter((j) => j.periodId === activePeriodId),
    [workspace.journals, activePeriodId]
  );

  const periodAttendance = useMemo(
    () => workspace.attendance.filter((a) => a.periodId === activePeriodId),
    [workspace.attendance, activePeriodId]
  );

  const periodObjectives = useMemo(
    () => workspace.objectives.filter((o) => o.periodId === activePeriodId),
    [workspace.objectives, activePeriodId]
  );

  const periodPlans = useMemo(
    () => workspace.lessonPlans.filter((p) => p.periodId === activePeriodId),
    [workspace.lessonPlans, activePeriodId]
  );

  const periodEvents = useMemo(
    () =>
      workspace.events
        .filter((e) => e.periodId === activePeriodId && e.endDate >= todayISO)
        .sort((a, b) => a.startDate.localeCompare(b.startDate))
        .slice(0, 4),
    [workspace.events, activePeriodId, todayISO]
  );

  const weights = workspace.weightsByPeriod[activePeriodId] ?? DEFAULT_WEIGHTS;

  const overallAttendancePct = useMemo(() => {
    let total = 0;
    let present = 0;
    periodAttendance.forEach((rec) => {
      Object.values(rec.entries).forEach((st) => {
        total++;
        if (st === 'H') present++;
      });
    });
    return total > 0 ? Math.round((present / total) * 100) : null;
  }, [periodAttendance]);

  const { classPerformance, needSupportCount } = useMemo(() => {
    let supportTotal = 0;
    const perf = periodClassrooms.map((cls) => {
      const students = periodStudents.filter((s) => s.classroomId === cls.id);
      const cols = workspace.assessmentColumns.filter(
        (c) => c.periodId === activePeriodId && c.classroomId === cls.id
      );

      let scoreSum = 0;
      let scoreCount = 0;
      students.forEach((st) => {
        const res = calculateStudentGrades({
          curriculum: teacher.curriculum,
          studentId: st.id,
          studentName: st.name,
          subject: teacher.subject,
          target: cls.targetScore,
          columns: cols,
          scores: workspace.gradeScores,
          weights,
        });
        if (res.finalScore !== null) {
          scoreSum += res.finalScore;
          scoreCount++;
        }
        if (res.needsSupport) {
          supportTotal++;
        }
      });

      let attTotal = 0;
      let attHadir = 0;
      periodAttendance
        .filter((a) => a.classroomId === cls.id)
        .forEach((rec) => {
          Object.values(rec.entries).forEach((st) => {
            attTotal++;
            if (st === 'H') attHadir++;
          });
        });

      return {
        id: cls.id,
        name: cls.name,
        level: cls.level || 'Lainnya',
        nilai: scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 10) / 10 : 0,
        kehadiran: attTotal > 0 ? Math.round((attHadir / attTotal) * 100) : 0,
      };
    });

    return { classPerformance: perf, needSupportCount: supportTotal };
  }, [
    periodClassrooms,
    periodStudents,
    workspace.assessmentColumns,
    workspace.gradeScores,
    activePeriodId,
    weights,
    periodAttendance,
    teacher.curriculum,
    teacher.subject,
  ]);

  const availableLevels = useMemo(() => {
    const unique = Array.from(
      new Set(periodClassrooms.map((c) => c.level?.trim()).filter(Boolean))
    ) as string[];
    return unique;
  }, [periodClassrooms]);

  const filteredPerformance = useMemo(() => {
    if (chartLevelFilter === 'all' || !availableLevels.includes(chartLevelFilter)) {
      return classPerformance;
    }
    return classPerformance.filter((c) => c.level === chartLevelFilter);
  }, [classPerformance, chartLevelFilter, availableLevels]);

  const chartMinWidth = Math.max(520, filteredPerformance.length * 76);

  const todayUniqueClassIds = useMemo(
    () => Array.from(new Set(todaySchedules.map((s) => s.classroomId))),
    [todaySchedules]
  );

  const unrecordedAttendanceToday = useMemo(
    () =>
      todayUniqueClassIds.filter(
        (cid) => !periodAttendance.some((a) => a.classroomId === cid && a.date === todayISO)
      ),
    [todayUniqueClassIds, periodAttendance, todayISO]
  );

  const unrecordedJournalsToday = useMemo(
    () =>
      todayUniqueClassIds.filter(
        (cid) => !periodJournals.some((j) => j.classroomId === cid && j.date === todayISO)
      ),
    [todayUniqueClassIds, periodJournals, todayISO]
  );

  const isEmpty = periodClassrooms.length === 0 && periodStudents.length === 0;
  const completedJournalsCount = periodJournals.filter((j) => j.status === 'Terlaksana').length;

  return (
    <div className="space-y-6">
      {/* Welcoming Hero Header Band */}
      <section className="rounded-2xl bg-gradient-to-br from-teal-800 via-teal-700 to-emerald-800 text-white p-6 sm:p-7 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-medium text-teal-100/90 tracking-wide">
              {todayDay}, {formatIndonesianDate(todayISO)}
            </p>
            <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight leading-tight">
              Selamat bertugas, {teacher.name}
            </h1>
            <p className="text-sm text-teal-100 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{teacher.schoolName}</span>
              <span aria-hidden="true">·</span>
              <span>{teacher.subject}</span>
              <span aria-hidden="true">·</span>
              <span>{terms.name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{activePeriod?.label || '-'}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onNavigate('pelaksanaan', 'absensi', unrecordedAttendanceToday[0])
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-teal-900 bg-white rounded-xl hover:bg-teal-50 transition-colors whitespace-nowrap shrink-0"
            >
              <UserCheck className="w-4 h-4" />
              Isi Absensi
            </button>
            <button
              type="button"
              onClick={() =>
                onNavigate('pelaksanaan', 'jurnal', unrecordedJournalsToday[0])
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-white/15 border border-white/25 rounded-xl hover:bg-white/25 transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpenCheck className="w-4 h-4" />
              Catat Jurnal
            </button>
            <button
              type="button"
              onClick={() => onNavigate('penilaian')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-white/15 border border-white/25 rounded-xl hover:bg-white/25 transition-colors whitespace-nowrap shrink-0"
            >
              <GraduationCap className="w-4 h-4" />
              Input Nilai
            </button>
          </div>
        </div>
      </section>

      {/* Guided 3-step onboarding when completely empty */}
      {isEmpty ? (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-slate-900">
                Mulai siapkan administrasi semester ini
              </h2>
              <p className="text-sm text-slate-600 max-w-2xl">
                Ikuti 3 langkah singkat berikut agar jadwal, absensi, jurnal, dan rekap nilai
                otomatis terhubung. Atau muat contoh data terlebih dahulu untuk mencoba fitur.
              </p>
            </div>
            <button
              type="button"
              onClick={onLoadSampleData}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-xl hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-4 h-4" />
              Muat Contoh Data
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('master', 'kelas')}
              className="group text-left p-5 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-teal-300 hover:shadow-sm transition-all flex flex-col gap-3"
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center font-mono text-sm font-bold">
                  1
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Tambah Kelas &amp; Siswa</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Buat daftar kelas yang Anda ampu lalu impor siswa lewat CSV atau tambah manual.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('master', 'jadwal')}
              className="group text-left p-5 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-sky-300 hover:shadow-sm transition-all flex flex-col gap-3"
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-lg bg-sky-100 text-sky-800 flex items-center justify-center font-mono text-sm font-bold">
                  2
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-700 group-hover:translate-x-0.5 transition-all" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Atur Jadwal Mengajar</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Masukkan jam pelajaran mingguan agar Dashboard otomatis menampilkan kelas hari ini.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('perencanaan', 'tujuan')}
              className="group text-left p-5 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-amber-300 hover:shadow-sm transition-all flex flex-col gap-3"
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-mono text-sm font-bold">
                  3
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-amber-700 group-hover:translate-x-0.5 transition-all" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Susun {terms.objectiveTabLabel}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Siapkan perangkat ajar agar jurnal, deskripsi rapor, dan laporan akhir langsung terisi.
                </p>
              </div>
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Interactive 4-column metric strip with cohesive tinted icons */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => onNavigate('master', 'kelas')}
              className="group text-left bg-white border border-slate-200 rounded-2xl p-5 hover:border-teal-300 hover:shadow-sm transition-all flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Kelas Diampu</p>
                <p className="text-2xl sm:text-3xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
                  {periodClassrooms.length}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  <span className="font-mono tabular-nums font-medium text-slate-700">
                    {periodStudents.length}
                  </span>{' '}
                  siswa aktif
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('pelaksanaan', 'jurnal')}
              className="group text-left bg-white border border-slate-200 rounded-2xl p-5 hover:border-sky-300 hover:shadow-sm transition-all flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                  <BookOpenCheck className="w-5 h-5" />
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-sky-700 group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Jurnal Mengajar</p>
                <p className="text-2xl sm:text-3xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
                  {periodJournals.length}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  <span className="font-mono tabular-nums font-medium text-slate-700">
                    {completedJournalsCount}
                  </span>{' '}
                  pertemuan terlaksana
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('pelaksanaan', 'absensi')}
              className="group text-left bg-white border border-slate-200 rounded-2xl p-5 hover:border-emerald-300 hover:shadow-sm transition-all flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Rata-rata Kehadiran</p>
                <p className="text-2xl sm:text-3xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
                  {overallAttendancePct !== null ? `${overallAttendancePct}%` : '-'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Dari{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-700">
                    {periodAttendance.length}
                  </span>{' '}
                  sesi presensi
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('perencanaan', 'modul')}
              className="group text-left bg-white border border-slate-200 rounded-2xl p-5 hover:border-amber-300 hover:shadow-sm transition-all flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-amber-700 group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Perangkat Ajar</p>
                <p className="text-2xl sm:text-3xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
                  {periodPlans.length}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {terms.planShort} ·{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-700">
                    {periodObjectives.length}
                  </span>{' '}
                  {terms.codeLabel}
                </p>
              </div>
            </button>
          </div>

          {/* Main 2-column grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Today's schedule */}
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden">
              <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-100 bg-slate-50/60">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Jadwal Mengajar Hari Ini
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {todayDay}, {formatIndonesianDate(todayISO)} · klik tombol untuk langsung membuka kelas terkait
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('master', 'jadwal')}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  Atur jadwal
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-5 flex-1">
                {todaySchedules.length === 0 ? (
                  <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center py-6">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                      <Clock className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-medium text-slate-800">
                      Tidak ada jadwal mengajar hari {todayDay}
                    </p>
                    <p className="text-xs text-slate-500 mt-1 max-w-xs">
                      Tambahkan jadwal mingguan di Data Master agar pintasan absensi dan jurnal tampil otomatis.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {todaySchedules.map((sch) => {
                      const cls = periodClassrooms.find((c) => c.id === sch.classroomId);
                      const hasAttendance = periodAttendance.some(
                        (a) => a.classroomId === sch.classroomId && a.date === todayISO
                      );
                      const hasJournal = periodJournals.some(
                        (j) => j.classroomId === sch.classroomId && j.date === todayISO
                      );
                      return (
                        <div
                          key={sch.id}
                          className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex items-start gap-3">
                            <div className="w-14 shrink-0 rounded-lg bg-slate-100 px-2 py-1.5 text-center font-mono tabular-nums text-[11px] font-semibold text-slate-700 leading-tight">
                              <div>{sch.startTime}</div>
                              <div className="text-slate-400 font-normal">{sch.endTime}</div>
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900">
                                {cls?.name || 'Kelas dihapus'}
                              </p>
                              <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-x-2">
                                <span>Jam ke-{sch.lessonPeriod}</span>
                                <span aria-hidden="true">·</span>
                                <span>{sch.room || cls?.room || 'Ruang belum diatur'}</span>
                                {sch.note && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{sch.note}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0 sm:ml-2">
                            <span
                              className={`text-xs font-medium whitespace-nowrap ${
                                hasAttendance && hasJournal
                                  ? 'text-emerald-700'
                                  : !hasAttendance
                                  ? 'text-amber-700'
                                  : 'text-sky-700'
                              }`}
                            >
                              {hasAttendance && hasJournal
                                ? 'Lengkap'
                                : !hasAttendance
                                ? 'Belum diabsen'
                                : 'Jurnal belum diisi'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate(
                                  'pelaksanaan',
                                  !hasAttendance ? 'absensi' : 'jurnal',
                                  sch.classroomId
                                )
                              }
                              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                                !hasAttendance
                                  ? 'text-teal-800 bg-teal-50 hover:bg-teal-100'
                                  : !hasJournal
                                  ? 'text-sky-800 bg-sky-50 hover:bg-sky-100'
                                  : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                              }`}
                            >
                              {!hasAttendance ? 'Absen' : 'Jurnal'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Action checklist & upcoming events */}
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60">
                <h2 className="text-base font-semibold text-slate-900">Tindak Lanjut &amp; Agenda</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ringkasan administrasi yang perlu perhatian &amp; kalender terdekat
                </p>
              </div>
              <div className="p-5 space-y-5 flex-1">
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('pelaksanaan', 'absensi', unrecordedAttendanceToday[0])
                    }
                    className="w-full px-3 py-2.5 -mx-3 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between gap-2 text-sm text-left"
                  >
                    <span className="flex items-center gap-2.5 text-slate-700">
                      {unrecordedAttendanceToday.length === 0 ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <ClipboardCheck className="w-4 h-4 text-amber-600 shrink-0" />
                      )}
                      Absensi hari ini
                    </span>
                    <span
                      className={`text-xs font-mono tabular-nums font-medium ${
                        unrecordedAttendanceToday.length === 0
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {unrecordedAttendanceToday.length === 0
                        ? 'Tuntas'
                        : `${unrecordedAttendanceToday.length} menunggu`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('pelaksanaan', 'jurnal', unrecordedJournalsToday[0])
                    }
                    className="w-full px-3 py-2.5 -mx-3 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between gap-2 text-sm text-left"
                  >
                    <span className="flex items-center gap-2.5 text-slate-700">
                      {unrecordedJournalsToday.length === 0 ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <BookOpenCheck className="w-4 h-4 text-sky-600 shrink-0" />
                      )}
                      Jurnal hari ini
                    </span>
                    <span
                      className={`text-xs font-mono tabular-nums font-medium ${
                        unrecordedJournalsToday.length === 0 ? 'text-emerald-700' : 'text-sky-700'
                      }`}
                    >
                      {unrecordedJournalsToday.length === 0
                        ? 'Tuntas'
                        : `${unrecordedJournalsToday.length} menunggu`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('penilaian')}
                    className="w-full px-3 py-2.5 -mx-3 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between gap-2 text-sm text-left"
                  >
                    <span className="flex items-center gap-2.5 text-slate-700">
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 ${
                          needSupportCount > 0 ? 'text-rose-600' : 'text-slate-400'
                        }`}
                      />
                      {teacher.curriculum === 'merdeka'
                        ? 'Perlu pendampingan'
                        : 'Perlu remedial'}
                    </span>
                    <span
                      className={`text-xs font-mono tabular-nums font-medium ${
                        needSupportCount > 0 ? 'text-rose-700' : 'text-slate-500'
                      }`}
                    >
                      {needSupportCount > 0 ? `${needSupportCount} siswa` : 'Tidak ada'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('perencanaan', 'tujuan')}
                    className="w-full px-3 py-2.5 -mx-3 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between gap-2 text-sm text-left"
                  >
                    <span className="flex items-center gap-2.5 text-slate-700">
                      <FileText className="w-4 h-4 text-teal-700 shrink-0" />
                      {terms.objectiveTabLabel}
                    </span>
                    <span className="text-xs font-mono tabular-nums font-medium text-teal-700">
                      {periodObjectives.length} entri
                    </span>
                  </button>
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-semibold text-slate-700">Kalender Terdekat</h3>
                    <button
                      type="button"
                      onClick={() => onNavigate('master', 'kalender')}
                      className="text-xs font-medium text-teal-700 hover:underline"
                    >
                      Kelola
                    </button>
                  </div>
                  {periodEvents.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Belum ada agenda mendatang. Tambahkan di Data Master &gt; Kalender Akademik.
                    </p>
                  ) : (
                    <ul className="space-y-2.5">
                      {periodEvents.map((ev) => {
                        const meta = EVENT_TYPE_META[ev.type] || EVENT_TYPE_META.efektif;
                        return (
                          <li key={ev.id} className="flex items-start justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <p className="font-medium text-slate-800 truncate">{ev.title}</p>
                              <p className="text-slate-500 flex items-center gap-1 mt-0.5">
                                <Calendar className="w-3 h-3 shrink-0" />
                                <span className="font-mono tabular-nums">
                                  {formatIndonesianDate(ev.startDate)}
                                </span>
                              </p>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1.5 font-medium shrink-0 ${meta.text}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                              {meta.label}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          </div>

          {/* Chart: Attendance & Average Score per Class (scroll-safe for 28+ classes) */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Perbandingan Nilai Rata-rata &amp; Kehadiran per Kelas
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dihitung otomatis dari presensi dan penilaian aktif (skala 0–100)
                  {filteredPerformance.length > 8 && ' · geser ke samping untuk melihat kelas lain'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 shrink-0">
                {availableLevels.length > 1 && (
                  <select
                    value={chartLevelFilter}
                    onChange={(e) => setChartLevelFilter(e.target.value)}
                    aria-label="Filter tingkat kelas pada grafik"
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                  >
                    <option value="all">Semua Tingkat ({periodClassrooms.length})</option>
                    {availableLevels.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                )}
                <div className="flex items-center gap-4 text-xs text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-teal-700 inline-block" />
                    Rata-rata Nilai
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-sky-600 inline-block" />
                    Kehadiran (%)
                  </span>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto pb-1">
              <div className="h-64" style={{ minWidth: `${chartMinWidth}px` }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={filteredPerformance}
                    margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: '#334155', fontSize: 12, fontWeight: 500 }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: '#64748b', fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#f1f5f9' }}
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #cbd5e1',
                        borderRadius: '10px',
                        fontSize: '12px',
                        boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                      }}
                    />
                    <Bar
                      dataKey="nilai"
                      name="Rata-rata Nilai"
                      fill="#0f766e"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={42}
                    />
                    <Bar
                      dataKey="kehadiran"
                      name="Kehadiran (%)"
                      fill="#0284c7"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={42}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
