/**
 * Module:   tests/lib/authErrors.spec.ts
 * Project:  A Penny For Our Thoughts
 * Created:  December 2026 (v2.47.6 — fix/auth-server-unavailable)
 * Summary:  classifyAuthError must recognise every route a paused / down
 *           Supabase project can take through auth-js, so the LoginPage never
 *           prints raw HTML or a JSON parse error at the user.
 */

import { describe, it, expect } from 'vitest';
import { classifyAuthError, looksLikeHtml } from '@/lib/authErrors';

const CF_526_HTML = '<!DOCTYPE html>\n<!--[if lt IE 7]> <html class="no-js ie6 oldie" lang="en-US"> <![endif]-->\n<head><title>supabase.co | 526: Invalid SSL certificate</title></head>';

describe('classifyAuthError', () => {
  it('the incident: a 526 HTML body surfaced by auth-js as a JSON parse failure (no status)', () => {
    // auth-js only treats 502–504/520–524/530 as retryable; for 526 it calls
    // res.json() on the HTML and reports the SyntaxError as AuthUnknownError.
    expect(classifyAuthError({
      name: 'AuthUnknownError',
      message: 'Unexpected token \'<\', "<!DOCTYPE "... is not valid JSON',
    })).toBe('unavailable');
  });

  it('JSON parse failures from Firefox and Safari wording', () => {
    expect(classifyAuthError({ message: 'JSON.parse: unexpected character at line 1 column 1 of the JSON data' })).toBe('unavailable');
    expect(classifyAuthError({ message: 'JSON Parse error: Unrecognized token \'<\'' })).toBe('unavailable');
  });

  it('a raw HTML message, whatever the status', () => {
    expect(classifyAuthError({ message: CF_526_HTML })).toBe('unavailable');
    expect(classifyAuthError({ message: CF_526_HTML, status: 400 })).toBe('unavailable');
  });

  it('any 5xx status — including Cloudflare 52x retryable errors', () => {
    for (const status of [500, 502, 503, 504, 522, 526, 530]) {
      expect(classifyAuthError({ name: 'AuthRetryableFetchError', message: '{}', status })).toBe('unavailable');
    }
  });

  it('rate limits by status or wording', () => {
    expect(classifyAuthError({ status: 429, message: 'x' })).toBe('rate_limit');
    expect(classifyAuthError({ message: 'email rate limit exceeded' })).toBe('rate_limit');
    expect(classifyAuthError({ message: 'Too many requests' })).toBe('rate_limit');
  });

  it('invalid email', () => {
    expect(classifyAuthError({ status: 400, message: 'Unable to validate email address: invalid email format' })).toBe('invalid_email');
  });

  it('offline: auth-js reports a fetch rejection with status 0', () => {
    expect(classifyAuthError({ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 })).toBe('network');
    expect(classifyAuthError({ message: 'NetworkError when attempting to fetch resource.' })).toBe('network');
  });

  it('anything else is "other"', () => {
    expect(classifyAuthError({ status: 400, message: 'Signups not allowed for otp' })).toBe('other');
    expect(classifyAuthError({})).toBe('other');
    expect(classifyAuthError(null)).toBe('other');
  });
});

describe('looksLikeHtml', () => {
  it('detects documents and fragments', () => {
    expect(looksLikeHtml(CF_526_HTML)).toBe(true);
    expect(looksLikeHtml('  <html><body>x</body></html>')).toBe(true);
    expect(looksLikeHtml('oops <div class="cf">down</div>')).toBe(true);
  });

  it('leaves plain text, comparisons and empty values alone', () => {
    expect(looksLikeHtml('Signups not allowed for otp')).toBe(false);
    expect(looksLikeHtml('amount < 5 and > 2')).toBe(false);
    expect(looksLikeHtml('')).toBe(false);
    expect(looksLikeHtml(null)).toBe(false);
  });
});
