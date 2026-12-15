import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearRobotsMemo, fetchText, isAllowed, parseRobots, RobotsError, USER_AGENT } from '../src/http';
import { fakeFetch, fixture } from './helpers';

beforeEach(() => clearRobotsMemo());

describe('robots', () => {
  const rules = parseRobots(fixture('robots.txt'));
  it('ZableskBot skupina má přednost před *', () => {
    expect(isAllowed(rules, '/nobot/x')).toBe(false);
    expect(isAllowed(rules, '/private/x')).toBe(true); // pravidla * se pro nás nepoužijí
  });
  it('skupina * se použije, když není specifická; nejdelší shoda a Allow', () => {
    const star = parseRobots('User-agent: *\nDisallow: /private/\nAllow: /private/public\nDisallow: /tmp', 'JinyBot');
    expect(isAllowed(star, '/private/secret')).toBe(false);
    expect(isAllowed(star, '/private/public/a')).toBe(true);
    expect(isAllowed(star, '/tmpfile')).toBe(false);
    expect(isAllowed(star, '/ok')).toBe(true);
  });
  it('prázdný Disallow = vše povoleno', () => {
    expect(isAllowed(parseRobots('User-agent: *\nDisallow:'), '/cokoli')).toBe(true);
  });
});

describe('fetchText', () => {
  it('posílá User-Agent a zakázanou URL nestáhne', async () => {
    const log: string[] = [];
    const f = fakeFetch({ 'https://a.example/robots.txt': 'User-agent: *\nDisallow: /x', 'https://a.example/x': 'data', 'https://a.example/y': 'ok' }, log);
    await expect(fetchText('https://a.example/x', { fetch: f })).rejects.toBeInstanceOf(RobotsError);
    expect(await fetchText('https://a.example/y', { fetch: f })).toBe('ok');
    expect(log.every((l) => l.endsWith('|' + USER_AGENT))).toBe(true);
    expect(log.filter((l) => l.startsWith('https://a.example/robots.txt')).length).toBe(1); // robots cache per host
  });
  it('chybějící robots.txt (404) = povoleno; 404 stránky hodí HttpError se status', async () => {
    const f = fakeFetch({ 'https://b.example/p': 'hi' });
    expect(await fetchText('https://b.example/p', { fetch: f })).toBe('hi');
    await expect(fetchText('https://b.example/none', { fetch: f })).rejects.toMatchObject({ status: 404 });
  });
  it('souborová cache s TTL', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'zcache-'));
    let t = 1000;
    const log: string[] = [];
    const f = fakeFetch({ 'https://c.example/a': 'A' }, log);
    const opts = { fetch: f, cacheDir: dir, cacheTtlMs: 5000, now: () => t, respectRobots: false };
    await fetchText('https://c.example/a', opts);
    t += 1000;
    await fetchText('https://c.example/a', opts);
    expect(log.length).toBe(1);
    t += 10000;
    await fetchText('https://c.example/a', opts);
    expect(log.length).toBe(2);
  });
});
