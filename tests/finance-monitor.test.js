const test = require('node:test');
const assert = require('node:assert/strict');
const { createMonitor } = require('../lib/finance-monitor');

test('calcula fixo, success fee e híbrido', () => {
  const m = createMonitor();
  m.createContract({ id: 'f', rule: { type: 'fixed', amount: 1000 }, base: 5000 });
  m.createContract({ id: 'p', rule: { type: 'percentage', rate: 10 }, base: 5000 });
  m.createContract({ id: 'h', rule: { type: 'hybrid', fixed: 1000, rate: 10 }, base: 5000 });
  assert.equal(m.calculate('f').total, 1000); assert.equal(m.calculate('p').total, 500); assert.equal(m.calculate('h').total, 1500);
});

test('estados, parcelas e recebimentos parciais', () => {
  const m = createMonitor(); m.createContract({ id: 'x', rule: { type: 'fixed', amount: 1200 }, base: 1200 });
  m.transition('x', 'projected'); m.transition('x', 'contracted'); m.transition('x', 'due'); m.transition('x', 'invoiced');
  m.addInstallment('x', { id: 'i1', amount: 1200 }); m.recordReceipt('x', { id: 'r1', installmentId: 'i1', amount: 500 });
  assert.deepEqual(m.summary('x'), { id: 'x', state: 'invoiced', potential: 1200, projected: 1200, contracted: 1200, invoiced: 1200, received: 500, outstanding: 700 });
});

test('idempotência não duplica recebimento', () => {
  const m = createMonitor(); m.createContract({ id: 'x', rule: { type: 'fixed', amount: 100 } });
  m.addInstallment('x', { id: 'i', amount: 100 });
  m.recordReceipt('x', { id: 'r', installmentId: 'i', amount: 25 }, { idempotencyKey: 'pay-1' });
  m.recordReceipt('x', { id: 'other', installmentId: 'i', amount: 25 }, { idempotencyKey: 'pay-1' });
  assert.equal(m.summary('x').received, 25); assert.equal(m.getContract('x').receipts.length, 1);
});
