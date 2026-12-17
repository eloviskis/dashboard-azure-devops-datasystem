// Check do port de painelMensal.ts pra CommonJS — `node painelMensal.check.js`. Mesmos casos do
// frontend/src/utils/painelMensal.check.mjs (ver esse arquivo pro original), sem itensDoTime/
// itensDaMetrica (só servem pro modal de drill-down da UI, não portados) e com buckets construídos à
// mão aqui em vez de periodGrouping.ts (não usado pelo digest — ver painelPorTimeDigest.js, que usa
// buildBuckets de 15 dias, não mensal/semanal).
const assert = require('node:assert/strict');
const { buildPainelMensal, dentroDaFaixa, faixaDoTime, indicadoresGestao, issuesDoDepartamento, METAS_PADRAO, metricasDoTime, slaDoPeriodo } = require('./painelMensal.js');

const MAR = (dia) => `2026-03-${String(dia).padStart(2, '0')}T12:00:00Z`;
const FEV = (dia) => `2026-02-${String(dia).padStart(2, '0')}T12:00:00Z`;

const item = (team, extra = {}) => ({
  workItemId: Math.random(), title: 't', type: 'User Story', state: 'Closed', team,
  closedDate: MAR(10), createdDate: FEV(1), priority: '2', ...extra,
});
const CLI = { customType: 'Correção', tipoCliente: '5 - SLA LIGHT' }; // Bugs Produção = Correção vinda de cliente (critério da gestão)

const items = [
  // Alfa, março: fluxo por item 6/(6+1+1) = 75 (fila = Aguardando CR + Fazendo CR); cycle dias úteis (10, 20, null) → P85 = 20
  item('Alfa', { timeInStatusDays: { Active: 6, 'Aguardando code review': 1, 'Fazendo code review': 1 }, cycleTime: 10, cycleTimeSlaP0: 12 }),
  item('Alfa', { timeInStatusDays: { Active: 6, 'Aguardando code review': 1, 'Fazendo code review': 1 }, cycleTime: 20, cycleTimeSlaP0: 25 }),
  item('Alfa', { timeInStatusDays: { Active: 6, 'Aguardando code review': 1, 'Fazendo code review': 1 }, cycleTime: null, cycleTimeSlaP0: null }),
  // Alfa, março: concluídos de vários tipos. O Bug daqui foi aberto em fevereiro: conta no retrabalho de fevereiro
  item('Alfa', { type: 'User Story' }),
  item('Alfa', { type: 'Bug' }),
  item('Alfa', { type: 'Issue', ...CLI, createdDate: MAR(2) }),
  item('Alfa', { type: 'Eventuality' }),
  item('Alfa', { type: 'Task' }),
  // Alfa: P0 = prioridade vazia ou 0. Dois P0 (5 e 9 dias) → 50% no prazo de 7. Prioridade "1" fica de fora.
  item('Alfa', { priority: null, cycleTimeSlaP0: 5, cycleTime: null }),
  item('Alfa', { priority: '0', cycleTimeSlaP0: 9, cycleTime: null }),
  item('Alfa', { priority: '1', cycleTimeSlaP0: 2, cycleTime: null }),
  // Alfa: Issues criadas em fevereiro contam em bugs de fevereiro; Bug não conta; Issue de 2025 não conta
  item('Alfa', { type: 'Issue', ...CLI, state: 'Active', closedDate: null, createdDate: FEV(5) }),
  item('Alfa', { type: 'Issue', ...CLI, state: 'Active', closedDate: null, createdDate: FEV(9) }),
  item('Alfa', { type: 'Bug', state: 'Active', closedDate: null, createdDate: FEV(9) }),
  item('Alfa', { type: 'Issue', ...CLI, state: 'Active', closedDate: null, createdDate: '2025-02-09T12:00:00Z' }),

  // Beta, março: cycle mediana 35 (uma só)
  item('Beta', { cycleTime: 35, cycleTimeSlaP0: 40 }),
  // Gama, março: P85 de [5, 6, 7, 500] = 500 — P85 é sensível a fechamento em massa (por isso o aviso no painel)
  item('Gama', { cycleTime: 5, cycleTimeSlaP0: 5 }),
  item('Gama', { cycleTime: 6, cycleTimeSlaP0: 6 }),
  item('Gama', { cycleTime: 7, cycleTimeSlaP0: 7 }),
  item('Gama', { cycleTime: 500, cycleTimeSlaP0: 500 }),
  // Sustentacao, março: cycle 10 — entra na média de todos, fica fora da média sem Sustentação
  item('Sustentacao', { cycleTime: 10, cycleTimeSlaP0: 12 }),
  // Sustentação e Boltz: Bug fica fora do escopo da GetNaves (só Issue, User Story e Eventuality entram)
  item('Sustentacao', { type: 'Bug', cycleTime: 999, cycleTimeSlaP0: 999 }),
  item('Boltz', { type: 'Bug', cycleTime: 999, cycleTimeSlaP0: 999 }),
  // Franquia, março: tem dado de Fluxo de Eficiência, mas o perfil dela não acompanha essa métrica
  item('Franquia', { timeInStatusDays: { Active: 9, 'Aguardando code review': 1 }, cycleTime: 15, cycleTimeSlaP0: 15 }),
  // Delta, março: "Para Desenvolver" conta como fila — 6/(6+2) = 75%
  item('Delta', { timeInStatusDays: { Active: 6, 'Para desenvolver': 2 } }),
  // Epsilon, março: "Testing" conta como ativo e "CodeReview" conta como fila — (4+2) ÷ ((4+2)+2) = 75%
  item('Epsilon', { timeInStatusDays: { Active: 4, Testing: 2, CodeReview: 2 } }),
  // Sem Time nunca entra
  item('Sem Time', { cycleTime: 999, cycleTimeSlaP0: 999 }),
];

