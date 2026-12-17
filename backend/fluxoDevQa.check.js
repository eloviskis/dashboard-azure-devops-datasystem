// node fluxoDevQa.check.js — os 11 casos de aceitação da especificação (PROMPT-FLUXO-DEV-QA.md, seção 5) e os
// limites das regras da aba Fluxo Dev/QA. Datas de 2026 (20/11 cai numa sexta, 23/11 numa segunda).
const assert = require('node:assert/strict');
const F = require('./fluxoDevQa');

let rev = 1;
// Evento como o reduzirRevisoes grava; horário em UTC (Brasília = UTC-3).
const ev = (em, estado, coluna, extra = {}) => ({
  rev: rev++, em, estado, coluna, responsavel: 'Ana Souza', qa: '', por: 'Ana Souza', impedimento: false, block: false, ...extra,
});
const card = (id, eventos, extra = {}) => ({ id, titulo: `Card ${id}`, tipo: 'User Story', area: 'USE\\Tatico', eventos, ...extra });
const fluxo = (cards, inicio, fim, ausencias = [], hoje = '2026-12-15') => F.montarFluxo({ cards, ausencias, inicio, fim, hoje });
const DEV = (em) => ev(em, 'Active', 'Desenvolvendo');
const CR = (em, extra) => ev(em, 'Aguardando code review', 'Aguardando Code Review', extra);

// Dias úteis: depois do dia de início até o do fim, sem fim de semana nem feriado
assert.equal(F.diasUteis('2026-11-04', '2026-11-13'), 7, 'exemplo validado da especificação');
assert.equal(F.diasUteis('2026-12-01', '2026-12-01'), 0, 'mesmo dia');
assert.equal(F.diasUteis('2026-12-04', '2026-12-07'), 1, 'sexta → segunda');
assert.equal(F.pascoa(2026), '2026-04-05');
for (const d of ['2026-02-16', '2026-02-17', '2026-04-03', '2026-11-20', '2025-03-03', '2025-03-04', '2025-04-18', '2026-01-01', '2026-12-25']) {
  assert.ok(F.ehFeriado(d), `feriado ${d}`);
}
assert.ok(!F.ehFeriado('2026-02-18'), 'quarta de cinzas não está na lista');

// Colunas sem emoji (como vêm do Azure) e revisões cruas → eventos
assert.equal(F.nomeColuna('⚙ Desenvolvendo'), 'Desenvolvendo');
assert.equal(F.nomeColuna('🔁Testando QA'), 'Testando QA');
assert.equal(F.nomeColuna('⌛Aguardando Code Review'), 'Aguardando Code Review');
assert.equal(F.nomeColuna('✅Pronto'), 'Pronto');
assert.equal(F.nomeColuna(undefined), null);
const COL = 'WEF_X_Kanban.Column';
const crua = (r, f) => ({ rev: r, fields: { 'System.ChangedDate': `2026-12-0${r}T12:00:00Z`, 'System.ChangedBy': { displayName: 'Ana Souza' }, ...f } });
const eventos = F.reduzirRevisoes([
  crua(1, { 'System.State': 'New', [COL]: 'Backlog', 'System.AssignedTo': { displayName: 'Ana Souza' } }),
  crua(2, { 'System.State': 'New', [COL]: 'Backlog', 'System.AssignedTo': { displayName: 'Ana Souza' }, 'System.Title': 'só o título' }),
  crua(3, { 'System.State': 'Active', [COL]: '⚙Desenvolvendo', 'System.AssignedTo': { displayName: 'Ana Souza' }, 'Custom.QA': { displayName: 'Duda QA' }, 'Custom.Block': true }),
], COL);
assert.equal(eventos.length, 2, 'revisão que só mudou o título não vira evento');
assert.deepEqual(eventos[1], { rev: 3, em: '2026-12-03T12:00:00Z', estado: 'Active', coluna: 'Desenvolvendo', responsavel: 'Ana Souza', qa: 'Duda QA', por: 'Ana Souza', impedimento: false, block: true });

