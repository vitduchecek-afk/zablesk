import type { Topic } from '@zablesk/shared';

export interface Rejection {
  rejected: true;
  reason: string;
}
export const reject = (reason: string): Rejection => ({ rejected: true, reason });
export const isRejection = (x: unknown): x is Rejection =>
  typeof x === 'object' && x !== null && (x as { rejected?: unknown }).rejected === true;

export interface DraftClaim {
  text: string;
  core: boolean;
}
export interface DraftCard {
  hook: string;
  body: string;
  whyItMatters: string;
  sayIt: string;
  recap: string;
  tease?: string;
  topic: Topic;
  tags: string[];
  modelWow: number;
  claims: DraftClaim[];
}
