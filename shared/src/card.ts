// Sdílený datový model karty – používá ho aplikace i pipeline.
// Jediný zdroj pravdy pro tvar karty (viz docs/zadani.md, sekce 4).

export const TOPICS = ['ai-news', 'ai-howto', 'history', 'popculture', 'tech', 'science'] as const;
export type Topic = (typeof TOPICS)[number];

export const VERIFICATIONS = ['OFFICIAL', 'TRUSTED', 'MULTI', 'REFERENCE', 'UNVERIFIED'] as const;
export type Verification = (typeof VERIFICATIONS)[number];

export const SOURCE_TIERS = ['official', 'trusted', 'reference', 'general'] as const;
export type SourceTier = (typeof SOURCE_TIERS)[number];

export interface CardSource {
  name: string;
  url: string;
  tier: SourceTier;
  publishedAt: string | null;
}

export interface Claim {
  text: string;
  status: 'supported' | 'unsupported';
}

export interface CardVideo {
  provider: 'youtube';
  videoId: string;
  channelName: string;
  durationSec: number;
}

export interface Card {
  id: string;
  type: 'text' | 'video';
  topic: Topic;
  tags: string[];
  /** Úvodní věta, max ~9 slov. */
  hook: string;
  /** Jádro, max ~60 slov. */
  body: string;
  whyItMatters: string;
  sayIt: string;
  /** Kratší připomínka pro opakované zobrazení, max ~20 slov. */
  recap: string;
  tease?: string;
  publishedAt: string;
  firstSeenAt: string;
  verifiedAt: string;
  verification: Verification;
  sources: CardSource[];
  claims: Claim[];
  video?: CardVideo;
  /** Poločas čerstvosti v hodinách (ai-news ~6), u evergreen null. */
  freshnessHalfLifeHours: number | null;
  /** 0–1, překvapivost a užitečnost do rozhovoru (pro „wow“ slot). */
  wowScore: number;
  lang: string;
  /** Atribuce licence, např. CC BY-SA u Wikipedie. */
  attribution?: string;
}

export interface FeedFile {
  version: 1;
  generatedAt: string;
  lang: string;
  cards: Card[];
}

/** Česká jména štítků ověření pro UI. */
export const VERIFICATION_LABELS: Record<Verification, string> = {
  OFFICIAL: 'Oficiální zdroj',
  TRUSTED: 'Důvěryhodný zdroj',
  MULTI: 'Více zdrojů',
  REFERENCE: 'Encyklopedie',
  UNVERIFIED: 'Neověřeno',
};

export const TOPIC_LABELS: Record<Topic, string> = {
  'ai-news': 'AI novinky',
  'ai-howto': 'AI návody',
  history: 'Historie',
  popculture: 'Popkultura',
  tech: 'Technologie',
  science: 'Věda',
};
