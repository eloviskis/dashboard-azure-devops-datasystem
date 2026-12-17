

import React, { useState, useMemo, useEffect, useCallback } from 'react';
// Fix: Import `subDays` from its submodule `date-fns/subDays` to resolve the export error.
import { subDays, subWeeks, startOfMonth, endOfMonth, subMonths } from 'date-fns';
import { GoogleGenAI } from '@google/genai';

// Import Auth
import { useAuth } from './contexts/AuthContext';
import LoginPage from './components/LoginPage';
import UserManagementPage from './components/UserManagementPage';
import NotificationHistoryPage from './components/NotificationHistoryPage';
import TeamsIntegrationPage from './components/TeamsIntegrationPage';
import SettingsPage from './components/SettingsPage';
import Sidebar from './components/Sidebar';

// Import Hooks
import { useAzureDevOpsData } from './hooks/useAzureDevOpsData.ts';

// Import Components
import Header from './components/Header.tsx';
import FilterBar from './components/FilterBar.tsx';
import ChartInfoLamp from './components/ChartInfoLamp';
import SummaryCard from './components/SummaryCard.tsx';
import StatusPieChart from './components/StatusPieChart.tsx';
import TeamPerformanceBarChart from './components/TeamPerformanceBarChart.tsx';
import DeliveryTrendLineChart from './components/DeliveryTrendLineChart.tsx';
import IndividualPerformanceChart from './components/IndividualPerformanceChart.tsx';
import BugVsIssuePieChart from './components/BugVsIssuePieChart.tsx';
import BugCreationTrendChart from './components/BugCreationTrendChart.tsx';
import TeamBugChart from './components/TeamBugChart.tsx';
import BugIssueByFeatureChart from './components/BugIssueByFeatureChart.tsx';
import AIInsightsModal from './components/AIInsightsModal.tsx';
import CumulativeFlowDiagram from './components/CumulativeFlowDiagram.tsx';
import LeadVsCycleTimeChart from './components/LeadVsCycleTimeChart.tsx';
import ThroughputHistogram from './components/ThroughputHistogram.tsx';
import MonteCarloSimulation from './components/MonteCarloSimulation.tsx';
import TeamThroughputTrendChart from './components/TeamThroughputTrendChart.tsx';
import ThroughputBreakdownChart from './components/ThroughputBreakdownChart.tsx';
import BottleneckAnalysisChart from './components/BottleneckAnalysisChart.tsx';
import { RootCauseDashboardWithErrorBoundary } from './components/RootCauseDashboard';
import { PeriodComparisonDashboard } from './components/PeriodComparisonDashboard';
import BacklogAnalysisDashboard from './components/BacklogAnalysisDashboard.tsx';
import ImpedimentosDashboard from './components/ImpedimentosDashboard.tsx';
import POAnalysisDashboard from './components/POAnalysisDashboard.tsx';
import TopTagsChart from './components/TopTagsChart.tsx';
import CycleTimeByTagChart from './components/CycleTimeByTagChart.tsx';
import WorkItemTable from './components/WorkItemTable.tsx';
import ClientItemDistributionChart from './components/ClientItemDistributionChart.tsx';
import ClientCycleTimeChart from './components/ClientCycleTimeChart.tsx';
import ClientThroughputChart from './components/ClientThroughputChart.tsx';
import AgingItemsCard from './components/AgingItemsCard.tsx';
import WIPLimits from './components/WIPLimits.tsx';
import CycleTimeAnalyticsDashboard from './components/CycleTimeAnalyticsDashboard.tsx';
import TeamInsightsDashboard from './components/TeamInsightsDashboard.tsx';
import TabsConfigModal, { loadTabsConfig, saveTabsConfig } from './components/TabsConfigModal.tsx';
import PullRequestsDashboard from './components/PullRequestsDashboard.tsx';
import ScrumCTCDashboard from './components/ScrumCTCDashboard.tsx';
import GanttDashboard from './components/GanttDashboard.tsx';
import DORAMetricsDashboard from './components/DORAMetricsDashboard.tsx';
import SLATrackingDashboard from './components/SLATrackingDashboard.tsx';
import ExecutiveHomeDashboard from './components/ExecutiveHomeDashboard.tsx';
import FlowEfficiencyChart from './components/FlowEfficiencyChart.tsx';
import PainelMensalDashboard from './components/PainelMensalDashboard.tsx';
import FluxoDevQADashboard from './components/FluxoDevQADashboard.tsx';
import ActivityHeatmap from './components/ActivityHeatmap.tsx';
import ReworkAnalysisChart from './components/ReworkAnalysisChart.tsx';
import StoryPointsVsCycleTimeChart from './components/StoryPointsVsCycleTimeChart.tsx';
import MetasDashboard from './components/MetasDashboard.tsx';
import DocumentationDashboard from './components/DocumentationDashboard.tsx';
import TeamComparisonDashboard from './components/TeamComparisonDashboard.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import DevTrackerDashboard from './components/DevTrackerDashboard.tsx';
import TeamEvolutionDashboard from './components/TeamEvolutionDashboard.tsx';
import CeremoniesDashboard from './components/CeremoniesDashboard.tsx';
import QATrackerDashboard from './components/QATrackerDashboard.tsx';
import RetroDashboard from './components/retro/RetroDashboard.tsx';

// Import Types
import { WorkItem, WorkItemFilters } from './types.ts';

// Import Metrics
import { calculatePerformanceMetrics, COMPLETED_STATES, IN_PROGRESS_STATES, p85, semBacklogNew } from './utils/metrics.ts';
import { bugProducao } from './utils/painelMensal.ts';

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

type Tab ='executive' | 'team-insights' | 'team-evolution' | 'cycle-analytics' | 'performance' | 'quality' | 'kanban' | 'detailed-throughput' | 'bottlenecks' | 'tags' | 'clients' | 'montecarlo' | 'item-list' | 'rootcause' | 'period-comparison' | 'backlog' | 'impedimentos' | 'po-analysis' | 'pull-requests' | 'scrum-ctc' | 'gantt' | 'dora' | 'sla' | 'metas' | 'documentation' | 'team-comparison' | 'devtracker' | 'rituals' | 'qa-tracker' | 'painel-mensal' | 'retro' | 'fluxo-dev-qa';

type QuickFilter = 'weekly' | 'biweekly' | 'monthly' | 'global';

const QUICK_FILTER_EXCLUDED_TABS: Tab[] = ['period-comparison', 'team-comparison', 'pull-requests', 'documentation', 'devtracker', 'team-evolution', 'rituals', 'qa-tracker', 'painel-mensal', 'team-insights', 'cycle-analytics', 'scrum-ctc', 'gantt', 'retro', 'fluxo-dev-qa'];

