import { describe, expect, it } from 'vitest';
import { classifyPage } from '../src/services/discovery/discoveryEngine.js';
import { PolicyAnalyzer } from '../src/services/policyAnalyzer/policyAnalyzer.js';
import type { ExtractedContent } from '../src/types/index.js';

function content(paragraphs: string[]): ExtractedContent {
  return {
    title: 'Privacy Policy',
    headings: [],
    paragraphs,
    lists: [],
    tables: [],
    textContent: paragraphs.join(' '),
    wordCount: paragraphs.join(' ').split(/\s+/).length,
  };
}

describe('policy discovery classification', () => {
  it('does not mistake a product URL containing cookies for a cookie policy', () => {
    expect(classifyPage('https://shop.example/products/chocolate-cookies')).toBeNull();
  });

  it('recognizes a real cookie-policy URL', () => {
    expect(classifyPage('https://shop.example/legal/cookie-policy')).toMatchObject({
      pageType: 'cookie_policy',
    });
  });

  it('recognizes common bare cookie-policy endpoints without matching product pages', () => {
    expect(classifyPage('https://example.com/cookies')).toMatchObject({
      pageType: 'cookie_policy',
    });
    expect(classifyPage('https://example.com/legal/cookies')).toMatchObject({
      pageType: 'cookie_policy',
    });
  });
});

describe('PolicyAnalyzer evidence counts', () => {
  it('counts sensitive terms only when a collection statement contains them', () => {
    const result = new PolicyAnalyzer().analyze([{
      type: 'privacy_policy',
      url: 'https://example.com/privacy',
      content: content([
        'We protect your health information using appropriate safeguards.',
        'We collect your name and email address when you create an account.',
      ]),
    }]);

    expect(result.evidenceCounts.sensitiveTermCount).toBe(0);
  });

  it('counts a sensitive term when it is explicitly collected', () => {
    const result = new PolicyAnalyzer().analyze([{
      type: 'privacy_policy',
      url: 'https://example.com/privacy',
      content: content(['We collect health information to provide this service.']),
    }]);

    expect(result.evidenceCounts.sensitiveTermCount).toBe(1);
  });

  it('does not count sensitive data that the policy explicitly says it does not collect', () => {
    const result = new PolicyAnalyzer().analyze([{
      type: 'privacy_policy',
      url: 'https://example.com/privacy',
      content: content(['We do not collect health information.']),
    }]);

    expect(result.evidenceCounts.sensitiveTermCount).toBe(0);
  });

  it('uses disclosed user-rights extraction for the user-rights count', () => {
    const result = new PolicyAnalyzer().analyze([{
      type: 'privacy_policy',
      url: 'https://example.com/privacy',
      content: content(['Your privacy rights include access to your personal information.']),
    }]);

    expect(result.opp115StructuredData.user_access_edit_deletion.status).toBe('disclosed');
    expect(result.evidenceCounts.userRightsCount).toBeGreaterThan(0);
  });
});