// 1. Desenvolvendo 17/11 → Aguardando Code Review 24/11, day-off 23/11 → 3 dias úteis (18, 19 e 24; 20/11 feriado)
const c1 = card(1, [ev('2026-11-10T13:00:00Z', 'New', 'Backlog'), DEV('2026-11-17T13:00:00Z'), CR('2026-11-24T13:00:00Z')]);
const r1 = fluxo([c1], '2026-11-16', '2026-11-29', [{ pessoa: 'ANA SOUZA', inicio: '2026-11-23', fim: '2026-11-23', motivo: 'Day-off' }]);
assert.equal(r1.trechos.length, 1);
assert.equal(r1.trechos[0].diasUteis, 3, 'caso 1');
assert.equal(r1.trechos[0].detalhe, '3 dias úteis');

// 2. Entrou e saiu de Desenvolvendo no mesmo dia → "mesmo dia"
const r2 = fluxo([card(2, [DEV('2026-12-01T12:00:00Z'), CR('2026-12-01T18:00:00Z')])], '2026-11-30', '2026-12-06');
assert.equal(r2.trechos[0].detalhe, 'mesmo dia', 'caso 2');

// 3. Estado Active com a coluna "Fazendo Code Review" → o trecho termina na entrada dessa coluna
const r3 = fluxo([card(3, [DEV('2026-12-01T12:00:00Z'), ev('2026-12-03T12:00:00Z', 'Active', 'Fazendo Code Review')])], '2026-11-30', '2026-12-06');
assert.equal(r3.trechos.length, 1);
assert.equal(r3.trechos[0].fim, '2026-12-03T12:00:00Z', 'caso 3');
assert.equal(r3.trechos[0].detalhe, '2 dias úteis · foi para Fazendo Code Review');
assert.equal(r3.auditoria.totalDivergencias, 1, 'coluna e estado divergentes vão para a auditoria');

// 4. Estado Active com o card ainda no Backlog → não abre trecho
assert.equal(fluxo([card(4, [ev('2026-12-01T12:00:00Z', 'Active', 'Backlog')])], '2026-11-30', '2026-12-06').trechos.length, 0, 'caso 4');

// 5. Responsável vazio → o trecho é de quem moveu o card
const r5 = fluxo([card(5, [ev('2026-12-01T12:00:00Z', 'Active', 'Desenvolvendo', { responsavel: '', por: 'Beto Lima' }), CR('2026-12-02T12:00:00Z', { responsavel: '', por: 'Carla' })])], '2026-11-30', '2026-12-06');
assert.equal(r5.trechos[0].pessoa, 'Beto Lima', 'caso 5');

// 6. Responsável trocado 10 minutos depois → um trecho só, da pessoa nova; no dia seguinte → repasse
const r6a = fluxo([card(6, [
  DEV('2026-12-01T12:00:00Z'), ev('2026-12-01T12:10:00Z', 'Active', 'Desenvolvendo', { responsavel: 'Beto Lima' }),
  ev('2026-12-02T12:00:00Z', 'Active', 'Desenvolvendo', { responsavel: 'beto LIMA' }), // mesma pessoa (sem maiúsculas)
  CR('2026-12-03T12:00:00Z', { responsavel: 'Beto Lima' }),
])], '2026-11-30', '2026-12-06');
assert.deepEqual(r6a.trechos.map((t) => [t.pessoa, t.inicio]), [['Beto Lima', '2026-12-01T12:00:00Z']], 'caso 6, acerto de cadastro');
const r6b = fluxo([card(7, [DEV('2026-12-01T12:00:00Z'), ev('2026-12-02T12:00:00Z', 'Active', 'Desenvolvendo', { responsavel: 'Beto Lima' }), CR('2026-12-04T12:00:00Z', { responsavel: 'Beto Lima' })])], '2026-11-30', '2026-12-06');
assert.deepEqual(r6b.trechos.map((t) => [t.pessoa, t.detalhe]), [['Ana Souza', '1 dia útil · repassado para Beto Lima'], ['Beto Lima', '2 dias úteis']], 'caso 6, repasse');

// 7. Há 27 dias úteis em Testando QA → esquecido, "esquecido · em andamento · …"
const r7 = fluxo([card(8, [ev('2026-11-05T13:00:00Z', 'Testando QA', 'Testando QA', { qa: 'Duda QA' })])], '2026-12-14', '2026-12-20');
assert.equal(r7.trechos[0].pessoa, 'Duda QA');
assert.equal(r7.trechos[0].esquecido, true, 'caso 7');
assert.equal(r7.trechos[0].detalhe, 'esquecido · em andamento · desde 05/11 · 27 dias úteis');

