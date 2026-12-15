// Video karta: oficiální YouTube IFrame Player (žádné stahování videí).
// Autoplay ztlumeně, viditelné ovládání zvuku. Když vložení selže (offline, chyba 101/150/152/153, timeout),
// ukáže se tlačítko „Otevřít na YouTube“ místo chybové hlášky.
import { useEffect, useRef, useState } from 'react';
import type { CardVideo } from '@zablesk/shared';

interface YTPlayer {
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  playVideo(): void;
  pauseVideo(): void;
  destroy(): void;
}
interface YTNamespace {
  Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const API_SRC = 'https://www.youtube.com/iframe_api';
const READY_TIMEOUT_MS = 8000;
let apiPromise: Promise<YTNamespace> | null = null;

/** Načte oficiální IFrame API jednou za běh aplikace. */
function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      if (window.YT) resolve(window.YT);
    };
    const s = document.createElement('script');
    s.src = API_SRC;
    s.async = true;
    s.onerror = () => {
      apiPromise = null; // příště zkusit znovu (např. po návratu sítě)
      reject(new Error('YouTube API se nenačetlo'));
    };
    document.head.appendChild(s);
  });
  return apiPromise;
}

export function youtubeUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

interface Props {
  video: CardVideo;
  active: boolean;
  onOpenExternal: (url: string) => void;
}

export function VideoEmbed({ video, active, onOpenExternal }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  const [muted, setMuted] = useState(true);

  // Přehrávač se vytvoří až pro aktivní kartu (šetří data a výkon) a při odchodu se pozastaví.
  useEffect(() => {
    if (!active) {
      player.current?.pauseVideo();
      return;
    }
    if (player.current) {
      player.current.playVideo();
      return;
    }
    if (!navigator.onLine) {
      setState('failed');
      return;
    }
    let cancelled = false;
    setState('loading');
    const timer = window.setTimeout(() => !cancelled && setState((s) => (s === 'ready' ? s : 'failed')), READY_TIMEOUT_MS);
    loadApi()
      .then((YT) => {
        if (cancelled || !host.current) return;
        const mount = document.createElement('div');
        host.current.appendChild(mount);
        player.current = new YT.Player(mount, {
          videoId: video.videoId,
          host: 'https://www.youtube-nocookie.com',
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 1, mute: 1, playsinline: 1, rel: 0, controls: 1, modestbranding: 1,
            // origin = https://zablesk.app (Capacitor androidScheme https) – YouTube podle něj ověřuje vložení.
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              setState('ready');
              player.current?.mute();
              player.current?.playVideo();
            },
            onError: () => !cancelled && setState('failed'),
          },
        });
        // Doporučené nastavení referreru pro vložená videa.
        host.current.querySelector('iframe')?.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      })
      .catch(() => !cancelled && setState('failed'));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, video.videoId]);

  useEffect(() => () => player.current?.destroy(), []);

  const toggleSound = () => {
    const p = player.current;
    if (!p) return;
    if (p.isMuted()) { p.unMute(); setMuted(false); } else { p.mute(); setMuted(true); }
  };

  const minutes = Math.floor(video.durationSec / 60);
  const seconds = String(video.durationSec % 60).padStart(2, '0');

  return (
    <div className="video">
      <div className="video-frame" ref={host} hidden={state === 'failed'} />
      {state === 'failed' && (
        <div className="video-fallback">
          <p>{video.channelName}, {minutes}:{seconds} min</p>
          <button type="button" className="btn" onClick={() => onOpenExternal(youtubeUrl(video.videoId))}>
            Otevřít na YouTube
          </button>
        </div>
      )}
      {state === 'ready' && (
        <button type="button" className="video-sound" aria-pressed={!muted} onClick={toggleSound}>
          {muted ? 'Zapnout zvuk' : 'Ztlumit'}
        </button>
      )}
    </div>
  );
}
