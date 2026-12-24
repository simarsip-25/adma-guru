import React, { useState } from 'react';
import { Check, Copy, ImagePlus, KeyRound, Plus, Save, Trash2, X } from 'lucide-react';
import { AcademicPeriod, CurriculumType, SemesterLabel, TeacherProfile, TeacherWorkspaceData } from '../../types';
import { CURRICULUM_TERMS } from '../../lib/curriculum';
import {
  createId,
  formatWhatsAppDisplay,
  isSafeLogoDataUrl,
  isValidWhatsApp,
  normalizeWhatsApp,
  resizeImageToLogoDataUrl,
} from '../../lib/utils';
import {
  changeTeacherPassword,
  copyPeriodRoster,
  DEFAULT_WEIGHTS,
  deleteTeacherAccount,
  validateNewPassword,
} from '../../lib/storage';
import { apiChangePassword, apiDeleteAccount, isApiMode } from '../../lib/api';

interface ProfileViewProps {
  teacher: TeacherProfile;
  workspace: TeacherWorkspaceData;
  isDemo?: boolean;
  onUpdateTeacher: (next: TeacherProfile) => void;
  onUpdateWorkspace: (next: TeacherWorkspaceData) => void;
  onAccountDeleted: () => void;
  onNotify: (msg: string) => void;
}

