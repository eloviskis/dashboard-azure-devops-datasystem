// Check de impedimentoDesde. Sem framework — `node services/impedimentoDesde.check.js`.
const assert = require('node:assert/strict');
const { estaImpedido, findImpedimentoDesde } = require('./impedimentoDesde');

const rev = (data, fields = {}) => ({ fields: { 'System.ChangedDate': data, ...fields } });
const campo = { 'Custom.Impedimento': true };
const tag = (t) => ({ 'System.Tags': t });

// Mesma regra da tela: campo marcado ou tag com IMPEDIMENTO (qualquer caixa); o resto não
assert.equal(estaImpedido(campo), true);
assert.equal(estaImpedido(tag('ESCRITA; impedimento')), true);
assert.equal(estaImpedido({ 'Custom.Impedimento': false, 'System.Tags': 'ON-HOLD' }), false);
assert.equal(estaImpedido({}), false);

// Os 3 casos reais (histórico lido do Azure DevOps em 10/12/2026)
// #87577: campo marcado na rev 15 (18/09); edições depois (até 27/10) não mudam o início
assert.equal(findImpedimentoDesde([
  rev('2026-07-03T12:35:45Z'), rev('2026-09-01T10:00:00Z'), rev('2026-09-18T12:01:17Z', campo), rev('2026-10-27T13:00:07Z', campo),
]), '2026-09-18T12:01:17Z');
// #95167: já nasceu impedido
assert.equal(findImpedimentoDesde([rev('2026-10-25T12:19:03Z', campo), rev('2026-10-28T15:36:11Z', campo)]), '2026-10-25T12:19:03Z');
// #89510: tag colocada na rev 29
assert.equal(findImpedimentoDesde([rev('2026-08-10T14:40:52Z'), rev('2026-09-17T18:51:01Z', tag('ESCRITA; IMPEDIMENTO')), rev('2026-11-04T19:39:31Z', tag('ESCRITA; IMPEDIMENTO'))]), '2026-09-17T18:51:01Z');

// Trocar de tag pro campo (ou o contrário) sem sair do impedimento não reinicia a contagem
assert.equal(findImpedimentoDesde([rev('2026-01-01', tag('IMPEDIMENTO')), rev('2026-01-05', campo), rev('2026-01-09', campo)]), '2026-01-01');
// Saiu e voltou: conta a volta (o impedimento atual), não o primeiro
assert.equal(findImpedimentoDesde([rev('2026-01-01', campo), rev('2026-02-01'), rev('2026-03-01', campo), rev('2026-03-05', campo)]), '2026-03-01');
// Não está impedido agora (ou sem histórico): null
assert.equal(findImpedimentoDesde([rev('2026-01-01', campo), rev('2026-02-01')]), null);
assert.equal(findImpedimentoDesde([]), null);
assert.equal(findImpedimentoDesde(undefined), null);

console.log('impedimentoDesde: ok');
