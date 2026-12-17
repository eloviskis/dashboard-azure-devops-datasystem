// Check do Painel por Time. Sem framework — `node painelMensal.check.mjs`
// (Node 24 executa .ts por type-stripping, igual os outros checks).
import assert from 'node:assert/strict';
import { bugsPorDesenvolvedor, buildPainelMensal, dentroDaFaixa, faixaDoTime, indicadoresGestao, issuesDoDepartamento, itensDaMetrica, itensDoTime, METAS_PADRAO, metricasDoTime, slaDoPeriodo, temMeta } from './painelMensal.ts';
import { getPeriodBuckets } from './periodGrouping.ts';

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
  item('Alfa', { type: 'User Story', reincidencia: '2' }),
  item('Alfa', { type: 'Bug', reincidencia: null }),
  item('Alfa', { type: 'Issue', ...CLI, reincidencia: '', createdDate: MAR(2) }),
  item('Alfa', { type: 'Eventuality', reincidencia: 0 }),
  item('Alfa', { type: 'Task', reincidencia: '5' }),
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
  // Sustentação e Boltz: Bug fica fora do escopo da GetNaves (só Issue, User Story e Eventuality entram),
  // confirmado com o CSV real dos dois times
  item('Sustentacao', { type: 'Bug', cycleTime: 999, cycleTimeSlaP0: 999 }),
  item('Boltz', { type: 'Bug', cycleTime: 999, cycleTimeSlaP0: 999 }),
  // Franquia, março: tem dado de Fluxo de Eficiência (o cálculo roda igual pra qualquer time), mas o perfil
  // dela não acompanha essa métrica — prova que mediaTodos/mediaSemSustentacao não contam esse valor mesmo
  // assim, embora o número por time (porTime.fluxo.Franquia) continue calculado normalmente.
  item('Franquia', { timeInStatusDays: { Active: 9, 'Aguardando code review': 1 }, cycleTime: 15, cycleTimeSlaP0: 15 }),
  // Delta, março: "Para Desenvolver" conta como fila — 6/(6+2) = 75% (confirmado contra a API da GetNave)
  item('Delta', { timeInStatusDays: { Active: 6, 'Para desenvolver': 2 } }),
  // Epsilon, março: "Testing" conta como ativo e "CodeReview" conta como fila — grafia usada por
  // Boltz/Tático/Estratégico, diferente de "Testando QA"/"Aguardando Code Review" de Sustentação.
  // (4+2) ativo ÷ ((4+2)+2) fila = 75% (confirmado via query no banco de produção, não tinha CSV pra isso)
  item('Epsilon', { timeInStatusDays: { Active: 4, Testing: 2, CodeReview: 2 } }),
  // Sem Time nunca entra
  item('Sem Time', { cycleTime: 999, cycleTimeSlaP0: 999 }),
];

// Mensal de 2026: 12 colunas; março = índice 2
const meses = getPeriodBuckets(new Date(2026, 0, 1), new Date(2026, 11, 31), 'monthly');
const p = buildPainelMensal(items, meses);
const MAR_IDX = 2;
const FEV_IDX = 1;

assert.equal(p.labels.length, 12, 'uma coluna por mês');
assert.deepEqual(p.times, ['Alfa', 'Beta', 'Delta', 'Epsilon', 'Franquia', 'Gama', 'Sustentacao'], 'sem Sem Time, ordenados');