// 12 baldes mensais de 2026 (construídos à mão — buildPainelMensal só precisa de {label, start, end})
const meses = Array.from({ length: 12 }, (_, m) => ({
  label: `${m + 1}/2026`,
  start: new Date(2026, m, 1, 0, 0, 0),
  end: new Date(2026, m + 1, 0, 23, 59, 59, 999),
}));
const p = buildPainelMensal(items, meses);
const MAR_IDX = 2;
const FEV_IDX = 1;

assert.equal(p.labels.length, 12, 'uma coluna por mês');
assert.deepEqual(p.times, ['Alfa', 'Beta', 'Delta', 'Epsilon', 'Franquia', 'Gama', 'Sustentacao'], 'sem Sem Time, ordenados');

// Fluxo de Eficiência
assert.equal(p.porTime.fluxo.Alfa[MAR_IDX], 75, '6 ativos ÷ (6+2) = 75%');
assert.equal(p.porTime.fluxo.Alfa[0], null, 'sem concluídos em janeiro = null, não zero');
assert.equal(p.porTime.fluxo.Beta[MAR_IDX], null, 'item sem tempo em nenhum estado não entra no fluxo');
assert.equal(p.porTime.fluxo.Franquia[MAR_IDX], 90, 'Franquia: cálculo roda igual pra qualquer time (9 ativos ÷ (9+1))');
assert.equal(p.mediaTodos.fluxo[MAR_IDX], 83.3, 'Alfa 75 + Delta 100 + Epsilon 75; a Franquia (90) não entra: perfil dela não acompanha Fluxo');
assert.equal(p.porTime.fluxo.Delta[MAR_IDX], 100, '"Para Desenvolver" é To Do na GetNaves, fora da fila');
assert.equal(p.porTime.fluxo.Epsilon[MAR_IDX], 75, '"Testing" conta como ativo e "CodeReview" como fila');

