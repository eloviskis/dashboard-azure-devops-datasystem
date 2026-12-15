import { useState, useEffect, useCallback, useRef } from 'react';
import { WorkItem } from '../types.ts';
import { getWorkItems, getLastSyncStatus, triggerFullSync } from '../services/azureDevOpsService.ts';

export interface SyncStatus {
    syncTime: string;
    sync_time?: string;
    status: 'success' | 'error' | 'warning' | 'No sync yet';
    work_items?: number;
    message?: string;
}


export const useAzureDevOpsData = (isAuthenticated: boolean = true) => {
  const [workItems, setWorkItems] = useState<WorkItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);
  const [lastSyncStatus, setLastSyncStatus] = useState<SyncStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  // Versão dos dados na tela: última alteração sincronizada + total de itens, de /api/sync/status (consulta leve).
  const versao = useRef<string | null>(null);

  // /api/items pesa uns 8 MB: só baixa de novo quando a sync trouxe dado novo (a versão mudou). Antes baixava a cada
  // 5 minutos, mudando ou não — 12 vezes por hora por aba aberta; agora umas 2 (a sync roda a cada 30 minutos).
  const fetchData = useCallback(async (isInitial = false) => {
    try {
      if (isInitial) setError(null);
      const syncStatus = await getLastSyncStatus();
      setLastSyncStatus(syncStatus);
      const nova = `${syncStatus.syncTime}|${syncStatus.work_items ?? ''}`;
      if (nova === versao.current) return;

      const data = await getWorkItems();
      // Lista vazia = falha ao baixar (getWorkItems engole o erro): mantém o que já está na tela e tenta de novo na
      // próxima conferência, sem guardar a versão.
      if (data.length === 0) return;
      versao.current = nova;
      setWorkItems(data);
    } catch (e) {
      setError(e instanceof Error ? e : new Error('An unknown error occurred'));
    } finally {
      if (isInitial) setLoading(false);
    }
  }, []);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      await triggerFullSync();
      // Aguarda para o backend processar os dados
      await new Promise(resolve => setTimeout(resolve, 5000));
      await fetchData();
    } catch (e) {
      console.error('Sync error:', e);
    } finally {
      setSyncing(false);
    }
  }, [fetchData]);

  useEffect(() => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    fetchData(true);
    // Com a aba do navegador escondida não confere nada; quando ela volta a aparecer, confere na hora.
    const conferir = () => { if (document.visibilityState === 'visible') fetchData(); };
    const interval = setInterval(conferir, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', conferir);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', conferir);
    };
  }, [fetchData, isAuthenticated]);

  return { workItems, loading, error, lastSyncStatus, syncing, handleSync };
};
