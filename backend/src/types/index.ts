export interface ExtractedContent {
  title: string;
  headings: string[];
  paragraphs: string[];
  lists: string[][];
  tables: string[][];
  textContent: string;
  wordCount: number;
}

export interface DiscoveredPage {
  url: string;
  title?: string;
  pageType?: string;
  priority: number;
  source: string;
}

export interface CookieData {
  name: string;
  domain?: string;
  path?: string;
  expires?: string;
  secure: boolean;
  httpOnly: boolean;
  sameSite?: string;
  isThirdParty: boolean;
  category: string;
  provider?: string;
}

export interface TrackerData {
  name: string;
  domain: string;
  type: string;
  risk?: string;
  evidence?: string;
}

export interface TechnologyData {
  name: string;
  category: string;
  version?: string;
  confidence: number;
}

export interface SecurityHeaderData {
  name: string;
  value: string | null;
  present: boolean;
  recommendation?: string;
}

export interface SslInfo {
  valid: boolean;
  issuer?: string;
  validFrom?: string;
  validTo?: string;
  daysUntilExpiry?: number;
}

export interface NetworkRequest {
  url: string;
  domain: string;
  resourceType: string;
}

export interface ScanProgress {
  scanId: string;
  status: string;
  progress: number;
  message: string;
}

export interface RiskScores {
  privacyTransparency: number;
  cookieCompliance: number;
  security: number;
  thirdPartyRisk: number;
  dataRetention: number;
  dataCollection: number;
  internationalTransfer: number;
  userRights: number;
}

export interface LLMFinding {
  category: string;
  severity: string;
  title: string;
  evidence: string;
  recommendation: string;
}

export interface PolicySection {
  status: 'disclosed' | 'explicitly_denied' | 'silent';
  details: string[];
  evidence_quotes: string[];
}

export interface StructuredData {
  data_collected: PolicySection;
  purpose: PolicySection;
  third_party_sharing: PolicySection;
  user_rights: PolicySection;
  retention: PolicySection;
  security: PolicySection;
  risks: PolicySection;
}

/** Wilson et al. (2016) OPP-115 data-practice taxonomy. */
export type Opp115Category =
  | 'first_party_collection_use'
  | 'third_party_sharing_collection'
  | 'user_choice_control'
  | 'user_access_edit_deletion'
  | 'data_retention'
  | 'data_security'
  | 'international_specific_audiences'
  | 'other'
  | 'policy_change'
  | 'do_not_track';

export type Opp115StructuredData = Record<Opp115Category, PolicySection>;

export interface CategoryApplicability {
  applicable: boolean;
  reason: string;
}

export type RiskCategoryApplicability = Record<keyof RiskScores, CategoryApplicability>;

export interface LLMAnalysisResult {
  overallRisk: string;
  scores: RiskScores;
  findings: LLMFinding[];
  summary: string;
  structuredData?: StructuredData;
  categoryApplicability?: RiskCategoryApplicability;
  cookieExplanations?: Record<string, { description: string; confidence: number }>;
  analysisMode?: 'llm' | 'rule_based';
}

export interface EvidenceBasis {
  advertisingTrackers: number;
  analyticsTrackers: number;
  thirdPartyCookies: number;
  firstPartyCookies: number;
  maxCookieLifetimeDays: number;
  missingSecurityHeaders: string[];
  sensitiveDataTermsFound: number;
  piiTermsFound: number;
  userRightsFound: number;
  securityStrongTermsFound: number;
  vaguePurposeTermsFound: number;
  silentSections: string[];
  policyPagesAnalyzed: string[];
  retentionPeriodsFound: string[];
  hasPrivacyPolicy: boolean;
  hasCookiePolicy: boolean;
  policyWordCount: number;
}


export interface ScanJobData {
  scanId: string;
  url: string;
  websiteId: string;
}

