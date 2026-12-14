// Cruzamento DCTFWeb x DARF mensal (PIS/COFINS). Dados sintéticos: nenhum número real.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cruzarDctfComDarf } = require('../lib/domain/cruzamentos');

const CNPJ = '11222333000181';
const dctf = (debitos, competencia = '2026-03') => ({ cnpj: CNPJ, competencia, debitos });
const darf = (codigoReceita, mes, principal, ano = 2026) => ({ cnpj: CNPJ, codigoReceita, principal, periodo: { ano, mes } });

test('confere quando DCTFWeb e DARFs batem por tributo e competência', () => {
  const r = cruzarDctfComDarf({
    dctfs: [dctf([{ codigo: '6912-01', valor: 1000 }, { codigo: '5856-01', valor: 4600 }])],
    darfs: [darf('6912', 3, 600), darf('6912/01', 3, 400), darf('5856', 3, 4600)]
  });
  assert.deepEqual(r.map((l) => [l.tributo, l.situacao]), [['COFINS', 'confere'], ['PIS', 'confere']]);
  const pis = r.find((l) => l.tributo === 'PIS');
  assert.equal(pis.declarado, 1000); assert.equal(pis.pago, 1000); assert.equal(pis.darfs, 2); assert.equal(pis.competencia, '03/2026');
});

test('pago a menos, pago a mais, sem DARF e DARF sem DCTFWeb são sinalizados', () => {
  const r = cruzarDctfComDarf({
    dctfs: [dctf([{ codigo: '6912-01', valor: 1000 }, { codigo: '5856-01', valor: 500 }]), dctf([{ codigo: '6912-01', valor: 200 }], '2026-04')],
    darfs: [darf('6912', 3, 700), darf('5856', 3, 800), darf('6912', 5, 90)]
  });
  const por = (tributo, comp) => r.find((l) => l.tributo === tributo && l.competencia === comp);
  assert.equal(por('PIS', '03/2026').situacao, 'pago_a_menos');
  assert.equal(por('PIS', '03/2026').diferenca, 300);
  assert.equal(por('COFINS', '03/2026').situacao, 'pago_a_mais');
  assert.equal(por('PIS', '04/2026').situacao, 'sem_darf');
  assert.equal(por('PIS', '05/2026').situacao, 'darf_sem_dctf');
  assert.ok(por('PIS', '04/2026').avisos.length === 1);
});

test('ignora códigos que não são PIS/COFINS mensais e DARF sem período', () => {
  const r = cruzarDctfComDarf({
    dctfs: [dctf([{ codigo: '0220-01', valor: 999 }, { codigo: '2172-01', valor: 50 }])],
    darfs: [darf('0220', 3, 999), { cnpj: CNPJ, codigoReceita: '6912', principal: 10, periodo: null }]
  });
  assert.deepEqual(r, []);
});

test('CNPJ com máscara é normalizado e não mistura empresas diferentes', () => {
  const r = cruzarDctfComDarf({
    dctfs: [{ cnpj: '11.222.333/0001-81', competencia: '2026-03', debitos: [{ codigo: '6912-01', valor: 100 }] }],
    darfs: [{ cnpj: '99888777000166', codigoReceita: '6912', principal: 100, periodo: { ano: 2026, mes: 3 } }]
  });
  assert.deepEqual(r.map((l) => [l.cnpj, l.situacao]).sort(), [[CNPJ, 'sem_darf'], ['99888777000166', 'darf_sem_dctf']]);
});
