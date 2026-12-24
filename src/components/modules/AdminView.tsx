import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Database,
  HardDrive,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Unlock,
  Users,
} from 'lucide-react';
import { AdminOverviewData, AdminTeacherSummary, TeacherProfile } from '../../types';
import { CURRICULUM_TERMS } from '../../lib/curriculum';
import {
  apiGetAdminOverview,
  apiSetTeacherActivation,
  apiUpdateAdminSettings,
  isApiMode,
} from '../../lib/api';
import {
  getLocalAdminOverview,
  saveLocalAdminWhatsapp,
  setLocalTeacherActivation,
} from '../../lib/storage';
import {
  formatIndonesianDate,
  formatWhatsAppDisplay,
  isValidWhatsApp,
  normalizeWhatsApp,
} from '../../lib/utils';

interface AdminViewProps {
  teacher: TeacherProfile;
  onAdminWhatsappChange?: (wa: string) => void;
  onNotify: (msg: string) => void;
}

type StatusFilter = 'all' | 'pending' | 'active';

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${mb.toFixed(1)} MB`;
}

export function AdminView({ teacher, onAdminWhatsappChange, onNotify }: AdminViewProps) {
  const apiEnabled = isApiMode();

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [adminWaInput, setAdminWaInput] = useState('');
  const [savingWa, setSavingWa] = useState(false);
  const [waError, setWaError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    if (!apiEnabled) {
      const localData = getLocalAdminOverview();
      setOverview(localData);
      setAdminWaInput(localData.adminWhatsapp);
      onAdminWhatsappChange?.(localData.adminWhatsapp);
      setLoading(false);
      return;
    }

    const res = await apiGetAdminOverview();
    setLoading(false);
    if (!res.ok) {
      setLoadError(res.error);
      return;
    }
    setOverview(res.data);
    setAdminWaInput(res.data.adminWhatsapp);
    onAdminWhatsappChange?.(res.data.adminWhatsapp);
  }, [apiEnabled, onAdminWhatsappChange]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveAdminWa = async (e: FormEvent) => {
    e.preventDefault();
    setWaError('');
    const raw = adminWaInput.trim();
    if (raw && !isValidWhatsApp(raw)) {
      setWaError('Masukkan nomor WhatsApp yang valid (9–16 digit), misalnya 081234567890.');
      return;
    }

    setSavingWa(true);
    if (!apiEnabled) {
      const normalized = saveLocalAdminWhatsapp(raw);
      setAdminWaInput(normalized);
      setOverview((prev) => (prev ? { ...prev, adminWhatsapp: normalized } : prev));
      onAdminWhatsappChange?.(normalized);
      setSavingWa(false);
      onNotify(
        normalized
          ? 'Nomor WhatsApp administrator berhasil disimpan.'
          : 'Nomor WhatsApp administrator dikosongkan.'
      );
      return;
    }

    const res = await apiUpdateAdminSettings(raw);
    setSavingWa(false);
    if (!res.ok) {
      setWaError(res.error);
      return;
    }
    setAdminWaInput(res.adminWhatsapp);
    setOverview((prev) => (prev ? { ...prev, adminWhatsapp: res.adminWhatsapp } : prev));
    onAdminWhatsappChange?.(res.adminWhatsapp);
    onNotify(
      res.adminWhatsapp
        ? 'Nomor WhatsApp administrator berhasil disimpan.'
        : 'Nomor WhatsApp administrator dikosongkan.'
    );
  };

  const handleToggleActivation = async (target: AdminTeacherSummary) => {
    if (target.isAdmin) return;
    const nextUnlocked = !target.modulesUnlocked;
    setUpdatingId(target.id);

    if (!apiEnabled) {
      const ok = setLocalTeacherActivation(target.id, nextUnlocked);
      setUpdatingId(null);
      if (!ok) {
        onNotify('Gagal memperbarui status aktivasi akun.');
        return;
      }
      await loadOverview();
      onNotify(
        nextUnlocked
          ? `Modul untuk ${target.name} telah diaktifkan.`
          : `Modul untuk ${target.name} telah dikunci kembali.`
      );
      return;
    }

    const res = await apiSetTeacherActivation(target.id, nextUnlocked);
    setUpdatingId(null);
    if (!res.ok) {
      onNotify(res.error);
      return;
    }

    setOverview((prev) => {
      if (!prev) return prev;
      const nextTeachers = prev.teachers.map((item) =>
        item.id === target.id ? { ...item, modulesUnlocked: nextUnlocked } : item
      );
      const activeCount = nextTeachers.filter((t) => t.modulesUnlocked).length;
      return {
        ...prev,
        teachers: nextTeachers,
        stats: {
          ...prev.stats,
          activeTeachers: activeCount,
          pendingTeachers: nextTeachers.length - activeCount,
        },
      };
    });
    onNotify(
      nextUnlocked
        ? `Modul untuk ${target.name} telah diaktifkan.`
        : `Modul untuk ${target.name} telah dikunci kembali.`
    );
  };

  const filteredTeachers = useMemo(() => {
    const list = overview?.teachers || [];
    const q = search.trim().toLowerCase();
    return list.filter((item) => {
      if (statusFilter === 'pending' && item.modulesUnlocked) return false;
      if (statusFilter === 'active' && !item.modulesUnlocked) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.schoolName.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        (item.whatsapp || '').toLowerCase().includes(q)
      );
    });
  }, [overview?.teachers, search, statusFilter]);

  const totalLocalStudents = useMemo(() => {
    if (apiEnabled || !overview) return 0;
    return overview.teachers.reduce((sum, item) => sum + (item.studentCount || 0), 0);
  }, [apiEnabled, overview]);

  const normalizedPreviewWa = normalizeWhatsApp(adminWaInput);
  const savedWa = overview?.adminWhatsapp || '';
  const sampleWaMessage =
    'halo, saya (nama lengkap) ingin mengajukan aktivasi modul. Mohon segera ditindaklanjut permintaan ini!';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-teal-800">
            <ShieldCheck className="w-4 h-4" />
            Khusus Administrator
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Panel Admin</h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola nomor WhatsApp administrator untuk aktivasi modul dan pantau akun guru yang terdaftar.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Muat Ulang
        </button>
      </div>

      {!apiEnabled && (
        <div className="px-4 py-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl">
          <strong>Mode Lokal:</strong> Data admin saat ini tersimpan di browser ini. Saat terhubung ke server Cloudflare D1, seluruh akun guru lintas perangkat akan tampil di sini.
        </div>
      )}

      {loadError && (
        <div className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl">
          {loadError}
        </div>
      )}

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Total Guru Terdaftar</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
              {overview ? overview.stats.totalTeachers : '–'}
            </p>
          </div>
        </div>

        <div className="p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Modul Aktif</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
              {overview ? overview.stats.activeTeachers : '–'}
            </p>
          </div>
        </div>

        <div className="p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Menunggu Aktivasi</p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
              {overview ? overview.stats.pendingTeachers : '–'}
            </p>
          </div>
        </div>

        <div className="p-5 bg-white border border-slate-200 rounded-2xl flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
            {apiEnabled ? <HardDrive className="w-5 h-5" /> : <Database className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">
              {apiEnabled ? 'Lampiran R2' : 'Total Siswa Lokal'}
            </p>
            <p className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
              {overview
                ? apiEnabled
                  ? formatFileSize(overview.stats.totalFileBytes)
                  : totalLocalStudents
                : '–'}
            </p>
          </div>
        </div>
      </div>

      {/*Pengaturan Nomor WhatsApp Admin*/}
      <section className="p-5 sm:p-6 bg-white border border-slate-200 rounded-2xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Nomor WhatsApp Administrator</h2>
            <p className="mt-1 text-xs text-slate-600">
              Nomor ini menjadi tujuan otomatis saat guru menekan tombol <strong>&ldquo;Membuka&rdquo;</strong> pada jendela aktivasi modul.
            </p>
          </div>
          {savedWa && (
            <div className="text-xs font-mono tabular-nums font-semibold text-teal-800 bg-teal-50 px-3 py-1.5 rounded-lg">
              Aktif: {formatWhatsAppDisplay(savedWa)}
            </div>
          )}
        </div>

        <form onSubmit={handleSaveAdminWa} className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-3 items-start">
          <div>
            <label htmlFor="admin-wa-input" className="sr-only">
              Nomor WhatsApp Administrator
            </label>
            <input
              id="admin-wa-input"
              type="tel"
              value={adminWaInput}
              onChange={(e) => {
                setAdminWaInput(e.target.value);
                setWaError('');
              }}
              placeholder="Contoh: 081234567890 atau 6281234567890"
              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-teal-700"
            />
            {waError && <p className="mt-1.5 text-xs text-red-700">{waError}</p>}
            {!waError && normalizedPreviewWa && (
              <p className="mt-1.5 text-xs text-slate-500">
                Akan tersimpan sebagai:{' '}
                <span className="font-mono tabular-nums font-medium text-slate-700">
                  {formatWhatsAppDisplay(normalizedPreviewWa)}
                </span>
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={savingWa}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-xl hover:bg-teal-800 transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {savingWa ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Simpan Nomor
          </button>
        </form>

        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Pratinjau Pesan Aktivasi Otomatis
          </p>
          <p className="text-sm text-slate-800 leading-relaxed">
            &ldquo;{sampleWaMessage}&rdquo;
          </p>
          <p className="text-xs text-slate-500">
            Bagian <span className="font-medium text-slate-700">(nama lengkap)</span> akan otomatis diganti dengan nama akun guru yang sedang login.
          </p>
        </div>
      </section>

      {/* Statistik Sistem Ringkas (API Mode) */}
      {apiEnabled && overview && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="px-4 py-3.5 bg-white border border-slate-200 rounded-xl flex items-center justify-between text-sm">
            <span className="text-slate-600">Potongan Data (D1)</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {overview.stats.totalChunks.toLocaleString('id-ID')}
            </span>
          </div>
          <div className="px-4 py-3.5 bg-white border border-slate-200 rounded-xl flex items-center justify-between text-sm">
            <span className="text-slate-600">Jumlah Lampiran (R2)</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {overview.stats.totalFiles.toLocaleString('id-ID')} file
            </span>
          </div>
          <div className="px-4 py-3.5 bg-white border border-slate-200 rounded-xl flex items-center justify-between text-sm">
            <span className="text-slate-600">Sesi Login Aktif</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {overview.stats.activeSessions.toLocaleString('id-ID')}
            </span>
          </div>
        </div>
      )}

      {/* Daftar Pengguna (Guru) */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Daftar Pengguna (Guru)</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Hubungi guru melalui WhatsApp dan aktifkan atau kunci akses modul per akun.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Menampilkan {filteredTeachers.length} dari {overview?.stats.totalTeachers ?? 0} akun
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, email, sekolah, mata pelajaran, atau nomor WA..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-teal-700"
              />
            </div>

            <div className="inline-flex p-1 bg-slate-100 rounded-lg shrink-0 self-start">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'pending', label: 'Menunggu' },
                  { id: 'active', label: 'Aktif' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading && !overview ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Memuat daftar guru...
          </div>
        ) : filteredTeachers.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Tidak ada akun guru yang sesuai dengan pencarian atau filter.
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-3">Guru</th>
                    <th className="px-4 py-3">Sekolah & Mapel</th>
                    <th className="px-4 py-3">WhatsApp</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredTeachers.map((item) => {
                    const waDigits = normalizeWhatsApp(item.whatsapp);
                    const isSelf = item.id === teacher.id;
                    const busy = updatingId === item.id;
                    const currLabel = CURRICULUM_TERMS[item.curriculum]?.shortName || item.curriculum;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-3.5 align-top">
                          <div className="font-semibold text-slate-900">
                            {item.name}
                            {isSelf && (
                              <span className="ml-2 text-[11px] font-medium text-slate-500">
                                (Anda)
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">{item.email}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Daftar: {formatIndonesianDate(item.createdAt.slice(0, 10))}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="font-medium text-slate-800">{item.schoolName}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {item.subject} · {currLabel}
                          </div>
                          {!apiEnabled && typeof item.studentCount === 'number' && (
                            <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                              {item.studentCount} siswa
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          {waDigits ? (
                            <div className="space-y-1">
                              <div className="text-xs font-mono tabular-nums text-slate-700">
                                {formatWhatsAppDisplay(waDigits)}
                              </div>
                              <a
                                href={`https://wa.me/${waDigits}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:text-teal-900 underline-offset-2 hover:underline"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                Chat WA
                              </a>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Belum diisi</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          {item.isAdmin ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-800 bg-slate-100 rounded-md">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Admin
                            </span>
                          ) : item.modulesUnlocked ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-teal-800 bg-teal-50 rounded-md">
                              <Unlock className="w-3.5 h-3.5" />
                              Aktif
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-800 bg-amber-50 rounded-md">
                              <Lock className="w-3.5 h-3.5" />
                              Menunggu Aktivasi
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 align-top text-right">
                          {item.isAdmin ? (
                            <span className="text-xs text-slate-400">Selalu aktif</span>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleActivation(item)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap ${
                                item.modulesUnlocked
                                  ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                                  : 'text-white bg-teal-700 hover:bg-teal-800'
                              }`}
                            >
                              {busy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : item.modulesUnlocked ? (
                                <Lock className="w-3.5 h-3.5" />
                              ) : (
                                <Unlock className="w-3.5 h-3.5" />
                              )}
                              {item.modulesUnlocked ? 'Kunci Modul' : 'Aktifkan Modul'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredTeachers.map((item) => {
                const waDigits = normalizeWhatsApp(item.whatsapp);
                const busy = updatingId === item.id;
                const currLabel = CURRICULUM_TERMS[item.curriculum]?.shortName || item.curriculum;
                return (
                  <div key={item.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{item.name}</p>
                        <p className="text-xs text-slate-500 truncate">{item.email}</p>
                      </div>
                      {item.isAdmin ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-slate-800 bg-slate-100 rounded-md shrink-0">
                          Admin
                        </span>
                      ) : item.modulesUnlocked ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-teal-800 bg-teal-50 rounded-md shrink-0">
                          Aktif
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-amber-800 bg-amber-50 rounded-md shrink-0">
                          Menunggu
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-600 space-y-0.5">
                      <p className="font-medium text-slate-800">{item.schoolName}</p>
                      <p>
                        {item.subject} · {currLabel}
                        {!apiEnabled && typeof item.studentCount === 'number'
                          ? ` · ${item.studentCount} siswa`
                          : ''}
                      </p>
                      <p className="text-slate-400">
                        Daftar: {formatIndonesianDate(item.createdAt.slice(0, 10))}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {waDigits ? (
                        <a
                          href={`https://wa.me/${waDigits}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 rounded-lg hover:bg-teal-100 transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Chat WA ({formatWhatsAppDisplay(waDigits)})
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">WA belum diisi</span>
                      )}

                      {!item.isAdmin && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleActivation(item)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 ${
                            item.modulesUnlocked
                              ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                              : 'text-white bg-teal-700 hover:bg-teal-800'
                          }`}
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : item.modulesUnlocked ? (
                            <Lock className="w-3.5 h-3.5" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5" />
                          )}
                          {item.modulesUnlocked ? 'Kunci Modul' : 'Aktifkan Modul'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