export const PRIORITY_PAGE_PATTERNS: Array<{ pattern: RegExp; type: string; priority: number }> = [
  { pattern: /privacy[- ]?policy|privacy[- ]?notice|datenschutz/i, type: 'privacy_policy', priority: 100 },
  // Do not match a bare "cookies" token: product URLs (for example, a page
  // selling cookies) are otherwise incorrectly treated as cookie policies.
  { pattern: /cookies?[-_ ]?(policy|notice)/i, type: 'cookie_policy', priority: 95 },
  { pattern: /terms[- ]?(of[- ]?(service|use|conditions)|and[- ]?conditions)|tos|nutzungsbedingungen/i, type: 'terms_of_service', priority: 90 },
  { pattern: /data[- ]?processing|dpa|gdpr/i, type: 'data_processing', priority: 85 },
  { pattern: /ccpa|california[- ]?privacy/i, type: 'ccpa_policy', priority: 85 },
  { pattern: /security[- ]?policy|information[- ]?security/i, type: 'security_policy', priority: 80 },
  { pattern: /trust[- ]?center|trust[- ]?hub/i, type: 'trust_center', priority: 80 },
  { pattern: /ai[- ]?policy|responsible[- ]?ai|artificial[- ]?intelligence/i, type: 'ai_policy', priority: 75 },
  { pattern: /sub[- ]?processor|vendor[- ]?list|third[- ]?party/i, type: 'subprocessors', priority: 70 },
  { pattern: /data[- ]?retention/i, type: 'data_retention', priority: 70 },
  { pattern: /children|child[- ]?privacy|coppa/i, type: 'children_privacy', priority: 65 },
  { pattern: /legal|compliance|regulatory/i, type: 'legal', priority: 50 },
];

export const IGNORE_PAGE_PATTERNS: RegExp[] = [
  /\/blog(\/|$)/i,
  /\/news(\/|$)/i,
  /\/press(\/|$)/i,
  /\/careers(\/|$)/i,
  /\/jobs(\/|$)/i,
  /\/pricing(\/|$)/i,
  /\/features(\/|$)/i,
  /\/product(\/|$)/i,
  /\/solutions(\/|$)/i,
  /\/case[- ]?stud/i,
  /\/resources(\/|$)/i,
  /\/events(\/|$)/i,
  /\/webinar/i,
  /\.(jpg|jpeg|png|gif|svg|webp|pdf|zip|mp4|mp3|css|js)$/i,
];

export const COMMON_SITEMAP_PATHS = [
  '/sitemap.xml',
  '/sitemap_index.xml',
  '/sitemap-index.xml',
  '/sitemap/sitemap.xml',
  '/sitemap_index.xml.gz',
  '/sitemap.xml.gz',
  '/sitemap',
];

export const TRACKER_SIGNATURES: Record<string, { name: string; type: string; risk: string }> = {
  'google-analytics.com': { name: 'Google Analytics', type: 'analytics', risk: 'Analytics tracking detected' },
  'googletagmanager.com': { name: 'Google Tag Manager', type: 'analytics', risk: 'Tag management / analytics detected' },
  'facebook.net': { name: 'Meta Pixel', type: 'advertising', risk: 'Facebook/Meta advertising tracker detected' },
  'connect.facebook.net': { name: 'Meta Pixel', type: 'advertising', risk: 'Facebook/Meta advertising tracker detected' },
  'analytics.tiktok.com': { name: 'TikTok Pixel', type: 'advertising', risk: 'TikTok advertising tracker detected' },
  'snap.licdn.com': { name: 'LinkedIn Insight', type: 'advertising', risk: 'LinkedIn advertising tracker detected' },
  'static.hotjar.com': { name: 'Hotjar', type: 'analytics', risk: 'Session recording / heatmap detected' },
  'script.hotjar.com': { name: 'Hotjar', type: 'analytics', risk: 'Session recording / heatmap detected' },
  'clarity.ms': { name: 'Microsoft Clarity', type: 'analytics', risk: 'Microsoft Clarity session recording detected' },
  'cdn.mxpnl.com': { name: 'Mixpanel', type: 'analytics', risk: 'Mixpanel analytics detected' },
  'api.amplitude.com': { name: 'Amplitude', type: 'analytics', risk: 'Amplitude analytics detected' },
  'cdn.segment.com': { name: 'Segment', type: 'analytics', risk: 'Segment customer data platform detected' },
  'doubleclick.net': { name: 'Google DoubleClick', type: 'advertising', risk: 'Google advertising tracker detected' },
  'googlesyndication.com': { name: 'Google AdSense', type: 'advertising', risk: 'Google advertising detected' },
  'adservice.google.com': { name: 'Google Ads', type: 'advertising', risk: 'Google advertising detected' },
  'twitter.com/i/adsct': { name: 'Twitter/X Pixel', type: 'advertising', risk: 'Twitter/X advertising tracker detected' },
  'bat.bing.com': { name: 'Microsoft Bing Ads', type: 'advertising', risk: 'Bing advertising tracker detected' },
  'pinterest.com/v3': { name: 'Pinterest Pixel', type: 'advertising', risk: 'Pinterest advertising tracker detected' },
  'fullstory.com': { name: 'FullStory', type: 'analytics', risk: 'FullStory session recording detected' },
  'heap.io': { name: 'Heap Analytics', type: 'analytics', risk: 'Heap analytics detected' },
  'intercom.io': { name: 'Intercom', type: 'functional', risk: 'Intercom chat/support widget detected' },
  'hubspot.com': { name: 'HubSpot', type: 'marketing', risk: 'HubSpot marketing tracker detected' },
  'optimizely.com': { name: 'Optimizely', type: 'analytics', risk: 'A/B testing platform detected' },
};

