import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  Printer,
  RefreshCw,
  ShieldCheck,
  UserCog,
  WifiOff,
  X,
} from 'lucide-react';
import { AppRoute, TeacherProfile, TeacherWorkspaceData } from './types';
import { CURRICULUM_TERMS } from './lib/curriculum';
import {
  buildSampleDataForPeriod,
  createDemoSession,
  createEmptyWorkspace,
  getAllTeachers,
  getLocalAdminWhatsapp,
  getSessionTeacherId,
  loadWorkspace,
  saveWorkspace,
  setSessionTeacherId,
  updateTeacherProfile,
} from './lib/storage';
import {
  apiGetMe,
  apiGetPublicConfig,
  apiLoadWorkspace,
  apiLogout,
  apiSaveWorkspaceChunks,
  apiUpdateProfile,
  isApiMode,
} from './lib/api';
import { normalizeWhatsApp } from './lib/utils';
import { diffWorkspaceChunks, workspaceToChunks } from './lib/workspaceChunks';
import { AuthPage } from './components/auth/AuthPage';
import { DashboardView } from './components/modules/DashboardView';
import { ProfileView } from './components/modules/ProfileView';
import { MasterDataView } from './components/modules/MasterDataView';
import { PlanningView } from './components/modules/PlanningView';
import { OperationsView } from './components/modules/OperationsView';
import { AssessmentView } from './components/modules/AssessmentView';
import { ReportsView } from './components/modules/ReportsView';
import { AdminView } from './components/modules/AdminView';
import { PWAInstallButton } from './components/ui/PWAInstallButton';
import { PrivacyPolicyModal, SupportModal } from './components/ui/LegalSupportModals';

const NAV_ITEMS: { id: AppRoute; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'master', label: 'Data Master', icon: Database },
  { id: 'perencanaan', label: 'Perangkat Ajar', icon: BookOpen },
  { id: 'pelaksanaan', label: 'Pelaksanaan', icon: ClipboardCheck },
  { id: 'penilaian', label: 'Penilaian', icon: GraduationCap },
  { id: 'laporan', label: 'Laporan & Cetak', icon: Printer },
  { id: 'profil', label: 'Profil Akademik', icon: UserCog },
];

const LOCKED_ROUTES = new Set<AppRoute>([
  'master',
  'perencanaan',
  'pelaksanaan',
  'penilaian',
  'laporan',
]);

