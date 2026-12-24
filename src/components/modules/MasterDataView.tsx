import React, { useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Pencil,
  Plus,
  School,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  AcademicEvent,
  CalendarEventType,
  Classroom,
  DayOfWeek,
  Student,
  TeacherProfile,
  TeacherWorkspaceData,
  TeachingSchedule,
} from '../../types';
import { CURRICULUM_TERMS } from '../../lib/curriculum';
import {
  createId,
  downloadCsv,
  downloadXlsx,
  formatIndonesianDate,
  getTodayISO,
  getTodayIndonesianDay,
  parseCsvLine,
} from '../../lib/utils';
import { Modal } from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface MasterDataViewProps {
  teacher: TeacherProfile;
  workspace: TeacherWorkspaceData;
  activePeriodId: string;
  initialTab?: string;
  onUpdateWorkspace: (next: TeacherWorkspaceData) => void;
  onNotify: (msg: string) => void;
}

const DAYS: DayOfWeek[] = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const EVENT_TYPE_META: Record<
  CalendarEventType,
  { label: string; dot: string; text: string }
> = {
  efektif: { label: 'Hari Efektif', dot: 'bg-emerald-500', text: 'text-emerald-700' },
  libur: { label: 'Libur Sekolah', dot: 'bg-rose-500', text: 'text-rose-700' },
  ujian: { label: 'Ujian / Asesmen', dot: 'bg-amber-500', text: 'text-amber-700' },
  kegiatan: { label: 'Kegiatan Sekolah', dot: 'bg-sky-500', text: 'text-sky-700' },
};

