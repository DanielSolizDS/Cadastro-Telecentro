import type {
  AuditLogEntry,
  AuthStatusResponse,
  AuthUser,
  BackupRecord,
  PersonRecord,
  PlatformSettings,
  UserRole,
} from '../types.ts';
import { browserApi, browserDownload } from './browser-client.ts';

const apiBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
export const browserMode = Boolean(import.meta.env.PAGES_BUILD) && !apiBase;

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(apiBase + url, {
    ...options,
    headers,
  });

  if (!res.headers.get('content-type')?.includes('application/json')) {
    throw new Error('O endereço configurado não respondeu como servidor de cadastros.');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Erro na requisição (${res.status}).`);
  }
  return data;
}

async function downloadFromServer(url: string, fallbackFilename: string, token: string) {
  const res = await fetch(apiBase + url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Falha ao baixar arquivo.');
  }
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  return { blob, filename: match?.[1] || fallbackFilename };
}

export async function downloadProtectedFile(url: string, fallbackFilename: string, token: string) {
  const { blob, filename } = browserMode
    ? await browserDownload(url, fallbackFilename, token)
    : await downloadFromServer(url, fallbackFilename, token);
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

const remoteApi = {
  async getAuthStatus() {
    try {
      return await requestJson<AuthStatusResponse>('/api/auth/status', {
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      if (error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError')) {
        throw new Error('Não foi possível conectar ao servidor de cadastros. Tente novamente.');
      }
      throw error;
    }
  },

  setupAdmin: (payload: {
    name: string;
    username: string;
    password: string;
    organizationName: string;
  }) =>
    requestJson<{ token: string; user: AuthUser; settings: PlatformSettings }>(
      '/api/auth/setup',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  login: (payload: { username: string; password: string }) =>
    requestJson<{ token: string; user: AuthUser; settings: PlatformSettings }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getMe: (token: string) =>
    requestJson<{ user: AuthUser; settings: PlatformSettings }>(
      '/api/auth/me',
      {},
      token
    ),

  listPeople: (token: string, queryText = '', signal?: AbortSignal) => {
    const qs = queryText.trim() ? `?q=${encodeURIComponent(queryText.trim())}` : '';
    return requestJson<{ people: PersonRecord[]; total: number }>(
      `/api/people${qs}`,
      { signal },
      token
    );
  },

  createPerson: (
    token: string,
    payload: {
      name: string;
      rg: string;
      cpf: string;
      phone?: string;
      address: string;
      description: string;
      photoDataUrl: string | null;
    }
  ) =>
    requestJson<{ person: PersonRecord }>(
      '/api/people',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token
    ),

  updatePerson: (
    token: string,
    id: string,
    payload: {
      name: string;
      rg: string;
      cpf: string;
      phone?: string;
      address: string;
      description: string;
      photoDataUrl: string | null;
    }
  ) =>
    requestJson<{ person: PersonRecord }>(
      `/api/people/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      token
    ),

  deletePerson: (token: string, id: string) =>
    requestJson<{ deletedId: string }>(
      `/api/people/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    ),

  getAdminOverview: (token: string) =>
    requestJson<{
      users: AuthUser[];
      settings: PlatformSettings;
      backups: BackupRecord[];
      auditLogs: AuditLogEntry[];
    }>('/api/admin/overview', {}, token),

  createUser: (
    token: string,
    payload: { name: string; username: string; password: string; role: UserRole }
  ) =>
    requestJson<{ user: AuthUser }>(
      '/api/admin/users',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token
    ),

  updateUser: (
    token: string,
    id: string,
    payload: { name?: string; role?: UserRole; active?: boolean; newPassword?: string }
  ) =>
    requestJson<{ user: AuthUser }>(
      `/api/admin/users/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
      token
    ),

  deleteUser: (token: string, id: string) =>
    requestJson<{ deletedId: string }>(
      `/api/admin/users/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      token
    ),

  updateSettings: (token: string, payload: Partial<PlatformSettings>) =>
    requestJson<{ settings: PlatformSettings }>(
      '/api/admin/settings',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      token
    ),

  createBackup: (token: string) =>
    requestJson<{ backup: BackupRecord; settings: PlatformSettings }>(
      '/api/admin/backups',
      { method: 'POST' },
      token
    ),

  restoreBackup: (token: string, id: string) =>
    requestJson<{
      restoredCount: number;
      settings: PlatformSettings;
      backups: BackupRecord[];
    }>(`/api/admin/backups/${encodeURIComponent(id)}/restore`, { method: 'POST' }, token),
};

export type RegistryClient = typeof remoteApi;
export const api: RegistryClient = browserMode ? browserApi : remoteApi;
