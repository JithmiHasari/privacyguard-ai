import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Globe, Cookie, Radar, Shield, AlertTriangle, Cpu, FileText,
  ExternalLink, ChevronDown, ChevronUp, ArrowLeft, MessageSquare,
  Send, Loader, GitCompareArrows, CheckCircle2, Maximize2, Minimize2,
  PanelLeft, RefreshCw,
} from 'lucide-react';
import { api, pollScan } from '../api/client';
import type { ReportResponse, Finding } from '../types';
import RiskBadge, { ScoreRing } from '../components/RiskBadge';
import { ScoreRadarChart, ScoreBarChart, CookieCategoryChart } from '../components/Charts';
import { formatDate, SCORE_LABELS } from '../utils';
import FormattedMarkdownText from '../components/FormattedMarkdownText';

type Section = 'overview' | 'cookies' | 'trackers' | 'security' | 'consistency' | 'findings' | 'technologies' | 'pages' | 'chat';

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [error, setError] = useState('');
  const [activeSection, setActiveSection] = useState<Section>('overview');
  const [expandedFinding, setExpandedFinding] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    api.getReport(id)
      .then(setReport)
      .catch((err) => setError(err.message));
  }, [id]);

  if (error) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <h2 className="text-xl font-bold mb-2">Report Not Available</h2>
        <p className="text-muted mb-6">{error}</p>
        <Link to={`/scan/${id}`} className="btn btn-primary">View Scan Progress</Link>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <div className="w-10 h-10 border-3 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-muted">Loading report...</p>
      </div>
    );
  }

  const sections: Array<{ id: Section; label: string; icon: typeof Globe }> = [
    { id: 'overview', label: 'Overview', icon: Globe },
    { id: 'cookies', label: 'Cookies', icon: Cookie },
    { id: 'trackers', label: 'Trackers', icon: Radar },
    { id: 'security', label: 'Security', icon: Shield },
    { id: 'consistency', label: 'Consistency', icon: GitCompareArrows },
    { id: 'findings', label: 'Findings', icon: AlertTriangle },
    { id: 'technologies', label: 'Technologies', icon: Cpu },
    { id: 'pages', label: 'Pages', icon: FileText },
    { id: 'chat', label: 'Chat with AI', icon: MessageSquare },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 sm:py-3">
      {/* Header */}
      <div className="mb-3">
        <Link to={`/scan/${id}`} className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-gradient hover:opacity-80 mb-1" style={{ textDecoration: 'none' }}>
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Scan Progress
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold mb-0.5" style={{ color: 'var(--text-main)' }}>Privacy Risk Report</h1>
            <p className="text-muted font-mono text-xs sm:text-sm">{report.website.url}</p>
          </div>
          <div className="flex items-center gap-3">
            <RiskBadge level={report.overview.overallRisk} size="lg" />
            <span className="text-xs sm:text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
              {report.overview.scanDate && formatDate(report.overview.scanDate)}
            </span>
          </div>
        </div>
      </div>

      <div className="report-layout">
        {/* Sidebar / Mobile Tab Navigation */}
        <nav className="report-sidebar-nav glass-panel">
          {sections.map(({ id: sectionId, label, icon: Icon }) => (
            <button
              key={sectionId}
              onClick={() => setActiveSection(sectionId)}
              className={`flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold transition-all whitespace-nowrap flex-shrink-0 ${
                activeSection === sectionId
                  ? 'sidebar-nav-active'
                  : 'sidebar-nav-idle'
              }`}
              style={{ border: 'none', cursor: 'pointer', textAlign: 'left' }}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </nav>

        {/* Content */}
        <div className="flex-1 min-w-0">
          {activeSection === 'overview' && <OverviewSection report={report} />}
          {activeSection === 'cookies' && <CookiesSection report={report} />}
          {activeSection === 'trackers' && <TrackersSection report={report} />}
          {activeSection === 'security' && <SecuritySection report={report} />}
          {activeSection === 'consistency' && <ConsistencySection report={report} />}
          {activeSection === 'findings' && (
            <FindingsSection
              report={report}
              findings={report.findings}
              expanded={expandedFinding}
              onToggle={setExpandedFinding}
            />
          )}
          {activeSection === 'technologies' && <TechnologiesSection report={report} />}
          {activeSection === 'pages' && <PagesSection pages={report.pages} />}
          {activeSection === 'chat' && (
            <ChatSection
              report={report}
              setReport={setReport}
              activeSection={activeSection}
              setActiveSection={setActiveSection}
              sections={sections}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function ConsistencySection({ report }: { report: ReportResponse }) {
  const consistency = report.sections.consistency;
  const score = consistency?.score ?? null;
  const issues = consistency?.inconsistencies ?? [];
  const explanations = report.sections.aiAssessment?.consistencyExplanations || {};
  const scoreColor = score === null ? '#64748b' : score >= 80 ? '#10b981' : score >= 50 ? '#f59e0b' : '#ef4444';

  return (
    <div className="space-y-6">
      <div className="glass-panel p-6 rounded-2xl">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-lg font-bold" style={{ color: 'var(--text-main)' }}>Policy & Behavior Consistency</h2>
            <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Compares stated website policies against observed runtime network signals.</p>
          </div>
          <div className="consistency-score" style={{ borderColor: `${scoreColor}88` }}>
            <span style={{ color: scoreColor }}>{score === null ? 'N/A' : score}</span>
            <small style={{ color: 'var(--text-muted)' }}>/100</small>
          </div>
        </div>
        <div className="consistency-meter"><span style={{ width: `${score === null ? 0 : Math.max(0, Math.min(100, score))}%`, background: scoreColor }} /></div>
        <div className="flex items-center gap-2 mt-4 text-sm font-semibold" style={{ color: scoreColor }}>
          {score === null ? 'Consistency analysis unavailable.' : issues.length === 0 ? 'Observed runtime behavior matches all available policy signals.' : `${issues.length} consistency issue${issues.length === 1 ? '' : 's'} detected`}
        </div>
      </div>

      <div className="glass-panel p-6 rounded-2xl">
        <h3 className="text-lg font-bold mb-4" style={{ color: 'var(--text-main)' }}>Detected Inconsistencies</h3>
        {issues.length === 0 ? (
          <div className="empty-consistency"><CheckCircle2 size={28} /> No behavioral inconsistencies were detected for this domain.</div>
        ) : (
          <div className="space-y-3">
            {issues.map((issue, index) => (
              <div className="consistency-issue" key={`${issue.type}-${index}`}>
                <div className={`consistency-severity severity-${issue.severity.toLowerCase()}`}>{issue.severity}</div>
                <div>
                  <p className="font-bold text-base capitalize" style={{ color: 'var(--text-main)' }}>{issue.type.replace(/_/g, ' ')}</p>
                  <p className="text-sm mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{explanations[String(index)] || issue.description}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function OverviewSection({ report }: { report: ReportResponse }) {
  const structuredData = (report.sections.aiAssessment as any)?.structuredData;
  const ragNarrative = (report.sections as any)?.ragNarrative;
  const policyAnalysis = (report.sections as any)?.privacyPolicy?.analysis;
  const ragAnalysis = report.ragAnalysis;

  const algorithmicScore = report.overview.algorithmicScore ?? report.overview.overallScore;
  const ragScore = ragAnalysis?.overall_risk_score != null ? Math.round(ragAnalysis.overall_risk_score) : null;
  const summaryRiskScore = ragScore != null
    ? Math.round((algorithmicScore + ragScore) / 2)
    : report.overview.overallScore;

  const categoryTitles: Record<string, string> = {
    data_collected: 'Data Collected & Types',
    purpose: 'Processing Purpose & Usage',
    third_party_sharing: 'Third-Party Sharing & Ad Networks',
    user_rights: 'User Rights & Control Options',
    retention: 'Data Retention & Expiry Terms',
    security: 'Security Safeguards & Measures',
    risks: 'Policy Risk Flags & Disclaimers',
  };

  return (
    <div className="space-y-6">
      <div className="glass-panel p-8 rounded-2xl">
        <div className="flex flex-col xl:flex-row items-center gap-8 mb-8">
          <div className="flex items-center gap-5 flex-shrink-0 flex-wrap justify-center">
            {/* Big Summary Score Circle */}
            <div className="flex flex-col items-center">
              <ScoreRing
                score={summaryRiskScore}
                size={165}
                label="Summary Risk"
                isRiskScore={true}
              />
            </div>

            {/* Small Sub-Scores: Algorithmic & RAG */}
            <div className="flex flex-row xl:flex-col sm:flex-row gap-3 items-center justify-center">
              <ScoreRing
                score={report.overview.algorithmicScore ?? report.overview.overallScore}
                size={105}
                label="Algorithmic"
                isRiskScore={true}
              />
              {ragAnalysis && ragAnalysis.overall_risk_score != null && (
                <ScoreRing
                  score={Math.round(ragAnalysis.overall_risk_score ?? 0)}
                  size={105}
                  label="RAG Semantic"
                  isRiskScore={true}
                />
              )}
            </div>
          </div>

          <div className="flex-1 min-w-0">

            <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
              <h2 className="text-xl font-extrabold" style={{ color: 'var(--text-main)' }}>Executive Summary</h2>
              <Link to="/methodology" className="inline-flex items-center gap-1 text-xs font-semibold text-gradient hover:underline">
                Evaluation Methodology &rarr;
              </Link>
            </div>
            <div className="leading-relaxed font-normal text-sm" style={{ color: 'var(--text-muted)' }}>
              <FormattedMarkdownText content={report.overview.summary} />
            </div>
          </div>
        </div>


        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {Object.entries(report.scores).map(([key, value]) => (
            <div key={key} className="text-center p-3 rounded-xl card-sub-panel">
              <p className="text-2xl font-extrabold" style={{ color: value <= 30 ? '#ef4444' : value <= 60 ? '#f97316' : value <= 80 ? '#eab308' : '#10b981' }}>
                {value}
              </p>
              <p className="text-xs font-semibold mt-1 leading-tight" style={{ color: 'var(--text-muted)' }}>{SCORE_LABELS[key]}</p>
            </div>
          ))}
        </div>

        {ragAnalysis && (
          <div className="mt-5 p-4 rounded-xl card-sub-panel">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>RAG semantic assessment</span>
              <span className="text-lg font-extrabold" style={{ color: 'var(--text-main)' }}>
                {ragAnalysis.overall_risk_score ?? 'N/A'} / 100 ({ragAnalysis.risk_label ?? 'Unavailable'})
              </span>
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              Based on retrieved policy-risk evidence across {ragAnalysis.category_breakdown.length} categories.
            </p>
          </div>
        )}
      </div>

      {/* Privacy Policy Summary Section */}
      <div className="glass-panel p-6 rounded-2xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold" style={{ color: 'var(--text-main)' }}>Privacy Policy Summary</h3>
          <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-brand-500/10 text-brand-400 font-semibold">
            Extracted & AI Synthesized
          </span>
        </div>

        {ragNarrative && (
          <div className="p-4 rounded-xl mb-6 card-sub-panel leading-relaxed text-sm" style={{ color: 'var(--text-main)' }}>
            <FormattedMarkdownText content={ragNarrative} />
          </div>
        )}

        {!ragNarrative && policyAnalysis && (
          <div className="p-4 rounded-xl mb-6 card-sub-panel leading-relaxed text-sm" style={{ color: 'var(--text-main)' }}>
            <FormattedMarkdownText content={policyAnalysis} />
          </div>
        )}

        {structuredData && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            {Object.entries(structuredData).map(([catKey, sec]: [string, any]) => {
              if (!sec || typeof sec !== 'object') return null;
              const statusColor = sec.status === 'disclosed' ? '#10b981' : sec.status === 'explicitly_denied' ? '#3b82f6' : '#f59e0b';
              const statusLabel = sec.status === 'disclosed' ? 'Disclosed' : sec.status === 'explicitly_denied' ? 'Explicitly Denied' : 'Silent / Undisclosed';
              
              return (
                <div key={catKey} className="p-4 rounded-xl card-sub-panel flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-sm" style={{ color: 'var(--text-main)' }}>{categoryTitles[catKey] || catKey}</span>
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full" style={{ background: `${statusColor}22`, color: statusColor }}>
                        {statusLabel}
                      </span>
                    </div>
                    {sec.details && sec.details.length > 0 ? (
                      <ul className="text-xs space-y-1 mt-2 text-muted list-disc pl-4 leading-normal">
                        {sec.details.slice(0, 4).map((d: string, idx: number) => (
                          <li key={idx}>{d}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-muted italic mt-1">No explicit policy clauses specified.</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="glass-panel p-6 rounded-2xl">
        <h3 className="text-lg font-bold mb-4" style={{ color: 'var(--text-main)' }}>Risk Score Radar Breakdown</h3>
        <ScoreRadarChart scores={report.scores} />
      </div>

      <div className="glass-panel p-6 rounded-2xl">
        <h3 className="text-lg font-bold mb-4" style={{ color: 'var(--text-main)' }}>Category Score Visualizer</h3>
        <ScoreBarChart scores={report.scores} />
      </div>
    </div>
  );
}

function getCookieExplanation(cookieName: string, apiExplanations: Record<string, any>) {
  const apiExp = apiExplanations[cookieName];
  if (apiExp) {
    if (typeof apiExp === 'string') {
      return { description: apiExp, confidence: 7 };
    }
    if (typeof apiExp === 'object' && apiExp.description) {
      return { description: apiExp.description, confidence: apiExp.confidence || 6 };
    }
  }

  return { description: `No verified explanation is available for “${cookieName}”. The category was inferred from observed behavior or known name patterns.`, confidence: 0 };
}

function CookiesSection({ report }: { report: ReportResponse }) {
  const { cookies: section } = report.sections;
  const cookieExplanations = report.sections.aiAssessment?.cookieExplanations || {};

  return (
    <div className="space-y-6">
      <div className="glass-panel p-6 rounded-2xl">
        <h2 className="text-lg font-bold mb-4" style={{ color: 'var(--text-main)' }}>Cookie Analysis ({section.total} cookies)</h2>
        <CookieCategoryChart byCategory={section.byCategory} />
      </div>

      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b" style={{ borderColor: 'var(--glass-border)', background: 'rgba(0, 0, 0, 0.04)' }}>
              <tr>
                <th className="text-left px-4 py-3.5 font-bold" style={{ color: 'var(--text-muted)' }}>Name</th>
                <th className="text-left px-4 py-3.5 font-bold" style={{ color: 'var(--text-muted)' }}>Category</th>
                <th className="text-left px-4 py-3.5 font-bold" style={{ color: 'var(--text-muted)' }}>Party</th>
                <th className="text-left px-4 py-3.5 font-bold" style={{ color: 'var(--text-muted)' }}>Secure</th>
                <th className="text-left px-4 py-3.5 font-bold" style={{ color: 'var(--text-muted)' }}>Provider</th>
                <th className="text-left px-4 py-3.5 font-bold" style={{ color: 'var(--text-muted)' }}>Description / Use Case</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--glass-border)' }}>
              {section.items.map((cookie) => {
                const exp = getCookieExplanation(cookie.name, cookieExplanations);
                const desc = exp?.description || '';
                const confidence = exp?.confidence || 0;

                return (
                  <tr key={cookie.id} className="hover:bg-gray-500/10 transition-colors">
                    <td className="px-4 py-3.5 font-mono text-xs font-bold" style={{ color: 'var(--text-main)' }}>{cookie.name}</td>
                    <td className="px-4 py-3.5">
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold badge-info">
                        {cookie.category}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs font-semibold">
                      {cookie.isThirdParty ? (
                        <span style={{ color: '#f97316' }}>3rd Party</span>
                      ) : (
                        <span style={{ color: '#10b981' }}>1st Party</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {cookie.secure ? (
                        <span className="text-emerald-500 font-bold text-xs">Yes</span>
                      ) : (
                        <span className="text-red-500 font-bold text-xs">No</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>{cookie.provider || '—'}</td>
                    <td className="px-4 py-3.5 text-xs max-w-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {desc ? (
                        <div className="flex flex-col gap-1.5">
                          <span className="font-semibold" style={{ color: 'var(--text-main)' }}>{desc}</span>
                          {confidence > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold w-max px-2 py-0.5 rounded-full" style={{ background: confidence > 5 ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)', color: confidence > 5 ? '#10b981' : '#f59e0b', border: '1px solid currentColor' }}>
                              <span className="w-1.5 h-1.5 rounded-full" style={{ background: confidence > 5 ? '#10b981' : '#f59e0b' }}></span>
                              {confidence > 5 ? 'Strong Match' : 'Tentative'} ({confidence}/10)
                            </span>
                          )}
                        </div>
                      ) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function TrackersSection({ report }: { report: ReportResponse }) {
  const trackers = report.sections.trackers?.items || [];
  const explanations = report.sections.aiAssessment?.trackerExplanations || {};

  return (
    <div className="space-y-6">
      <div className="glass-panel p-6 rounded-2xl">
        <h2 className="text-lg font-bold mb-4" style={{ color: 'var(--text-main)' }}>
          Detected Trackers ({trackers.length})
        </h2>
        {trackers.length === 0 ? (
          <div className="empty-consistency"><CheckCircle2 size={24} /> No tracking pixels or third-party ad networks detected on this domain.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {trackers.map((tracker) => (
              <div key={tracker.id} className="flex items-center justify-between p-4 rounded-xl card-sub-panel">
                <div>
                  <p className="font-bold text-sm" style={{ color: 'var(--text-main)' }}>{tracker.name}</p>
                  <p className="text-xs font-mono mt-0.5" style={{ color: 'var(--text-muted)' }}>{tracker.domain}</p>
                  {tracker.risk && <p className="text-xs font-semibold mt-1" style={{ color: '#f97316' }}>{tracker.risk}</p>}
                  {explanations[`${tracker.name}|${tracker.domain}`] && (
                    <p className="text-xs mt-2 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{explanations[`${tracker.name}|${tracker.domain}`].description}</p>
                  )}
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-bold badge-info capitalize">
                  {tracker.type}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {report.sections.thirdPartyServices.externalDomains.length > 0 && (
        <div className="glass-panel p-6 rounded-2xl">
          <h3 className="text-lg font-bold mb-4" style={{ color: 'var(--text-main)' }}>External Domains Contacted</h3>
          <div className="flex flex-wrap gap-2">
            {report.sections.thirdPartyServices.externalDomains.map((domain) => (
              <span key={domain} className="px-3 py-1 card-sub-panel rounded-full text-xs font-mono font-bold" style={{ color: 'var(--text-main)' }}>
                {domain}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SecuritySection({ report }: { report: ReportResponse }) {
  const headers = (report.sections.security.headers || []) as Array<{
    name: string; value: string | null; present: boolean; recommendation?: string;
  }>;

  return (
    <div className="space-y-6">
      <div className="glass-panel p-6 rounded-2xl">
        <h2 className="text-lg font-bold mb-4" style={{ color: 'var(--text-main)' }}>
          Security Headers Audit
          {report.sections.security.score !== undefined && (
            <span className="ml-3 text-gradient font-extrabold">{report.sections.security.score}/100</span>
          )}
        </h2>
        <div className="space-y-3">
          {headers.map((header) => (
            <div key={header.name} className="flex items-center justify-between p-4 rounded-xl card-sub-panel">
              <div>
                <p className="font-bold text-sm font-mono" style={{ color: 'var(--text-main)' }}>{header.name}</p>
                {header.value && (
                  <p className="text-xs mt-1 font-mono truncate max-w-md" style={{ color: 'var(--text-muted)' }}>{header.value}</p>
                )}
                {!header.present && header.recommendation && (
                  <p className="text-xs font-semibold mt-1" style={{ color: '#f97316' }}>{header.recommendation}</p>
                )}
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                header.present
                  ? 'bg-emerald-500/15 text-emerald-600 border border-emerald-500/30'
                  : 'bg-red-500/15 text-red-600 border border-red-500/30'
              }`}>
                {header.present ? 'Present' : 'Missing'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function FindingsSection({
  report,
  findings,
  expanded,
  onToggle,
}: {
  report: ReportResponse;
  findings: Finding[];
  expanded: string | null;
  onToggle: (id: string | null) => void;
}) {
  const explanations = report.sections.aiAssessment?.findingExplanations || {};
  const grouped = findings.reduce(
    (acc, f) => {
      (acc[f.category] ||= []).push(f);
      return acc;
    },
    {} as Record<string, Finding[]>
  );

  return (
    <div className="glass-panel p-6 rounded-2xl">
      <h2 className="text-lg font-bold mb-4" style={{ color: 'var(--text-main)' }}>All Detailed Findings ({findings.length})</h2>
      <div className="space-y-6">
        {Object.entries(grouped).map(([category, items]) => (
          <div key={category}>
            <h3 className="text-xs font-bold text-muted tracking-wider mb-3 capitalize">{category}</h3>
            <div className="space-y-2">
              {items.map((finding) => (
                <div key={finding.id} className="card-sub-panel rounded-xl overflow-hidden p-0">
                  <button
                    onClick={() => onToggle(expanded === finding.id ? null : finding.id)}
                    className="w-full flex items-center justify-between p-4 text-left transition-colors hover:bg-gray-500/10"
                    style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}
                  >
                    <div className="flex items-center gap-3">
                      <RiskBadge level={finding.severity} size="sm" />
                      <span className="font-bold text-sm" style={{ color: 'var(--text-main)' }}>{finding.title}</span>
                    </div>
                    {expanded === finding.id ? (
                      <ChevronUp className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
                    ) : (
                      <ChevronDown className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
                    )}
                  </button>
                  {expanded === finding.id && (
                    <div className="px-4 pb-4 pt-2 space-y-3 border-t" style={{ borderColor: 'var(--glass-border)' }}>
                      {explanations[String(report.findings.indexOf(finding))] && (
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>AI Explanation</p>
                          <p className="text-sm mt-1 leading-relaxed" style={{ color: 'var(--text-main)' }}>{explanations[String(report.findings.indexOf(finding))]}</p>
                        </div>
                      )}
                      {finding.evidence && (
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Evidence</p>
                          <div className="text-sm mt-1 leading-relaxed" style={{ color: 'var(--text-main)' }}>
                            <FormattedMarkdownText content={finding.evidence} />
                          </div>
                        </div>
                      )}
                      {finding.recommendation && (
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Recommendation</p>
                          <div className="text-sm text-gradient font-semibold mt-1 leading-relaxed">
                            <FormattedMarkdownText content={finding.recommendation} />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TechnologiesSection({ report }: { report: ReportResponse }) {
  const techs = report.sections.thirdPartyServices.technologies;
  const grouped = techs.reduce(
    (acc, t) => {
      (acc[t.category] ||= []).push(t);
      return acc;
    },
    {} as Record<string, typeof techs>
  );

  return (
    <div className="glass-panel p-6 rounded-2xl">
      <h2 className="text-lg font-bold mb-4" style={{ color: 'var(--text-main)' }}>Detected Technologies ({techs.length})</h2>
      {Object.entries(grouped).map(([category, items]) => (
        <div key={category} className="mb-6">
          <h3 className="text-xs font-bold text-muted tracking-wider mb-3 capitalize">
            {category}
          </h3>
          <div className="flex flex-wrap gap-2.5">
            {items.map((tech) => (
              <span
                key={tech.id}
                className="px-3.5 py-1.5 card-sub-panel text-gradient rounded-xl text-sm font-bold"
              >
                {tech.name}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function PagesSection({ pages }: { pages: ReportResponse['pages'] }) {
  const sorted = [...pages].sort((a, b) => b.priority - a.priority);

  return (
    <div className="glass-panel p-6 rounded-2xl">
      <h2 className="text-lg font-bold mb-4" style={{ color: 'var(--text-main)' }}>Discovered Pages ({pages.length})</h2>
      <div className="space-y-2.5">
        {sorted.map((page) => (
          <div key={page.url} className="flex items-center justify-between p-3.5 rounded-xl card-sub-panel">
            <div className="min-w-0 flex-1">
              <p className="font-bold text-sm truncate" style={{ color: 'var(--text-main)' }}>{page.title || page.pageType || 'Untitled'}</p>
              <p className="text-xs font-mono truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>{page.url}</p>
            </div>
            <div className="flex items-center gap-3 ml-4 flex-shrink-0">
              {page.pageType && (
                <span className="px-2.5 py-1 badge-info rounded-full text-xs font-bold capitalize">
                  {page.pageType.replace(/_/g, ' ')}
                </span>
              )}
              <a href={page.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-muted)' }} className="hover:text-white">
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ChatSection({
  report,
  setReport,
  activeSection,
  setActiveSection,
  sections,
}: {
  report: ReportResponse;
  setReport: React.Dispatch<React.SetStateAction<ReportResponse | null>>;
  activeSection: Section;
  setActiveSection: (s: Section) => void;
  sections: Array<{ id: Section; label: string; icon: typeof Globe }>;
}) {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'model',
      content: `Hello! I'm your PrivacyGuard AI assistant. I've analyzed **${report.website.domain}** and would love to answer any questions you have about its privacy compliance, tracking practices, cookies, or general security posture. 

Ask me anything, or try one of the suggestions below!`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [bgScan, setBgScan] = useState<{
    active: boolean;
    progress: number;
    progressMsg: string;
    scanId?: string;
  } | null>(null);

  const suggestions = [
    'Are there any high severity privacy risks?',
    'What types of cookies does this site use?',
    'Does this website comply with GDPR?',
    'Run a fresh rescan of this website',
  ];

  const handleSend = async (text: string) => {
    if (!text.trim() || loading || bgScan?.active) return;

    const userMessage: Message = { role: 'user', content: text };
    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const apiHistory = messages.map(m => ({
        role: m.role,
        content: m.content
      }));

      const res = await api.chatReport(report.scanId, text, apiHistory);

      const assistantMessage: Message = { role: 'model', content: res.message };
      setMessages((prev) => [...prev, assistantMessage]);

      if (res.triggerRescan && res.newScanId) {
        const scanId = res.newScanId;
        setBgScan({
          active: true,
          progress: 10,
          progressMsg: 'Initiating background rescan crawling engine...',
          scanId,
        });

        let stopPolling: (() => void) | undefined;
        stopPolling = pollScan(scanId, async (updatedScan) => {
          setBgScan((prev) => prev ? {
            ...prev,
            progress: updatedScan.progress || 10,
            progressMsg: updatedScan.progressMsg || 'Rescanning website in background...',
          } : null);

          if (updatedScan.status === 'COMPLETED') {
            stopPolling?.();
            try {
              const freshReport = await api.getReport(scanId);
              setReport(freshReport);
              setMessages((prev) => [
                ...prev,
                {
                  role: 'model',
                  content: `Rescan complete! I've updated all audit metrics for **${freshReport.website.domain}** in real-time. The updated overall score is **${freshReport.overview.overallScore}/100** (${freshReport.overview.overallRisk} Risk). You can inspect the updated findings, security headers, and cookie breakdowns across all tabs.`,
                },
              ]);
            } catch (err: any) {
              setMessages((prev) => [
                ...prev,
                { role: 'model', content: `Rescan completed, but failed to load report details: ${err.message}` },
              ]);
            } finally {
              setBgScan(null);
            }
          } else if (updatedScan.status === 'FAILED') {
            stopPolling?.();
            setMessages((prev) => [
              ...prev,
              { role: 'model', content: `Background rescan failed: ${updatedScan.error || 'Target domain unreachable'}` },
            ]);
            setBgScan(null);
          }
        });
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { role: 'model', content: `Error: ${err.message || 'Failed to get response'}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const containerStyle: React.CSSProperties = isFullscreen
    ? {
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        width: '100vw',
        height: '100vh',
        borderRadius: 0,
        background: 'var(--bg-dark)',
      }
    : {
        height: '600px',
      };

  return (
    <div className={`glass-panel rounded-2xl flex flex-col overflow-hidden transition-all duration-300 ${isFullscreen ? 'shadow-2xl' : ''}`} style={containerStyle}>
      {/* Chat Header */}
      <div className="px-6 py-4 border-b flex items-center justify-between gap-3 flex-shrink-0" style={{ borderColor: 'var(--glass-border)', background: 'rgba(59, 130, 246, 0.08)' }}>
        <div className="flex items-center gap-3">
          {isFullscreen && (
            <button
              type="button"
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-2 rounded-xl hover:bg-gray-500/10 transition-colors flex items-center justify-center"
              style={{ background: 'none', border: '1px solid var(--glass-border)', cursor: 'pointer', color: 'var(--text-main)' }}
              title="Toggle Side Navigation Drawer"
            >
              <PanelLeft className="w-5 h-5" />
            </button>
          )}
          <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-extrabold text-base flex-shrink-0" style={{ background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))' }}>
            PG
          </div>
          <div>
            <h2 className="text-sm font-bold" style={{ color: 'var(--text-main)' }}>PrivacyGuard AI Copilot</h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Ask questions about {report.website.domain}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-2.5 rounded-xl hover:bg-gray-500/10 transition-colors flex items-center gap-1.5 text-xs font-bold"
            style={{ background: 'rgba(255, 255, 255, 0.06)', border: '1px solid var(--glass-border)', cursor: 'pointer', color: 'var(--text-main)' }}
            title={isFullscreen ? "Exit Fullscreen Stage" : "Expand Chat to Fullscreen Stage"}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{isFullscreen ? 'Exit Fullscreen' : 'Expand'}</span>
          </button>
        </div>
      </div>

      {/* Main Body (Split into Side Navigation Drawer + Chat Area in Fullscreen mode) */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Fullscreen Side Navigation Drawer */}
        {isFullscreen && isSidebarOpen && (
          <div
            className="w-64 border-r flex-shrink-0 p-4 flex flex-col gap-1 overflow-y-auto animate-fade-in"
            style={{ borderColor: 'var(--glass-border)', background: 'rgba(15, 23, 42, 0.4)' }}
          >
            <div className="text-xs font-bold uppercase tracking-wider px-3 py-2 text-muted mb-1">
              Report Sections
            </div>
            {sections.map(({ id: sectionId, label, icon: Icon }) => (
              <button
                key={sectionId}
                onClick={() => {
                  setActiveSection(sectionId);
                  if (sectionId !== 'chat') {
                    setIsFullscreen(false);
                  }
                }}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm font-semibold rounded-xl transition-all ${
                  activeSection === sectionId
                    ? 'sidebar-nav-active'
                    : 'sidebar-nav-idle'
                }`}
                style={{ border: 'none', cursor: 'pointer', textAlign: 'left' }}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Chat Messages and Input Area */}
        <div className="flex-1 flex flex-col min-w-0 h-full">
          {/* Messages Container */}
          <div className="flex-1 p-6 overflow-y-auto space-y-4">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'btn-primary text-white rounded-br-none font-medium'
                      : 'card-sub-panel rounded-bl-none font-medium'
                  }`}
                  style={{ whiteSpace: 'pre-wrap', color: m.role === 'user' ? '#fff' : 'var(--text-main)' }}
                >
                  {m.role === 'user' ? m.content : <FormattedMarkdownText content={m.content} />}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="card-sub-panel rounded-2xl rounded-bl-none px-4 py-2.5 text-sm flex items-center gap-2 font-medium" style={{ color: 'var(--text-muted)' }}>
                  <Loader className="w-4 h-4 animate-spin text-gradient" />
                  Thinking...
                </div>
              </div>
            )}

            {/* In-Chat Live Background Rescanning Progress Card */}
            {bgScan && (
              <div className="p-4 rounded-2xl card-sub-panel border border-blue-500/50 my-2 animate-fade-in max-w-lg">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--accent-primary)' }}>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Background Rescanning {report.website.domain}...
                  </div>
                  <span className="text-sm font-extrabold" style={{ color: 'var(--text-main)' }}>
                    {bgScan.progress}%
                  </span>
                </div>
                <div className="w-full rounded-full h-2.5 overflow-hidden mb-2" style={{ background: 'rgba(148, 163, 184, 0.2)' }}>
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full transition-all duration-300"
                    style={{ width: `${bgScan.progress}%` }}
                  />
                </div>
                <p className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  {bgScan.progressMsg}
                </p>
              </div>
            )}
          </div>

          {/* Suggestion Chips */}
          {messages.length === 1 && !bgScan && (
            <div className="px-6 py-3 border-t flex flex-wrap gap-2 flex-shrink-0" style={{ borderColor: 'var(--glass-border)' }}>
              {suggestions.map((s, i) => (
                <button
                  key={i}
                  onClick={() => handleSend(s)}
                  className="text-xs font-semibold card-sub-panel hover:border-blue-500 rounded-full px-3.5 py-1.5 transition-all"
                  style={{ color: 'var(--text-muted)', cursor: 'pointer' }}
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* Chat Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend(input);
            }}
            className="p-4 border-t flex gap-2 flex-shrink-0"
            style={{ borderColor: 'var(--glass-border)' }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading || !!bgScan?.active}
              placeholder={bgScan?.active ? "Background rescan in progress..." : "Ask a question or request a rescan..."}
              className="input-field flex-1"
              style={{ height: '2.8rem', borderRadius: '12px', fontSize: '0.9rem' }}
            />
            <button
              type="submit"
              disabled={!input.trim() || loading || !!bgScan?.active}
              className="btn btn-primary p-2.5 rounded-xl flex items-center justify-center disabled:opacity-50"
              style={{ width: '2.8rem', height: '2.8rem' }}
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

interface Message {
  role: 'user' | 'model';
  content: string;
}
