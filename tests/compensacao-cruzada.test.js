// Tabela prática de compensação cruzada (previdenciário × não previdenciário), seção 3 do guia oficial da RFB. Dados sintéticos.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/domain/compensacao-cruzada');

const k = (natureza, momento) => ({ natureza, momento });
const P = 'previdenciario', N = 'nao_previdenciario', A = 'anterior', D = 'posterior';

test('tabela tem as 16 combinações do documento', () => {
  assert.equal(C.LINHAS.length, 16);
});
test('não previdenciário anterior × previdenciário anterior: não pode', () => {
  assert.equal(C.avaliarCompensacaoCruzada({ credito: k(N, A), debito: k(P, A) }).pode, false);
});
test('não previdenciário posterior × previdenciário posterior: pode', () => {
  assert.equal(C.avaliarCompensacaoCruzada({ credito: k(N, D), debito: k(P, D) }).pode, true);
});
test('previdenciário anterior × previdenciário anterior: PER/DCOMP só com débito CPRB; senão GFIP', () => {
  assert.equal(C.avaliarCompensacaoCruzada({ credito: k(P, A), debito: k(P, A), debitoCprb: true }).meio, 'PER/DCOMP');
  assert.equal(C.avaliarCompensacaoCruzada({ credito: k(P, A), debito: k(P, A) }).meio, 'GFIP');
});
test('previdenciário posterior × não previdenciário anterior: não pode', () => {
  assert.equal(C.avaliarCompensacaoCruzada({ credito: k(P, D), debito: k(N, A) }).pode, false);
});
test('resultado traz a origem no documento oficial', () => {
  assert.match(C.avaliarCompensacaoCruzada({ credito: k(N, A), debito: k(N, A) }).origem, /v21\/07\/2025/);
});
