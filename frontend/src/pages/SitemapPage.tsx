import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Globe, Shield, Mail, Code, Download, Copy, Check, ExternalLink, MapPin } from 'lucide-react';

interface SitemapNode {
  title: string;
  path: string;
  desc: string;
  lastmod: string;
  changefreq: string;
  priority: string;
}

const SITEMAP_CATEGORIES: { category: string; icon: any; nodes: SitemapNode[] }[] = [
  {
    category: 'Core Application & Scanner',
    icon: Globe,
    nodes: [
      { title: 'Home & Scanner Landing', path: '/', desc: 'Automated privacy assessment URL scanner and 3D depth showcase', lastmod: '2026-07-31', changefreq: 'daily', priority: '1.0' },
      { title: 'Privacy Scan Execution', path: '/scan/demo-id', desc: 'Real-time live progress tracking of web crawling and audit steps', lastmod: '2026-07-31', changefreq: 'always', priority: '0.8' },
      { title: 'Privacy Risk Assessment Report', path: '/report/demo-id', desc: 'Detailed AI risk report with cookie classification & security score', lastmod: '2026-07-31', changefreq: 'always', priority: '0.9' },
    ],
  },
  {
    category: 'Legal, Compliance & Policy',
    icon: Shield,
    nodes: [
      { title: 'Privacy Policy & Governance', path: '/privacy', desc: 'Comprehensive privacy policy, GDPR/CCPA disclosures, DPO contacts', lastmod: '2026-07-31', changefreq: 'monthly', priority: '0.9' },
      { title: 'Cookie Governance & Audit', path: '/privacy#collection', desc: 'Detection methodology for 1st & 3rd party cookies and tracking scripts', lastmod: '2026-07-31', changefreq: 'monthly', priority: '0.7' },
      { title: 'GDPR & CCPA Rights Portal', path: '/privacy#rights', desc: 'User rights, data subject access requests, and erasure procedures', lastmod: '2026-07-31', changefreq: 'monthly', priority: '0.8' },
    ],
  },
  {
    category: 'Support & Official Desk',
    icon: Mail,
    nodes: [
      { title: 'Contact Us & Support Desk', path: '/contact', desc: 'Official inquiry portal and direct contact to contact@privacyguard.com', lastmod: '2026-07-31', changefreq: 'weekly', priority: '0.9' },
      { title: 'Security Bug Bounty & DPO', path: '/contact', desc: 'Responsible security disclosure and DPO email desk (dpo@privacyguard.com)', lastmod: '2026-07-31', changefreq: 'monthly', priority: '0.7' },
    ],
  },
  {
    category: 'System & Index Resources',
    icon: Code,
    nodes: [
      { title: 'XML Sitemap Feed', path: '/sitemap.xml', desc: 'Machine-readable XML sitemap index for search crawlers', lastmod: '2026-07-31', changefreq: 'daily', priority: '0.6' },
      { title: 'Visual Sitemap', path: '/sitemap', desc: 'Interactive human-readable site structure map', lastmod: '2026-07-31', changefreq: 'weekly', priority: '0.6' },
    ],
  },
];

