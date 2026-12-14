// Códigos previdenciários patronais da DCTFWeb no cruzamento eSocial x DCTFWeb.
// Fonte: Manual DCTFWeb jan/2025, p. 76 (grupo "Previdenciária Patronal"). Dados sintéticos.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/domain/cruz-esocial-dctf.js');

const RAIZ = '11222333';
const CNPJ = '11222333000181';
const tese = (id, valores) => ({ id, porCompetencia: Object.keys(valores).map((c) => ({ competencia: c, valor: valores[c], noPrazo: false })) });
const esocial = (teses) => ({
  empregador: { cnpjRaiz: RAIZ, nome: 'EMPRESA TESTE' },
  periodo: { inicio: '2025-01', fim: '2025-01', competencias: 1 },
  premissas: { cpp: 0.2, terceiros: 0.058 },
  escopo: { ok: true, motivo: null },
  teses,
});
const debito = (codigo, valor, grupo) => ({ codigo, descricao: 'teste', grupo: grupo || 'OUTRO', valor, saldo: valor });
const dctf = (debitos) => [{ cnpj: CNPJ, competencia: '2025-01', erros: [], debitos }];
const linha = (r) => r.linhas.find((l) => l.competencia === '2025-01');

test('lista patronal contém 1138-04, 1138-01 e 1646-01 (Manual DCTFWeb jan/2025, p. 76)', () => {
  assert.deepEqual(C.PREV_CODIGOS, ['1138-04', '1138-01', '1646-01']);
});

test('cada código patronal é reconhecido como previdenciário', () => {
  for (const codigo of ['1138-04', '1138-01', '1646-01']) {
    assert.equal(C.ehPrevidenciario({ codigo }), true, codigo);
  }
});

test('débitos de segurados (1082-01, 1099-01) não são previdenciários patronais, mesmo com grupo previdenciário', () => {
  const grupo = 'CONTRIBUIÇÃO PREVIDENCIÁRIA';
  assert.equal(C.ehPrevidenciario({ codigo: '1082-01', grupo }), false);
  assert.equal(C.ehPrevidenciario({ codigo: '1099-01', grupo, descricao: 'CONTRIBUIÇÃO PREVIDENCIÁRIA SEGURADOS' }), false);
  assert.equal(C.ehPrevidenciario({ codigo: '1082-01' }), false);
});

test('comparação soma os códigos patronais e deixa de fora os de segurado', () => {
  const es = esocial([tese('T004', { '2025-01': 1000 })]);
  const ds = dctf([
    debito('1138-04', 400, 'CONTRIBUIÇÃO PREVIDENCIÁRIA PATRONAL'),
    debito('1138-01', 300, 'CONTRIBUIÇÃO PREVIDENCIÁRIA PATRONAL'),
    debito('1646-01', 300, 'CONTRIBUIÇÃO PREVIDENCIÁRIA PATRONAL'),
    debito('1082-01', 999, 'CONTRIBUIÇÃO PREVIDENCIÁRIA'),
    debito('1099-01', 888, 'CONTRIBUIÇÃO PREVIDENCIÁRIA'),
  ]);
  const l = linha(C.cruzarEsocialComDctf({ esocial: es, dctfs: ds }));
  assert.equal(l.dctf, 1000);
  assert.equal(l.situacao, 'confere');
  assert.deepEqual(l.codigosDctf, ['1138-04', '1138-01', '1646-01']);
});

test('somente débitos de segurado no mês: nenhum valor patronal na DCTFWeb', () => {
  const es = esocial([tese('T004', { '2025-01': 500 })]);
  const ds = dctf([debito('1082-01', 500, 'CONTRIBUIÇÃO PREVIDENCIÁRIA')]);
  const l = linha(C.cruzarEsocialComDctf({ esocial: es, dctfs: ds }));
  assert.equal(l.dctf, null);
  assert.equal(l.situacao, 'sem_dctf');
});

test('premissas registram os códigos patronais usados', () => {
  const r = C.cruzarEsocialComDctf({ esocial: esocial([]), dctfs: [] });
  assert.deepEqual(r.premissas.codigosDctf, ['1138-04', '1138-01', '1646-01']);
});
