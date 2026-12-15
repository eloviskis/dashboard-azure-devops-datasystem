// Check de painelPorTimeDigest.js — `node painelPorTimeDigest.check.js`. Só a lógica pura (sem banco):
// o gate de 15 dias, a construção dos 2 baldes de período e as metas salvas no e-mail.
const assert = require('node:assert/strict');
const { deveEnviar, buildBuckets, carregarMetas, montarDadosEmail } = require('./painelPorTimeDigest');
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

  console.log('✅ painelPorTimeDigest: gate de 15 dias, buckets e metas salvas OK');
})().catch(err => { console.error(err); process.exit(1); });
