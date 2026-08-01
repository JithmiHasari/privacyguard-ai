import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Search, Shield, Zap, Eye, Lock, Globe, FileText, Sparkles, CheckCircle2, ArrowRight, ShieldCheck, Mail, Cookie, Radar, Cpu, RefreshCw } from 'lucide-react';
import { api, pollScan } from '../api/client';
import { Card3DTilt, ParallaxScroll3D } from '../components/Parallax3D';
import type { ScanResponse } from '../types';

const FEATURES = [
  { icon: Eye, title: 'Policy Discovery', desc: 'Automatically finds privacy policies, cookie notices, and legal pages across complex web DOM structures' },
  { icon: Lock, title: 'Cookie Analysis', desc: 'Detects and classifies all first & third-party cookies, session identifiers, and local storage values' },
  { icon: Zap, title: 'Tracker Detection', desc: 'Identifies analytics, advertising networks, social media pixels, and fingerprinting scripts' },
  { icon: Shield, title: 'Security Audit', desc: 'Analyzes HTTP security headers, HSTS enforcement, SSL/TLS validation, and cookie flags' },
  { icon: Globe, title: 'AI Assessment', desc: 'LLM-powered privacy risk analysis generating compliance recommendations for GDPR & CCPA' },
];

const SCAN_HUD_STEPS = [
  { key: 'POLICY_DISCOVERY', label: 'Policy Discovery', icon: FileText },
  { key: 'COOKIE_ANALYSIS', label: 'Cookie Extraction', icon: Cookie },
  { key: 'TRACKER_DETECTION', label: 'Tracker Audit', icon: Radar },
  { key: 'SECURITY_AUDIT', label: 'Security Headers', icon: Shield },
  { key: 'AI_ASSESSMENT', label: 'AI Risk Scoring', icon: Cpu },
];

