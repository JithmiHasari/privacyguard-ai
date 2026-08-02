import { describe, it, expect } from 'vitest';
import {
  chunkPolicyContents,
  enforceChunkEvidenceContract,
  mergeCategory,
} from '../src/services/llm/policyExtractor.js';
import type { ExtractedContent, PolicySection } from '../src/types/index.js';

function makeContent(paragraphs: string[]): ExtractedContent {
  return {
    title: 'Privacy Policy',
    headings: ['Information We Collect'],
    paragraphs,
    lists: [],
    tables: [],
    textContent: paragraphs.join(' '),
    wordCount: paragraphs.join(' ').split(/\s+/).length,
  };
}

describe('chunkPolicyContents', () => {
  it('returns a single chunk for short policy text', () => {
    const content = makeContent(['We collect your name and email address.']);
    const chunks = chunkPolicyContents([{ type: 'privacy_policy', url: 'https://x.com/privacy', content }]);
    expect(chunks.length).toBe(1);
    expect(chunks[0].text).toContain('name and email address');
  });

  it('splits long policy text into multiple overlapping chunks', () => {
    // ~3000 words, well beyond the 900-word chunk size
    const longParagraph = Array.from({ length: 3000 }, (_, i) => `word${i}`).join(' ');
    const content = makeContent([longParagraph]);
    const chunks = chunkPolicyContents([{ type: 'privacy_policy', url: 'https://x.com/privacy', content }]);

    expect(chunks.length).toBeGreaterThan(1);
    // Consecutive chunks should overlap: the tail of chunk 0 should reappear
    // near the head of chunk 1.
    const chunk0Words = chunks[0].text.split(' ');
    const chunk1Words = chunks[1].text.split(' ');
    const overlapCandidate = chunk0Words[chunk0Words.length - 1];
    expect(chunk1Words.slice(0, 130)).toContain(overlapCandidate);
  });

  it('produces zero chunks for truly empty policy content', () => {
    const content: ExtractedContent = {
      title: '',
      headings: [],
      paragraphs: [],
      lists: [],
      tables: [],
      textContent: '',
      wordCount: 0,
    };
    const chunks = chunkPolicyContents([{ type: 'privacy_policy', url: 'https://x.com/privacy', content }]);
    expect(chunks.length).toBe(0);
  });

  it('caps total chunks at the per-scan safety limit for very large documents', () => {
    const longParagraph = Array.from({ length: 20000 }, (_, i) => `word${i}`).join(' ');
    const content = makeContent([longParagraph]);
    const chunks = chunkPolicyContents([{ type: 'privacy_policy', url: 'https://x.com/privacy', content }]);
    expect(chunks.length).toBeLessThanOrEqual(12);
  });

  it('keeps the privacy policy page fully and drops a lower-priority terms page when the cap is tight', () => {
    // ~9 chunks worth of privacy policy text, ~9 chunks worth of terms text — 18 total, cap is 12.
    const bigParagraph = (label: string) =>
      Array.from({ length: 7000 }, (_, i) => `${label}${i}`).join(' ');

    const privacyContent = makeContent([bigParagraph('priv')]);
    const termsContent = makeContent([bigParagraph('term')]);

    const chunks = chunkPolicyContents([
      { type: 'terms_of_service', url: 'https://x.com/terms', content: termsContent },
      { type: 'privacy_policy', url: 'https://x.com/privacy', content: privacyContent },
    ]);

    expect(chunks.length).toBeLessThanOrEqual(12);
    // Privacy policy chunks should dominate the selection since they're higher priority.
    const privacyChunks = chunks.filter((c) => c.url === 'https://x.com/privacy');
    const termsChunks = chunks.filter((c) => c.url === 'https://x.com/terms');
    expect(privacyChunks.length).toBeGreaterThan(termsChunks.length);
  });

  it('samples an oversized single page evenly so both the start and end of the document are represented', () => {
    // A single very large privacy policy page that alone exceeds the cap.
    const words = Array.from({ length: 20000 }, (_, i) => `word${i}`);
    words[0] = 'STARTMARKER';
    words[words.length - 1] = 'ENDMARKER';
    const content = makeContent([words.join(' ')]);

    const chunks = chunkPolicyContents([{ type: 'privacy_policy', url: 'https://x.com/privacy', content }]);

    expect(chunks.length).toBeLessThanOrEqual(12);
    expect(chunks.some((c) => c.text.includes('STARTMARKER'))).toBe(true);
    expect(chunks.some((c) => c.text.includes('ENDMARKER'))).toBe(true);
  });
});

