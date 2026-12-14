// Códigos de retenção da DCTFWeb, conforme o Manual da DCTFWeb (jan/2025), item 12.3.1.
const test = require('node:test');
const assert = require('node:assert/strict');
const { RETENCAO_LEI_9711 } = require('../lib/domain/codigos-dctf');
const { cruzarReinfComDctf } = require('../lib/domain/cruz-reinf-dctf');

test('lista da Lei 9.711/98 contém os dois códigos citados no manual', () => {
  assert.deepEqual([...RETENCAO_LEI_9711], ['1141-06', '1162-01']);
  assert.ok(Object.isFrozen(RETENCAO_LEI_9711));
});

test('com a lista da Lei 9.711/98, só esses códigos entram na soma da DCTFWeb', () => {
  const r = cruzarReinfComDctf({
    reinf: [{ cnpj: '11222333000181', competencia: '2026-03', retencoes: [{ codigo: '1162-01', valor: 100 }] }],
    dctfs: [{ cnpj: '11222333000181', competencia: '2026-03', debitos: [{ codigo: '1162-01', valor: 100 }, { codigo: '1138-04', valor: 900 }] }],
    opcoes: { codigosRetencaoDctf: RETENCAO_LEI_9711 }
  });
  const linha = r.resultados.find((x) => x.competencia === '2026-03');
  assert.equal(linha.classificacao, 'confere');
  assert.equal(linha.valorDctf, 100);
});
