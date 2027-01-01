import { useEffect } from 'react';

/**
 * Keeps the screen on until what it gives is called. The browser lets go of it whenever the reader leaves the screen, and may refuse it when the battery
 * is low: so it is asked again when the user comes back, and at a touch if it is not held.
 */
export function stayAwake(): () => void {
  if (!canStayAwake()) return () => {};
  let held: WakeLockSentinel | null = null;
  let [asking, over] = [false, false];
  const ask = async () => {
    if (asking || over || document.hidden || (held && !held.released)) return;
    asking = true;
    try {
      held = await navigator.wakeLock.request('screen');
      if (over) held.release().catch(() => {});
    } catch { /* refused: at the next touch it is asked again */ }
    asking = false;
  };
  ask();
  document.addEventListener('visibilitychange', ask);
  document.addEventListener('pointerdown', ask);
  return () => {
    over = true;
    document.removeEventListener('visibilitychange', ask);
    document.removeEventListener('pointerdown', ask);
    held?.release().catch(() => {});
  };
}
/** The same while something is shown. */
export const useAwake = (on: boolean) => useEffect(() => (on ? stayAwake() : undefined), [on]);

export const canStayAwake = () => 'wakeLock' in navigator;
