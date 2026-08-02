import { useState } from 'react';
import { Mail, Shield, CheckCircle2, Send, Clock, Lock, MessageSquare, AlertCircle, FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';

export default function ContactPage() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    category: 'Privacy Policy & DPO Inquiry',
    subject: '',
    message: '',
    gdprConsent: false,
  });

  const [submitted, setSubmitted] = useState(false);
  const [ticketId, setTicketId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.email || !formData.message || !formData.gdprConsent) {
      return;
    }

    setLoading(true);
    setError('');
    try {
      const result = await api.submitContact(formData);
      setTicketId(result.ticketId);
      setLoading(false);
      setSubmitted(true);
    } catch (err) {
      setLoading(false);
      setError(err instanceof Error ? err.message : 'Unable to submit inquiry.');
    }
  };

  return (
    <div className="container" style={{ maxWidth: '1100px', padding: '0.75rem 1rem' }}>
      {/* Header Hero */}
      <div className="glass-panel glass-body mb-4 text-center" style={{ padding: '1.75rem 1.5rem 1.5rem', borderRadius: '20px', background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.85), rgba(15, 23, 42, 0.95))' }}>
        <div className="badge badge-info mb-4" style={{ padding: '0.4rem 1rem' }}>
          <Mail size={16} style={{ marginRight: '6px' }} /> Direct Communication Channel
        </div>
        <h1 style={{ fontSize: '3rem', fontWeight: 800, marginBottom: '1rem' }}>
          Contact <span className="text-gradient">PrivacyGuard AI</span>
        </h1>
        <p className="text-muted" style={{ fontSize: '1.2rem', maxWidth: '650px', margin: '0 auto 1.5rem', lineHeight: 1.6 }}>
          Have a question about privacy compliance, need DPO support, or reporting a security issue? Reach out directly to our dedicated team at <strong>contact@privacyguard.com</strong>.
        </p>

        <div className="flex flex-wrap justify-center gap-6 mt-6" style={{ fontSize: '0.95rem' }}>
          <div className="flex items-center gap-2" style={{ color: '#818cf8' }}>
            <Mail size={18} /> <strong>Email:</strong> contact@privacyguard.com
          </div>
          <div className="flex items-center gap-2" style={{ color: '#34d399' }}>
            <Clock size={18} /> <strong>Response SLA:</strong> Under 24 Hours
          </div>
          <div className="flex items-center gap-2" style={{ color: '#60a5fa' }}>
            <Shield size={18} /> <strong>Data Protection Office:</strong> Active
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Contact Channels */}
        <div className="lg:col-span-1 flex flex-col gap-4">
          <div className="glass-panel p-6" style={{ borderRadius: '20px', background: 'rgba(15, 23, 42, 0.5)' }}>
            <h3 style={{ fontSize: '1.2rem', marginBottom: '1.25rem' }} className="flex items-center gap-2">
              <Mail color="var(--accent-primary)" size={20} /> Department Desks
            </h3>

            <div className="flex flex-col gap-4" style={{ fontSize: '0.9rem' }}>
              <div className="p-3 rounded-xl border border-gray-700/50" style={{ background: 'rgba(30, 41, 59, 0.4)' }}>
                <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>General & Support</div>
                <a href="mailto:contact@privacyguard.com" style={{ color: 'var(--accent-primary)', textDecoration: 'none', fontWeight: 600 }}>
                  contact@privacyguard.com
                </a>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>Scanner queries & platform assistance</p>
              </div>

              <div className="p-3 rounded-xl border border-gray-700/50" style={{ background: 'rgba(30, 41, 59, 0.4)' }}>
                <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>Data Protection Officer</div>
                <a href="mailto:dpo@privacyguard.com" style={{ color: 'var(--accent-secondary)', textDecoration: 'none', fontWeight: 600 }}>
                  dpo@privacyguard.com
                </a>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>GDPR, CCPA & legal compliance inquiries</p>
              </div>

              <div className="p-3 rounded-xl border border-gray-700/50" style={{ background: 'rgba(30, 41, 59, 0.4)' }}>
                <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>Privacy Rights & Erasure</div>
                <a href="mailto:privacy@privacyguard.com" style={{ color: 'var(--accent-success)', textDecoration: 'none', fontWeight: 600 }}>
                  privacy@privacyguard.com
                </a>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>Data deletion & subject access requests</p>
              </div>
            </div>
          </div>

          <div className="glass-panel p-6" style={{ borderRadius: '20px', background: 'rgba(15, 23, 42, 0.5)' }}>
            <h4 className="flex items-center gap-2 mb-3" style={{ fontSize: '1rem', fontWeight: 700 }}>
              <Lock size={18} color="var(--accent-success)" /> Encrypted Communication
            </h4>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
              For sensitive vulnerability disclosures or encrypted correspondence, request our PGP Public Key by sending an email subject line <code>PGP KEY REQUEST</code> to <strong>contact@privacyguard.com</strong>.
            </p>
          </div>

          <div className="glass-panel p-6 flex flex-col gap-2" style={{ borderRadius: '20px', background: 'rgba(15, 23, 42, 0.5)' }}>
            <h4 style={{ fontSize: '1rem', fontWeight: 700 }}>Quick Links</h4>
            <Link to="/privacy" className="flex items-center gap-2 text-muted hover:text-white" style={{ textDecoration: 'none', fontSize: '0.9rem' }}>
              <FileText size={16} /> Privacy Policy Document
            </Link>
            <Link to="/sitemap" className="flex items-center gap-2 text-muted hover:text-white" style={{ textDecoration: 'none', fontSize: '0.9rem' }}>
              <MessageSquare size={16} /> Visual Sitemap
            </Link>
          </div>
        </div>

        {/* Right Column: Contact Form */}
        <div className="lg:col-span-2">
          <div className="glass-panel p-6 md:p-8" style={{ borderRadius: '24px', background: 'rgba(15, 23, 42, 0.6)' }}>
            {submitted ? (
              <div className="text-center py-8 flex flex-col items-center gap-4">
                <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(16, 185, 129, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(16, 185, 129, 0.4)' }}>
                  <CheckCircle2 size={36} color="var(--accent-success)" />
                </div>
                <h2 style={{ fontSize: '1.8rem' }}>Message Received!</h2>
                <p className="text-muted" style={{ maxWidth: '500px' }}>
                  Thank you, <strong>{formData.name}</strong>. Your inquiry has been logged under ticket reference number <code style={{ color: 'var(--accent-primary)', fontWeight: 'bold' }}>{ticketId}</code>.
                </p>
                <div className="glass-panel p-4 my-2 text-left w-full" style={{ background: 'rgba(30, 41, 59, 0.5)', borderRadius: '14px', fontSize: '0.88rem' }}>
                  <div><strong>Status:</strong> Stored for support review</div>
                  <div><strong>Category:</strong> {formData.category}</div>
                </div>
                <button
                  onClick={() => {
                    setSubmitted(false);
                    setFormData({ name: '', email: '', category: 'Privacy Policy & DPO Inquiry', subject: '', message: '', gdprConsent: false });
                  }}
                  className="btn btn-glass mt-2"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                {error && <div className="p-3 rounded-lg" style={{ color: 'var(--accent-danger)', background: 'rgba(239, 68, 68, 0.1)' }}>{error}</div>}
                <div className="flex items-center justify-between border-b border-gray-700/50 pb-3">
                  <h2 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Submit an Inquiry</h2>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>* Required fields</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' }}>
                      Your Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Jane Doe"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' }}>
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="jane@example.com"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' }}>
                      Inquiry Category *
                    </label>
                    <select
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      className="input-field"
                      style={{ background: 'rgba(30, 41, 59, 0.8)' }}
                    >
                      <option value="Privacy Policy & DPO Inquiry">Privacy Policy & DPO Inquiry</option>
                      <option value="GDPR Data Erasure Request">GDPR Data Erasure Request</option>
                      <option value="Security Vulnerability Report">Security Vulnerability Report</option>
                      <option value="API & Commercial Integration">API & Commercial Integration</option>
                      <option value="General Support">General Support</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' }}>
                      Subject / Domain
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Domain scan question for example.com"
                      value={formData.subject}
                      onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' }}>
                    Detailed Message *
                  </label>
                  <textarea
                    required
                    rows={5}
                    placeholder="Describe your inquiry, request, or issue in detail..."
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    className="input-field"
                    style={{ resize: 'vertical' }}
                  />
                </div>

                <div className="flex items-start gap-3 p-3 rounded-xl border border-gray-700/50" style={{ background: 'rgba(30, 41, 59, 0.3)' }}>
                  <input
                    type="checkbox"
                    id="gdprConsent"
                    required
                    checked={formData.gdprConsent}
                    onChange={(e) => setFormData({ ...formData, gdprConsent: e.target.checked })}
                    style={{ marginTop: '0.25rem' }}
                  />
                  <label htmlFor="gdprConsent" style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.4, cursor: 'pointer' }}>
                    I consent to PrivacyGuard AI processing my name and email address for the sole purpose of responding to this contact request, in accordance with the <Link to="/privacy" style={{ color: 'var(--accent-primary)' }}>Privacy Policy</Link>.
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={loading || !formData.name || !formData.email || !formData.message || !formData.gdprConsent}
                  className="btn btn-primary flex items-center justify-center gap-2"
                  style={{ padding: '0.85rem', fontSize: '1rem', marginTop: '0.5rem' }}
                >
                  {loading ? (
                    <>
                      <div className="animate-spin" style={{ width: '18px', height: '18px', border: '2px solid white', borderTopColor: 'transparent', borderRadius: '50%' }} />
                      Sending Message...
                    </>
                  ) : (
                    <>
                      <Send size={18} /> Send Message to contact@privacyguard.com
                    </>
                  )}
                </button>

                <div className="flex items-center justify-center gap-2 text-center text-muted" style={{ fontSize: '0.78rem' }}>
                  <AlertCircle size={14} /> Messages are sent directly to privacyguard.com support queue.
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