export const TECHNOLOGY_SIGNATURES: Array<{ pattern: RegExp; name: string; category: string }> = [
  { pattern: /react/i, name: 'React', category: 'frontend' },
  { pattern: /next\.js|__NEXT_DATA__/i, name: 'Next.js', category: 'frontend' },
  { pattern: /vue\.js|__VUE__/i, name: 'Vue.js', category: 'frontend' },
  { pattern: /angular/i, name: 'Angular', category: 'frontend' },
  { pattern: /wordpress|wp-content/i, name: 'WordPress', category: 'cms' },
  { pattern: /shopify/i, name: 'Shopify', category: 'ecommerce' },
  { pattern: /wix\.com/i, name: 'Wix', category: 'cms' },
  { pattern: /squarespace/i, name: 'Squarespace', category: 'cms' },
  { pattern: /cloudflare/i, name: 'Cloudflare', category: 'cloud' },
  { pattern: /amazonaws\.com|aws/i, name: 'AWS', category: 'cloud' },
  { pattern: /azure\.com|windows\.net/i, name: 'Azure', category: 'cloud' },
  { pattern: /googleapis\.com|gstatic\.com/i, name: 'Google Cloud', category: 'cloud' },
  { pattern: /firebase/i, name: 'Firebase', category: 'cloud' },
  { pattern: /supabase/i, name: 'Supabase', category: 'cloud' },
  { pattern: /vercel/i, name: 'Vercel', category: 'cloud' },
  { pattern: /netlify/i, name: 'Netlify', category: 'cloud' },
  { pattern: /stripe/i, name: 'Stripe', category: 'payment' },
  { pattern: /paypal/i, name: 'PayPal', category: 'payment' },
  { pattern: /laravel/i, name: 'Laravel', category: 'backend' },
  { pattern: /django/i, name: 'Django', category: 'backend' },
  { pattern: /express|node\.js/i, name: 'Node.js', category: 'backend' },
  { pattern: /asp\.net/i, name: 'ASP.NET', category: 'backend' },
  { pattern: /bootstrap/i, name: 'Bootstrap', category: 'frontend' },
  { pattern: /tailwind/i, name: 'Tailwind CSS', category: 'frontend' },
  { pattern: /jquery/i, name: 'jQuery', category: 'frontend' },
];

export const SECURITY_HEADERS = [
  'content-security-policy',
  'strict-transport-security',
  'x-frame-options',
  'x-content-type-options',
  'referrer-policy',
  'permissions-policy',
  'x-xss-protection',
  'cross-origin-opener-policy',
  'cross-origin-resource-policy',
];

export const COOKIE_CLASSIFICATIONS: Record<string, { category: string; provider?: string }> = {
  _ga: { category: 'analytics', provider: 'Google Analytics' },
  _gid: { category: 'analytics', provider: 'Google Analytics' },
  _gat: { category: 'analytics', provider: 'Google Analytics' },
  _fbp: { category: 'advertising', provider: 'Meta Pixel' },
  _fbc: { category: 'advertising', provider: 'Meta Pixel' },
  _gcl_au: { category: 'advertising', provider: 'Google Ads' },
  _hjid: { category: 'analytics', provider: 'Hotjar' },
  _hjSession: { category: 'analytics', provider: 'Hotjar' },
  _clck: { category: 'analytics', provider: 'Microsoft Clarity' },
  _clsk: { category: 'analytics', provider: 'Microsoft Clarity' },
  mp_: { category: 'analytics', provider: 'Mixpanel' },
  amplitude: { category: 'analytics', provider: 'Amplitude' },
  intercom: { category: 'functional', provider: 'Intercom' },
  hubspotutk: { category: 'marketing', provider: 'HubSpot' },
  __stripe: { category: 'functional', provider: 'Stripe' },
  sessionid: { category: 'authentication' },
  csrftoken: { category: 'essential' },
  PHPSESSID: { category: 'authentication' },
  JSESSIONID: { category: 'authentication' },
  'connect.sid': { category: 'authentication' },
};
