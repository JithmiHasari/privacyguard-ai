import { Link } from 'react-router-dom';
import {
  Cpu, Database, GitCompareArrows, ArrowLeft,
  Layers, Scale
} from 'lucide-react';

export default function MethodologyPage() {
  const variableWeights = [
    { code: 'DS', name: 'Data Sensitivity', weight: '18%', desc: 'Types of data collected (e.g., PII, financial, biometrics, location, health).' },
    { code: 'TS', name: 'Third-Party Sharing', weight: '16%', desc: 'Scope and transparency of data disclosers to external entities & ad networks.' },
    { code: 'CS', name: 'Collection Scope', weight: '14%', desc: 'Volume of data elements gathered & cross-context behavioral tracking.' },
    { code: 'PL', name: 'Purpose Limitation', weight: '10%', desc: 'Specification and specificity of processing purposes disclosed in policy.' },
    { code: 'CM', name: 'Consent Mechanism', weight: '10%', desc: 'Granularity of user consent (explicit opt-in vs. forced/implicit consent).' },
    { code: 'RP', name: 'Retention Period', weight: '8%', desc: 'Declared retention windows vs. observed cookie expirations.' },
    { code: 'UR', name: 'User Rights', weight: '8%', desc: 'Mechanisms provided for data access, deletion, and portability.' },
    { code: 'SM', name: 'Security Measures', weight: '6%', desc: 'Technical safeguards, TLS config, and security headers (HSTS, CSP).' },
    { code: 'RC', name: 'Regulatory Compliance', weight: '6%', desc: 'Alignment with GDPR, CCPA, and global data protection standards.' },
    { code: 'TR', name: 'Transparency', weight: '4%', desc: 'Readability, clarity, and unambiguous policy language.' },
  ];

  const riskTiers = [
    { level: 'CRITICAL', range: '75.0 – 100.0', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.1)', desc: 'Severe privacy exposure, unconsented sensitive data tracking, or complete absence of policy disclosures.' },
    { level: 'HIGH', range: '50.0 – 74.9', color: '#f97316', bg: 'rgba(249, 115, 22, 0.1)', desc: 'Broad third-party data sharing, vague retention terms, or missing security headers.' },
    { level: 'MEDIUM', range: '25.0 – 49.9', color: '#eab308', bg: 'rgba(234, 179, 8, 0.1)', desc: 'Standard business telemetry with minor policy gaps or implicit consent models.' },
    { level: 'LOW', range: '0.0 – 24.9', color: '#10b981', bg: 'rgba(16, 185, 129, 0.1)', desc: 'Minimal data collection, explicit consent controls, robust encryption, and full transparency.' },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2 sm:py-3 animate-fade-in">
      {/* Back Link */}
      <Link to="/" className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-gradient hover:opacity-80 mb-2" style={{ textDecoration: 'none' }}>
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Home
      </Link>

      {/* Header */}
      <div className="glass-panel p-5 sm:p-6 rounded-2xl mb-4">
        <div className="flex items-center gap-3.5 mb-4">
          <div className="p-3 bg-brand-500/20 rounded-2xl">
            <Scale className="w-8 h-8 text-brand-400" />
          </div>
          <div>
            <h1 className="text-3xl font-extrabold text-gradient">Evaluation & Scoring Methodology</h1>
            <p className="text-muted text-sm mt-1">Deterministic multi-layer framework for Web Privacy Risk Assessment</p>
          </div>
        </div>
        <p className="text-base leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          PrivacyGuard AI uses a hybrid, multi-stage evaluation pipeline combining deterministic risk matrix calculation,
          retrieval-augmented LLM clause extraction, runtime network telemetry, and policy-to-behavior consistency auditing.
        </p>
      </div>

      {/* Grid: 4 Pillars of Evaluation */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        <div className="glass-panel p-6 rounded-2xl">
          <div className="flex items-center gap-3 mb-3">
            <Cpu className="w-5 h-5 text-blue-400" />
            <h3 className="font-bold text-lg" style={{ color: 'var(--text-main)' }}>1. Playwright Runtime Crawling</h3>
          </div>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Headless browser scanning extracts first-party and third-party cookies, DOM storage keys, embedded trackers,
            and HTTP security headers (HSTS, Content Security Policy, X-Frame-Options).
          </p>
        </div>

        <div className="glass-panel p-6 rounded-2xl">
          <div className="flex items-center gap-3 mb-3">
            <Database className="w-5 h-5 text-purple-400" />
            <h3 className="font-bold text-lg" style={{ color: 'var(--text-main)' }}>2. LLM Clause Extraction & RAG</h3>
          </div>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Groq Llama-3.1 parses legal policy documents into 7 standardized categories, fetching evidence quotes
            and matching against vector benchmarks to calculate evidence-backed risk narratives.
          </p>
        </div>

        <div className="glass-panel p-6 rounded-2xl">
          <div className="flex items-center gap-3 mb-3">
            <Layers className="w-5 h-5 text-amber-400" />
            <h3 className="font-bold text-lg" style={{ color: 'var(--text-main)' }}>3. Mathematical Risk Engine</h3>
          </div>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Sub-scores across 10 dimensions are weighted and multiplied by a non-linear compounding factor
            when sensitive data collection and third-party sharing co-occur.
          </p>
        </div>

        <div className="glass-panel p-6 rounded-2xl">
          <div className="flex items-center gap-3 mb-3">
            <GitCompareArrows className="w-5 h-5 text-emerald-400" />
            <h3 className="font-bold text-lg" style={{ color: 'var(--text-main)' }}>4. Consistency Analyzer</h3>
          </div>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Automated verification compares declared policy statements against actual observed network behaviors
            to flag undisclosed advertising cookies or missing opt-out mechanisms.
          </p>
        </div>
      </div>

      {/* Formula Section */}
      <div className="glass-panel p-8 rounded-3xl mb-8">
        <h2 className="text-xl font-bold mb-4" style={{ color: 'var(--text-main)' }}>Mathematical Risk Formula</h2>
        
        <div className="p-4 rounded-xl mb-6 font-mono text-sm overflow-x-auto" style={{ background: 'var(--glass-bg)', border: '1px solid var(--glass-border)' }}>
          <p className="text-brand-400 font-bold mb-2">// Overall Risk Score Equation</p>
          <p style={{ color: 'var(--text-main)' }}>R = min(100, 10.0 × μ × ∑ (wᵢ × Vᵢ))</p>
          <p className="text-xs text-muted mt-2">
            Where Vᵢ ∈ [0, 10] represent the 10 dimension sub-scores, wᵢ represent variable weights (∑ wᵢ = 1.0),
            and μ = 1.25 is the compounding risk surge multiplier applied when High Data Sensitivity (DS ≥ 8.0) and
            High Third-Party Sharing (TS ≥ 7.0) occur simultaneously.
          </p>
        </div>

        {/* Weights Table */}
        <h3 className="text-base font-bold mb-3" style={{ color: 'var(--text-main)' }}>Dimension Weights & Definitions</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" style={{ borderCollapse: 'separate', borderSpacing: '0 6px' }}>
            <thead>
              <tr className="text-xs font-bold text-muted uppercase tracking-wider">
                <th className="py-2 px-3">Code</th>
                <th className="py-2 px-3">Dimension</th>
                <th className="py-2 px-3">Weight (wᵢ)</th>
                <th className="py-2 px-3">Evaluation Focus</th>
              </tr>
            </thead>
            <tbody>
              {variableWeights.map((v) => (
                <tr key={v.code} className="card-sub-panel">
                  <td className="py-2.5 px-3 font-mono font-bold text-brand-400">{v.code}</td>
                  <td className="py-2.5 px-3 font-bold" style={{ color: 'var(--text-main)' }}>{v.name}</td>
                  <td className="py-2.5 px-3 font-bold text-emerald-400">{v.weight}</td>
                  <td className="py-2.5 px-3 text-muted text-xs leading-normal">{v.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Risk Tiers */}
      <div className="glass-panel p-8 rounded-3xl">
        <h2 className="text-xl font-bold mb-4" style={{ color: 'var(--text-main)' }}>Risk Level Classification Matrix</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {riskTiers.map((tier) => (
            <div key={tier.level} className="p-5 rounded-2xl border" style={{ background: tier.bg, borderColor: `${tier.color}44` }}>
              <div className="flex items-center justify-between mb-2">
                <span className="font-extrabold text-base tracking-wide" style={{ color: tier.color }}>{tier.level}</span>
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-full" style={{ background: `${tier.color}22`, color: tier.color }}>
                  Score: {tier.range}
                </span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>{tier.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
