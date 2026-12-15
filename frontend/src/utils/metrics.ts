import type { WorkItem } from '../types.ts';

export const COMPLETED_STATES = ['Done', 'Concluído', 'Closed', 'Fechado', 'Finished', 'Resolved', 'Pronto'];
export const IN_PROGRESS_STATES = ['Active', 'Ativo', 'Em Progresso', 'Para Desenvolver', 'Aguardando Code Review', 'Fazendo Code Review', 'Aguardando QA', 'Testando QA'];

/**
 * Calcula o percentil de um array SORTED de números.
 * Fórmula: nearest-rank method. Ex: getPercentile(sorted, 0.85) = P85
 */
export const getPercentile = (sorted: number[], p: number): number => {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil(sorted.length * p) - 1;
  return sorted[Math.max(0, idx)];
};

// P85 (nearest-rank, uma casa decimal), a medida oficial de cycle time. Igual ao cabeçalho "85% Percentil" da planilha.
// Sensível a fechamentos em massa: itens antigos fechados de uma vez entram no P85 do mês.
export const p85 = (valores: number[]): number | null => {
  if (valores.length === 0) return null;
  const s = [...valores].sort((a, b) => a - b);
  return Math.round(getPercentile(s, 0.85) * 10) / 10;
};

export const calculatePerformanceMetrics = (workItems: WorkItem[]) => {
  const completed = workItems.filter(item => COMPLETED_STATES.includes(item.state));
  const inProgress = workItems.filter(item => IN_PROGRESS_STATES.includes(item.state));

  // Só quem tem cycle time — contar o item sem valor como 0 puxava a média pra baixo.
  const comCycleTime = completed.filter(item => item.cycleTime != null);
  const cycleTimes = comCycleTime.map(item => item.cycleTime as number);
  const avgCycleTime = cycleTimes.length > 0 ? (cycleTimes.reduce((a, b) => a + b, 0) / cycleTimes.length).toFixed(1) : '0';

  return {
    total: workItems.length,
    completed: completed.length,
    inProgress: inProgress.length,
    avgCycleTime,
    p85CycleTime: p85(cycleTimes),
    comCycleTime,
  };
};

export const calculateQualityMetrics = (workItems: WorkItem[]) => {
    const qualityItems = workItems.filter(item => item.type === 'Bug' || item.type === 'Issue');
    
    const openBugs = qualityItems.filter(item => item.type === 'Bug' && !COMPLETED_STATES.includes(item.state)).length;
    const openIssues = qualityItems.filter(item => item.type === 'Issue' && !COMPLETED_STATES.includes(item.state)).length;

    const resolvedQualityItems = qualityItems.filter(item => COMPLETED_STATES.includes(item.state) && item.cycleTime != null);
    
    const totalResolutionTime = resolvedQualityItems.reduce((acc, item) => {
        return acc + (item.cycleTime || 0);
    }, 0);

    const avgResolutionTime = resolvedQualityItems.length > 0 ? (totalResolutionTime / resolvedQualityItems.length).toFixed(1) : '0';

    return {
        openBugs,
        openIssues,
        avgResolutionTime,
    };
};
