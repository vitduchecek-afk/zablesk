import { describe, expect, it } from 'vitest';
import { githubApiUrl, parseGithubReleases } from '../src/fetchers/github';

describe('github releases', () => {
  it('maps repo URL to the official API', () => {
    expect(githubApiUrl('https://github.com/ollama/ollama')).toEqual({ api: 'https://api.github.com/repos/ollama/ollama/releases?per_page=5', label: 'ollama' });
  });
  it('skips drafts and prereleases and keeps the rest', () => {
    const json = JSON.stringify([
      { html_url: 'https://github.com/o/r/releases/tag/v2', tag_name: 'v2', name: 'v2.0', body: 'Nové funkce', published_at: '2026-12-15T08:00:00Z' },
      { html_url: 'https://github.com/o/r/releases/tag/v3-rc', tag_name: 'v3-rc', prerelease: true },
      { html_url: 'https://github.com/o/r/releases/tag/x', tag_name: 'x', draft: true },
    ]);
    const items = parseGithubReleases(json, 'gh-r', 'r');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: 'r v2.0', publishedAt: '2026-12-15T08:00:00Z', summary: 'Nové funkce' });
  });
});
