// Obrazovky mimo feed: první spuštění, Můj mozek, Nastavení, ladicí statistiky.
import { useEffect, useState } from 'react';
import { TOPICS, TOPIC_LABELS, type Card, type Topic } from '@zablesk/shared';
import { APP_NAME, DEFAULT_FEED_URL } from '../config/appConfig';
import { db } from '../db/db';
import { exportAll, stuckThisWeek, wipeAll, type Settings, type SourceRule } from '../db/store';
import { decayed } from '../feed/affinity';
import type { FeedState } from '../feed/compose';
import { feedConfig } from '../feed/feedConfig';
import { BackIcon, Mark, TopicIcon } from './icons';
import { formatDate, plural } from './format';

const TOPIC_HINTS: Record<Topic, string> = {
  'ai-news': 'Nové modely, funkce a nástroje',
  'ai-howto': 'Paměť, kontext, úspora tokenů',
  history: 'Příběhy a souvislosti',
  popculture: 'Film, hudba, hry',
  tech: 'Jak věci fungují',
  science: 'Objevy a vesmír',
};

// ---------------- Onboarding (cold start) ----------------
export function Onboarding({ onDone }: { onDone: (topics: Topic[]) => void }) {
  const [sel, setSel] = useState<Topic[]>(['ai-news', 'ai-howto']);
  const toggle = (t: Topic) => setSel((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
  const missing = feedConfig.coldStartMinTopics - sel.length;
  return (
    <main className="screen">
      <div className="screen-inner">
        <div className="brand"><Mark /> {APP_NAME}</div>
        <h1 className="onb-title">Co tě zajímá?</h1>
        <p>Vyber aspoň tři témata. Zbytek se {APP_NAME} naučí podle toho, u čeho se zdržíš.</p>
        <div className="topic-grid">
          {TOPICS.map((t) => (
            <button key={t} type="button" className={`topic-tile t-${t}`} aria-pressed={sel.includes(t)} onClick={() => toggle(t)}>
              <TopicIcon topic={t} size={26} />
              <span>
                <strong>{TOPIC_LABELS[t]}</strong>
                <span className="muted" style={{ display: 'block' }}>{TOPIC_HINTS[t]}</span>
              </span>
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-block" disabled={missing > 0} onClick={() => onDone(sel)}>
          {missing > 0 ? `Vyber ještě ${missing} ${plural(missing, 'téma', 'témata', 'témat')}` : 'Začít číst'}
        </button>
      </div>
    </main>
  );
}

function ScreenHead({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="screen-head">
      <button type="button" className="icon-btn" aria-label="Zpět na feed" onClick={onBack}><BackIcon /></button>
      <h1>{title}</h1>
    </div>
  );
}

function MiniCard({ card, children }: { card: Card; children?: React.ReactNode }) {
  return (
    <li className={`mini t-${card.topic}`}>
      <span className="ico"><TopicIcon topic={card.topic} /></span>
      <div>
        <strong>{card.hook}</strong>
        <p>{card.recap}</p>
        {children}
      </div>
    </li>
  );
}

// ---------------- Můj mozek ----------------
export function Brain({ onBack, savedIds, onUnsave }: { onBack: () => void; savedIds: Set<string>; onUnsave: (id: string) => void }) {
  const [saved, setSaved] = useState<Card[]>([]);
  const [stuck, setStuck] = useState<Card[]>([]);
  useEffect(() => {
    void (async () => {
      const rows = await db.saved.orderBy('savedAt').reverse().toArray();
      const cards = await db.cards.bulkGet(rows.map((r) => r.cardId));
      setSaved(cards.filter((c): c is Card => !!c));
      const top = await stuckThisWeek(db, Date.now());
      const topCards = await db.cards.bulkGet(top.map((t) => t.cardId));
      setStuck(topCards.filter((c): c is Card => !!c));
    })();
  }, [savedIds]);

  return (
    <main className="screen">
      <div className="screen-inner">
        <ScreenHead title="Můj mozek" onBack={onBack} />
        <h2>Co ti utkvělo tento týden</h2>
        {stuck.length ? (
          <ul className="list">{stuck.map((c) => <MiniCard key={c.id} card={c} />)}</ul>
        ) : (
          <p className="empty">Zatím nic. Karty, u kterých se zdržíš déle, se objeví tady.</p>
        )}
        <h2>Uložené</h2>
        {saved.length ? (
          <ul className="list">
            {saved.map((c) => (
              <MiniCard key={c.id} card={c}>
                <button type="button" className="link" onClick={() => onUnsave(c.id)}>Odebrat z uložených</button>
              </MiniCard>
            ))}
          </ul>
        ) : (
          <p className="empty">Klepni na Uložit u karty, kterou si chceš nechat.</p>
        )}
      </div>
    </main>
  );
}

// ---------------- Nastavení ----------------
function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch-row">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function SettingsScreen({ settings, onChange, onBack, onOpenStats, onWiped }: {
  settings: Settings; onChange: (s: Settings) => void; onBack: () => void; onOpenStats: () => void; onWiped: () => void;
}) {
  const [domain, setDomain] = useState('');
  const [rule, setRule] = useState<SourceRule['rule']>('trusted');
  const [url, setUrl] = useState(settings.feedUrl);
  const [note, setNote] = useState('');
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  const hidden = new Set(settings.hiddenTopics);

  const addRule = () => {
    const d = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) { setNote('Zadej doménu, například ceskatelevize.cz.'); return; }
    set({ sourceRules: [...settings.sourceRules.filter((r) => r.domain !== d), { domain: d, rule }] });
    setDomain('');
    setNote('');
  };

  const saveUrl = () => {
    const v = url.trim() || DEFAULT_FEED_URL;
    if (v && !/^https:\/\//.test(v)) { setNote('Adresa feedu musí začínat https://'); return; }
    setUrl(v);
    set({ feedUrl: v });
    setNote(v ? 'Adresa uložena. Nové karty se stáhnou při příštím spuštění.' : 'Feed vypnut, aplikace použije jen uložené karty.');
  };

  const doExport = async () => {
    const json = await exportAll(db);
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `zablesk-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    try { await navigator.clipboard.writeText(json); setNote('Export stažen a zkopírován do schránky.'); } catch { setNote('Export stažen.'); }
  };

  const doWipe = async () => {
    if (!window.confirm('Smazat všechna lokální data (uložené karty, historii, nastavení)? Nejde to vrátit.')) return;
    await wipeAll(db);
    onWiped();
  };

  return (
    <main className="screen">
      <div className="screen-inner">
        <ScreenHead title="Nastavení" onBack={onBack} />

        <h2>Témata</h2>
        {TOPICS.map((t) => (
          <Switch key={t} label={TOPIC_LABELS[t]} checked={!hidden.has(t)}
            onChange={(on) => set({ hiddenTopics: on ? settings.hiddenTopics.filter((x) => x !== t) : [...settings.hiddenTopics, t] })} />
        ))}

        <h2>Ověření</h2>
        <Switch label="Zobrazovat neověřené karty" hint="Karty jen z jednoho obecného zdroje. Ve výchozím stavu skryté."
          checked={settings.showUnverified} onChange={(v) => set({ showUnverified: v })} />

        <h2>Moje zdroje</h2>
        <p className="muted">Důvěryhodné domény ukážou i neověřené karty. Blokované se nezobrazí nikdy.</p>
        <ul className="list rule-list">
          {settings.sourceRules.map((r) => (
            <li key={r.domain}>
              <span>{r.domain} <span className="muted">{r.rule === 'trusted' ? 'důvěryhodný' : 'blokovaný'}</span></span>
              <button type="button" className="btn btn-ghost" onClick={() => set({ sourceRules: settings.sourceRules.filter((x) => x.domain !== r.domain) })}>Odebrat</button>
            </li>
          ))}
        </ul>
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="dom">Doména</label>
          <input id="dom" type="text" inputMode="url" autoCapitalize="none" placeholder="ceskatelevize.cz" value={domain} onChange={(e) => setDomain(e.target.value)} />
          <div className="row">
            <select aria-label="Pravidlo" value={rule} onChange={(e) => setRule(e.target.value as SourceRule['rule'])} style={{ flex: 1 }}>
              <option value="trusted">Důvěryhodný</option>
              <option value="blocked">Blokovaný</option>
            </select>
            <button type="button" className="btn btn-ghost" onClick={addRule}>Přidat zdroj</button>
          </div>
        </div>

        <h2>Feed</h2>
        <div className="field">
          <label htmlFor="feedurl">Adresa feedu (cards.json)</label>
          <input id="feedurl" type="url" autoCapitalize="none" placeholder="https://…/cards.json" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button type="button" className="btn btn-ghost" onClick={saveUrl}>Uložit adresu</button>
        </div>

        <h2>Pojistka</h2>
        <Switch label="Hlídat čas v aplikaci" hint="Připomínka po nastavené době a volitelný denní limit."
          checked={settings.guard.enabled} onChange={(v) => set({ guard: { ...settings.guard, enabled: v } })} />
        {settings.guard.enabled && (
          <div className="row" style={{ marginTop: 12 }}>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="remind">Připomenout po (min)</label>
              <input id="remind" type="number" min={5} max={240} value={settings.guard.remindAfterMin}
                onChange={(e) => set({ guard: { ...settings.guard, remindAfterMin: Math.max(5, Number(e.target.value) || 30) } })} />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="limit">Denní limit (min, prázdné = bez)</label>
              <input id="limit" type="number" min={5} max={600} value={settings.guard.dailyLimitMin ?? ''}
                onChange={(e) => set({ guard: { ...settings.guard, dailyLimitMin: e.target.value ? Math.max(5, Number(e.target.value)) : null } })} />
            </div>
          </div>
        )}

        <h2>Data v zařízení</h2>
        <p className="muted">Vše zůstává jen v tomto telefonu. Nic se nikam neodesílá.</p>
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={doExport}>Exportovat data</button>
          <button type="button" className="btn btn-danger" onClick={doWipe}>Smazat všechna data</button>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button type="button" className="btn btn-ghost" onClick={onOpenStats}>Ladicí statistiky</button>
        </div>
        {note && <p role="status" style={{ marginTop: 16 }}>{note}</p>}
      </div>
    </main>
  );
}

// ---------------- Ladicí statistiky ----------------
export function Stats({ onBack, getState }: { onBack: () => void; getState: () => { state: FeedState; pool: number } }) {
  const [data, setData] = useState<{ total: number; skipped: number; avgRatio: number } | null>(null);
  const { state, pool } = getState();
  const now = Date.now();
  useEffect(() => {
    void (async () => {
      const rows = await db.views.toArray();
      const skipped = rows.filter((r) => r.skipped).length;
      const avg = rows.length ? rows.reduce((s, r) => s + Math.min(r.ratio, 5), 0) / rows.length : 0;
      setData({ total: rows.length, skipped, avgRatio: avg });
    })();
  }, []);
  const topics = TOPICS.map((t) => ({ t, w: decayed(state.affinity[`topic:${t}`], now) }));
  const maxW = Math.max(1, ...topics.map((x) => Math.abs(x.w)));
  const tags = Object.entries(state.affinity)
    .filter(([k]) => k.startsWith('tag:'))
    .map(([k, e]) => ({ k: k.slice(4), w: decayed(e, now) }))
    .sort((a, b) => Math.abs(b.w) - Math.abs(a.w))
    .slice(0, 12);
  const levels = ['v relaci', 'za den', 'za 3 dny', 'za 7 dní', 'za 21 dní'];

  return (
    <main className="screen">
      <div className="screen-inner">
        <ScreenHead title="Ladicí statistiky" onBack={onBack} />
        <div className="stat-grid">
          <div className="stat"><b>{data?.total ?? '…'}</b>zobrazení</div>
          <div className="stat"><b>{data ? `${Math.round((100 * (data.total - data.skipped)) / Math.max(1, data.total))} %` : '…'}</b>viděno, ne přeskočeno</div>
          <div className="stat"><b>{data ? data.avgRatio.toFixed(2) : '…'}</b>průměrné ratio</div>
          <div className="stat"><b>{pool}</b>karet k dispozici</div>
        </div>

        <h2>Afinita témat</h2>
        <table className="plain"><tbody>
          {topics.map(({ t, w }) => (
            <tr key={t} className={`t-${t}`}>
              <td style={{ width: '38%' }}>{TOPIC_LABELS[t]}</td>
              <td><div className="bar"><i style={{ width: `${Math.max(2, (100 * Math.max(0, w)) / maxW)}%` }} /></div></td>
              <td style={{ width: 56, textAlign: 'right' }}>{w.toFixed(2)}</td>
            </tr>
          ))}
        </tbody></table>

        <h2>Nejsilnější tagy</h2>
        {tags.length ? (
          <table className="plain"><tbody>{tags.map((x) => <tr key={x.k}><td>{x.k}</td><td style={{ textAlign: 'right' }}>{x.w.toFixed(2)}</td></tr>)}</tbody></table>
        ) : <p className="muted">Zatím bez dat.</p>}

        <h2>Plán opakování</h2>
        {state.repeats.length ? (
          <table className="plain">
            <thead><tr><th>Karta</th><th>Úroveň</th><th>Splatné</th></tr></thead>
            <tbody>
              {[...state.repeats].sort((a, b) => a.dueAt - b.dueAt).map((r) => (
                <tr key={r.cardId}>
                  <td>{r.cardId.slice(0, 28)}</td>
                  <td>{levels[r.level]}</td>
                  <td>{r.dueAfterIndex !== null ? `po kartě ${r.dueAfterIndex}, ` : ''}{formatDate(new Date(r.dueAt).toISOString())}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">Nic naplánováno. Karta se zařadí, když se u ní zdržíš déle, uložíš ji nebo sdílíš.</p>}
        <p className="muted" style={{ marginTop: 24 }}>Zobrazeno karet: {state.viewIndex}</p>
      </div>
    </main>
  );
}
