import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import { DayOfWeek } from '../types';

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayIndonesianDay(): DayOfWeek {
  const days: DayOfWeek[] = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const idx = new Date().getDay(); // 0=Sunday, 1=Monday...
  if (idx === 0) return 'Senin';
  return days[idx - 1] ?? 'Senin';
}

export function formatIndonesianDate(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts.map(Number);
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];
  return `${d} ${months[(m - 1) % 12]} ${y}`;
}

export function formatIndonesianDateLong(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts.map(Number);
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  return `${d} ${months[(m - 1) % 12]} ${y}`;
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(`${salt}:${password}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    const bytes = Array.from(new Uint8Array(digest));
    return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Minimal deterministic fallback if WebCrypto unavailable
  let hash = 0;
  const str = `${salt}:${password}`;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16);
}

export function generateSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint8Array(12);
    crypto.getRandomValues(arr);
    return Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(36).slice(2, 14);
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes('"') || str.includes(',') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function downloadXlsx(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
  sheetName = 'Data'
): Promise<void> {
  const safeName = filename.replace(/\.csv$/i, '').replace(/\.xlsx$/i, '') + '.xlsx';
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Data';

  const headerRow: Row = headers.map((h) => ({
    value: String(h ?? ''),
    fontWeight: 'bold' as const,
    backgroundColor: '#F1F5F9',
    textColor: '#0F172A',
    bottomBorderStyle: 'thin' as const,
    bottomBorderColor: '#CBD5E1',
  }));

  const dataRows: Row[] = rows.map((row) =>
    row.map((val) => {
      if (typeof val === 'number' && Number.isFinite(val)) {
        return { value: val, type: Number };
      }
      return { value: String(val ?? ''), type: String };
    })
  );

  const columns = headers.map((h, colIdx) => {
    let maxLen = String(h ?? '').length;
    for (let i = 0; i < Math.min(rows.length, 200); i++) {
      const len = String(rows[i]?.[colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { width: Math.max(10, Math.min(45, maxLen + 4)) };
  });

  await writeXlsxFile(
    [headerRow, ...dataRows],
    { sheet: safeSheet, columns, stickyRowsCount: 1 },
    { worker: false }
  ).toFile(safeName);
}

export function normalizeWhatsApp(raw: string): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
}

export function isValidWhatsApp(raw: string): boolean {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  return digits.length >= 9 && digits.length <= 16;
}

export function formatWhatsAppDisplay(raw?: string): string {
  const norm = normalizeWhatsApp(raw || '');
  if (!norm) return '-';
  if (norm.startsWith('62')) return `+${norm.slice(0, 2)} ${norm.slice(2)}`;
  return `+${norm}`;
}

export function isSafeLogoDataUrl(raw?: string): boolean {
  const str = String(raw || '').trim();
  if (!str) return false;
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(str);
}

export function resizeImageToLogoDataUrl(file: File, maxSize = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      reject(new Error('Format logo harus PNG, JPEG, atau WebP.'));
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      reject(new Error('Ukuran file logo maksimal 3 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File gambar tidak valid.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser tidak mendukung pemrosesan gambar.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outputType = file.type === 'image/png' ? 'image/png' : 'image/webp';
        let dataUrl = canvas.toDataURL(outputType, 0.85);
        if (dataUrl.length > 140000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        }
        if (dataUrl.length > 145000) {
          reject(new Error('Resolusi logo terlalu besar setelah dikompresi. Gunakan gambar yang lebih sederhana.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === ',' || ch === ';') && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function getPromesMonths(semester: 'Ganjil' | 'Genap'): { key: string; label: string }[] {
  if (semester === 'Ganjil') {
    return [
      { key: 'Jul', label: 'Juli' },
      { key: 'Agu', label: 'Agustus' },
      { key: 'Sep', label: 'September' },
      { key: 'Okt', label: 'Oktober' },
      { key: 'Nov', label: 'November' },
      { key: 'Des', label: 'Desember' },
    ];
  }
  return [
    { key: 'Jan', label: 'Januari' },
    { key: 'Feb', label: 'Februari' },
    { key: 'Mar', label: 'Maret' },
    { key: 'Apr', label: 'April' },
    { key: 'Mei', label: 'Mei' },
    { key: 'Jun', label: 'Juni' },
  ];
}
