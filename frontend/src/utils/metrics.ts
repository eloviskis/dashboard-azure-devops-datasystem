import { addWeeks, startOfWeek } from 'date-fns';
import type { WorkItem } from '../types.ts';

export const COMPLETED_STATES = ['Done', 'Concluído', 'Closed', 'Fechado', 'Finished', 'Resolved', 'Pronto'];
// Em andamento = o Doing do Cycle Time (ESTADOS_DOING em backend/services/painelPorTimeDigest.js), com as duas grafias
// que existem no Azure DevOps ("Aguardando code review" é a dos itens abertos hoje). "Para desenvolver" é To Do, não WIP.
export const IN_PROGRESS_STATES = ['Active', 'Ativo', 'Em Progresso', 'Aguardando code review', 'Aguardando Code Review',
  'Fazendo code review', 'Fazendo Code Review', 'Aguardando QA', 'Testando QA', 'Testing', 'CodeReview'];

// Impedido agora: campo Impedimento marcado ou tag [IMPEDIMENTO], só em item aberto. O campo continua true depois de
// fechado em tipos cujo formulário nem mostra o campo. Mesma regra de backend/services/impedimentoDesde.js.
export const estaImpedido = (item: WorkItem) => !COMPLETED_STATES.includes(item.state)
  && (item.impedimento === true || /IMPEDIMENTO/i.test([item.tags ?? []].flat().join(';')));

// Backlog = New (e a grafia "Novo"): os times põem ali tudo que ainda não começou, inclusive pedido solto de anos.
export const ESTADOS_BACKLOG = ['New', 'Novo'];
// "Ignorar backlog (New)": tira os itens que estão em New e desconta do Lead Time e do tempo por status os dias que os
// outros passaram em New, para a liderança ver o cálculo sem a espera no backlog. Não mexe nos itens originais.
// ponytail: item sem histórico de status fica com o Lead Time cheio, e a idade dos abertos segue contada da criação.
export function semBacklogNew(items: WorkItem[]): WorkItem[] {
  return items.filter(i => !ESTADOS_BACKLOG.includes(i.state)).map(i => {
    const tempos = i.timeInStatusDays;
    const diasEmNew = ESTADOS_BACKLOG.reduce((s, e) => s + (tempos?.[e] ?? 0), 0);
    if (!tempos || !diasEmNew) return i;
    return {
      ...i,
      timeInStatusDays: Object.fromEntries(Object.entries(tempos).filter(([e]) => !ESTADOS_BACKLOG.includes(e))),
      leadTime: typeof i.leadTime === 'number' ? Math.max(0, Math.ceil(i.leadTime - diasEmNew)) : i.leadTime,
    };
  });
}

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

// Itens concluídos por semana (segunda a domingo), de `inicio` (ou da 1ª entrega) até `fim`, com as semanas sem
// entrega no meio. Sem as semanas zeradas, o histograma de vazão e o Monte Carlo saem otimistas.
export const entregasPorSemana = (items: WorkItem[], inicio?: Date | null, fim: Date = new Date()) => {
  const concluidos = items.filter(i => COMPLETED_STATES.includes(i.state) && i.closedDate);
  const primeira = concluidos.reduce((m, i) => Math.min(m, new Date(i.closedDate as string).getTime()), Infinity);
  const de = inicio ?? (primeira === Infinity ? null : new Date(primeira));
  if (!de || de > fim) return [];
  const semanas: { semana: Date; itens: WorkItem[] }[] = [];
  for (let s = startOfWeek(de, { weekStartsOn: 1 }); s <= fim; s = addWeeks(s, 1)) semanas.push({ semana: s, itens: [] });
  const SEMANA_MS = 7 * 24 * 60 * 60 * 1000;
  for (const i of concluidos) {
    const fechado = new Date(i.closedDate as string);
    if (fechado < de || fechado > fim) continue; // a 1ª e a última semana podem começar/terminar fora da janela
    const idx = Math.round((startOfWeek(fechado, { weekStartsOn: 1 }).getTime() - semanas[0].semana.getTime()) / SEMANA_MS);
    semanas[idx]?.itens.push(i);
  }
  return semanas;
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