// Cycle Time (dias corridos desde o Doing), P85: null não entra
assert.equal(p.porTime.cycle.Alfa[MAR_IDX], 20, 'P85 nearest-rank de 10 e 20 = 20');
assert.equal(p.porTime.cycle.Beta[MAR_IDX], 35);
assert.equal(p.porTime.cycle.Gama[MAR_IDX], 500, 'P85 de [5,6,7,500] = 500: fechamento em massa sobe o P85');
assert.equal(p.porTime.cycle.Sustentacao[MAR_IDX], 10, 'Bug de Sustentação (999 d) fora do escopo da GetNaves');

// Fluxo e Cycle Time só de Issue e User Story (configuração da GetNaves), em qualquer time
const pt = buildPainelMensal([
  item('Alfa', { type: 'Eventuality', timeInStatusDays: { Active: 1, 'Aguardando QA': 9 }, cycleTime: 99 }),
  item('Alfa', { timeInStatusDays: { Active: 5, 'Aguardando QA': 5 }, cycleTime: 7 }),
], meses);
assert.equal(pt.porTime.fluxo.Alfa[MAR_IDX], 50, 'Fluxo: a Eventuality (10%) fica fora');
assert.equal(pt.porTime.cycle.Alfa[MAR_IDX], 7, 'Cycle Time: a Eventuality (99 d) fica fora');

// Estratégico fora da lista padrão continua com o escopo da GetNaves: Task P0 fechada em lote não entra na Qtd. de P0
const pe = buildPainelMensal([item('Estrategico', { type: 'Task', priority: null, cycleTimeSlaP0: 3 }), item('Estrategico', { priority: null, cycleTimeSlaP0: 2 })], meses);
assert.equal(pe.porTime.qtdP0.Estrategico[MAR_IDX], 1, 'Estratégico: só a User Story P0, não a Task');

// Bugs Produção: Issue pela data de criação, no período
assert.equal(p.porTime.bugs.Alfa[FEV_IDX], 2, 'duas Issues criadas em fevereiro; Bug e Issue de 2025 ficam de fora');

// Bugs Produção com versão: das Issues do período, só as com número de versão em algum campo ou tag
const issue = (extra) => item('Zeta', { type: 'Issue', ...CLI, state: 'Active', closedDate: null, createdDate: MAR(5), ...extra });
const comVersao = [
  issue({ baseVersion: '3.71.0.5' }),
  issue({ deliveredVersion: '3.71.0.7' }),
  issue({ rootCauseVersion: '3.69.1' }),
  issue({ tags: '[INTERNO]; 3.70.4.9' }),
  issue({ tags: ['[DINNI]', '3.71.0.7'] }),
  issue({ deliveredVersion: 'ANALISE', tags: '[ANÁLISE]' }), // texto não é versão
  issue({}),
  item('Zeta', { type: 'Bug', createdDate: MAR(5), baseVersion: '3.71.0.5' }), // Bug não é Bug Produção
  issue({ baseVersion: '3.70.0.1', createdDate: FEV(5) }),                    // fora do período
];
const pv = buildPainelMensal(comVersao, meses);
assert.equal(pv.porTime.bugs.Zeta[MAR_IDX], 7, 'Bugs Produção: as 7 Issues de março');
assert.equal(pv.porTime.bugsVersao.Zeta[MAR_IDX], 5, 'com versão: 5 (base, delivered, root cause, tag texto, tag lista)');

// Índice de Retrabalho: bugs internos (tipo Bug) abertos no período. Alfa tem 2 Bugs abertos em fevereiro
assert.equal(p.porTime.retrabalho.Alfa[FEV_IDX], 2, 'os 2 Bugs de fevereiro; Issue não conta');
assert.equal(p.porTime.retrabalho.Alfa[MAR_IDX], 0, 'concluir em março não conta: vale o mês em que o QA abriu o Bug');
assert.equal(p.porTime.retrabalho.Sustentacao[FEV_IDX], 1, 'Bug conta mesmo no time cujo escopo da GetNaves tira Bug');
assert.equal(pv.porTime.retrabalho.Zeta[MAR_IDX], 1, 'o Bug do Zeta (com versão) conta no retrabalho, não em Bugs Produção');

