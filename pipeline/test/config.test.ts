import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config';

const flags = { dryRun: true, mock: false, mode: 'all' as const };

describe('config', () => {
  it('chybějící GEMINI_API_KEY bez --mock hodí ConfigError česky', () => {
    expect(() => loadConfig({}, flags)).toThrowError(ConfigError);
    expect(() => loadConfig({}, flags)).toThrowError(/Chybí GEMINI_API_KEY.*aistudio\.google\.com\/apikey/);
  });
  it('s --mock klíč nevyžaduje a použije výchozí limity', () => {
    const c = loadConfig({}, { ...flags, mock: true });
    expect(c.dailyMaxCards).toBe(60);
    expect(c.rpmWriter).toBe(10);
    expect(c.lang).toBe('cs');
  });
  it('čte limity a modely z prostředí', () => {
    const c = loadConfig(
      { GEMINI_API_KEY: 'x', GEMINI_MODEL_WRITER: 'w', GEMINI_MODEL_CHECKER: 'c', DAILY_MAX_CALLS: '7', EVERGREEN_PER_DAY: '3' },
      flags,
    );
    expect([c.modelWriter, c.modelChecker, c.dailyMaxCalls, c.evergreenPerDay]).toEqual(['w', 'c', 7, 3]);
  });
  it('neplatné číslo je ConfigError', () => {
    expect(() => loadConfig({ GEMINI_API_KEY: 'x', DAILY_MAX_CARDS: 'abc' }, flags)).toThrowError(ConfigError);
  });
});
