import type { Verification } from '@zablesk/shared';

const FACTOR: Record<Verification, number> = { OFFICIAL: 1, TRUSTED: 1, MULTI: 0.95, REFERENCE: 0.9, UNVERIFIED: 0.5 };

export function computeWow(modelWow: number, verification: Verification): number {
  const v = Number.isFinite(modelWow) ? modelWow : 0;
  return Math.round(Math.min(1, Math.max(0, v * FACTOR[verification])) * 1000) / 1000;
}
