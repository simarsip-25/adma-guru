import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  ClipboardCheck,
  KeyRound,
  LogIn,
  Play,
  Printer,
  ShieldCheck,
  Smartphone,
  UserPlus,
} from 'lucide-react';
import { CurriculumType, TeacherProfile, TeacherWorkspaceData } from '../../types';
import { CURRICULUM_TERMS } from '../../lib/curriculum';
import {
  getAllTeachers,
  loginTeacher,
  registerTeacher,
  validateNewPassword,
} from '../../lib/storage';
import {
  apiForgotPassword,
  apiLogin,
  apiRegister,
  apiResetPassword,
  isApiMode,
} from '../../lib/api';
import { isValidWhatsApp } from '../../lib/utils';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import { PrivacyPolicyModal, SupportModal } from '../ui/LegalSupportModals';
import authTeacherDeskImg from '../../assets/images/auth_teacher_desk_1797946459119.jpg';

type AuthMode = 'landing' | 'login' | 'register' | 'forgot' | 'reset';

interface AuthPageProps {
  initialMode?: 'landing' | 'login' | 'register';
  onAuthenticated: (teacher: TeacherProfile, initialWorkspace?: TeacherWorkspaceData) => void;
  onStartDemo: () => void;
}

const CURRICULUM_OPTIONS: CurriculumType[] = ['merdeka', 'k13', 'umum'];

