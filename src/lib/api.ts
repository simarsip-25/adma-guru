import { AdminOverviewData, CurriculumType, TeacherProfile, TeacherWorkspaceData } from '../types';
import { splitDiffIntoBatches, WorkspaceChunkDiff } from './workspaceChunks';

const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

// Session token disimpan hanya di memori JS (tidak di localStorage/sessionStorage)
let memoryToken: string | null = null;

export function isApiMode(): boolean {
  return API_BASE_URL.length > 0;
}

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export interface UploadedFileMeta {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  relatedType: string;
  relatedId: string;
  createdAt: string;
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<{ ok: true; data: T } | { ok: false; error: string; status: number }> {
  if (!API_BASE_URL) {
    return { ok: false, error: 'VITE_API_BASE_URL belum dikonfigurasi.', status: 0 };
  }
  const headers = new Headers(options.headers || {});
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: String(payload?.error || `Permintaan gagal (${res.status})`),
        status: res.status,
      };
    }
    return { ok: true, data: payload as T };
  } catch {
    return {
      ok: false,
      error: 'Tidak dapat terhubung ke server API. Periksa koneksi atau konfigurasi CORS.',
      status: 0,
    };
  }
}

export async function apiRegister(input: {
  name: string;
  email: string;
  password: string;
  schoolName: string;
  subject: string;
  curriculum: CurriculumType;
  nip?: string;
  whatsapp?: string;
}): Promise<
  | { ok: true; teacher: TeacherProfile; workspace: TeacherWorkspaceData }
  | { ok: false; error: string }
> {
  const res = await apiRequest<{
    ok: true;
    token: string;
    teacher: TeacherProfile;
    workspace: TeacherWorkspaceData;
  }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!res.ok) return { ok: false, error: res.error };
  setAuthToken(res.data.token);
  return { ok: true, teacher: res.data.teacher, workspace: res.data.workspace };
}

export async function apiLogin(
  email: string,
  password: string
): Promise<{ ok: true; teacher: TeacherProfile } | { ok: false; error: string }> {
  const res = await apiRequest<{
    ok: true;
    token: string;
    teacher: TeacherProfile;
  }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) return { ok: false, error: res.error };
  setAuthToken(res.data.token);
  return { ok: true, teacher: res.data.teacher };
}

export async function apiLogout(): Promise<void> {
  if (memoryToken) {
    await apiRequest('/api/auth/logout', { method: 'POST' });
  }
  setAuthToken(null);
}

