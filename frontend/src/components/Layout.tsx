import { useEffect, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { Shield, Sun, Moon, FileText, Mail, MapPin, Scale, Menu, X } from 'lucide-react';

export default function Layout() {
  const [lightMode, setLightMode] = useState(() => localStorage.getItem('privacyguard-theme') === 'light');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    document.documentElement.dataset.theme = lightMode ? 'light' : 'dark';
    localStorage.setItem('privacyguard-theme', lightMode ? 'light' : 'dark');
  }, [lightMode]);

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  return (
    <div className="flex flex-col min-h-screen">
      <header className="app-header sticky top-0 z-50 backdrop-blur-md border-b border-glass-border" style={{ padding: 0 }}>
        <div className="header-container">
          <Link to="/" className="header-logo">
            <div className="logo-icon">
              <Shield size={22} color="white" />
            </div>
            <div className="logo-text">
              <span className="logo-title">PrivacyGuard</span>
              <span className="text-gradient logo-title" style={{ marginLeft: '4px' }}>AI</span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="desktop-nav">
            <Link
              to="/methodology"
              className={`nav-link ${location.pathname === '/methodology' ? 'active' : ''}`}
            >
              <Scale size={16} /> Methodology
            </Link>

            <Link
              to="/privacy"
              className={`nav-link ${location.pathname === '/privacy' ? 'active' : ''}`}
            >
              <FileText size={16} /> Privacy Policy
            </Link>

            <Link
              to="/sitemap"
              className={`nav-link ${location.pathname.startsWith('/sitemap') ? 'active' : ''}`}
            >
              <MapPin size={16} /> Sitemap
            </Link>

            <Link
              to="/contact"
              className={`nav-link ${location.pathname === '/contact' ? 'active' : ''}`}
            >
              <Mail size={16} /> Contact
            </Link>

            <button
              type="button"
              className="theme-toggle"
              onClick={() => setLightMode((value) => !value)}
              aria-label={lightMode ? 'Switch to dark mode' : 'Switch to light mode'}
              title={lightMode ? 'Switch to dark mode' : 'Switch to light mode'}
            >
              {lightMode ? <Moon size={16} /> : <Sun size={16} />}
              <span>{lightMode ? 'Dark' : 'Light'}</span>
            </button>

            <Link to="/" className="btn btn-primary" style={{ textDecoration: 'none', padding: '0.45rem 1rem', fontSize: '0.88rem', fontWeight: 700 }}>
              New Scan
            </Link>
          </nav>

          {/* Mobile Right Controls: Theme Toggle & Hamburger */}
          <div className="mobile-controls">
            <button
              type="button"
              className="theme-toggle icon-only"
              onClick={() => setLightMode((value) => !value)}
              aria-label="Toggle theme"
            >
              {lightMode ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="mobile-hamburger-btn"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="mobile-drawer animate-fade-in">
            <Link to="/methodology" className="mobile-drawer-link">
              <Scale size={18} /> Methodology
            </Link>
            <Link to="/privacy" className="mobile-drawer-link">
              <FileText size={18} /> Privacy Policy
            </Link>
            <Link to="/sitemap" className="mobile-drawer-link">
              <MapPin size={18} /> Sitemap
            </Link>
            <Link to="/contact" className="mobile-drawer-link">
              <Mail size={18} /> Contact
            </Link>
            <div style={{ paddingTop: '0.5rem' }}>
              <Link to="/" className="btn btn-primary w-full" style={{ textDecoration: 'none', textAlign: 'center', display: 'block' }}>
                Start New Scan
              </Link>
            </div>
          </div>
        )}
      </header>

      <main style={{ flex: 1, padding: '0.4rem 0 2rem' }}>
        <Outlet />
      </main>

      <footer className="app-footer" style={{ borderTop: '1px solid var(--glass-border)', padding: '3rem 0 2rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
        <div className="container" style={{ maxWidth: '1400px', padding: '0 1.5rem' }}>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8 pb-8 border-b border-gray-700/50">
            {/* Brand Column */}
            <div>
              <Link to="/" className="flex items-center gap-2 mb-3" style={{ textDecoration: 'none' }}>
                <div style={{ padding: '0.4rem', background: 'var(--accent-primary)', borderRadius: '10px' }}>
                  <Shield size={20} color="white" />
                </div>
                <span style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-main)' }}>PrivacyGuard AI</span>
              </Link>
              <p style={{ fontSize: '0.85rem', lineHeight: 1.5, color: 'var(--text-muted)' }}>
                Automated web privacy risk assessment platform. AI-powered cookie discovery, legal compliance analysis, and security header audit.
              </p>
            </div>

            {/* Platform Links */}
            <div>
              <h4 style={{ color: 'var(--text-main)', fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.8rem' }}>Platform</h4>
              <ul style={{ listStyle: 'none', padding: 0 }} className="flex flex-col gap-2">
                <li><Link to="/" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.88rem' }}>URL Privacy Scanner</Link></li>
                <li><Link to="/sitemap" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.88rem' }}>Visual Sitemap</Link></li>
                <li><Link to="/sitemap.xml" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.88rem' }}>Sitemap XML Feed</Link></li>
              </ul>
            </div>

            {/* Legal & Governance */}
            <div>
              <h4 style={{ color: 'var(--text-main)', fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.8rem' }}>Legal & Governance</h4>
              <ul style={{ listStyle: 'none', padding: 0 }} className="flex flex-col gap-2">
                <li><Link to="/privacy" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.88rem' }}>Privacy Policy</Link></li>
                <li><Link to="/privacy#rights" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.88rem' }}>GDPR & CCPA Rights</Link></li>
                <li><Link to="/privacy#collection" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.88rem' }}>Cookie Audit Methodology</Link></li>
              </ul>
            </div>

            {/* Contact Desk */}
            <div>
              <h4 style={{ color: 'var(--text-main)', fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.8rem' }}>Contact Us</h4>
              <div className="flex flex-col gap-2" style={{ fontSize: '0.88rem' }}>
                <div>Email: <a href="mailto:contact@privacyguard.com" style={{ color: 'var(--accent-primary)', textDecoration: 'none', fontWeight: 600 }}>contact@privacyguard.com</a></div>
                <div>DPO Desk: <a href="mailto:dpo@privacyguard.com" style={{ color: 'var(--accent-secondary)', textDecoration: 'none', fontWeight: 600 }}>dpo@privacyguard.com</a></div>
                <div>Domain: <a href="https://privacyguard.com" target="_blank" rel="noreferrer" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>privacyguard.com</a></div>
                <div className="mt-1">
                  <Link to="/contact" className="btn btn-glass" style={{ textDecoration: 'none', padding: '0.35rem 0.85rem', fontSize: '0.8rem', display: 'inline-block' }}>
                    Open Contact Form
                  </Link>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left" style={{ fontSize: '0.82rem' }}>
            <div>
              &copy; {new Date().getFullYear()} PrivacyGuard AI (privacyguard.com). All rights reserved.
            </div>
            <div className="flex items-center gap-4">
              <Link to="/privacy" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>Privacy Policy</Link>
              <span>•</span>
              <Link to="/sitemap.xml" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>sitemap.xml</Link>
              <span>•</span>
              <a href="mailto:contact@privacyguard.com" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>contact@privacyguard.com</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
