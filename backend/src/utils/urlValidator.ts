import { URL } from 'url';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '[::1]',
  'metadata.google.internal',
  'metadata.google',
]);

const PRIVATE_IP_PATTERNS = [
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^169\.254\./,
  /^127\./,
  /^0\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^fc00:/i,
  /^fd/i,
  /^fe80:/i,
];

const BLOCKED_SCHEMES = new Set(['file:', 'ftp:', 'data:', 'javascript:', 'blob:']);

export class UrlValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UrlValidationError';
  }
}

export function validateUrl(input: string): URL {
  let parsed: URL;

  try {
    parsed = new URL(input.trim());
  } catch {
    throw new UrlValidationError('Invalid URL format');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new UrlValidationError('Only HTTP and HTTPS URLs are allowed');
  }

  const hostname = parsed.hostname.toLowerCase();

  if (BLOCKED_HOSTNAMES.has(hostname)) {
    throw new UrlValidationError('Localhost and internal addresses are not allowed');
  }

  if (PRIVATE_IP_PATTERNS.some((pattern) => pattern.test(hostname))) {
    throw new UrlValidationError('Private IP addresses are not allowed');
  }

  if (hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new UrlValidationError('Internal domain names are not allowed');
  }

  if (BLOCKED_SCHEMES.has(parsed.protocol)) {
    throw new UrlValidationError(`Scheme ${parsed.protocol} is not allowed`);
  }

  // Block credentials in URL
  if (parsed.username || parsed.password) {
    throw new UrlValidationError('URLs with embedded credentials are not allowed');
  }

  return parsed;
}

export function sanitizeUrl(input: string): string {
  const parsed = validateUrl(input);
  // Remove any URL fragment (hash) – it is client‑side only and should not be stored
  parsed.hash = '';
  return parsed.href;
}