// Fluxo de Eficiência (conta da aba Kanban)
assert.equal(p.porTime.fluxo.Alfa[MAR_IDX], 75, '6 ativos ÷ (6+2) = 75%');
assert.equal(p.porTime.fluxo.Alfa[0], null, 'sem concluídos em janeiro = null, não zero');
assert.equal(p.porTime.fluxo.Beta[MAR_IDX], null, 'item sem tempo em nenhum estado não entra no fluxo');
assert.equal(p.porTime.fluxo.Franquia[MAR_IDX], 90, 'Franquia: cálculo roda igual pra qualquer time (9 ativos ÷ (9+1))');
assert.equal(p.mediaTodos.fluxo[MAR_IDX], 83.3, 'Alfa 75 + Delta 100 + Epsilon 75; a Franquia (90) não entra: perfil dela não acompanha Fluxo');
assert.equal(p.porTime.fluxo.Delta[MAR_IDX], 100, '"Para Desenvolver" é To Do na GetNaves, fora da fila: 6 ativos ÷ (6+0) = 100%');
assert.equal(p.porTime.fluxo.Epsilon[MAR_IDX], 75, '"Testing" conta como ativo e "CodeReview" como fila: 6 ativos ÷ (6+2) = 75%');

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
assert.equal(itensDaMetrica(comVersao, meses[MAR_IDX], 'bugsVersao').length, 5, 'lista do gráfico = número da tabela');
// Filtro "sem versão": o resto das Issues do período (a sem nada e a com texto no lugar da versão)
assert.equal(pv.porTime.bugsSemVersao.Zeta[MAR_IDX], 2, 'sem versão: 7 − 5');
assert.equal(pv.mediaTodos.bugsSemVersao[MAR_IDX], 2, 'média usa os mesmos times de "com versão"');
assert.equal(itensDaMetrica(comVersao, meses[MAR_IDX], 'bugsSemVersao').length, 2, 'lista do gráfico = número da tabela');

// Índice de Retrabalho: bugs internos (tipo Bug) abertos no período. Alfa tem 2 Bugs abertos em fevereiro
assert.equal(p.porTime.retrabalho.Alfa[FEV_IDX], 2, 'os 2 Bugs de fevereiro; Issue não conta');
assert.equal(p.porTime.retrabalho.Alfa[MAR_IDX], 0, 'concluir em março não conta: vale o mês em que o QA abriu o Bug');
assert.equal(p.porTime.retrabalho.Sustentacao[FEV_IDX], 1, 'Bug conta mesmo no time cujo escopo da GetNaves tira Bug');

// Bugs internos por desenvolvedor: regra da query BUGS_DEV_2026_AVD, uma cláusula por caso
const bug = (assignedTo, extra = {}) => item('Qualquer', { type: 'Bug', state: 'Closed', assignedTo, areaPath: 'USE\\Tatico', createdDate: MAR(3), ...extra });
const porDev = [
  bug('Ana'), bug('Ana'), bug('Ana', { createdDate: FEV(3), areaPath: 'USE' }),         // raiz da USE entra
  bug('Beto'), bug('Beto', { areaPath: 'USE\\Marketing\\DSMedia' }),                    // subárea entra
  bug('Beto', { tags: '[ANALISE PO]' }),                                                // outra tag: entra
  bug('Ana', { state: 'Active' }), bug('Ana', { state: 'Resolved' }),                   // só Closed
  bug(''), bug(null),                                                                   // sem responsável
  bug('Ana', { areaPath: 'USE\\Diretoria' }), bug('Ana', { areaPath: 'USE\\UX - UI' }), // áreas de fora
  bug('Ana', { areaPath: 'OUTRA\\Area' }),                                              // fora da USE
  bug('Ana', { tags: '[ANALISE]; cliente' }), bug('Ana', { tags: ['Analise'] }),        // tag de análise (sem caixa)
  bug('Ana', { title: 'Erro na Análise fiscal' }), bug('Ana', { title: 'ANALISE do log' }), // "análise" no título
  item('Qualquer', { type: 'Issue', ...CLI, state: 'Closed', assignedTo: 'Ana', areaPath: 'USE\\Tatico', createdDate: MAR(3) }), // Issue não
];
const devs = bugsPorDesenvolvedor(porDev, meses);
assert.deepEqual(devs.map(d => [d.dev, d.total]), [['Ana', 3], ['Beto', 3]], 'só os que passam em todas as cláusulas; empate pelo nome');
assert.deepEqual(devs[0].porPeriodo.slice(0, 3).map(l => l.length), [0, 1, 2], 'Ana: 1 em fevereiro e 2 em março, pela data de abertura');

