// Check de entregasPorSemana (histograma de vazão e Monte Carlo) e estaImpedido. Sem framework: `node metrics.check.mjs`
// (Node >= 23.6 executa .ts direto por type-stripping nativo; em Node 22.6-23.5 use `node --experimental-strip-types`).
import assert from 'node:assert/strict';
import { entregasPorSemana, estaImpedido } from './metrics.ts';

// Datas sem fuso = hora local, como no navegador. 02/11/2026 é segunda-feira.
const it = (id, state, closedDate) => ({ workItemId: id, state, closedDate });
const noJanela = [
  it(1, 'Closed', '2026-11-03T12:00:00'),   // semana de 02/11 (com início em 04/11, fica fora: fechou antes)
  it(2, 'Done', '2026-11-05T12:00:00'),     // semana de 02/11
  it(3, 'Closed', '2026-11-19T12:00:00'),   // semana de 16/11 (a de 09/11 fica sem entrega)
  it(4, 'Resolved', '2026-11-23T09:00:00'), // semana de 23/11
];
const fora = [
  it(5, 'Closed', '2026-10-30T12:00:00'),   // antes da 1ª semana
  it(6, 'Closed', '2026-12-01T12:00:00'),   // depois da última semana
  it(7, 'Active', '2026-11-10T12:00:00'),   // aberto: não é entrega
  it(8, 'Closed', null),                    // fechado sem data
];
const contagem = (semanas) => semanas.map(s => s.itens.map(i => i.workItemId));

// ── com início e fim: semanas de segunda a domingo, inclusive a sem entrega; fora da janela fica fora
const fim = new Date('2026-11-25T18:00:00');
const comJanela = entregasPorSemana([...noJanela, ...fora], new Date('2026-11-04T00:00:00'), fim);
assert.deepEqual(contagem(comJanela), [[2], [], [3], [4]], 'semana de 09/11 aparece com 0; o item 1 fechou na mesma semana, mas antes do início');
assert.ok(comJanela.every(s => s.semana.getDay() === 1), 'toda semana começa na segunda');
assert.equal(comJanela[0].semana.getTime(), new Date('2026-11-02T00:00:00').getTime(), 'começa na segunda da semana do início');

// ── sem início: começa na semana da 1ª entrega
assert.deepEqual(contagem(entregasPorSemana(noJanela, null, fim)), [[1, 2], [], [3], [4]]);

// ── nada para mostrar
assert.deepEqual(entregasPorSemana(noJanela, new Date('2026-12-01T00:00:00'), fim), [], 'início depois do fim');
assert.deepEqual(entregasPorSemana([it(9, 'Active', null)], null, fim), [], 'sem entrega e sem início');

// ── estaImpedido: campo OU tag, só item aberto
assert.equal(estaImpedido({ state: 'Active', impedimento: true }), true, 'campo marcado');
assert.equal(estaImpedido({ state: 'Active', tags: 'a; [IMPEDIMENTO]' }), true, 'tag em string, como vem do Azure');
assert.equal(estaImpedido({ state: 'New', tags: ['x', '[IMPEDIMENTO]'] }), true, 'tag em array');
assert.equal(estaImpedido({ state: 'Closed', impedimento: true, tags: '[IMPEDIMENTO]' }), false, 'fechado não conta (o campo fica true depois de fechar)');
assert.equal(estaImpedido({ state: 'Active', impedimento: false, tags: 'a; b' }), false);
assert.equal(estaImpedido({ state: 'Active' }), false, 'sem campo e sem tag');

console.log('✅ metrics: entregasPorSemana (semanas zeradas e janela) + estaImpedido OK');
