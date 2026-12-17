// backend/services/painelPorTimeDigest.js
// E-mail quinzenal com o resumo do Painel por Time (frontend/?tab=painel-mensal): período atual vs
// anterior, por time, com insight de IA. Reaproveita services/painelMensal.js (port de
// frontend/src/utils/painelMensal.ts — ver esse arquivo pra entender por que é um port, não um import
// direto) pra não duplicar a conta de Fluxo de Eficiência/Cycle Time/etc.
const {
  TIMES_PADRAO_PAINEL, METAS_PADRAO, metricasDoTime, buildPainelMensal, faixaDoTime, textoFaixa, dentroDaFaixa, temMeta,
  indicadoresGestao,
} = require('./painelMensal');
const { generatePainelPorTimeInsight } = require('./ai');
const emailService = require('./email');
const { getReportRecipientsOrFallback } = require('./userMatch');

const REPORT_KEY = 'painel_por_time_quinzenal';
// Até alguém configurar um cargo pela tela de Notificações por Cargo, vai só pra essa lista fixa
// (pedido explícito do usuário em 2026-10-29).
const FALLBACK_RECIPIENTS = [
  'walter.gima@datasystem.com.br',
  'felipe.cagnin@datasystem.com.br',
  'huxley.ruanis@datasystem.com.br',
  'vinicius.ferreira@datasystem.com.br',
];
const QUINZENA_MS = 15 * 24 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

// Nunca enviado (null) -> manda. Senão, só se já passaram ≥15 dias desde o último envio deste type.
function deveEnviar(lastSentAt, now = new Date()) {
  if (!lastSentAt) return true;
  return now.getTime() - lastSentAt.getTime() >= QUINZENA_MS;
}

// 2 janelas de 15 dias (anterior, atual) — hand-rolado, sem depender de periodGrouping.ts (que trabalha
// em baldes de 14 dias pro seletor "Quinzenal" da tela; aqui o pedido foi literalmente "a cada 15 dias").
function buildBuckets(now = new Date()) {
  const inicioAtual = new Date(now.getTime() - 15 * DIA_MS);
  const inicioAnterior = new Date(inicioAtual.getTime() - 15 * DIA_MS);
  const fmt = (d) => d.toLocaleDateString('pt-BR');
  return [
    { label: `${fmt(inicioAnterior)}–${fmt(inicioAtual)}`, start: inicioAnterior, end: inicioAtual },
    { label: `${fmt(inicioAtual)}–${fmt(now)}`, start: inicioAtual, end: now },
  ];
}

const calcularDiasEntre = (ini, fim) => (!ini || !fim ? null : Math.ceil((new Date(fim) - new Date(ini)) / DIA_MS));

// Cycle Time na configuração da GetNaves (decisão do usuário em 2026-11-24, config da aba "conf e Filtros Tatico" da
// planilha): dias corridos completos entre a primeira entrada no Doing e a primeira conclusão. Item que nunca passou
// pelo Doing (fechado direto, cancelado) fica sem Cycle Time. Estados comparados em minúsculo: "Aguardando Code
// Review" também aparece com maiúsculas no Azure.
const ESTADOS_DOING = ['Active', 'Aguardando code review', 'Fazendo code review', 'Aguardando QA', 'Testando QA', 'Testing', 'CodeReview'];
const DOING = ESTADOS_DOING.map((e) => e.toLowerCase());
function cicloDias(inicio, fim) {
  if (!inicio || !fim) return null;
  const ms = new Date(fim) - new Date(inicio);
  return Number.isNaN(ms) || ms < 0 ? null : Math.floor(ms / DIA_MS);
}

// Datas e tempos de um item numa regra só para a ferramenta inteira: /api/items e os e-mails quinzenal e semanal.
// A linha precisa de inicio_doing (primeira entrada no Doing), que as consultas tiram desta CTE:
//   doing AS (SELECT work_item_id, MIN(entered_at) AS inicio_doing FROM work_item_state_transitions
//             WHERE lower(state) = ANY(DOING) GROUP BY work_item_id)
// - closedDate: a primeira conclusão (effective_closed_date = primeira entrada em Finished, Resolved ou Closed, ver
//   services/stateHistory.js); sem esse histórico, o closed_date do Azure;
// - cycleTime: regra da GetNaves (cicloDias). O antigo "criado → fechado" de quem nunca passou pelo Doing era lead time;
// - cycleTimeSlaP0: a regra antiga (ativação → conclusão, dias arredondados para cima; sem ativação, desde a criação).
//   Só o SLA P0 do Painel usa: é assim que ele bate com a planilha;
// - leadTime: criação → conclusão, dias arredondados para cima.
function datasDoCiclo(row) {
  const closedDate = row.effective_closed_date || row.closed_date || null;
  return {
    closedDate,
    cycleTime: cicloDias(row.inicio_doing, closedDate),
    cycleTimeSlaP0: calcularDiasEntre(row.first_activation_date, closedDate) ?? calcularDiasEntre(row.created_date, closedDate),
    leadTime: calcularDiasEntre(row.created_date, closedDate),
  };
}