export default function App() {
  const apiEnabled = isApiMode();

  const [teacher, setTeacher] = useState<TeacherProfile | null>(() => {
    if (apiEnabled) return null;
    const id = getSessionTeacherId();
    if (!id) return null;
    return getAllTeachers().find((t) => t.id === id) || null;
  });

  const [workspace, setWorkspace] = useState<TeacherWorkspaceData | null>(() => {
    if (apiEnabled) return null;
    const id = getSessionTeacherId();
    if (!id) return null;
    return loadWorkspace(id);
  });

  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'landing' | 'login' | 'register'>('landing');
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [subTabHint, setSubTabHint] = useState<string | undefined>(undefined);
  const [classroomHint, setClassroomHint] = useState<string | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showSupport, setShowSupport] = useState(false);
  const [adminWhatsapp, setAdminWhatsapp] = useState(() =>
    apiEnabled ? '' : getLocalAdminWhatsapp()
  );
  const [showActivationModal, setShowActivationModal] = useState(() => {
    if (apiEnabled) return false;
    const id = getSessionTeacherId();
    if (!id) return false;
    const existing = getAllTeachers().find((t) => t.id === id);
    return Boolean(existing && !existing.isAdmin && existing.modulesUnlocked === false);
  });
  const [checkingActivation, setCheckingActivation] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [toast, setToast] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const saveTimerRef = useRef<number | null>(null);
  const lastSyncedChunksRef = useRef<Record<string, string>>({});
  const latestWorkspaceRef = useRef<TeacherWorkspaceData | null>(null);
  const isFlushingRef = useRef(false);
  const pendingFlushRef = useRef(false);
  const teacherRef = useRef<TeacherProfile | null>(teacher);
  teacherRef.current = teacher;

  const AUTO_SAVE_DEBOUNCE_MS = 2500;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const notify = (msg: string) => setToast(msg);

  const refreshAdminWhatsapp = async () => {
    if (!apiEnabled) {
      setAdminWhatsapp(getLocalAdminWhatsapp());
      return;
    }
    const res = await apiGetPublicConfig();
    if (res.ok) {
      setAdminWhatsapp(res.adminWhatsapp);
    }
  };

  useEffect(() => {
    void refreshAdminWhatsapp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiEnabled]);

  const flushPendingSave = async (options: { keepalive?: boolean; silentError?: boolean } = {}) => {
    if (isDemo || !apiEnabled || !teacherRef.current || !latestWorkspaceRef.current) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (isFlushingRef.current) {
      pendingFlushRef.current = true;
      return;
    }

    const snapshotChunks = workspaceToChunks(latestWorkspaceRef.current);
    const diff = diffWorkspaceChunks(lastSyncedChunksRef.current, snapshotChunks);
    if (diff.upserts.length === 0 && diff.deletes.length === 0) {
      setSaveStatus('saved');
      return;
    }

    isFlushingRef.current = true;
    setSaveStatus('saving');
    const res = await apiSaveWorkspaceChunks(diff, { keepalive: options.keepalive });
    isFlushingRef.current = false;

    if (!res.ok) {
      setSaveStatus('error');
      if (!options.silentError) {
        notify(`Gagal menyimpan ke server D1: ${res.error}`);
      }
      return;
    }

    // Tandai hanya snapshot yang benar-benar sudah terkirim ke server
    lastSyncedChunksRef.current = snapshotChunks;

    if (pendingFlushRef.current) {
      pendingFlushRef.current = false;
      void flushPendingSave(options);
      return;
    }
    setSaveStatus('saved');
  };

  useEffect(() => {
    if (!apiEnabled) return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && saveTimerRef.current !== null) {
        void flushPendingSave({ keepalive: true, silentError: true });
      }
    };
    const handlePageHide = () => {
      if (saveTimerRef.current !== null) {
        void flushPendingSave({ keepalive: true, silentError: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiEnabled]);

  const handleStartDemo = () => {
    const demo = createDemoSession();
    setIsDemo(true);
    setShowActivationModal(false);
    setTeacher(demo.teacher);
    setWorkspace(demo.workspace);
    latestWorkspaceRef.current = demo.workspace;
    setRoute('dashboard');
    setSubTabHint(undefined);
    setClassroomHint(undefined);
    setSaveStatus('idle');
    notify('Mode Demo aktif — silakan jelajahi seluruh fitur dengan data contoh.');
  };

  const handleAuthenticated = async (
    t: TeacherProfile,
    initialWorkspace?: TeacherWorkspaceData
  ) => {
    setIsDemo(false);
    setAuthInitialMode('landing');
    setTeacher(t);
    setRoute('dashboard');
    setSubTabHint(undefined);
    setShowActivationModal(!t.isAdmin && t.modulesUnlocked === false);
    void refreshAdminWhatsapp();

    if (!apiEnabled) {
      setWorkspace(loadWorkspace(t.id));
      setSaveStatus('saved');
      return;
    }

    if (initialWorkspace) {
      latestWorkspaceRef.current = initialWorkspace;
      lastSyncedChunksRef.current = workspaceToChunks(initialWorkspace);
      setWorkspace(initialWorkspace);
      setSaveStatus('saved');
      return;
    }

    setLoadingWorkspace(true);
    const res = await apiLoadWorkspace();
    setLoadingWorkspace(false);
    if (!res.ok) {
      notify(res.error);
      const fallback = createEmptyWorkspace();
      latestWorkspaceRef.current = fallback;
      lastSyncedChunksRef.current = workspaceToChunks(fallback);
      setWorkspace(fallback);
      return;
    }
    latestWorkspaceRef.current = res.workspace;
    lastSyncedChunksRef.current = workspaceToChunks(res.workspace);
    setWorkspace(res.workspace);
    setSaveStatus('saved');
  };

  const handleCheckActivationStatus = async () => {
    if (!teacher || isDemo) return;
    setCheckingActivation(true);
    if (!apiEnabled) {
      const updated = getAllTeachers().find((t) => t.id === teacher.id);
      setAdminWhatsapp(getLocalAdminWhatsapp());
      setCheckingActivation(false);
      if (updated) {
        setTeacher(updated);
        if (updated.isAdmin || updated.modulesUnlocked !== false) {
          setShowActivationModal(false);
          notify('Selamat! Semua modul pada akun Anda sudah aktif.');
          return;
        }
      }
      notify('Modul masih menunggu aktivasi administrator.');
      return;
    }

    const [meRes] = await Promise.all([apiGetMe(), refreshAdminWhatsapp()]);
    setCheckingActivation(false);
    if (!meRes.ok) {
      notify(meRes.error);
      return;
    }
    setTeacher(meRes.teacher);
    if (meRes.teacher.isAdmin || meRes.teacher.modulesUnlocked !== false) {
      setShowActivationModal(false);
      notify('Selamat! Semua modul pada akun Anda sudah aktif.');
    } else {
      notify('Modul masih menunggu aktivasi administrator.');
    }
  };

  const handleExitToAuth = (nextAuthMode: 'landing' | 'login' | 'register' = 'landing') => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    latestWorkspaceRef.current = null;
    lastSyncedChunksRef.current = {};
    pendingFlushRef.current = false;
    setIsDemo(false);
    setShowActivationModal(false);
    setAuthInitialMode(nextAuthMode);
    setTeacher(null);
    setWorkspace(null);
    setSaveStatus('idle');
  };

  const handleLogout = async () => {
    if (isDemo) {
      handleExitToAuth('landing');
      return;
    }
    if (apiEnabled && saveTimerRef.current !== null) {
      await flushPendingSave({ keepalive: true, silentError: true });
    }
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (apiEnabled) {
      await apiLogout();
    } else {
      setSessionTeacherId(null);
    }
    handleExitToAuth('landing');
  };

  const handleUpdateTeacher = async (next: TeacherProfile) => {
    if (isDemo) {
      setTeacher(next);
      return;
    }
    const merged: TeacherProfile = {
      ...next,
      isAdmin: teacher?.isAdmin,
      modulesUnlocked: teacher?.modulesUnlocked,
    };
    if (apiEnabled) {
      setTeacher(merged);
      setSaveStatus('saving');
      const res = await apiUpdateProfile(merged);
      if (!res.ok) {
        setSaveStatus('error');
        notify(res.error);
        return;
      }
      setTeacher(res.teacher);
      setSaveStatus('saved');
      return;
    }
    const saved = updateTeacherProfile(merged);
    setTeacher(saved);
    setSaveStatus('saved');
  };

  const handleUpdateWorkspace = (next: TeacherWorkspaceData) => {
    if (!teacher) return;
    setWorkspace(next);
    latestWorkspaceRef.current = next;
    if (isDemo) return;
    if (!apiEnabled) {
      saveWorkspace(teacher.id, next);
      setSaveStatus('saved');
      return;
    }
    setSaveStatus('saving');
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void flushPendingSave();
    }, AUTO_SAVE_DEBOUNCE_MS);
  };

  const isModulesLocked = Boolean(
    teacher && !isDemo && !teacher.isAdmin && teacher.modulesUnlocked === false
  );

  const handleNavigate = (nextRoute: AppRoute, subTab?: string, classroomId?: string) => {
    if (nextRoute === 'admin' && (!teacher?.isAdmin || isDemo)) {
      return;
    }
    if (isModulesLocked && LOCKED_ROUTES.has(nextRoute)) {
      setMobileMenuOpen(false);
      setShowActivationModal(true);
      return;
    }
    setSubTabHint(subTab);
    setClassroomHint(classroomId);
    setRoute(nextRoute);
    setMobileMenuOpen(false);
  };

  const handleLoadSampleData = () => {
    if (!teacher || !workspace) return;
    const activePeriod =
      workspace.periods.find((p) => p.id === teacher.activePeriodId) || workspace.periods[0];
    if (!activePeriod) return;
    const sample = buildSampleDataForPeriod(activePeriod, teacher.curriculum, teacher.subject);
    const nextWs: TeacherWorkspaceData = {
      ...workspace,
      classrooms: [...workspace.classrooms, ...(sample.classrooms || [])],
      students: [...workspace.students, ...(sample.students || [])],
      schedules: [...workspace.schedules, ...(sample.schedules || [])],
      events: [...workspace.events, ...(sample.events || [])],
      objectives: [...workspace.objectives, ...(sample.objectives || [])],
      promes: [...workspace.promes, ...(sample.promes || [])],
      lessonPlans: [...workspace.lessonPlans, ...(sample.lessonPlans || [])],
      masteryCriteria: [...workspace.masteryCriteria, ...(sample.masteryCriteria || [])],
      journals: [...workspace.journals, ...(sample.journals || [])],
      attendance: [...workspace.attendance, ...(sample.attendance || [])],
      studentNotes: [...workspace.studentNotes, ...(sample.studentNotes || [])],
      assessmentColumns: [...workspace.assessmentColumns, ...(sample.assessmentColumns || [])],
      gradeScores: { ...workspace.gradeScores, ...(sample.gradeScores || {}) },
    };
    handleUpdateWorkspace(nextWs);
    notify('Contoh data berhasil dimuat. Anda bebas mengubah atau menghapusnya.');
  };

  if (!teacher) {
    return (
      <AuthPage
        initialMode={authInitialMode}
        onAuthenticated={handleAuthenticated}
        onStartDemo={handleStartDemo}
      />
    );
  }

  if (loadingWorkspace || !workspace) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-teal-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600">Memuat data administrasi dari server...</p>
        </div>
      </div>
    );
  }

  const terms = CURRICULUM_TERMS[teacher.curriculum];
  const activePeriodId = workspace.periods.some((p) => p.id === teacher.activePeriodId)
    ? teacher.activePeriodId
    : workspace.periods[0]?.id || '';
  const visibleNavItems =
    teacher.isAdmin && !isDemo
      ? [...NAV_ITEMS, { id: 'admin' as AppRoute, label: 'Panel Admin', icon: ShieldCheck }]
      : NAV_ITEMS;
  const activeRouteLabel = visibleNavItems.find((i) => i.id === route)?.label || 'Dashboard';
  const adminWaDigits = normalizeWhatsApp(adminWhatsapp);
  const activationMessage = `halo, saya ${teacher.name} ingin mengajukan aktivasi modul. Mohon segera ditindaklanjut permintaan ini!`;
  const activationWaHref = adminWaDigits
    ? `https://wa.me/${adminWaDigits}?text=${encodeURIComponent(activationMessage)}`
    : '';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:translate-x-0 lg:static ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              AdmaGuru
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
            aria-label="Tutup menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            const locked = isModulesLocked && LOCKED_ROUTES.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-800'
                    : locked
                    ? 'text-slate-400 hover:bg-amber-50 hover:text-amber-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {locked && <Lock className="w-3.5 h-3.5 shrink-0 text-amber-600" />}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2.5 shrink-0">
          <PWAInstallButton />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">{teacher.name}</p>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {teacher.subject} · {terms.shortName}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            {isDemo ? 'Keluar Mode Demo' : 'Keluar / Ganti Akun'}
          </button>
          <div className="flex items-center justify-center gap-3 pt-1 text-[11px] text-slate-500">
            <button
              type="button"
              onClick={() => setShowPrivacy(true)}
              className="hover:text-slate-900 underline-offset-2 hover:underline"
            >
              Privasi
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setShowSupport(true)}
              className="hover:text-slate-900 underline-offset-2 hover:underline"
            >
              Bantuan
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print h-16 px-4 sm:px-8 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 flex items-center gap-2 truncate">
              <span className="hidden sm:inline truncate max-w-[200px]">{teacher.schoolName}</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-semibold text-slate-900 whitespace-nowrap">{activeRouteLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {saveStatus !== 'idle' && (
              saveStatus === 'error' && apiEnabled ? (
                <button
                  type="button"
                  onClick={() => void flushPendingSave()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-800 whitespace-nowrap underline-offset-2 hover:underline"
                  title="Klik untuk mencoba menyimpan ulang perubahan"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Gagal simpan · Coba lagi</span>
                </button>
              ) : (
                <span
                  role="status"
                  aria-live="polite"
                  className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
                    saveStatus === 'saving'
                      ? 'text-slate-500'
                      : saveStatus === 'error'
                      ? 'text-red-700'
                      : 'text-teal-800'
                  }`}
                  title={
                    saveStatus === 'saving'
                      ? apiEnabled
                        ? 'Menyimpan bagian yang berubah ke server D1'
                        : 'Menyimpan perubahan'
                      : saveStatus === 'error'
                      ? 'Gagal menyimpan perubahan'
                      : apiEnabled
                      ? 'Semua perubahan tersimpan di server D1'
                      : 'Semua perubahan tersimpan di browser ini'
                  }
                >
                  {saveStatus === 'saving' && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
                  {saveStatus === 'saved' && <Check className="w-3.5 h-3.5 shrink-0" />}
                  {saveStatus === 'error' && <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
                  <span className="hidden sm:inline">
                    {saveStatus === 'saving'
                      ? 'Menyimpan…'
                      : saveStatus === 'error'
                      ? 'Gagal simpan'
                      : 'Tersimpan'}
                  </span>
                </span>
              )
            )}
            <select
              value={activePeriodId}
              onChange={(e) => {
                handleUpdateTeacher({ ...teacher, activePeriodId: e.target.value });
                const nextP = workspace.periods.find((p) => p.id === e.target.value);
                if (nextP) notify(`Periode aktif: ${nextP.label}`);
              }}
              aria-label="Pilih tahun ajaran dan semester"
              className="px-3 py-1.5 text-xs font-mono tabular-nums font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-teal-700"
            >
              {workspace.periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </header>

        {isDemo && (
          <div className="no-print bg-amber-50 border-b border-amber-200 px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span>
              <strong>Mode Demo:</strong> Anda mencoba data contoh sementara (perubahan tidak disimpan ke server).
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExitToAuth('register')}
                className="px-3 py-1 font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap"
              >
                Daftar Akun Asli
              </button>
              <button
                type="button"
                onClick={() => handleExitToAuth('landing')}
                className="px-2.5 py-1 font-medium text-amber-900 hover:bg-amber-100 rounded-md transition-colors whitespace-nowrap"
              >
                Keluar
              </button>
            </div>
          </div>
        )}

        {isModulesLocked && (
          <div className="no-print bg-amber-50 border-b border-amber-200 px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 shrink-0 text-amber-700" />
              <span>
                <strong>Menunggu Aktivasi:</strong> Sebagian modul masih terkunci hingga diaktifkan administrator.
              </span>
            </span>
            <button
              type="button"
              onClick={() => {
                void refreshAdminWhatsapp();
                setShowActivationModal(true);
              }}
              className="px-3 py-1 font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              Membuka Modul
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 max-w-[1320px] w-full mx-auto">
          {route === 'dashboard' && (
            <DashboardView
              teacher={teacher}
              workspace={workspace}
              activePeriodId={activePeriodId}
              onNavigate={handleNavigate}
              onLoadSampleData={handleLoadSampleData}
            />
          )}
          {route === 'profil' && (
            <ProfileView
              teacher={teacher}
              workspace={workspace}
              isDemo={isDemo}
              onUpdateTeacher={handleUpdateTeacher}
              onUpdateWorkspace={handleUpdateWorkspace}
              onAccountDeleted={() => handleExitToAuth('landing')}
              onNotify={notify}
            />
          )}
          {route === 'admin' && teacher.isAdmin && !isDemo && (
            <AdminView
              teacher={teacher}
              onAdminWhatsappChange={setAdminWhatsapp}
              onNotify={notify}
            />
          )}
          {route === 'master' && !isModulesLocked && (
            <MasterDataView
              key={`master-${subTabHint || 'kelas'}`}
              teacher={teacher}
              workspace={workspace}
              activePeriodId={activePeriodId}
              initialTab={subTabHint}
              onUpdateWorkspace={handleUpdateWorkspace}
              onNotify={notify}
            />
          )}
          {route === 'perencanaan' && !isModulesLocked && (
            <PlanningView
              key={`plan-${subTabHint || 'tujuan'}`}
              teacher={teacher}
              workspace={workspace}
              activePeriodId={activePeriodId}
              initialTab={subTabHint}
              onUpdateWorkspace={handleUpdateWorkspace}
              onNotify={notify}
            />
          )}
          {route === 'pelaksanaan' && !isModulesLocked && (
            <OperationsView
              key={`ops-${subTabHint || 'jurnal'}-${classroomHint || 'all'}`}
              teacher={teacher}
              workspace={workspace}
              activePeriodId={activePeriodId}
              initialTab={subTabHint}
              initialClassroomId={classroomHint}
              onUpdateWorkspace={handleUpdateWorkspace}
              onNotify={notify}
            />
          )}
          {route === 'penilaian' && !isModulesLocked && (
            <AssessmentView
              teacher={teacher}
              workspace={workspace}
              activePeriodId={activePeriodId}
              onUpdateWorkspace={handleUpdateWorkspace}
              onNotify={notify}
            />
          )}
          {route === 'laporan' && !isModulesLocked && (
            <ReportsView
              teacher={teacher}
              workspace={workspace}
              activePeriodId={activePeriodId}
              onUpdateWorkspace={handleUpdateWorkspace}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {showActivationModal && isModulesLocked && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="activation-modal-title"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden">
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <button
                  type="button"
                  onClick={() => setShowActivationModal(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                  aria-label="Tutup jendela aktivasi"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <h2 id="activation-modal-title" className="text-lg font-bold text-slate-900">
                  Aktivasi Modul
                </h2>
                <p className="text-sm text-slate-700 leading-relaxed">
                  Untuk membuka semua modul, klik &ldquo;Membuka&rdquo;
                </p>
              </div>

              {adminWaDigits ? (
                <a
                  href={activationWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-teal-700 rounded-xl hover:bg-teal-800 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  Membuka
                </a>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-slate-400 bg-slate-100 rounded-xl cursor-not-allowed"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Membuka
                  </button>
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    Nomor WhatsApp administrator belum diatur di Panel Admin.
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => void handleCheckActivationStatus()}
                  disabled={checkingActivation}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 rounded-lg transition-colors disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingActivation ? 'animate-spin' : ''}`} />
                  Cek Status Aktivasi
                </button>
                <button
                  type="button"
                  onClick={() => setShowActivationModal(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Nanti Saja
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {!isOnline && (
        <div
          role="status"
          className="no-print fixed bottom-5 left-5 z-50 flex items-center gap-2 px-3.5 py-2 bg-amber-600 text-white text-xs font-medium rounded-lg shadow-lg"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          Sedang offline — perubahan akan tertunda sampai koneksi kembali.
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="no-print fixed bottom-5 right-5 z-50 px-4 py-3 bg-slate-900 text-white text-sm rounded-lg shadow-lg max-w-sm"
        >
          {toast}
        </div>
      )}

      <PrivacyPolicyModal open={showPrivacy} onClose={() => setShowPrivacy(false)} />
      <SupportModal open={showSupport} onClose={() => setShowSupport(false)} />
    </div>
  );
}
