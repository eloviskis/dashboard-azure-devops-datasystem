// Check do Flow Efficiency do Kanban, que segue a regra do Painel por Time. Sem framework — `node flowEfficiency.check.mjs`
// (Node >= 23.6 executa .ts direto por type-stripping nativo; em Node 22.6-23.5 use
// `node --experimental-strip-types`).
import assert from 'node:assert/strict';
import { classifyStatus, computeFlowEfficiency, splitItemTime } from './flowEfficiency.ts';
import { buildPainelMensal } from './painelMensal.ts';

// ── classificação de status (nomes reais vistos na base de produção)
const cases = [
  ['Active', 'active'],
  ['Testando QA', 'active'],
  ['Testing', 'active'],
  ['Aguardando code review', 'wait'],
  ['Aguardando Code Review', 'wait'],
  ['Fazendo code review', 'wait'],  // na regra da GetNaves, code review é fila, não trabalho
  ['CodeReview', 'wait'],
  ['Aguardando QA', 'wait'],
  ['New', 'excluded'],               // To Do e backlog não entram na conta
  ['Para desenvolver', 'excluded'],
  ['Design', 'excluded'],
  ['Impedido', 'excluded'],
  ['Finished', 'excluded'],
  ['Closed', 'excluded'],
];
for (const [status, expected] of cases) {
  assert.equal(classifyStatus(status), expected, `classifyStatus('${status}')`);
}

let id = 0;
const item = (team, timeInStatusDays, extra = {}) => ({
  workItemId: ++id, title: 't', type: 'Issue', state: 'Closed', team, timeInStatusDays,
  closedDate: '2026-10-15T12:00:00Z', createdDate: '2026-10-01T12:00:00Z', ...extra,
});

// ── quebra de um item só (alimenta a lista que abre ao clicar em cada parte da barra)
const split = splitItemTime(item('Alfa', { Active: 3, 'Testando QA': 1, New: 10, 'Aguardando QA': 6, Closed: 90 }));
assert.equal(split.activeDays, 4, 'Active + Testando QA são trabalho');
assert.equal(split.waitDays, 6, 'só Aguardando QA é fila; New e Closed ficam fora');
assert.equal(split.efficiency, 40, '4 / 10 = 40%');
assert.equal(split.topWaitStatus, 'Aguardando QA', 'maior fila do item');
assert.deepEqual(split.waitByStatus, { 'Aguardando QA': 6 }, 'só os status de fila');
assert.equal(splitItemTime(item('Alfa', undefined)).topWaitStatus, null, 'item sem histórico não inventa fila');

const alfa1 = item('Alfa', { Active: 1, New: 30 });                    // 100%
const alfa2 = item('Alfa', { Active: 1, 'Aguardando QA': 9 });         //  10%
const alfa3 = item('Alfa', { Active: 2, 'Aguardando code review': 2 }, { type: 'User Story' }); // 50%
const itens = [
  alfa1, alfa2, alfa3,
  item('Alfa', { Active: 9, 'Aguardando QA': 1 }, { type: 'Task' }),   // Task fica fora
  item('Alfa', { Active: 9, 'Aguardando QA': 1 }, { type: 'Bug' }),    // Bug fica fora
  item('Alfa', { New: 5, Closed: 3 }),                                 // sem trabalho nem fila: fica fora
  item('Alfa', { Active: 1, 'Aguardando QA': 1 }, { state: 'Active', closedDate: null }), // aberto: fica fora
  // Beta: só 2 itens — abaixo do mínimo, some do ranking mas entra no geral
  item('Beta', { Active: 1, 'Aguardando QA': 3 }),                     // 25%
  item('Beta', { Active: 1, 'Aguardando QA': 3 }),                     // 25%
  // sem time: entra no geral, nunca no ranking
  item('', { Active: 1, 'Aguardando QA': 1 }),                         // 50%
  item('', { Active: 1, 'Aguardando QA': 1 }),
  item('', { Active: 1, 'Aguardando QA': 1 }),
];
const { teams, global } = computeFlowEfficiency(itens, 3);

assert.deepEqual(teams.map(t => t.team), ['Alfa'], 'menos de 3 itens ou sem time: fora do ranking');
const alfa = teams[0];
assert.equal(alfa.count, 3, 'só Issue e User Story concluídas com tempo de trabalho ou fila');
assert.equal(alfa.efficiency, 53.3, 'média dos itens (100 + 10 + 50) / 3, não a soma dos tempos (4/14 = 28,6%)');
assert.equal(Math.round((alfa.efficiency + alfa.waitPct) * 10) / 10, 100, 'a barra empilhada fecha 100%');
assert.equal(alfa.topWaitStatus, 'Aguardando QA', 'maior fila do time');
assert.equal(global.count, 8, 'geral: 3 Alfa + 2 Beta + 3 sem time');
assert.equal(global.efficiency, 45, '(100 + 10 + 50 + 25 + 25 + 50 × 3) / 8 = 45');

// O mesmo time e mês tem de dar o mesmo número no Kanban e no Painel por Time.
const outubro = [{ label: 'out/26', start: new Date('2026-10-01T00:00:00Z'), end: new Date('2026-10-31T23:59:59Z') }];
const painel = buildPainelMensal(itens.filter(i => i.team === 'Alfa'), outubro);
assert.equal(painel.porTime.fluxo.Alfa[0], alfa.efficiency, 'Kanban = Painel');

console.log(`✅ flowEfficiency: ${cases.length} classificações + agregação OK (igual ao Painel)`);
