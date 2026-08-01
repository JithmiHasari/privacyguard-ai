export interface KnowledgeBaseEntry {
  id: string;
  category: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  risk_score: number;
  tags: string[];
  text: string;
}

export const KNOWLEDGE_BASE: KnowledgeBaseEntry[] = [
  // ── DATA COLLECTED ───────────────────────────────────────────────────────
  {
    id: 'dc_biometric',
    category: 'data_collected',
    severity: 'HIGH',
    risk_score: 90,
    tags: ['biometric', 'sensitive', 'GDPR-Art9', 'CCPA'],
    text: 'Collection of biometric data (fingerprints, facial recognition, voiceprints, retina scans) is classified as sensitive personal data under GDPR Article 9 and requires explicit consent. Under CCPA, biometric data is a category of sensitive personal information with heightened opt-out rights. Breach of biometric data is irreversible — unlike passwords, biometrics cannot be changed.',
  },
  {
    id: 'dc_location_precise',
    category: 'data_collected',
    severity: 'HIGH',
    risk_score: 80,
    tags: ['location', 'precise', 'tracking', 'CCPA'],
    text: 'Collection of precise geolocation data (GPS coordinates, real-time location) enables tracking of physical movements and daily routines. CCPA treats precise geolocation as sensitive personal information. This data can reveal home address, workplace, religious attendance, medical visits, and political activity — enabling profiling and discrimination. FTC guidance highlights location data as a top privacy risk due to its aggregation with other data sources.',
  },
  {
    id: 'dc_health_medical',
    category: 'data_collected',
    severity: 'HIGH',
    risk_score: 90,
    tags: ['health', 'medical', 'GDPR-Art9', 'HIPAA', 'sensitive'],
    text: 'Health and medical data is among the most sensitive categories under GDPR Article 9 and subject to HIPAA in healthcare contexts. Collection without explicit consent or a specific legal basis is prohibited under GDPR. Exposure of medical data can lead to insurance discrimination, employment consequences, and severe personal harm. The FTC has taken enforcement action against apps that secretly share health data with advertisers.',
  },
  {
    id: 'dc_financial_data',
    category: 'data_collected',
    severity: 'HIGH',
    risk_score: 85,
    tags: ['financial', 'payment', 'PCI-DSS', 'sensitive'],
    text: 'Collection of financial data including bank account details, credit card numbers, transaction history, and credit scores carries high risk. PCI-DSS compliance is required for payment card data. Financial data exposure can cause direct monetary harm and identity theft. CCPA classifies financial information as a protected category. GDPR requires a legal basis for processing financial data and mandates breach notification within 72 hours.',
  },
  {
    id: 'dc_children_data',
    category: 'data_collected',
    severity: 'HIGH',
    risk_score: 95,
    tags: ['children', 'COPPA', 'GDPR-Art8', 'minors'],
    text: "Collection of data from children under 13 (US: COPPA) or under 16 (GDPR) requires verifiable parental consent. COPPA violations carry fines up to $51,744 per violation. GDPR Article 8 requires age verification mechanisms. Collection of children's data for advertising purposes is prohibited under most frameworks. The FTC has fined major platforms hundreds of millions for COPPA violations.",
  },
  {
    id: 'dc_device_fingerprinting',
    category: 'data_collected',
    severity: 'MEDIUM',
    risk_score: 65,
    tags: ['fingerprinting', 'tracking', 'device', 'cookies'],
    text: "Device fingerprinting (collecting device ID, browser type, screen resolution, installed fonts, canvas fingerprint) creates a persistent tracking identifier that survives cookie deletion. Unlike cookies, fingerprinting cannot be easily opt-out of. The GDPR's ePrivacy Directive (Cookie Law) requires consent for fingerprinting. The FTC has flagged fingerprinting as a deceptive practice when undisclosed. Safari's ITP and Firefox's ETP actively block fingerprinting scripts.",
  },
  {
    id: 'dc_behavioural_profiling',
    category: 'data_collected',
    severity: 'MEDIUM',
    risk_score: 70,
    tags: ['profiling', 'behavioural', 'GDPR-Art22', 'automated-decision'],
    text: 'Behavioural profiling — building models of user interests, habits, and predicted actions from clickstream, purchase history, and engagement data — triggers GDPR Article 22 rights against automated decision-making. Profiling can be used for price discrimination, employment screening, and credit scoring. CCPA grants opt-out rights for sale of behavioural profiles. ICO guidance requires a Data Protection Impact Assessment (DPIA) for large-scale profiling.',
  },
  {
    id: 'dc_social_graph',
    category: 'data_collected',
    severity: 'MEDIUM',
    risk_score: 60,
    tags: ['social', 'contacts', 'graph', 'network'],
    text: 'Collection of social graph data (contact lists, friend connections, communication patterns) exposes third-party individuals who have not consented to data collection. This practice was central to the Cambridge Analytica scandal. GDPR requires a separate legal basis to process third-party contact data. The FTC has challenged the use of contact upload data for advertising without adequate disclosure.',
  },

  // ── THIRD-PARTY SHARING ──────────────────────────────────────────────────
  {
    id: 'tp_data_brokers',
    category: 'third_party_sharing',
    severity: 'HIGH',
    risk_score: 85,
    tags: ['data-broker', 'sale', 'CCPA', 'sharing'],
    text: "Sharing data with data brokers or data marketplaces enables the aggregation of personal information across hundreds of sources to build detailed consumer profiles. CCPA grants California residents the right to opt out of the 'sale' of personal information, which includes data broker sharing. Data broker ecosystems have been linked to stalking, discrimination, and manipulation. The FTC has called for comprehensive data broker regulation.",
  },
  {
    id: 'tp_advertising_networks',
    category: 'third_party_sharing',
    severity: 'HIGH',
    risk_score: 75,
    tags: ['advertising', 'ad-network', 'targeting', 'RTB'],
    text: 'Sharing personal data with advertising networks and demand-side platforms exposes user data to hundreds of companies through real-time bidding (RTB). RTB broadcasts personal data (location, browsing history, inferred interests) to thousands of companies in milliseconds with minimal security controls. GDPR requires a valid legal basis (typically consent) for behavioural advertising. The IAB TCF consent framework has been found non-compliant by the Belgian DPA.',
  },
  {
    id: 'tp_law_enforcement',
    category: 'third_party_sharing',
    severity: 'MEDIUM',
    risk_score: 55,
    tags: ['law-enforcement', 'government', 'legal-process', 'surveillance'],
    text: 'Sharing data with law enforcement or government agencies on request without notifying users creates surveillance risks. Policies that allow broad discretionary disclosure — beyond legally required court orders — are considered high risk. GDPR Article 23 limits derogations for law enforcement purposes. Transparency reports and warrant canaries are considered best practice. Policies that allow proactive sharing with authorities (beyond legal compulsion) are a significant red flag.',
  },
  {
    id: 'tp_no_restriction_on_transfer',
    category: 'third_party_sharing',
    severity: 'HIGH',
    risk_score: 80,
    tags: ['unrestricted', 'sharing', 'transfer', 'downstream'],
    text: "Privacy policies that permit sharing data with 'affiliates', 'partners', or 'third parties' without listing specific recipients or restricting downstream use create unlimited data flow risk. Once shared without contractual restrictions, data can be resold, repurposed, or exposed in breaches at partner organisations. GDPR requires Data Processing Agreements (DPAs) with all processors. The FTC's unfairness doctrine prohibits sharing that causes substantial harm consumers cannot reasonably avoid.",
  },
  {
    id: 'tp_cross_border_transfer',
    category: 'third_party_sharing',
    severity: 'MEDIUM',
    risk_score: 60,
    tags: ['cross-border', 'international', 'transfer', 'GDPR-Ch5', 'SCCs'],
    text: 'Transfer of personal data to countries outside the EU/EEA without an adequacy decision or appropriate safeguards (Standard Contractual Clauses, Binding Corporate Rules) violates GDPR Chapter 5. Following Schrems II (2020), EU-US data transfers require case-by-case assessment. Countries without adequate data protection laws expose user data to government surveillance and weak enforcement. The EU-US Data Privacy Framework (2023) partially addresses this but remains subject to legal challenge.',
  },

  // ── RETENTION ────────────────────────────────────────────────────────────
  {
    id: 'ret_indefinite',
    category: 'retention',
    severity: 'HIGH',
    risk_score: 80,
    tags: ['indefinite', 'retention', 'storage', 'GDPR-Art5'],
    text: "Indefinite data retention violates GDPR Article 5(1)(e) storage limitation principle, which requires data be kept 'no longer than necessary'. Policies that retain data 'as long as the account is active' combined with no account deletion mechanism create de facto indefinite retention. Extended retention increases breach risk exposure and the scope of harm if data is compromised. The ICO and CNIL have fined organisations for excessive retention periods.",
  },
  {
    id: 'ret_post_deletion',
    category: 'retention',
    severity: 'HIGH',
    risk_score: 75,
    tags: ['deletion', 'backup', 'retention', 'right-to-erasure'],
    text: "Retaining data in backups, logs, or derived datasets after user deletion requests undermines GDPR Article 17 right to erasure ('right to be forgotten'). Policies that exclude backup copies from deletion obligations create a loophole where deleted data persists indefinitely. Derived data (analytics, aggregates built from personal data) may also fall within deletion scope depending on re-identifiability. CCPA similarly requires deletion of personal information from service providers on request.",
  },
  {
    id: 'ret_no_schedule',
    category: 'retention',
    severity: 'MEDIUM',
    risk_score: 50,
    tags: ['retention', 'schedule', 'vague', 'transparency'],
    text: "Privacy policies that do not specify data retention periods are considered non-transparent under GDPR Article 13(2)(a), which requires disclosure of retention periods or the criteria used to determine them. Vague retention language ('as needed', 'for business purposes') does not satisfy this requirement. ICO guidance states organisations must be able to justify each retention period with a documented legal basis.",
  },

  // ── USER RIGHTS ──────────────────────────────────────────────────────────
  {
    id: 'ur_no_deletion_right',
    category: 'user_rights',
    severity: 'HIGH',
    risk_score: 75,
    tags: ['deletion', 'erasure', 'GDPR-Art17', 'CCPA', 'rights'],
    text: 'Failure to provide a data deletion mechanism violates GDPR Article 17 (right to erasure) and CCPA Section 1798.105. Under GDPR, controllers must respond to deletion requests within one month. Under CCPA, businesses must comply within 45 days. Policies that make deletion requests burdensome (requiring written letters, providing no online mechanism) are considered non-compliant by supervisory authorities. Dark patterns that obstruct deletion are subject to FTC enforcement.',
  },
  {
    id: 'ur_no_access_right',
    category: 'user_rights',
    severity: 'MEDIUM',
    risk_score: 55,
    tags: ['access', 'portability', 'GDPR-Art15', 'CCPA', 'rights'],
    text: 'GDPR Article 15 grants individuals the right to access their personal data and understand how it is processed. CCPA Section 1798.100 grants the right to know what personal information is collected, used, and disclosed. Failure to provide a Subject Access Request (SAR) mechanism, or responses that are incomplete or delayed beyond legal deadlines, constitutes a violation. GDPR also grants data portability rights (Article 20) for data processed by consent or contract.',
  },
  {
    id: 'ur_no_opt_out_ads',
    category: 'user_rights',
    severity: 'HIGH',
    risk_score: 70,
    tags: ['opt-out', 'advertising', 'consent', 'CCPA', 'GDPR'],
    text: "Absence of opt-out mechanisms for behavioural advertising violates GDPR (which requires opt-in consent for non-essential tracking) and CCPA (which requires a 'Do Not Sell or Share My Personal Information' link for California residents). Dark patterns that make opt-out difficult — buried settings, confusing toggles, pre-ticked boxes — are targeted by the FTC and EU supervisory authorities. The Global Privacy Control (GPC) browser signal must be honoured under CCPA.",
  },

  // ── SECURITY ─────────────────────────────────────────────────────────────
  {
    id: 'sec_no_encryption',
    category: 'security',
    severity: 'HIGH',
    risk_score: 80,
    tags: ['encryption', 'security', 'breach', 'data-at-rest'],
    text: "Policies that do not mention encryption of personal data at rest or in transit indicate a potential security gap. GDPR Article 32 requires 'appropriate technical measures' including encryption where appropriate. Failure to encrypt data that is subsequently breached is treated as an aggravating factor by supervisory authorities when calculating fines. The EDPB recommends encryption of all personal data at rest as a baseline security measure.",
  },
  {
    id: 'sec_breach_notification',
    category: 'security',
    severity: 'MEDIUM',
    risk_score: 50,
    tags: ['breach', 'notification', 'GDPR-Art33', 'transparency'],
    text: "GDPR Article 33 requires notification of personal data breaches to the supervisory authority within 72 hours of discovery. Article 34 requires notification to affected individuals when the breach is 'likely to result in a high risk'. Policies that do not describe breach notification procedures or commit to timely notification may indicate non-compliance. The US has state-level breach notification laws in all 50 states with varying timelines.",
  },
  {
    id: 'sec_weak_access_control',
    category: 'security',
    severity: 'MEDIUM',
    risk_score: 60,
    tags: ['access-control', 'employees', 'need-to-know', 'security'],
    text: 'Policies that grant broad internal access to personal data — without mentioning role-based access control, need-to-know principles, or employee training — present insider threat and data leakage risks. GDPR Article 32 requires measures to ensure ongoing confidentiality. The ICO\'s accountability framework requires documented access control policies. Employee misuse of personal data is one of the most common causes of reportable data breaches.',
  },

  // ── GENERAL / CROSS-CUTTING RISKS ────────────────────────────────────────
  {
    id: 'risk_purpose_creep',
    category: 'risks',
    severity: 'HIGH',
    risk_score: 75,
    tags: ['purpose-limitation', 'GDPR-Art5', 'secondary-use'],
    text: "Purpose creep — using data collected for one purpose to serve a different, incompatible purpose — violates GDPR Article 5(1)(b) purpose limitation principle. Broad, vague purpose statements ('improve our services', 'business purposes') are used to legitimise secondary uses that users did not anticipate. The EDPB's compatibility test assesses whether secondary use is compatible with original collection purpose. FTC Section 5 prohibits retroactive changes to data use that harm users.",
  },
  {
    id: 'risk_policy_change_unilateral',
    category: 'risks',
    severity: 'MEDIUM',
    risk_score: 60,
    tags: ['policy-change', 'unilateral', 'notice', 'consent'],
    text: 'Policies that reserve the right to change privacy terms unilaterally — with only a notice posted on the website or via email — without requiring renewed consent for material changes create risk of retroactive data use expansion. GDPR requires fresh consent if the basis for processing changes materially. FTC enforcement history (e.g. Facebook 2012 consent decree) shows retroactive policy changes as a key enforcement trigger. Best practice requires users to affirmatively accept material changes.',
  },
  {
    id: 'risk_dark_patterns',
    category: 'risks',
    severity: 'HIGH',
    risk_score: 80,
    tags: ['dark-patterns', 'consent', 'deception', 'FTC', 'EDPB'],
    text: "Dark patterns in consent flows — pre-ticked boxes, confusing double negatives, asymmetric button design (bright 'Accept All' vs. grey 'Manage Settings'), forced consent walls — undermine valid consent under GDPR. The EDPB's 2022 guidelines on dark patterns classify these as deceptive, intrusive, or overloading patterns. The FTC's 2022 enforcement policy statement targets dark patterns as unfair or deceptive trade practices. Consent obtained via dark patterns is legally invalid under GDPR.",
  },
  {
    id: 'risk_aggregation',
    category: 'risks',
    severity: 'MEDIUM',
    risk_score: 65,
    tags: ['aggregation', 're-identification', 'anonymisation', 'singling-out'],
    text: "The aggregation problem: individually innocuous data points (name, employer, neighbourhood, physical description) become identifying when combined. Data claimed to be 'anonymised' or 'aggregated' can often be re-identified using auxiliary datasets. The EDPB's anonymisation guidance states that true anonymisation must be robust against singling out, linkability, and inference attacks. Research has shown that 87% of Americans can be uniquely identified from just ZIP code, birth date, and sex.",
  },
  {
    id: 'risk_ai_inference',
    category: 'risks',
    severity: 'HIGH',
    risk_score: 75,
    tags: ['AI', 'inference', 'profiling', 'GDPR-Art22', 'sensitive'],
    text: 'AI and machine learning models trained on personal data can infer sensitive attributes not explicitly provided — political views, sexual orientation, mental health status, pregnancy — from seemingly innocuous data (purchase history, app usage, location). GDPR Article 22 grants rights against decisions based solely on automated processing with legal or significant effects. Inferred sensitive data triggers the same protections as explicitly collected sensitive data under GDPR Article 9. FTC workshops have flagged AI inference as a major emerging privacy threat.',
  },
];
