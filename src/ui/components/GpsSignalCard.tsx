import { useEffect, useState } from 'preact/hooks';
import { gpsSignal } from '../../domain/track';
import type { GpsSignal } from '../../domain/track';
import { errorCode, Tracker } from '../../platform/tracker';
import type { WarmupState } from '../../platform/tracker';
import { S } from '../strings';

const POLL_MS = 1000;

type WarmupError = 'DENIED' | 'APPROXIMATE' | 'GPS_OFF' | 'UNAVAILABLE' | 'other';

/**
 * Recherche du signal GPS dès l'ouverture de l'écran (la puce chauffe avant le départ) et état affiché :
 * recherche, signal faible ou bon. `onSignal` reçoit la qualité courante pour autoriser le départ.
 */
export function GpsSignalCard({ onSignal }: { onSignal: (signal: GpsSignal) => void }) {
  const [state, setState] = useState<WarmupState>({});
  const [error, setError] = useState<WarmupError | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    setError(null);
    onSignal('searching');
    Tracker.startWarmup().then(
      () => {
        const poll = () =>
          void Tracker.getWarmup().then((s) => {
            if (!alive) return;
            setState(s);
            onSignal(gpsSignal(s.fix));
          });
        poll();
        timer = window.setInterval(poll, POLL_MS);
      },
      (err: unknown) => {
        if (!alive) return;
        const code = errorCode(err);
        setError(code === 'DENIED' || code === 'APPROXIMATE' || code === 'GPS_OFF' || code === 'UNAVAILABLE' ? code : 'other');
      },
    );
    return () => {
      alive = false;
      window.clearInterval(timer);
      void Tracker.stopWarmup().catch(() => undefined);
    };
  }, [attempt]);

  if (error) {
    return (
      <section class="card stack tight gps-signal is-error" role="alert">
        <strong>{S.track.signal.errorTitle}</strong>
        <p>{error === 'other' ? S.track.errors.other : S.track.errors[error]}</p>
        <button type="button" class="btn" onClick={() => setAttempt((n) => n + 1)}>
          {S.track.signal.retry}
        </button>
      </section>
    );
  }

  const signal = gpsSignal(state.fix);
  const accuracy = state.fix ? Math.round(state.fix.accuracy) : null;
  return (
    <section class={`card stack tight gps-signal is-${signal}`} aria-live="polite">
      <div class="gps-signal-head">
        <span class="gps-dot" aria-hidden="true" />
        <strong>{S.track.signal[signal]}</strong>
        {accuracy !== null && signal !== 'searching' && <span class="num">± {accuracy} m</span>}
      </div>
      {state.satellitesVisible !== undefined && (
        <p class="muted">{S.track.signal.satellites(state.satellitesUsed ?? 0, state.satellitesVisible)}</p>
      )}
      {signal !== 'good' && <p class="muted">{S.track.signal.tips}</p>}
    </section>
  );
}