export function ProfileView({
  teacher,
  workspace,
  isDemo = false,
  onUpdateTeacher,
  onUpdateWorkspace,
  onAccountDeleted,
  onNotify,
}: ProfileViewProps) {
  const [name, setName] = useState(teacher.name);
  const [nip, setNip] = useState(teacher.nip);
  const [whatsapp, setWhatsapp] = useState(teacher.whatsapp ? formatWhatsAppDisplay(teacher.whatsapp) : '');
  const [subject, setSubject] = useState(teacher.subject);
  const [schoolName, setSchoolName] = useState(teacher.schoolName);
  const [schoolAddress, setSchoolAddress] = useState(teacher.schoolAddress);
  const [schoolLogoUrl, setSchoolLogoUrl] = useState(teacher.schoolLogoUrl || '');
  const [logoLoading, setLogoLoading] = useState(false);
  const [principalName, setPrincipalName] = useState(teacher.principalName);
  const [principalNip, setPrincipalNip] = useState(teacher.principalNip);
  const [city, setCity] = useState(teacher.city);
  const [curriculum, setCurriculum] = useState<CurriculumType>(teacher.curriculum);

  // Add period form
  const [newYear, setNewYear] = useState('2026/2027');
  const [newSemester, setNewSemester] = useState<SemesterLabel>('Genap');
  const [copySourcePeriodId, setCopySourcePeriodId] = useState<string>('');

  // Security: Change password
  const apiEnabled = isApiMode();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');

  // Security: Delete account
  const [showDeleteForm, setShowDeleteForm] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const handleSelectLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoLoading(true);
    try {
      const dataUrl = await resizeImageToLogoDataUrl(file, 160);
      setSchoolLogoUrl(dataUrl);
      onNotify('Logo sekolah siap disimpan. Klik "Simpan Profil" untuk menerapkan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memproses logo sekolah.');
    } finally {
      setLogoLoading(false);
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedWa = whatsapp.trim();
    if (cleanedWa && !isValidWhatsApp(cleanedWa)) {
      onNotify('Format nomor WhatsApp tidak valid (9–16 digit).');
      return;
    }
    onUpdateTeacher({
      ...teacher,
      name: name.trim() || teacher.name,
      nip: nip.trim(),
      whatsapp: cleanedWa ? normalizeWhatsApp(cleanedWa) : '',
      subject: subject.trim() || teacher.subject,
      schoolName: schoolName.trim() || teacher.schoolName,
      schoolAddress: schoolAddress.trim(),
      schoolLogoUrl: isSafeLogoDataUrl(schoolLogoUrl) ? schoolLogoUrl : '',
      principalName: principalName.trim(),
      principalNip: principalNip.trim(),
      city: city.trim() || 'Indonesia',
      curriculum,
    });
    onNotify('Profil akademik & preferensi kurikulum berhasil disimpan.');
  };

  const handleAddPeriod = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedYear = newYear.trim();
    if (!cleanedYear) return;
    const label = `${cleanedYear} - ${newSemester}`;
    if (workspace.periods.some((p) => p.label.toLowerCase() === label.toLowerCase())) {
      onNotify('Tahun ajaran dan semester tersebut sudah ada.');
      return;
    }
    const period: AcademicPeriod = {
      id: createId('per'),
      year: cleanedYear,
      semester: newSemester,
      label,
    };
    let nextWs: TeacherWorkspaceData = {
      ...workspace,
      periods: [...workspace.periods, period],
      weightsByPeriod: {
        ...workspace.weightsByPeriod,
        [period.id]: { ...DEFAULT_WEIGHTS },
      },
    };
    let copiedMsg = '';
    if (copySourcePeriodId) {
      const copied = copyPeriodRoster(nextWs, copySourcePeriodId, period.id);
      nextWs = copied.nextWorkspace;
      if (copied.copiedClasses > 0) {
        copiedMsg = ` (${copied.copiedClasses} kelas & ${copied.copiedStudents} siswa disalin)`;
      }
    }
    onUpdateWorkspace(nextWs);
    onUpdateTeacher({ ...teacher, activePeriodId: period.id });
    setCopySourcePeriodId('');
    onNotify(`Periode "${label}" berhasil ditambahkan dan diaktifkan${copiedMsg}.`);
  };

  const handleCopyRosterToActive = (sourceId: string) => {
    const activeId = teacher.activePeriodId;
    if (!sourceId || sourceId === activeId) return;
    const copied = copyPeriodRoster(workspace, sourceId, activeId);
    if (copied.copiedClasses === 0) {
      onNotify('Tidak ada kelas baru yang disalin (semua nama kelas sudah ada di periode aktif).');
      return;
    }
    onUpdateWorkspace(copied.nextWorkspace);
    onNotify(`${copied.copiedClasses} kelas & ${copied.copiedStudents} siswa berhasil disalin ke periode aktif.`);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemo) return;
    setPwError('');
    setPwSuccess('');
    const pwErr = validateNewPassword(newPassword);
    if (pwErr) {
      setPwError(pwErr);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwError('Konfirmasi password baru tidak sama.');
      return;
    }
    if (currentPassword === newPassword) {
      setPwError('Password baru harus berbeda dari password saat ini.');
      return;
    }

    setPwLoading(true);
    if (apiEnabled) {
      const res = await apiChangePassword(currentPassword, newPassword);
      setPwLoading(false);
      if (!res.ok) {
        setPwError(res.error);
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPwSuccess('Password berhasil diperbarui. Sesi pada perangkat lain telah dikeluarkan.');
      onNotify('Password akun berhasil diperbarui.');
      return;
    }

    const res = await changeTeacherPassword(teacher.id, currentPassword, newPassword);
    setPwLoading(false);
    if (!res.ok) {
      setPwError(res.error);
      return;
    }
    onUpdateTeacher(res.teacher);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setPwSuccess('Password akun lokal berhasil diperbarui.');
    onNotify('Password akun berhasil diperbarui.');
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemo) return;
    setDeleteError('');
    if (deleteConfirmText.trim().toUpperCase() !== 'HAPUS') {
      setDeleteError('Ketik kata HAPUS untuk mengonfirmasi penghapusan akun.');
      return;
    }
    if (!deletePassword) {
      setDeleteError('Masukkan password akun Anda untuk konfirmasi.');
      return;
    }

    setDeleteLoading(true);
    if (apiEnabled) {
      const res = await apiDeleteAccount(deletePassword);
      setDeleteLoading(false);
      if (!res.ok) {
        setDeleteError(res.error);
        return;
      }
      onNotify('Akun dan seluruh data berhasil dihapus.');
      onAccountDeleted();
      return;
    }

    const res = await deleteTeacherAccount(teacher.id, deletePassword);
    setDeleteLoading(false);
    if (!res.ok) {
      setDeleteError(res.error);
      return;
    }
    onNotify('Akun lokal dan seluruh data berhasil dihapus.');
    onAccountDeleted();
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Profil Akademik &amp; Sekolah</h1>
        <p className="text-sm text-slate-500 mt-1">
          Identitas ini digunakan otomatis pada kop laporan cetak, leger nilai, dan tanda tangan dokumen.
        </p>
      </div>

      <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Nama Lengkap &amp; Gelar</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">NIP / NUPTK</label>
            <input
              type="text"
              value={nip}
              onChange={(e) => setNip(e.target.value)}
              placeholder="19850101 201001 1 001"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Mata Pelajaran Utama</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Email Akun</label>
            <input
              type="email"
              value={teacher.email}
              disabled
              className="w-full px-3 py-2 text-sm bg-slate-50 text-slate-500 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Nomor WhatsApp</label>
            <input
              type="tel"
              inputMode="tel"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="081234567890"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Hanya digunakan admin untuk bantuan teknis akun.
            </p>
          </div>
        </div>

        <div className="pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
              {schoolLogoUrl && isSafeLogoDataUrl(schoolLogoUrl) ? (
                <img
                  src={schoolLogoUrl}
                  alt="Logo sekolah"
                  className="w-full h-full object-contain p-1"
                />
              ) : (
                <ImagePlus className="w-6 h-6 text-slate-400" />
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-1.5">
              <p className="text-sm font-medium text-slate-900">Logo Sekolah (Kop Laporan Cetak)</p>
              <p className="text-xs text-slate-500">
                Opsional. Format PNG, JPEG, atau WebP — otomatis diperkecil agar cepat dimuat saat cetak A4.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-white border border-teal-300 rounded-lg hover:bg-teal-50 cursor-pointer transition-colors">
                  <ImagePlus className="w-3.5 h-3.5" />
                  {logoLoading ? 'Memproses...' : schoolLogoUrl ? 'Ganti Logo' : 'Unggah Logo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleSelectLogo(e)}
                    className="sr-only"
                    disabled={logoLoading}
                  />
                </label>
                {schoolLogoUrl && (
                  <button
                    type="button"
                    onClick={() => setSchoolLogoUrl('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    Hapus Logo
                  </button>
                )}
              </div>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Nama Sekolah / Madrasah</label>
            <input
              type="text"
              required
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Kota / Tempat Tanda Tangan</label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Mis. Bandung / Surabaya"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Alamat Sekolah</label>
            <input
              type="text"
              value={schoolAddress}
              onChange={(e) => setSchoolAddress(e.target.value)}
              placeholder="Jl. Pendidikan No. 10, Kecamatan..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Nama Kepala Sekolah</label>
            <input
              type="text"
              value={principalName}
              onChange={(e) => setPrincipalName(e.target.value)}
              placeholder="Drs. H. Ahmad Hidayat, M.Pd."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">NIP Kepala Sekolah</label>
            <input
              type="text"
              value={principalNip}
              onChange={(e) => setPrincipalNip(e.target.value)}
              placeholder="19720512 199802 1 002"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
          </div>
        </div>

        <div className="pt-5 border-t border-slate-100">
          <label className="block text-sm font-medium text-slate-700 mb-2">
            Kurikulum Aktif (mengubah istilah di seluruh modul)
          </label>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(['merdeka', 'k13', 'umum'] as CurriculumType[]).map((opt) => {
              const info = CURRICULUM_TERMS[opt];
              const selected = curriculum === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setCurriculum(opt)}
                  className={`text-left p-3.5 rounded-lg border transition-colors ${
                    selected
                      ? 'border-teal-700 bg-teal-50/60'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{info.name}</span>
                    {selected && <Check className="w-4 h-4 text-teal-700 shrink-0" />}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{info.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            className="flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
          >
            <Save className="w-4 h-4" />
            Simpan Profil
          </button>
        </div>
      </form>

      {/* Multi-semester management */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Tahun Ajaran &amp; Semester</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tambahkan periode baru agar arsip semester sebelumnya tetap utuh dan terpisah.
          </p>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
          {workspace.periods.map((p) => {
            const active = p.id === teacher.activePeriodId;
            const clsCount = workspace.classrooms.filter((c) => c.periodId === p.id).length;
            const clsIds = new Set(
              workspace.classrooms.filter((c) => c.periodId === p.id).map((c) => c.id)
            );
            const stuCount = workspace.students.filter((s) => clsIds.has(s.classroomId)).length;
            return (
              <div key={p.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-sm font-medium text-slate-900 font-mono tabular-nums">
                    {p.label}
                  </span>
                  <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    {clsCount} kelas · {stuCount} siswa
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {!active && clsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => handleCopyRosterToActive(p.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors"
                      title="Salin daftar kelas & siswa dari periode ini ke periode aktif"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Salin ke Aktif
                    </button>
                  )}
                  {active ? (
                    <span className="text-xs font-medium text-teal-700">Aktif digunakan</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateTeacher({ ...teacher, activePeriodId: p.id });
                        onNotify(`Beralih ke periode ${p.label}.`);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition-colors"
                    >
                      Aktifkan
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <form onSubmit={handleAddPeriod} className="space-y-3 pt-2">
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={newYear}
              onChange={(e) => setNewYear(e.target.value)}
              placeholder="2026/2027"
              className="flex-1 px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            />
            <select
              value={newSemester}
              onChange={(e) => setNewSemester(e.target.value as SemesterLabel)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
            <button
              type="submit"
              className="flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Tambah Periode
            </button>
          </div>
          {workspace.periods.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs text-slate-600">
              <label htmlFor="copy-source-period" className="shrink-0">
                Salin kelas &amp; siswa otomatis dari:
              </label>
              <select
                id="copy-source-period"
                value={copySourcePeriodId}
                onChange={(e) => setCopySourcePeriodId(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-teal-700"
              >
                <option value="">Tidak perlu (mulai kosong)</option>
                {workspace.periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </form>
      </section>

      {/* Keamanan Akun: Ganti Password */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <KeyRound className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Keamanan &amp; Password</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Gunakan kombinasi minimal 8 karakter berupa huruf dan angka.
            </p>
          </div>
        </div>

        {isDemo ? (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
            Pengubahan password dan penghapusan akun tidak aktif pada Mode Demo.
          </p>
        ) : (
          <form onSubmit={handleChangePassword} className="space-y-4 pt-1">
            {pwError && (
              <div className="px-3.5 py-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
                {pwError}
              </div>
            )}
            {pwSuccess && (
              <div className="px-3.5 py-2.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                {pwSuccess}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Password Saat Ini
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Password lama"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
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
                  placeholder="Min. 8 huruf & angka"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Ulangi Password Baru
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Konfirmasi password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={pwLoading}
                className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                {pwLoading ? 'Menyimpan...' : 'Perbarui Password'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Area Berbahaya: Hapus Akun Permanen */}
      {!isDemo && (
        <section className="bg-rose-50/40 border border-rose-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-rose-900">Hapus Akun Permanen</h2>
              <p className="text-xs text-rose-700 mt-0.5">
                Seluruh data kelas, siswa, nilai, presensi, perangkat ajar, dan lampiran file akan dihapus permanen. Pastikan Anda sudah mengunduh Backup JSON jika masih diperlukan.
              </p>
            </div>
            {!showDeleteForm && (
              <button
                type="button"
                onClick={() => {
                  setShowDeleteForm(true);
                  setDeleteError('');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-rose-700 bg-white border border-rose-300 rounded-lg hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-4 h-4" />
                Hapus Akun
              </button>
            )}
          </div>

          {showDeleteForm && (
            <form onSubmit={handleDeleteAccount} className="pt-3 border-t border-rose-200 space-y-3">
              {deleteError && (
                <div className="px-3.5 py-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {deleteError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-rose-900 mb-1">
                    Ketik <span className="font-mono font-bold">HAPUS</span> untuk konfirmasi
                  </label>
                  <input
                    type="text"
                    required
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="HAPUS"
                    className="w-full px-3 py-2 text-sm bg-white border border-rose-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-rose-900 mb-1">
                    Konfirmasi Password Akun
                  </label>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Masukkan password Anda"
                    className="w-full px-3 py-2 text-sm bg-white border border-rose-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteForm(false);
                    setDeletePassword('');
                    setDeleteConfirmText('');
                    setDeleteError('');
                  }}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={deleteLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-rose-700 rounded-lg hover:bg-rose-800 transition-colors disabled:opacity-60"
                >
                  <Trash2 className="w-4 h-4" />
                  {deleteLoading ? 'Menghapus...' : 'Hapus Permanen'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
