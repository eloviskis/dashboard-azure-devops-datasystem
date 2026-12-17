import React, { useMemo, useState } from 'react';
import { WorkItem } from '../types';
import { CHART_COLORS } from '../constants';
import { getPercentile } from '../utils/metrics';
import ChartInfoLamp from './ChartInfoLamp';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ReferenceLine, Cell
} from 'recharts';
import { subDays } from 'date-fns';
import { getPeriodBuckets, PeriodGroupMode, PERIOD_GROUP_MODE_OPTIONS } from '../utils/periodGrouping';

interface Props { data: WorkItem[]; }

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
const BUG_TYPES = ['Bug', 'Issue'];

const DORAMetricsDashboard: React.FC<Props> = ({ data }) => {
  const [modalData, setModalData] = useState<ModalData | null>(null);
  const [trendGroupMode, setTrendGroupMode] = useState<PeriodGroupMode>('weekly');

  // Deployment Frequency: items completed por período (controla também o Change Failure Rate abaixo,
  // já que os dois são a mesma janela/base de itens entregues nos últimos 90 dias).
  const deployFrequency = useMemo(() => {
    const now = new Date();
    const start = subDays(now, 90);
    const buckets = getPeriodBuckets(start, now, trendGroupMode);
    return buckets.map(({ label, start: bStart, end: bEnd }) => {
      const completedInWeek = data.filter(item => {
        if (!COMPLETED_STATES.includes(item.state)) return false;
        const closed = item.closedDate ? new Date(item.closedDate as string) : null;
        return closed && closed >= bStart && closed <= bEnd;
      });
      return {
        week: label,
        deployments: completedInWeek.length,
        pbi: completedInWeek.filter(i => i.type === 'Product Backlog Item' || i.type === 'User Story').length,
        bugs: completedInWeek.filter(i => i.type === 'Bug').length,
        items: completedInWeek,
      };
    });
  }, [data, trendGroupMode]);

  // Lead Time for Changes: cycle time of completed non-bug items
  const leadTimeData = useMemo(() => {
    const completed = data.filter(i => COMPLETED_STATES.includes(i.state) && i.cycleTime != null && !BUG_TYPES.includes(i.type));
    const byTeam: Record<string, WorkItem[]> = {};
    completed.forEach(item => {
      const team = item.team;
      if (!team || team === 'Sem Time') return; // item sem time não entra no ranking por time
      if (!byTeam[team]) byTeam[team] = [];
      byTeam[team].push(item);
    });
    return Object.entries(byTeam).map(([team, items]) => {
      const times = items.map(i => i.cycleTime as number);
      const sorted = [...times].sort((a, b) => a - b);
      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      const p50 = getPercentile(sorted, 0.50);
      const p85 = getPercentile(sorted, 0.85);
      return { team, avg: Math.round(avg * 10) / 10, p50: Math.round(p50 * 10) / 10, p85: Math.round(p85 * 10) / 10, count: times.length, items };
    }).sort((a, b) => a.avg - b.avg);
  }, [data]);

  // Change Failure Rate: bugs / total completed items
  const failureRate = useMemo(() => {
    const now = new Date();
    const start = subDays(now, 90);
    const buckets = getPeriodBuckets(start, now, trendGroupMode);
    return buckets.map(({ label, start: bStart, end: bEnd }) => {
      const completedInWeek = data.filter(item => {
        if (!COMPLETED_STATES.includes(item.state)) return false;
        const closed = item.closedDate ? new Date(item.closedDate as string) : null;
        return closed && closed >= bStart && closed <= bEnd;
      });
      const bugsInWeek = completedInWeek.filter(i => i.type === 'Bug');
      const total = completedInWeek.length;
      return {
        week: label,
        rate: total > 0 ? Math.round((bugsInWeek.length / total) * 1000) / 10 : 0,
        bugs: bugsInWeek.length,
        total,
        bugItems: bugsInWeek,
      };
    });
  }, [data, trendGroupMode]);

  // MTTR: Mean Time to Restore (avg cycle time of bugs)
  const mttr = useMemo(() => {
    const bugs = data.filter(i => i.type === 'Bug' && COMPLETED_STATES.includes(i.state) && i.cycleTime != null);
    const byTeam: Record<string, WorkItem[]> = {};
    bugs.forEach(item => {
      const team = item.team;
      if (!team || team === 'Sem Time') return; // item sem time não entra no ranking por time
      if (!byTeam[team]) byTeam[team] = [];
      byTeam[team].push(item);
    });
    return Object.entries(byTeam).map(([team, items]) => {
      const times = items.map(i => i.cycleTime as number);
      return {
        team,
        mttr: Math.round((times.reduce((a, b) => a + b, 0) / times.length) * 10) / 10,
        count: times.length,
        items,
      };
    }).sort((a, b) => a.mttr - b.mttr);
  }, [data]);

  // DORA KPIs
  const doraKPIs = useMemo(() => {
    const avgDeployFreq = deployFrequency.length > 0 ? deployFrequency.reduce((s, w) => s + w.deployments, 0) / deployFrequency.length : 0;
    const leadTimeItems = data.filter(i => COMPLETED_STATES.includes(i.state) && i.cycleTime != null && !BUG_TYPES.includes(i.type));
    const avgLT = leadTimeItems.length > 0 ? leadTimeItems.reduce((a, b) => a + (b.cycleTime as number), 0) / leadTimeItems.length : 0;
    const allBugsCompleted = data.filter(i => i.type === 'Bug' && COMPLETED_STATES.includes(i.state));
    const totalCompleted = data.filter(i => COMPLETED_STATES.includes(i.state)).length;
    const cfr = totalCompleted > 0 ? (allBugsCompleted.length / totalCompleted) * 100 : 0;
    const mttrItems = allBugsCompleted.filter(i => i.cycleTime != null);
    const avgMTTR = mttrItems.length > 0 ? mttrItems.reduce((a, b) => a + (b.cycleTime as number), 0) / mttrItems.length : 0;

    const classify = (metric: string, value: number): { level: string; color: string } => {
      if (metric === 'df') return value >= 10 ? { level: 'Elite', color: 'text-green-400' } : value >= 5 ? { level: 'Alta', color: 'text-blue-400' } : value >= 2 ? { level: 'Média', color: 'text-yellow-400' } : { level: 'Baixa', color: 'text-red-400' };
      if (metric === 'lt') return value <= 3 ? { level: 'Elite', color: 'text-green-400' } : value <= 7 ? { level: 'Alta', color: 'text-blue-400' } : value <= 14 ? { level: 'Média', color: 'text-yellow-400' } : { level: 'Baixa', color: 'text-red-400' };
      if (metric === 'cfr') return value <= 5 ? { level: 'Elite', color: 'text-green-400' } : value <= 15 ? { level: 'Alta', color: 'text-blue-400' } : value <= 30 ? { level: 'Média', color: 'text-yellow-400' } : { level: 'Baixa', color: 'text-red-400' };
      if (metric === 'mttr') return value <= 1 ? { level: 'Elite', color: 'text-green-400' } : value <= 3 ? { level: 'Alta', color: 'text-blue-400' } : value <= 7 ? { level: 'Média', color: 'text-yellow-400' } : { level: 'Baixa', color: 'text-red-400' };
      return { level: '-', color: 'text-ds-text' };
    };

    return {
      deployFreq: { value: Math.round(avgDeployFreq * 10) / 10, items: deployFrequency.flatMap(w => w.items), ...classify('df', avgDeployFreq) },
      leadTime: { value: Math.round(avgLT * 10) / 10, items: leadTimeItems, ...classify('lt', avgLT) },
      cfr: { value: Math.round(cfr * 10) / 10, items: allBugsCompleted, ...classify('cfr', cfr) },
      mttr: { value: Math.round(avgMTTR * 10) / 10, items: mttrItems, ...classify('mttr', avgMTTR) },
    };
  }, [data, deployFrequency]);

  return (
    <div className="space-y-6">
      <ItemListModal data={modalData} onClose={() => setModalData(null)} />
      {/* DORA KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Deployment Frequency', value: `${doraKPIs.deployFreq.value}`, unit: 'itens/semana', ...doraKPIs.deployFreq },
          { label: 'Lead Time for Changes', value: `${doraKPIs.leadTime.value}`, unit: 'dias', ...doraKPIs.leadTime },
          { label: 'Change Failure Rate', value: `${doraKPIs.cfr.value}%`, unit: '', ...doraKPIs.cfr },
          { label: 'MTTR', value: `${doraKPIs.mttr.value}`, unit: 'dias', ...doraKPIs.mttr },
        ].map((kpi, i) => (
          <div
            key={i}
            className="bg-ds-navy p-5 rounded-lg border border-ds-border text-center cursor-pointer hover:border-ds-green transition-colors"
            onClick={() => setModalData({ title: kpi.label, items: kpi.items, color: '#64FFDA' })}
          >
            <p className="text-ds-text text-xs mb-1">{kpi.label}</p>
            <p className={`text-3xl font-bold ${kpi.color}`}>{kpi.value}</p>
            {kpi.unit && <p className="text-ds-text text-xs">{kpi.unit}</p>}
            <span className={`inline-block mt-2 px-2 py-0.5 rounded-full text-xs font-semibold ${kpi.color} bg-ds-muted/30`}>{kpi.level}</span>
          </div>
        ))}
      </div>

      {/* DORA Classification Guide */}
      <div className="bg-ds-navy/50 p-3 rounded-lg border border-ds-border/50">
        <p className="text-ds-text text-xs">
          <strong className="text-ds-light-text">Classificação DORA:</strong>{' '}
          <span className="text-green-400">Elite</span> · <span className="text-blue-400">Alta</span> · <span className="text-yellow-400">Média</span> · <span className="text-red-400">Baixa</span>
          {' '}— Baseado no relatório <em>"Accelerate - State of DevOps"</em> adaptado para o contexto do time.
        </p>
      </div>

      {/* Deployment Frequency Trend */}
      <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-ds-light-text font-bold text-lg">📦 Deployment Frequency (Itens Entregues)</h3>
          <div className="flex gap-1">
            {PERIOD_GROUP_MODE_OPTIONS.map(opt => (
              <button
                key={opt.value}
                onClick={() => setTrendGroupMode(opt.value)}
                className={`px-3 py-1.5 text-xs rounded-md font-medium transition-colors ${trendGroupMode === opt.value ? 'bg-ds-green text-ds-dark-blue' : 'bg-ds-muted/20 text-ds-text hover:bg-ds-muted/40'}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <ChartInfoLamp info="Frequência de entrega (throughput), agrupada no período escolhido. Adaptação da métrica DORA 'Deployment Frequency' — a original mede deploys para produção." />
        <ResponsiveContainer width="100%" height={300}>
          <BarChart
            data={deployFrequency}
            className="cursor-pointer"
            onClick={(e: any) => {
              const p = e?.activePayload?.[0]?.payload;
              if (p?.items?.length) setModalData({ title: `Itens concluídos — ${p.week}`, items: p.items, color: '#64FFDA' });
            }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} />
            <XAxis dataKey="week" stroke={CHART_COLORS.text} tick={{ fontSize: 10 }} />
            <YAxis stroke={CHART_COLORS.text} />
            <Tooltip contentStyle={{ backgroundColor: '#0a192f', border: '1px solid #64ffda', borderRadius: '8px', color: '#e6f1ff', padding: '10px 14px' }} labelStyle={{ color: '#64ffda', fontWeight: 'bold' }} itemStyle={{ color: '#e6f1ff' }} />
            <Legend />
            <Bar dataKey="pbi" name="Features/PBI" stackId="a" fill="#64FFDA" label={{ position: 'inside', fill: '#0a192f', fontSize: 10, fontWeight: 'bold', formatter: (v: number) => v > 0 ? v : '' }} />
            <Bar dataKey="bugs" name="Bugs" stackId="a" fill="#F56565" label={{ position: 'top', fill: '#F56565', fontSize: 10, fontWeight: 'bold', formatter: (v: number) => v > 0 ? v : '' }} />
            <ReferenceLine y={doraKPIs.deployFreq.value} stroke="#FFB86C" strokeDasharray="5 5" label={{ value: `Média: ${doraKPIs.deployFreq.value}`, position: 'insideTopRight', fill: '#FFB86C', fontSize: 11 }} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Lead Time by Team */}
      <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
        <h3 className="text-ds-light-text font-bold text-lg mb-4">⏱️ Lead Time for Changes por Time</h3>
        <ChartInfoLamp info="Tempo médio de entrega (cycle time de PBIs/Stories) por time, com percentis P50 e P85. Adaptação da métrica DORA 'Lead Time for Changes'." />
        <ResponsiveContainer width="100%" height={Math.max(250, leadTimeData.length * 40)}>
          <BarChart data={leadTimeData} layout="vertical" margin={{ left: 120 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} />
            <XAxis type="number" stroke={CHART_COLORS.text} />
            <YAxis type="category" dataKey="team" tick={{ fill: '#CCD6F6', fontSize: 11 }} width={120} />
            <Tooltip contentStyle={{ backgroundColor: '#0a192f', border: '1px solid #64ffda', borderRadius: '8px', color: '#e6f1ff', padding: '10px 14px' }} labelStyle={{ color: '#64ffda', fontWeight: 'bold' }} itemStyle={{ color: '#e6f1ff' }}
              formatter={(value: number, name: string) => [`${value} dias (clique para ver)`, name]} />
            <Legend />
            <Bar dataKey="avg" name="Média" fill="#47C5FB" cursor="pointer" onClick={(d: any) => setModalData({ title: `Itens — ${d.team}`, items: d.items, color: '#47C5FB' })} />
            <Bar dataKey="p50" name="P50" fill="#64FFDA" cursor="pointer" onClick={(d: any) => setModalData({ title: `Itens — ${d.team}`, items: d.items, color: '#64FFDA' })} />
            <Bar dataKey="p85" name="P85" fill="#FFB86C" cursor="pointer" onClick={(d: any) => setModalData({ title: `Itens — ${d.team}`, items: d.items, color: '#FFB86C' })} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Change Failure Rate Trend */}
        <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
          <h3 className="text-ds-light-text font-bold text-lg mb-4">🐛 Change Failure Rate</h3>
          <ChartInfoLamp info="Percentual de bugs sobre o total entregue no período escolhido (controlado pelo seletor do gráfico de Deployment Frequency acima). Adaptação da métrica DORA 'Change Failure Rate' — a original mede % de deploys que causam falha." />
          <ResponsiveContainer width="100%" height={280}>
            <LineChart
              data={failureRate}
              className="cursor-pointer"
              onClick={(e: any) => {
                const p = e?.activePayload?.[0]?.payload;
                if (p?.bugItems?.length) setModalData({ title: `Bugs — ${p.week}`, items: p.bugItems, color: '#F56565' });
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} />
              <XAxis dataKey="week" stroke={CHART_COLORS.text} tick={{ fontSize: 10 }} />
              <YAxis stroke={CHART_COLORS.text} unit="%" />
              <Tooltip contentStyle={{ backgroundColor: '#0a192f', border: '1px solid #64ffda', borderRadius: '8px', color: '#e6f1ff', padding: '10px 14px' }} labelStyle={{ color: '#64ffda', fontWeight: 'bold' }} itemStyle={{ color: '#e6f1ff' }}
                formatter={(value: number) => [`${value}%`]} />
              <Line type="monotone" dataKey="rate" name="Failure Rate %" stroke="#F56565" strokeWidth={2} dot={{ r: 3 }} />
              <ReferenceLine y={15} stroke="#FFB86C" strokeDasharray="5 5" label={{ value: '15% (Alta)', fill: '#FFB86C', fontSize: 10 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* MTTR by Team */}
        <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
          <h3 className="text-ds-light-text font-bold text-lg mb-4">🔧 MTTR por Time (dias)</h3>
          <ChartInfoLamp info="Tempo médio de resolução de bugs por time. Adaptação da métrica DORA 'Mean Time To Restore' — a original mede tempo de indisponibilidade até restauração." />
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={mttr}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} />
              <XAxis dataKey="team" stroke={CHART_COLORS.text} tick={{ fontSize: 10 }} angle={-20} textAnchor="end" height={60} />
              <YAxis stroke={CHART_COLORS.text} />
              <Tooltip contentStyle={{ backgroundColor: '#0a192f', border: '1px solid #64ffda', borderRadius: '8px', color: '#e6f1ff', padding: '10px 14px' }} labelStyle={{ color: '#64ffda', fontWeight: 'bold' }} itemStyle={{ color: '#e6f1ff' }}
                formatter={(value: number) => [`${value} dias`]} />
              <Bar dataKey="mttr" name="MTTR (dias)" fill="#F6E05E" cursor="pointer" onClick={(d: any) => setModalData({ title: `Bugs resolvidos — ${d.team}`, items: d.items, color: '#F6E05E' })} label={{ position: 'top', fill: '#F6E05E', fontSize: 11, fontWeight: 'bold', formatter: (v: number) => `${v}d` }}>
                {mttr.map((entry, i) => (
                  <Cell key={i} fill={entry.mttr <= 3 ? '#64FFDA' : entry.mttr <= 7 ? '#F6E05E' : '#F56565'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Glossary */}
      <div className="bg-ds-navy/50 p-4 rounded-lg border border-ds-border/50">
        <h4 className="text-ds-light-text font-semibold mb-2">📚 Glossário — Indicadores Adaptados</h4>
        <div className="bg-yellow-900/20 border border-yellow-700/40 rounded-lg p-3 mb-3">
          <p className="text-yellow-300 text-xs">
            ⚠️ <strong>Aviso:</strong> Estes indicadores são <strong>adaptações conceituais</strong> das métricas DORA para o contexto de Work Items do Azure DevOps.
            As métricas DORA originais dependem de dados de pipeline CI/CD (deploys, releases, incidentes), que não estão disponíveis nesta integração.
            Os valores abaixo usam <strong>dados reais da API</strong>, mas com definições adaptadas.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-ds-text">
          <p><strong className="text-ds-green">Deployment Frequency:</strong> Throughput semanal — itens concluídos por semana (<em>DORA real: deploys para produção</em>).</p>
          <p><strong className="text-blue-400">Lead Time for Changes:</strong> Cycle time médio de PBIs/User Stories (<em>DORA real: commit → produção</em>).</p>
          <p><strong className="text-red-400">Change Failure Rate:</strong> % de Bugs sobre total entregue (<em>DORA real: % deploys que causam falha</em>).</p>
          <p><strong className="text-yellow-400">MTTR:</strong> Cycle time médio de Bugs (<em>DORA real: tempo de indisponibilidade até restauração</em>).</p>
        </div>
      </div>
    </div>
  );
};

export default DORAMetricsDashboard;
