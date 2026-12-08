import { useEffect, useState } from 'react';

export function usePwaUpdate() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let mounted = true;

    const attach = async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!mounted || !reg) return;

      if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);

      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (!mounted) return;
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            setWaiting(reg.waiting ?? installing);
          }
        });
      });

      // Revisa actualizaciones al volver a la app.
      const check = () => { void reg.update().catch(() => {}); };
      window.addEventListener('focus', check);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      check();
    };

    void attach();
    return () => {
      mounted = false;
    };
  }, []);

  const applyUpdate = () => {
    const sw = waiting;
    if (sw && 'postMessage' in sw) {
      try {
        sw.postMessage({ type: 'SKIP_WAITING' });
      } catch {
        window.location.reload();
        return;
      }
      // Respaldo por si controllerchange no dispara.
      window.setTimeout(() => window.location.reload(), 1500);
      return;
    }
    window.location.reload();
  };

  return { hasUpdate: Boolean(waiting), applyUpdate };
}
