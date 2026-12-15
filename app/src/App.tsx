import { useCallback, useEffect, useState } from 'react';
import type { Topic } from '@zablesk/shared';
import { APP_NAME } from './config/appConfig';
import { db } from './db/db';
import { defaultSettings, loadSettings, saveSettings, type Settings } from './db/store';
import { initialAffinity } from './feed/affinity';
import { useFeed } from './feed/useFeed';
import { onBackButton } from './platform/native';
import { FeedView } from './ui/FeedView';
import { Guard } from './ui/Guard';
import { VideoEmbed } from './ui/VideoEmbed';
import { BrainIcon, FlameIcon, Mark, SettingsIcon } from './ui/icons';
import { plural } from './ui/format';
import { Brain, Onboarding, SettingsScreen, Stats } from './ui/screens';

type Screen = 'feed' | 'brain' | 'settings' | 'stats';

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => { void loadSettings(db).then(setSettings); }, []);

  const update = useCallback((s: Settings) => {
    setSettings(s);
    void saveSettings(db, s);
  }, []);

  if (!settings) return <Loading />;
  if (!settings.onboarded) {
    return (
      <Onboarding
        onDone={async (topics: Topic[]) => {
          // Cold start: vybraná témata dostanou počáteční afinitu.
          await db.kv.put({ key: 'feedState', value: { affinity: initialAffinity(topics, Date.now()), repeats: [], seen: {}, viewIndex: 0, recent: [] } });
          update({ ...settings, onboarded: true, selectedTopics: topics });
        }}
      />
    );
  }
  return <Main settings={settings} onSettings={update} onWiped={() => setSettings(defaultSettings())} />;
}

function Loading() {
  return <div className="loading" aria-label={`Načítám ${APP_NAME}`}><Mark /></div>;
}

function Main({ settings, onSettings, onWiped }: { settings: Settings; onSettings: (s: Settings) => void; onWiped: () => void }) {
  const feed = useFeed(settings);
  const [screen, setScreen] = useState<Screen>('feed');

  useEffect(() => onBackButton(() => {
    if (screen === 'stats') { setScreen('settings'); return true; }
    if (screen !== 'feed') { setScreen('feed'); return true; }
    return false;
  }), [screen]);


  useEffect(() => feed.setFeedHidden(screen !== 'feed'), [screen, feed.setFeedHidden]);

  if (!feed.ready) return <Loading />;

  return (
    <>
      {/* Feed zůstává připojený i pod jinými obrazovkami, aby se neztratila pozice. */}
      <div style={{ visibility: screen === 'feed' ? 'visible' : 'hidden' }} aria-hidden={screen !== 'feed'}>
        <header className="topbar">
          <div className="topbar-left">
            <span className="brand"><Mark size={20} /><span className="brand-name">{APP_NAME}</span></span>
            <span className="learned" aria-live="polite">
              Dnes ses dozvěděl: {feed.learned} {plural(feed.learned, 'věc', 'věci', 'věcí')}
            </span>
            {feed.streak > 0 && (
              <span className="streak" title="Dny v řadě s aspoň 5 přečtenými kartami">
                <FlameIcon />{feed.streak}
              </span>
            )}
          </div>
          <nav className="topbar-right" aria-label="Hlavní navigace">
            <button type="button" className="icon-btn" aria-label="Můj mozek" onClick={() => setScreen('brain')}><BrainIcon /></button>
            <button type="button" className="icon-btn" aria-label="Nastavení" onClick={() => setScreen('settings')}><SettingsIcon /></button>
          </nav>
        </header>
        <FeedView
          items={feed.items}
          active={feed.active}
          savedIds={feed.savedIds}
          onActive={feed.onActive}
          onSave={feed.toggleSave}
          onShare={feed.share}
          onSource={feed.openSource}
          onLess={feed.lessLikeThis}
          renderMedia={(item, isActive, i) =>
            item.card.type === 'video' && item.card.video ? (
              <VideoEmbed video={item.card.video} active={isActive && screen === 'feed'} onOpenExternal={(url) => feed.openSource(i, url)} />
            ) : null}
        />
      </div>
      {screen !== 'feed' && <div className="overlay-screen">
      {screen === 'brain' && <Brain onBack={() => setScreen('feed')} savedIds={feed.savedIds} onUnsave={feed.unsave} />}
      {screen === 'settings' && (
        <SettingsScreen settings={settings} onChange={onSettings} onBack={() => setScreen('feed')}
          onOpenStats={() => setScreen('stats')} onWiped={onWiped} />
      )}
      {screen === 'stats' && <Stats onBack={() => setScreen('settings')} getState={feed.debug} />}
      </div>}
      <Guard guard={settings.guard} />
    </>
  );
}