// 8. Impedimento ligado no 2º dia e desligado no 4º → destacado só nesses dias; dias úteis iguais
const r8 = fluxo([card(9, [
  DEV('2026-12-01T12:00:00Z'), ev('2026-12-02T12:00:00Z', 'Active', 'Desenvolvendo', { impedimento: true }),
  ev('2026-12-04T12:00:00Z', 'Active', 'Desenvolvendo'), CR('2026-12-07T12:00:00Z'),
])], '2026-11-30', '2026-12-13');
assert.deepEqual(r8.trechos[0].impedimentos, [{ de: '2026-12-02T12:00:00.000Z', ate: '2026-12-04T12:00:00.000Z' }], 'caso 8');
assert.equal(r8.trechos[0].diasUteis, 4);
assert.equal(r8.trechos[0].detalhe, 'impedimento ativo · 4 dias úteis');

// 9. Impedimento ligado e desligado com o card no Backlog → não aparece
const r9 = fluxo([card(10, [
  ev('2026-11-20T12:00:00Z', 'New', 'Backlog', { impedimento: true }), ev('2026-11-25T12:00:00Z', 'New', 'Backlog'),
  DEV('2026-12-01T12:00:00Z'), CR('2026-12-02T12:00:00Z'),
])], '2026-11-30', '2026-12-06');
assert.deepEqual(r9.trechos[0].impedimentos, [], 'caso 9');

// 10. Sem trecho na semana → não aparece na semana, aparece no mês em que teve
const c10 = card(11, [ev('2026-11-03T12:00:00Z', 'Active', 'Desenvolvendo', { responsavel: 'Eva Dev' }), CR('2026-11-04T12:00:00Z', { responsavel: 'Eva Dev' })]);
assert.equal(fluxo([c10], '2026-12-14', '2026-12-20').trechos.length, 0, 'caso 10, semana');
assert.equal(fluxo([c10], '2026-11-01', '2026-11-30').trechos[0].pessoa, 'Eva Dev', 'caso 10, mês');

// 11. Férias do deck de 09/11 a 20/11 → esses dias não contam (sem elas seriam 11 dias úteis)
const c11 = card(12, [ev('2026-11-06T12:00:00Z', 'Active', 'Desenvolvendo', { responsavel: 'Kuhl' }), CR('2026-11-24T12:00:00Z', { responsavel: 'Kuhl' })]);
assert.equal(fluxo([c11], '2026-11-01', '2026-11-30').trechos[0].diasUteis, 11);
assert.equal(fluxo([c11], '2026-11-01', '2026-11-30', [{ pessoa: 'Kuhl', inicio: '2026-11-09', fim: '2026-11-20', motivo: 'Férias' }]).trechos[0].diasUteis, 2, 'caso 11');

// Limites: 10 dias úteis não é esquecido; "desde" de outro ano; começou hoje; block; destino sem coluna (Bug)
const r12 = fluxo([card(13, [DEV('2026-12-01T12:00:00Z'), CR('2026-12-15T12:00:00Z')])], '2026-12-14', '2026-12-20');
assert.equal(r12.trechos[0].detalhe, 'desde 01/12 · 10 dias úteis', '10 dias úteis ainda não é esquecido');
const r13 = fluxo([card(14, [DEV('2025-12-19T12:00:00Z'), CR('2026-01-05T12:00:00Z')])], '2026-01-05', '2026-01-11', [], '2026-01-06');
assert.match(r13.trechos[0].detalhe, /^desde 19\/12\/2025 · /);
const r14 = fluxo([card(15, [ev('2026-12-15T12:00:00Z', 'Active', 'Desenvolvendo', { block: true })])], '2026-12-14', '2026-12-20');
assert.equal(r14.trechos[0].detalhe, 'block · em andamento · começou hoje');
const r15 = fluxo([card(16, [ev('2026-12-01T12:00:00Z', 'Active', null), ev('2026-12-02T12:00:00Z', 'Aguardando QA', null)], { tipo: 'Bug' })], '2026-11-30', '2026-12-06');
assert.equal(r15.trechos[0].detalhe, '1 dia útil · foi para Aguardando QA', 'sem coluna registrada vale o estado');
// Estado saiu de Active com a coluna ainda em Desenvolvendo: fecha, e o destino é a coluna do estado novo
const r16 = fluxo([card(17, [DEV('2026-12-01T12:00:00Z'), ev('2026-12-02T12:00:00Z', 'Aguardando code review', 'Desenvolvendo')])], '2026-11-30', '2026-12-06');
assert.equal(r16.trechos[0].destino, 'Aguardando Code Review');
assert.equal(r16.trechos[0].detalhe, '1 dia útil');

