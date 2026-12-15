// Deterministický štítek ověření (zadání 7.6). Žádný LLM.
import type { CardSource, Verification } from '@zablesk/shared';

const SLD = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu', 'ne', 'or']);

/** Aproximace eTLD+1: poslední dva labely, u co.uk / com.au apod. tři. */
export function registrableDomain(url: string): string {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
  const labels = host.split('.').filter(Boolean);
  if (labels.length <= 2) return labels.join('.');
  const tld = labels[labels.length - 1];
  const second = labels[labels.length - 2];
  if (tld.length === 2 && SLD.has(second)) return labels.slice(-3).join('.');
  return labels.slice(-2).join('.');
}

export function assignVerification(supporting: CardSource[]): Verification {
  if (supporting.some((s) => s.tier === 'official')) return 'OFFICIAL';
  if (supporting.some((s) => s.tier === 'trusted')) return 'TRUSTED';
  const domains = new Set(supporting.map((s) => registrableDomain(s.url)));
  if (domains.size >= 2) return 'MULTI';
  if (supporting.length > 0 && supporting.every((s) => s.tier === 'reference')) return 'REFERENCE';
  return 'UNVERIFIED';
}
