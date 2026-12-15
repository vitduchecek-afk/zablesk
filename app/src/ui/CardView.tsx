// Jedna karta na celou obrazovku. Háček je vidět hned, zbytek se odkrývá postupně (~300 ms).
import { memo, useEffect, useState } from 'react';
import { TOPIC_LABELS, VERIFICATION_LABELS, type Card } from '@zablesk/shared';
import type { ItemKind } from '../feed/compose';
import { BookmarkIcon, ExternalIcon, LessIcon, ShareIcon, TopicIcon } from './icons';
import { formatDate, timeAgo } from './format';

interface Props {
  card: Card;
  kind: ItemKind;
  index: number;
  isActive: boolean;
  saved: boolean;
  onSave: (i: number) => void;
  onShare: (i: number) => void;
  onSource: (i: number, url: string) => void;
  onLess: (i: number) => void;
  /** Volitelný vložený obsah (video přehrávač) – doplní milník E. */
  media?: React.ReactNode;
}

function CardViewImpl({ card, kind, index, isActive, saved, onSave, onShare, onSource, onLess, media }: Props) {
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (isActive) setRevealed(true);
  }, [isActive]);

  const isRepeat = kind === 'repeat';
  const src = card.sources[0];
  const when = card.topic === 'ai-news' ? timeAgo(card.publishedAt, Date.now()) : formatDate(card.publishedAt);

  return (
    <article
      className={`card t-${card.topic}${revealed ? ' is-revealed' : ''}${isActive ? ' is-active' : ''}${kind === 'wow' ? ' is-wow' : ''}${media ? ' has-media' : ''}`}
      aria-roledescription="karta"
      aria-label={card.hook}
    >
      <div className="card-aura" aria-hidden="true" />
      <div className="card-inner">
        <header className="card-meta">
          <span className="card-topic">
            <TopicIcon topic={card.topic} size={18} />
            {TOPIC_LABELS[card.topic]}
          </span>
          <time className="card-when" dateTime={card.publishedAt}>{when}</time>
        </header>

        {isRepeat && <p className="card-flag">Vracíme se k tomu</p>}

        <h2 className="card-hook">{card.hook}</h2>

        {media && <div className="reveal r1 card-media">{media}</div>}

        <p className="reveal r1 card-body">{isRepeat ? card.recap : card.body}</p>

        {!isRepeat && (
          <div className="reveal r2 card-why">
            <h3>Proč na tom záleží</h3>
            <p>{card.whyItMatters}</p>
          </div>
        )}

        <blockquote className="reveal r3 card-say">
          <h3>Řekni to</h3>
          <p>{card.sayIt}</p>
        </blockquote>

        {card.tease && !isRepeat && <p className="reveal r4 card-tease">{card.tease}</p>}

        <footer className="card-foot">
          <div className="card-source">
            <span className={`chip v-${card.verification.toLowerCase()}`}>{VERIFICATION_LABELS[card.verification]}</span>
            <button type="button" className="source-link" onClick={() => onSource(index, src.url)}>
              <span>{src.name}</span>
              <ExternalIcon />
            </button>
          </div>
          {card.attribution && <p className="card-attrib">{card.attribution}</p>}
          <div className="card-actions" role="group" aria-label="Akce s kartou">
            <button type="button" className={`act${saved ? ' is-on' : ''}`} aria-pressed={saved} onClick={() => onSave(index)}>
              <BookmarkIcon filled={saved} />
              <span>{saved ? 'Uloženo' : 'Uložit'}</span>
            </button>
            <button type="button" className="act" onClick={() => onShare(index)}>
              <ShareIcon />
              <span>Sdílet</span>
            </button>
            <button type="button" className="act act-less" onClick={() => onLess(index)}>
              <LessIcon />
              <span>Míň takových</span>
            </button>
          </div>
        </footer>
      </div>
    </article>
  );
}

export const CardView = memo(CardViewImpl);
