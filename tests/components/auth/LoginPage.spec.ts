/**
 * Module:   tests/components/auth/LoginPage.spec.ts
 * Project:  A Penny For Our Thoughts
 * Created:  December 2026 (v2.47.6 — fix/auth-server-unavailable)
 * Summary:  The login page must never render raw HTML or parser text from an
 *           auth error. A paused / down server shows a "waking up" notice
 *           with a Try again button that re-runs the last sign-in method.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, type VueWrapper } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';
import { nextTick } from 'vue';

const { mockSignInWithOtp, mockSignInWithOAuth } = vi.hoisted(() => ({
  mockSignInWithOtp:   vi.fn().mockResolvedValue({ error: null }),
  mockSignInWithOAuth: vi.fn().mockResolvedValue({ error: null }),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: vi.fn(),
      signInWithOtp:     mockSignInWithOtp,
      signInWithOAuth:   mockSignInWithOAuth,
      signOut:           vi.fn().mockResolvedValue({ error: null }),
    },
  },
  isSupabaseConfigured: vi.fn().mockReturnValue(true),
}));

import LoginPage from '@/components/auth/LoginPage.vue';
import { useAuthStore } from '@/stores/auth';

const PARSE_FAILURE = 'Unexpected token \'<\', "<!DOCTYPE "... is not valid JSON';
const CF_HTML = '<!DOCTYPE html><html><head><title>supabase.co | 526: Invalid SSL certificate</title></head></html>';

let w: VueWrapper;

async function mountWithEmail(): Promise<void> {
  w = mount(LoginPage, { attachTo: document.body });
  await w.find('#login-email').setValue('me@example.com');
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('LoginPage — auth server unavailable (v2.47.6)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    mockSignInWithOtp.mockResolvedValue({ error: null });
  });
  afterEach(() => w?.unmount());

  it('shows the waking-up notice, not the parser error, for the incident response', async () => {
    mockSignInWithOtp.mockResolvedValueOnce({ error: { name: 'AuthUnknownError', message: PARSE_FAILURE } });
    await mountWithEmail();
    await w.find('.login-btn--primary').trigger('click');
    await flush(); await nextTick();

    const notice = w.find('.login-notice');
    expect(notice.exists()).toBe(true);
    expect(notice.text()).toContain('The server is waking up');
    expect(w.find('.login-error').exists()).toBe(false);
    expect(w.text()).not.toContain('not valid JSON');
    expect(w.html()).not.toContain('DOCTYPE');
  });

  it('never renders a raw HTML message, even when it is unclassified', async () => {
    await mountWithEmail();
    const auth = useAuthStore();
    auth.error = CF_HTML;
    auth.errorKind = 'other';
    await nextTick();
    const err = w.find('.login-error');
    expect(err.exists()).toBe(true);
    expect(err.text()).toBe('Something went wrong signing in. Please try again.');
    expect(err.text()).not.toContain('<');
  });

  it('Try again re-sends the magic link and lands on "Check your inbox" once the server is back', async () => {
    mockSignInWithOtp.mockResolvedValueOnce({ error: { message: 'x', status: 526 } });
    await mountWithEmail();
    await w.find('.login-btn--primary').trigger('click');
    await flush(); await nextTick();

    await w.find('.login-notice__retry').trigger('click');
    await flush(); await nextTick();

    expect(mockSignInWithOtp).toHaveBeenCalledTimes(2);
    expect(mockSignInWithOtp.mock.calls[1][0].email).toBe('me@example.com');
    expect(w.text()).toContain('Check your inbox');
  });

  it('Try again re-runs Google when Google was the last method', async () => {
    mockSignInWithOAuth.mockResolvedValueOnce({ error: { message: 'x', status: 503 } });
    w = mount(LoginPage, { attachTo: document.body });
    await w.find('.login-btn--google').trigger('click');
    await flush(); await nextTick();

    await w.find('.login-notice__retry').trigger('click');
    await flush();
    expect(mockSignInWithOAuth).toHaveBeenCalledTimes(2);
    expect(mockSignInWithOtp).not.toHaveBeenCalled();
  });

  it('keeps the existing copy for rate limits, in the red error style', async () => {
    mockSignInWithOtp.mockResolvedValueOnce({ error: { message: 'email rate limit exceeded', status: 429 } });
    await mountWithEmail();
    await w.find('.login-btn--primary').trigger('click');
    await flush(); await nextTick();
    expect(w.find('.login-notice').exists()).toBe(false);
    expect(w.find('.login-error').text()).toContain('Too many sign-in emails sent');
  });

  it('notice contains no emoji (design decision)', async () => {
    mockSignInWithOtp.mockResolvedValueOnce({ error: { message: 'x', status: 526 } });
    await mountWithEmail();
    await w.find('.login-btn--primary').trigger('click');
    await flush(); await nextTick();
    expect(w.find('.login-notice').text()).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
