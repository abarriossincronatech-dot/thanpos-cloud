import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from './auth';
import {
  countPendingSales,
  isOnline,
  readBlock,
  reserveBlock,
  syncPendingSales,
} from './offline';

/**
 * Motor de sincronización:
 * - Detecta conexión/desconexión.
 * - Reserva correlativos para vender offline.
 * - Envía la cola de ventas al reconectar y cada 30 s.
 */
export function useSyncStatus() {
  const { tenant, deviceId, refresh } = useAuth();
  const queryClient = useQueryClient();
  const [online, setOnline] = useState(isOnline());
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<string | null>(null);

  const refreshCount = useCallback(async () => {
    try {
      setPending(await countPendingSales());
    } catch {
      setPending(0);
    }
  }, []);

  useEffect(() => {
    void refreshCount();
    const onChange = () => void refreshCount();
    window.addEventListener('thanpos:pending', onChange);
    return () => window.removeEventListener('thanpos:pending', onChange);
  }, [refreshCount]);

  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      void refresh();
      void refreshCount();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [refresh, refreshCount]);

  // Bloque de correlativos: se pide al entrar y cuando se agota.
  useEffect(() => {
    if (!tenant?.id || !online) return;
    let cancelled = false;
    void (async () => {
      try {
        const block = await readBlock();
        if (!cancelled && (!block || block.next > block.end)) {
          await reserveBlock(deviceId, 100);
        }
      } catch {
        // Si falla, se reintenta en el próximo ciclo.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tenant?.id, deviceId, online]);

  const sync = useCallback(async () => {
    if (!online || !tenant?.id) return;
    setSyncing(true);
    try {
      const result = await syncPendingSales();
      if (result.synced > 0) {
        setLastSync(new Date().toISOString());
        await queryClient.invalidateQueries();
      }
      await refreshCount();
    } finally {
      setSyncing(false);
    }
  }, [online, tenant?.id, queryClient, refreshCount]);

  useEffect(() => {
    if (!online || !tenant?.id) return;
    void sync();
    const timer = window.setInterval(() => void sync(), 30_000);
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'THANPOS_SYNC') void sync();
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      window.clearInterval(timer);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, [online, tenant?.id, sync]);

  return { online, pending, syncing, lastSync, sync };
}
