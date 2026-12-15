import React, { useMemo, useState } from 'react';
import { WorkItem } from '../types';
import { CHART_COLORS } from '../constants';
import ChartInfoLamp from './ChartInfoLamp';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, LabelList,
  XAxis, YAxis, Tooltip, CartesianGrid, Legend, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis
} from 'recharts';
import { format, subDays, subMonths, eachWeekOfInterval, endOfWeek, eachMonthOfInterval, endOfMonth, eachYearOfInterval, endOfYear, isWithinInterval, addDays } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { computeTopBottlenecksByTeam } from '../utils/bottleneckTop.ts';
import { COMPLETED_STATES, IN_PROGRESS_STATES, p85 } from '../utils/metrics.ts';
import { METAS_PADRAO, TIPOS_FLUXO_CT, bugProducao, faixaDoTime, noThroughputGeral } from '../utils/painelMensal.ts';
import { EmptyState } from './ChartStates.tsx';
import AgingItemsCard from './AgingItemsCard.tsx';

// data = itens do período pela data de conclusão/movimentação; criados = itens abertos no período (base dos Bugs,
// que contam pela data de abertura, como no Painel por Time).
interface Props { data: WorkItem[]; criados: WorkItem[]; }

// Cycle Time oficial: P85 das Issues e User Stories concluídas, regra do Painel por Time.
const doCycleTime = (i: WorkItem) => COMPLETED_STATES.includes(i.state) && TIPOS_FLUXO_CT.includes(i.type) && i.cycleTime != null;

interface ModalData {
  title: string;
  items: WorkItem[];
  color: string;
}

const AZURE_DEVOPS_BASE_URL = 'https://dev.azure.com/datasystemsoftwares/USE/_workitems/edit';

