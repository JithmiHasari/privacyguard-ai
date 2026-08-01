import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Globe, Cookie, Radar, Cpu, AlertTriangle, FileText, CheckCircle2, XCircle, ArrowRight,
  Clock3, Search, Network, BrainCircuit, FileCheck2,
} from 'lucide-react';
import { api, pollScan } from '../api/client';
import type { ScanResponse } from '../types';
import { ProgressBar, ScoreRing } from '../components/RiskBadge';
import RiskBadge from '../components/RiskBadge';
import { formatDate } from '../utils';
import FormattedMarkdownText from '../components/FormattedMarkdownText';

export default function ScanPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [scan, setScan] = useState<ScanResponse | null>(null);
  const [error, setError] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (!id) return;

    let stopPolling: (() => void) | undefined;

    api.getScan(id)
      .then((data) => {
        setScan(data);
        if (data.status !== 'COMPLETED' && data.status !== 'FAILED') {
          stopPolling = pollScan(id, setScan);
        }
      })
      .catch((err) => setError(err.message));

    return () => stopPolling?.();
  }, [id]);

  useEffect(() => {
    if (!scan || scan.status === 'COMPLETED' || scan.status === 'FAILED') return;
    const started = scan.startedAt ? new Date(scan.startedAt).getTime() : Date.now();
    const update = () => setElapsedSeconds(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [scan?.status, scan?.startedAt]);

  if (error) {
    return (
      <div className="container text-center mt-8">
        <XCircle size={48} style={{ color: 'var(--accent-danger)', margin: '0 auto 1rem' }} />
        <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Error Loading Scan</h2>
        <p className="text-muted" style={{ marginBottom: '1.5rem' }}>{error}</p>
        <Link to="/" className="btn btn-primary">Start New Scan</Link>
      </div>
    );
  }

  if (!scan) {
    return (
      <div className="container text-center mt-8">
        <div className="animate-spin" style={{ width: '40px', height: '40px', border: '3px solid var(--accent-primary)', borderTopColor: 'transparent', borderRadius: '50%', margin: '0 auto 1rem' }} />
        <p className="text-muted">Initializing neural scan...</p>
      </div>
    );
  }

  const isComplete = scan.status === 'COMPLETED';
  const isFailed = scan.status === 'FAILED';

  return (
    <div className="container animate-fade-in" style={{ maxWidth: '900px' }}>
      {/* Header */}
      <div style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
          <Globe size={24} color="var(--text-muted)" />
          <h1 style={{ fontSize: '1.8rem', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{scan.website.domain}</h1>
        </div>
        <p className="text-muted" style={{ fontSize: '0.9rem' }}>{scan.website.url}</p>
      </div>

      {/* Progress or Results */}
      {!isComplete && !isFailed && (
        <div className="glass-panel glass-body" style={{ marginBottom: '2rem' }}>
          <h2 style={{ fontSize: '1.25rem', marginBottom: '1.5rem' }}>Scan in Progress</h2>
          <ProgressBar
            progress={scan.progress}
            message={scan.progressMsg}
            status={scan.status}
          />
          <ScanTimeline status={scan.status} elapsedSeconds={elapsedSeconds} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-8">
            <StatCard icon={FileText} label="Pages" value={scan.stats.pages} />
            <StatCard icon={Cookie} label="Cookies" value={scan.stats.cookies} />
            <StatCard icon={Radar} label="Trackers" value={scan.stats.trackers} />
            <StatCard icon={Cpu} label="Tech" value={scan.stats.technologies} />
          </div>
        </div>
      )}

      {isFailed && (
        <div className="glass-panel glass-body" style={{ marginBottom: '2rem', background: 'rgba(239, 68, 68, 0.1)', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
            <XCircle size={24} color="var(--accent-danger)" />
            <h2 style={{ margin: 0, color: 'var(--accent-danger)' }}>Scan Failed</h2>
          </div>
          <p style={{ color: '#fca5a5' }}>{scan.error || 'An unknown error occurred during scanning.'}</p>
          <Link to="/" className="btn btn-primary" style={{ marginTop: '1rem' }}>Try Again</Link>
        </div>
      )}

      {isComplete && scan.report && (
        <>
          {/* Overview */}
          <div className="glass-panel glass-body" style={{ marginBottom: '2rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '2rem', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative' }}>
                <ScoreRing score={scan.report.overallScore} label="Overall Score" />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                  <CheckCircle2 size={20} color="var(--accent-success)" />
                  <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--accent-success)' }}>Scan Complete</span>
                </div>
                <div style={{ marginBottom: '1rem' }}>
                  <RiskBadge level={scan.report.overallRisk} size="lg" />
                </div>
                <p className="text-muted" style={{ lineHeight: 1.6, marginBottom: '1rem' }}>
                  {scan.report.summary}
                </p>
                {scan.completedAt && (
                  <p style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.4)' }}>
                    Completed {formatDate(scan.completedAt)}
                  </p>
                )}
                <button
                  onClick={() => navigate(`/report/${id}`)}
                  className="btn btn-primary mt-4"
                >
                  View Full Report
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </div>

          {/* Quick Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
            <StatCard icon={FileText} label="Pages Scanned" value={scan.stats.pages} />
            <StatCard icon={Cookie} label="Cookies Found" value={scan.stats.cookies} />
            <StatCard icon={Radar} label="Trackers Detected" value={scan.stats.trackers} />
            <StatCard icon={AlertTriangle} label="Findings" value={scan.stats.findings} />
          </div>

          {/* Top Findings Preview */}
          {scan.report.findings.length > 0 && (
            <div className="glass-panel glass-body">
              <h3 style={{ fontSize: '1.25rem', marginBottom: '1rem' }}>Critical Findings</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {scan.report.findings.slice(0, 5).map((finding) => (
                  <div key={finding.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem', padding: '1rem', background: 'rgba(255, 255, 255, 0.03)', borderRadius: '12px', border: '1px solid var(--glass-border)' }}>
                    <RiskBadge level={finding.severity} size="sm" />
                    <div>
                      <p style={{ fontWeight: 600, fontSize: '0.95rem', marginBottom: '0.25rem' }}>{finding.title}</p>
                      {finding.evidence && (
                        <div className="text-muted" style={{ fontSize: '0.85rem' }}>
                          <FormattedMarkdownText content={finding.evidence} />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ScanTimeline({ status, elapsedSeconds }: { status: string; elapsedSeconds: number }) {
  const steps = [
    { key: 'PENDING', label: 'Queued', icon: Clock3 },
    { key: 'DISCOVERING', label: 'Discovering', icon: Search },
    { key: 'CRAWLING', label: 'Crawling pages', icon: Network },
    { key: 'ANALYZING', label: 'Analyzing privacy', icon: BrainCircuit },
    { key: 'GENERATING_REPORT', label: 'Building report', icon: FileCheck2 },
  ];
  const current = Math.max(0, steps.findIndex((step) => step.key === status));
  const elapsed = `${Math.floor(elapsedSeconds / 60)}:${String(elapsedSeconds % 60).padStart(2, '0')}`;

  return (
    <div className="scan-timeline" aria-label="Scan timeline">
      <div className="scan-timeline-header">
        <span className="scan-live"><span />Live scan timeline</span>
        <span className="scan-elapsed"><Clock3 size={14} /> {elapsed}</span>
      </div>
      <div className="scan-timeline-steps">
        {steps.map((step, index) => {
          const Icon = step.icon;
          const active = index === current;
          const complete = index < current;
          return (
            <div className={`scan-step ${active ? 'active' : ''} ${complete ? 'complete' : ''}`} key={step.key}>
              <div className="scan-step-icon"><Icon size={16} /></div>
              <span>{step.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value }: { icon: typeof Globe; label: string; value: number }) {
  return (
    <div className="glass-panel glass-body text-center" style={{ padding: '1.5rem 1rem' }}>
      <Icon size={24} color="var(--accent-primary)" style={{ margin: '0 auto 0.5rem' }} />
      <p style={{ fontSize: '1.8rem', fontWeight: 800, margin: '0 0 0.25rem' }}>{value}</p>
      <p className="text-muted" style={{ fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '1px' }}>{label}</p>
    </div>
  );
}
