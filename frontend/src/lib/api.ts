import type { Analysis, DocumentItem } from '../types';

const API_BASE = '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const fileErrors = Array.isArray(body.documents) ? body.documents.filter((item: { error?: string }) => item.error).map((item: { filename?: string; error?: string }) => (item.filename ? item.filename + ': ' : '') + item.error) : [];
    throw new Error(body.error ?? (fileErrors.length ? fileErrors.join(' ') : `Request failed: ${response.status}`));
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string; database: string }>('/health'),
  listDocuments: () => request<DocumentItem[]>('/documents'),
  upload: (files: File[]) => {
    const data = new FormData();
    files.forEach((file) => data.append('files', file));
    return request<{ documents: (DocumentItem | { filename: string; error: string })[] }>('/documents/upload', { method: 'POST', body: data });
  },
  deleteDocument: (id: string) => request<void>(`/documents/${id}`, { method: 'DELETE' }),
  analyze: (documentIds: string[], prompt: string) =>
    request<Analysis>('/analyses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ documentIds, prompt }) })
};