export default function HomePage() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeScan, setActiveScan] = useState<ScanResponse | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const startScan = async (scanUrlInput: string) => {
    let scanUrl = scanUrlInput.trim();
    if (!scanUrl.startsWith('http://') && !scanUrl.startsWith('https://')) {
      scanUrl = `https://${scanUrl}`;
    }
    setLoading(true);
    setError('');
    setIsExpanded(true);
    setActiveScan(null);

    try {
      const result = await api.createScan(scanUrl);
      const initialData = await api.getScan(result.scanId);
      setActiveScan(initialData);

      let stopPolling: (() => void) | undefined;
      stopPolling = pollScan(result.scanId, (updatedScan) => {
        setActiveScan(updatedScan);
        if (updatedScan.status === 'COMPLETED') {
          stopPolling?.();
          setTimeout(() => {
            navigate(`/report/${result.scanId}`);
          }, 1800);
        } else if (updatedScan.status === 'FAILED') {
          stopPolling?.();
        }
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start scan');
      setIsExpanded(false);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    await startScan(url);
  };

  useEffect(() => {
    const paramUrl = searchParams.get('url');
    if (paramUrl && !loading && !isExpanded) {
      setUrl(paramUrl);
      startScan(paramUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    if (!activeScan || activeScan.status === 'COMPLETED' || activeScan.status === 'FAILED') return;
    const started = activeScan.startedAt ? new Date(activeScan.startedAt).getTime() : Date.now();
    const updateTimer = () => setElapsedSeconds(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [activeScan?.status, activeScan?.startedAt]);

  const resetPanel = () => {
    setIsExpanded(false);
    setActiveScan(null);
    setUrl('');
  };

  const isCompleted = activeScan?.status === 'COMPLETED';
  const isFailed = activeScan?.status === 'FAILED';

  return (
    <div className="home-shell perspective-container" style={{ overflowX: 'hidden' }}>
      <NetworkActivity />

      {/* Hero Section with Full-Page Expanding Scanner Stage */}
      <section style={{ textAlign: 'center', padding: isExpanded ? '2rem 1.5rem' : '5rem 1.5rem 3rem', position: 'relative', transition: 'padding 0.5s ease' }}>
        {/* Floating Background Glow Orbs */}
        <div className="glow-orb-3d glow-orb-one" style={{ top: '5%', left: '15%', width: '350px', height: '350px', background: 'radial-gradient(circle, rgba(59, 130, 246, 0.25) 0%, transparent 70%)', zIndex: 0 }} />
        <div className="glow-orb-3d glow-orb-two" style={{ top: '30%', right: '12%', width: '400px', height: '400px', background: 'radial-gradient(circle, rgba(139, 92, 246, 0.22) 0%, transparent 70%)', zIndex: 0 }} />

        <ParallaxScroll3D speed={-0.08} depthFactor={0.4}>
          <div className="container animate-fade-in" style={{ position: 'relative', zIndex: 2, maxWidth: isExpanded ? '1200px' : '1100px', transition: 'max-width 0.5s ease' }}>
            
            {/* Top Badge & Titles (Disappear smoothly when scanning to give full-page stage) */}
            {!isExpanded && (
              <div className="animate-fade-in">
                <div className="inline-flex items-center gap-2 badge badge-info mb-6" style={{ padding: '0.6rem 1.2rem', fontSize: '0.9rem', boxShadow: '0 0 20px rgba(59, 130, 246, 0.3)' }}>
                  <Shield size={18} style={{ marginRight: '4px' }} />
                  <span>3D Depth Parallax AI Scanner</span>
                  <Sparkles size={16} color="#fbbf24" />
                </div>

                <h1 style={{ fontSize: '3.8rem', fontWeight: 800, lineHeight: 1.15, marginBottom: '1.5rem', letterSpacing: '-0.02em' }}>
                  Website Privacy <br />
                  <span className="text-gradient">Risk Assessment Engine</span>
                </h1>

                <p className="text-muted" style={{ fontSize: '1.25rem', maxWidth: '680px', margin: '0 auto 3rem', lineHeight: 1.6 }}>
                  Inspect any public web domain in real-time. Discover hidden cookies, legal policy compliance gaps, and automated AI security metrics.
                </p>
              </div>
            )}

            {/* In-Place Full-Page Expanding Scanner Panel */}
            <Card3DTilt scale={1} style={{ maxWidth: isExpanded ? '1200px' : '750px', margin: isExpanded ? '1rem auto 2rem' : '0 auto 3.5rem', transition: 'all 0.5s cubic-bezier(0.16, 1, 0.3, 1)' }}>
              <div
                className={`glass-panel ${isExpanded ? 'expanding-panel-active p-8' : 'p-6'}`}
                style={{
                  background: 'rgba(15, 23, 42, 0.92)',
                  backdropFilter: 'blur(24px)',
                  borderRadius: '28px',
                  border: '1px solid rgba(99, 102, 241, 0.4)',
                  boxShadow: '0 25px 60px -12px rgba(0, 0, 0, 0.65)',
                  textAlign: 'left',
                  transition: 'all 0.5s cubic-bezier(0.16, 1, 0.3, 1)',
                  position: 'relative',
                  overflow: 'hidden',
                  minHeight: isExpanded ? '480px' : 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                }}
              >
                {!isExpanded ? (
                  /* Standard Input Form Mode */
                  <>
                    <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
                      <div style={{ flex: 1, position: 'relative' }}>
                        <Globe size={22} style={{ position: 'absolute', left: '1.2rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--accent-primary)' }} />
                        <input
                          type="text"
                          value={url}
                          onChange={(e) => setUrl(e.target.value)}
                          placeholder="https://example.com"
                          className="input-field"
                          style={{ paddingLeft: '3.2rem', fontSize: '1.05rem', height: '3.4rem', borderRadius: '16px' }}
                          disabled={loading}
                        />
                      </div>
                      <button
                        type="submit"
                        className="btn btn-primary flex items-center justify-center gap-2"
                        disabled={loading || !url.trim()}
                        style={{ padding: '0 2.2rem', height: '3.4rem', borderRadius: '16px', fontSize: '1.05rem', fontWeight: 700 }}
                      >
                        {loading ? (
                          <>
                            <div className="animate-spin" style={{ width: '22px', height: '22px', border: '2px solid white', borderTopColor: 'transparent', borderRadius: '50%' }} />
                            Initializing...
                          </>
                        ) : (
                          <>
                            <Search size={22} /> Scan Website
                          </>
                        )}
                      </button>
                    </form>
                    {error && <p style={{ color: 'var(--accent-danger)', marginTop: '1rem', fontWeight: 600, fontSize: '0.95rem' }}>{error}</p>}

                    {/* Quick Sample Buttons */}
                    <div className="flex flex-wrap items-center justify-center gap-3 mt-4 pt-3 border-t border-gray-700/50" style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                      <span>Try sample URL:</span>
                      {['github.com', 'wikipedia.org', 'mozilla.org'].map((domain) => (
                        <button
                          key={domain}
                          type="button"
                          onClick={() => setUrl(domain)}
                          style={{ background: 'rgba(255, 255, 255, 0.06)', border: '1px solid var(--glass-border)', padding: '0.2rem 0.6rem', borderRadius: '8px', color: 'var(--text-main)', cursor: 'pointer', fontSize: '0.8rem' }}
                        >
                          {domain}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  /* Full-Page Expanding Live Scanning HUD Mode */
                  <div className="animate-fade-in flex flex-col gap-6 w-full my-auto">
                    {/* Header Bar */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-gray-700/50 pb-5">
                      <div>
                        <div className="flex items-center gap-3 mb-1">
                          <span style={{ width: '11px', height: '11px', borderRadius: '50%', background: isCompleted ? '#10b981' : '#34d399', boxShadow: '0 0 12px #34d399' }} />
                          <h2 style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-main)', margin: 0 }}>
                            {activeScan?.website?.domain || url || 'Target Website'}
                          </h2>
                          <span className="badge badge-info" style={{ padding: '0.3rem 0.75rem', fontSize: '0.8rem' }}>
                            Full-Page Neural Audit
                          </span>
                        </div>
                        <p style={{ fontSize: '0.95rem', color: 'var(--text-muted)', margin: 0 }}>
                          Target Endpoint: <code>{activeScan?.website?.url || url}</code>
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="badge badge-info" style={{ padding: '0.5rem 1rem', fontSize: '0.9rem', fontWeight: 700 }}>
                          Elapsed Time: {elapsedSeconds}s
                        </span>
                        <button onClick={resetPanel} className="btn btn-glass" style={{ padding: '0.45rem 0.9rem', fontSize: '0.85rem' }}>
                          <RefreshCw size={15} style={{ marginRight: '4px' }} /> Cancel / New Scan
                        </button>
                      </div>
                    </div>

                    {/* Progress Bar with Laser Beam Effect */}
                    <div style={{ position: 'relative' }}>
                      <div className="flex items-center justify-between mb-3" style={{ fontSize: '1rem', fontWeight: 700 }}>
                        <span style={{ color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <div className="animate-spin" style={{ width: '16px', height: '16px', border: '2px solid var(--accent-primary)', borderTopColor: 'transparent', borderRadius: '50%', display: isCompleted ? 'none' : 'inline-block' }} />
                          {activeScan?.progressMsg || 'Initializing neural sandbox crawling engine...'}
                        </span>
                        <span style={{ color: 'var(--text-main)', fontSize: '1.2rem', fontWeight: 800 }}>
                          {activeScan?.progress || 10}%
                        </span>
                      </div>

                      <div style={{ height: '14px', background: 'rgba(30, 41, 59, 0.9)', borderRadius: '999px', overflow: 'hidden', position: 'relative', border: '1px solid rgba(129, 140, 248, 0.4)' }}>
                        <div
                          style={{
                            height: '100%',
                            width: `${activeScan?.progress || 10}%`,
                            background: 'linear-gradient(90deg, #3b82f6, #8b5cf6, #10b981)',
                            borderRadius: 'inherit',
                            transition: 'width 0.4s ease',
                          }}
                        />
                        {!isCompleted && <div className="laser-beam-overlay" />}
                      </div>
                    </div>

                    {/* 5 Futuristic Pipeline Steps */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 my-2">
                      {SCAN_HUD_STEPS.map((step, idx) => {
                        const StepIcon = step.icon;
                        const currentProgress = activeScan?.progress || 10;
                        const isStepComplete = currentProgress >= (idx + 1) * 20 || isCompleted;
                        const isStepActive = !isStepComplete && currentProgress >= idx * 20;

                        return (
                          <div
                            key={step.key}
                            className={`cyber-hud-step ${isStepComplete ? 'completed' : isStepActive ? 'active' : ''}`}
                            style={{ padding: '1rem 0.6rem' }}
                          >
                            <div
                              style={{
                                width: '38px',
                                height: '38px',
                                borderRadius: '50%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                background: isStepComplete
                                  ? 'rgba(16, 185, 129, 0.2)'
                                  : isStepActive
                                  ? 'linear-gradient(135deg, #3b82f6, #8b5cf6)'
                                  : 'rgba(30, 41, 59, 0.8)',
                                color: isStepComplete ? '#86efac' : '#fff',
                                border: '1px solid rgba(255, 255, 255, 0.1)',
                              }}
                            >
                              {isStepComplete ? <CheckCircle2 size={20} /> : <StepIcon size={20} />}
                            </div>
                            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: isStepActive ? '#fff' : 'var(--text-muted)' }}>
                              {step.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Real-time Telemetry Stats Counters */}
                    <div className="grid grid-cols-4 gap-4 p-4 rounded-2xl bg-gray-800/40 border border-gray-700/40 text-center" style={{ fontSize: '0.9rem' }}>
                      <div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Pages Scanned</div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#93c5fd' }}>{activeScan?.stats?.pages || 1}</div>
                      </div>
                      <div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Cookies Classified</div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#a78bfa' }}>{activeScan?.stats?.cookies || 0}</div>
                      </div>
                      <div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Trackers Detected</div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#fca5a5' }}>{activeScan?.stats?.trackers || 0}</div>
                      </div>
                      <div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Tech Discovered</div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#86efac' }}>{activeScan?.stats?.technologies || 0}</div>
                      </div>
                    </div>

                    {/* Completion Status or Navigation Prompt */}
                    {isCompleted ? (
                      <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex flex-col sm:flex-row items-center justify-between gap-3 animate-fade-in">
                        <div className="flex items-center gap-3">
                          <CheckCircle2 size={26} color="var(--accent-success)" />
                          <div>
                            <div style={{ fontWeight: 800, color: '#86efac', fontSize: '1.05rem' }}>AI Privacy Risk Report Generation Complete!</div>
                            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Opening detailed AI risk assessment dashboard...</div>
                          </div>
                        </div>
                        <Link
                          to={`/report/${activeScan.id}`}
                          className="btn btn-primary flex items-center gap-2"
                          style={{ padding: '0.65rem 1.4rem', fontSize: '0.95rem', fontWeight: 700 }}
                        >
                          View Full Report <ArrowRight size={18} />
                        </Link>
                      </div>
                    ) : isFailed ? (
                      <div className="p-4 rounded-xl bg-red-500/15 border border-red-500/40 text-center" style={{ color: '#fca5a5', fontSize: '0.95rem' }}>
                        Scan failed: {activeScan?.error || 'Target domain unreachable'}.
                        <button onClick={resetPanel} className="ml-3 underline font-bold" style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}>Try Again</button>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </Card3DTilt>
          </div>
        </ParallaxScroll3D>
      </section>

      {/* Other Sections (Disappear during scanning so panel takes full page spotlight) */}
      {!isExpanded && (
        <div className="animate-fade-in">
          {/* 3D Depth Interactive Feature Cards Section */}
          <section className="container" style={{ maxWidth: '1200px', marginTop: '5rem', marginBottom: '5rem', position: 'relative', zIndex: 5 }}>
            <div className="text-center" style={{ marginBottom: '3.5rem' }}>
              <h2 className="text-gradient" style={{ fontSize: '2.5rem', fontWeight: 800, marginBottom: '1rem' }}>
                Multi-Layered Privacy Analysis
              </h2>
              <p className="text-muted" style={{ fontSize: '1.15rem', maxWidth: '650px', margin: '0 auto 3.5rem', lineHeight: 1.6 }}>
                Interactive depth breakdown of our automated inspection modules
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6" style={{ marginTop: '1rem' }}>
              {FEATURES.map(({ icon: Icon, title, desc }, index) => (
                <ParallaxScroll3D key={title} speed={index % 2 === 0 ? 0.05 : -0.05} depthFactor={0.3}>
                  <Card3DTilt maxTilt={18} scale={1.04} depth={50} style={{ height: '100%' }}>
                    <div
                      className="glass-panel glass-body flex flex-col justify-between"
                      style={{
                        padding: '2.2rem 1.8rem',
                        height: '100%',
                        borderRadius: '24px',
                        background: 'rgba(15, 23, 42, 0.55)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                      }}
                    >
                      <div>
                        <div
                          className="card-3d-depth-element"
                          style={{
                            width: '68px',
                            height: '68px',
                            background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.2), rgba(139, 92, 246, 0.2))',
                            borderRadius: '20px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginBottom: '1.5rem',
                            border: '1px solid rgba(129, 140, 248, 0.3)',
                            boxShadow: '0 8px 20px rgba(59, 130, 246, 0.25)',
                          }}
                        >
                          <Icon size={34} color="var(--accent-primary)" />
                        </div>
                        <h3 className="card-3d-depth-element" style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: '0.75rem' }}>
                          {title}
                        </h3>
                        <p className="text-muted card-3d-depth-element" style={{ fontSize: '0.95rem', lineHeight: 1.6 }}>
                          {desc}
                        </p>
                      </div>

                      <div className="card-3d-depth-element mt-6 pt-4 border-t border-gray-700/40 flex items-center justify-between" style={{ fontSize: '0.85rem', color: 'var(--accent-primary)', fontWeight: 600 }}>
                        <span>Module 0{index + 1}</span>
                        <ArrowRight size={16} />
                      </div>
                    </div>
                  </Card3DTilt>
                </ParallaxScroll3D>
              ))}
            </div>
          </section>

          {/* Interactive 3D Risk Score Showcase Section */}
          <section className="container my-16" style={{ maxWidth: '1100px' }}>
            <Card3DTilt maxTilt={10} depth={70} scale={1.01}>
              <div className="glass-panel p-8" style={{ background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.8), rgba(15, 23, 42, 0.95))', borderRadius: '28px', border: '1px solid var(--accent-primary)' }}>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
                  <div>
                    <div className="badge badge-info mb-3" style={{ padding: '0.35rem 0.85rem' }}>
                      <ShieldCheck size={16} style={{ marginRight: '6px' }} /> Live 3D Risk Assessment Matrix
                    </div>
                    <h3 style={{ fontSize: '2.2rem', fontWeight: 800, lineHeight: 1.2, marginBottom: '1rem' }}>
                      Real-time Cookie & Security Header Grading
                    </h3>
                    <p className="text-muted" style={{ fontSize: '1rem', lineHeight: 1.6, marginBottom: '1.5rem' }}>
                      PrivacyGuard AI crawls web pages to classify cookies into Necessary, Analytics, Advertising, and Unclassified categories, while rating HTTP response headers.
                    </p>
                    <div className="flex flex-col gap-2.5 mb-6" style={{ fontSize: '0.92rem' }}>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 size={18} color="var(--accent-success)" />
                        <span>Instant Cookie Flag Audit (HttpOnly, Secure, SameSite)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 size={18} color="var(--accent-success)" />
                        <span>Privacy Policy Discovery & NLP Clause Extraction</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 size={18} color="var(--accent-success)" />
                        <span>GDPR / CCPA Non-Compliance Warnings</span>
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-4">
                      <Link to="/privacy" className="btn btn-primary flex items-center gap-2" style={{ textDecoration: 'none', padding: '0.7rem 1.4rem' }}>
                        <FileText size={18} /> View Privacy Policy
                      </Link>
                      <Link to="/contact" className="btn btn-glass flex items-center gap-2" style={{ textDecoration: 'none', padding: '0.7rem 1.4rem' }}>
                        <Mail size={18} /> Contact Desk
                      </Link>
                    </div>
                  </div>

                  {/* Mock Assessment Card */}
                  <div className="glass-panel p-6 card-3d-depth-high" style={{ background: 'rgba(15, 23, 42, 0.75)', borderRadius: '20px', border: '1px solid rgba(129, 140, 248, 0.3)' }}>
                    <div className="flex items-center justify-between border-b border-gray-700/50 pb-3 mb-4">
                      <div className="flex items-center gap-2">
                        <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#34d399' }} />
                        <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>Live Demo Audit: example.org</span>
                      </div>
                      <span className="badge badge-info" style={{ fontSize: '0.75rem' }}>Grade: A+</span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 mb-4">
                      <div className="p-3 rounded-xl bg-gray-800/60 border border-gray-700/40">
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Risk Score</div>
                        <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--accent-success)' }}>12 / 100</div>
                        <div style={{ fontSize: '0.7rem', color: '#86efac' }}>Low Risk Level</div>
                      </div>
                      <div className="p-3 rounded-xl bg-gray-800/60 border border-gray-700/40">
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Cookies Found</div>
                        <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--accent-primary)' }}>4 Cookies</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>1 Third-Party</div>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-gray-800/40 border border-gray-700/40" style={{ fontSize: '0.82rem' }}>
                      <div className="flex justify-between mb-1">
                        <span>Security Headers (HSTS, CSP):</span>
                        <strong style={{ color: 'var(--accent-success)' }}>Pass</strong>
                      </div>
                      <div className="flex justify-between mb-1">
                        <span>Privacy Policy Link Found:</span>
                        <strong style={{ color: 'var(--accent-success)' }}>Yes</strong>
                      </div>
                      <div className="flex justify-between">
                        <span>DPO Contact Listed:</span>
                        <strong style={{ color: 'var(--accent-primary)' }}>contact@privacyguard.com</strong>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </Card3DTilt>
          </section>

          {/* How it works Section */}
          <section className="container my-12 mb-16" style={{ maxWidth: '1100px' }}>
            <div className="glass-panel p-8" style={{ background: 'rgba(15, 23, 42, 0.4)', borderRadius: '24px' }}>
              <h2 className="text-center mb-10" style={{ fontSize: '2.2rem', fontWeight: 800 }}>How PrivacyGuard AI Works</h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6 text-center">
                {[
                  { step: '1', title: 'Enter Target URL', desc: 'Input any public website domain to initiate automated web audit' },
                  { step: '2', title: 'Auto Web Crawl', desc: 'Headless sandbox extracts legal pages, cookies & script headers' },
                  { step: '3', title: 'Deep Analysis', desc: 'Classifies trackers and cross-references privacy regulation rules' },
                  { step: '4', title: 'AI Risk Report', desc: 'Receive instant actionable risk scores and remediation steps' },
                ].map(({ step, title, desc }) => (
                  <div key={step} className="flex flex-col items-center p-4">
                    <div style={{ width: '54px', height: '54px', borderRadius: '50%', background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem', fontWeight: 'bold', marginBottom: '1.2rem', boxShadow: '0 6px 20px rgba(139, 92, 246, 0.4)' }}>
                      {step}
                    </div>
                    <h4 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem' }}>{title}</h4>
                    <p className="text-muted" style={{ fontSize: '0.88rem', lineHeight: 1.5 }}>{desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

const NETWORK_LAYERS = [
  [16, 36, 64, 84],
  [30, 50, 70],
  [45, 25, 75],
  [60, 36, 64],
  [76, 50],
];

const NETWORK_NODES = NETWORK_LAYERS.flatMap((ys, layer) => ys.map((y) => [layer * 19 + 4, y]));
const NETWORK_LINKS: number[][] = [];
let networkOffset = 0;
for (let layer = 0; layer < NETWORK_LAYERS.length - 1; layer++) {
  const nextOffset = networkOffset + NETWORK_LAYERS[layer].length;
  NETWORK_LAYERS[layer].forEach((_, index) => {
    const next = Math.round(index * (NETWORK_LAYERS[layer + 1].length - 1) / Math.max(1, NETWORK_LAYERS[layer].length - 1));
    NETWORK_LINKS.push([networkOffset + index, nextOffset + next]);
    if (next + 1 < NETWORK_LAYERS[layer + 1].length) {
      NETWORK_LINKS.push([networkOffset + index, nextOffset + next + 1]);
    }
  });
  networkOffset = nextOffset;
}

function NetworkActivity() {
  const nodes = NETWORK_NODES;
  const links = NETWORK_LINKS;

  return (
    <div className="network-activity" aria-hidden="true">
      <div className="network-orb network-orb-one" />
      <div className="network-orb network-orb-two" />
      <svg className="network-canvas" viewBox="0 0 100 100" preserveAspectRatio="none">
        {links.map(([from, to], index) => (
          <line key={`${from}-${to}`} x1={nodes[from][0]} y1={nodes[from][1]} x2={nodes[to][0]} y2={nodes[to][1]} className="network-link" style={{ animationDelay: `${index * 0.18}s` }} />
        ))}
        {nodes.map(([x, y], index) => (
          <g key={`${x}-${y}`}>
            <circle cx={x} cy={y} r="0.9" className="network-node" style={{ animationDelay: `${index * 0.23}s` }} />
            <circle cx={x} cy={y} r="2.2" className="network-ring" style={{ animationDelay: `${index * 0.23}s` }} />
          </g>
        ))}
        {[0, 8, 16].map((linkIndex, index) => (
          <circle key={index} r="1" className="network-pulse">
            <animateMotion dur={`${5 + index}s`} repeatCount="indefinite" begin={`${index * 1.2}s`} path={`M ${nodes[links[linkIndex][0]][0]} ${nodes[links[linkIndex][0]][1]} L ${nodes[links[linkIndex][1]][0]} ${nodes[links[linkIndex][1]][1]}`} />
          </circle>
        ))}
      </svg>
      <div className="network-status"><span /> AI 3D Parallax engine active · monitoring public web</div>
    </div>
  );
}