// SLA P0: vazio e 0 são P0; "1" não
assert.equal(p.porTime.slaP0.Alfa[MAR_IDX], 50, 'P0 = vazio ou 0; prioridade "1" não entra');

// Quantidade de P0: contagem dos mesmos itens (os 2 P0 concluídos), não o %
assert.equal(p.porTime.qtdP0.Alfa[MAR_IDX], 2, 'quantidade de P0 = os 2 concluídos com prioridade vazia ou 0');

// Consolidado: média dos VALORES dos times. Cycle março: (20 + 35 + 500 + 10) / 4 = 141,3
assert.equal(p.mediaTodos.cycle[MAR_IDX], 141.3);
// Sem Sustentação: (20 + 35 + 500) / 3 = 185
assert.equal(p.mediaSemSustentacao.cycle[MAR_IDX], 185);

// Granularidade semanal: o fechamento de 10/03 cai numa só semana, e os 75% aparecem nela
const semanas = getPeriodBuckets(new Date(2026, 2, 1), new Date(2026, 2, 31), 'weekly');
const semanaIdx = semanas.findIndex(b => b.start <= new Date(MAR(10)) && new Date(MAR(10)) <= b.end);
assert.ok(semanaIdx >= 0, 'achou a semana de 10/03');
const pSem = buildPainelMensal(items, semanas, ['Alfa']);
assert.equal(pSem.porTime.fluxo.Alfa[semanaIdx], 75, 'semanal: mesma conta na semana do fechamento');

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
assert.equal(temMeta(METAS_PADRAO.departamento), false, 'todas as Issues: sem meta');
assert.deepEqual([METAS_PADRAO.departamentoGestao.min, METAS_PADRAO.departamentoGestao.max], [null, 100], 'critério da gestão: ≤ 100 ("80 e 100" da aba Validado, sem punir mês com menos bugs)');
assert.deepEqual([METAS_PADRAO.departamentoCycle.min, METAS_PADRAO.departamentoCycle.max], [25, 34], 'média dos times: CT 25–34 da aba "all hands"');
assert.equal(temMeta({ min: null, max: 150 }), true);

// Perfil por time: quais métricas cada um acompanha, igual aos blocos da planilha de gestão
assert.deepEqual(metricasDoTime('Sustentacao'), ['fluxo', 'cycle', 'slaP0', 'retrabalho', 'qtdP0'], 'Sustentação não tem Bugs Produção');
assert.deepEqual(metricasDoTime('Franquia'), ['bugs', 'bugsVersao', 'retrabalho', 'qtdP0'], 'Franquia/CTC não tem Fluxo nem Cycle Time');
assert.deepEqual(metricasDoTime('Alfa'), ['fluxo', 'cycle', 'bugs', 'bugsVersao', 'retrabalho', 'qtdP0'], 'time genérico cai no perfil padrão, sem SLA P0');

// itensDaMetrica: a lista por trás do gráfico de barras nunca diverge do número da tabela
const alfaMar = itensDoTime(items, 'Alfa');
const bucketMar = meses[MAR_IDX];
assert.equal(itensDaMetrica(alfaMar, bucketMar, 'fluxo').length, 3, 'fluxo: os 3 itens com tempo de status em março');
assert.equal(itensDaMetrica(alfaMar, bucketMar, 'cycle').length, 2, 'cycle: só os 2 itens com cycleTime numérico (o 3º é null)');
assert.equal(itensDaMetrica(alfaMar, meses[FEV_IDX], 'retrabalho').length, 2, 'retrabalho: os 2 Bugs abertos em fevereiro');
const sust = itensDoTime(items, 'Sustentacao');
assert.equal(itensDaMetrica(sust, meses[FEV_IDX], 'retrabalho').length, 1, 'retrabalho: Bug da Sustentação entra na lista');
assert.equal(itensDaMetrica(sust, bucketMar, 'cycle').length, 1, 'mas o Bug de 999 d continua fora do cycle: o escopo da GetNaves vale nas outras métricas');
assert.equal(itensDaMetrica(alfaMar, bucketMar, 'qtdP0').length, 2, 'qtdP0: os 2 P0 concluídos, dentro ou fora do prazo');
assert.equal(itensDaMetrica(alfaMar, bucketMar, 'slaP0').length, 1, 'slaP0: só o P0 concluído em até 7 dias (o de 9 dias fica fora)');
assert.equal(itensDaMetrica(alfaMar, meses[FEV_IDX], 'bugs').length, 2, 'bugs: Issues criadas em fevereiro');