export function AuthPage({ initialMode = 'landing', onAuthenticated, onStartDemo }: AuthPageProps) {
  const apiEnabled = isApiMode();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [resetToken, setResetToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nip, setNip] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [subject, setSubject] = useState('');
  const [curriculum, setCurriculum] = useState<CurriculumType>('merdeka');
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showSupport, setShowSupport] = useState(false);

  // Forgot & Reset fields
  const [forgotEmail, setForgotEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('reset_token');
    if (token) {
      setResetToken(token);
      setMode('reset');
      // Bersihkan token dari URL agar tidak tersimpan di riwayat browser
      params.delete('reset_token');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setSuccessMsg('');
  };

  const registeredCount = apiEnabled ? 0 : getAllTeachers().length;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    const res = apiEnabled
      ? await apiLogin(loginEmail, loginPassword)
      : await loginTeacher(loginEmail, loginPassword);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onAuthenticated(res.teacher);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!isValidWhatsApp(whatsapp)) {
      setError('Nomor WhatsApp wajib diisi dengan benar (9–16 digit, contoh: 081234567890).');
      return;
    }
    const pwError = validateNewPassword(password);
    if (pwError) {
      setError(pwError);
      return;
    }
    setLoading(true);
    if (apiEnabled) {
      const res = await apiRegister({
        name,
        email,
        password,
        nip,
        whatsapp,
        schoolName,
        subject,
        curriculum,
      });
      setLoading(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onAuthenticated(res.teacher, res.workspace);
      return;
    }

    const res = await registerTeacher({
      name,
      email,
      password,
      nip,
      whatsapp,
      schoolName,
      subject,
      curriculum,
    });
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onAuthenticated(res.teacher);
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!apiEnabled) {
      setError(
        'Reset password melalui email hanya aktif saat aplikasi terhubung ke server Cloudflare dengan layanan email terpasang.'
      );
      return;
    }
    setLoading(true);
    const res = await apiForgotPassword(forgotEmail);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setSuccessMsg(res.message);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const pwError = validateNewPassword(newPassword);
    if (pwError) {
      setError(pwError);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Konfirmasi password baru tidak sama.');
      return;
    }
    if (!apiEnabled) {
      setError('Reset password hanya tersedia pada mode server.');
      return;
    }
    setLoading(true);
    const res = await apiResetPassword(resetToken, newPassword);
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setResetToken('');
    setNewPassword('');
    setConfirmNewPassword('');
    setMode('login');
    setSuccessMsg(res.message);
  };

  // --- HALAMAN PENGANTAR (LANDING & PRATINJAU) ---
  if (mode === 'landing') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white/95 backdrop-blur border-b border-slate-200 sticky top-0 z-20">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <span className="text-lg font-bold tracking-tight text-slate-900">AdmaGuru</span>
            </div>
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="hidden sm:block">
                <PWAInstallButton compact />
              </div>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="px-3.5 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
              >
                Daftar Gratis
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1">
          <section className="max-w-6xl mx-auto px-5 sm:px-8 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-teal-800">
                Administrasi Guru Mata Pelajaran
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold text-slate-900 leading-[1.15] tracking-tight [text-wrap:balance]">
                Input nilai, presensi, dan perangkat ajar lebih cepat langsung dari HP.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                Dirancang untuk guru mapel yang mengajar banyak kelas dan ratusan murid. Mendukung
                Kurikulum Merdeka, K13, maupun Umum/Fleksibel—lengkap dengan cetak dokumen A4 siap
                supervisi.
              </p>

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <button
                  type="button"
                  onClick={onStartDemo}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-teal-700 rounded-xl hover:bg-teal-800 transition-colors shadow-sm"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Coba Demo (Tanpa Daftar)
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors"
                >
                  Buat Akun Guru
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-500">
                <span>Tanpa kartu kredit</span>
                <span aria-hidden="true">·</span>
                <span>Data terpisah per guru</span>
                <span aria-hidden="true">·</span>
                <span>Backup JSON &amp; CSV kapan saja</span>
              </div>
            </div>

            {/* Pratinjau visual ruang kerja */}
            <div className="lg:col-span-6">
              <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                <div className="relative h-44 sm:h-48 overflow-hidden bg-slate-900">
                  <img
                    src={authTeacherDeskImg}
                    alt="Suasana kerja guru mata pelajaran menyiapkan administrasi pembelajaran"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-90"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/25 to-transparent" />
                  <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-3 text-white">
                    <div>
                      <p className="text-xs text-slate-200">Contoh Ruang Kerja Guru</p>
                      <p className="text-lg font-semibold leading-tight">Matematika · Kurikulum Merdeka</p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-100 bg-slate-900/60 px-2.5 py-1 rounded-md">
                      2026/2027 - Ganjil
                    </span>
                  </div>
                </div>

                <div className="p-5 sm:p-6 space-y-5">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <p className="text-xs text-slate-500">Total Siswa</p>
                      <p className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                        272
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <p className="text-xs text-slate-500">Kehadiran</p>
                      <p className="text-xl font-semibold text-teal-800 font-mono tabular-nums mt-0.5">
                        96%
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <p className="text-xs text-slate-500">Rata-rata</p>
                      <p className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                        82,4
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Alur Kerja Terhubung
                    </p>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl text-sm">
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-800">Presensi &amp; Jurnal Kelas VIII-A</span>
                        <span className="text-xs font-medium text-emerald-700">Selesai</span>
                      </div>
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-800">Input Nilai Sumatif (Mode HP)</span>
                        <span className="text-xs font-mono tabular-nums text-slate-600">32/34 siswa</span>
                      </div>
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-800">Cetak Leger &amp; Rekap Absensi A4</span>
                        <span className="text-xs font-medium text-teal-700">Siap Cetak</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="border-t border-slate-200 bg-white">
            <div className="max-w-6xl mx-auto px-5 sm:px-8 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="space-y-2">
                <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900">Nyaman di HP</h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Input nilai per tugas dan presensi kartu besar tanpa perlu geser tabel ke samping.
                </p>
              </div>
              <div className="space-y-2">
                <div className="w-9 h-9 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900">Adaptif 3 Kurikulum</h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Istilah TP/KKTP, KD/KI-3/KI-4, hingga format umum menyesuaikan pilihan akun Anda.
                </p>
              </div>
              <div className="space-y-2">
                <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                  <Printer className="w-5 h-5" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900">Siap Cetak Supervisi</h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Kop sekolah, rata-rata kelas otomatis, dan tanda tangan langsung tersusun rapi ukuran A4.
                </p>
              </div>
              <div className="space-y-2">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h2 className="text-sm font-semibold text-slate-900">Aman &amp; Cepat</h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Penyimpanan terpisah per guru, password terenkripsi, dan perlindungan percobaan masuk berulang.
                </p>
              </div>
            </div>
          </section>
        </main>

        <footer className="border-t border-slate-200 bg-slate-50 py-5 px-5 sm:px-8">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <span>AdmaGuru — Ruang kerja administrasi guru mata pelajaran.</span>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
              <div className="sm:hidden">
                <PWAInstallButton compact />
              </div>
              <button
                type="button"
                onClick={() => setShowPrivacy(true)}
                className="hover:text-slate-900 underline-offset-2 hover:underline"
              >
                Kebijakan Privasi
              </button>
              <button
                type="button"
                onClick={() => setShowSupport(true)}
                className="hover:text-slate-900 underline-offset-2 hover:underline"
              >
                Bantuan &amp; Lapor Bug
              </button>
              <span>
                {apiEnabled ? 'Server Cloudflare D1 & R2' : 'Mode pratinjau lokal'}
              </span>
            </div>
          </div>
        </footer>

        <PrivacyPolicyModal open={showPrivacy} onClose={() => setShowPrivacy(false)} />
        <SupportModal open={showSupport} onClose={() => setShowSupport(false)} />
      </div>
    );
  }

  // --- HALAMAN AUTENTIKASI (MASUK / DAFTAR / LUPA / RESET PASSWORD) ---
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left editorial panel */}
      <div className="relative lg:w-[46%] min-h-[240px] lg:min-h-screen bg-slate-900 overflow-hidden flex flex-col justify-between p-8 lg:p-12">
        <img
          src={authTeacherDeskImg}
          alt="Meja kerja guru dengan buku perencanaan ajar di ruang kelas yang terang"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/35" />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => switchMode('landing')}
            className="flex items-center gap-2.5 text-white hover:opacity-90 transition-opacity"
          >
            <div className="w-9 h-9 rounded-lg bg-teal-700 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <span className="text-xl font-bold tracking-tight">AdmaGuru</span>
          </button>
          <button
            type="button"
            onClick={onStartDemo}
            className="text-xs font-medium text-white bg-white/15 hover:bg-white/25 backdrop-blur px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap"
          >
            Coba Demo
          </button>
        </div>

        <div className="relative z-10 mt-10 lg:mt-0 max-w-md">
          <h1 className="text-3xl lg:text-4xl font-semibold text-white leading-tight [text-wrap:balance]">
            Ruang kerja administrasi guru mata pelajaran yang rapi dan terarah.
          </h1>
          <p className="mt-4 text-sm lg:text-base text-slate-200 leading-relaxed">
            Kelola data kelas, perangkat ajar, jurnal harian, presensi siswa, penilaian otomatis,
            hingga laporan cetak siap supervisi dalam satu aplikasi.
          </p>
          <div className="mt-6 pt-5 border-t border-white/20 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-200">
            <span>Multi-Guru Terpisah</span>
            <span aria-hidden="true">·</span>
            <span>Kurikulum Merdeka</span>
            <span aria-hidden="true">·</span>
            <span>K13</span>
            <span aria-hidden="true">·</span>
            <span>Umum / Fleksibel</span>
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white">
        <div className="w-full max-w-lg">
          <button
            type="button"
            onClick={() => switchMode(mode === 'forgot' || mode === 'reset' ? 'login' : 'landing')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {mode === 'forgot' || mode === 'reset' ? 'Kembali ke halaman masuk' : 'Kembali ke beranda'}
          </button>

          <div className="mb-6">
            <h2 className="text-2xl font-semibold text-slate-900">
              {mode === 'login' && 'Masuk ke Akun Guru'}
              {mode === 'register' && 'Daftar Akun Guru'}
              {mode === 'forgot' && 'Lupa Password'}
              {mode === 'reset' && 'Atur Ulang Password'}
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              {mode === 'login' &&
                (apiEnabled
                  ? 'Gunakan email dan password akun guru Anda.'
                  : 'Gunakan email dan password yang terdaftar di perangkat ini.')}
              {mode === 'register' && 'Setiap akun memiliki ruang data dan kurikulum sendiri.'}
              {mode === 'forgot' &&
                'Masukkan email akun Anda untuk menerima tautan pengaturan ulang password.'}
              {mode === 'reset' && 'Buat password baru yang kuat agar akun Anda tetap aman.'}
            </p>
          </div>

          {(mode === 'login' || mode === 'register') && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`flex items-center justify-center gap-2 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LogIn className="w-4 h-4" />
                Masuk
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`flex items-center justify-center gap-2 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                Daftar Akun
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="mb-4 px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
              {successMsg}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Email</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="nama@sekolah.sch.id"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-sm font-medium text-slate-700">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(loginEmail);
                      switchMode('forgot');
                    }}
                    className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline"
                  >
                    Lupa password?
                  </button>
                </div>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-60"
              >
                {loading ? 'Memeriksa akun...' : 'Masuk ke Dashboard'}
                <ChevronRight className="w-4 h-4" />
              </button>

              {registeredCount > 0 && (
                <p className="text-xs text-slate-500 pt-2">
                  Saat ini terdapat{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-700">
                    {registeredCount}
                  </span>{' '}
                  akun guru tersimpan secara lokal di browser ini.
                </p>
              )}
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Nama Lengkap &amp; Gelar
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Budi Santoso, S.Pd."
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    NIP / NUPTK (Opsional)
                  </label>
                  <input
                    type="text"
                    value={nip}
                    onChange={(e) => setNip(e.target.value)}
                    placeholder="19850101 201001 1 001"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Nama Sekolah</label>
                  <input
                    type="text"
                    required
                    value={schoolName}
                    onChange={(e) => setSchoolName(e.target.value)}
                    placeholder="SMP Negeri 1 Contoh"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Mata Pelajaran Utama
                  </label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Matematika / IPA / Sejarah"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@sekolah.sch.id"
                    className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Nomor WhatsApp
                  </label>
                  <input
                    type="tel"
                    required
                    inputMode="tel"
                    autoComplete="tel"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="081234567890"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Agar admin dapat membantu jika ada kendala akun.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 8 karakter (huruf & angka)"
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Pilih Kurikulum
                </label>
                <div className="space-y-2">
                  {CURRICULUM_OPTIONS.map((opt) => {
                    const info = CURRICULUM_TERMS[opt];
                    const selected = curriculum === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setCurriculum(opt)}
                        className={`w-full text-left flex items-start justify-between gap-3 px-3.5 py-3 rounded-lg border transition-colors ${
                          selected
                            ? 'border-teal-700 bg-teal-50/60 text-slate-900'
                            : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900">{info.name}</div>
                          <div className="text-xs text-slate-500 mt-0.5">{info.exampleSummary}</div>
                        </div>
                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 mt-0.5 ${
                            selected
                              ? 'border-teal-700 bg-teal-700 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {selected && <Check className="w-3 h-3" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-60"
              >
                {loading ? 'Membuat akun...' : 'Buat Akun & Mulai'}
                <ChevronRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Email Terdaftar
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="nama@sekolah.sch.id"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? 'Mengirim tautan...' : 'Kirim Tautan Reset Password'}
              </button>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Password Baru
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min. 8 karakter (huruf & angka)"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Konfirmasi Password Baru
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Ulangi password baru"
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                {loading ? 'Menyimpan...' : 'Simpan Password Baru'}
              </button>
            </form>
          )}

          <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowPrivacy(true)}
                className="hover:text-slate-900 underline-offset-2 hover:underline"
              >
                Kebijakan Privasi
              </button>
              <button
                type="button"
                onClick={() => setShowSupport(true)}
                className="hover:text-slate-900 underline-offset-2 hover:underline"
              >
                Bantuan
              </button>
            </div>
            <span>{apiEnabled ? 'Cloudflare D1 & R2' : 'Mode lokal browser'}</span>
          </div>
        </div>
      </div>

      <PrivacyPolicyModal open={showPrivacy} onClose={() => setShowPrivacy(false)} />
      <SupportModal open={showSupport} onClose={() => setShowSupport(false)} />
    </div>
  );
}