// Teste (QA): dono é o campo QA (vazio → quem moveu); Pronto é o esperado, voltar ao dev é informado
const r17 = fluxo([card(18, [
  ev('2026-12-01T12:00:00Z', 'Testando QA', 'Testando QA', { por: 'Rodrigo QA' }), ev('2026-12-02T12:00:00Z', 'Active', 'Desenvolvendo'),
  ev('2026-12-03T12:00:00Z', 'Testando QA', 'Testando QA', { qa: 'Lari QA' }), ev('2026-12-04T12:00:00Z', 'Resolved', 'Pronto', { qa: 'Lari QA' }),
])], '2026-11-30', '2026-12-06');
assert.deepEqual(r17.trechos.filter((t) => t.fase === 'qa').map((t) => [t.pessoa, t.detalhe]),
  [['Rodrigo QA', '1 dia útil · foi para Desenvolvendo'], ['Lari QA', '1 dia útil']]);

// Ausência do time inteiro vale para os cards do time; nome que não bate com ninguém é avisado
const cMordor = card(19, [DEV('2026-12-01T12:00:00Z'), CR('2026-12-03T12:00:00Z')], { area: 'USE\\Boltz' });
const cCondado = card(20, [DEV('2026-12-01T12:00:00Z'), CR('2026-12-03T12:00:00Z')]);
const r18 = fluxo([cMordor, cCondado], '2026-11-30', '2026-12-06', [
  { equipe: 'Condado', inicio: '2026-12-02', fim: '2026-12-02', motivo: 'Ponte' },
  { pessoa: 'Fulano Inexistente', inicio: '2026-12-02', fim: '2026-12-02', motivo: 'Day-off' },
]);
assert.deepEqual(r18.trechos.map((t) => [t.time, t.diasUteis]), [['Mordor', 2], ['Condado', 1]]);
assert.deepEqual(r18.ausencias.map((a) => a.semCorrespondencia), [false, true]);
assert.equal(fluxo([card(21, [DEV('2026-12-01T12:00:00Z')], { area: 'USE\\Sustentacao' })], '2026-11-30', '2026-12-06').trechos.length, 0, 'fora dos 5 times');

// Cadastro de ausência
const ok = { pessoa: ' Kuhl ', inicio: '2026-12-21', fim: '2027-01-04', motivo: 'Férias', deck: 'Condado 15/12' };
assert.deepEqual(F.validarAusencia(ok), { pessoa: 'Kuhl', equipe: null, inicio: '2026-12-21', fim: '2027-01-04', motivo: 'Férias', deck: 'Condado 15/12' });
assert.ok(F.validarAusencia({ ...ok, equipe: 'Condado' }).erro, 'pessoa e time ao mesmo tempo');
assert.ok(F.validarAusencia({ ...ok, pessoa: '' }).erro, 'nem pessoa nem time');
assert.ok(F.validarAusencia({ ...ok, inicio: '2026-02-30' }).erro, 'data que não existe');
assert.ok(F.validarAusencia({ ...ok, fim: '2026-12-01' }).erro, 'fim antes do início');
assert.ok(F.validarAusencia({ ...ok, motivo: 'Meio período' }).erro, 'motivo fora da lista');
assert.equal(F.validarAusencia({ equipe: 'CTC', inicio: '2026-12-24', fim: '2026-12-24', motivo: 'Ponte' }).equipe, 'CTC');

console.log('✅ fluxoDevQa: 11 casos de aceitação, dias úteis, feriados, colunas e ausências OK');
