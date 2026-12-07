import { useEffect } from 'react';

export default function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) { return; }

    let active = true;
    let sentinel: WakeLockSentinel | null = null;

    const request = async () => {
      if (!active || document.visibilityState !== 'visible') { return; }
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (active) {
          sentinel?.release().catch(() => {});
          sentinel = lock;
        } else {
          lock.release().catch(() => {});
        }
      } catch {
        // Ignore denied requests (e.g., Low Power Mode, permissions policy)
      }
    };

    request();
    document.addEventListener('visibilitychange', request);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', request);
      sentinel?.release().catch(() => {});
    };
  }, [enabled]);
}