export function MasterDataView({
  teacher,
  workspace,
  activePeriodId,
  initialTab = 'kelas',
  onUpdateWorkspace,
  onNotify,
}: MasterDataViewProps) {
  const terms = CURRICULUM_TERMS[teacher.curriculum];
  const todayISO = getTodayISO();
  const todayDay = getTodayIndonesianDay();

  const [tab, setTab] = useState<'kelas' | 'siswa' | 'jadwal' | 'kalender'>(
    (['kelas', 'siswa', 'jadwal', 'kalender'].includes(initialTab)
      ? initialTab
      : 'kelas') as 'kelas' | 'siswa' | 'jadwal' | 'kalender'
  );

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

  const studentCountByClass = useMemo(() => {
    const map = new Map<string, number>();
    periodStudents.forEach((s) => {
      map.set(s.classroomId, (map.get(s.classroomId) || 0) + 1);
    });
    return map;
  }, [periodStudents]);

  const genderCounts = useMemo(() => {
    let male = 0;
    let female = 0;
    periodStudents.forEach((s) => {
      if (s.gender === 'P') female++;
      else male++;
    });
    return { male, female };
  }, [periodStudents]);

  const availableLevels = useMemo(
    () =>
      Array.from(
        new Set(periodClassrooms.map((c) => c.level?.trim()).filter(Boolean))
      ) as string[],
    [periodClassrooms]
  );

  // Confirm delete state
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }>({ open: false, title: '', description: '', onConfirm: () => {} });

  // ----- KELAS -----
  const [kelasLevelFilter, setKelasLevelFilter] = useState('all');
  const [kelasModal, setKelasModal] = useState(false);
  const [editingKelas, setEditingKelas] = useState<Classroom | null>(null);
  const [kName, setKName] = useState('');
  const [kLevel, setKLevel] = useState('');
  const [kHomeroom, setKHomeroom] = useState('');
  const [kRoom, setKRoom] = useState('');
  const [kTarget, setKTarget] = useState(75);

  const visibleClassrooms = useMemo(() => {
    if (kelasLevelFilter === 'all' || !availableLevels.includes(kelasLevelFilter)) {
      return periodClassrooms;
    }
    return periodClassrooms.filter((c) => c.level?.trim() === kelasLevelFilter);
  }, [periodClassrooms, kelasLevelFilter, availableLevels]);

  const openKelasForm = (cls?: Classroom) => {
    setEditingKelas(cls || null);
    setKName(cls?.name || '');
    setKLevel(cls?.level || '');
    setKHomeroom(cls?.homeroomTeacher || '');
    setKRoom(cls?.room || '');
    setKTarget(cls?.targetScore ?? 75);
    setKelasModal(true);
  };

  const saveKelas = (e: React.FormEvent) => {
    e.preventDefault();
    if (!kName.trim()) return;
    if (editingKelas) {
      const nextClassrooms = workspace.classrooms.map((c) =>
        c.id === editingKelas.id
          ? {
              ...c,
              name: kName.trim(),
              level: kLevel.trim(),
              homeroomTeacher: kHomeroom.trim(),
              room: kRoom.trim(),
              targetScore: Number(kTarget) || 75,
            }
          : c
      );
      onUpdateWorkspace({ ...workspace, classrooms: nextClassrooms });
      onNotify(`Data kelas ${kName.trim()} diperbarui.`);
    } else {
      const newCls: Classroom = {
        id: createId('kls'),
        periodId: activePeriodId,
        name: kName.trim(),
        level: kLevel.trim(),
        homeroomTeacher: kHomeroom.trim(),
        room: kRoom.trim(),
        targetScore: Number(kTarget) || 75,
      };
      onUpdateWorkspace({ ...workspace, classrooms: [...workspace.classrooms, newCls] });
      onNotify(`Kelas ${newCls.name} ditambahkan.`);
    }
    setKelasModal(false);
  };

  const jumpToClassStudents = (classroomId: string) => {
    setSelectedClassFilter(classroomId);
    setStudentSearch('');
    setStudentPage(1);
    setTab('siswa');
  };

  // ----- SISWA -----
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [studentSearch, setStudentSearch] = useState('');
  const [studentPage, setStudentPage] = useState(1);
  const [studentPageSize, setStudentPageSize] = useState(30);
  const [siswaModal, setSiswaModal] = useState(false);
  const [editingSiswa, setEditingSiswa] = useState<Student | null>(null);
  const [sName, setSName] = useState('');
  const [sNis, setSNis] = useState('');
  const [sNisn, setSNisn] = useState('');
  const [sGender, setSGender] = useState<'L' | 'P'>('L');
  const [sClassId, setSClassId] = useState('');
  const [sContact, setSContact] = useState('');
  const [sNotes, setSNotes] = useState('');
  const csvInputRef = useRef<HTMLInputElement>(null);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return periodStudents
      .filter((s) => selectedClassFilter === 'all' || s.classroomId === selectedClassFilter)
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.nisn.toLowerCase().includes(q)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [periodStudents, selectedClassFilter, studentSearch]);

  const totalStudentPages = Math.max(1, Math.ceil(filteredStudents.length / studentPageSize));
  const safeStudentPage = Math.min(studentPage, totalStudentPages);
  const paginatedStudents = useMemo(() => {
    const start = (safeStudentPage - 1) * studentPageSize;
    return filteredStudents.slice(start, start + studentPageSize);
  }, [filteredStudents, safeStudentPage, studentPageSize]);

  const pageStartIndex = (safeStudentPage - 1) * studentPageSize;

  const openSiswaForm = (st?: Student) => {
    setEditingSiswa(st || null);
    setSName(st?.name || '');
    setSNis(st?.nis || '');
    setSNisn(st?.nisn || '');
    setSGender(st?.gender || 'L');
    setSClassId(
      st?.classroomId ||
        (selectedClassFilter !== 'all' ? selectedClassFilter : periodClassrooms[0]?.id || '')
    );
    setSContact(st?.parentContact || '');
    setSNotes(st?.notes || '');
    setSiswaModal(true);
  };

  const saveSiswa = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim() || !sClassId) return;
    if (editingSiswa) {
      onUpdateWorkspace({
        ...workspace,
        students: workspace.students.map((s) =>
          s.id === editingSiswa.id
            ? {
                ...s,
                name: sName.trim(),
                nis: sNis.trim(),
                nisn: sNisn.trim(),
                gender: sGender,
                classroomId: sClassId,
                parentContact: sContact.trim(),
                notes: sNotes.trim(),
              }
            : s
        ),
      });
      onNotify(`Data siswa ${sName.trim()} diperbarui.`);
    } else {
      const next: Student = {
        id: createId('sis'),
        classroomId: sClassId,
        nis: sNis.trim(),
        nisn: sNisn.trim(),
        name: sName.trim(),
        gender: sGender,
        parentContact: sContact.trim(),
        notes: sNotes.trim(),
      };
      onUpdateWorkspace({ ...workspace, students: [...workspace.students, next] });
      onNotify(`Siswa ${next.name} ditambahkan.`);
    }
    setSiswaModal(false);
  };

  const handleExportStudentsCsv = () => {
    const rows = filteredStudents.map((s, idx) => {
      const clsName = periodClassrooms.find((c) => c.id === s.classroomId)?.name || '';
      return [idx + 1, clsName, s.nis, s.nisn, s.name, s.gender, s.parentContact, s.notes];
    });
    void downloadXlsx(
      'data-siswa',
      ['No', 'Kelas', 'NIS', 'NISN', 'Nama Lengkap', 'L/P', 'Kontak Orang Tua', 'Catatan'],
      rows,
      'Data Siswa'
    )
      .then(() => onNotify('Daftar siswa berhasil di-export ke Excel (.xlsx).'))
      .catch(() => onNotify('Gagal membuat file Excel.'));
  };

  const handleDownloadStudentTemplate = () => {
    downloadCsv(
      'template-import-siswa.csv',
      ['Kelas', 'NIS', 'NISN', 'Nama Lengkap', 'L/P', 'Kontak Orang Tua', 'Catatan'],
      [
        [
          periodClassrooms[0]?.name || 'VIII-A',
          '240101',
          '0091234567',
          'Nama Siswa Contoh',
          'L',
          '08123456789',
          '',
        ],
      ]
    );
  };

  const handleImportStudentsCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (periodClassrooms.length === 0) {
      onNotify('Tambahkan minimal 1 kelas terlebih dahulu sebelum import siswa.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '').replace(/^\uFEFF/, '');
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        onNotify('File CSV tidak memiliki baris data siswa.');
        return;
      }
      const imported: Student[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = parseCsvLine(lines[i]);
        const [clsLabel, nis, nisn, nm, lp, contact, note] = cols;
        if (!nm) continue;
        const matchedCls = periodClassrooms.find(
          (c) => c.name.toLowerCase() === (clsLabel || '').toLowerCase()
        );
        const fallbackClsId =
          selectedClassFilter !== 'all' ? selectedClassFilter : periodClassrooms[0].id;
        imported.push({
          id: createId('sis'),
          classroomId: matchedCls?.id || fallbackClsId,
          nis: nis || '',
          nisn: nisn || '',
          name: nm,
          gender: (lp || 'L').toUpperCase().startsWith('P') ? 'P' : 'L',
          parentContact: contact || '',
          notes: note || '',
        });
      }
      if (imported.length === 0) {
        onNotify('Tidak ada baris siswa valid yang ditemukan.');
      } else {
        onUpdateWorkspace({
          ...workspace,
          students: [...workspace.students, ...imported],
        });
        setStudentPage(1);
        onNotify(`${imported.length} data siswa berhasil diimpor.`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // ----- JADWAL -----
  const [jadwalModal, setJadwalModal] = useState(false);
  const [editingJadwal, setEditingJadwal] = useState<TeachingSchedule | null>(null);
  const [jDay, setJDay] = useState<DayOfWeek>('Senin');
  const [jPeriod, setJPeriod] = useState('1-2');
  const [jStart, setJStart] = useState('07:00');
  const [jEnd, setJEnd] = useState('08:20');
  const [jClassId, setJClassId] = useState('');
  const [jRoom, setJRoom] = useState('');
  const [jNote, setJNote] = useState('');

  const periodSchedules = useMemo(
    () => workspace.schedules.filter((s) => s.periodId === activePeriodId),
    [workspace.schedules, activePeriodId]
  );

  const todayScheduleCount = useMemo(
    () => periodSchedules.filter((s) => s.day === todayDay).length,
    [periodSchedules, todayDay]
  );

  const openJadwalForm = (sch?: TeachingSchedule, presetDay?: DayOfWeek) => {
    setEditingJadwal(sch || null);
    setJDay(sch?.day || presetDay || todayDay);
    setJPeriod(sch?.lessonPeriod || '1-2');
    setJStart(sch?.startTime || '07:00');
    setJEnd(sch?.endTime || '08:20');
    setJClassId(sch?.classroomId || periodClassrooms[0]?.id || '');
    setJRoom(sch?.room || '');
    setJNote(sch?.note || '');
    setJadwalModal(true);
  };

  const saveJadwal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jClassId) return;
    if (editingJadwal) {
      onUpdateWorkspace({
        ...workspace,
        schedules: workspace.schedules.map((s) =>
          s.id === editingJadwal.id
            ? {
                ...s,
                day: jDay,
                lessonPeriod: jPeriod.trim(),
                startTime: jStart,
                endTime: jEnd,
                classroomId: jClassId,
                room: jRoom.trim(),
                note: jNote.trim(),
              }
            : s
        ),
      });
      onNotify('Jadwal mengajar diperbarui.');
    } else {
      onUpdateWorkspace({
        ...workspace,
        schedules: [
          ...workspace.schedules,
          {
            id: createId('jdw'),
            periodId: activePeriodId,
            day: jDay,
            lessonPeriod: jPeriod.trim(),
            startTime: jStart,
            endTime: jEnd,
            classroomId: jClassId,
            room: jRoom.trim(),
            note: jNote.trim(),
          },
        ],
      });
      onNotify('Jadwal mengajar ditambahkan.');
    }
    setJadwalModal(false);
  };

  // ----- KALENDER -----
  const [eventTypeFilter, setEventTypeFilter] = useState<'all' | CalendarEventType>('all');
  const [eventModal, setEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<AcademicEvent | null>(null);
  const [eTitle, setETitle] = useState('');
  const [eStart, setEStart] = useState(getTodayISO());
  const [eEnd, setEEnd] = useState(getTodayISO());
  const [eType, setEType] = useState<CalendarEventType>('efektif');
  const [eDesc, setEDesc] = useState('');

  const periodEvents = useMemo(
    () =>
      workspace.events
        .filter((e) => e.periodId === activePeriodId)
        .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [workspace.events, activePeriodId]
  );

  const filteredEvents = useMemo(
    () =>
      eventTypeFilter === 'all'
        ? periodEvents
        : periodEvents.filter((e) => e.type === eventTypeFilter),
    [periodEvents, eventTypeFilter]
  );

  const upcomingEventsCount = useMemo(
    () => periodEvents.filter((e) => (e.endDate || e.startDate) >= todayISO).length,
    [periodEvents, todayISO]
  );

  const openEventForm = (ev?: AcademicEvent) => {
    setEditingEvent(ev || null);
    setETitle(ev?.title || '');
    setEStart(ev?.startDate || getTodayISO());
    setEEnd(ev?.endDate || getTodayISO());
    setEType(ev?.type || 'efektif');
    setEDesc(ev?.description || '');
    setEventModal(true);
  };

  const saveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eTitle.trim()) return;
    if (editingEvent) {
      onUpdateWorkspace({
        ...workspace,
        events: workspace.events.map((ev) =>
          ev.id === editingEvent.id
            ? {
                ...ev,
                title: eTitle.trim(),
                startDate: eStart,
                endDate: eEnd || eStart,
                type: eType,
                description: eDesc.trim(),
              }
            : ev
        ),
      });
      onNotify('Agenda kalender diperbarui.');
    } else {
      onUpdateWorkspace({
        ...workspace,
        events: [
          ...workspace.events,
          {
            id: createId('evt'),
            periodId: activePeriodId,
            title: eTitle.trim(),
            startDate: eStart,
            endDate: eEnd || eStart,
            type: eType,
            description: eDesc.trim(),
          },
        ],
      });
      onNotify('Agenda kalender ditambahkan.');
    }
    setEventModal(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Data Master</h1>
        <p className="text-sm text-slate-500 mt-1">
          Kelola rombongan belajar, daftar siswa, jadwal mengajar mingguan, dan kalender akademik.
        </p>
      </div>

      {/* Cohesive 4-column interactive summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setTab('kelas')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'kelas'
              ? 'border-teal-400 shadow-sm'
              : 'border-slate-200 hover:border-teal-200'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <School className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Kelas &amp; Rombel</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {periodClassrooms.length}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {availableLevels.length > 0 ? `${availableLevels.length} tingkat` : 'Belum dikelompokkan'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('siswa')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'siswa'
              ? 'border-sky-400 shadow-sm'
              : 'border-slate-200 hover:border-sky-200'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Total Siswa</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {periodStudents.length}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
              {genderCounts.male} L · {genderCounts.female} P
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('jadwal')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'jadwal'
              ? 'border-emerald-400 shadow-sm'
              : 'border-slate-200 hover:border-emerald-200'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Jadwal / Minggu</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {periodSchedules.length}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {todayScheduleCount} sesi hari {todayDay}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTab('kalender')}
          className={`text-left bg-white border rounded-2xl p-4 sm:p-5 transition-all flex items-start gap-3 ${
            tab === 'kalender'
              ? 'border-amber-400 shadow-sm'
              : 'border-slate-200 hover:border-amber-200'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Agenda Kalender</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5 leading-tight">
              {periodEvents.length}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {upcomingEventsCount} mendatang
            </p>
          </div>
        </button>
      </div>

      {/* Segmented tabs */}
      <div className="overflow-x-auto pb-0.5">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          {(
            [
              ['kelas', 'Kelas & Rombel'],
              ['siswa', 'Data Siswa'],
              ['jadwal', 'Jadwal Mengajar'],
              ['kalender', 'Kalender Akademik'],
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

      {/* TAB: KELAS */}
      {tab === 'kelas' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                Daftar Kelas ({visibleClassrooms.length})
              </h2>
              {availableLevels.length > 1 && (
                <select
                  value={kelasLevelFilter}
                  onChange={(e) => setKelasLevelFilter(e.target.value)}
                  aria-label="Filter tingkat kelas"
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
                >
                  <option value="all">Semua Tingkat ({periodClassrooms.length})</option>
                  {availableLevels.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <button
              type="button"
              onClick={() => openKelasForm()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambah Kelas
            </button>
          </div>

          {visibleClassrooms.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
                <School className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  Belum ada kelas pada semester ini.
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Tambahkan kelas yang Anda ampu, misalnya VII-A, VIII-B, atau X-1, untuk mulai mengelola siswa dan jadwal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openKelasForm()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800"
              >
                <Plus className="w-4 h-4" />
                Tambah Kelas Pertama
              </button>
            </div>
          ) : (
            <>
              {/* Mobile card list */}
              <div className="md:hidden divide-y divide-slate-100">
                {visibleClassrooms.map((cls) => {
                  const count = studentCountByClass.get(cls.id) || 0;
                  return (
                    <div key={cls.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-slate-900">{cls.name}</h3>
                          <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                            <span>{cls.level || 'Tingkat belum diatur'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{cls.room || 'Ruang belum diatur'}</span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => jumpToClassStudents(cls.id)}
                          className="text-xs font-medium text-teal-700 bg-teal-50 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0"
                        >
                          <span className="font-mono tabular-nums font-semibold">{count}</span> siswa
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                        <span>Wali: {cls.homeroomTeacher || '-'}</span>
                        <span className="font-mono tabular-nums">
                          {terms.masteryLabel}: <strong className="text-slate-900">{cls.targetScore}</strong>
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => openKelasForm(cls)}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 rounded-lg"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              open: true,
                              title: `Hapus kelas ${cls.name}?`,
                              description:
                                'Siswa dan jadwal yang terhubung dengan kelas ini juga akan dihapus dari semester aktif.',
                              onConfirm: () => {
                                onUpdateWorkspace({
                                  ...workspace,
                                  classrooms: workspace.classrooms.filter((c) => c.id !== cls.id),
                                  students: workspace.students.filter((s) => s.classroomId !== cls.id),
                                  schedules: workspace.schedules.filter((s) => s.classroomId !== cls.id),
                                });
                                onNotify(`Kelas ${cls.name} dihapus.`);
                              },
                            })
                          }
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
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
                      <th className="px-5 py-3">Nama Kelas</th>
                      <th className="px-4 py-3">{terms.levelLabel}</th>
                      <th className="px-4 py-3">Wali Kelas</th>
                      <th className="px-4 py-3">Ruang</th>
                      <th className="px-4 py-3 text-right">{terms.masteryLabel}</th>
                      <th className="px-4 py-3 text-right">Siswa</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleClassrooms.map((cls) => {
                      const count = studentCountByClass.get(cls.id) || 0;
                      return (
                        <tr key={cls.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-5 py-3 font-semibold text-slate-900">{cls.name}</td>
                          <td className="px-4 py-3 text-slate-600">{cls.level || '-'}</td>
                          <td className="px-4 py-3 text-slate-600">{cls.homeroomTeacher || '-'}</td>
                          <td className="px-4 py-3 text-slate-600">{cls.room || '-'}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                            {cls.targetScore}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => jumpToClassStudents(cls.id)}
                              className="inline-flex items-center gap-1 text-xs font-mono tabular-nums font-semibold text-teal-700 hover:text-teal-900 hover:underline"
                              title={`Lihat daftar siswa kelas ${cls.name}`}
                            >
                              {count} siswa
                            </button>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openKelasForm(cls)}
                                className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                                aria-label={`Edit ${cls.name}`}
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmState({
                                    open: true,
                                    title: `Hapus kelas ${cls.name}?`,
                                    description:
                                      'Siswa dan jadwal yang terhubung dengan kelas ini juga akan dihapus dari semester aktif.',
                                    onConfirm: () => {
                                      onUpdateWorkspace({
                                        ...workspace,
                                        classrooms: workspace.classrooms.filter((c) => c.id !== cls.id),
                                        students: workspace.students.filter((s) => s.classroomId !== cls.id),
                                        schedules: workspace.schedules.filter((s) => s.classroomId !== cls.id),
                                      });
                                      onNotify(`Kelas ${cls.name} dihapus.`);
                                    },
                                  })
                                }
                                className="p-2 text-slate-500 hover:text-rose-700 rounded-lg hover:bg-rose-50"
                                aria-label={`Hapus ${cls.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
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

      {/* TAB: SISWA */}
      {tab === 'siswa' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => {
                    setStudentSearch(e.target.value);
                    setStudentPage(1);
                  }}
                  placeholder="Cari nama, NIS, atau NISN..."
                  className="w-full pl-9 pr-8 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
                {studentSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setStudentSearch('');
                      setStudentPage(1);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={selectedClassFilter}
                  onChange={(e) => {
                    setSelectedClassFilter(e.target.value);
                    setStudentPage(1);
                  }}
                  aria-label="Filter kelas siswa"
                  className="flex-1 sm:flex-none px-3 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                >
                  <option value="all">Semua Kelas ({periodStudents.length})</option>
                  {periodClassrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({studentCountByClass.get(c.id) || 0})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-xs text-slate-500">
                <span className="font-mono tabular-nums font-semibold text-slate-700">
                  {filteredStudents.length}
                </span>{' '}
                siswa ditemukan
                {selectedClassFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClassFilter('all');
                      setStudentPage(1);
                    }}
                    className="ml-2 text-teal-700 font-medium hover:underline"
                  >
                    Tampilkan semua kelas
                  </button>
                )}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={handleImportStudentsCsv}
                />
                <button
                  type="button"
                  onClick={handleDownloadStudentTemplate}
                  className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                >
                  Template CSV
                </button>
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Upload className="w-4 h-4" />
                  Import CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportStudentsCsv}
                  disabled={filteredStudents.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  Export
                </button>
                <button
                  type="button"
                  onClick={() => openSiswaForm()}
                  disabled={periodClassrooms.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Tambah Siswa
                </button>
              </div>
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center mx-auto">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {periodClassrooms.length === 0
                    ? 'Tambahkan kelas terlebih dahulu sebelum mengisi data siswa.'
                    : 'Belum ada data siswa yang cocok.'}
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  {periodClassrooms.length === 0
                    ? 'Buka tab Kelas & Rombel untuk membuat kelas pertama.'
                    : 'Gunakan Import CSV untuk memasukkan ratusan siswa sekaligus dari Excel, atau tambah satu per satu.'}
                </p>
              </div>
              {periodClassrooms.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => csvInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-xl hover:bg-teal-100"
                  >
                    <Upload className="w-4 h-4" />
                    Import CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => openSiswaForm()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800"
                  >
                    <Plus className="w-4 h-4" />
                    Tambah Siswa
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Mobile card list (paginated) */}
              <div className="md:hidden divide-y divide-slate-100">
                {paginatedStudents.map((st, idx) => {
                  const cls = periodClassrooms.find((c) => c.id === st.classroomId);
                  return (
                    <div key={st.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            <span className="font-mono tabular-nums text-xs text-slate-400 font-normal mr-1.5">
                              {pageStartIndex + idx + 1}.
                            </span>
                            {st.name}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                            <span className="font-medium text-teal-700">{cls?.name || '-'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{st.gender === 'P' ? 'Perempuan' : 'Laki-laki'}</span>
                            {st.nis && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">NIS {st.nis}</span>
                              </>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openSiswaForm(st)}
                            className="p-2 min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg bg-slate-50"
                            aria-label={`Edit ${st.name}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmState({
                                open: true,
                                title: `Hapus siswa ${st.name}?`,
                                description: 'Data siswa ini akan dihapus dari daftar kelas.',
                                onConfirm: () => {
                                  onUpdateWorkspace({
                                    ...workspace,
                                    students: workspace.students.filter((x) => x.id !== st.id),
                                  });
                                  onNotify(`Siswa ${st.name} dihapus.`);
                                },
                              })
                            }
                            className="p-2 min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-rose-600 hover:text-rose-800 rounded-lg bg-rose-50"
                            aria-label={`Hapus ${st.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      {(st.nisn || st.parentContact) && (
                        <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                          {st.nisn && <span>NISN: {st.nisn}</span>}
                          {st.parentContact && (
                            <a
                              href={`tel:${st.parentContact.replace(/[^+\d]/g, '')}`}
                              className="text-sky-700 hover:underline"
                            >
                              Ortu: {st.parentContact}
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop table (paginated) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3 w-12">No</th>
                      <th className="px-4 py-3">Nama Lengkap</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3">NIS</th>
                      <th className="px-4 py-3">NISN</th>
                      <th className="px-4 py-3">L/P</th>
                      <th className="px-4 py-3">Kontak Ortu</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedStudents.map((st, idx) => {
                      const cls = periodClassrooms.find((c) => c.id === st.classroomId);
                      return (
                        <tr key={st.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-5 py-2.5 font-mono tabular-nums text-slate-500">
                            {pageStartIndex + idx + 1}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">{st.name}</td>
                          <td className="px-4 py-2.5 text-teal-800 font-medium">{cls?.name || '-'}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600">
                            {st.nis || '-'}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-slate-600">
                            {st.nisn || '-'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{st.gender}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-slate-600">
                            {st.parentContact || '-'}
                          </td>
                          <td className="px-5 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openSiswaForm(st)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                                aria-label={`Edit ${st.name}`}
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmState({
                                    open: true,
                                    title: `Hapus siswa ${st.name}?`,
                                    description: 'Data siswa ini akan dihapus dari daftar kelas.',
                                    onConfirm: () => {
                                      onUpdateWorkspace({
                                        ...workspace,
                                        students: workspace.students.filter((x) => x.id !== st.id),
                                      });
                                      onNotify(`Siswa ${st.name} dihapus.`);
                                    },
                                  })
                                }
                                className="p-1.5 text-slate-500 hover:text-rose-700 rounded-lg hover:bg-rose-50"
                                aria-label={`Hapus ${st.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination bar */}
              <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    Menampilkan{' '}
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {pageStartIndex + 1}–{Math.min(pageStartIndex + studentPageSize, filteredStudents.length)}
                    </span>{' '}
                    dari{' '}
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {filteredStudents.length}
                    </span>{' '}
                    siswa
                  </span>
                  <select
                    value={studentPageSize}
                    onChange={(e) => {
                      setStudentPageSize(Number(e.target.value));
                      setStudentPage(1);
                    }}
                    aria-label="Jumlah siswa per halaman"
                    className="px-2 py-1 border border-slate-200 rounded-md bg-white text-xs text-slate-700"
                  >
                    <option value={25}>25 / halaman</option>
                    <option value={30}>30 / halaman</option>
                    <option value={50}>50 / halaman</option>
                    <option value={100}>100 / halaman</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeStudentPage <= 1}
                    onClick={() => setStudentPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 min-h-[36px] px-3 bg-white border border-slate-300 rounded-lg font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Sebelumnya
                  </button>
                  <span className="font-mono tabular-nums px-1.5 text-slate-700">
                    {safeStudentPage} / {totalStudentPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeStudentPage >= totalStudentPages}
                    onClick={() => setStudentPage((p) => Math.min(totalStudentPages, p + 1))}
                    className="inline-flex items-center gap-1 min-h-[36px] px-3 bg-white border border-slate-300 rounded-lg font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Berikutnya
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB: JADWAL */}
      {tab === 'jadwal' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              Total{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {periodSchedules.length}
              </span>{' '}
              sesi mengajar per minggu · Hari ini{' '}
              <span className="font-semibold text-teal-700">{todayDay}</span> ({todayScheduleCount} sesi).
            </p>
            <button
              type="button"
              onClick={() => openJadwalForm()}
              disabled={periodClassrooms.length === 0}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambah Jadwal
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {DAYS.map((day) => {
              const isToday = day === todayDay;
              const items = periodSchedules
                .filter((s) => s.day === day)
                .sort((a, b) => a.startTime.localeCompare(b.startTime));
              return (
                <div
                  key={day}
                  className={`bg-white border rounded-2xl flex flex-col overflow-hidden ${
                    isToday ? 'border-teal-300 shadow-sm' : 'border-slate-200'
                  }`}
                >
                  <div
                    className={`px-4 py-3 border-b flex items-center justify-between ${
                      isToday
                        ? 'bg-teal-50/80 border-teal-100'
                        : 'bg-slate-50/60 border-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <h3
                        className={`text-sm font-semibold ${
                          isToday ? 'text-teal-900' : 'text-slate-900'
                        }`}
                      >
                        {day}
                      </h3>
                      {isToday && (
                        <span className="text-[11px] font-medium text-teal-700">· Hari ini</span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => openJadwalForm(undefined, day)}
                      disabled={periodClassrooms.length === 0}
                      className="text-xs font-medium text-teal-700 hover:text-teal-900 hover:underline disabled:opacity-40 whitespace-nowrap"
                    >
                      + Tambah
                    </button>
                  </div>
                  <div className="p-4 space-y-3 flex-1">
                    {items.length === 0 ? (
                      <p className="text-xs text-slate-400 py-2">Tidak ada jadwal.</p>
                    ) : (
                      items.map((sch) => {
                        const cls = periodClassrooms.find((c) => c.id === sch.classroomId);
                        return (
                          <div
                            key={sch.id}
                            className="pb-3 border-b border-slate-100 last:border-b-0 last:pb-0 flex items-start justify-between gap-2"
                          >
                            <div className="min-w-0 flex items-start gap-2.5">
                              <div className="w-12 shrink-0 rounded-lg bg-slate-100 px-1.5 py-1 text-center font-mono tabular-nums text-[11px] font-semibold text-slate-700 leading-tight">
                                <div>{sch.startTime}</div>
                                <div className="text-slate-400 font-normal">{sch.endTime}</div>
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 truncate">
                                  {cls?.name || 'Kelas'}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  Jam ke-{sch.lessonPeriod}
                                  {(sch.room || cls?.room) && ` · ${sch.room || cls?.room}`}
                                </p>
                                {sch.note && (
                                  <p className="text-xs text-slate-500 mt-0.5">{sch.note}</p>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => openJadwalForm(sch)}
                                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                                aria-label="Edit jadwal"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmState({
                                    open: true,
                                    title: `Hapus jadwal ${cls?.name || 'kelas'}?`,
                                    description: `Sesi hari ${sch.day} jam ${sch.startTime}–${sch.endTime} akan dihapus dari jadwal mingguan.`,
                                    onConfirm: () => {
                                      onUpdateWorkspace({
                                        ...workspace,
                                        schedules: workspace.schedules.filter((x) => x.id !== sch.id),
                                      });
                                      onNotify('Jadwal dihapus.');
                                    },
                                  })
                                }
                                className="p-1.5 text-slate-400 hover:text-rose-700 rounded-lg hover:bg-rose-50"
                                aria-label="Hapus jadwal"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB: KALENDER */}
      {tab === 'kalender' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/60 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                Agenda Kalender Akademik ({filteredEvents.length})
              </h2>
              <button
                type="button"
                onClick={() => openEventForm()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-xl hover:bg-teal-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Tambah Agenda
              </button>
            </div>

            <div className="overflow-x-auto pb-0.5">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-200/60 rounded-lg">
                {(
                  [
                    ['all', 'Semua'],
                    ['efektif', 'Efektif'],
                    ['ujian', 'Ujian'],
                    ['kegiatan', 'Kegiatan'],
                    ['libur', 'Libur'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEventTypeFilter(key)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      eventTypeFilter === key
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredEvents.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
                <Calendar className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {periodEvents.length === 0
                    ? 'Belum ada agenda akademik.'
                    : 'Tidak ada agenda pada kategori ini.'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Catat hari efektif, libur sekolah, jadwal ujian, atau kegiatan sekolah.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Mobile card list */}
              <div className="md:hidden divide-y divide-slate-100">
                {filteredEvents.map((ev) => {
                  const meta = EVENT_TYPE_META[ev.type] || EVENT_TYPE_META.efektif;
                  return (
                    <div key={ev.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-900">{ev.title}</h3>
                          <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                            {formatIndonesianDate(ev.startDate)}
                            {ev.endDate && ev.endDate !== ev.startDate
                              ? ` – ${formatIndonesianDate(ev.endDate)}`
                              : ''}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${meta.text}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                          {meta.label.split(' ')[0]}
                        </span>
                      </div>
                      {ev.description && (
                        <p className="text-xs text-slate-600 leading-relaxed">{ev.description}</p>
                      )}
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => openEventForm(ev)}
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
                              title: `Hapus agenda "${ev.title}"?`,
                              description: 'Agenda ini akan dihapus dari kalender akademik semester aktif.',
                              onConfirm: () => {
                                onUpdateWorkspace({
                                  ...workspace,
                                  events: workspace.events.filter((x) => x.id !== ev.id),
                                });
                                onNotify('Agenda dihapus.');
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
                      <th className="px-4 py-3">Agenda</th>
                      <th className="px-4 py-3">Jenis</th>
                      <th className="px-4 py-3">Keterangan</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEvents.map((ev) => {
                      const meta = EVENT_TYPE_META[ev.type] || EVENT_TYPE_META.efektif;
                      return (
                        <tr key={ev.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-5 py-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                            {formatIndonesianDate(ev.startDate)}
                            {ev.endDate && ev.endDate !== ev.startDate
                              ? ` – ${formatIndonesianDate(ev.endDate)}`
                              : ''}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900">{ev.title}</td>
                          <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 ${meta.text}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
                              {meta.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-600">{ev.description || '-'}</td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEventForm(ev)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                                aria-label={`Edit ${ev.title}`}
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmState({
                                    open: true,
                                    title: `Hapus agenda "${ev.title}"?`,
                                    description:
                                      'Agenda ini akan dihapus dari kalender akademik semester aktif.',
                                    onConfirm: () => {
                                      onUpdateWorkspace({
                                        ...workspace,
                                        events: workspace.events.filter((x) => x.id !== ev.id),
                                      });
                                      onNotify('Agenda dihapus.');
                                    },
                                  })
                                }
                                className="p-1.5 text-slate-500 hover:text-rose-700 rounded-lg hover:bg-rose-50"
                                aria-label={`Hapus ${ev.title}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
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

      {/* MODALS */}
      <Modal
        open={kelasModal}
        onClose={() => setKelasModal(false)}
        title={editingKelas ? 'Edit Kelas' : 'Tambah Kelas Baru'}
        maxWidth="max-w-md"
      >
        <form onSubmit={saveKelas} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Nama Kelas</label>
            <input
              type="text"
              required
              value={kName}
              onChange={(e) => setKName(e.target.value)}
              placeholder="Mis. VII-A atau X-1"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">{terms.levelLabel}</label>
            <input
              type="text"
              value={kLevel}
              onChange={(e) => setKLevel(e.target.value)}
              placeholder={terms.levelPlaceholder}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Ruangan</label>
              <input
                type="text"
                value={kRoom}
                onChange={(e) => setKRoom(e.target.value)}
                placeholder="R. 101"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {terms.masteryLabel} Default
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={kTarget}
                onChange={(e) => setKTarget(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Wali Kelas</label>
            <input
              type="text"
              value={kHomeroom}
              onChange={(e) => setKHomeroom(e.target.value)}
              placeholder="Nama wali kelas"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setKelasModal(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Simpan Kelas
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={siswaModal}
        onClose={() => setSiswaModal(false)}
        title={editingSiswa ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={saveSiswa} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Nama Lengkap</label>
              <input
                type="text"
                required
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Kelas</label>
              <select
                required
                value={sClassId}
                onChange={(e) => setSClassId(e.target.value)}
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
              <label className="block text-sm font-medium text-slate-700 mb-1">Jenis Kelamin</label>
              <select
                value={sGender}
                onChange={(e) => setSGender(e.target.value as 'L' | 'P')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="L">Laki-laki (L)</option>
                <option value="P">Perempuan (P)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">NIS</label>
              <input
                type="text"
                value={sNis}
                onChange={(e) => setSNis(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">NISN</label>
              <input
                type="text"
                value={sNisn}
                onChange={(e) => setSNisn(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Kontak Orang Tua / Wali
              </label>
              <input
                type="text"
                value={sContact}
                onChange={(e) => setSContact(e.target.value)}
                placeholder="08xx-xxxx-xxxx"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Catatan (Opsional)
              </label>
              <textarea
                rows={2}
                value={sNotes}
                onChange={(e) => setSNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSiswaModal(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Simpan Siswa
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={jadwalModal}
        onClose={() => setJadwalModal(false)}
        title={editingJadwal ? 'Edit Jadwal Mengajar' : 'Tambah Jadwal Mengajar'}
        maxWidth="max-w-md"
      >
        <form onSubmit={saveJadwal} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Hari</label>
              <select
                value={jDay}
                onChange={(e) => setJDay(e.target.value as DayOfWeek)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Jam Ke-</label>
              <input
                type="text"
                required
                value={jPeriod}
                onChange={(e) => setJPeriod(e.target.value)}
                placeholder="1-2"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Mulai</label>
              <input
                type="time"
                required
                value={jStart}
                onChange={(e) => setJStart(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Selesai</label>
              <input
                type="time"
                required
                value={jEnd}
                onChange={(e) => setJEnd(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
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
            <label className="block text-sm font-medium text-slate-700 mb-1">Ruang</label>
            <input
              type="text"
              value={jRoom}
              onChange={(e) => setJRoom(e.target.value)}
              placeholder="R. 201 / Lab Komputer"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Catatan</label>
            <input
              type="text"
              value={jNote}
              onChange={(e) => setJNote(e.target.value)}
              placeholder="Teori / Praktikum"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setJadwalModal(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Simpan Jadwal
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={eventModal}
        onClose={() => setEventModal(false)}
        title={editingEvent ? 'Edit Agenda Kalender' : 'Tambah Agenda Kalender'}
        maxWidth="max-w-md"
      >
        <form onSubmit={saveEvent} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Judul Agenda</label>
            <input
              type="text"
              required
              value={eTitle}
              onChange={(e) => setETitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Jenis</label>
            <select
              value={eType}
              onChange={(e) => setEType(e.target.value as CalendarEventType)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="efektif">Hari Efektif</option>
              <option value="libur">Libur Sekolah</option>
              <option value="ujian">Ujian / Asesmen</option>
              <option value="kegiatan">Kegiatan Sekolah</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Tanggal Mulai</label>
              <input
                type="date"
                required
                value={eStart}
                onChange={(e) => setEStart(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Tanggal Selesai</label>
              <input
                type="date"
                value={eEnd}
                onChange={(e) => setEEnd(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Keterangan</label>
            <textarea
              rows={2}
              value={eDesc}
              onChange={(e) => setEDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setEventModal(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              Simpan Agenda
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
