/**
 * Module:   lib/authErrors.ts
 * Project:  A Penny For Our Thoughts
 * Created:  December 2026 (v2.47.6 — fix/auth-server-unavailable)
 * Summary:  Classifies a Supabase auth error into a small set of kinds the
 *           LoginPage can map to user-facing copy.
 *
 *           Why this exists: when a Free-tier project is paused, its auth host
 *           sits behind Cloudflare and answers with an HTML error page
 *           (e.g. 526). auth-js only treats 502–504/520–524/530 as retryable;
 *           for anything else it tries `res.json()`, which throws on the HTML,
 *           and surfaces the JSON parse failure as an `AuthUnknownError` with
 *           no status:  `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`.
 *           The LoginPage used to print `error.message` verbatim for anything
 *           it did not recognise, so users saw raw parser or HTML text.
 *
 *           Classification is deliberately keyed on status first, then on the
 *           message shape, so it covers every route an outage can take through
 *           auth-js: a 5xx `AuthRetryableFetchError`, a JSON parse failure on
 *           an HTML body, or (defensively) the HTML body itself.
 */

export type AuthErrorKind =
  | 'unavailable'
  | 'rate_limit'
  | 'invalid_email'
  | 'network'
  | 'other';

/** The subset of auth-js `AuthError` this module reads. */
export interface AuthErrorLike {
  message?: string;
  status?:  number;
  name?:    string;
}

/** True when a string is (or starts like) an HTML document or fragment. */
export function looksLikeHtml(text: string | null | undefined): boolean {
  const t = (text ?? '').trimStart().toLowerCase();
  return t.startsWith('<!doctype')
    || t.startsWith('<html')
    || /<\/?(html|head|body|div|title)\b/.test(t);
}

/**
 * True when a message is a JSON parse failure on a non-JSON (HTML) body —
 * what auth-js reports when an error page comes back instead of JSON.
 * Covers V8 ("Unexpected token '<'… is not valid JSON"), Firefox
 * ("JSON.parse: unexpected character") and Safari ("JSON Parse error").
 */
function isNonJsonBody(msg: string): boolean {
  return msg.includes('is not valid json')
    || msg.includes("unexpected token '<'")
    || msg.includes('unexpected token <')
    || msg.includes('json.parse')
    || msg.includes('json parse error');
}

export function classifyAuthError(err: AuthErrorLike | null | undefined): AuthErrorKind {
  const raw    = err?.message ?? '';
  const msg    = raw.toLowerCase();
  const status = err?.status ?? 0;

  if (status >= 500 || looksLikeHtml(raw) || isNonJsonBody(msg)) return 'unavailable';
  if (status === 429 || msg.includes('rate limit') || msg.includes('too many')) return 'rate_limit';
  if (msg.includes('invalid email')) return 'invalid_email';
  if (msg.includes('network') || msg.includes('fetch')) return 'network';
  return 'other';
}

/** User-facing copy for each kind. `unavailable` is rendered as a notice, not an error. */
export const AUTH_ERROR_COPY: Record<Exclude<AuthErrorKind, 'other'>, string> = {
  unavailable:   'This usually takes under a minute. Your data is safe — please try again shortly.',
  rate_limit:    'Too many sign-in emails sent — please wait a few minutes, then try again. You can also sign in with Google right now.',
  invalid_email: 'That doesn\'t look like a valid email address. Please double-check and try again.',
  network:       'Network error — check your connection and try again.',
};

/** Fallback shown for an `other` error whose message is unfit to display. */
export const AUTH_ERROR_GENERIC = 'Something went wrong signing in. Please try again.';