// SLA P0: vazio e 0 são P0; "1" não
assert.equal(p.porTime.slaP0.Alfa[MAR_IDX], 50, 'P0 = vazio ou 0; prioridade "1" não entra');

// Quantidade de P0: contagem dos mesmos itens (os 2 P0 concluídos), não o %
assert.equal(p.porTime.qtdP0.Alfa[MAR_IDX], 2, 'quantidade de P0 = os 2 concluídos com prioridade vazia ou 0');

// Consolidado: média dos VALORES dos times. Cycle março: (20 + 35 + 500 + 10) / 4 = 141,3
assert.equal(p.mediaTodos.cycle[MAR_IDX], 141.3);
// Sem Sustentação: (20 + 35 + 500) / 3 = 185
assert.equal(p.mediaSemSustentacao.cycle[MAR_IDX], 185);

// Filtro de times: só o pedido entra
assert.deepEqual(buildPainelMensal(items, meses, ['Alfa']).times, ['Alfa']);

// Faixas
assert.equal(dentroDaFaixa(47, { min: 45, max: 50 }), true);
assert.equal(dentroDaFaixa(40, { min: 45, max: 50 }), false);
assert.equal(dentroDaFaixa(null, { min: 45, max: 50 }), null, 'sem dado não é verde nem vermelho');
assert.deepEqual(faixaDoTime(METAS_PADRAO.fluxo, 'Sustentação'), { min: 50, max: 55 }, 'override da Sustentação');
assert.deepEqual(faixaDoTime(METAS_PADRAO.fluxo, 'Alfa'), { min: 45, max: 50 });
assert.deepEqual(faixaDoTime(METAS_PADRAO.slaP0, 'Sustentação'), { min: 60, max: 70 }, 'SLA P0 só tem meta própria de Sustentação');
assert.deepEqual(faixaDoTime(METAS_PADRAO.bugs, 'Franquia'), { min: null, max: null }, 'Bugs Produção sem meta (80–100 era o total da empresa)');
assert.deepEqual(faixaDoTime(METAS_PADRAO.retrabalho, 'Franquia'), { min: null, max: null }, 'retrabalho virou contagem: sem meta até a gestão definir');

// Perfil por time: quais métricas cada um acompanha
assert.deepEqual(metricasDoTime('Sustentacao'), ['fluxo', 'cycle', 'slaP0', 'retrabalho', 'qtdP0'], 'Sustentação não tem Bugs Produção');
assert.deepEqual(metricasDoTime('Franquia'), ['bugs', 'bugsVersao', 'retrabalho', 'qtdP0'], 'Franquia/CTC não tem Fluxo nem Cycle Time');
assert.deepEqual(metricasDoTime('Alfa'), ['fluxo', 'cycle', 'bugs', 'bugsVersao', 'retrabalho', 'qtdP0'], 'time genérico cai no perfil padrão, sem SLA P0');

// Índice do Departamento de Engenharia (mesmo caso do .mjs): Sustentação + Franquia + Tático = 3 em março;
// Estratégico e o Bug do Wakanda fora; o filtro de times não muda nada.
const deptoItens = [
  item('Sustentacao', { type: 'Issue', ...CLI, createdDate: MAR(3) }),
  item('Franquia', { type: 'Issue', ...CLI, createdDate: MAR(4) }),
  item('Tatico', { type: 'Issue', ...CLI, createdDate: MAR(5) }),
  item('Estrategico', { type: 'Issue', ...CLI, createdDate: MAR(5) }),
  item('Wakanda', { type: 'Bug', createdDate: MAR(6) }),
  // Removed e Disapproved não eram bug em produção: fora do departamento e de Bugs Produção
  item('Sustentacao', { type: 'Issue', ...CLI, state: 'Removed', createdDate: MAR(7) }),
  item('Tatico', { type: 'Issue', ...CLI, state: 'Disapproved', createdDate: MAR(7) }),
];
const pd = buildPainelMensal(deptoItens, meses, ['Tatico']);
assert.equal(pd.porTime.bugs.Tatico[MAR_IDX], 1, 'Bugs Produção do Tático: a Issue Disapproved não conta');
assert.equal(pd.departamento.total[MAR_IDX], 3, 'Sustentação + Franquia + Tático');
assert.equal(pd.departamento.porTime.Sustentacao[MAR_IDX], 1, 'conta a Sustentação mesmo fora do filtro');
assert.equal(pd.departamento.porTime.Wakanda[MAR_IDX], 0, 'Bug não entra');
assert.deepEqual(pd.departamento.total, buildPainelMensal(deptoItens, meses).departamento.total, 'filtro de times não muda o departamento');
assert.equal(issuesDoDepartamento(deptoItens, meses[MAR_IDX]).length, 3);