function montarWorkItem(row) {
  const { closedDate, cycleTime, cycleTimeSlaP0 } = datasDoCiclo(row);
  return {
    team: row.team, type: row.type, state: row.state, priority: row.priority,
    createdDate: row.created_date, closedDate, cycleTime, cycleTimeSlaP0,
    timeInStatusDays: row.time_in_status_days || undefined,
    baseVersion: row.base_version, deliveredVersion: row.delivered_version, rootCauseVersion: row.root_cause_version,
    tags: row.tags,
    customType: row.custom_type, tipoCliente: row.tipo_cliente, // critério da gestão de Bugs Produção
  };
}

async function buscarItensDoPainel(sql, times) {
  const rows = await sql`
    WITH doing AS (
      SELECT work_item_id, MIN(entered_at) AS inicio_doing FROM work_item_state_transitions
      WHERE lower(state) = ANY(${DOING}) GROUP BY work_item_id
    )
    SELECT
      w.team, w.type, w.state, w.priority,
      w.created_date,
      w.first_activation_date, w.closed_date, w.effective_closed_date,
      w.time_in_status_days,
      w.base_version, w.delivered_version, w.root_cause_version, w.tags,
      w.custom_type, w.tipo_cliente,
      d.inicio_doing
    FROM work_items w
    LEFT JOIN doing d ON d.work_item_id = w.work_item_id
    WHERE w.team = ANY(${times}) AND w.created_date IS NOT NULL
  `;
  return rows.map(montarWorkItem);
}

// Metas editadas no painel (admin) por cima das padrão — mesma mescla da tela (PainelMensalDashboard.tsx),
// pra cor do e-mail bater com a da tela. Sem configuração salva (ou ilegível), valem as padrão.
const META_KEY = 'metas_painel_mensal';
// Configurações dos Indicadores da Gestão, gravadas na tela (admin): lançamentos manuais e prazos de SLA por nível
const LANC_KEY = 'indicadores_gestao_lancamentos';
const SLA_KEY = 'sla_faixas_cliente';
async function lerConfig(sql, key) {
  const rows = await sql`SELECT value FROM app_settings WHERE key = ${key}`;
  try { return rows[0]?.value ? JSON.parse(rows[0].value) : null; } catch (err) {
    console.error(`❌ ${key} ilegível, usando o padrão:`, err.message);
    return null;
  }
}
async function carregarMetas(sql) {
  return { ...METAS_PADRAO, ...(await lerConfig(sql, META_KEY)) };
}

// Os dois últimos meses completos, no horário de Brasília (UTC−3, sem horário de verão desde 2019), como na tela.
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const BRT_MS = 3 * 60 * 60 * 1000;
function mesesCompletos(now = new Date()) {
  const hoje = new Date(now.getTime() - BRT_MS); // relógio de Brasília, lido com getUTC*
  return [2, 1].map(k => {
    const ini = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - k, 1));
    return {
      label: `${MESES[ini.getUTCMonth()]}/${String(ini.getUTCFullYear()).slice(2)}`,
      start: new Date(ini.getTime() + BRT_MS),
      end: new Date(Date.UTC(ini.getUTCFullYear(), ini.getUTCMonth() + 1, 1) + BRT_MS - 1),
    };
  });
}

// Bloco "Indicadores da Gestão (mensal)": os dois últimos meses completos. A meta é mensal, então pinta verde/vermelho
// (ao contrário do bloco do departamento). Só as linhas com algum valor: SLA sem prazos e Vigilante sem lançamento
// ficam de fora.
function montarBlocoGestao(itens, lancamentos, mapaSla, metas = METAS_PADRAO, now = new Date()) {
  const meses = mesesCompletos(now);
  const { linhas } = indicadoresGestao(itens, meses, lancamentos ?? {}, mapaSla ?? {}, now);
  const doGrupo = (g) => linhas.filter(l => l.grupo === g).length;
  const metricas = linhas.filter(l => l.valores.some(v => v !== null)).map(l => {
    const meta = l.meta ? metas[l.meta] : null;
    const comMeta = !!meta && temMeta(meta);
    return {
      label: doGrupo(l.grupo) > 1 ? `${l.grupo} — ${l.rotulo}` : l.rotulo,
      unidade: l.unidade, anterior: l.valores[0], atual: l.valores[1],
      cor: comMeta ? corDaCelula(dentroDaFaixa(l.valores[1], meta)) : 'cinza',
      metaTexto: comMeta ? textoFaixa(meta, l.unidade) : 'sem meta',
    };
  });
  return metricas.length ? { nome: 'Indicadores da Gestão (mensal)', colunas: meses.map(m => m.label), metricas } : null;
}

