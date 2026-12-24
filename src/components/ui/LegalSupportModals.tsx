import { HelpCircle, Mail, MessageCircle, ShieldCheck, X } from 'lucide-react';
import { normalizeWhatsApp } from '../../lib/utils';

const SUPPORT_WA = normalizeWhatsApp(String(import.meta.env.VITE_SUPPORT_WHATSAPP || ''));
const SUPPORT_EMAIL = String(import.meta.env.VITE_SUPPORT_EMAIL || '').trim();

interface ModalProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyPolicyModal({ open, onClose }: ModalProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Kebijakan Privasi AdmaGuru</h2>
              <p className="text-xs text-slate-500">Ringkasan penanganan data guru &amp; siswa</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
          <div>
            <h3 className="font-semibold text-slate-900">1. Data yang Disimpan</h3>
            <p className="mt-0.5">
              AdmaGuru menyimpan identitas guru (nama, email, nomor WhatsApp, NIP opsional, sekolah,
              dan logo sekolah opsional) serta data administrasi pembelajaran (kelas, siswa, jadwal,
              presensi, jurnal, nilai, dan lampiran file) khusus di ruang kerja akun Anda.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">2. Kegunaan Nomor WhatsApp &amp; Email</h3>
            <p className="mt-0.5">
              Email digunakan untuk masuk dan reset password. Nomor WhatsApp hanya digunakan oleh
              administrator untuk membantu kendala akun atau menyampaikan informasi penting layanan—
              tidak dijual atau dibagikan ke pihak ketiga.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">3. Kerahasiaan Data Siswa</h3>
            <p className="mt-0.5">
              Setiap akun guru memiliki penyimpanan terpisah dan tidak dapat dilihat oleh akun guru
              lain. Password disimpan dalam bentuk terenkripsi satu arah.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">4. Kendali &amp; Penghapusan Data</h3>
            <p className="mt-0.5">
              Anda dapat mengunduh salinan data (Backup JSON / Export Excel) kapan saja serta
              menghapus akun beserta seluruh data secara permanen melalui menu{' '}
              <strong>Profil Akademik</strong>.
            </p>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}

export function SupportModal({ open, onClose }: ModalProps) {
  if (!open) return null;
  const waHref = SUPPORT_WA
    ? `https://wa.me/${SUPPORT_WA}?text=${encodeURIComponent(
        'Halo Admin AdmaGuru, saya ingin bertanya / melaporkan kendala pada aplikasi.'
      )}`
    : '';
  const mailHref =
    SUPPORT_EMAIL && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(SUPPORT_EMAIL)
      ? `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Bantuan / Lapor Bug AdmaGuru')}`
      : '';

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Bantuan &amp; Lapor Bug</h2>
              <p className="text-xs text-slate-500">Hubungi pengelola jika mengalami kendala</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">
          Menemukan kendala saat input nilai, cetak laporan, atau lupa akses akun? Kirim pesan
          singkat dengan menyebutkan email akun dan halaman yang bermasalah.
        </p>

        {waHref || mailHref ? (
          <div className="space-y-2.5">
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                Hubungi via WhatsApp
              </a>
            )}
            {mailHref && (
              <a
                href={mailHref}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
              >
                <Mail className="w-4 h-4" />
                Kirim Email ({SUPPORT_EMAIL})
              </a>
            )}
          </div>
        ) : (
          <div className="px-3.5 py-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg leading-relaxed">
            Kontak bantuan belum dikonfigurasi oleh pengelola aplikasi (isi variabel{' '}
            <code className="font-mono">VITE_SUPPORT_WHATSAPP</code> atau{' '}
            <code className="font-mono">VITE_SUPPORT_EMAIL</code>).
          </div>
        )}

        <div className="pt-1 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
