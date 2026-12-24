import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  CheckCheck,
  CheckCircle2,
  MessageSquareText,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AttendanceStatus,
  IncidentCategory,
  StudentNote,
  TeacherProfile,
  TeacherWorkspaceData,
  TeachingJournal,
} from '../../types';
import { CURRICULUM_TERMS } from '../../lib/curriculum';
import { createId, formatIndonesianDate, getTodayISO } from '../../lib/utils';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface OperationsViewProps {
  teacher: TeacherProfile;
  workspace: TeacherWorkspaceData;
  activePeriodId: string;
  initialTab?: string;
  initialClassroomId?: string;
  onUpdateWorkspace: (next: TeacherWorkspaceData) => void;
  onNotify: (msg: string) => void;
}

const CATEGORY_TEXT_COLOR: Record<IncidentCategory, string> = {
  Keaktifan: 'text-sky-700',
  Prestasi: 'text-emerald-700',
  Kedisiplinan: 'text-rose-700',
  'Bimbingan Khusus': 'text-amber-700',
};

function getAttendanceBarColor(pct: number): string {
  if (pct >= 90) return 'bg-emerald-600';
  if (pct >= 80) return 'bg-teal-600';
  if (pct >= 70) return 'bg-amber-500';
  return 'bg-rose-600';
}

function getAttendanceTextColor(pct: number): string {
  if (pct >= 90) return 'text-emerald-700';
  if (pct >= 80) return 'text-teal-700';
  if (pct >= 70) return 'text-amber-700';
  return 'text-rose-700';
}

