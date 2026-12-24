import React, { useEffect, useRef, useState } from 'react';
import { Download, FileText, Trash2, Upload } from 'lucide-react';
import {
  apiDeleteFile,
  apiDownloadFile,
  apiListFiles,
  apiUploadFile,
  isApiMode,
  UploadedFileMeta,
} from '../../lib/api';

interface R2FilesPanelProps {
  onNotify: (msg: string) => void;
  files?: UploadedFileMeta[];
  loading?: boolean;
  onFilesChange?: (updater: (prev: UploadedFileMeta[]) => UploadedFileMeta[]) => void;
  title?: string;
  subtitle?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function R2FilesPanel({
  onNotify,
  files: controlledFiles,
  loading: controlledLoading,
  onFilesChange,
  title = 'Arsip File Lampiran (Cloudflare R2)',
  subtitle = 'Unggah dokumen PDF, Word, Excel, PowerPoint, atau gambar (maks. 10 MB per file).',
}: R2FilesPanelProps) {
  const apiEnabled = isApiMode();
  const isControlled = controlledFiles !== undefined && onFilesChange !== undefined;
  const [localFiles, setLocalFiles] = useState<UploadedFileMeta[]>([]);
  const [localLoading, setLocalLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const files = isControlled ? controlledFiles : localFiles;
  const loading = isControlled ? Boolean(controlledLoading) : localLoading;
  const updateFiles = isControlled ? onFilesChange : setLocalFiles;

  useEffect(() => {
    if (!apiEnabled || isControlled) return;
    let active = true;
    setLocalLoading(true);
    apiListFiles().then((res) => {
      if (!active) return;
      setLocalLoading(false);
      if (res.ok) setLocalFiles(res.files);
    });
    return () => {
      active = false;
    };
  }, [apiEnabled, isControlled]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploading(true);
    const res = await apiUploadFile(file, 'modul', '');
    setUploading(false);
    if (!res.ok) {
      onNotify(res.error);
      return;
    }
    updateFiles((prev) => [res.file, ...prev]);
    onNotify(`File "${res.file.originalName}" berhasil diunggah ke Cloudflare R2.`);
  };

  const handleDownload = async (file: UploadedFileMeta) => {
    const ok = await apiDownloadFile(file);
    if (!ok) onNotify('Gagal mengunduh file dari server.');
  };

  const handleDelete = async (file: UploadedFileMeta) => {
    const res = await apiDeleteFile(file.id);
    if (!res.ok) {
      onNotify(res.error);
      return;
    }
    updateFiles((prev) => prev.filter((f) => f.id !== file.id));
    onNotify(`File "${file.originalName}" dihapus.`);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>

        {apiEnabled && (
          <div className="shrink-0">
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={handleUpload}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              {uploading ? 'Mengunggah...' : 'Upload File ke R2'}
            </button>
          </div>
        )}
      </div>

      {!apiEnabled ? (
        <div className="p-6 text-xs text-slate-600 leading-relaxed">
          Fitur upload file langsung ke <strong>Cloudflare R2</strong> akan aktif otomatis setelah
          frontend terhubung ke backend <code className="font-mono text-slate-800">backend/worker.js</code> melalui
          variabel lingkungan <code className="font-mono text-slate-800">VITE_API_BASE_URL</code>.
          Untuk saat ini, Anda tetap dapat menempelkan tautan lampiran pada setiap dokumen di atas.
        </div>
      ) : loading ? (
        <div className="p-6 text-sm text-slate-500">Memuat daftar file...</div>
      ) : files.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">
          Belum ada file lampiran tersimpan di R2.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {files.map((f) => (
            <div key={f.id} className="px-5 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="w-4 h-4 text-teal-700 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{f.originalName}</p>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {formatBytes(f.sizeBytes)} · {f.createdAt.slice(0, 10)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownload(f)}
                  className="p-1.5 text-slate-500 hover:text-teal-700 rounded hover:bg-slate-100"
                  title="Unduh file"
                >
                  <Download className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(f)}
                  className="p-1.5 text-slate-500 hover:text-red-700 rounded hover:bg-red-50"
                  title="Hapus file"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