// Critério da gestão (mesmo caso do .mjs): só Correção vinda de cliente, menos SLA INTERNO DS
const criterio = [
  ...deptoItens,
  item('Sustentacao', { type: 'Issue', customType: 'Análise', tipoCliente: '5 - SLA LIGHT', createdDate: MAR(8) }),
  item('Tatico', { type: 'Issue', customType: 'Correção', tipoCliente: '', createdDate: MAR(8) }),
  item('Tatico', { type: 'Issue', customType: 'Correção', tipoCliente: '6 - SLA INTERNO DS', createdDate: MAR(8) }),
  item('Franquia', { type: 'Issue', customType: 'Correcao', tipoCliente: '6 - SLA ONE - CTC', createdDate: MAR(8) }),
];
const pc = buildPainelMensal(criterio, meses);
assert.equal(pc.departamento.total[MAR_IDX], 7, 'todas as Issues válidas');
assert.equal(pc.departamento.gestao[MAR_IDX], 4, 'critério da gestão');
assert.equal(pc.departamento.gestaoPorTime.Tatico[MAR_IDX], 1, 'Tático: sem Tipo Cliente e INTERNO ficam fora');
assert.equal(pc.departamento.gestaoPorTime.Sustentacao[MAR_IDX], 1, 'Sustentação: Análise fica fora');
assert.equal(pc.porTime.bugs.Tatico[MAR_IDX], 1, 'Bugs Produção do Tático segue o critério da gestão');
assert.equal(pc.porTime.bugs.Franquia[MAR_IDX], 2, 'Franquia: a de cliente + a "Correcao"');


// Indicadores da Gestão: SLA pelo mapa de prazos por nível, lançamentos manuais, bugs, throughput, Var. e Média.
const mapa = {
  '1 - SLA ONE': { grupo: 'grandesContas', prazoDias: 2 },
  '6 - SLA ONE - CTC': { grupo: 'franquias', prazoDias: 0.5 }, // 12 h
  '5 - SLA LIGHT': { grupo: 'smb', prazoDias: 10 },
  '6 - SLA INTERNO DS': { grupo: null, prazoDias: null },      // nível sem prazo: fora da conta
};
const issueCli = (team, tipoCliente, criado, fechado, extra = {}) =>
  item(team, { type: 'Issue', customType: 'Correção', tipoCliente, createdDate: criado, closedDate: fechado, ...extra });
