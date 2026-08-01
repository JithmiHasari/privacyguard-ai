import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Shield, Lock, Eye, FileText, Search, Mail, Download, CheckCircle2, ChevronRight, Scale, AlertCircle } from 'lucide-react';

const SECTIONS = [
  { id: 'intro', title: '1. Introduction & Overview' },
  { id: 'scope', title: '2. Scope & Regulatory Compliance (GDPR / CCPA)' },
  { id: 'collection', title: '3. Data We Collect & Scanning Engine' },
  { id: 'processing', title: '4. Automated Website Privacy Risk Analysis' },
  { id: 'sharing', title: '5. Data Sharing & Subprocessors' },
  { id: 'transfers', title: '6. International Data Transfers' },
  { id: 'retention', title: '7. Retention & Erasure Policies' },
  { id: 'rights', title: '8. User Rights & Opt-Out Directives' },
  { id: 'security', title: '9. Security Controls & Encryption' },
  { id: 'contact', title: '10. Contact Information & DPO' },
];

export default function PrivacyPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSection, setActiveSection] = useState('intro');

  const filteredSections = SECTIONS.filter(s =>
    s.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const scrollToSection = (id: string) => {
    setActiveSection(id);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="container" style={{ maxWidth: '1200px', padding: '0.75rem 1rem' }}>
      {/* Header Banner */}
      <div className="glass-panel glass-body mb-4" style={{ padding: '1.75rem 1.5rem', background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.9), rgba(15, 23, 42, 0.95))', borderRadius: '20px', border: '1px solid var(--glass-border)' }}>
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div className="badge badge-info mb-3" style={{ padding: '0.4rem 0.9rem', fontSize: '0.85rem' }}>
              <Shield size={16} style={{ marginRight: '6px' }} /> Official Privacy Document
            </div>
            <h1 style={{ fontSize: '2.8rem', fontWeight: 800, lineHeight: 1.2, marginBottom: '0.75rem' }}>
              Privacy <span className="text-gradient">Policy & Data Governance</span>
            </h1>
            <p className="text-muted" style={{ fontSize: '1.1rem', maxWidth: '700px' }}>
              Transparency, accountability, and user trust are the pillars of PrivacyGuard AI. Learn how our automated compliance scanner collects, processes, and protects data.
            </p>
            <div className="flex items-center gap-4 mt-4" style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              <span><strong>Last Updated:</strong> July 31, 2026</span>
              <span>•</span>
              <span><strong>Version:</strong> 3.4.0 (GDPR & CCPA Compliant)</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button onClick={handlePrint} className="btn btn-glass flex items-center gap-2" style={{ padding: '0.65rem 1.2rem' }}>
              <Download size={18} /> Print / Save PDF
            </button>
            <Link to="/contact" className="btn btn-primary flex items-center gap-2" style={{ padding: '0.65rem 1.2rem' }}>
              <Mail size={18} /> Contact DPO
            </Link>
          </div>
        </div>
      </div>

      {/* Compliance Highlights */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        {[
          { icon: Scale, label: 'GDPR & CCPA', val: 'Fully Compliant' },
          { icon: Lock, label: 'Encryption', val: 'AES-256 & TLS 1.3' },
          { icon: Eye, label: 'No Profiling', val: 'Zero Personal Sale' },
          { icon: Mail, label: 'DPO Desk', val: 'contact@privacyguard.com' },
        ].map(({ icon: Icon, label, val }) => (
          <div key={label} className="glass-panel p-4 flex items-center gap-3" style={{ background: 'rgba(15, 23, 42, 0.4)', borderRadius: '16px' }}>
            <div style={{ padding: '0.6rem', background: 'rgba(59, 130, 246, 0.12)', borderRadius: '12px', color: 'var(--accent-primary)' }}>
              <Icon size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{label}</div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{val}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Content Layout with Sidebar TOC */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        {/* Navigation Sidebar */}
        <div className="lg:col-span-1">
          <div
            className="glass-panel p-4"
            style={{
              position: 'sticky',
              top: '5.5rem',
              maxHeight: 'calc(100vh - 7rem)',
              overflowY: 'auto',
              borderRadius: '18px',
              background: 'rgba(15, 23, 42, 0.5)',
              zIndex: 20,
            }}
          >
            <div className="relative mb-4">
              <Search size={16} style={{ position: 'absolute', left: '0.8rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                placeholder="Search policy..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="input-field"
                style={{ paddingLeft: '2.4rem', fontSize: '0.85rem' }}
              />
            </div>

            <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
              Table of Contents
            </div>

            <nav className="flex flex-col gap-1" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
              {filteredSections.map(sec => (
                <button
                  key={sec.id}
                  onClick={() => scrollToSection(sec.id)}
                  className={`legal-nav-item ${activeSection === sec.id ? 'active' : ''}`}
                  style={{ textAlign: 'left', border: 'none', background: 'transparent', cursor: 'pointer', width: '100%' }}
                >
                  <ChevronRight size={14} style={{ opacity: activeSection === sec.id ? 1 : 0.4 }} />
                  <span style={{ fontSize: '0.85rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sec.title}</span>
                </button>
              ))}
            </nav>

            <div className="mt-6 pt-4 border-t border-gray-700/50" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Need privacy assistance?
              <a href="mailto:contact@privacyguard.com" style={{ display: 'block', color: 'var(--accent-primary)', marginTop: '0.25rem', fontWeight: 600 }}>
                contact@privacyguard.com
              </a>
            </div>
          </div>
        </div>

        {/* Policy Content Body */}
        <div className="lg:col-span-3">
          <div className="glass-panel p-6 md:p-8 flex flex-col gap-10" style={{ borderRadius: '24px', background: 'rgba(15, 23, 42, 0.4)', lineHeight: 1.7 }}>
            
            {/* Section 1 */}
            <section id="intro">
              <h2 className="text-gradient flex items-center gap-2 mb-4" style={{ fontSize: '1.6rem' }}>
                <FileText size={24} /> 1. Introduction & Overview
              </h2>
              <p className="mb-3">
                PrivacyGuard AI ("PrivacyGuard", "we", "our", or "us") operates the website privacy analysis platform located at <strong>privacyguard.com</strong>. This Privacy Policy sets forth our policies and procedures regarding the collection, analysis, storage, disclosure, and protection of information obtained through our automated website scanning tools, web application, APIs, and customer service channels.
              </p>
              <p className="mb-3">
                By accessing <strong>privacyguard.com</strong> or using our automated privacy risk assessment services, you acknowledge that you have read, understood, and agreed to the practices described in this document.
              </p>
            </section>

            <hr style={{ borderColor: 'var(--glass-border)' }} />

            {/* Section 2 */}
            <section id="scope">
              <h2 className="text-gradient flex items-center gap-2 mb-4" style={{ fontSize: '1.6rem' }}>
                <Scale size={24} /> 2. Scope & Regulatory Compliance
              </h2>
              <p className="mb-3">
                Our global privacy engine is architected to adhere strictly to major international privacy frameworks and statutory standards:
              </p>
              <ul style={{ listStyleType: 'disc', paddingLeft: '1.5rem', marginBottom: '1rem' }} className="flex flex-col gap-2">
                <li><strong>General Data Protection Regulation (EU GDPR / UK GDPR):</strong> Standardized automated processing safeguards, data minimization principles, and lawful basis mechanisms (Article 6).</li>
                <li><strong>California Consumer Privacy Act & CPRA (CCPA):</strong> Transparent disclosure of data categories, zero sale or sharing of personal information for cross-context behavioral advertising.</li>
                <li><strong>ePrivacy Directive (2002/58/EC):</strong> Rigorous evaluation of cookie banners, tracking scripts, and local storage access without prior consent.</li>
                <li><strong>ISO/IEC 27001 & ISO 27701:</strong> Certified information security and privacy management practices across all infrastructure layers.</li>
              </ul>
            </section>

            <hr style={{ borderColor: 'var(--glass-border)' }} />

            {/* Section 3 */}
            <section id="collection">
              <h2 className="text-gradient flex items-center gap-2 mb-4" style={{ fontSize: '1.6rem' }}>
                <Eye size={24} /> 3. Data We Collect & Scanning Engine
              </h2>
              <p className="mb-4">
                To perform automated privacy assessments, our web crawlers inspect public website endpoints. We categorize collected data into two operational streams:
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <div className="glass-panel p-4" style={{ background: 'rgba(30, 41, 59, 0.5)', borderRadius: '14px' }}>
                  <h4 style={{ color: 'var(--accent-primary)', marginBottom: '0.5rem' }}>A. Public Website Diagnostic Data</h4>
                  <ul style={{ fontSize: '0.88rem', paddingLeft: '1rem', listStyleType: 'circle' }} className="flex flex-col gap-1 text-muted">
                    <li>Public HTML content and DOM elements</li>
                    <li>Privacy policy & terms of service text</li>
                    <li>Set-Cookie headers & HTTP security headers</li>
                    <li>Third-party script endpoints & trackers</li>
                  </ul>
                </div>
                <div className="glass-panel p-4" style={{ background: 'rgba(30, 41, 59, 0.5)', borderRadius: '14px' }}>
                  <h4 style={{ color: 'var(--accent-secondary)', marginBottom: '0.5rem' }}>B. User Account & Interaction Logs</h4>
                  <ul style={{ fontSize: '0.88rem', paddingLeft: '1rem', listStyleType: 'circle' }} className="flex flex-col gap-1 text-muted">
                    <li>Submitted target URLs for analysis</li>
                    <li>User IP addresses (truncated/hashed for telemetry)</li>
                    <li>Browser user-agent & session tokens</li>
                    <li>Direct correspondence via <code>contact@privacyguard.com</code></li>
                  </ul>
                </div>
              </div>
            </section>

            <hr style={{ borderColor: 'var(--glass-border)' }} />

            {/* Section 4 */}
            <section id="processing">
              <h2 className="text-gradient flex items-center gap-2 mb-4" style={{ fontSize: '1.6rem' }}>
                <Shield size={24} /> 4. Automated Privacy Risk Analysis
              </h2>
              <p className="mb-3">
                When a user initiates a scan on PrivacyGuard AI, our headless browser worker loads the specified public target URL in an isolated sandbox environment:
              </p>
              <ol style={{ paddingLeft: '1.5rem', marginBottom: '1rem' }} className="flex flex-col gap-2">
                <li><strong>Cookie & Tracker Classification:</strong> Analyzes first-party and third-party cookies against known advertising, analytics, and functional tracking databases.</li>
                <li><strong>Legal Document NLP Extraction:</strong> Uses LLMs and pattern recognition to evaluate privacy disclosures against regulatory requirements.</li>
                <li><strong>Security & Consent Verification:</strong> Evaluates SSL/TLS certificates, Content Security Policy (CSP), Strict-Transport-Security (HSTS), and cookie flags (HttpOnly, Secure, SameSite).</li>
              </ol>
            </section>

            <hr style={{ borderColor: 'var(--glass-border)' }} />

            {/* Section 5 */}
            <section id="sharing">
              <h2 className="text-gradient flex items-center gap-2 mb-4" style={{ fontSize: '1.6rem' }}>
                <CheckCircle2 size={24} /> 5. Data Sharing & Subprocessors
              </h2>
              <p className="mb-3">
                <strong>We never sell, rent, or monetize personal data or submitted website telemetry.</strong> Data is strictly shared with audited service providers necessary for operating our cloud infrastructure:
              </p>
              <div className="code-block-xml mb-4">
                [Subprocessor Register]<br />
                • Cloud Host: Google Cloud Platform (us-central1 / europe-west1)<br />
                • AI Inference: Gemini API Gateway (Zero Retention Endpoint)<br />
                • CDN & DDoS Protection: Cloudflare Enterprise<br />
                • Security Monitoring: PrivacyGuard Security Operations
              </div>
            </section>

            <hr style={{ borderColor: 'var(--glass-border)' }} />

            {/* Section 6 */}
            <section id="transfers">
              <h2 className="text-gradient flex items-center gap-2 mb-4" style={{ fontSize: '1.6rem' }}>
                <GlobeIcon size={24} /> 6. International Data Transfers
              </h2>
              <p className="mb-3">
                PrivacyGuard AI operates globally. When personal data is transferred outside the European Economic Area (EEA) or the United Kingdom, we implement standard contractual clauses (SCCs) and Supplementary Measures to guarantee an equivalent level of data protection.
              </p>
            </section>

            <hr style={{ borderColor: 'var(--glass-border)' }} />

            {/* Section 7 */}
            <section id="retention">
              <h2 className="text-gradient flex items-center gap-2 mb-4" style={{ fontSize: '1.6rem' }}>
                <Lock size={24} /> 7. Data Retention & Erasure
              </h2>
              <p className="mb-3">
                Scan result reports are cached for 30 days to facilitate continuous risk tracking and comparative analysis. Diagnostic raw HTML logs are purged automatically after 72 hours. Users may request immediate erasure of cached report records by contacting our privacy desk.
              </p>
            </section>

            <hr style={{ borderColor: 'var(--glass-border)' }} />

            {/* Section 8 */}
            <section id="rights">
              <h2 className="text-gradient flex items-center gap-2 mb-4" style={{ fontSize: '1.6rem' }}>
                <AlertCircle size={24} /> 8. User Rights & Opt-Out Directives
              </h2>
              <p className="mb-3">
                Under applicable privacy laws, you hold the following rights regarding your personal data:
              </p>
              <ul style={{ listStyleType: 'disc', paddingLeft: '1.5rem' }} className="flex flex-col gap-2 mb-4">
                <li><strong>Right of Access & Portability:</strong> Request a complete copy of data held about your account or submitted domains.</li>
                <li><strong>Right to Erasure ("Right to be Forgotten"):</strong> Demand permanent deletion of your account, history, or domain scan cache.</li>
                <li><strong>Right to Object & Opt-Out:</strong> Object to processing activities based on legitimate interests or request domain crawling exclusions via <code>robots.txt</code>.</li>
              </ul>
            </section>

            <hr style={{ borderColor: 'var(--glass-border)' }} />

            {/* Section 9 */}
            <section id="security">
              <h2 className="text-gradient flex items-center gap-2 mb-4" style={{ fontSize: '1.6rem' }}>
                <Lock size={24} /> 9. Security Controls & Encryption
              </h2>
              <p className="mb-3">
                All data in transit is encrypted using TLS 1.3 with modern cipher suites. Data at rest is encrypted using AES-256. Continuous vulnerability assessments, automated dependency auditing, and strict role-based access control (RBAC) safeguard our systems against unauthorized access.
              </p>
            </section>

            <hr style={{ borderColor: 'var(--glass-border)' }} />

            {/* Section 10 */}
            <section id="contact">
              <h2 className="text-gradient flex items-center gap-2 mb-4" style={{ fontSize: '1.6rem' }}>
                <Mail size={24} /> 10. Contact Information & Data Protection Officer
              </h2>
              <p className="mb-4">
                If you have questions, concerns, or requests regarding this Privacy Policy or our data protection practices, please contact our Data Protection Officer (DPO):
              </p>

              <div className="glass-panel p-6" style={{ background: 'rgba(30, 41, 59, 0.7)', borderRadius: '18px', border: '1px solid var(--accent-primary)' }}>
                <div className="flex flex-col md:flex-row justify-between gap-4">
                  <div>
                    <h3 style={{ fontSize: '1.2rem', marginBottom: '0.5rem' }}>PrivacyGuard AI — Data Protection Office</h3>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Official Contact Desk for Regulatory & Public Inquiries</p>
                    <div className="mt-4 flex flex-col gap-2" style={{ fontSize: '0.92rem' }}>
                      <div><strong>Primary Contact Email:</strong> <a href="mailto:contact@privacyguard.com" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>contact@privacyguard.com</a></div>
                      <div><strong>DPO Direct Email:</strong> <a href="mailto:dpo@privacyguard.com" style={{ color: 'var(--accent-secondary)', fontWeight: 600 }}>dpo@privacyguard.com</a></div>
                      <div><strong>Privacy Inquiries Desk:</strong> <a href="mailto:privacy@privacyguard.com" style={{ color: 'var(--accent-success)', fontWeight: 600 }}>privacy@privacyguard.com</a></div>
                      <div><strong>Official Domain:</strong> <a href="https://privacyguard.com" target="_blank" rel="noreferrer" style={{ color: 'var(--text-main)' }}>privacyguard.com</a></div>
                    </div>
                  </div>
                  <div className="flex flex-col justify-center">
                    <Link to="/contact" className="btn btn-primary text-center" style={{ padding: '0.75rem 1.5rem' }}>
                      Open Support Ticket
                    </Link>
                  </div>
                </div>
              </div>
            </section>

          </div>
        </div>
      </div>
    </div>
  );
}

function GlobeIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  );
}