const DEFAULT_TAB_CONFIG = [
  // 🏛️ Gestão: o que a gestão acompanha (planilhas de indicadores)
  { id: 'painel-mensal', label: '📅 Painel por Time', visible: true },
  { id: 'executive', label: '🎯 Visão Executiva', visible: true },
  // 🧭 1. Camada Executiva
  { id: 'performance', label: '📈 Performance Geral', visible: true },
  { id: 'team-insights', label: '👥 Insights por Time', visible: true },
  { id: 'team-evolution', label: '📅 Evolução Times', visible: true },
  { id: 'metas', label: '🏁 Metas por Time', visible: true },
  { id: 'sla', label: '📋 SLA Tracking', visible: true },
  // 🔄 2. Fluxo e Entregas
  { id: 'kanban', label: '📊 Fluxo Contínuo (Kanban)', visible: true },
  { id: 'cycle-analytics', label: '⏱️ Cycle Time Analytics', visible: true },
  { id: 'detailed-throughput', label: '📉 Vazão Detalhada', visible: true },
  { id: 'po-analysis', label: '📥 Análise de Demanda', visible: true },
  { id: 'backlog', label: '📚 Análise de Backlog', visible: true },
  { id: 'montecarlo', label: '🎲 Previsão (Monte Carlo)', visible: true },
  // 🚧 3. Riscos e Bloqueios
  { id: 'bottlenecks', label: '🚧 Gargalos (Estimado)', visible: true },
  { id: 'impedimentos', label: '⚠️ Impedimentos', visible: true },
  // 🧠 4. Qualidade e Engenharia
  { id: 'quality', label: '✅ Qualidade', visible: true },
  { id: 'rootcause', label: '🔍 Root Cause (Issues)', visible: true },
  { id: 'period-comparison', label: '📊 Comparação de Períodos', visible: true },
  { id: 'pull-requests', label: '🔀 Pull Requests & Code Review', visible: true },
  { id: 'dora', label: '🚀 Indicadores DevOps', visible: true },
  { id: 'tags', label: '🏷️ Análise de Tags', visible: true },
  // 👥 5. Visões Específicas
  { id: 'clients', label: '🏢 Análise por Cliente', visible: true },
  { id: 'scrum-ctc', label: '🏃 Scrum', visible: true },
  { id: 'gantt', label: '📅 Gantt por Time', visible: true },
  { id: 'team-comparison', label: '👥 Pessoas & Senioridade', visible: true },
  // 📋 6. Operacional / Dados Brutos
  { id: 'item-list', label: '📝 Lista de Itens', visible: true },
  // 📚 7. Suporte e Governança
  { id: 'documentation', label: '📖 Documentação', visible: true },
  // 👤 8. Gestão do Time
  { id: 'devtracker', label: '🗂️ DevTracker', visible: true },
  { id: 'fluxo-dev-qa', label: '🧭 Fluxo Dev/QA', visible: true },
  // 🏛️ 9. Governança Ágil
  { id: 'rituals', label: '🗓️ Ritos & Cerimônias', visible: true },
  { id: 'retro', label: '🔁 Retrô', visible: true },
  // 🧪 10. Qualidade
  { id: 'qa-tracker', label: '🧪 QA Tracker', visible: true },
];

