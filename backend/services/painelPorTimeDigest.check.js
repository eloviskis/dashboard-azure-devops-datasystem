// Check de painelPorTimeDigest.js — `node painelPorTimeDigest.check.js`. Só a lógica pura (sem banco):
// o gate de 15 dias, a construção dos 2 baldes de período, as metas salvas no e-mail e a regra de datas (datasDoCiclo).
const assert = require('node:assert/strict');
const { deveEnviar, buildBuckets, carregarMetas, montarDadosEmail, datasDoCiclo, mesesCompletos, montarBlocoGestao } = require('./painelPorTimeDigest');
const { METAS_PADRAO } = require('./painelMensal');

const DIA_MS = 24 * 60 * 60 * 1000;
const agora = new Date('2026-10-28T08:15:00-03:00');

// Gate de 15 dias
assert.equal(deveEnviar(null, agora), true, 'nunca enviado -> manda');
assert.equal(deveEnviar(new Date(agora.getTime() - 14 * DIA_MS), agora), false, '14 dias -> ainda não');
assert.equal(deveEnviar(new Date(agora.getTime() - 15 * DIA_MS), agora), true, 'exatos 15 dias -> manda');
assert.equal(deveEnviar(new Date(agora.getTime() - 20 * DIA_MS), agora), true, '20 dias (cron atrasado/caiu) -> manda');
assert.equal(deveEnviar(new Date(agora.getTime() - 1 * DIA_MS), agora), false, '1 dia -> não');

// Buckets: 2 janelas de 15 dias, consecutivas, sem gap nem overlap
const [anterior, atual] = buildBuckets(agora);
assert.equal(atual.end.getTime(), agora.getTime(), 'período atual termina agora');
assert.equal(atual.start.getTime(), agora.getTime() - 15 * DIA_MS, 'período atual começa 15 dias atrás');
assert.equal(anterior.end.getTime(), atual.start.getTime(), 'período anterior termina exatamente onde o atual começa (sem gap/overlap)');
assert.equal(anterior.start.getTime(), atual.start.getTime() - 15 * DIA_MS, 'período anterior tem 15 dias de largura');
assert.ok(anterior.label && atual.label && anterior.label !== atual.label, 'labels distintos e preenchidos');

// datasDoCiclo: uma regra de datas e tempos para a ferramenta inteira (/api/items e os e-mails)
const fechado = {
  created_date: '2026-03-01T12:00:00Z', first_activation_date: '2026-03-02T12:00:00Z', inicio_doing: '2026-03-02T12:00:00Z',
  effective_closed_date: '2026-03-04T09:36:00Z', closed_date: '2026-03-20T12:00:00Z', // Closed em lote, bem depois do Pronto
};
assert.deepEqual(datasDoCiclo(fechado), { closedDate: fechado.effective_closed_date, cycleTime: 1, cycleTimeSlaP0: 2, leadTime: 3 },
  'fim = 1ª conclusão; 1,9 dia no Doing -> 1 (dias completos, GetNaves); SLA P0 e lead time arredondam para cima');
assert.deepEqual(datasDoCiclo({ ...fechado, effective_closed_date: null, closed_date: null }),
  { closedDate: null, cycleTime: null, cycleTimeSlaP0: null, leadTime: null }, 'item aberto -> sem fim e sem tempos');
assert.equal(datasDoCiclo({ ...fechado, inicio_doing: null }).cycleTime, null, 'nunca passou pelo Doing -> sem cycle time (antes virava lead time)');
assert.equal(datasDoCiclo({ ...fechado, inicio_doing: null }).leadTime, 3, 'sem Doing o lead time continua');
assert.equal(datasDoCiclo({ ...fechado, first_activation_date: null }).cycleTimeSlaP0, 3, 'SLA P0 sem ativação conta desde a criação');
assert.equal(datasDoCiclo({ ...fechado, inicio_doing: '2026-03-04T08:00:00Z' }).cycleTime, 0, 'concluído no mesmo dia -> 0, um valor válido');
assert.equal(datasDoCiclo({ ...fechado, effective_closed_date: null }).cycleTime, 18, 'sem histórico de conclusão -> closed_date do Azure');

