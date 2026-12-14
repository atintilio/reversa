// Checagem sistemática das 18 vedações de crédito e 14 de débito, do guia oficial da RFB (v21/07/2025). Dados sintéticos.
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../lib/domain/vedacoes-compensacao-completas');

test('cobre 18 vedações de crédito e 14 de débito', () => {
  assert.equal(V.vedacoesCredito({}).length, 18);
  assert.equal(V.vedacoesDebito({}).length, 14);
});
test('sem dados, todo item fica como verificar (nenhuma vedação é presumida)', () => {
  assert.ok(V.vedacoesCredito({}).every((x) => x.status === 'verificar'));
});
test('1.9: decisão judicial não transitada veda; com trânsito, não veda', () => {
  const nao = V.vedacoesCredito({ judicial: true, transitadoEmJulgado: false }).find((x) => x.id === '1.9');
  const sim = V.vedacoesCredito({ judicial: true, transitadoEmJulgado: true }).find((x) => x.id === '1.9');
  assert.equal(nao.status, 'veda'); assert.equal(sim.status, 'nao_veda');
});
test('1.17: sem percentual informado, fica como verificar (não presumido)', () => {
  assert.equal(V.vedacoesCredito({}).find((x) => x.id === '1.17').status, 'verificar');
});
test('2.6 e 2.7 são exceções: nunca vedam', () => {
  const d = V.vedacoesDebito({});
  assert.equal(d.find((x) => x.id === '2.6').status, 'nao_veda');
  assert.equal(d.find((x) => x.id === '2.7').status, 'nao_veda');
});
test('2.9: estimativa IRPJ/CSLL marcada como vedada', () => {
  assert.equal(V.vedacoesDebito({ estimativaIrpjCsll: true }).find((x) => x.id === '2.9').status, 'veda');
});
test('resumo para o dossiê traz a nota de diagnóstico preliminar', () => {
  const r = V.resumoDossie({ dividaAtiva: true }, { dividaAtiva: false });
  assert.ok(r.vedados.some((x) => x.id === '1.3'));
  assert.match(r.nota, /dossiê/);
});