describe('enforceChunkEvidenceContract', () => {
  const baseSection = (): PolicySection => ({ status: 'silent', details: [], evidence_quotes: [] });

  function extraction(overrides: Partial<Record<string, PolicySection>> = {}) {
    return {
      data_collected: baseSection(),
      purpose: baseSection(),
      third_party_sharing: baseSection(),
      user_rights: baseSection(),
      retention: baseSection(),
      security: baseSection(),
      risks: baseSection(),
      ...overrides,
    } as any;
  }

  it('keeps a disclosed section whose quote genuinely appears in the chunk', () => {
    const chunkText = 'We collect your name, email address, and IP address when you sign up.';
    const result = enforceChunkEvidenceContract(
      extraction({
        data_collected: {
          status: 'disclosed',
          details: ['name', 'email'],
          evidence_quotes: ['We collect your name, email address, and IP address when you sign up.'],
        },
      }),
      chunkText
    );
    expect(result.data_collected.status).toBe('disclosed');
  });

  it('demotes a disclosed section to silent when the quote is hallucinated', () => {
    const chunkText = 'This page describes how we use cookies for analytics purposes only.';
    const result = enforceChunkEvidenceContract(
      extraction({
        data_collected: {
          status: 'disclosed',
          details: ['biometric data'],
          evidence_quotes: ['We collect your fingerprints and retina scans.'], // not in chunkText at all
        },
      }),
      chunkText
    );
    expect(result.data_collected.status).toBe('silent');
    expect(result.data_collected.details).toEqual([]);
    expect(result.data_collected.evidence_quotes).toEqual([]);
  });

  it('leaves silent sections untouched regardless of chunk content', () => {
    const result = enforceChunkEvidenceContract(extraction(), 'Some unrelated chunk text.');
    expect(result.purpose.status).toBe('silent');
  });
});

describe('mergeCategory', () => {
  it('returns silent when no chunk found anything', () => {
    const merged = mergeCategory([
      { status: 'silent', details: [], evidence_quotes: [] },
      { status: 'silent', details: [], evidence_quotes: [] },
    ]);
    expect(merged.status).toBe('silent');
  });

  it('prefers disclosed over silent chunks and dedupes details/evidence', () => {
    const merged = mergeCategory([
      { status: 'silent', details: [], evidence_quotes: [] },
      {
        status: 'disclosed',
        details: ['email', 'name', 'email'],
        evidence_quotes: ['We collect your email and name.'],
      },
    ]);
    expect(merged.status).toBe('disclosed');
    expect(merged.details).toEqual(['email', 'name']);
    expect(merged.evidence_quotes).toEqual(['We collect your email and name.']);
  });

  it('returns explicitly_denied only when every non-silent chunk denies and none disclose', () => {
    const merged = mergeCategory([
      { status: 'silent', details: [], evidence_quotes: [] },
      {
        status: 'explicitly_denied',
        details: [],
        evidence_quotes: ['We do not sell your personal data to third parties.'],
      },
    ]);
    expect(merged.status).toBe('explicitly_denied');
    expect(merged.evidence_quotes).toContain('We do not sell your personal data to third parties.');
  });

  it('flags a contradiction and prefers disclosed when one chunk discloses and another denies the same category', () => {
    const merged = mergeCategory([
      {
        status: 'explicitly_denied',
        details: [],
        evidence_quotes: ['We do not share your data with any third parties.'],
      },
      {
        status: 'disclosed',
        details: ['ad network partners'],
        evidence_quotes: ['We may share aggregated data with our advertising partners.'],
      },
    ]);
    expect(merged.status).toBe('disclosed');
    expect(merged.details.some((d) => d.includes('contradicts a denial'))).toBe(true);
    expect(merged.evidence_quotes.some((q) => q.includes('[denial elsewhere]'))).toBe(true);
  });
});