const slaItens = [
  issueCli('Sustentacao', '1 - SLA ONE', MAR(1), MAR(3)),                    // 2 dias: no prazo
  issueCli('Sustentacao', '1 - SLA ONE', MAR(1), '2026-03-03T12:00:01Z'),    // 2 dias e 1 s: fora
  issueCli('Franquia', '6 - SLA ONE - CTC', MAR(5), '2026-03-05T23:59:00Z'), // 11 h 59: no prazo
  issueCli('Franquia', ' 6 - SLA ONE - CTC ', MAR(5), MAR(6)),               // 24 h: fora (espaço em volta do nível não importa)
  issueCli('Tatico', '5 - SLA LIGHT', FEV(20), MAR(2)),                      // 10 dias: no prazo; aberta em fevereiro
  issueCli('Tatico', '6 - SLA INTERNO DS', MAR(1), MAR(20)),                 // nível sem prazo
  issueCli('Tatico', '2 - SLA ELITE', MAR(1), MAR(20)),                      // nível fora do mapa
  issueCli('Estrategico', '1 - SLA ONE', MAR(1), MAR(20)),                   // fora do departamento
  issueCli('Sustentacao', '1 - SLA ONE', MAR(1), null, { state: 'Active' }), // aberta
  issueCli('Sustentacao', '1 - SLA ONE', MAR(1), MAR(2), { state: 'Removed' }),
  item('Sustentacao', { tipoCliente: '1 - SLA ONE', createdDate: MAR(1), closedDate: MAR(20) }), // User Story: não é Issue
];
const sla = slaDoPeriodo(slaItens, meses[MAR_IDX], mapa);
assert.equal(sla.contados.length, 5, 'SLA Geral: as 5 Issues do departamento concluídas em março com prazo no nível');
assert.deepEqual([sla.fora.length, sla.pct], [2, 60], '2 dias e 1 s no ONE e 24 h no CTC estouram o prazo');
assert.equal(slaDoPeriodo(slaItens, meses[MAR_IDX], mapa, 'grandesContas').pct, 50, 'Grandes Contas: só os ONE');
assert.equal(slaDoPeriodo(slaItens, meses[MAR_IDX], mapa, 'franquias').pct, 50, 'Franquias: só os CTC');
assert.equal(slaDoPeriodo(slaItens, meses[MAR_IDX], mapa, 'smb').pct, 100, 'SMB: só o LIGHT, dentro dos 10 dias');
assert.equal(slaDoPeriodo(slaItens, meses[MAR_IDX], {}).pct, null, 'sem prazos -> sem SLA (nem verde nem vermelho)');

// Jan a abr, "agora" em 15/04: abril, em andamento, fica fora da Var. (mar x fev) e da Média.
const lanc = {
  '2026-02': { escGcFranquia: 1.5, escTop3: 9, vigVencidos: 4 },
  '2026-03': { escGcFranquia: 3, escTop3: 6, vigVencidos: '7' }, // texto não conta como valor
  '2026-04': { escGcFranquia: 99 },
};
const ig = indicadoresGestao(slaItens, meses.slice(0, 4), lanc, mapa, new Date(2026, 3, 15));
const linhaDe = (rotulo) => ig.linhas.find(l => l.rotulo === rotulo);
assert.deepEqual([ig.anterior, ig.atual, ig.emAndamento], [1, 2, [false, false, false, true]]);
assert.deepEqual(linhaDe('Grandes Contas + Franquia').valores, [null, 1.5, 3, 99], 'valor lançado no mês certo');
assert.deepEqual([linhaDe('Grandes Contas + Franquia').media, linhaDe('Grandes Contas + Franquia').variacao], [2.25, 1],
  'abril (99) fica fora da Média e da Var.');
assert.equal(linhaDe('Grandes Contas (TOP3)').variacao, -0.333);
assert.deepEqual(linhaDe('Vencidos').valores, [null, 4, null, null], 'texto vira sem valor');
assert.equal(linhaDe('Vencidos').variacao, null, 'sem valor em março: sem Var.');
assert.deepEqual(linhaDe('Geral').valores, [null, null, 60, null]);
assert.deepEqual(linhaDe('Bugs — critério da gestão').valores, [0, 1, 6, 0],
  'Correção de cliente do departamento, pela abertura (INTERNO, Removed e Estratégico fora)');
assert.deepEqual(linhaDe('Throughput geral').valores, [0, 0, 8, 0], 'Issue e User Story concluídas no departamento');
assert.equal(ig.linhas.length, 3 + 4 + 1 + 1 + 9, 'Escalações, SLA (Geral e os 3 grupos), Bugs, Throughput e os 9 campos do Vigilante');

console.log('✅ painelMensal.js (port CommonJS): fluxo, cycle (P85), bugs (critério da gestão), retrabalho, P0, consolidado, faixas, perfil por time, departamento e Indicadores da Gestão OK — paridade com painelMensal.ts confirmada');
