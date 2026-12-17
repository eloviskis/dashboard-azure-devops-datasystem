// Flow Efficiency na regra do Painel por Time, a mesma da planilha da gestão (configuração da GetNaves, ver
// painelMensal.ts):
// - só Issue e User Story;
// - em cada item, ativo ÷ (ativo + fila); o número do time é a média dos itens, não a soma dos tempos;
// - ativo = Active, Testando QA e Testing; fila = Aguardando/Fazendo code review, Aguardando QA e CodeReview.
//   Os outros status (New, Para desenvolver, pós-entrega...) ficam fora da conta.
// A base é o timeInStatusDays, do histórico real de transição de estado do Azure DevOps
// (feed Analytics WorkItemRevisions — ver backend/services/stateHistory.js), não de estimativa.
import type { WorkItem } from '../types.ts';
import { COMPLETED_STATES } from './metrics.ts';
import { ESTADOS_ATIVOS, ESTADOS_FILA, TIPOS_FLUXO_CT, eficienciaItem } from './painelMensal.ts';

export type StatusBucket = 'active' | 'wait' | 'excluded';

export function classifyStatus(status: string): StatusBucket {
  const s = status.toLowerCase().trim();
  if (ESTADOS_ATIVOS.includes(s)) return 'active';
  if (ESTADOS_FILA.includes(s)) return 'wait';
  return 'excluded';
}

export interface TeamFlowEfficiency {
  team: string;
  efficiency: number;   // % — média da eficiência dos itens do time, uma casa (igual ao Painel)
  waitPct: number;      // 100 - efficiency
  activeDays: number;   // média por item
  waitDays: number;     // média por item
  topWaitStatus: string | null;
  topWaitDays: number;  // média por item do maior status de fila
  count: number;
  items: WorkItem[];
}

export interface FlowEfficiencyResult {
  teams: TeamFlowEfficiency[];
  global: { efficiency: number; activeDays: number; waitDays: number; count: number };
  completedItems: WorkItem[];
  statusesByBucket: Record<StatusBucket, string[]>;
}

const avg1 = (total: number, count: number) => Math.round((total / count) * 10) / 10;

export interface ItemFlowTime {
  activeDays: number;   // bruto, sem arredondar — quem exibe arredonda
  waitDays: number;
  efficiency: number;   // % do próprio item, inteiro (só para exibir)
  topWaitStatus: string | null;
  topWaitDays: number;
  waitByStatus: Record<string, number>;
}

// Quebra de um item só: quanto ESTE item pesou em trabalho e em fila (lista que abre ao clicar na barra).
export function splitItemTime(item: WorkItem): ItemFlowTime {
  let activeDays = 0;
  let waitDays = 0;
  const waitByStatus: Record<string, number> = {};

  Object.entries(item.timeInStatusDays || {}).forEach(([status, days]) => {
    const bucket = classifyStatus(status);
    if (bucket === 'active') activeDays += days;
    else if (bucket === 'wait') {
      waitDays += days;
      waitByStatus[status] = (waitByStatus[status] || 0) + days;
    }
  });

  const [topWaitStatus, topWaitDays] = Object.entries(waitByStatus)
    .sort((a, b) => b[1] - a[1])[0] || [null, 0];
  const total = activeDays + waitDays;

  return { activeDays, waitDays, efficiency: total > 0 ? Math.round((activeDays / total) * 100) : 0, topWaitStatus, topWaitDays, waitByStatus };
}

// minItems: time com pouquíssimo item concluído vira ruído estatístico no ranking. Item sem time entra no geral,
// mas não no ranking.
export function computeFlowEfficiency(items: WorkItem[], minItems = 3): FlowEfficiencyResult {
  const completedItems = items.filter(i =>
    COMPLETED_STATES.includes(i.state) && TIPOS_FLUXO_CT.includes(i.type) && eficienciaItem(i) !== null
  );

  const statusesByBucket: Record<StatusBucket, string[]> = { active: [], wait: [], excluded: [] };
  const seen = new Set<string>();
  const teamMap: Record<string, {
    eff: number; active: number; wait: number; count: number;
    items: WorkItem[]; waitByStatus: Record<string, number>;
  }> = {};
  let effTotal = 0, activeTotal = 0, waitTotal = 0;

  completedItems.forEach(item => {
    Object.keys(item.timeInStatusDays || {}).forEach(status => {
      if (seen.has(status)) return;
      seen.add(status);
      statusesByBucket[classifyStatus(status)].push(status);
    });

    const eff = eficienciaItem(item) as number;
    const split = splitItemTime(item);
    effTotal += eff;
    activeTotal += split.activeDays;
    waitTotal += split.waitDays;

    if (!item.team || item.team === 'Sem Time') return;
    const t = teamMap[item.team] ??= { eff: 0, active: 0, wait: 0, count: 0, items: [], waitByStatus: {} };
    t.items.push(item);
    t.count++;
    t.eff += eff;
    t.active += split.activeDays;
    t.wait += split.waitDays;
    Object.entries(split.waitByStatus).forEach(([status, days]) => {
      t.waitByStatus[status] = (t.waitByStatus[status] || 0) + days;
    });
  });

  const teams = Object.entries(teamMap)
    .filter(([, d]) => d.count >= minItems)
    .map(([team, d]) => {
      const [topWaitStatus, topWaitTotal] = Object.entries(d.waitByStatus)
        .sort((a, b) => b[1] - a[1])[0] || [null, 0];
      const efficiency = avg1(d.eff, d.count);
      return {
        team,
        efficiency,
        waitPct: avg1(100 - efficiency, 1),
        activeDays: avg1(d.active, d.count),
        waitDays: avg1(d.wait, d.count),
        topWaitStatus,
        topWaitDays: avg1(topWaitTotal, d.count),
        count: d.count,
        items: d.items,
      };
    })
    .sort((a, b) => b.efficiency - a.efficiency);

  Object.values(statusesByBucket).forEach(list => list.sort((a, b) => a.localeCompare(b, 'pt-BR')));

  const n = completedItems.length;
  return {
    teams,
    global: {
      efficiency: n > 0 ? avg1(effTotal, n) : 0,
      activeDays: n > 0 ? avg1(activeTotal, n) : 0,
      waitDays: n > 0 ? avg1(waitTotal, n) : 0,
      count: n,
    },
    completedItems,
    statusesByBucket,
  };
}