// Números atual vs anterior por time, só as métricas do perfil de cada um, com meta e se está dentro dela.
function montarContextoIA(painel, buckets, metas = METAS_PADRAO) {
  const [labelAnterior, labelAtual] = painel.labels;
  return {
    periodoAnterior: labelAnterior,
    periodoAtual: labelAtual,
    times: painel.times.map(team => ({
      time: team,
      metricas: Object.fromEntries(metricasDoTime(team).map(key => {
        const faixa = faixaDoTime(metas[key], team);
        const atual = painel.porTime[key][team][1];
        return [metas[key].label, {
          anterior: painel.porTime[key][team][0],
          atual,
          meta: textoFaixa(faixa, metas[key].unidade),
          dentroDaMeta: dentroDaFaixa(atual, faixa),
        }];
      })),
    })),
  };
}

// Mesma forma de dados que a tela usa pra colorir célula (corCelula), traduzida pro e-mail.
function corDaCelula(dentro) {
  return dentro === true ? 'verde' : dentro === false ? 'vermelho' : 'cinza';
}

function montarDadosEmail(painel, metas = METAS_PADRAO) {
  return painel.times.map(team => ({
    nome: team,
    metricas: metricasDoTime(team).map(key => {
      const meta = metas[key];
      const faixa = faixaDoTime(meta, team);
      const atual = painel.porTime[key][team][1];
      return {
        label: meta.label,
        unidade: meta.unidade,
        anterior: painel.porTime[key][team][0],
        atual,
        cor: corDaCelula(dentroDaFaixa(atual, faixa)),
        metaTexto: textoFaixa(faixa, meta.unidade),
      };
    }),
  }));
}

async function runPainelPorTimeDigest(sql, overrideRecipients) {
  const destinatarios = overrideRecipients?.length
    ? overrideRecipients
    : await getReportRecipientsOrFallback(sql, REPORT_KEY, FALLBACK_RECIPIENTS);
  if (!destinatarios.length) return;

  const buckets = buildBuckets();
  const itens = await buscarItensDoPainel(sql, TIMES_PADRAO_PAINEL);
  const painel = buildPainelMensal(itens, buckets, TIMES_PADRAO_PAINEL);
  if (!painel.times.length) return; // sem dados no período — não grava log, gate tenta de novo amanhã
  const metas = await carregarMetas(sql);
  const gestao = montarBlocoGestao(itens, await lerConfig(sql, LANC_KEY), await lerConfig(sql, SLA_KEY), metas);

  const insight = await generatePainelPorTimeInsight(montarContextoIA(painel, buckets, metas))
    .catch(err => { console.error('❌ generatePainelPorTimeInsight error:', err.message); return null; });

  const { subject, html } = emailService.painelPorTimeDigestEmail({
    periodoAnteriorLabel: painel.labels[0],
    periodoAtualLabel: painel.labels[1],
    // Primeiro bloco: Índice do Departamento de Engenharia (mesmo formato dos blocos por time)
    times: [{
      nome: 'Departamento de Engenharia',
      // A meta do departamento é mensal e o e-mail é quinzenal: mostra a meta "por mês", sem pintar (15 dias
      // ficariam sempre verdes contra uma meta de 30).
      metricas: [['departamento', painel.departamento.total], ['departamentoGestao', painel.departamento.gestao]].map(([key, vals]) => {
        const meta = metas[key];
        return {
          label: meta.label, unidade: '', anterior: vals[0], atual: vals[1], cor: 'cinza',
          metaTexto: temMeta(meta) ? `${textoFaixa(meta, '')} por mês` : 'sem meta',
        };
      }),
    }, ...(gestao ? [gestao] : []), ...montarDadosEmail(painel, metas)],
    insight,
  });

  for (const to of destinatarios) {
    await emailService.sendEmail({ to, subject, html, log: { sql, type: REPORT_KEY } });
  }
}

async function runPainelPorTimeDigestIfDue(sql) {
  const rows = await sql`SELECT MAX(sent_at) AS last_sent FROM notification_log WHERE type = ${REPORT_KEY}`;
  const lastSent = rows[0]?.last_sent ? new Date(rows[0].last_sent) : null;
  if (!deveEnviar(lastSent)) return;
  await runPainelPorTimeDigest(sql);
}

module.exports = {
  DOING,
  datasDoCiclo,
  REPORT_KEY,
  deveEnviar,
  buildBuckets,
  carregarMetas,
  mesesCompletos,
  montarBlocoGestao,
  montarDadosEmail,
  runPainelPorTimeDigest,
  runPainelPorTimeDigestIfDue,
};
