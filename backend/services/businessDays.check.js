#!/usr/bin/env node
// Check do dia em Brasília. Sem framework — node businessDays.check.js
const assert = require('node:assert/strict');
const { diaBRT } = require('./businessDays');

// 02:30 UTC de 06/03 ainda é 05/03 em Brasília (sábado): o dia do fim é o de Brasília
assert.equal(diaBRT('2026-03-06T02:30:00Z'), '2026-03-05');
assert.equal(diaBRT('2026-03-06T15:00:00Z'), '2026-03-06');

console.log('✅ businessDays: dia em Brasília');