const ItemListModal: React.FC<{ data: ModalData | null; onClose: () => void }> = ({ data, onClose }) => {
  if (!data) return null;
  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-ds-navy border border-ds-border rounded-lg shadow-2xl max-w-4xl w-full mx-4 max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="p-4 rounded-t-lg flex justify-between items-center" style={{ backgroundColor: data.color }}>
          <h2 className="text-white font-bold text-lg">{data.title}</h2>
          <button onClick={onClose} className="text-white hover:text-gray-200 text-2xl font-bold leading-none">×</button>
        </div>
        <div className="p-4 overflow-y-auto flex-1">
          <div className="text-ds-text mb-3 text-sm">
            Total: <span className="font-bold text-white">{data.items.length}</span> itens
          </div>
          {data.items.length === 0 ? (
            <div className="text-ds-text text-center py-8">Nenhum item encontrado</div>
          ) : (
            <ul className="space-y-2">
              {data.items.map((item, idx) => (
                <li key={item.workItemId || idx} className="bg-ds-dark-blue border border-ds-border rounded-lg p-3 hover:border-ds-green transition-colors">
                  <div className="flex items-start gap-3">
                    <span className="text-xs font-mono px-2 py-1 rounded shrink-0 text-white" style={{ backgroundColor: data.color }}>
                      #{item.workItemId}
                    </span>
                    <div className="flex-1 min-w-0">
                      <a href={item.url || `${AZURE_DEVOPS_BASE_URL}/${item.workItemId}`} target="_blank" rel="noopener noreferrer" className="text-white hover:text-ds-green font-medium block truncate mb-1" title={item.title}>
                        {item.title}
                      </a>
                      <div className="grid grid-cols-2 gap-1 text-xs text-ds-text">
                        <div>👤 {item.assignedTo || 'Não atribuído'}</div>
                        <div>👥 {item.team || 'Sem time'}</div>
                        <div>🏷️ {item.type}</div>
                        <div>📊 {item.state}</div>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="p-4 border-t border-ds-border">
          <button onClick={onClose} className="w-full bg-ds-border hover:bg-ds-green text-white py-2 px-4 rounded-lg transition-colors">Fechar</button>
        </div>
      </div>
    </div>
  );
};
const TEAM_COLORS = ['#64FFDA', '#47C5FB', '#F6E05E', '#B794F4', '#F56565', '#ED8936', '#68D391', '#FC8181', '#63B3ED', '#D6BCFA'];

type ThroughputGroupMode = 'weekly' | 'biweekly' | 'monthly' | 'yearly';

const ExecutiveHomeDashboard: React.FC<Props> = ({ data, criados }) => {
  const [throughputGroupMode, setThroughputGroupMode] = useState<ThroughputGroupMode>('weekly');
  const [modalData, setModalData] = useState<ModalData | null>(null);

  // Todos os status de gargalo por time (média de dias por item concluído; pós-entrega fora)
  const bottleneckAll = useMemo(() => computeTopBottlenecksByTeam(data, Number.MAX_SAFE_INTEGER), [data]);

  // Status observados no período, do que mais pesa pro que menos pesa. A cor de cada status é fixa por
  // esta ordem, então não muda quando o filtro esconde outros status.
  const gargaloStatuses = useMemo(() => {
    const totals = new Map<string, number>();
    for (const t of bottleneckAll) for (const s of t.top) totals.set(s.status, (totals.get(s.status) || 0) + s.avgDays);
    return [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
  }, [bottleneckAll]);
  const gargaloColor = (status: string) => CHART_COLORS.palette[gargaloStatuses.indexOf(status) % CHART_COLORS.palette.length];

  // Filtro: guarda só os status ESCONDIDOS. Vazio = todos aparecem, e status novos entram sozinhos.
  const [hiddenGargaloStatuses, setHiddenGargaloStatuses] = useState<Set<string>>(new Set());
  const visibleGargaloStatuses = useMemo(
    () => gargaloStatuses.filter(s => !hiddenGargaloStatuses.has(s)),
    [gargaloStatuses, hiddenGargaloStatuses]
  );
  const toggleGargaloStatus = (status: string) => setHiddenGargaloStatuses(prev => {
    const next = new Set(prev);
    if (next.has(status)) next.delete(status); else next.add(status);
    return next;
  });

  // Times observados nos gargalos, em ordem alfabética (lista do filtro).
  const gargaloTeams = useMemo(
    () => [...new Set(bottleneckAll.map(t => t.team))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [bottleneckAll]
  );
  // Filtro de time: guarda só os times ESCONDIDOS. Vazio = todos aparecem, time novo entra sozinho.
  const [hiddenGargaloTeams, setHiddenGargaloTeams] = useState<Set<string>>(new Set());
  const toggleGargaloTeam = (team: string) => setHiddenGargaloTeams(prev => {
    const next = new Set(prev);
    if (next.has(team)) next.delete(team); else next.add(team);
    return next;
  });

  // Uma linha por time com a média de cada status visível; times ordenados pelo total visível
  const gargaloChartData = useMemo(() => bottleneckAll
    .filter(t => !hiddenGargaloTeams.has(t.team))
    .map(t => {
      const row: Record<string, any> = { team: t.team, count: t.count, items: t.items, total: 0 };
      for (const s of t.top) {
        if (hiddenGargaloStatuses.has(s.status)) continue;
        row[s.status] = s.avgDays;
        row.total += s.avgDays;
      }
      return row;
    })
    .filter(r => r.total > 0)
    .sort((a, b) => b.total - a.total),
  [bottleneckAll, hiddenGargaloStatuses, hiddenGargaloTeams]);

  // Clique num segmento: itens concluídos do time que de fato passaram pelo status clicado
  const openGargaloModal = (d: any, status: string) => {
    const row = d.payload ?? d;
    const items = ((row.items || []) as WorkItem[]).filter(i => (i.timeInStatusDays?.[status] || 0) > 0);
    setModalData({ title: `Gargalo "${status}" — ${row.team}`, items, color: gargaloColor(status) });
  };

  const GargaloTooltip = ({ active, payload }: any) => {
    if (!active || !payload?.length) return null;
    const d = payload[0].payload;
    const rows = visibleGargaloStatuses
      .filter(s => (d[s] || 0) > 0)
      .map(s => ({ s, days: d[s] as number }))
      .sort((a, b) => b.days - a.days);
    return (
      <div className="chart-tooltip">
        <p className="chart-tooltip-title">{d.team}</p>
        {rows.map(r => (
          <p key={r.s} style={{ color: gargaloColor(r.s) }}>{r.s}: <strong>{r.days} dias/item</strong></p>
        ))}
        <p className="chart-tooltip-subtle">{d.count} itens concluídos no período — clique num segmento para ver os itens</p>
      </div>
    );
  };

  // Health Score por time. Item sem time fica fora do ranking.
  const teamHealth = useMemo(() => {
    const teams: Record<string, WorkItem[]> = {};
    data.forEach(item => {
      if (!item.team || item.team === 'Sem Time') return;
      (teams[item.team] ??= []).push(item);
    });

    return Object.entries(teams).map(([team, items]) => {
      const completed = items.filter(i => COMPLETED_STATES.includes(i.state));
      const inProg = items.filter(i => IN_PROGRESS_STATES.includes(i.state));
      const bugs = items.filter(i => i.type === 'Bug');
      const ctP85 = p85(items.filter(doCycleTime).map(i => i.cycleTime as number));
      const throughput = completed.length;
      const wip = inProg.length;
      const bugRate = items.length > 0 ? (bugs.length / items.length) * 100 : 0;
      const completionRate = items.length > 0 ? (completed.length / items.length) * 100 : 0;

      // Health score: throughput (25%) + cycle time (25%) + bugs internos (25%) + conclusão (25%).
      // Cycle Time: P85 do time contra a meta do Painel (≤ 34 dias; Sustentação ≤ 12). Até a meta = 100; até 1,5× a
      // meta = 50; acima = 20; time sem Issue/User Story concluída = 50 (neutro).
      const metaCT = faixaDoTime(METAS_PADRAO.cycle, team).max ?? 34;
      const ctScore = ctP85 == null ? 50 : ctP85 <= metaCT ? 100 : ctP85 <= metaCT * 1.5 ? 50 : 20;
      const bugScore = bugRate <= 5 ? 100 : bugRate <= 15 ? 70 : bugRate <= 30 ? 40 : 10;
      const completionScore = completionRate >= 80 ? 100 : completionRate >= 60 ? 70 : completionRate >= 40 ? 40 : 10;
      const throughputScore = throughput >= 20 ? 100 : throughput >= 10 ? 70 : throughput >= 5 ? 40 : 10;
      const healthScore = Math.round((ctScore + bugScore + completionScore + throughputScore) / 4);

      return {
        team,
        throughput,
        wip,
        ctP85,
        bugRate: Math.round(bugRate * 10) / 10,
        completionRate: Math.round(completionRate * 10) / 10,
        healthScore, ctScore, bugScore, completionScore, throughputScore,
        total: items.length,
        items,
      };
    }).sort((a, b) => b.healthScore - a.healthScore);
  }, [data]);

  // KPIs gerais
  const kpis = useMemo(() => {
    const total = data.length;
    const completedItems = data.filter(i => COMPLETED_STATES.includes(i.state));
    const wipItems = data.filter(i => IN_PROGRESS_STATES.includes(i.state));
    const throughputItems = data.filter(noThroughputGeral);
    const bugsProducao = criados.filter(bugProducao);
    const bugsInternos = criados.filter(i => i.type === 'Bug');
    const ctItems = data.filter(doCycleTime);
    return {
      total, completed: completedItems.length, wip: wipItems.length,
      completedItems, wipItems, throughputItems, bugsProducao, bugsInternos, ctItems,
      ctP85: p85(ctItems.map(i => i.cycleTime as number)),
      completionRate: total > 0 ? Math.round((completedItems.length / total) * 1000) / 10 : 0,
    };
  }, [data, criados]);

  // Throughput trend (configurable period)
  const throughputTrend = useMemo(() => {
    const now = new Date();
    
    if (throughputGroupMode === 'weekly') {
      const start = subDays(now, 56);
      const weeks = eachWeekOfInterval({ start, end: now }, { weekStartsOn: 1 });
      return weeks.map(weekStart => {
        const wEnd = endOfWeek(weekStart, { weekStartsOn: 1 });
        const completedInWeek = data.filter(item => {
          if (!noThroughputGeral(item)) return false;
          const closed = item.closedDate ? new Date(item.closedDate as string) : null;
          return closed && closed >= weekStart && closed <= wEnd;
        });
        return { period: format(weekStart, 'dd/MM', { locale: ptBR }), throughput: completedInWeek.length, items: completedInWeek };
      });
    }

    if (throughputGroupMode === 'biweekly') {
      const start = subMonths(now, 6);
      const periods: { start: Date; end: Date }[] = [];
      let cursor = new Date(start);
      while (cursor < now) {
        const periodEnd = addDays(cursor, 13);
        periods.push({ start: new Date(cursor), end: periodEnd > now ? now : periodEnd });
        cursor = addDays(cursor, 14);
      }
      return periods.map(({ start, end }) => {
        const completedInPeriod = data.filter(item => {
          if (!noThroughputGeral(item)) return false;
          const closed = item.closedDate ? new Date(item.closedDate as string) : null;
          return closed && isWithinInterval(closed, { start, end });
        });
        return { period: `${format(start, 'dd/MM')}-${format(end, 'dd/MM')}`, throughput: completedInPeriod.length, items: completedInPeriod };
      });
    }

    if (throughputGroupMode === 'monthly') {
      const start = subMonths(now, 12);
      const months = eachMonthOfInterval({ start, end: now });
      return months.map(monthStart => {
        const monthEnd = endOfMonth(monthStart);
        const completedInMonth = data.filter(item => {
          if (!noThroughputGeral(item)) return false;
          const closed = item.closedDate ? new Date(item.closedDate as string) : null;
          return closed && isWithinInterval(closed, { start: monthStart, end: monthEnd });
        });
        return { period: format(monthStart, 'MMM/yy', { locale: ptBR }), throughput: completedInMonth.length, items: completedInMonth };
      });
    }

    // yearly
    const start = subMonths(now, 36);
    try {
      const years = eachYearOfInterval({ start, end: now });
      return years.map(yearStart => {
        const yearEnd = endOfYear(yearStart);
        const completedInYear = data.filter(item => {
          if (!noThroughputGeral(item)) return false;
          const closed = item.closedDate ? new Date(item.closedDate as string) : null;
          return closed && isWithinInterval(closed, { start: yearStart, end: yearEnd });
        });
        return { period: format(yearStart, 'yyyy'), throughput: completedInYear.length, items: completedInYear };
      });
    } catch { return []; }
  }, [data, throughputGroupMode]);

  // Type distribution
  const typeDistribution = useMemo(() => {
    const map: Record<string, WorkItem[]> = {};
    data.forEach(item => { if (!map[item.type]) map[item.type] = []; map[item.type].push(item); });
    const colors: Record<string, string> = {
      'Product Backlog Item': '#64FFDA', Bug: '#F56565', Task: '#47C5FB',
      'User Story': '#B794F4', Feature: '#F6E05E', Eventuality: '#ED8936', Issue: '#FC8181',
    };
    return Object.entries(map)
      .map(([type, items]) => ({ type, count: items.length, pct: Math.round((items.length / data.length) * 100), color: colors[type] || '#8892B0', items }))
      .sort((a, b) => b.count - a.count);
  }, [data]);

  // Radar dos 5 primeiros: cada eixo é a nota (0–100) que entra no Health Score, então todos têm a mesma escala.
  const radarData = useMemo(() => {
    const top5 = teamHealth.slice(0, 5);
    const eixos: [string, (t: typeof teamHealth[number]) => number][] = [
      ['Health Score', t => t.healthScore], ['Throughput', t => t.throughputScore], ['Cycle Time P85', t => t.ctScore],
      ['Bugs internos', t => t.bugScore], ['Conclusão', t => t.completionScore],
    ];
    return eixos.map(([metric, nota]) => ({ metric, ...Object.fromEntries(top5.map(t => [t.team, nota(t)])) }));
  }, [teamHealth]);

  const top5Teams = teamHealth.slice(0, 5);

  return (
    <div className="space-y-6">
      <ItemListModal data={modalData} onClose={() => setModalData(null)} />
      {/* Executive KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4">
        {[
          { label: 'Total de Itens', value: kpis.total, color: 'text-ds-light-text', items: data, modalColor: '#8892B0', info: 'Itens do período (concluídos pela data de conclusão, os outros pela última movimentação).' },
          { label: 'Concluídos', value: kpis.completed, color: 'text-ds-green', items: kpis.completedItems, modalColor: '#64FFDA', info: 'Todos os tipos, inclusive Task e Bug.' },
          { label: 'Throughput geral', value: kpis.throughputItems.length, color: 'text-ds-green', items: kpis.throughputItems, modalColor: '#64FFDA', info: 'Issue, User Story e Eventuality concluídas pelos times do departamento (Sustentação, Franquia, Tático, Wakanda e Boltz).' },
          { label: 'Em Progresso', value: kpis.wip, color: 'text-blue-400', items: kpis.wipItems, modalColor: '#47C5FB', info: 'Itens no Doing: Active, code review, Aguardando QA e Testando QA.' },
          { label: 'Cycle Time P85', value: kpis.ctP85 != null ? `${kpis.ctP85}d` : '–', color: 'text-yellow-400', items: kpis.ctItems, modalColor: '#F6E05E', info: 'Regra do Painel por Time: 85% das Issues e User Stories concluídas levaram até esse número de dias corridos desde o início do Doing.' },
          { label: 'Bugs Produção', value: kpis.bugsProducao.length, color: 'text-red-400', items: kpis.bugsProducao, modalColor: '#F56565', info: 'Critério da gestão: Issue de cliente do tipo Correção, aberta no período.' },
          { label: 'Bugs internos', value: kpis.bugsInternos.length, color: 'text-orange-400', items: kpis.bugsInternos, modalColor: '#ED8936', info: 'Tipo Bug aberto no período: o que o QA pegou antes de produção (Índice de Retrabalho do Painel).' },
          { label: 'Conclusão', value: `${kpis.completionRate}%`, color: kpis.completionRate >= 60 ? 'text-green-400' : 'text-orange-400', items: kpis.completedItems, modalColor: '#64FFDA', info: 'Concluídos ÷ total de itens do período.' },
        ].map(kpi => (
          <button
            type="button"
            key={kpi.label}
            title={kpi.info}
            className="bg-ds-navy p-3 rounded-lg border border-ds-border text-center cursor-pointer hover:border-ds-green transition-colors"
            onClick={() => setModalData({ title: kpi.label, items: kpi.items, color: kpi.modalColor })}
          >
            <p className="text-ds-text text-xs">{kpi.label}</p>
            <p className={`text-xl font-bold ${kpi.color}`}>{kpi.value}</p>
          </button>
        ))}
      </div>
      <p className="text-ds-text text-xs -mt-3">
        Mesmas regras do Painel por Time: Cycle Time P85 de Issue e User Story; Bugs Produção no critério da gestão e Bugs internos
        pela data de abertura. Passe o mouse num número para ver a regra; clique para ver os itens.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Throughput Trend */}
        <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
          <h3 className="text-ds-light-text font-bold text-lg mb-4">📈 Throughput geral
            {throughputGroupMode === 'weekly' && ' Semanal'}
            {throughputGroupMode === 'biweekly' && ' Quinzenal'}
            {throughputGroupMode === 'monthly' && ' Mensal'}
            {throughputGroupMode === 'yearly' && ' Anual'}
          </h3>
          <ChartInfoLamp info="Throughput geral: Issue, User Story e Eventuality concluídas pelos times do departamento (Sustentação, Franquia, Tático, Wakanda e Boltz). Mostra aceleração ou desaceleração das entregas." />
          <div className="flex items-center gap-2 mb-4">
            {[
              { value: 'weekly' as ThroughputGroupMode, label: 'Semanal' },
              { value: 'biweekly' as ThroughputGroupMode, label: 'Quinzenal' },
              { value: 'monthly' as ThroughputGroupMode, label: 'Mensal' },
              { value: 'yearly' as ThroughputGroupMode, label: 'Anual' },
            ].map(opt => (
              <button
                key={opt.value}
                onClick={() => setThroughputGroupMode(opt.value)}
                className={`px-3 py-1.5 text-xs rounded-md font-medium transition-colors ${throughputGroupMode === opt.value ? 'bg-ds-green text-ds-dark-blue' : 'bg-ds-muted/20 text-ds-text hover:bg-ds-muted/40'}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <ResponsiveContainer width="100%" height={250}>
            <LineChart
              data={throughputTrend}
              className="cursor-pointer"
              onClick={(e: any) => {
                const p = e?.activePayload?.[0]?.payload;
                if (p?.items?.length) setModalData({ title: `Itens concluídos — ${p.period}`, items: p.items, color: '#64FFDA' });
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} />
              <XAxis dataKey="period" stroke={CHART_COLORS.text} tick={{ fontSize: 11 }} />
              <YAxis stroke={CHART_COLORS.text} />
              <Tooltip contentStyle={{ backgroundColor: '#0a192f', border: '1px solid #64ffda', borderRadius: '8px', color: '#e6f1ff', padding: '10px 14px' }} labelStyle={{ color: '#64ffda', fontWeight: 'bold' }} itemStyle={{ color: '#e6f1ff' }} />
              <Line type="monotone" dataKey="throughput" name="Throughput geral" stroke="#64FFDA" strokeWidth={2} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Type Distribution */}
        <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
          <h3 className="text-ds-light-text font-bold text-lg mb-4">📦 Distribuição por Tipo</h3>
          <ChartInfoLamp info="Quantos itens do período há de cada tipo, do mais comum ao menos comum. Mostra o perfil das demandas. Clique numa barra pra ver os itens." />
          <ResponsiveContainer width="100%" height={Math.max(250, typeDistribution.length * 28)}>
            <BarChart data={typeDistribution} layout="vertical" margin={{ left: 10, right: 60 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} horizontal={false} />
              <XAxis type="number" stroke={CHART_COLORS.text} tick={{ fontSize: 11 }} allowDecimals={false} />
              <YAxis type="category" dataKey="type" stroke={CHART_COLORS.text} tick={{ fontSize: 11 }} width={130} />
              <Tooltip cursor={{ fill: 'rgba(100, 255, 218, 0.06)' }} formatter={(v: number, _n: string, p: any) => [`${v} itens (${p.payload.pct}%)`, 'Itens']} contentStyle={{ backgroundColor: '#0a192f', border: '1px solid #64ffda', borderRadius: '8px', color: '#e6f1ff', padding: '10px 14px' }} labelStyle={{ color: '#64ffda', fontWeight: 'bold' }} itemStyle={{ color: '#e6f1ff' }} />
              <Bar dataKey="count" fill="#47C5FB" radius={[0, 4, 4, 0]} cursor="pointer"
                onClick={(entry: any) => setModalData({ title: `Itens do tipo ${entry.type}`, items: entry.items, color: entry.color })}>
                <LabelList dataKey="pct" position="right" formatter={(v: number) => `${v}%`} fill="#e6f1ff" fontSize={11} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Radar Chart - Top 5 Teams */}
      {top5Teams.length > 1 && (
        <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
          <h3 className="text-ds-light-text font-bold text-lg mb-4">🎯 Radar de Saúde − Top {top5Teams.length} Times</h3>
          <ChartInfoLamp info="Os 5 times com maior Health Score, nas notas de 0 a 100 que compõem o Health Score: throughput, Cycle Time P85 contra a meta do Painel, bugs internos e conclusão. Mais longe do centro = melhor." />
          <ResponsiveContainer width="100%" height={400}>
            <RadarChart data={radarData}>
              <PolarGrid stroke={CHART_COLORS.grid} />
              <PolarAngleAxis dataKey="metric" tick={{ fill: '#CCD6F6', fontSize: 11 }} />
              <PolarRadiusAxis tick={{ fill: '#8892B0', fontSize: 10 }} domain={[0, 100]} />
              <Tooltip contentStyle={{ backgroundColor: '#0a192f', border: '1px solid #64ffda', borderRadius: '8px', color: '#e6f1ff', padding: '10px 14px' }} labelStyle={{ color: '#64ffda', fontWeight: 'bold' }} itemStyle={{ color: '#e6f1ff' }} />
              <Legend />
              {top5Teams.map((team, i) => (
                <Radar key={team.team} name={team.team} dataKey={team.team} stroke={TEAM_COLORS[i]} fill={TEAM_COLORS[i]} fillOpacity={0.15} />
              ))}
            </RadarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Gargalos por time e status — todos os status, com filtro */}
      <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
        <h3 className="text-ds-light-text font-bold text-lg mb-4">⏳ Gargalos por time e status</h3>
        <ChartInfoLamp info="Por time, quanto tempo os itens concluídos no período ficaram em cada status — média de dias por item (soma dos dias no status ÷ total de itens concluídos do time). Filas de espera contam como gargalo; status pós-entrega (Finished, Closed, Resolved...) não entram. Use os botões para escolher quais status aparecem." />
        <div className="flex flex-wrap gap-2 mb-4">
          <details className="relative inline-block">
            <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden select-none px-3 py-1.5 rounded-md border border-ds-border text-xs text-ds-light-text hover:bg-ds-border/50 transition-colors">
              Status: {visibleGargaloStatuses.length} de {gargaloStatuses.length} ▾
            </summary>
            <div className="absolute z-20 mt-2 w-72 max-h-80 overflow-y-auto bg-ds-navy border border-ds-border rounded-lg shadow-xl p-3">
              <div className="flex gap-4 mb-2 pb-2 border-b border-ds-border text-xs">
                <button type="button" onClick={() => setHiddenGargaloStatuses(new Set())} className="text-ds-green hover:underline">Marcar todos</button>
                <button type="button" onClick={() => setHiddenGargaloStatuses(new Set(gargaloStatuses))} className="text-ds-text hover:underline">Desmarcar todos</button>
              </div>
              {gargaloStatuses.map(s => (
                <label key={s} className="flex items-center gap-2 py-1 text-xs text-ds-light-text cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!hiddenGargaloStatuses.has(s)}
                    onChange={() => toggleGargaloStatus(s)}
                    className="accent-ds-green w-4 h-4 shrink-0"
                  />
                  <span className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: gargaloColor(s) }} />
                  <span className="truncate">{s}</span>
                </label>
              ))}
            </div>
          </details>
          <details className="relative inline-block">
            <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden select-none px-3 py-1.5 rounded-md border border-ds-border text-xs text-ds-light-text hover:bg-ds-border/50 transition-colors">
              Time: {gargaloTeams.length - hiddenGargaloTeams.size} de {gargaloTeams.length} ▾
            </summary>
            <div className="absolute z-20 mt-2 w-64 max-h-80 overflow-y-auto bg-ds-navy border border-ds-border rounded-lg shadow-xl p-3">
              <div className="flex gap-4 mb-2 pb-2 border-b border-ds-border text-xs">
                <button type="button" onClick={() => setHiddenGargaloTeams(new Set())} className="text-ds-green hover:underline">Marcar todos</button>
                <button type="button" onClick={() => setHiddenGargaloTeams(new Set(gargaloTeams))} className="text-ds-text hover:underline">Desmarcar todos</button>
              </div>
              {gargaloTeams.map(t => (
                <label key={t} className="flex items-center gap-2 py-1 text-xs text-ds-light-text cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!hiddenGargaloTeams.has(t)}
                    onChange={() => toggleGargaloTeam(t)}
                    className="accent-ds-green w-4 h-4 shrink-0"
                  />
                  <span className="truncate">{t}</span>
                </label>
              ))}
            </div>
          </details>
        </div>
        {visibleGargaloStatuses.length === 0 ? (
          <EmptyState message="Selecione pelo menos um status para ver os gargalos." />
        ) : gargaloTeams.length - hiddenGargaloTeams.size === 0 ? (
          <EmptyState message="Selecione pelo menos um time para ver os gargalos." />
        ) : gargaloChartData.length === 0 ? (
          <EmptyState message="Nenhum time com itens concluídos suficientes no período (mínimo de 3 por time)." />
        ) : (
          <ResponsiveContainer width="100%" height={Math.max(260, gargaloChartData.length * 40)}>
            <BarChart data={gargaloChartData} layout="vertical" margin={{ left: 110, right: 30 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} />
              <XAxis type="number" stroke={CHART_COLORS.text} tick={{ fontSize: 11 }} unit=" d" />
              <YAxis type="category" dataKey="team" stroke={CHART_COLORS.text} tick={{ fontSize: 11 }} width={105} />
              <Tooltip content={<GargaloTooltip />} cursor={{ fill: 'rgba(100, 255, 218, 0.06)' }} />
              {visibleGargaloStatuses.map(s => (
                <Bar key={s} dataKey={s} name={s} stackId="g" fill={gargaloColor(s)} cursor="pointer" onClick={(d: any) => openGargaloModal(d, s)} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Team Health Table */}
      <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
        <h3 className="text-ds-light-text font-bold text-lg mb-4">🏥 Health Score por Time</h3>
        <ChartInfoLamp info="Health Score: média de 4 notas (25% cada) — throughput; Cycle Time P85 contra a meta do Painel (até a meta = 100, até 1,5× = 50); % de bugs internos nos itens do time; taxa de conclusão. Quanto maior, mais saudável o time. Itens sem time ficam fora." />
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left text-ds-text">
            <thead className="text-xs text-ds-light-text uppercase bg-ds-navy/50">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Health</th>
                <th className="px-4 py-3">Throughput</th>
                <th className="px-4 py-3">WIP</th>
                <th className="px-4 py-3">CT P85</th>
                <th className="px-4 py-3">% Bugs internos</th>
                <th className="px-4 py-3">Conclusão</th>
                <th className="px-4 py-3">Total</th>
              </tr>
            </thead>
            <tbody>
              {teamHealth.map((team, idx) => (
                <tr
                  key={idx}
                  className="border-b border-ds-border hover:bg-ds-muted/20 cursor-pointer"
                  onClick={() => setModalData({ title: `Itens do time ${team.team}`, items: team.items, color: '#64FFDA' })}
                >
                  <td className="px-4 py-3 font-medium text-ds-light-text">{team.team}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-2 bg-ds-border rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{
                          width: `${team.healthScore}%`,
                          backgroundColor: team.healthScore >= 70 ? '#64FFDA' : team.healthScore >= 45 ? '#F6E05E' : '#F56565',
                        }}></div>
                      </div>
                      <span className={`text-xs font-bold ${team.healthScore >= 70 ? 'text-green-400' : team.healthScore >= 45 ? 'text-yellow-400' : 'text-red-400'}`}>
                        {team.healthScore}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-ds-green font-semibold">{team.throughput}</td>
                  <td className="px-4 py-3">{team.wip}</td>
                  <td className="px-4 py-3">{team.ctP85 != null ? `${team.ctP85}d` : '–'}</td>
                  <td className="px-4 py-3"><span className={team.bugRate <= 15 ? 'text-green-400' : 'text-red-400'}>{team.bugRate}%</span></td>
                  <td className="px-4 py-3"><span className={team.completionRate >= 60 ? 'text-green-400' : 'text-orange-400'}>{team.completionRate}%</span></td>
                  <td className="px-4 py-3">{team.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Itens envelhecendo (veio da Performance Geral) */}
      <div>
        <ChartInfoLamp info="Itens em andamento há mais tempo, para achar trabalho parado que precisa de atenção ou repriorização." />
        <AgingItemsCard workItems={data} />
      </div>
    </div>
  );
};

export default ExecutiveHomeDashboard;
