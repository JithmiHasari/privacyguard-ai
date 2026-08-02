import { clsx, type ClassValue } from 'clsx';

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function getRiskColor(level: string): string {
  switch (level.toUpperCase()) {
    case 'CRITICAL': return '#ef4444';
    case 'HIGH': return '#f97316';
    case 'MEDIUM': return '#eab308';
    case 'LOW': return '#10b981';
    default: return '#64748b';
  }
}

export function getRiskBgClass(level: string): string {
  switch (level.toUpperCase()) {
    case 'CRITICAL': return 'severity-critical';
    case 'HIGH': return 'severity-high';
    case 'MEDIUM': return 'severity-medium';
    case 'LOW': return 'severity-low';
    default: return 'badge-info';
  }
}

export function getScoreColor(score: number | null): string {
  if (score === null) return '#64748b';
  if (score <= 30) return '#ef4444';
  if (score <= 60) return '#f97316';
  if (score <= 80) return '#eab308';
  return '#10b981';
}

export function getRiskScoreColor(score: number): string {
  if (score >= 75) return '#ef4444'; // CRITICAL
  if (score >= 50) return '#f97316'; // HIGH
  if (score >= 25) return '#eab308'; // MEDIUM
  return '#10b981'; // LOW
}

export function formatDate(date: string): string {
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SCORE_LABELS: Record<string, string> = {
  privacyTransparency: 'Privacy Transparency',
  cookieCompliance: 'Cookie Compliance',
  security: 'Security',
  thirdPartyRisk: 'Third Party Risk',
  dataRetention: 'Data Retention',
  dataCollection: 'Data Collection',
  internationalTransfer: 'International Transfer',
  userRights: 'User Rights',
  childrenPrivacy: 'Children Privacy',
  aiDataUsage: 'AI Data Usage',
};