// Índice do Departamento de Engenharia: Issues de Sustentação, Franquia e Tático em março = 3. A Issue do
// Estratégico (fora do departamento) e o Bug do Wakanda (não é Issue) ficam de fora. O filtro de times não muda nada.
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
assert.equal(itensDaMetrica(itensDoTime(deptoItens, 'Tatico'), meses[MAR_IDX], 'bugs').length, 1, 'nem na lista do modal');
assert.equal(pd.departamento.total[MAR_IDX], 3, 'Sustentação + Franquia + Tático');
assert.equal(pd.departamento.porTime.Sustentacao[MAR_IDX], 1, 'conta a Sustentação mesmo fora do filtro');
assert.equal(pd.departamento.porTime.Wakanda[MAR_IDX], 0, 'Bug não entra');
assert.deepEqual(pd.departamento.total, buildPainelMensal(deptoItens, meses).departamento.total, 'filtro de times não muda o departamento');
assert.equal(issuesDoDepartamento(deptoItens, meses[MAR_IDX]).length, pd.departamento.total[MAR_IDX], 'a lista do modal = o número');

// Critério da gestão (linha BUGS da planilha de indicadores): só Correção vinda de cliente, menos SLA INTERNO DS.
// Análise, Correção sem Tipo Cliente e Correção do cliente interno contam no total do departamento, não no critério.
const criterio = [
  ...deptoItens,
  item('Sustentacao', { type: 'Issue', customType: 'Análise', tipoCliente: '5 - SLA LIGHT', createdDate: MAR(8) }),
  item('Tatico', { type: 'Issue', customType: 'Correção', tipoCliente: '', createdDate: MAR(8) }),
  item('Tatico', { type: 'Issue', customType: 'Correção', tipoCliente: '6 - SLA INTERNO DS', createdDate: MAR(8) }),
  item('Franquia', { type: 'Issue', customType: 'Correcao', tipoCliente: '6 - SLA ONE - CTC', createdDate: MAR(8) }), // grafia sem acento conta
];
const pc = buildPainelMensal(criterio, meses);
assert.equal(pc.departamento.total[MAR_IDX], 7, 'todas as Issues válidas: 3 + Análise + 2 do Tático + Franquia');
assert.equal(pc.departamento.gestao[MAR_IDX], 4, 'critério da gestão: as 3 de cliente + a "Correcao" da Franquia');
assert.equal(pc.departamento.gestaoPorTime.Tatico[MAR_IDX], 1, 'Tático: sem Tipo Cliente e INTERNO ficam fora');
assert.equal(pc.departamento.gestaoPorTime.Sustentacao[MAR_IDX], 1, 'Sustentação: Análise fica fora');
assert.equal(Object.values(pc.departamento.gestaoPorTime).reduce((s, v) => s + v[MAR_IDX], 0), pc.departamento.gestao[MAR_IDX], 'soma por time = total');
assert.equal(pc.porTime.bugs.Tatico[MAR_IDX], 1, 'Bugs Produção do Tático segue o critério da gestão');
assert.equal(itensDaMetrica(itensDoTime(criterio, 'Tatico'), meses[MAR_IDX], 'bugs').length, 1, 'e a lista do modal também');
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

console.log('✅ painelMensal: fluxo, cycle (P85), bugs (critério da gestão), retrabalho, P0, semanal, consolidado, faixas, perfil por time, itensDaMetrica, departamento e Indicadores da Gestão OK');