export function OperationsView({
  teacher,
  workspace,
  activePeriodId,
  initialTab = 'jurnal',
  initialClassroomId,
  onUpdateWorkspace,
  onNotify,
}: OperationsViewProps) {
  const terms = CURRICULUM_TERMS[teacher.curriculum];
  const [tab, setTab] = useState<'jurnal' | 'absensi' | 'sikap'>(
    (['jurnal', 'absensi', 'sikap'].includes(initialTab) ? initialTab : 'jurnal') as
      | 'jurnal'
      | 'absensi'
      | 'sikap'
  );

  // Confirm delete state
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }>({ open: false, title: '', description: '', onConfirm: () => {} });

  const periodClassrooms = useMemo(
    () => workspace.classrooms.filter((c) => c.periodId === activePeriodId),
    [workspace.classrooms, activePeriodId]
  );

  const periodClassroomIds = useMemo(
    () => new Set(periodClassrooms.map((c) => c.id)),
    [periodClassrooms]
  );

  const periodObjectives = useMemo(
    () => workspace.objectives.filter((o) => o.periodId === activePeriodId),
    [workspace.objectives, activePeriodId]
  );

  const periodAttendance = useMemo(
    () => workspace.attendance.filter((a) => a.periodId === activePeriodId),
    [workspace.attendance, activePeriodId]
  );

  const allPeriodJournals = useMemo(
    () => workspace.journals.filter((j) => j.periodId === activePeriodId),
    [workspace.journals, activePeriodId]
  );

  const allPeriodNotes = useMemo(
    () => workspace.studentNotes.filter((n) => n.periodId === activePeriodId),
    [workspace.studentNotes, activePeriodId]
  );

  // Overall attendance & low-attendance student count (<80%)
  const attendanceMetrics = useMemo(() => {
    let totalChecks = 0;
    let totalPresent = 0;
    const statsByStudent = new Map<string, { present: number; total: number }>();

    periodAttendance.forEach((rec) => {
      Object.entries(rec.entries).forEach(([sid, st]) => {
        totalChecks++;
        const cur = statsByStudent.get(sid) || { present: 0, total: 0 };
        cur.total++;
        if (st === 'H') {
          totalPresent++;
          cur.present++;
        }
        statsByStudent.set(sid, cur);
      });
    });

    let lowCount = 0;
    workspace.students.forEach((s) => {
      if (!periodClassroomIds.has(s.classroomId)) return;
      const st = statsByStudent.get(s.id);
      if (st && st.total > 0 && Math.round((st.present / st.total) * 100) < 80) {
        lowCount++;
      }
    });

    return {
      avgPct: totalChecks > 0 ? Math.round((totalPresent / totalChecks) * 100) : null,
      lowCount,
    };
  }, [periodAttendance, workspace.students, periodClassroomIds]);

  const completedJournalsCount = useMemo(
    () => allPeriodJournals.filter((j) => j.status === 'Terlaksana').length,
    [allPeriodJournals]
  );

  const monitoredNotesCount = useMemo(
    () => allPeriodNotes.filter((n) => n.status === 'Dipantau').length,
    [allPeriodNotes]
  );

  // ----- JURNAL -----
  const validInitialClassId =
    initialClassroomId && periodClassrooms.some((c) => c.id === initialClassroomId)
      ? initialClassroomId
      : '';
  const [journalClassFilter, setJournalClassFilter] = useState(validInitialClassId || 'all');
  const [journalSearch, setJournalSearch] = useState('');
  const [journalModal, setJournalModal] = useState(false);
  const [editingJournal, setEditingJournal] = useState<TeachingJournal | null>(null);
  const [jDate, setJDate] = useState(getTodayISO());
  const [jLessonPeriod, setJLessonPeriod] = useState('1-2');
  const [jClassId, setJClassId] = useState('');
  const [jCode, setJCode] = useState('');
  const [jMaterial, setJMaterial] = useState('');
  const [jObstacles, setJObstacles] = useState('');
  const [jFollowUp, setJFollowUp] = useState('');
  const [jStatus, setJStatus] = useState<'Terlaksana' | 'Ditunda' | 'Diganti'>('Terlaksana');

  const periodJournals = useMemo(() => {
    const q = journalSearch.trim().toLowerCase();
    return allPeriodJournals
      .filter((j) => journalClassFilter === 'all' || j.classroomId === journalClassFilter)
      .filter(
        (j) =>
          !q ||
          j.material.toLowerCase().includes(q) ||
          j.objectiveCode.toLowerCase().includes(q) ||
          j.obstacles.toLowerCase().includes(q) ||
          j.followUp.toLowerCase().includes(q)
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [allPeriodJournals, journalClassFilter, journalSearch]);

  const openJournalForm = (item?: TeachingJournal, preset?: { classroomId: string; date: string }) => {
    setEditingJournal(item || null);
    setJDate(item?.date || preset?.date || getTodayISO());
    setJLessonPeriod(item?.lessonPeriod || '1-2');
    setJClassId(
      item?.classroomId || preset?.classroomId || validInitialClassId || periodClassrooms[0]?.id || ''
    );
    setJCode(item?.objectiveCode || periodObjectives[0]?.code || '');
    setJMaterial(item?.material || '');
    setJObstacles(item?.obstacles || '');
    setJFollowUp(item?.followUp || '');
    setJStatus(item?.status || 'Terlaksana');
    setJournalModal(true);
  };

  const saveJournal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jClassId || !jMaterial.trim()) return;
    // Auto-pull attendance counts if attendance exists for same date & class
    const matchedAtt = workspace.attendance.find(
      (a) => a.periodId === activePeriodId && a.classroomId === jClassId && a.date === jDate
    );
    let presentCount = editingJournal?.presentCount ?? 0;
    let sickCount = editingJournal?.sickCount ?? 0;
    let permitCount = editingJournal?.permitCount ?? 0;
    let absentCount = editingJournal?.absentCount ?? 0;
    if (matchedAtt) {
      presentCount = 0;
      sickCount = 0;
      permitCount = 0;
      absentCount = 0;
      Object.values(matchedAtt.entries).forEach((st) => {
        if (st === 'H') presentCount++;
        if (st === 'S') sickCount++;
        if (st === 'I') permitCount++;
        if (st === 'A') absentCount++;
      });
    }

    const payload: TeachingJournal = {
      id: editingJournal?.id || createId('jrn'),
      periodId: activePeriodId,
      date: jDate,
      lessonPeriod: jLessonPeriod.trim(),
      classroomId: jClassId,
      objectiveCode: jCode.trim(),
      material: jMaterial.trim(),
      obstacles: jObstacles.trim(),
      followUp: jFollowUp.trim(),
      status: jStatus,
      presentCount,
      sickCount,
      permitCount,
      absentCount,
      updatedAt: new Date().toISOString(),
    };
    onUpdateWorkspace({
      ...workspace,
      journals: editingJournal
        ? workspace.journals.map((j) => (j.id === editingJournal.id ? payload : j))
        : [...workspace.journals, payload],
    });
    onNotify('Jurnal mengajar berhasil disimpan.');
    setJournalModal(false);
  };

  // ----- ABSENSI -----
  const [attClassId, setAttClassId] = useState(validInitialClassId || periodClassrooms[0]?.id || '');
  const [attDate, setAttDate] = useState(getTodayISO());
  const [attSubView, setAttSubView] = useState<'input' | 'rekap'>('input');
  const [justSavedAtt, setJustSavedAtt] = useState<{ classroomId: string; date: string } | null>(
    null
  );

  const resolvedAttClassId = periodClassrooms.some((c) => c.id === attClassId)
    ? attClassId
    : periodClassrooms[0]?.id || '';

  const resolvedAttClassName =
    periodClassrooms.find((c) => c.id === resolvedAttClassId)?.name || 'Kelas';

  const classStudents = useMemo(
    () =>
      workspace.students
        .filter((s) => s.classroomId === resolvedAttClassId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [workspace.students, resolvedAttClassId]
  );

  const existingAttRecord = useMemo(
    () =>
      workspace.attendance.find(
        (a) =>
          a.periodId === activePeriodId &&
          a.classroomId === resolvedAttClassId &&
          a.date === attDate
      ),
    [workspace.attendance, activePeriodId, resolvedAttClassId, attDate]
  );

  const [draftEntries, setDraftEntries] = useState<Record<string, AttendanceStatus>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [lastAttKey, setLastAttKey] = useState('');

  const currentAttKey = `${activePeriodId}::${resolvedAttClassId}::${attDate}::${existingAttRecord?.id || 'new'}`;
  if (currentAttKey !== lastAttKey) {
    setLastAttKey(currentAttKey);
    const initialEntries: Record<string, AttendanceStatus> = {};
    classStudents.forEach((s) => {
      initialEntries[s.id] = existingAttRecord?.entries[s.id] || 'H';
    });
    setDraftEntries(initialEntries);
    setDraftNotes(existingAttRecord?.notes ? { ...existingAttRecord.notes } : {});
  }

  const liveDraftCounts = useMemo(() => {
    let h = 0,
      s = 0,
      i = 0,
      a = 0;
    classStudents.forEach((st) => {
      const code = draftEntries[st.id] || 'H';
      if (code === 'H') h++;
      if (code === 'S') s++;
      if (code === 'I') i++;
      if (code === 'A') a++;
    });
    return { h, s, i, a };
  }, [classStudents, draftEntries]);

  const markAllPresent = () => {
    const next: Record<string, AttendanceStatus> = {};
    classStudents.forEach((s) => {
      next[s.id] = 'H';
    });
    setDraftEntries(next);
  };

  const saveAttendance = () => {
    if (!resolvedAttClassId || classStudents.length === 0) return;
    const recordId = existingAttRecord?.id || createId('abs');
    const cleanEntries: Record<string, AttendanceStatus> = {};
    classStudents.forEach((s) => {
      cleanEntries[s.id] = draftEntries[s.id] || 'H';
    });

    const nextAttendance = existingAttRecord
      ? workspace.attendance.map((a) =>
          a.id === existingAttRecord.id
            ? { ...a, entries: cleanEntries, notes: draftNotes }
            : a
        )
      : [
          ...workspace.attendance,
          {
            id: recordId,
            periodId: activePeriodId,
            classroomId: resolvedAttClassId,
            date: attDate,
            entries: cleanEntries,
            notes: draftNotes,
          },
        ];

    // Also sync counts to matching journal if one exists on that date & class
    let h = 0,
      s = 0,
      i = 0,
      a = 0;
    Object.values(cleanEntries).forEach((st) => {
      if (st === 'H') h++;
      if (st === 'S') s++;
      if (st === 'I') i++;
      if (st === 'A') a++;
    });
    const nextJournals = workspace.journals.map((j) =>
      j.periodId === activePeriodId && j.classroomId === resolvedAttClassId && j.date === attDate
        ? { ...j, presentCount: h, sickCount: s, permitCount: i, absentCount: a }
        : j
    );

    onUpdateWorkspace({
      ...workspace,
      attendance: nextAttendance,
      journals: nextJournals,
    });
    setJustSavedAtt({ classroomId: resolvedAttClassId, date: attDate });
    onNotify(
      `Absensi tanggal ${formatIndonesianDate(attDate)} disimpan (${h} Hadir, ${s} Sakit, ${i} Izin, ${a} Alpa).`
    );
  };

  const jumpToJournalForAttendance = (classroomId: string, date: string) => {
    setJournalClassFilter(classroomId);
    setTab('jurnal');
    setJustSavedAtt(null);
    const existingJournal = allPeriodJournals.find(
      (j) => j.classroomId === classroomId && j.date === date
    );
    openJournalForm(existingJournal, { classroomId, date });
  };

  const attendanceSummary = useMemo(() => {
    const records = periodAttendance.filter((a) => a.classroomId === resolvedAttClassId);
    return classStudents.map((st) => {
      let h = 0,
        s = 0,
        i = 0,
        a = 0;
      records.forEach((rec) => {
        const status = rec.entries[st.id];
        if (status === 'H') h++;
        if (status === 'S') s++;
        if (status === 'I') i++;
        if (status === 'A') a++;
      });
      const total = h + s + i + a;
      const pct = total > 0 ? Math.round((h / total) * 100) : 0;
      return { student: st, h, s, i, a, total, pct };
    });
  }, [periodAttendance, resolvedAttClassId, classStudents]);

  // ----- CATATAN SIKAP -----
  const [noteClassFilter, setNoteClassFilter] = useState('all');
  const [noteCategoryFilter, setNoteCategoryFilter] = useState<'all' | IncidentCategory>('all');
  const [noteStatusFilter, setNoteStatusFilter] = useState<'all' | 'Dipantau' | 'Selesai'>('all');
  const [noteSearch, setNoteSearch] = useState('');
  const [noteModal, setNoteModal] = useState(false);
  const [editingNote, setEditingNote] = useState<StudentNote | null>(null);
  const [nDate, setNDate] = useState(getTodayISO());
  const [nClassId, setNClassId] = useState('');
  const [nStudentId, setNStudentId] = useState('');
  const [nCategory, setNCategory] = useState<IncidentCategory>('Keaktifan');
  const [nDesc, setNDesc] = useState('');
  const [nFollowUp, setNFollowUp] = useState('');
  const [nStatus, setNStatus] = useState<'Dipantau' | 'Selesai'>('Dipantau');

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    return allPeriodNotes
      .filter((n) => noteClassFilter === 'all' || n.classroomId === noteClassFilter)
      .filter((n) => noteCategoryFilter === 'all' || n.category === noteCategoryFilter)
      .filter((n) => noteStatusFilter === 'all' || n.status === noteStatusFilter)
      .filter((n) => {
        if (!q) return true;
        const stuName = workspace.students.find((s) => s.id === n.studentId)?.name || '';
        return (
          stuName.toLowerCase().includes(q) ||
          n.description.toLowerCase().includes(q) ||
          n.followUp.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [
    allPeriodNotes,
    noteClassFilter,
    noteCategoryFilter,
    noteStatusFilter,
    noteSearch,
    workspace.students,
  ]);

  const noteModalStudents = useMemo(
    () =>
      workspace.students
        .filter((s) => s.classroomId === nClassId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [workspace.students, nClassId]
  );

  const openNoteForm = (item?: StudentNote) => {
    const cid = item?.classroomId || (noteClassFilter !== 'all' ? noteClassFilter : periodClassrooms[0]?.id || '');
    const firstStu = workspace.students.find((s) => s.classroomId === cid)?.id || '';
    setEditingNote(item || null);
    setNDate(item?.date || getTodayISO());
    setNClassId(cid);
    setNStudentId(item?.studentId || firstStu);
    setNCategory(item?.category || 'Keaktifan');
    setNDesc(item?.description || '');
    setNFollowUp(item?.followUp || '');
    setNStatus(item?.status || 'Dipantau');
    setNoteModal(true);
  };

  const saveNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nClassId || !nStudentId || !nDesc.trim()) return;
    const payload: StudentNote = {
      id: editingNote?.id || createId('cat'),
      periodId: activePeriodId,
      date: nDate,
      classroomId: nClassId,
      studentId: nStudentId,
      category: nCategory,
      description: nDesc.trim(),
      followUp: nFollowUp.trim(),
      status: nStatus,
    };
    onUpdateWorkspace({
      ...workspace,
      studentNotes: editingNote
        ? workspace.studentNotes.map((n) => (n.id === editingNote.id ? payload : n))
        : [...workspace.studentNotes, payload],
    });
    onNotify('Catatan sikap / kejadian siswa disimpan.');
    setNoteModal(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Pelaksanaan Pembelajaran</h1>
        <p className="text-sm text-slate-500 mt-1">
          Operasional harian kelas: jurnal mengajar, presensi siswa otomatis, dan catatan kejadian khusus.
        </p>
      </div>

      {/* Cohesive 4-column interactive summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setTab('jurnal')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'jurnal'
              ? 'border-sky-400 shadow-sm'
              : 'border-slate-200 hover:border-sky-200'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
            <BookOpenCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Jurnal Mengajar</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {allPeriodJournals.length}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {completedJournalsCount} terlaksana
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('absensi');
            setAttSubView('input');
          }}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'absensi' && attSubView === 'input'
              ? 'border-emerald-400 shadow-sm'
              : 'border-slate-200 hover:border-emerald-200'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Sesi Presensi</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {periodAttendance.length}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
              {attendanceMetrics.avgPct !== null
                ? `Rata hadir ${attendanceMetrics.avgPct}%`
                : 'Belum ada data'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('absensi');
            setAttSubView('rekap');
          }}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'absensi' && attSubView === 'rekap'
              ? 'border-rose-400 shadow-sm'
              : 'border-slate-200 hover:border-rose-200'
          }`}
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              attendanceMetrics.lowCount > 0
                ? 'bg-rose-50 text-rose-700'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Hadir &lt; 80%</p>
            <p
              className={`text-2xl font-semibold font-mono tabular-nums mt-0.5 leading-tight ${
                attendanceMetrics.lowCount > 0 ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {attendanceMetrics.lowCount}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {attendanceMetrics.lowCount > 0 ? 'Perlu perhatian' : 'Semua aman'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('sikap')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'sikap'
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
              {allPeriodNotes.length}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {monitoredNotesCount} dipantau
            </p>
          </div>
        </button>
      </div>

      {/* Segmented tabs */}
      <div className="overflow-x-auto pb-0.5">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          {(
            [
              ['jurnal', 'Jurnal Mengajar'],
              ['absensi', 'Absensi / Presensi'],
              ['sikap', 'Catatan Sikap & Kejadian'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                tab === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB: JURNAL */}
      {tab === 'jurnal' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                Jurnal Mengajar ({periodJournals.length})
              </h2>
              <button
                type="button"
                onClick={() => openJournalForm()}
                disabled={periodClassrooms.length === 0}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Catat Jurnal
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={journalSearch}
                  onChange={(e) => setJournalSearch(e.target.value)}
                  placeholder="Cari materi, kode, atau kendala..."
                  className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
                {journalSearch && (
                  <button
                    type="button"
                    onClick={() => setJournalSearch('')}
                    className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <select
                value={journalClassFilter}
                onChange={(e) => setJournalClassFilter(e.target.value)}
                aria-label="Filter kelas jurnal"
                className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              >
                <option value="all">Semua Kelas</option>
                {periodClassrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {periodJournals.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center mx-auto">
                <BookOpenCheck className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {periodClassrooms.length === 0
                    ? 'Tambahkan kelas di Data Master terlebih dahulu.'
                    : 'Belum ada jurnal mengajar yang cocok.'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Rekapan kehadiran (H/S/I/A) akan ditarik otomatis jika presensi sudah disimpan.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Mobile card view */}
              <div className="md:hidden divide-y divide-slate-100">
                {periodJournals.map((j) => {
                  const cls = periodClassrooms.find((c) => c.id === j.classroomId);
                  return (
                    <div key={j.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs text-slate-500">
                          <span className="font-semibold text-slate-900">{cls?.name || '-'}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">{formatIndonesianDate(j.date)}</span>
                          <span aria-hidden="true"> · </span>
                          <span>Jam ke-{j.lessonPeriod}</span>
                        </div>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            j.status === 'Terlaksana'
                              ? 'text-emerald-700'
                              : j.status === 'Ditunda'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {j.status}
                        </span>
                      </div>

                      <div>
                        {j.objectiveCode && (
                          <span className="text-xs font-mono font-semibold text-teal-800 mr-1.5">
                            {j.objectiveCode}
                          </span>
                        )}
                        <p className="text-sm font-medium text-slate-900 inline">{j.material}</p>
                        {j.obstacles && (
                          <p className="text-xs text-slate-600 mt-1">Kendala: {j.obstacles}</p>
                        )}
                        {j.followUp && (
                          <p className="text-xs text-slate-600 mt-0.5">Tindak lanjut: {j.followUp}</p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <div className="text-xs font-mono tabular-nums flex items-center gap-2">
                          <span className="text-emerald-700">H {j.presentCount}</span>
                          <span className="text-sky-700">S {j.sickCount}</span>
                          <span className="text-amber-700">I {j.permitCount}</span>
                          <span className="text-rose-700">A {j.absentCount}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openJournalForm(j)}
                            className="inline-flex items-center gap-1 min-h-[38px] px-3 text-xs font-medium text-slate-700 bg-slate-50 rounded-lg"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                open: true,
                                title: `Hapus jurnal ${cls?.name || 'kelas'}?`,
                                description: `Jurnal tanggal ${formatIndonesianDate(j.date)} jam ke-${j.lessonPeriod} akan dihapus.`,
                                onConfirm: () => {
                                  onUpdateWorkspace({
                                    ...workspace,
                                    journals: workspace.journals.filter((x) => x.id !== j.id),
                                  });
                                  onNotify('Jurnal dihapus.');
                                },
                              })
                            }
                            className="inline-flex items-center gap-1 min-h-[38px] px-3 text-xs font-medium text-rose-700 bg-rose-50 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Hapus
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Tanggal / Jam</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3">Materi &amp; Kendala</th>
                      <th className="px-4 py-3 text-center">Kehadiran (H/S/I/A)</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {periodJournals.map((j) => {
                      const cls = periodClassrooms.find((c) => c.id === j.classroomId);
                      return (
                        <tr key={j.id} className="hover:bg-slate-50/70 align-top transition-colors">
                          <td className="px-5 py-3 whitespace-nowrap">
                            <div className="font-mono tabular-nums text-xs font-medium text-slate-900">
                              {formatIndonesianDate(j.date)}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              Jam ke-{j.lessonPeriod}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                            {cls?.name || '-'}
                            {j.objectiveCode && (
                              <div className="text-xs font-mono font-medium text-teal-800 mt-0.5">
                                {j.objectiveCode}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-slate-900">{j.material}</p>
                            {j.obstacles && (
                              <p className="text-xs text-slate-500 mt-0.5">Kendala: {j.obstacles}</p>
                            )}
                            {j.followUp && (
                              <p className="text-xs text-slate-500 mt-0.5">
                                Tindak lanjut: {j.followUp}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center font-mono tabular-nums text-xs whitespace-nowrap">
                            <span className="text-emerald-700 font-medium">{j.presentCount}</span>
                            <span className="text-slate-300 mx-1">/</span>
                            <span className="text-sky-700 font-medium">{j.sickCount}</span>
                            <span className="text-slate-300 mx-1">/</span>
                            <span className="text-amber-700 font-medium">{j.permitCount}</span>
                            <span className="text-slate-300 mx-1">/</span>
                            <span className="text-rose-700 font-medium">{j.absentCount}</span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold ${
                                j.status === 'Terlaksana'
                                  ? 'text-emerald-700'
                                  : j.status === 'Ditunda'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {j.status}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openJournalForm(j)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                              aria-label="Edit jurnal"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmState({
                                  open: true,
                                  title: `Hapus jurnal ${cls?.name || 'kelas'}?`,
                                  description: `Jurnal tanggal ${formatIndonesianDate(j.date)} jam ke-${j.lessonPeriod} akan dihapus.`,
                                  onConfirm: () => {
                                    onUpdateWorkspace({
                                      ...workspace,
                                      journals: workspace.journals.filter((x) => x.id !== j.id),
                                    });
                                    onNotify('Jurnal dihapus.');
                                  },
                                })
                              }
                              className="p-1.5 text-slate-500 hover:text-rose-700 rounded-lg hover:bg-rose-50"
                              aria-label="Hapus jurnal"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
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

      {/* TAB: ABSENSI */}
      {tab === 'absensi' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={resolvedAttClassId}
                onChange={(e) => {
                  setAttClassId(e.target.value);
                  setJustSavedAtt(null);
                }}
                aria-label="Pilih kelas absensi"
                className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              >
                {periodClassrooms.length === 0 && <option value="">Belum ada kelas</option>}
                {periodClassrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              {attSubView === 'input' && (
                <input
                  type="date"
                  value={attDate}
                  onChange={(e) => {
                    setAttDate(e.target.value);
                    setJustSavedAtt(null);
                  }}
                  aria-label="Tanggal absensi"
                  className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl bg-white"
                />
              )}

              <div className="inline-flex p-0.5 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setAttSubView('input')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    attSubView === 'input' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Input Harian
                </button>
                <button
                  type="button"
                  onClick={() => setAttSubView('rekap')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    attSubView === 'rekap' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Rekap Persentase
                </button>
              </div>
            </div>

            {attSubView === 'input' && classStudents.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={markAllPresent}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
                >
                  <CheckCheck className="w-4 h-4" />
                  Semua Hadir
                </button>
                <button
                  type="button"
                  onClick={saveAttendance}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800"
                >
                  <Save className="w-4 h-4" />
                  Simpan Presensi
                </button>
              </div>
            )}
          </div>

          {/* Live summary & post-save shortcut to Jurnal */}
          {attSubView === 'input' && classStudents.length > 0 && (
            <div className="px-5 py-3 border-b border-slate-100 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                <span className="font-sans text-slate-500">
                  {existingAttRecord ? 'Sudah tersimpan' : 'Belum disimpan'}
                  <span aria-hidden="true"> · </span>
                </span>
                <span className="text-emerald-700 font-semibold">Hadir: {liveDraftCounts.h}</span>
                <span className="text-sky-700 font-semibold">Sakit: {liveDraftCounts.s}</span>
                <span className="text-amber-700 font-semibold">Izin: {liveDraftCounts.i}</span>
                <span className="text-rose-700 font-semibold">Alpa: {liveDraftCounts.a}</span>
              </div>

              {justSavedAtt &&
                justSavedAtt.classroomId === resolvedAttClassId &&
                justSavedAtt.date === attDate && (
                  <button
                    type="button"
                    onClick={() =>
                      jumpToJournalForAttendance(justSavedAtt.classroomId, justSavedAtt.date)
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Tersimpan · Catat Jurnal {resolvedAttClassName}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
            </div>
          )}

          {classStudents.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Tambahkan kelas dan siswa terlebih dahulu di Data Master.
            </div>
          ) : attSubView === 'input' ? (
            <>
              {/* Mobile touch-friendly view */}
              <div className="md:hidden divide-y divide-slate-100">
                {classStudents.map((st, idx) => {
                  const status = draftEntries[st.id] || 'H';
                  return (
                    <div key={st.id} className="p-4 space-y-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-xs font-mono tabular-nums text-slate-400 mr-2">
                            {idx + 1}.
                          </span>
                          <span className="font-medium text-slate-900 text-sm">{st.name}</span>
                        </div>
                        <span className="text-xs font-mono text-slate-400 shrink-0">{st.nis}</span>
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        {(
                          [
                            ['H', 'Hadir', 'bg-emerald-700 text-white border-emerald-700'],
                            ['S', 'Sakit', 'bg-sky-700 text-white border-sky-700'],
                            ['I', 'Izin', 'bg-amber-600 text-white border-amber-600'],
                            ['A', 'Alpa', 'bg-rose-700 text-white border-rose-700'],
                          ] as const
                        ).map(([code, label, activeCls]) => (
                          <button
                            key={code}
                            type="button"
                            onClick={() =>
                              setDraftEntries((prev) => ({ ...prev, [st.id]: code }))
                            }
                            aria-pressed={status === code}
                            className={`min-h-[44px] px-2 py-2 rounded-xl border text-xs font-medium flex flex-col items-center justify-center leading-tight transition-colors ${
                              status === code
                                ? activeCls
                                : 'bg-white text-slate-700 border-slate-200 active:bg-slate-100'
                            }`}
                          >
                            <span className="text-sm font-semibold">{code}</span>
                            <span className="text-[11px] opacity-90">{label}</span>
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={draftNotes[st.id] || ''}
                        onChange={(e) =>
                          setDraftNotes((prev) => ({ ...prev, [st.id]: e.target.value }))
                        }
                        placeholder="Catatan keterangan (opsional)..."
                        className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:border-teal-700"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Desktop compact table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3 w-12">No</th>
                      <th className="px-4 py-3">Nama Siswa</th>
                      <th className="px-4 py-3">Status Kehadiran</th>
                      <th className="px-5 py-3">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classStudents.map((st, idx) => {
                      const status = draftEntries[st.id] || 'H';
                      return (
                        <tr key={st.id} className="hover:bg-slate-50/60">
                          <td className="px-5 py-2.5 font-mono tabular-nums text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="font-medium text-slate-900">{st.name}</span>
                            <span className="text-xs font-mono text-slate-400 ml-2">{st.nis}</span>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="inline-flex items-center gap-1">
                              {(
                                [
                                  ['H', 'Hadir', 'bg-emerald-700 text-white border-emerald-700'],
                                  ['S', 'Sakit', 'bg-sky-700 text-white border-sky-700'],
                                  ['I', 'Izin', 'bg-amber-600 text-white border-amber-600'],
                                  ['A', 'Alpa', 'bg-rose-700 text-white border-rose-700'],
                                ] as const
                              ).map(([code, label, activeCls]) => (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={() =>
                                    setDraftEntries((prev) => ({ ...prev, [st.id]: code }))
                                  }
                                  title={label}
                                  className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                                    status === code
                                      ? activeCls
                                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                  }`}
                                >
                                  {code}
                                </button>
                              ))}
                            </div>
                          </td>
                          <td className="px-5 py-2.5">
                            <input
                              type="text"
                              value={draftNotes[st.id] || ''}
                              onChange={(e) =>
                                setDraftNotes((prev) => ({ ...prev, [st.id]: e.target.value }))
                              }
                              placeholder="Opsional..."
                              className="w-full max-w-xs px-2.5 py-1 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              {/* Mobile card summary for Rekap Persentase */}
              <div className="md:hidden divide-y divide-slate-100">
                {attendanceSummary.map((row, idx) => {
                  const isLow = row.total > 0 && row.pct < 80;
                  return (
                    <div key={row.student.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            <span className="font-mono tabular-nums text-xs font-normal text-slate-400 mr-1.5">
                              {idx + 1}.
                            </span>
                            {row.student.name}
                          </p>
                          {isLow && (
                            <p className="text-xs font-medium text-rose-700 mt-0.5">
                              Perlu perhatian (kehadiran di bawah 80%)
                            </p>
                          )}
                        </div>
                        <span
                          className={`text-sm font-mono tabular-nums font-semibold shrink-0 ${
                            row.total > 0 ? getAttendanceTextColor(row.pct) : 'text-slate-400'
                          }`}
                        >
                          {row.total > 0 ? `${row.pct}%` : '-'}
                        </span>
                      </div>

                      <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            row.total > 0 ? getAttendanceBarColor(row.pct) : 'bg-transparent'
                          }`}
                          style={{ width: `${row.total > 0 ? row.pct : 0}%` }}
                        />
                      </div>

                      <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                        <span className="text-emerald-700">H: {row.h}</span>
                        <span className="text-sky-700">S: {row.s}</span>
                        <span className="text-amber-700">I: {row.i}</span>
                        <span className="text-rose-700">A: {row.a}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table with progress bar */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3 w-12">No</th>
                      <th className="px-4 py-3">Nama Siswa</th>
                      <th className="px-4 py-3 text-right">Hadir</th>
                      <th className="px-4 py-3 text-right">Sakit</th>
                      <th className="px-4 py-3 text-right">Izin</th>
                      <th className="px-4 py-3 text-right">Alpa</th>
                      <th className="px-5 py-3 w-56">Tingkat Kehadiran</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attendanceSummary.map((row, idx) => {
                      const isLow = row.total > 0 && row.pct < 80;
                      return (
                        <tr
                          key={row.student.id}
                          className={`hover:bg-slate-50/70 ${isLow ? 'bg-rose-50/30' : ''}`}
                        >
                          <td className="px-5 py-2.5 font-mono tabular-nums text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="font-medium text-slate-900">{row.student.name}</span>
                            {isLow && (
                              <span className="ml-2 text-xs font-medium text-rose-700">
                                · Perlu perhatian
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                            {row.h}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-sky-700">
                            {row.s}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-700">
                            {row.i}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-700">
                            {row.a}
                          </td>
                          <td className="px-5 py-2.5">
                            <div className="flex items-center gap-3">
                              <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    row.total > 0 ? getAttendanceBarColor(row.pct) : 'bg-transparent'
                                  }`}
                                  style={{ width: `${row.total > 0 ? row.pct : 0}%` }}
                                />
                              </div>
                              <span
                                className={`w-10 text-right font-mono tabular-nums text-xs font-semibold ${
                                  row.total > 0
                                    ? getAttendanceTextColor(row.pct)
                                    : 'text-slate-400'
                                }`}
                              >
                                {row.total > 0 ? `${row.pct}%` : '-'}
                              </span>
                            </div>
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

      {/* TAB: CATATAN SIKAP */}
      {tab === 'sikap' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                Catatan Sikap &amp; Kejadian Khusus ({filteredNotes.length})
              </h2>
              <button
                type="button"
                onClick={() => openNoteForm()}
                disabled={periodClassrooms.length === 0}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Tambah Catatan
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={noteSearch}
                  onChange={(e) => setNoteSearch(e.target.value)}
                  placeholder="Cari nama siswa / kejadian..."
                  className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
                {noteSearch && (
                  <button
                    type="button"
                    onClick={() => setNoteSearch('')}
                    className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <select
                value={noteClassFilter}
                onChange={(e) => setNoteClassFilter(e.target.value)}
                aria-label="Filter kelas catatan sikap"
                className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              >
                <option value="all">Semua Kelas</option>
                {periodClassrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={noteCategoryFilter}
                onChange={(e) =>
                  setNoteCategoryFilter(e.target.value as 'all' | IncidentCategory)
                }
                aria-label="Filter kategori catatan sikap"
                className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              >
                <option value="all">Semua Kategori</option>
                <option value="Keaktifan">Keaktifan</option>
                <option value="Prestasi">Prestasi</option>
                <option value="Kedisiplinan">Kedisiplinan</option>
                <option value="Bimbingan Khusus">Bimbingan Khusus</option>
              </select>

              <select
                value={noteStatusFilter}
                onChange={(e) =>
                  setNoteStatusFilter(e.target.value as 'all' | 'Dipantau' | 'Selesai')
                }
                aria-label="Filter status catatan sikap"
                className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
              >
                <option value="all">Semua Status</option>
                <option value="Dipantau">Dipantau</option>
                <option value="Selesai">Selesai</option>
              </select>
            </div>
          </div>

          {filteredNotes.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
                <MessageSquareText className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {allPeriodNotes.length === 0
                    ? 'Belum ada catatan observasi siswa.'
                    : 'Tidak ada catatan yang cocok dengan filter.'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Catat prestasi, keaktifan, kedisiplinan, atau kebutuhan bimbingan khusus siswa.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Mobile card view */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredNotes.map((n) => {
                  const cls = periodClassrooms.find((c) => c.id === n.classroomId);
                  const stu = workspace.students.find((s) => s.id === n.studentId);
                  return (
                    <div key={n.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">{stu?.name || '-'}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            <span>{cls?.name || '-'}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono tabular-nums">
                              {formatIndonesianDate(n.date)}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span className={`font-medium ${CATEGORY_TEXT_COLOR[n.category]}`}>
                              {n.category}
                            </span>
                          </p>
                        </div>
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            n.status === 'Selesai' ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {n.status}
                        </span>
                      </div>
                      <p className="text-sm text-slate-800 leading-relaxed">{n.description}</p>
                      {n.followUp && (
                        <p className="text-xs text-slate-600">Tindak lanjut: {n.followUp}</p>
                      )}
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => openNoteForm(n)}
                          className="inline-flex items-center gap-1 min-h-[38px] px-3 text-xs font-medium text-slate-700 bg-slate-50 rounded-lg"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              open: true,
                              title: `Hapus catatan ${stu?.name || 'siswa'}?`,
                              description: `Catatan tanggal ${formatIndonesianDate(n.date)} akan dihapus.`,
                              onConfirm: () => {
                                onUpdateWorkspace({
                                  ...workspace,
                                  studentNotes: workspace.studentNotes.filter((x) => x.id !== n.id),
                                });
                                onNotify('Catatan dihapus.');
                              },
                            })
                          }
                          className="inline-flex items-center gap-1 min-h-[38px] px-3 text-xs font-medium text-rose-700 bg-rose-50 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Hapus
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Tanggal</th>
                      <th className="px-4 py-3">Siswa &amp; Kelas</th>
                      <th className="px-4 py-3">Kategori</th>
                      <th className="px-4 py-3">Deskripsi &amp; Tindak Lanjut</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredNotes.map((n) => {
                      const cls = periodClassrooms.find((c) => c.id === n.classroomId);
                      const stu = workspace.students.find((s) => s.id === n.studentId);
                      return (
                        <tr key={n.id} className="hover:bg-slate-50/70 align-top transition-colors">
                          <td className="px-5 py-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                            {formatIndonesianDate(n.date)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-medium text-slate-900">{stu?.name || '-'}</div>
                            <div className="text-xs text-slate-500">{cls?.name || '-'}</div>
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                            <span className={CATEGORY_TEXT_COLOR[n.category]}>{n.category}</span>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-slate-800">{n.description}</p>
                            {n.followUp && (
                              <p className="text-xs text-slate-500 mt-0.5">
                                Tindak lanjut: {n.followUp}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs font-semibold">
                            <span
                              className={
                                n.status === 'Selesai' ? 'text-emerald-700' : 'text-amber-700'
                              }
                            >
                              {n.status}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openNoteForm(n)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                              aria-label={`Edit catatan ${stu?.name || ''}`}
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmState({
                                  open: true,
                                  title: `Hapus catatan ${stu?.name || 'siswa'}?`,
                                  description: `Catatan tanggal ${formatIndonesianDate(n.date)} akan dihapus.`,
                                  onConfirm: () => {
                                    onUpdateWorkspace({
                                      ...workspace,
                                      studentNotes: workspace.studentNotes.filter(
                                        (x) => x.id !== n.id
                                      ),
                                    });
                                    onNotify('Catatan dihapus.');
                                  },
                                })
                              }
                              className="p-1.5 text-slate-500 hover:text-rose-700 rounded-lg hover:bg-rose-50"
                              aria-label={`Hapus catatan ${stu?.name || ''}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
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

      {/* MODAL: JURNAL */}
      <Modal
        open={journalModal}
        onClose={() => setJournalModal(false)}
        title={editingJournal ? 'Edit Jurnal Mengajar' : 'Catat Jurnal Mengajar'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={saveJournal} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Tanggal</label>
              <input
                type="date"
                required
                value={jDate}
                onChange={(e) => setJDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Jam Ke-</label>
              <input
                type="text"
                required
                value={jLessonPeriod}
                onChange={(e) => setJLessonPeriod(e.target.value)}
                placeholder="1-2"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Kelas</label>
              <select
                required
                value={jClassId}
                onChange={(e) => setJClassId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {periodClassrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {terms.codeLabel} Terkait
              </label>
              <input
                type="text"
                list="journal-objective-codes"
                value={jCode}
                onChange={(e) => setJCode(e.target.value)}
                placeholder={terms.codePlaceholder}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
              <datalist id="journal-objective-codes">
                {periodObjectives.map((o) => (
                  <option key={o.id} value={o.code}>
                    {o.topic}
                  </option>
                ))}
              </datalist>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Materi yang Dibahas
            </label>
            <textarea
              rows={2}
              required
              value={jMaterial}
              onChange={(e) => setJMaterial(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Kendala / Refleksi
            </label>
            <textarea
              rows={2}
              value={jObstacles}
              onChange={(e) => setJObstacles(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Tindak Lanjut</label>
            <input
              type="text"
              value={jFollowUp}
              onChange={(e) => setJFollowUp(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Status Keterlaksanaan
            </label>
            <select
              value={jStatus}
              onChange={(e) => setJStatus(e.target.value as 'Terlaksana' | 'Ditunda' | 'Diganti')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="Terlaksana">Terlaksana</option>
              <option value="Ditunda">Ditunda</option>
              <option value="Diganti">Diganti</option>
            </select>
          </div>
          <p className="text-xs text-slate-500">
            Jumlah kehadiran (H/S/I/A) akan ditarik otomatis jika presensi kelas dan tanggal ini sudah disimpan.
          </p>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setJournalModal(false)}
              className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Simpan Jurnal
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: CATATAN SIKAP */}
      <Modal
        open={noteModal}
        onClose={() => setNoteModal(false)}
        title={editingNote ? 'Edit Catatan Sikap' : 'Tambah Catatan Sikap'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={saveNote} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Tanggal</label>
              <input
                type="date"
                required
                value={nDate}
                onChange={(e) => setNDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Kategori</label>
              <select
                value={nCategory}
                onChange={(e) => setNCategory(e.target.value as IncidentCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Keaktifan">Keaktifan</option>
                <option value="Prestasi">Prestasi</option>
                <option value="Kedisiplinan">Kedisiplinan</option>
                <option value="Bimbingan Khusus">Bimbingan Khusus</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Kelas</label>
              <select
                required
                value={nClassId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setNClassId(cid);
                  setNStudentId(workspace.students.find((s) => s.classroomId === cid)?.id || '');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {periodClassrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Siswa</label>
              <select
                required
                value={nStudentId}
                onChange={(e) => setNStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {noteModalStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Deskripsi Kejadian / Sikap
            </label>
            <textarea
              rows={2}
              required
              value={nDesc}
              onChange={(e) => setNDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Tindak Lanjut</label>
            <textarea
              rows={2}
              value={nFollowUp}
              onChange={(e) => setNFollowUp(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
            <select
              value={nStatus}
              onChange={(e) => setNStatus(e.target.value as 'Dipantau' | 'Selesai')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="Dipantau">Dipantau</option>
              <option value="Selesai">Selesai</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setNoteModal(false)}
              className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Simpan Catatan
            </button>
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
