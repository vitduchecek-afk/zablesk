// Tenká vrstva nad Capacitor pluginy s náhradou pro prohlížeč (PWA / vývoj).
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Share } from '@capacitor/share';

export const isNative = Capacitor.isNativePlatform();

/** Jemná haptická odezva při přepnutí karty. */
export async function tick(): Promise<void> {
  try {
    if (isNative) await Haptics.impact({ style: ImpactStyle.Light });
    else navigator.vibrate?.(6);
  } catch {
    /* haptika je jen bonus */
  }
}

/** Sdílení přes systémový share sheet. Vrací true, když uživatel opravdu sdílel. */
export async function shareText(title: string, text: string, url: string): Promise<boolean> {
  try {
    if (isNative) {
      await Share.share({ title, text, url, dialogTitle: 'Sdílet' });
      return true;
    }
    if (navigator.share) {
      await navigator.share({ title, text, url });
      return true;
    }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return true;
  } catch {
    return false; // zrušeno uživatelem
  }
}

/** Otevře zdroj (v aplikaci jako Custom Tab). `onClosed` se zavolá po návratu. */
export async function openExternal(url: string, onClosed: () => void): Promise<void> {
  if (isNative) {
    const h = await Browser.addListener('browserFinished', () => {
      void h.remove();
      onClosed();
    });
    await Browser.open({ url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
  // V prohlížeči se návrat pozná podle návratu fokusu na záložku.
  const back = () => {
    if (document.visibilityState === 'visible') {
      document.removeEventListener('visibilitychange', back);
      onClosed();
    }
  };
  document.addEventListener('visibilitychange', back);
}

/** Popředí / pozadí aplikace (zamčení obrazovky, přepnutí aplikace). */
export function onForegroundChange(cb: (active: boolean) => void): () => void {
  const onVis = () => cb(document.visibilityState === 'visible');
  document.addEventListener('visibilitychange', onVis);
  let remove: (() => void) | null = null;
  if (isNative) {
    const p = App.addListener('appStateChange', ({ isActive }) => cb(isActive));
    remove = () => void p.then((h) => h.remove());
  }
  return () => {
    document.removeEventListener('visibilitychange', onVis);
    remove?.();
  };
}

/** Systémové tlačítko Zpět na Androidu. Handler vrací true, když událost zpracoval. */
export function onBackButton(handler: () => boolean): () => void {
  if (!isNative) return () => {};
  const p = App.addListener('backButton', () => {
    if (!handler()) void App.exitApp();
  });
  return () => void p.then((h) => h.remove());
}