// Metas: o e-mail usa as metas salvas no painel (por cima das padrão), não só as padrão.
(async () => {
  const salvas = { cycle: { label: 'Cycle Time (P85, dias corridos)', unidade: 'd', min: 5, max: 8 } };
  const metas = await carregarMetas(async () => [{ value: JSON.stringify(salvas) }]);
  assert.deepEqual(metas.cycle, salvas.cycle, 'meta salva substitui a padrão');
  assert.deepEqual(metas.fluxo, METAS_PADRAO.fluxo, 'meta não salva continua a padrão');
  assert.deepEqual(await carregarMetas(async () => []), METAS_PADRAO, 'sem configuração -> padrão');
  assert.deepEqual(await carregarMetas(async () => [{ value: '{quebrado' }]), METAS_PADRAO, 'configuração ilegível -> padrão');

  // CT 7 no Boltz: fora da faixa padrão (20–34), dentro da salva (5–8) — a cor do e-mail segue a meta recebida.
  const painel = { times: ['Boltz'], porTime: Object.fromEntries(Object.keys(METAS_PADRAO).map(k => [k, { Boltz: [null, null] }])) };
  painel.porTime.cycle.Boltz = [12, 7];
  const cycleDe = m => montarDadosEmail(painel, m)[0].metricas.find(x => x.label === m.cycle.label);
  assert.equal(cycleDe(METAS_PADRAO).cor, 'vermelho', 'faixa padrão 20–34: CT 7 fora');
  assert.equal(cycleDe(metas).cor, 'verde', 'faixa salva 5–8: CT 7 dentro');
  assert.equal(cycleDe(metas).metaTexto, 'entre 5 e 8d');

  // Indicadores da Gestão: os 2 últimos meses completos no horário de Brasília. 01/12 às 2h UTC ainda é 30/11 lá,
  // então novembro está em andamento e os meses são setembro e outubro.
  const [set, out] = mesesCompletos(new Date('2026-12-01T02:00:00Z'));
  assert.deepEqual([set.label, out.label], ['set/26', 'out/26']);
  assert.deepEqual([out.start.toISOString(), out.end.toISOString()], ['2026-10-01T03:00:00.000Z', '2026-11-01T02:59:59.999Z'],
    'outubro de 0h a 23h59 em Brasília');
  const bloco = montarBlocoGestao([], { '2026-10': { escTop3: 16 / 3 }, '2026-11': { escTop3: 9 } }, null, METAS_PADRAO,
    new Date('2026-12-15T12:00:00Z'));
  assert.deepEqual(bloco.colunas, ['out/26', 'nov/26']);
  const top3 = bloco.metricas.find(m => m.label === 'Escalações funcionais — Grandes Contas (TOP3)');
  assert.deepEqual([top3.anterior, top3.atual, top3.cor, top3.metaTexto], [16 / 3, 9, 'vermelho', '≤ 8'], 'meta mensal: pinta');
  assert.deepEqual(bloco.metricas.map(m => m.label),
    ['Escalações funcionais — Grandes Contas (TOP3)', 'Bugs — critério da gestão', 'Throughput geral'],
    'sem prazos de SLA nem Vigilante lançado, essas linhas não vão');
  const { html } = require('./email').painelPorTimeDigestEmail({ periodoAnteriorLabel: 'a', periodoAtualLabel: 'b', times: [bloco], insight: null });
  assert.ok(html.includes('>out/26</th>') && html.includes('>nov/26</th>'), 'o bloco mensal mostra os meses no cabeçalho');
  assert.ok(html.includes('>5.33</td>') && !html.includes('5.333'), 'lançamento com dízima sai com 2 casas, como na tela');

  console.log('✅ painelPorTimeDigest: gate de 15 dias, buckets, metas salvas, datas do ciclo e Indicadores da Gestão OK');
})().catch(err => { console.error(err); process.exit(1); });
