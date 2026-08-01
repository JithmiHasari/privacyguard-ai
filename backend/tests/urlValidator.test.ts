import { describe, it, expect } from 'vitest';
import { validateUrl, UrlValidationError } from '../src/utils/urlValidator.js';
import { normalizeUrl, extractDomain, hashContent } from '../src/utils/helpers.js';

describe('URL Validator', () => {
  it('should accept valid HTTPS URLs', () => {
    const url = validateUrl('https://example.com');
    expect(url.hostname).toBe('example.com');
  });

  it('should accept valid HTTP URLs', () => {
    const url = validateUrl('http://example.com/path');
    expect(url.protocol).toBe('http:');
  });

  it('should reject localhost', () => {
    expect(() => validateUrl('http://localhost:3000')).toThrow(UrlValidationError);
  });

  it('should reject 127.0.0.1', () => {
    expect(() => validateUrl('http://127.0.0.1')).toThrow(UrlValidationError);
  });

  it('should reject private IP ranges', () => {
    expect(() => validateUrl('http://192.168.1.1')).toThrow(UrlValidationError);
    expect(() => validateUrl('http://10.0.0.1')).toThrow(UrlValidationError);
  });

  it('should reject file:// protocol', () => {
    expect(() => validateUrl('file:///etc/passwd')).toThrow(UrlValidationError);
  });

  it('should reject javascript: protocol', () => {
    expect(() => validateUrl('javascript:alert(1)')).toThrow(UrlValidationError);
  });
});

describe('Helpers', () => {
  it('should normalize URLs', () => {
    expect(normalizeUrl('https://example.com/')).toBe('https://example.com/');
    expect(normalizeUrl('https://example.com/page/')).toBe('https://example.com/page');
  });

  it('should extract domain', () => {
    expect(extractDomain('https://www.example.com/path')).toBe('example.com');
  });

  it('should hash content consistently', () => {
    const hash1 = hashContent('test content');
    const hash2 = hashContent('test content');
    expect(hash1).toBe(hash2);
    expect(hash1).toHaveLength(64);
  });
});

describe('Cookie Classifications', () => {
  it('should have known tracker patterns defined', async () => {
    const { COOKIE_CLASSIFICATIONS, TRACKER_SIGNATURES } = await import('../src/types/index.js');
    expect(Object.keys(COOKIE_CLASSIFICATIONS).length).toBeGreaterThan(0);
    expect(Object.keys(TRACKER_SIGNATURES).length).toBeGreaterThan(0);
  });
});

describe('Priority Page Patterns', () => {
  it('should match privacy policy URLs', async () => {
    const { PRIORITY_PAGE_PATTERNS } = await import('../src/types/index.js');
    const privacyPattern = PRIORITY_PAGE_PATTERNS.find((p) => p.type === 'privacy_policy');
    expect(privacyPattern?.pattern.test('/privacy-policy')).toBe(true);
    expect(privacyPattern?.pattern.test('/legal/privacy-notice')).toBe(true);
  });

  it('should match cookie policy URLs', async () => {
    const { PRIORITY_PAGE_PATTERNS } = await import('../src/types/index.js');
    const cookiePattern = PRIORITY_PAGE_PATTERNS.find((p) => p.type === 'cookie_policy');
    expect(cookiePattern?.pattern.test('/cookie-policy')).toBe(true);
  });
});
