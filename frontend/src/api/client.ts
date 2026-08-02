import type { CreateScanResponse, ScanResponse, ReportResponse } from '../types';

const API_BASE = (import.meta as any).env?.VITE_API_URL || '';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    ...options,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(error.error || `HTTP ${response.status}`);
  }

  return response.json();
}

export const api = {
  submitContact: (payload: {
    name: string;
    email: string;
    category: string;
    subject: string;
    message: string;
    gdprConsent: boolean;
  }) => request<{ ticketId: string; status: string; message: string }>('/api/contact', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  createScan: (url: string) =>
    request<CreateScanResponse>('/api/scan', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),

  getScan: (id: string) => request<ScanResponse>(`/api/scan/${id}`),

  getReport: (id: string) => request<ReportResponse>(`/api/report/${id}`),

  chatReport: (id: string, message: string, history: Array<{ role: 'user' | 'model'; content: string }>) =>
    request<{ message: string; triggerRescan: boolean; newScanId?: string }>(`/api/report/${id}/chat`, {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    }),

  getScans: () => request<{ scans: Array<{ id: string; status: string; website: { domain: string }; riskReport?: { overallScore: number; overallRisk: string } }> }>('/api/scans'),
};

export function pollScan(
  id: string,
  onUpdate: (scan: ScanResponse) => void,
  intervalMs = 2000
): () => void {
  let active = true;
  let consecutiveErrors = 0;

  const poll = async () => {
    while (active) {
      try {
        const scan = await api.getScan(id);
        consecutiveErrors = 0;
        onUpdate(scan);

        if (scan.status === 'COMPLETED' || scan.status === 'FAILED') {
          break;
        }
      } catch {
        consecutiveErrors += 1;
        if (consecutiveErrors >= 5) {
          onUpdate({
            id,
            status: 'FAILED',
            progress: 0,
            progressMsg: 'The scan service is unavailable. Please try again.',
            error: 'The scan service could not be reached after several attempts.',
            startedAt: undefined,
            completedAt: undefined,
            website: { url: '', domain: 'Unavailable' },
            stats: { pages: 0, cookies: 0, trackers: 0, technologies: 0, findings: 0 },
            cookies: [], trackers: [], technologies: [], report: undefined,
          });
          break;
        }
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  };

  poll();

  return () => {
    active = false;
  };
}
