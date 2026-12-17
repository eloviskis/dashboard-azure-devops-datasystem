import React, { useState, useMemo } from 'react';
import { WorkItem } from '../types';
import { CHART_COLORS } from '../constants';
import ChartInfoLamp from './ChartInfoLamp';
import {
  ResponsiveContainer, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, Legend, LineChart, Line
} from 'recharts';
import { subMonths, isWithinInterval, startOfMonth, endOfMonth, format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { getLastNPeriods, PeriodGroupMode, PERIOD_GROUP_MODE_OPTIONS } from '../utils/periodGrouping';
import { exportItemsXlsx, getWorkItemColumns } from '../utils/exportXlsx';
import { p85 } from '../utils/metrics';
import { METAS_PADRAO, TIPOS_FLUXO_CT, faixaDoTime } from '../utils/painelMensal';

interface TeamInsightsDashboardProps {
  data: WorkItem[];
}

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

const COMPLETED_STATES = ['Done', 'Concluído', 'Closed', 'Fechado', 'Finished', 'Resolved', 'Pronto'];
// Data do item na janela, igual ao filtro de período do resto da ferramenta: concluído pela data de conclusão, o resto
// pela última movimentação. Antes era pela criação, o que tirava do throughput o que foi aberto antes e fechado no período.
const dataNaJanela = (item: WorkItem) => new Date(
  (COMPLETED_STATES.includes(item.state) && item.closedDate ? item.closedDate : item.changedDate || item.createdDate || '') as string
);
// Cycle Time oficial (Painel por Time): P85 das Issues e User Stories concluídas.
const entraNoCT = (item: WorkItem) => COMPLETED_STATES.includes(item.state) && TIPOS_FLUXO_CT.includes(item.type) && item.cycleTime != null;
const BUG_TYPES = ['Bug'];
const ISSUE_TYPES = ['Issue'];

type InsightPeriod = '30' | '60' | '90' | 'specific-month' | 'custom';

const TeamInsightsDashboard: React.FC<TeamInsightsDashboardProps> = ({ data }) => {
  const [selectedTeam, setSelectedTeam] = useState<string>('');
  const [periodType, setPeriodType] = useState<InsightPeriod>('90');
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [modalData, setModalData] = useState<ModalData | null>(null);
  const [scoreGroupMode, setScoreGroupMode] = useState<PeriodGroupMode>('weekly');
  const [exportingXlsx, setExportingXlsx] = useState(false);

  const teams = useMemo(() => {
    return [...new Set(data.map(i => i.team).filter(Boolean) as string[])].sort();
  }, [data]);

  const lastMonths = useMemo(() => {
    const months: { value: string; label: string }[] = [];
    const now = new Date();
    for (let i = 0; i < 12; i++) {
      const d = subMonths(now, i);
      const val = format(d, 'yyyy-MM');
      const label = format(d, 'MMMM yyyy', { locale: ptBR });
      months.push({ value: val, label: label.charAt(0).toUpperCase() + label.slice(1) });
    }
    return months;
  }, []);

  const dateRange = useMemo(() => {
    const now = new Date();
    if (periodType === 'specific-month' && selectedMonth) {
      const [year, month] = selectedMonth.split('-').map(Number);
      return { start: startOfMonth(new Date(year, month - 1)), end: endOfMonth(new Date(year, month - 1)) };
    }
    if (periodType === 'custom' && customStart && customEnd) {
      return { start: new Date(customStart), end: new Date(customEnd) };
    }
    const days = parseInt(periodType) || 90;
    return { start: new Date(now.getTime() - days * 24 * 60 * 60 * 1000), end: now };
  }, [periodType, selectedMonth, customStart, customEnd]);

  // Itens do time selecionado dentro do período — fonte única "o que está visível na tela" (usada
  // pela previsibilidade e pela exportação; antes cada uma recalculava isso separadamente).
  const selectedTeamItems = useMemo(() => {
    if (!selectedTeam) return [];
    return data.filter(item => item.team === selectedTeam && isWithinInterval(dataNaJanela(item), { start: dateRange.start, end: dateRange.end }));
  }, [data, dateRange, selectedTeam]);

  // Compute team stats
  const teamStats = useMemo(() => {
    const stats: Record<string, {
      completed: number; total: number; bugs: number; issues: number;
      cycleTimes: number[]; leadTimes: number[];
      throughput: number; members: Set<string>;
    }> = {};

    const filteredByDate = data.filter(item => isWithinInterval(dataNaJanela(item), { start: dateRange.start, end: dateRange.end }));

    filteredByDate.forEach(item => {
      if (!item.team || item.team === 'Sem Time') return; // item sem time fica fora dos rankings
      const team = item.team;
      if (!stats[team]) {
        stats[team] = { completed: 0, total: 0, bugs: 0, issues: 0, cycleTimes: [], leadTimes: [], throughput: 0, members: new Set() };
      }
      stats[team].total++;
      if (item.assignedTo) stats[team].members.add(item.assignedTo);
      if (COMPLETED_STATES.includes(item.state)) {
        stats[team].completed++;
        stats[team].throughput++;
        if (entraNoCT(item)) stats[team].cycleTimes.push(item.cycleTime as number);
        if (item.leadTime != null) stats[team].leadTimes.push(item.leadTime as number);
      }
      if (BUG_TYPES.includes(item.type)) stats[team].bugs++;
      if (ISSUE_TYPES.includes(item.type)) stats[team].issues++;
    });

    return Object.entries(stats).map(([team, s]) => {
      const avgLT = s.leadTimes.length > 0 ? s.leadTimes.reduce((a, b) => a + b, 0) / s.leadTimes.length : 0;
      const completionRate = s.total > 0 ? (s.completed / s.total) * 100 : 0;
      const bugRate = s.total > 0 ? ((s.bugs + s.issues) / s.total) * 100 : 0;
      return {
        team,
        completed: s.completed,
        total: s.total,
        ctP85: p85(s.cycleTimes), // null = time sem Issue/User Story concluída no período
        avgLeadTime: Math.round(avgLT * 10) / 10,
        throughput: s.throughput,
        completionRate: Math.round(completionRate * 10) / 10,
        bugRate: Math.round(bugRate * 10) / 10,
        members: s.members.size,
        bugs: s.bugs,
        issues: s.issues,
      };
    }).sort((a, b) => b.throughput - a.throughput);
  }, [data, dateRange]);

  // Global averages
  const globalAvg = useMemo(() => {
    if (teamStats.length === 0) return { ctP85: null, throughput: 0, completionRate: 0, bugRate: 0 };
    // Cycle Time: média do P85 dos times que têm o número, como a linha Média do Painel por Time
    const comCT = teamStats.map(t => t.ctP85).filter((v): v is number => v != null);
    const ctP85 = comCT.length ? Math.round((comCT.reduce((a, b) => a + b, 0) / comCT.length) * 10) / 10 : null;
    const throughput = teamStats.reduce((a, t) => a + t.throughput, 0) / teamStats.length;
    const completionRate = teamStats.reduce((a, t) => a + t.completionRate, 0) / teamStats.length;
    const bugRate = teamStats.reduce((a, t) => a + t.bugRate, 0) / teamStats.length;
    return { ctP85, throughput: Math.round(throughput), completionRate: Math.round(completionRate * 10) / 10, bugRate: Math.round(bugRate * 10) / 10 };
  }, [teamStats]);

  const selectedStats = useMemo(() => teamStats.find(t => t.team === selectedTeam), [teamStats, selectedTeam]);

  // Team Score (0-100)
  const teamScore = useMemo(() => {
    if (!selectedStats || teamStats.length === 0) return null;
    
    const maxTP = Math.max(...teamStats.map(t => t.throughput), 1);
    const maxCT = Math.max(...teamStats.map(t => t.ctP85 ?? 0), 1);
    
    const tpScore = (selectedStats.throughput / maxTP) * 100;
    const completionScore = selectedStats.completionRate;
    const ctScore = selectedStats.ctP85 == null ? 50 : Math.max(0, 100 - (selectedStats.ctP85 / maxCT) * 100);
    const qualityScore = Math.max(0, 100 - selectedStats.bugRate);
    const perCapita = selectedStats.throughput / (selectedStats.members || 1);
    const maxPerCapita = Math.max(...teamStats.map(t => t.throughput / (t.members || 1)), 1);
    const velocityScore = (perCapita / maxPerCapita) * 100;
    
    const total = Math.round((tpScore * 0.25 + completionScore * 0.2 + ctScore * 0.25 + qualityScore * 0.15 + velocityScore * 0.15));
    
    const strengths: string[] = [];
    const weaknesses: string[] = [];
    
    if (tpScore >= 70) strengths.push('Throughput alto');
    else if (tpScore < 40) weaknesses.push('Throughput baixo');
    
    if (completionScore >= 70) strengths.push('Taxa de conclusão excelente');
    else if (completionScore < 40) weaknesses.push('Taxa de conclusão baixa');
    
    if (selectedStats.ctP85 != null && ctScore >= 70) strengths.push('Cycle Time rápido');
    else if (selectedStats.ctP85 != null && ctScore < 40) weaknesses.push('Cycle Time lento');
    
    if (qualityScore >= 80) strengths.push('Qualidade alta');
    else if (qualityScore < 60) weaknesses.push('Taxa de bugs elevada');
    
    if (velocityScore >= 70) strengths.push('Produtividade individual alta');
    else if (velocityScore < 40) weaknesses.push('Produtividade individual baixa');
    
    return { total, strengths, weaknesses };
  }, [selectedStats, teamStats]);

  // Radar data (normalized 0-100)
  const radarData = useMemo(() => {
    if (!selectedStats || teamStats.length === 0) return [];
    const maxValues = {
      throughput: Math.max(...teamStats.map(t => t.throughput), 1),
      completionRate: 100,
      cycleTime: Math.max(...teamStats.map(t => t.ctP85 ?? 0), 1),
      quality: 100,
      velocity: Math.max(...teamStats.map(t => t.throughput / (t.members || 1)), 1),
    };

    // Sem Cycle Time (time sem Issue/User Story concluída) fica no meio do eixo, nem rápido nem lento.
    const notaCT = (ct: number | null) => ct == null ? 50 : Math.round(Math.max(0, 100 - (ct / maxValues.cycleTime) * 100));
    const teamVelocity = selectedStats.throughput / (selectedStats.members || 1);
    const globalVelocity = globalAvg.throughput / (teamStats.reduce((a, t) => a + t.members, 0) / teamStats.length || 1);

    return [
      { metric: 'Throughput', team: Math.round((selectedStats.throughput / maxValues.throughput) * 100), global: Math.round((globalAvg.throughput / maxValues.throughput) * 100) },
      { metric: 'Conclusão', team: Math.round(selectedStats.completionRate), global: Math.round(globalAvg.completionRate) },
      { metric: 'Velocidade CT', team: notaCT(selectedStats.ctP85), global: notaCT(globalAvg.ctP85) },
      { metric: 'Qualidade', team: Math.round(Math.max(0, 100 - selectedStats.bugRate)), global: Math.round(Math.max(0, 100 - globalAvg.bugRate)) },
      { metric: 'Vel. Individual', team: Math.round((teamVelocity / maxValues.velocity) * 100), global: Math.round((globalVelocity / maxValues.velocity) * 100) },
    ];
  }, [selectedStats, teamStats, globalAvg]);

  // Predictability Score (#10): based on cycle time standard deviation
  const predictability = useMemo(() => {
    if (!selectedStats) return null;
    const completed = selectedTeamItems.filter(i => COMPLETED_STATES.includes(i.state) && i.cycleTime != null);
    if (completed.length < 3) return null;

    const cts = completed.map(i => i.cycleTime as number);
    const avg = cts.reduce((a, b) => a + b, 0) / cts.length;
    const stdDev = Math.sqrt(cts.reduce((sum, v) => sum + Math.pow(v - avg, 2), 0) / (cts.length - 1));
    const cv = avg > 0 ? (stdDev / avg) * 100 : 0; // Coefficient of Variation
    // Score: lower CV = more predictable. CV < 30% = excellent, < 60% = good, < 100% = moderate, else bad
    const score = cv <= 30 ? 100 : cv <= 60 ? 80 : cv <= 100 ? 50 : 20;
    const label = score >= 80 ? 'Previsível' : score >= 50 ? 'Moderado' : 'Imprevisível';
    return { score, cv: Math.round(cv), stdDev: Math.round(stdDev * 10) / 10, avg: Math.round(avg * 10) / 10, label, count: completed.length };
  }, [selectedStats, selectedTeamItems]);

  // Score trend over time - últimos 12 períodos, granularidade escolhida pelo usuário (#13)
  const scoreTrend = useMemo(() => {
    if (!selectedTeam) return [];
    const buckets = getLastNPeriods(scoreGroupMode, 12);

    return buckets.map(({ label, start: weekStart, end: wEnd }) => {
      const teamItems = data.filter(item => {
        const d = dataNaJanela(item);
        return item.team === selectedTeam && d >= weekStart && d <= wEnd;
      });
      const completed = teamItems.filter(i => COMPLETED_STATES.includes(i.state));
      const throughput = completed.length;
      const ctP85 = p85(teamItems.filter(entraNoCT).map(i => i.cycleTime as number));
      const bugs = teamItems.filter(i => BUG_TYPES.includes(i.type) || ISSUE_TYPES.includes(i.type)).length;
      const bugRate = teamItems.length > 0 ? (bugs / teamItems.length) * 100 : 0;
      const completionRate = teamItems.length > 0 ? (completed.length / teamItems.length) * 100 : 0;
      
      // Simplified weekly score
      const tpScore = Math.min(throughput * 10, 100);
      // Cycle Time P85 contra a meta do Painel (≤ 34 dias; Sustentação ≤ 12); sem Issue/User Story concluída = neutro
      const metaCT = faixaDoTime(METAS_PADRAO.cycle, selectedTeam).max ?? 34;
      const ctScore = ctP85 == null ? 50 : ctP85 <= metaCT ? 100 : ctP85 <= metaCT * 1.5 ? 50 : 20;
      const qualityScore = Math.max(0, 100 - bugRate * 2);
      const score = Math.round((tpScore * 0.3 + ctScore * 0.3 + qualityScore * 0.2 + completionRate * 0.2));

      return {
        week: label,
        score: Math.min(score, 100),
        throughput,
        ctP85,
        items: completed,
      };
    });
  }, [selectedTeam, data, scoreGroupMode]);

  // Generate insights
  const insights = useMemo(() => {
    if (!selectedStats) return [];
    const result: { icon: string; text: string; type: 'strength' | 'improvement' | 'risk' }[] = [];

    // Throughput ranking
    const tpRank = teamStats.sort((a, b) => b.throughput - a.throughput).findIndex(t => t.team === selectedTeam) + 1;
    if (tpRank <= 3) result.push({ icon: '🏆', text: `${tpRank}º em throughput com ${selectedStats.throughput} entregas no período.`, type: 'strength' });
    else result.push({ icon: '📈', text: `${tpRank}º em throughput (${selectedStats.throughput} entregas). Busque aumentar a vazão.`, type: 'improvement' });

    // Cycle time comparison
    const ct = selectedStats.ctP85, ctMedia = globalAvg.ctP85;
    if (ct != null && ctMedia != null && ct < ctMedia * 0.8) {
      result.push({ icon: '🚀', text: `Cycle Time P85 ${Math.round(((ctMedia - ct) / ctMedia) * 100)}% melhor que a média dos times.`, type: 'strength' });
    } else if (ct != null && ctMedia != null && ct > ctMedia * 1.2) {
      result.push({ icon: '⏱️', text: `Cycle Time P85 ${Math.round(((ct - ctMedia) / ctMedia) * 100)}% acima da média dos times. Revise gargalos.`, type: 'risk' });
    }

    // Bug rate
    if (selectedStats.bugRate > globalAvg.bugRate * 1.3) {
      result.push({ icon: '🐛', text: `Taxa de bugs/issues ${Math.round(selectedStats.bugRate)}% está acima da média (${globalAvg.bugRate}%). Invista em qualidade.`, type: 'risk' });
    } else if (selectedStats.bugRate < globalAvg.bugRate * 0.7) {
      result.push({ icon: '✅', text: `Baixa taxa de bugs/issues (${Math.round(selectedStats.bugRate)}%). Excelente qualidade!`, type: 'strength' });
    }

    // Completion rate
    if (selectedStats.completionRate > 70) {
      result.push({ icon: '🎯', text: `Taxa de conclusão alta: ${selectedStats.completionRate}%. Time focado na entrega.`, type: 'strength' });
    } else if (selectedStats.completionRate < 40) {
      result.push({ icon: '📋', text: `Taxa de conclusão baixa: ${selectedStats.completionRate}%. Muitos itens podem estar parados.`, type: 'improvement' });
    }

    // Team size efficiency
    if (selectedStats.members > 0) {
      const perCapita = selectedStats.throughput / selectedStats.members;
      const globalPerCapita = globalAvg.throughput / (teamStats.reduce((a, t) => a + t.members, 0) / teamStats.length || 1);
      if (perCapita > globalPerCapita * 1.2) {
        result.push({ icon: '💪', text: `Produtividade per capita acima da média (${perCapita.toFixed(1)} vs ${globalPerCapita.toFixed(1)} entregas/pessoa).`, type: 'strength' });
      }
    }

    return result;
  }, [selectedStats, selectedTeam, teamStats, globalAvg]);

  const handleExportXlsx = async () => {
    if (selectedTeamItems.length === 0) return;
    setExportingXlsx(true);
    try {
      await exportItemsXlsx(selectedTeamItems, getWorkItemColumns(), `TeamInsights_${selectedTeam}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
    } finally {
      setExportingXlsx(false);
    }
  };

  return (
    <div className="space-y-6">
      <ItemListModal data={modalData} onClose={() => setModalData(null)} />
      {/* Filters */}
      <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <label className="text-ds-text text-sm mb-1 block">Time:</label>
            <select
              value={selectedTeam}
              onChange={e => setSelectedTeam(e.target.value)}
              className="bg-ds-navy border border-ds-border text-ds-light-text text-sm rounded-md p-2 min-w-[200px]"
            >
              <option value="">Selecione um Time...</option>
              {teams.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>

          <div>
            <label className="text-ds-text text-sm mb-1 block">Período:</label>
            <div className="flex gap-1">
              {[
                { value: '30', label: 'Último Mês' },
                { value: '60', label: 'Últimos 2 Meses' },
                { value: '90', label: 'Últimos 3 Meses' },
                { value: 'specific-month', label: 'Mês Específico' },
                { value: 'custom', label: 'Personalizado' },
              ].map(opt => (
                <button
                  key={opt.value}
                  onClick={() => setPeriodType(opt.value as InsightPeriod)}
                  className={`px-3 py-1.5 text-xs rounded-md font-medium transition-colors ${periodType === opt.value ? 'bg-ds-green text-ds-dark-blue' : 'bg-ds-muted/20 text-ds-text hover:bg-ds-muted/40'}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {periodType === 'specific-month' && (
            <div>
              <label className="text-ds-text text-sm mb-1 block">Mês:</label>
              <select value={selectedMonth} onChange={e => setSelectedMonth(e.target.value)} className="bg-ds-navy border border-ds-border text-ds-light-text text-sm rounded-md p-2">
                <option value="">Selecione...</option>
                {lastMonths.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
          )}

          {periodType === 'custom' && (
            <div className="flex gap-2 items-end">
              <div>
                <label className="text-ds-text text-sm mb-1 block">De:</label>
                <input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)} className="bg-ds-navy border border-ds-border text-ds-light-text text-sm rounded-md p-2" />
              </div>
              <div>
                <label className="text-ds-text text-sm mb-1 block">Até:</label>
                <input type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)} className="bg-ds-navy border border-ds-border text-ds-light-text text-sm rounded-md p-2" />
              </div>
            </div>
          )}

          <button
            onClick={handleExportXlsx}
            disabled={exportingXlsx || selectedTeamItems.length === 0}
            className="ml-auto px-3 py-2 text-xs rounded-md font-medium bg-ds-green text-ds-dark-blue hover:bg-ds-green/80 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            title="Exporta os itens do time/período selecionado para .xlsx"
          >
            {exportingXlsx ? 'Exportando…' : `📥 Exportar .xlsx (${selectedTeamItems.length})`}
          </button>
        </div>
      </div>

      {!selectedTeam ? (
        <div className="bg-ds-navy p-8 rounded-lg border border-ds-border text-center">
          <p className="text-ds-text text-lg">👆 Selecione um time acima para ver os insights</p>
          <p className="text-ds-text text-sm mt-2">O relatório será gerado com base nos dados de todas as abas do dashboard.</p>
        </div>
      ) : selectedStats ? (
        <>
          {/* Rankings */}
          {/* Team Score */}
          {teamScore && (
            <div
              className="bg-ds-navy p-6 rounded-lg border border-ds-border cursor-pointer hover:border-ds-green transition-colors"
              onClick={() => setModalData({ title: `Score Geral — ${selectedTeam}`, items: selectedTeamItems, color: '#64FFDA' })}
            >
              <div className="flex flex-wrap items-center gap-8">
                <div className="text-center">
                  <p className="text-ds-text text-sm mb-2">Score Geral do Time</p>
                  <div className={`text-5xl font-bold ${teamScore.total >= 70 ? 'text-green-400' : teamScore.total >= 50 ? 'text-yellow-400' : 'text-red-400'}`}>
                    {teamScore.total}
                    <span className="text-lg text-ds-text"> / 100</span>
                  </div>
                  <div className="w-full bg-ds-border rounded-full h-3 mt-3">
                    <div
                      className={`h-3 rounded-full transition-all ${teamScore.total >= 70 ? 'bg-green-400' : teamScore.total >= 50 ? 'bg-yellow-400' : 'bg-red-400'}`}
                      style={{ width: `${teamScore.total}%` }}
                    />
                  </div>
                </div>
                <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-3">
                  {teamScore.strengths.length > 0 && (
                    <div>
                      <p className="text-green-400 text-sm font-semibold mb-1">🟢 Pontos Fortes</p>
                      {teamScore.strengths.map((s, i) => (
                        <p key={i} className="text-green-300 text-xs">• {s}</p>
                      ))}
                    </div>
                  )}
                  {teamScore.weaknesses.length > 0 && (
                    <div>
                      <p className="text-red-400 text-sm font-semibold mb-1">🔴 Pontos Fracos</p>
                      {teamScore.weaknesses.map((s, i) => (
                        <p key={i} className="text-red-300 text-xs">• {s}</p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Rankings */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Ranking Throughput', value: `${teamStats.sort((a, b) => b.throughput - a.throughput).findIndex(t => t.team === selectedTeam) + 1}º`, sub: `${selectedStats.throughput} entregas`, items: selectedTeamItems.filter(i => COMPLETED_STATES.includes(i.state)) },
              { label: 'Ranking Cycle Time', value: selectedStats.ctP85 == null ? '–' : `${teamStats.filter(t => t.ctP85 != null).sort((a, b) => (a.ctP85 as number) - (b.ctP85 as number)).findIndex(t => t.team === selectedTeam) + 1}º`, sub: selectedStats.ctP85 == null ? 'sem Issue/User Story concluída' : `P85 de ${selectedStats.ctP85} dias`, items: selectedTeamItems.filter(entraNoCT) },
              { label: 'Ranking Qualidade', value: `${[...teamStats].sort((a, b) => a.bugRate - b.bugRate).findIndex(t => t.team === selectedTeam) + 1}º`, sub: `${selectedStats.bugRate}% bugs/issues`, items: selectedTeamItems.filter(i => BUG_TYPES.includes(i.type) || ISSUE_TYPES.includes(i.type)) },
              { label: 'Membros Ativos', value: `${selectedStats.members}`, sub: `${(selectedStats.throughput / (selectedStats.members || 1)).toFixed(1)} entregas/pessoa`, items: selectedTeamItems },
            ].map((card, i) => (
              <div
                key={i}
                className="bg-ds-navy p-4 rounded-lg border border-ds-border text-center cursor-pointer hover:border-ds-green transition-colors"
                onClick={() => setModalData({ title: `${card.label} — ${selectedTeam}`, items: card.items, color: '#47C5FB' })}
              >
                <p className="text-ds-text text-xs">{card.label}</p>
                <p className="text-2xl font-bold text-ds-green">{card.value}</p>
                <p className="text-ds-text text-xs mt-1">{card.sub}</p>
              </div>
            ))}
          </div>

          {/* Metrics comparison */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: 'Throughput', team: selectedStats.throughput, global: globalAvg.throughput, unit: '', items: selectedTeamItems.filter(i => COMPLETED_STATES.includes(i.state)) },
              { label: 'Cycle Time P85', team: selectedStats.ctP85 ?? '–', global: globalAvg.ctP85 ?? 0, unit: 'dias', inverse: true, items: selectedTeamItems.filter(entraNoCT) },
              { label: 'Lead Time', team: selectedStats.avgLeadTime, global: 0, unit: 'dias', items: selectedTeamItems.filter(i => COMPLETED_STATES.includes(i.state) && i.leadTime != null) },
              { label: 'Conclusão', team: selectedStats.completionRate, global: globalAvg.completionRate, unit: '%', items: selectedTeamItems.filter(i => COMPLETED_STATES.includes(i.state)) },
              { label: 'Bugs/Issues', team: selectedStats.bugRate, global: globalAvg.bugRate, unit: '%', inverse: true, items: selectedTeamItems.filter(i => BUG_TYPES.includes(i.type) || ISSUE_TYPES.includes(i.type)) },
              { label: 'Total Itens', team: selectedStats.total, global: 0, unit: '', items: selectedTeamItems },
            ].map((m, i) => {
              const isGood = typeof m.team === 'number' && (m.inverse ? m.team < m.global : m.team > m.global);
              const comCor = m.global > 0 && typeof m.team === 'number';
              return (
                <div
                  key={i}
                  className="bg-ds-navy p-3 rounded-lg border border-ds-border text-center cursor-pointer hover:border-ds-green transition-colors"
                  onClick={() => setModalData({ title: `${m.label} — ${selectedTeam}`, items: m.items, color: '#47C5FB' })}
                >
                  <p className="text-ds-text text-xs">{m.label}</p>
                  <p className={`text-xl font-bold ${comCor ? (isGood ? 'text-green-400' : 'text-red-400') : 'text-ds-light-text'}`}>
                    {m.team} <span className="text-xs font-normal">{m.unit}</span>
                  </p>
                  {m.global > 0 && (
                    <p className="text-ds-text text-xs">Média: {m.global} {m.unit}</p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Radar Chart */}
          <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
            <h3 className="text-ds-light-text font-bold text-lg mb-4">📊 Comparativo com Média Global</h3>
            <ChartInfoLamp info="Radar comparando o time selecionado com a média global em múltiplas dimensões. Eixos normalizados de 0-100 para comparação justa." />
            <ResponsiveContainer width="100%" height={350}>
              <RadarChart data={radarData}>
                <PolarGrid stroke={CHART_COLORS.grid} />
                <PolarAngleAxis dataKey="metric" tick={{ fill: CHART_COLORS.text, fontSize: 12 }} />
                <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fill: CHART_COLORS.text, fontSize: 10 }} />
                <Radar name={selectedTeam} dataKey="team" stroke={CHART_COLORS.primary} fill={CHART_COLORS.primary} fillOpacity={0.3} />
                <Radar name="Média Global" dataKey="global" stroke="#60A5FA" fill="#60A5FA" fillOpacity={0.1} />
                <Legend />
                <Tooltip contentStyle={{ backgroundColor: '#0a192f', border: '1px solid #64ffda', borderRadius: '8px', color: '#e6f1ff', padding: '10px 14px' }} labelStyle={{ color: '#64ffda', fontWeight: 'bold' }} itemStyle={{ color: '#e6f1ff' }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>

          {/* Predictability Score & Score Trend */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Predictability */}
            {predictability && (
              <div
                className="bg-ds-navy p-4 rounded-lg border border-ds-border cursor-pointer hover:border-ds-green transition-colors"
                onClick={() => setModalData({ title: `Previsibilidade — ${selectedTeam}`, items: selectedTeamItems.filter(i => COMPLETED_STATES.includes(i.state) && i.cycleTime != null), color: '#47C5FB' })}
              >
                <h3 className="text-ds-light-text font-bold text-lg mb-4">🎯 Previsibilidade do Time</h3>
                <ChartInfoLamp info="Mede o quão previsível é o time com base no coeficiente de variação (CV) do cycle time. CV < 30% = ótimo, 30-50% = razoável, >50% = imprevisível." />
                <div className="flex items-center gap-6">
                  <div className="text-center">
                    <p className={`text-4xl font-bold ${predictability.score >= 80 ? 'text-green-400' : predictability.score >= 50 ? 'text-yellow-400' : 'text-red-400'}`}>
                      {predictability.score}
                    </p>
                    <p className="text-ds-text text-xs mt-1">{predictability.label}</p>
                  </div>
                  <div className="flex-1 space-y-2 text-sm">
                    <div className="flex justify-between text-ds-text">
                      <span>Cycle Time Médio</span>
                      <span className="text-ds-light-text font-semibold">{predictability.avg} dias</span>
                    </div>
                    <div className="flex justify-between text-ds-text">
                      <span>Desvio Padrão (σ)</span>
                      <span className="text-ds-light-text font-semibold">{predictability.stdDev} dias</span>
                    </div>
                    <div className="flex justify-between text-ds-text">
                      <span>Coef. Variação</span>
                      <span className={`font-semibold ${predictability.cv <= 30 ? 'text-green-400' : predictability.cv <= 60 ? 'text-yellow-400' : 'text-red-400'}`}>
                        {predictability.cv}%
                      </span>
                    </div>
                    <div className="flex justify-between text-ds-text">
                      <span>Amostra</span>
                      <span className="text-ds-light-text">{predictability.count} itens</span>
                    </div>
                  </div>
                </div>
                <p className="text-ds-text text-xs mt-3">
                  💡 Quanto menor o coeficiente de variação, mais previsível é o time. Meta: {'<'} 30%.
                </p>
              </div>
            )}

            {/* Score Trend */}
            {scoreTrend.length > 0 && (
              <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <h3 className="text-ds-light-text font-bold text-lg">📈 Tendência do Score (últimos 12 períodos)</h3>
                  <div className="flex gap-1">
                    {PERIOD_GROUP_MODE_OPTIONS.map(opt => (
                      <button
                        key={opt.value}
                        onClick={() => setScoreGroupMode(opt.value)}
                        className={`px-3 py-1.5 text-xs rounded-md font-medium transition-colors ${scoreGroupMode === opt.value ? 'bg-ds-green text-ds-dark-blue' : 'bg-ds-muted/20 text-ds-text hover:bg-ds-muted/40'}`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <ChartInfoLamp info="Evolução do Score e throughput do time nos últimos 12 períodos. Mostra se o time está melhorando ou piorando." />
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={scoreTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} />
                    <XAxis dataKey="week" stroke={CHART_COLORS.text} tick={{ fontSize: 10 }} />
                    <YAxis stroke={CHART_COLORS.text} domain={[0, 100]} />
                    <Tooltip contentStyle={{ backgroundColor: '#0a192f', border: '1px solid #64ffda', borderRadius: '8px', color: '#e6f1ff', padding: '10px 14px' }} labelStyle={{ color: '#64ffda', fontWeight: 'bold' }} itemStyle={{ color: '#e6f1ff' }}
                      formatter={(value: number, name: string) => [name === 'score' ? `${value} pts` : name === 'throughput' ? `${value} itens` : `${value}d`, name === 'score' ? 'Score' : name === 'throughput' ? 'Throughput' : 'CT P85']} />
                    <Legend />
                    <Line type="monotone" dataKey="score" name="Score" stroke="#64FFDA" strokeWidth={2} dot={{ r: 3 }} />
                    <Line
                      type="monotone"
                      dataKey="throughput"
                      name="Throughput"
                      stroke="#47C5FB"
                      strokeWidth={1.5}
                      dot={{ r: 2, cursor: 'pointer', onClick: (e: any) => {
                        const point = e?.payload;
                        if (!point) return;
                        setModalData({ title: `Entregas — ${point.week}`, items: point.items || [], color: '#47C5FB' });
                      } }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Insights */}
          <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
            <h3 className="text-ds-light-text font-bold text-lg mb-3">💡 Insights e Recomendações</h3>
            <ChartInfoLamp info="Insights automáticos: pontos fortes, oportunidades de melhoria e alertas baseados nas métricas do time selecionado." />
            <div className="space-y-2">
              {insights.length > 0 ? insights.map((insight, i) => (
                <div key={i} className={`p-3 rounded-lg text-sm ${insight.type === 'strength' ? 'bg-green-900/20 text-green-300' : insight.type === 'improvement' ? 'bg-yellow-900/20 text-yellow-300' : 'bg-red-900/20 text-red-300'}`}>
                  {insight.icon} {insight.text}
                </div>
              )) : (
                <p className="text-ds-text text-sm py-4 text-center">Sem insights disponíveis para o período selecionado.</p>
              )}
            </div>
          </div>

          {/* Executive Summary */}
          <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
            <h3 className="text-ds-light-text font-bold text-lg mb-3">📝 Resumo Executivo</h3>
            <ChartInfoLamp info="Texto resumido com as principais métricas do time selecionado e comparações com a média global. Útil para relatórios." />
            <p className="text-ds-text text-sm leading-relaxed">
              O time <strong className="text-ds-green">{selectedTeam}</strong> entregou <strong>{selectedStats.completed}</strong> itens
              de um total de <strong>{selectedStats.total}</strong> no período, com uma taxa de conclusão de <strong>{selectedStats.completionRate}%</strong>.
              {selectedStats.ctP85 == null || globalAvg.ctP85 == null
                ? <>Sem Issue ou User Story concluída no período para medir o Cycle Time.</>
                : <>O Cycle Time P85 é de <strong>{selectedStats.ctP85} dias</strong>
                    {selectedStats.ctP85 < globalAvg.ctP85 ? ` (${Math.round(((globalAvg.ctP85 - selectedStats.ctP85) / globalAvg.ctP85) * 100)}% melhor que a média dos times)` : selectedStats.ctP85 > globalAvg.ctP85 ? ` (${Math.round(((selectedStats.ctP85 - globalAvg.ctP85) / globalAvg.ctP85) * 100)}% acima da média dos times)` : ' (na média dos times)'}.</>}
              A taxa de bugs/issues é de <strong>{selectedStats.bugRate}%</strong> 
              {selectedStats.bugRate < globalAvg.bugRate ? ' (abaixo da média — boa qualidade)' : ' (acima da média — atenção)'}.
              O time possui <strong>{selectedStats.members} membros ativos</strong>, com uma velocidade individual de <strong>{(selectedStats.throughput / (selectedStats.members || 1)).toFixed(1)} entregas/pessoa</strong>.
            </p>
          </div>
        </>
      ) : (
        <div className="bg-ds-navy p-8 rounded-lg border border-ds-border text-center">
          <p className="text-ds-text">Nenhum dado encontrado para o time selecionado no período.</p>
        </div>
      )}
    </div>
  );
};

export default TeamInsightsDashboard;
