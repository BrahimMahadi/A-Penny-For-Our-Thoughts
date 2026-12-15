/**
 * Module:   tests/keepalive.spec.ts
 * Project:  A Penny For Our Thoughts
 * Created:  December 2026 (v2.47.5 — Supabase keep-alive)
 * Summary:  Guards the Supabase keep-alive workflow.
 *
 *           Free-tier projects pause after ~7 idle days; sign-in then fails
 *           with a raw Cloudflare 526 page. `.github/workflows/keepalive.yml`
 *           runs a real Postgres query on a schedule to prevent that. These
 *           assertions stop the job from silently losing its schedule, being
 *           pointed at a hard-coded project, or being handed the service key.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const yml = readFileSync(resolve(__dirname, '../.github/workflows/keepalive.yml'), 'utf8');

describe('Supabase keep-alive workflow', () => {
  it('runs on a schedule and can be triggered manually', () => {
    expect(yml).toMatch(/schedule:\s*\n\s*- cron: '[^']+'/);
    expect(yml).toContain('workflow_dispatch:');
  });

  it('pings at least every 6 days (inside the ~7-day pause window)', () => {
    const cron = yml.match(/- cron: '([^']+)'/)?.[1] ?? '';
    const dayOfMonth = cron.split(/\s+/)[2] ?? '';
    const step = Number(dayOfMonth.match(/^\*\/(\d+)$/)?.[1] ?? (dayOfMonth === '*' ? 1 : NaN));
    expect(step).toBeGreaterThanOrEqual(1);
    expect(step).toBeLessThanOrEqual(6);
  });

  it('reads the project URL and anon key from secrets, never hard-coded', () => {
    expect(yml).toContain('${{ secrets.VITE_SUPABASE_URL }}');
    expect(yml).toContain('${{ secrets.VITE_SUPABASE_ANON_KEY }}');
    expect(yml).not.toMatch(/https:\/\/[a-z0-9]+\.supabase\.co/);
  });

  it('never uses the service-role key', () => {
    expect(yml.toLowerCase()).not.toContain('service_role');
  });

  it('queries Postgres via PostgREST rather than a health endpoint', () => {
    expect(yml).toContain('/rest/v1/');
    expect(yml).not.toContain('/auth/v1/health');
  });

  it('fails the job on a non-200 response', () => {
    expect(yml).toMatch(/!= "200"[\s\S]*exit 1/);
  });
});
