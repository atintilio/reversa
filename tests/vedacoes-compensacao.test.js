// Vedações de débito à compensação, conforme o guia oficial da RFB (itens 2.3, 2.8 e 2.9). Dados sintéticos.
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../lib/domain/vedacoes-compensacao');

test('2.9: estimativa mensal IRPJ/CSLL é vedada', () => {
  const r = V.avaliarDebito({ codigoReceita: '2362', competencia: '2024-03' });
  assert.equal(r.permitido, false); assert.equal(r.motivos[0].item, '2.9');
});
test('2.9: código fora da lista não é bloqueado', () => {
  assert.equal(V.avaliarDebito({ codigoReceita: '2172', competencia: '2024-03' }).permitido, true);
});
test('2.9: vedação só vale a partir de 30/05/2018', () => {
  assert.equal(V.avaliarDebito({ codigoReceita: '2362', competencia: '2018-04' }).permitido, true);
});
test('2.3: débito inscrito em Dívida Ativa é vedado', () => {
  assert.equal(V.avaliarDebito({ codigoReceita: '1708', dividaAtiva: true }).motivos[0].item, '2.3');
});
test('2.8: débito já compensado sem homologação é vedado', () => {
  assert.equal(V.avaliarDebito({ codigoReceita: '1708', compensadoNaoHomologado: true }).permitido, false);
});
test('débito comum, sem marca de vedação, é permitido', () => {
  const r = V.avaliarDebito({ codigoReceita: '1708', competencia: '2024-03' });
  assert.equal(r.permitido, true); assert.deepEqual(r.motivos, []);
});
