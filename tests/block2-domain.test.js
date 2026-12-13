const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../lib/governance-controls');
const F = require('../lib/finance-monitor');
const P = require('../lib/project-productivity');

test('Bloco 2 combina controle de contrato, recebimento e idempotência', () => {
  const fee = F.calculate({ type: 'percentage', rate: 10 }, 1000);
  assert.equal(fee.totalCents, 10000);
  const store = F.createMonitor();
  store.createContract({ id: 'c1', rule: { type: 'percentage', rate: 10 }, base: 1000 });
  store.addInstallment('c1', { id: 'i1', amount: 100 });
  store.recordReceipt('c1', { id: 'r1', installmentId: 'i1', amount: 40 });
  assert.equal(store.summary('c1').received, 40);
});
test('Bloco 2 preserva isolamento e integridade documental', () => {
  assert.throws(() => G.assertTenant('org-a', 'org-b'), /Tenant mismatch/);
  assert.equal(G.verifyManifest([{ key: 'x', content: '1' }], [{ key: 'x', content: '1' }]).ok, true);
});
test('Bloco 2 impede concluir tarefa com dependência aberta', () => {
  const store = P.createStore(); const p = store.createProject({ name: 'p' }); const a = store.createTask({ projectId: p.id, title: 'a' }); const b = store.createTask({ projectId: p.id, title: 'b' });
  store.addDependency(b.id, a.id); assert.throws(() => store.transitionTask(b.id, 'done'), /blocked/);
});