export async function apiForgotPassword(
  email: string
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const res = await apiRequest<{ ok: true; message: string }>('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, message: res.data.message };
}

export async function apiResetPassword(
  token: string,
  newPassword: string
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const res = await apiRequest<{ ok: true; message: string }>('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, message: res.data.message };
}

export async function apiChangePassword(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const res = await apiRequest<{ ok: true; message: string }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, message: res.data.message };
}

export async function apiDeleteAccount(
  password: string
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const res = await apiRequest<{ ok: true; message: string }>('/api/account', {
    method: 'DELETE',
    body: JSON.stringify({ password }),
  });
  if (!res.ok) return { ok: false, error: res.error };
  setAuthToken(null);
  return { ok: true, message: res.data.message };
}

export async function apiUpdateProfile(
  profile: TeacherProfile
): Promise<{ ok: true; teacher: TeacherProfile } | { ok: false; error: string }> {
  const res = await apiRequest<{ ok: true; teacher: TeacherProfile }>('/api/profile', {
    method: 'PUT',
    body: JSON.stringify(profile),
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, teacher: res.data.teacher };
}

export async function apiLoadWorkspace(): Promise<
  { ok: true; workspace: TeacherWorkspaceData } | { ok: false; error: string }
> {
  const res = await apiRequest<{ ok: true; workspace: TeacherWorkspaceData }>('/api/workspace', {
    method: 'GET',
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, workspace: res.data.workspace };
}

export async function apiSaveWorkspace(
  workspace: TeacherWorkspaceData
): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await apiRequest<{ ok: true }>('/api/workspace', {
    method: 'PUT',
    body: JSON.stringify({ workspace }),
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true };
}

export async function apiSaveWorkspaceChunks(
  diff: WorkspaceChunkDiff,
  options: { keepalive?: boolean } = {}
): Promise<{ ok: true; applied: number } | { ok: false; error: string }> {
  const batches = splitDiffIntoBatches(diff, 25);
  if (batches.length === 0) return { ok: true, applied: 0 };

  let applied = 0;
  for (const batch of batches) {
    const body = JSON.stringify(batch);
    const useKeepalive = Boolean(options.keepalive && batches.length === 1 && body.length < 60000);
    const res = await apiRequest<{ ok: true; applied: number }>('/api/workspace/chunks', {
      method: 'PATCH',
      body,
      keepalive: useKeepalive,
    });
    if (!res.ok) return { ok: false, error: res.error };
    applied += res.data.applied || 0;
  }

  return { ok: true, applied };
}

export async function apiListFiles(): Promise<
  { ok: true; files: UploadedFileMeta[] } | { ok: false; error: string }
> {
  const res = await apiRequest<{ ok: true; files: UploadedFileMeta[] }>('/api/files', {
    method: 'GET',
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, files: res.data.files || [] };
}

export async function apiUploadFile(
  file: File,
  relatedType = 'modul',
  relatedId = ''
): Promise<{ ok: true; file: UploadedFileMeta } | { ok: false; error: string }> {
  const form = new FormData();
  form.append('file', file);
  form.append('relatedType', relatedType);
  form.append('relatedId', relatedId);
  const res = await apiRequest<{ ok: true; file: UploadedFileMeta }>('/api/files', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, file: res.data.file };
}

export async function apiDownloadFile(file: UploadedFileMeta): Promise<boolean> {
  if (!API_BASE_URL || !memoryToken) return false;
  try {
    const res = await fetch(`${API_BASE_URL}/api/files/${encodeURIComponent(file.id)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${memoryToken}` },
    });
    if (!res.ok) return false;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.originalName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

export async function apiDeleteFile(
  fileId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await apiRequest<{ ok: true }>(`/api/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true };
}

export async function apiGetPublicConfig(): Promise<
  { ok: true; adminWhatsapp: string } | { ok: false; error: string }
> {
  const res = await apiRequest<{ ok: true; adminWhatsapp: string }>('/api/config/public', {
    method: 'GET',
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, adminWhatsapp: String(res.data.adminWhatsapp || '') };
}

export async function apiGetMe(): Promise<
  { ok: true; teacher: TeacherProfile } | { ok: false; error: string }
> {
  const res = await apiRequest<{ ok: true; teacher: TeacherProfile }>('/api/auth/me', {
    method: 'GET',
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, teacher: res.data.teacher };
}

export async function apiGetAdminOverview(): Promise<
  { ok: true; data: AdminOverviewData } | { ok: false; error: string }
> {
  const res = await apiRequest<{ ok: true } & AdminOverviewData>('/api/admin/overview', {
    method: 'GET',
  });
  if (!res.ok) return { ok: false, error: res.error };
  return {
    ok: true,
    data: {
      adminWhatsapp: String(res.data.adminWhatsapp || ''),
      teachers: res.data.teachers || [],
      stats: res.data.stats,
    },
  };
}

export async function apiUpdateAdminSettings(
  adminWhatsapp: string
): Promise<{ ok: true; adminWhatsapp: string } | { ok: false; error: string }> {
  const res = await apiRequest<{ ok: true; adminWhatsapp: string }>('/api/admin/settings', {
    method: 'PUT',
    body: JSON.stringify({ adminWhatsapp }),
  });
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, adminWhatsapp: String(res.data.adminWhatsapp || '') };
}

export async function apiSetTeacherActivation(
  teacherId: string,
  modulesUnlocked: boolean
): Promise<{ ok: true; teacherId: string; modulesUnlocked: boolean } | { ok: false; error: string }> {
  const res = await apiRequest<{
    ok: true;
    teacherId: string;
    modulesUnlocked: boolean;
  }>(`/api/admin/teachers/${encodeURIComponent(teacherId)}/activation`, {
    method: 'PUT',
    body: JSON.stringify({ modulesUnlocked }),
  });
  if (!res.ok) return { ok: false, error: res.error };
  return {
    ok: true,
    teacherId: res.data.teacherId,
    modulesUnlocked: Boolean(res.data.modulesUnlocked),
  };
}