const App = () => {
  const { isAuthenticated, isLoading: authLoading, isAdmin, user, token } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    const params = new URLSearchParams(window.location.search);
    const urlTab = params.get('tab') as Tab;
    return urlTab && DEFAULT_TAB_CONFIG.some(t => t.id === urlTab) ? urlTab : 'executive';
  });
  const [showUserManagement, setShowUserManagement] = useState(false);
  const [showNotificationHistory, setShowNotificationHistory] = useState(false);
  const [showTeamsIntegration, setShowTeamsIntegration] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const { workItems, loading: loadingWIs, error: errorWIs, lastSyncStatus, syncing, handleSync } = useAzureDevOpsData(isAuthenticated);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalData, setModalData] = useState<ModalData | null>(null);
  const [aiInsight, setAiInsight] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [tabsConfig, setTabsConfig] = useState(() => loadTabsConfig(DEFAULT_TAB_CONFIG));
  const [isTabsConfigOpen, setIsTabsConfigOpen] = useState(false);

  // Abas realmente visíveis pro usuário atual: precisa estar habilitada globalmente (tabsConfig.visible)
  // E, se o usuário tiver restrição (tabPermissions é um array, mesmo que vazio), estar na lista permitida.
  const visibleTabs = useMemo(
    () => tabsConfig
      .filter(t => t.visible)
      .filter(t => !user?.tabPermissions || user.tabPermissions.includes(t.id)),
    [tabsConfig, user?.tabPermissions]
  );

  // Se a aba ativa não estiver mais entre as permitidas (restrição mudou, ou é a aba padrão fora da lista),
  // troca pra primeira aba permitida — nunca renderiza conteúdo de uma aba que o usuário não deveria ver.
  useEffect(() => {
    if (!visibleTabs.length) return;
    if (!visibleTabs.some(t => t.id === activeTab)) {
      setActiveTab(visibleTabs[0].id as Tab);
    }
  }, [visibleTabs, activeTab]);

  // ── buscar config global de abas do backend (para não-admins)
  const GLOBAL_TABS_KEY = 'global_tabs_config';
  const APP_API_URL = import.meta.env.VITE_API_URL || '';

  useEffect(() => {
    if (!isAuthenticated || !token) return;
    const fetchGlobalTabs = async () => {
      try {
        const res = await fetch(`${APP_API_URL}/api/settings/${GLOBAL_TABS_KEY}`, {
          headers: { 'Authorization': `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (data.value && !isAdmin) {
            // Não-admin: utilizar configuração definida pelo admin
            // Merge: garante que abas adicionadas após a última config do admin também apareçam
            const savedIds = new Set((data.value as { id: string }[]).map(t => t.id));
            const merged = [
              ...data.value,
              ...DEFAULT_TAB_CONFIG.filter(t => !savedIds.has(t.id)),
            ];
            setTabsConfig(merged);
          }
        }
      } catch { /* sem conexão: usa configuração local */ }
    };
    fetchGlobalTabs();
  }, [isAuthenticated, token, isAdmin]);
  const [filterBarCollapsed, setFilterBarCollapsed] = useState(false);

  const initialWorkItemFilters: WorkItemFilters = {
    period: 180,
    teams: [],
    assignedTos: [],
    types: [],
    states: [],
    clients: [],
    tags: [],
    priorities: [],
    periodMode: undefined,
    specificMonth: undefined,
    customStartDate: undefined,
    customEndDate: undefined,
    excludeImpedimentos: false,
    excludeBloqueios: false,
    excludeNew: false,
  };

  const [workItemFilters, setWorkItemFilters] = useState<WorkItemFilters>(initialWorkItemFilters);

  // Calcular datas do período para passar para componentes
  const periodDates = useMemo(() => {
    const now = new Date();
    let startDate: Date;
    let endDate: Date = now;

    if (workItemFilters.periodMode === 'specific-month' && workItemFilters.specificMonth) {
      const [year, month] = workItemFilters.specificMonth.split('-').map(Number);
      startDate = new Date(year, month - 1, 1);
      endDate = new Date(year, month, 0, 23, 59, 59);
    } else if (workItemFilters.periodMode === 'custom' && workItemFilters.customStartDate && workItemFilters.customEndDate) {
      // 'T00:00:00' = meia-noite local (sem isso 'yyyy-mm-dd' vira meia-noite UTC = 21h do dia anterior aqui).
      startDate = new Date(workItemFilters.customStartDate + 'T00:00:00');
      endDate = new Date(workItemFilters.customEndDate + 'T23:59:59');
    } else if (workItemFilters.period === -1) {
      // Começo do Mês (-30): equivalente à query Azure DevOps @StartOfMonth('-30d') AND < @StartOfMonth
      startDate = startOfMonth(subMonths(now, 1));
      endDate = endOfMonth(subMonths(now, 1));
    } else {
      startDate = workItemFilters.period === 8 ? subDays(now, 7) : subDays(now, workItemFilters.period);
    }
    return { startDate, endDate };
    // workItems: a cada sync o "agora" do período anda junto, senão o que fechou depois de abrir a aba ficava de fora.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workItemFilters, workItems]);

  // period 0 é "Todos" — mas o Personalizado também grava period 0, e aí o intervalo escolhido tem que valer.
  const filtraPorData = workItemFilters.period !== 0
    || (workItemFilters.periodMode === 'custom' && !!workItemFilters.customStartDate && !!workItemFilters.customEndDate);

  // Filtros da barra, menos o período: cada métrica escolhe a própria data (conclusão, movimentação ou abertura).
  const passaFiltros = useCallback((item: WorkItem) => {
    if (workItemFilters.teams.length > 0 && !workItemFilters.teams.includes(item.team)) return false;
    if (workItemFilters.assignedTos.length > 0 && !workItemFilters.assignedTos.includes(item.assignedTo || '')) return false;
    if (workItemFilters.types.length > 0 && !workItemFilters.types.includes(item.type)) return false;
    if (workItemFilters.states.length > 0 && !workItemFilters.states.includes(item.state)) return false;
    if (workItemFilters.clients.length > 0 && !workItemFilters.clients.includes(item.tipoCliente || '')) return false;
    if (workItemFilters.priorities.length > 0 && !workItemFilters.priorities.includes(String(item.priority || ''))) return false;
    const itemTags = Array.isArray(item.tags) ? item.tags : (item.tags ? item.tags.split(';').map(t => t.trim()) : []);
    if (workItemFilters.tags.length > 0 && (!itemTags.length || !itemTags.some(t => workItemFilters.tags.includes(t)))) return false;
    // Excluir itens com impedimento ou bloqueio ativo
    if (workItemFilters.excludeImpedimentos && item.impedimento === true) return false;
    if (workItemFilters.excludeBloqueios && item.bloqueio === true) return false;
    return true;
  }, [workItemFilters]);

  const filteredWorkItems = useMemo(() => {
    const { startDate, endDate } = periodDates;
    return workItems.filter(item => {
      // Usa closedDate para itens concluídos (throughput preciso), changedDate para demais
      const isCompleted = COMPLETED_STATES.includes(item.state);
      const itemDate = isCompleted && item.closedDate 
        ? new Date(item.closedDate as string) 
        : new Date(item.changedDate || item.createdDate);
      if (filtraPorData && (itemDate < startDate || itemDate > endDate)) return false;
      return passaFiltros(item);
    });
  }, [workItems, periodDates, filtraPorData, passaFiltros]);

  // ── Quick Filter (Filtro Rápido) ──
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('global');

  // Início do Filtro Rápido; null = Período Global. workItems nas dependências renova o "agora" a cada sync.
  const quickCutoff = useMemo(() => {
    const now = new Date();
    switch (quickFilter) {
      case 'weekly': return subWeeks(now, 1);
      case 'biweekly': return subWeeks(now, 2);
      case 'monthly': return subMonths(now, 1);
      default: return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickFilter, workItems]);

  const quickFilteredWorkItems = useMemo(() => {
    if (!quickCutoff) return filteredWorkItems;
    return filteredWorkItems.filter(item => {
      const d = item.closedDate ? new Date(item.closedDate as string)
        : new Date(item.changedDate || item.createdDate);
      return d >= quickCutoff;
    });
  }, [filteredWorkItems, quickCutoff]);

  // Janela de datas efetiva (Período + Filtro Rápido) pras métricas que contam por outra data. inicio null = Todos.
  const janela = useMemo(() => {
    let inicio: Date | null = filtraPorData ? periodDates.startDate : null;
    if (quickCutoff && (!inicio || quickCutoff > inicio)) inicio = quickCutoff;
    return { inicio, fim: filtraPorData ? periodDates.endDate : new Date() };
  }, [filtraPorData, periodDates, quickCutoff]);

  // Bugs contam pela data de abertura, como no Painel por Time: o bug aberto no período e fechado depois dele
  // continua sendo do período (o filtro por movimentação deixaria ele de fora num mês passado).
  const criadosNoPeriodo = useMemo(() => workItems.filter(item => {
    const criado = new Date(item.createdDate);
    if ((janela.inicio && criado < janela.inicio) || criado > janela.fim) return false;
    return passaFiltros(item);
  }), [workItems, janela, passaFiltros]);

  // Mesma exclusão de impedimento/bloqueio de filteredWorkItems, mas SEM o resto da barra grande (Equipe,
  // Responsável, Tipo, Status, Prioridade, Tags, Período) — pras abas que escondem essa barra mas têm Time/
  // Período próprios (Insights por Time, Evolução Times, Cycle Time Analytics, Painel por Time, Comparação de
  // Períodos). Sem isso, um filtro deixado ativo em outra aba "vazava" pra essas, sem jeito de ver ou tirar.
  const impedimentoFilteredWorkItems = useMemo(() => workItems.filter(item => {
    if (workItemFilters.excludeImpedimentos && item.impedimento === true) return false;
    if (workItemFilters.excludeBloqueios && item.bloqueio === true) return false;
    return true;
  }), [workItems, workItemFilters.excludeImpedimentos, workItemFilters.excludeBloqueios]);

  // "Ignorar backlog (New)": só nas métricas de estoque e espera. Qualidade, criadosNoPeriodo, Painel, Scrum,
  // Gantt e Comparação seguem com o New, porque ali ele é escopo ou demanda real.
  const dadosBacklog = useMemo(() => workItemFilters.excludeNew ? semBacklogNew(quickFilteredWorkItems) : quickFilteredWorkItems,
    [quickFilteredWorkItems, workItemFilters.excludeNew]);
  const dadosBacklogTimes = useMemo(() => workItemFilters.excludeNew ? semBacklogNew(impedimentoFilteredWorkItems) : impedimentoFilteredWorkItems,
    [impedimentoFilteredWorkItems, workItemFilters.excludeNew]);

  const handleGenerateInsights = async () => {
      setAiLoading(true);
      setAiError('');
      setAiInsight('');
      
      try {
        const ai = new GoogleGenAI({ apiKey: import.meta.env.VITE_GEMINI_API_KEY as string });
        
        let contextData = JSON.stringify({
          filters: workItemFilters,
          data: quickFilteredWorkItems.slice(0, 30).map(d => ({...d, title: undefined})) // Limita o tamanho e remove o ruído do título
        });
        let prompt = `Você é um analista de engenharia de software e agilidade sênior. Analise os seguintes dados (já filtrados) do Azure DevOps em JSON e forneça insights acionáveis em português do Brasil. Formate sua resposta usando markdown.`;

        if (activeTab === 'kanban') {
            prompt += `\nFoco em: análise de fluxo (WIP, Throughput, Cycle Time, Lead Time), previsibilidade, e saúde do fluxo de trabalho. Compare Lead Time vs. Cycle Time para identificar gargalos no backlog.`;
        } else if (activeTab === 'cycle-analytics') {
            prompt += `\nFoco em: análise detalhada de Cycle Time. Compare times, identifique tendências, analise P85 e sugira melhorias.`;
        } else if (activeTab === 'team-insights') {
            prompt += `\nFoco em: gerar um relatório consolidado para o time selecionado. Analise throughput, cycle time, qualidade, e dê recomendações acionáveis.`;
        } else if (activeTab === 'detailed-throughput') {
             prompt += `\nFoco em: detalhar a vazão (throughput). Compare a performance entre times, identifique quem são as pessoas que mais entregam e quais tipos de item são mais comuns.`;
        } else if (activeTab === 'bottlenecks') {
            prompt += `\nFoco em: identificar gargalos no fluxo de trabalho. Analise o tempo gasto em cada status e aponte quais etapas estão demorando mais e por quê.`;
        }  else if (activeTab === 'tags') {
            prompt += `\nFoco em: analisar o uso de tags. Identifique as tags mais comuns e analise se itens com certas tags levam mais tempo para serem concluídos, sugerindo possíveis correlações.`;
        } else if (activeTab === 'clients') {
            prompt += `\nFoco em: analisar a demanda por cliente. Identifique quais clientes geram mais trabalho, qual o cycle time médio para cada um e se há algum padrão notável.`;
        } else if (activeTab === 'item-list') {
            prompt += `\nFoco em: resumir as características principais da lista de itens de trabalho fornecida. Identifique padrões comuns, como o tipo de trabalho mais frequente, o status predominante, ou times/pessoas com mais itens atribuídos.`;
        } else { // performance or quality
            prompt += `\nFoco em: vazão, cycle time, gargalos, e análise de qualidade (Bugs vs. Issues).`;
        }
        
        prompt += `\n\nDados: ${contextData}`;
        
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
        });

        setAiInsight(response.text);

      } catch (error) {
          console.error("Erro ao gerar insights:", error);
          setAiError("Não foi possível gerar os insights. Tente novamente.");
      } finally {
          setAiLoading(false);
      }
  };

  const { total, completed, inProgress, avgCycleTime, p85CycleTime, comCycleTime } = useMemo(() => calculatePerformanceMetrics(dadosBacklog), [dadosBacklog]);

  // Comparison with previous period
  const previousPeriodComparison = useMemo(() => {
    if (workItemFilters.period === 0) return null;
    const now = new Date();
    const periodDays = workItemFilters.period || 180;
    const prevStart = new Date(now.getTime() - periodDays * 2 * 24 * 60 * 60 * 1000);
    const prevEnd = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000);
    
    let prevItems = workItems.filter(item => {
      const d = new Date(item.changedDate || item.createdDate);
      return d >= prevStart && d <= prevEnd;
    });
    
    if (workItemFilters.excludeNew) prevItems = semBacklogNew(prevItems);
    const prevMetrics = calculatePerformanceMetrics(prevItems);
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;
    const prevCompletionRate = prevMetrics.total > 0 ? Math.round((prevMetrics.completed / prevMetrics.total) * 100) : 0;
    const prevCompletedItems = prevItems.filter(i => COMPLETED_STATES.includes(i.state));

    return {
      completionRate,
      prevTotal: prevMetrics.total,
      prevCompleted: prevMetrics.completed,
      prevCompletionRate,
      totalDiff: total - prevMetrics.total,
      completedDiff: completed - prevMetrics.completed,
      prevItems,
      prevCompletedItems,
    };
  }, [workItems, workItemFilters.period, workItemFilters.excludeNew, total, completed]);
  
  // string (não Tab) pra poder ser passado direto como prop estável pro Sidebar sem wrapper inline
  // a cada render (o wrapper quebraria o React.memo do Sidebar).
  const handleTabClick = useCallback((tab: string) => {
    setActiveTab(tab as Tab);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', tab);
    window.history.replaceState({}, '', url.toString());
  }, []);

  const openUserManagement = useCallback(() => setShowUserManagement(true), []);
  const openNotificationHistory = useCallback(() => setShowNotificationHistory(true), []);
  const openTeamsIntegration = useCallback(() => setShowTeamsIntegration(true), []);
  const openSettings = useCallback(() => setShowSettings(true), []);
  const openTabsConfig = useCallback(() => setIsTabsConfigOpen(true), []);

  const handleOpenModal = () => {
    setAiInsight('');
    setAiError('');
    setIsModalOpen(true);
  }

  const SectionHeader: React.FC<{ title: string }> = ({ title }) => (
    <div className="flex items-center gap-3 mb-4">
      <h2 className="text-xl md:text-2xl font-bold text-ds-light-text">{title}</h2>
      <button
        onClick={handleOpenModal}
        className="text-ds-green hover:text-white transition-colors"
        aria-label="Gerar Insights com Inteligência Artificial"
        title="Gerar Insights com IA"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
        </svg>
      </button>
    </div>
  );

  const renderContent = () => {
    if (loadingWIs) return <div className="text-center p-10 text-ds-light-text">Carregando dados do backend...</div>;
    if (errorWIs) return <div className="text-center p-10 text-red-500">Erro ao carregar dados do backend. Verifique se o servidor está rodando.</div>;

    if (!visibleTabs.length) {
      return (
        <div className="text-center p-10 text-ds-light-text">
          <p className="text-lg font-semibold mb-2">🙅 Ops! Nenhuma aba disponível.</p>
          <p className="text-ds-text">Fale com o administrador.</p>
        </div>
      );
    }
    if (!visibleTabs.some(t => t.id === activeTab)) return null; // aguarda o useEffect trocar pra uma aba permitida

    switch (activeTab) {
      case 'team-insights':
        return (
          <>
            <SectionHeader title="Insights por Time" />
            <TeamInsightsDashboard data={dadosBacklogTimes} />
          </>
        );
      case 'team-evolution':
        return (
          <>
            <SectionHeader title="Evolução por Time" />
            <TeamEvolutionDashboard data={impedimentoFilteredWorkItems} ignorarNew={!!workItemFilters.excludeNew} />
          </>
        );
      case 'cycle-analytics':
        return (
          <>
            <SectionHeader title="Cycle Time Analytics" />
            <CycleTimeAnalyticsDashboard data={dadosBacklogTimes} />
          </>
        );
      case 'performance': {
        const perfCompletedItems = dadosBacklog.filter(i => COMPLETED_STATES.includes(i.state));
        const perfInProgressItems = dadosBacklog.filter(i => IN_PROGRESS_STATES.includes(i.state));
        return (
          <>
            <SectionHeader title="Visão Geral de Performance" />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6 mb-6">
              <SummaryCard title="Total de Itens" value={total} onClick={() => setModalData({ title: 'Total de Itens', items: dadosBacklog, color: '#7FD320' })} />
              <SummaryCard title="Concluídos no Período" value={completed} onClick={() => setModalData({ title: 'Concluídos no Período', items: perfCompletedItems, color: '#64FFDA' })} />
              <SummaryCard title="Em Progresso" value={inProgress} onClick={() => setModalData({ title: 'Em Progresso', items: perfInProgressItems, color: '#47C5FB' })} />
              <SummaryCard title="Cycle Time P85" value={p85CycleTime ?? '–'} unit="dias" subtitle={`média ${avgCycleTime} dias`} onClick={() => setModalData({ title: 'Itens usados no Cycle Time (concluídos que passaram pelo Doing)', items: comCycleTime, color: '#FFB86C' })} />
              <SummaryCard title="Taxa de Conclusão" value={`${total > 0 ? Math.round((completed / total) * 100) : 0}%`} onClick={() => setModalData({ title: 'Concluídos no Período', items: perfCompletedItems, color: '#64FFDA' })} />
            </div>
            {/* Comparison with previous period */}
            {previousPeriodComparison && previousPeriodComparison.prevTotal > 0 && (
              <div className="bg-ds-navy p-4 rounded-lg border border-ds-border mb-6">
                <h3 className="text-ds-light-text font-bold text-sm mb-2">📊 Comparativo com Período Anterior</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-center">
                  <div className="cursor-pointer hover:bg-ds-muted/10 rounded-lg p-1 transition-colors" onClick={() => setModalData({ title: 'Total Atual', items: dadosBacklog, color: '#7FD320' })}>
                    <p className="text-ds-text text-xs">Total Atual</p>
                    <p className="text-lg font-bold text-ds-light-text">{total}</p>
                    <p className={`text-xs ${previousPeriodComparison.totalDiff >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                      {previousPeriodComparison.totalDiff >= 0 ? '▲' : '▼'} {Math.abs(previousPeriodComparison.totalDiff)} vs anterior
                    </p>
                  </div>
                  <div className="cursor-pointer hover:bg-ds-muted/10 rounded-lg p-1 transition-colors" onClick={() => setModalData({ title: 'Concluídos Atual', items: perfCompletedItems, color: '#64FFDA' })}>
                    <p className="text-ds-text text-xs">Concluídos Atual</p>
                    <p className="text-lg font-bold text-ds-green">{completed}</p>
                    <p className={`text-xs ${previousPeriodComparison.completedDiff >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                      {previousPeriodComparison.completedDiff >= 0 ? '▲' : '▼'} {Math.abs(previousPeriodComparison.completedDiff)} vs anterior
                    </p>
                  </div>
                  <div className="cursor-pointer hover:bg-ds-muted/10 rounded-lg p-1 transition-colors" onClick={() => setModalData({ title: 'Concluídos Atual', items: perfCompletedItems, color: '#64FFDA' })}>
                    <p className="text-ds-text text-xs">Conclusão Atual</p>
                    <p className="text-lg font-bold text-ds-green">{previousPeriodComparison.completionRate}%</p>
                  </div>
                  <div className="cursor-pointer hover:bg-ds-muted/10 rounded-lg p-1 transition-colors" onClick={() => setModalData({ title: 'Concluídos no Período Anterior', items: previousPeriodComparison.prevCompletedItems, color: '#8892B0' })}>
                    <p className="text-ds-text text-xs">Conclusão Anterior</p>
                    <p className="text-lg font-bold text-ds-text">{previousPeriodComparison.prevCompletionRate}%</p>
                  </div>
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                <ChartInfoLamp info="Este gráfico mostra a distribuição dos status dos itens de trabalho. Ajuda a identificar gargalos e priorizar ações para melhorar o fluxo de trabalho." />
                <h3 className="text-ds-light-text font-bold text-lg mb-4">Status Geral</h3>
                <StatusPieChart data={dadosBacklog} />
              </div>
              <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                <ChartInfoLamp info="Este gráfico apresenta a performance dos times, mostrando entregas e itens em progresso. Auxilia na comparação entre equipes e na tomada de decisão sobre alocação de recursos." />
                <h3 className="text-ds-light-text font-bold text-lg mb-4">Performance dos Times</h3>
                <TeamPerformanceBarChart data={quickFilteredWorkItems} />
              </div>
              <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                <ChartInfoLamp info="A tendência de entregas mostra o ritmo de conclusão dos itens ao longo do tempo. Ajuda a prever entregas futuras e identificar períodos de alta ou baixa produtividade." />
                <h3 className="text-ds-light-text font-bold text-lg mb-4">Tendência de Entregas</h3>
                <DeliveryTrendLineChart data={quickFilteredWorkItems} period={workItemFilters.period} />
              </div>
              <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                <ChartInfoLamp info="Este gráfico destaca os colaboradores com maior número de entregas. Facilita reconhecer talentos, identificar sobrecarga e promover ações de reconhecimento ou equilíbrio de trabalho." />
                <h3 className="text-ds-light-text font-bold text-lg mb-4">Top 10 - Performance Individual</h3>
                <IndividualPerformanceChart data={quickFilteredWorkItems} />
              </div>
            </div>
            
            {/* Seção de Itens Envelhecidos e WIP Limits */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
              <div className="h-125">
                <ChartInfoLamp info="Mostra os itens mais antigos em progresso, ajudando a identificar trabalho estagnado que pode precisar de atenção ou repriorização." />
                <AgingItemsCard workItems={dadosBacklog} />
              </div>
              <div className="h-125">
                <ChartInfoLamp info="Exibe os limites de trabalho em progresso (WIP) por coluna, time e pessoa. WIP alto pode indicar sobrecarga e multitasking excessivo." />
                <WIPLimits workItems={quickFilteredWorkItems} />
              </div>
            </div>
            {/* Activity Heatmap */}
            <div className="mt-6">
              <ChartInfoLamp info="Mapa de calor mostrando os horários e dias com maior atividade de movimentação de itens. Útil para entender padrões de trabalho da equipe." />
              <ActivityHeatmap data={quickFilteredWorkItems} />
            </div>
          </>
        );
      }
      case 'quality': {
        // Regras do Painel por Time: Bugs Produção = Issue de cliente do tipo Correção (critério da gestão); Bugs internos =
        // tipo Bug, o que o QA pega antes de produção (Índice de Retrabalho). Os dois contam pela data de abertura.
        const bugsProducao = criadosNoPeriodo.filter(bugProducao);
        const bugsInternos = criadosNoPeriodo.filter(i => i.type === 'Bug');
        const producaoAbertos = bugsProducao.filter(i => !COMPLETED_STATES.includes(i.state));
        const internosAbertos = bugsInternos.filter(i => !COMPLETED_STATES.includes(i.state));
        // MTTR: P85 do Cycle Time dos Bugs Produção resolvidos no período (a regra de CT de todas as abas).
        const producaoResolvidos = quickFilteredWorkItems.filter(i => bugProducao(i) && COMPLETED_STATES.includes(i.state) && i.cycleTime != null);
        const mttr = p85(producaoResolvidos.map(i => i.cycleTime as number));
        const totalBugs = bugsInternos.length + bugsProducao.length;
        const pegosAntes = totalBugs > 0 ? Math.round((bugsInternos.length / totalBugs) * 1000) / 10 : 0;
        return (
          <>
            <SectionHeader title="Análise de Qualidade" />
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-6 mb-3">
                <SummaryCard title="Bugs Produção" value={bugsProducao.length} subtitle="abertos no período" onClick={() => setModalData({ title: 'Bugs Produção abertos no período (critério da gestão)', items: bugsProducao, color: '#FF5555' })} />
                <SummaryCard title="Bugs Produção em aberto" value={producaoAbertos.length} subtitle="dos abertos no período" onClick={() => setModalData({ title: 'Bugs Produção ainda em aberto', items: producaoAbertos, color: '#FFB86C' })} />
                <SummaryCard title="Bugs internos" value={bugsInternos.length} subtitle="abertos no período" onClick={() => setModalData({ title: 'Bugs internos abertos no período', items: bugsInternos, color: '#FF79C6' })} />
                <SummaryCard title="Bugs internos em aberto" value={internosAbertos.length} subtitle="dos abertos no período" onClick={() => setModalData({ title: 'Bugs internos ainda em aberto', items: internosAbertos, color: '#FF79C6' })} />
                <SummaryCard title="MTTR P85" value={mttr ?? '–'} unit="dias" subtitle="Bugs Produção resolvidos" onClick={() => setModalData({ title: 'Bugs Produção resolvidos no período (base do MTTR)', items: producaoResolvidos, color: '#47C5FB' })} />
                <SummaryCard title="Pegos antes de produção" value={`${pegosAntes}%`} subtitle="bugs internos ÷ todos os bugs" onClick={() => setModalData({ title: 'Bugs internos + Bugs Produção abertos no período', items: [...bugsInternos, ...bugsProducao], color: '#64FFDA' })} />
            </div>
            <p className="text-ds-text text-xs mb-6">
              Mesmas regras do Painel por Time. <strong className="text-ds-light-text">Bugs Produção</strong>: Issue de cliente do tipo
              Correção (critério da gestão), sem as Removed/Disapproved. <strong className="text-ds-light-text">Bugs internos</strong>: tipo Bug,
              o que o QA pega antes de produção. Os dois contam pela data de abertura. <strong className="text-ds-light-text">MTTR P85</strong>:
              85% dos Bugs Produção resolvidos no período levaram até esse número de dias desde o início do Doing.
            </p>
             <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                  <ChartInfoLamp info="Este gráfico compara a quantidade de bugs e issues abertas. Ajuda a entender o perfil dos problemas e priorizar ações corretivas ou preventivas." />
                  <h3 className="text-ds-light-text font-bold text-lg mb-4">Bugs vs. Issues</h3>
                  <BugVsIssuePieChart data={quickFilteredWorkItems} />
                </div>
                <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                  <ChartInfoLamp info="Mostra a distribuição de bugs e issues por time. Permite identificar áreas com maior incidência de problemas e direcionar treinamentos ou melhorias." />
                  <h3 className="text-ds-light-text font-bold text-lg mb-4">Bugs e Issues por Time</h3>
                  <TeamBugChart data={quickFilteredWorkItems} />
                </div>
                <div className="col-span-1 lg:col-span-2 bg-ds-navy p-4 rounded-lg border border-ds-border">
                  <ChartInfoLamp info="A tendência de criação mostra o surgimento de bugs e issues ao longo do tempo. Ajuda a identificar picos de problemas e avaliar o impacto de mudanças ou releases." />
                  <h3 className="text-ds-light-text font-bold text-lg mb-4">Tendência de Criação</h3>
                  <BugCreationTrendChart data={quickFilteredWorkItems} period={workItemFilters.period} />
                </div>
            </div>
            {/* Rework Analysis */}
            <div className="mt-6">
              <ChartInfoLamp info="Analisa a taxa de retrabalho por time e pessoa. Identifica reincidência de bugs, ajudando a priorizar melhorias de qualidade e processo." />
              <ReworkAnalysisChart data={quickFilteredWorkItems} />
            </div>
            {/* Bugs e Issues por Feature */}
            <div className="mt-6 bg-ds-navy p-4 rounded-lg border border-ds-border">
              <ChartInfoLamp info="Mostra, por feature, quantos bugs foram encontrados antes de ir pra produção (detectados internamente) e quantos issues foram reportados pelo cliente após a entrega. Clique nas barras para ver os itens detalhados." />
              <h3 className="text-ds-light-text font-bold text-lg mb-4">Bugs e Issues por Feature</h3>
              <BugIssueByFeatureChart data={quickFilteredWorkItems} />
            </div>
          </>
        );
      }
      case 'clients':
        return (
          <>
            <SectionHeader title="Análise por Cliente" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                  <ChartInfoLamp info="Mostra a quantidade de itens por cliente, ajudando a identificar clientes mais ativos e oportunidades de relacionamento." />
                  <h3 className="text-ds-light-text font-bold text-lg mb-4">Distribuição de Itens por Cliente</h3>
                  <ClientItemDistributionChart data={dadosBacklog} />
                </div>
                <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                  <ChartInfoLamp info="P85 do cycle time por cliente: 85% dos itens concluídos do cliente levaram até esse número de dias desde o início do Doing. É a mesma regra do Painel por Time." />
                  <h3 className="text-ds-light-text font-bold text-lg mb-4">Cycle Time P85 por Cliente (dias)</h3>
                  <ClientCycleTimeChart data={quickFilteredWorkItems} />
                </div>
                 <div className="col-span-1 lg:col-span-2 bg-ds-navy p-4 rounded-lg border border-ds-border">
                  <ChartInfoLamp info="Mostra a quantidade de itens concluídos por cliente, facilitando a análise de produtividade e entrega." />
                  <h3 className="text-ds-light-text font-bold text-lg mb-4">Itens Concluídos por Cliente</h3>
                  <ClientThroughputChart data={quickFilteredWorkItems} />
                </div>
            </div>
          </>
        );
      case 'kanban':
        return (
          <>
            <SectionHeader title="Métricas de Fluxo e Kanban" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="lg:col-span-2 bg-ds-navy p-4 rounded-lg border border-ds-border">
                  <ChartInfoLamp info="O diagrama de fluxo cumulativo mostra o volume de trabalho em cada etapa do processo. Ajuda a visualizar gargalos e o andamento do fluxo." />
                  <h3 className="text-ds-light-text font-bold text-lg mb-4">Diagrama de Fluxo Cumulativo (WIP)</h3>
                  <CumulativeFlowDiagram data={dadosBacklog} period={workItemFilters.period} />
                </div>
                <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                  <ChartInfoLamp info="P85 do lead time (da abertura à conclusão) e do cycle time (do início do Doing à conclusão) das Issues e User Stories concluídas, por time. É a regra do Painel por Time: 85% dos itens levaram até esse número de dias." />
                  <h3 className="text-ds-light-text font-bold text-lg mb-4">Lead Time vs. Cycle Time por Time (P85, dias)</h3>
                  <LeadVsCycleTimeChart data={dadosBacklog} />
                </div>
                <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                  <ChartInfoLamp info="Quantas semanas do período tiveram cada faixa de entregas. As semanas sem nenhuma entrega aparecem no 0: são elas que mostram a irregularidade do fluxo." />
                  <h3 className="text-ds-light-text font-bold text-lg mb-4">Vazão Semanal (Histograma)</h3>
                  <ThroughputHistogram data={quickFilteredWorkItems} inicio={janela.inicio} fim={janela.fim} />
                </div>
            </div>
            {/* Flow Efficiency */}
            <ChartInfoLamp info="Fluxo de Eficiência na regra do Painel por Time: em cada Issue ou User Story concluída, tempo trabalhando (Active, Testando QA) ÷ (trabalhando + fila de code review e de QA); o número do time é a média dos itens. Meta de 45% a 50% (Sustentação, 50% a 55%). Vem do histórico real de mudança de estado no Azure DevOps." />
            <FlowEfficiencyChart data={quickFilteredWorkItems} />
          </>
        );
      case 'detailed-throughput':
        return (
            <>
                <SectionHeader title="Análise Detalhada de Vazão (Throughput)" />
                <div className="grid grid-cols-1 gap-6">
                    <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                      <ChartInfoLamp info="Mostra a tendência de vazão semanal por time, facilitando a análise de desempenho e previsibilidade das equipes." />
                      <h3 className="text-ds-light-text font-bold text-lg mb-4">Tendência de Vazão Semanal por Time</h3>
                      <TeamThroughputTrendChart data={quickFilteredWorkItems} />
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                        <ChartInfoLamp info="Apresenta a vazão por responsável, útil para identificar colaboradores mais produtivos e equilibrar demandas." />
                        <h3 className="text-ds-light-text font-bold text-lg mb-4">Vazão por Responsável</h3>
                        <ThroughputBreakdownChart data={quickFilteredWorkItems} groupBy="assignedTo" />
                      </div>
                       <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                        <ChartInfoLamp info="Mostra a vazão por tipo de item, ajudando a entender o perfil das entregas e priorizar tipos de trabalho." />
                        <h3 className="text-ds-light-text font-bold text-lg mb-4">Vazão por Tipo de Item</h3>
                        <ThroughputBreakdownChart data={quickFilteredWorkItems} groupBy="type" />
                      </div>
                    </div>
                </div>
            </>
        );
        case 'bottlenecks':
            return (
                <>
                    <SectionHeader title="Análise de Gargalos" />
                     <div className="grid grid-cols-1 gap-6">
                        <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                          <ChartInfoLamp info="Mostra o tempo médio em cada status, facilitando a identificação de gargalos e etapas que precisam de atenção." />
                          <h3 className="text-ds-light-text font-bold text-lg mb-4">Tempo Médio em Cada Status (Dias)</h3>
                          <BottleneckAnalysisChart data={dadosBacklog} />
                        </div>
                    </div>
                </>
            );
        case 'tags':
             return (
                <>
                    <SectionHeader title="Análise por Tags" />
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                          <ChartInfoLamp info="Exibe as tags mais utilizadas, útil para identificar temas recorrentes e oportunidades de padronização." />
                          <h3 className="text-ds-light-text font-bold text-lg mb-4">Top 10 Tags Mais Utilizadas</h3>
                          <TopTagsChart data={dadosBacklog} />
                        </div>
                        <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                           <ChartInfoLamp info="P85 do cycle time por tag: 85% dos itens concluídos com a tag levaram até esse número de dias desde o início do Doing. Ajuda a achar tipos de trabalho que demoram mais." />
                           <h3 className="text-ds-light-text font-bold text-lg mb-4">Cycle Time P85 por Tag (dias)</h3>
                          <CycleTimeByTagChart data={quickFilteredWorkItems} />
                        </div>
                    </div>
                </>
            );
      case 'montecarlo':
        return (
            <>
                {/* Monte Carlo não tem um título simples, então não usamos SectionHeader */}
                <MonteCarloSimulation data={quickFilteredWorkItems} filters={workItemFilters} inicio={janela.inicio} fim={janela.fim} />
            </>
        );
      case 'item-list':
        return (
            <>
                <SectionHeader title="Lista de Itens de Trabalho" />
                <div className="bg-ds-navy p-4 rounded-lg border border-ds-border">
                    <WorkItemTable data={dadosBacklog} />
                </div>
            </>
        );
      case 'rootcause':
        return (
          <>
            <SectionHeader title="Root Cause das Issues Fechadas" />
            <div className="mb-6">
              <ChartInfoLamp info="Esta aba avalia as causas raízes mais comuns em ISSUES fechadas, além de métricas e comparativos por tipo, prioridade e pessoa. Facilita a identificação de padrões e oportunidades de melhoria nos processos." />
              <RootCauseDashboardWithErrorBoundary 
                data={quickFilteredWorkItems} 
                allData={workItems}
                periodStartDate={periodDates.startDate}
                periodEndDate={periodDates.endDate}
              />
            </div>
          </>
        );
      case 'period-comparison':
        return (
          <>
            <SectionHeader title="Comparação de Períodos" />
            <div className="mb-6">
              <ChartInfoLamp info="Compare métricas entre dois períodos diferentes para identificar tendências e evoluções. Útil para validar impacto de melhorias ou identificar regressões." />
              <PeriodComparisonDashboard data={impedimentoFilteredWorkItems} />
            </div>
          </>
        );
      case 'backlog':
        return (
          <>
            <SectionHeader title="Análise de Backlog e Capacidade" />
            <div className="mb-6">
              <ChartInfoLamp info="Esta aba analisa a velocidade dos times (vazão, cycle time, lead time) e calcula quantas tarefas devem ser refinadas por tipo para manter um desenvolvimento saudável baseado no histórico do time." />
              <BacklogAnalysisDashboard data={dadosBacklog} />
            </div>
          </>
        );
      case 'impedimentos':
        return (
          <>
            <SectionHeader title="Análise de Impedimentos" />
            <div className="mb-6">
              <ChartInfoLamp info="Esta aba analisa tarefas com o campo Impedimento ativo ou com tag [IMPEDIMENTO], mostrando há quantos dias estão paradas, time responsável e tipo de work item. Clique nas barras para ver detalhes." />
              <ImpedimentosDashboard data={dadosBacklog} />
            </div>
          </>
        );
      case 'po-analysis':
        return (
          <>
            <SectionHeader title="Análise de Demanda" />
            <div className="mb-6">
              <ChartInfoLamp info="Esta aba analisa quem criou os work items no período, quantidade por pessoa e time, taxa de conclusão, qualidade da especificação (bugs gerados por item criado) e ranking de melhor desempenho." />
              <POAnalysisDashboard data={dadosBacklog} />
            </div>
          </>
        );
      case 'pull-requests':
        return (
          <>
            <SectionHeader title="Pull Requests & Code Review" />
            <PullRequestsDashboard />
          </>
        );
      case 'scrum-ctc':
        return (
          <>
            <SectionHeader title="Scrum Dashboard" />
            <ScrumCTCDashboard data={impedimentoFilteredWorkItems} />
            {/* Story Points vs Cycle Time — movido para cá pois é métrica Scrum */}
            <div className="mt-6">
              <StoryPointsVsCycleTimeChart data={impedimentoFilteredWorkItems} />
            </div>
          </>
        );
      case 'gantt':
        return (
          <>
            <SectionHeader title="Gantt por Time" />
            <GanttDashboard data={impedimentoFilteredWorkItems} />
          </>
        );
      case 'painel-mensal':
        return <PainelMensalDashboard data={impedimentoFilteredWorkItems} />;
      case 'executive':
        return (
          <>
            <SectionHeader title="Visão Executiva" />
            <ExecutiveHomeDashboard data={dadosBacklog} criados={criadosNoPeriodo} />
          </>
        );
      case 'dora':
        return (
          <>
            <SectionHeader title="Indicadores DevOps (Adaptados)" />
            <DORAMetricsDashboard data={quickFilteredWorkItems} />
          </>
        );
      case 'sla':
        return (
          <>
            <SectionHeader title="SLA Tracking" />
            <SLATrackingDashboard data={quickFilteredWorkItems} />
          </>
        );
      case 'metas':
        return (
          <>
            <SectionHeader title="Metas por Time" />
            <MetasDashboard data={dadosBacklog} periodDays={workItemFilters.period || 180} />
          </>
        );
      case 'team-comparison':
        return (
          <>
            <SectionHeader title="Pessoas & Senioridade" />
            <TeamComparisonDashboard data={workItems} />
          </>
        );
      case 'documentation':
        return (
          <>
            <SectionHeader title="Documentação" />
            <DocumentationDashboard />
          </>
        );
      case 'devtracker':
        return <DevTrackerDashboard />;
      case 'fluxo-dev-qa':
        return <FluxoDevQADashboard />;
      case 'rituals':
        return <CeremoniesDashboard />;
      case 'qa-tracker':
        return <QATrackerDashboard />;
      case 'retro':
        return <RetroDashboard />;
      default:
        return null;
    }
  };

  // Tela de loading enquanto verifica autenticação
  if (authLoading) {
    return (
      <div className="min-h-screen bg-ds-dark-blue flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-ds-green mx-auto mb-4"></div>
          <p className="text-ds-light-text">Carregando...</p>
        </div>
      </div>
    );
  }

  // Se não estiver autenticado, mostrar tela de login
  if (!isAuthenticated) {
    return <LoginPage />;
  }

  return (
    <div className="min-h-screen bg-ds-dark-blue">
      <Header lastSyncStatus={lastSyncStatus} onOpenUserManagement={isAdmin ? openUserManagement : undefined} onOpenNotificationHistory={isAdmin ? openNotificationHistory : undefined} onOpenTeamsIntegration={isAdmin ? openTeamsIntegration : undefined} onOpenSettings={isAdmin ? openSettings : undefined} onSync={handleSync} syncing={syncing} workItems={workItems} />

      {showUserManagement ? (
        <div className="p-6 md:p-10">
          <div className="flex items-center gap-4 mb-6">
            <button
              onClick={() => setShowUserManagement(false)}
              className="flex items-center gap-2 px-4 py-2 bg-ds-navy hover:bg-ds-border rounded-lg transition-colors text-sm text-ds-light-text"
            >
              ← Voltar ao Dashboard
            </button>
            <h2 className="text-xl font-bold text-ds-light-text">Gerenciamento de Usuários</h2>
          </div>
          <UserManagementPage />
        </div>
      ) : showNotificationHistory ? (
        <div className="p-6 md:p-10">
          <div className="flex items-center gap-4 mb-6">
            <button
              onClick={() => setShowNotificationHistory(false)}
              className="flex items-center gap-2 px-4 py-2 bg-ds-navy hover:bg-ds-border rounded-lg transition-colors text-sm text-ds-light-text"
            >
              ← Voltar ao Dashboard
            </button>
          </div>
          <NotificationHistoryPage />
        </div>
      ) : showTeamsIntegration ? (
        <div className="p-6 md:p-10">
          <div className="flex items-center gap-4 mb-6">
            <button
              onClick={() => setShowTeamsIntegration(false)}
              className="flex items-center gap-2 px-4 py-2 bg-ds-navy hover:bg-ds-border rounded-lg transition-colors text-sm text-ds-light-text"
            >
              ← Voltar ao Dashboard
            </button>
          </div>
          <TeamsIntegrationPage />
        </div>
      ) : showSettings ? (
        <div className="p-6 md:p-10">
          <div className="flex items-center gap-4 mb-6">
            <button
              onClick={() => setShowSettings(false)}
              className="flex items-center gap-2 px-4 py-2 bg-ds-navy hover:bg-ds-border rounded-lg transition-colors text-sm text-ds-light-text"
            >
              ← Voltar ao Dashboard
            </button>
          </div>
          <SettingsPage />
        </div>
      ) : (
      <div className="flex flex-col md:flex-row">
        <Sidebar
          visibleTabs={visibleTabs}
          activeTab={activeTab}
          onTabClick={handleTabClick}
          isAdmin={isAdmin}
          onOpenTabsConfig={openTabsConfig}
        />
      <div className="flex-1 min-w-0 p-6 md:p-10">
        {activeTab !== 'cycle-analytics' && activeTab !== 'team-insights' && activeTab !== 'pull-requests' && activeTab !== 'scrum-ctc' && activeTab !== 'gantt' && activeTab !== 'team-comparison' && activeTab !== 'period-comparison' && activeTab !== 'devtracker' && activeTab !== 'team-evolution' && activeTab !== 'rituals' && activeTab !== 'qa-tracker' && activeTab !== 'painel-mensal' && activeTab !== 'retro' && activeTab !== 'fluxo-dev-qa' && (
        <div className="relative">
          <button
            onClick={() => setFilterBarCollapsed(!filterBarCollapsed)}
            className="w-full flex items-center justify-center gap-2 py-1.5 text-xs text-ds-muted hover:text-ds-light-text bg-ds-navy/50 hover:bg-ds-navy border-b border-ds-border transition-colors"
            title={filterBarCollapsed ? 'Mostrar filtros' : 'Recolher filtros'}
          >
            <span>{filterBarCollapsed ? '▼ Mostrar Filtros' : '▲ Recolher Filtros'}</span>
          </button>
          {!filterBarCollapsed && (
            <FilterBar
                activeTab={activeTab}
                workItems={workItems}
                filteredWorkItems={filteredWorkItems}
                visibleWorkItems={quickFilteredWorkItems}
                workItemFilters={workItemFilters}
                onWorkItemFiltersChange={setWorkItemFilters}
                onClearFilters={() => {
                    setWorkItemFilters(initialWorkItemFilters);
                }}
            />
          )}
        </div>
        )}
        
        <ItemListModal data={modalData} onClose={() => setModalData(null)} />

        <AIInsightsModal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            onGenerate={handleGenerateInsights}
            insight={aiInsight}
            loading={aiLoading}
            error={aiError}
            activeTab={activeTab}
        />

        <TabsConfigModal
          isOpen={isTabsConfigOpen}
          onClose={() => setIsTabsConfigOpen(false)}
          tabs={tabsConfig}
          onSave={async (newTabs) => {
            setTabsConfig(newTabs);
            saveTabsConfig(newTabs);
            // Admin: persiste configuração global de abas no backend
            if (isAdmin && token) {
              try {
                await fetch(`${APP_API_URL}/api/settings/${GLOBAL_TABS_KEY}`, {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                  body: JSON.stringify({ value: newTabs }),
                });
              } catch { /* silencioso */ }
            }
          }}
        />

        <main className="mt-6">
            {/* Quick Filter Bar */}
            {!QUICK_FILTER_EXCLUDED_TABS.includes(activeTab) && (
              <div className="flex items-center gap-2 mb-4 bg-ds-navy/60 px-4 py-2 rounded-lg border border-ds-border">
                <span className="text-ds-text text-xs font-semibold mr-1">⚡ Filtro Rápido:</span>
                {([['weekly', 'Semanal'], ['biweekly', 'Quinzenal'], ['monthly', 'Mensal'], ['global', 'Período Global']] as [QuickFilter, string][]).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setQuickFilter(key)}
                    className={`px-3 py-1 text-xs rounded-full transition-colors ${quickFilter === key ? 'bg-ds-green text-ds-dark-blue font-bold' : 'bg-ds-dark-blue text-ds-text hover:bg-ds-border'}`}
                  >
                    {label}
                  </button>
                ))}
                <span className="ml-auto text-ds-muted text-xs">{quickFilteredWorkItems.length} itens</span>
              </div>
            )}
            {/* Mini-barra de exclusão de impedimentos/bloqueios para abas com métricas que escondem a FilterBar global */}
            {['cycle-analytics', 'team-evolution', 'team-insights', 'scrum-ctc', 'period-comparison'].includes(activeTab) && (
              <div className="flex items-center gap-2 mb-3 px-4 py-2 bg-ds-navy/40 rounded-lg border border-ds-border/60">
                <span className="text-ds-text/60 text-xs font-medium">Excluir dos cálculos:</span>
                <button
                  onClick={() => setWorkItemFilters(f => ({ ...f, excludeImpedimentos: !f.excludeImpedimentos }))}
                  title="Excluir tarefas com Impedimento ativo dos cálculos de métricas"
                  className={`flex items-center gap-1.5 py-1 px-2.5 rounded-md text-xs font-semibold transition-colors border ${
                    workItemFilters.excludeImpedimentos
                      ? 'bg-orange-500/20 text-orange-300 border-orange-500/40'
                      : 'bg-ds-muted/20 text-ds-text border-ds-border hover:border-orange-500/30 hover:text-orange-300'
                  }`}
                >
                  <span>⚠️</span> {workItemFilters.excludeImpedimentos ? 'Ignorando Impedimentos' : 'Ignorar Impedimentos'}
                </button>
                <button
                  onClick={() => setWorkItemFilters(f => ({ ...f, excludeBloqueios: !f.excludeBloqueios }))}
                  title="Excluir tarefas com Bloqueio ativo dos cálculos de métricas"
                  className={`flex items-center gap-1.5 py-1 px-2.5 rounded-md text-xs font-semibold transition-colors border ${
                    workItemFilters.excludeBloqueios
                      ? 'bg-red-500/20 text-red-300 border-red-500/40'
                      : 'bg-ds-muted/20 text-ds-text border-ds-border hover:border-red-500/30 hover:text-red-300'
                  }`}
                >
                  <span>🔒</span> {workItemFilters.excludeBloqueios ? 'Ignorando Bloqueios' : 'Ignorar Bloqueios'}
                </button>
                {['cycle-analytics', 'team-evolution', 'team-insights'].includes(activeTab) && (
                  <button
                    onClick={() => setWorkItemFilters(f => ({ ...f, excludeNew: !f.excludeNew }))}
                    title="Tira os itens parados em New (backlog) e desconta o tempo em New do Lead Time e do tempo por status"
                    className={`flex items-center gap-1.5 py-1 px-2.5 rounded-md text-xs font-semibold transition-colors border ${
                      workItemFilters.excludeNew
                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                        : 'bg-ds-muted/20 text-ds-text border-ds-border hover:border-sky-500/30 hover:text-sky-300'
                    }`}
                  >
                    <span>📥</span> {workItemFilters.excludeNew ? 'Ignorando backlog (New)' : 'Ignorar backlog (New)'}
                  </button>
                )}
                {(workItemFilters.excludeImpedimentos || workItemFilters.excludeBloqueios) && (
                  <span className="ml-1 text-xs text-ds-text/50">
                    {quickFilteredWorkItems.length} itens no cálculo
                  </span>
                )}
              </div>
            )}
            <ErrorBoundary name={`Dashboard-${activeTab}`}>
              {renderContent()}
            </ErrorBoundary>
        </main>
      </div>
      </div>
      )}
    </div>
  );
};

export default App;