export default function SitemapPage() {
  const location = useLocation();
  const isXmlMode = location.pathname.endsWith('.xml');
  const [copied, setCopied] = useState(false);

  const baseUrl = window.location.origin || 'https://privacyguard.com';

  const xmlContent = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9
        http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">
${SITEMAP_CATEGORIES.flatMap(cat => cat.nodes)
  .map(
    n => `  <url>
    <loc>${baseUrl}${n.path}</loc>
    <lastmod>${n.lastmod}</lastmod>
    <changefreq>${n.changefreq}</changefreq>
    <priority>${n.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;

  const handleCopyXml = () => {
    navigator.clipboard.writeText(xmlContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadXml = () => {
    const blob = new Blob([xmlContent], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sitemap.xml';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="container" style={{ maxWidth: '1150px', padding: '0.75rem 1rem' }}>
      {/* Top Selector Banner */}
      <div className="glass-panel glass-body mb-4" style={{ padding: '1.75rem 1.5rem', borderRadius: '20px', background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.85), rgba(15, 23, 42, 0.95))' }}>
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div className="badge badge-info mb-3" style={{ padding: '0.4rem 0.9rem' }}>
              <MapPin size={16} style={{ marginRight: '6px' }} /> Site Navigation Index
            </div>
            <h1 style={{ fontSize: '2.8rem', fontWeight: 800, marginBottom: '0.5rem' }}>
              Platform <span className="text-gradient">Sitemap & Index</span>
            </h1>
            <p className="text-muted" style={{ fontSize: '1.1rem', maxWidth: '650px' }}>
              Explore all structural routes, legal document references, and machine-readable sitemap XML endpoints for <strong>privacyguard.com</strong>.
            </p>
          </div>

          {/* Mode Switcher Buttons */}
          <div className="flex items-center gap-3 bg-gray-800/60 p-1.5 rounded-xl border border-gray-700/50">
            <Link
              to="/sitemap"
              className={`btn ${!isXmlMode ? 'btn-primary' : 'btn-glass'}`}
              style={{ textDecoration: 'none', padding: '0.5rem 1.1rem', fontSize: '0.9rem' }}
            >
              Visual Sitemap
            </Link>
            <Link
              to="/sitemap.xml"
              className={`btn ${isXmlMode ? 'btn-primary' : 'btn-glass'}`}
              style={{ textDecoration: 'none', padding: '0.5rem 1.1rem', fontSize: '0.9rem' }}
            >
              XML Protocol
            </Link>
          </div>
        </div>
      </div>

      {isXmlMode ? (
        /* XML Mode View */
        <div className="glass-panel p-6 md:p-8" style={{ borderRadius: '24px', background: 'rgba(15, 23, 42, 0.6)' }}>
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4 pb-4 border-b border-gray-700/50">
            <div>
              <h2 className="flex items-center gap-2" style={{ fontSize: '1.4rem', fontWeight: 700 }}>
                <Code color="var(--accent-primary)" /> sitemap.xml Output
              </h2>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Valid Sitemaps.org 0.9 XML schema for search crawlers</p>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={handleCopyXml} className="btn btn-glass flex items-center gap-2" style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}>
                {copied ? <Check size={16} color="var(--accent-success)" /> : <Copy size={16} />}
                {copied ? 'Copied!' : 'Copy XML'}
              </button>
              <button onClick={handleDownloadXml} className="btn btn-primary flex items-center gap-2" style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}>
                <Download size={16} /> Download XML
              </button>
            </div>
          </div>

          <pre className="code-block-xml">
            {xmlContent}
          </pre>
        </div>
      ) : (
        /* Visual Sitemap Grid View */
        <div className="flex flex-col gap-8">
          {SITEMAP_CATEGORIES.map(({ category, icon: Icon, nodes }) => (
            <div key={category} className="glass-panel p-6" style={{ borderRadius: '20px', background: 'rgba(15, 23, 42, 0.4)' }}>
              <h3 className="flex items-center gap-3 mb-6" style={{ fontSize: '1.4rem', fontWeight: 700, borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.75rem' }}>
                <div style={{ padding: '0.5rem', background: 'rgba(59, 130, 246, 0.12)', borderRadius: '12px', color: 'var(--accent-primary)' }}>
                  <Icon size={22} />
                </div>
                {category}
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {nodes.map(node => (
                  <div key={node.title} className="sitemap-node-card glass-panel p-4 flex flex-col justify-between" style={{ background: 'rgba(30, 41, 59, 0.5)', borderRadius: '16px', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <Link to={node.path} style={{ textDecoration: 'none', color: 'var(--text-main)', fontWeight: 700, fontSize: '1.05rem' }}>
                          {node.title}
                        </Link>
                        <ExternalLink size={16} color="var(--text-muted)" />
                      </div>
                      <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.4, marginBottom: '1rem' }}>
                        {node.desc}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-gray-700/40" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      <span><strong>Path:</strong> <code>{node.path}</code></span>
                      <span className="badge badge-info" style={{ fontSize: '0.68rem', padding: '0.15rem 0.45rem' }}>P: {node.priority}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* Direct Email Banner */}
          <div className="glass-panel p-6 text-center" style={{ borderRadius: '20px', background: 'rgba(30, 41, 59, 0.4)' }}>
            <p className="text-muted" style={{ fontSize: '0.95rem' }}>
              Looking for custom API indexing or enterprise compliance endpoints? Reach out to <a href="mailto:contact@privacyguard.com" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>contact@privacyguard.com</a>.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
