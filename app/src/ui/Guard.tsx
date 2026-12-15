// Pojistka: připomínka po N minutách v relaci a volitelný denní limit. Výchozí stav: vypnuto.
import { useEffect, useRef, useState } from 'react';
import { db, kvGet, kvSet } from '../db/db';
import { localDayKey, type GuardSettings } from '../db/store';
import { onForegroundChange } from '../platform/native';

const TICK_MS = 15_000;

export function Guard({ guard }: { guard: GuardSettings }) {
  const [show, setShow] = useState<'remind' | 'limit' | null>(null);
  const session = useRef(0); // ms v aktuální relaci
  const snoozeUntil = useRef(0);
  const reminded = useRef(false);
  const active = useRef(true);

  useEffect(() => onForegroundChange((a) => {
    active.current = a;
    if (!a) { session.current = 0; reminded.current = false; } // nová relace po návratu
  }), []);

  useEffect(() => {
    if (!guard.enabled) return;
    const id = window.setInterval(async () => {
      if (!active.current) return;
      session.current += TICK_MS;
      const key = `usage:${localDayKey(Date.now())}`;
      const today = (await kvGet<number>(db, key, 0)) + TICK_MS;
      await kvSet(db, key, today);
      if (Date.now() < snoozeUntil.current) return;
      if (guard.dailyLimitMin && today >= guard.dailyLimitMin * 60_000) setShow('limit');
      else if (!reminded.current && session.current >= guard.remindAfterMin * 60_000) {
        reminded.current = true;
        setShow('remind');
      }
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [guard]);

  if (!guard.enabled || !show) return null;
  const minutes = Math.round(session.current / 60_000);
  return (
    <div className="guard" role="dialog" aria-modal="true" aria-labelledby="guard-title">
      <div className="guard-panel">
        {show === 'remind' ? (
          <>
            <h2 id="guard-title">Čteš už {minutes} minut</h2>
            <p>Jen připomínka, kterou sis nastavil. Můžeš pokračovat, nebo si dát pauzu.</p>
            <button type="button" className="btn btn-block" onClick={() => setShow(null)}>Pokračovat</button>
          </>
        ) : (
          <>
            <h2 id="guard-title">Dnešní limit je vyčerpaný</h2>
            <p>Nastavil sis {guard.dailyLimitMin} minut denně. Zítra tu bude zase něco nového.</p>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => { snoozeUntil.current = Date.now() + 5 * 60_000; setShow(null); }}>
              Ještě 5 minut
            </button>
          </>
        )}
      </div>
    </div>
  );
}
