// Testes do cruzamento EFD-Reinf x DCTFWeb (dados sintéticos).
const test = require('node:test');
const assert = require('node:assert/strict');
const { cruzarReinfComDctf, CLASSIFICACAO } = require('../lib/domain/cruz-reinf-dctf');

const CNPJ_A = '11222333000181';
const CNPJ_B = '44555666000177';

function uma(resultados, cnpj, competencia) {
  return resultados.find((r) => r.cnpj === cnpj && r.competencia === competencia);
}

test('valores iguais classificam como confere', () => {
  const { resultados, ignorados } = cruzarReinfComDctf({
    reinf: [{ cnpj: CNPJ_A, competencia: '2026-03', retencoes: [{ codigo: '5952', valor: 1000.1 }] }],
    dctfs: [{ cnpj: CNPJ_A, competencia: '2026-03', debitos: [{ codigo: '5952-01', valor: 1000.1 }] }],
    opcoes: { codigosRetencaoDctf: ['5952-01'] },
  });
  assert.equal(ignorados.length, 0);
  assert.equal(resultados.length, 1);
  assert.equal(resultados[0].classificacao, CLASSIFICACAO.CONFERE);
  assert.equal(resultados[0].diferenca, 0);
});

test('diferença de exatamente R$ 0,01 ainda confere (tolerância)', () => {
  const { resultados } = cruzarReinfComDctf({
    reinf: [{ cnpj: CNPJ_A, competencia: '2026-03', retencoes: [{ codigo: '5952', valor: 500.0 }] }],
    dctfs: [{ cnpj: CNPJ_A, competencia: '2026-03', debitos: [{ codigo: '5952-01', valor: 500.01 }] }],
  });
  assert.equal(resultados[0].classificacao, CLASSIFICACAO.CONFERE);
});

test('diferença acima de R$ 0,01 classifica dctf_maior e reinf_maior', () => {
  const { resultados } = cruzarReinfComDctf({
    reinf: [
      { cnpj: CNPJ_A, competencia: '2026-03', retencoes: [{ codigo: '5952', valor: 100 }] },
      { cnpj: CNPJ_B, competencia: '2026-03', retencoes: [{ codigo: '5952', valor: 200 }] },
    ],
    dctfs: [
      { cnpj: CNPJ_A, competencia: '2026-03', debitos: [{ codigo: '5952-01', valor: 100.02 }] },
      { cnpj: CNPJ_B, competencia: '2026-03', debitos: [{ codigo: '5952-01', valor: 199.98 }] },
    ],
  });
  const a = uma(resultados, CNPJ_A, '2026-03');
  const b = uma(resultados, CNPJ_B, '2026-03');
  assert.equal(a.classificacao, CLASSIFICACAO.DCTF_MAIOR);
  assert.equal(a.diferenca, 0.02);
  assert.equal(b.classificacao, CLASSIFICACAO.REINF_MAIOR);
  assert.equal(b.diferenca, -0.02);
});

test('sem DCTF no mês classifica sem_dctf; sem Reinf classifica sem_reinf', () => {
  const { resultados } = cruzarReinfComDctf({
    reinf: [{ cnpj: CNPJ_A, competencia: '2026-04', retencoes: [{ codigo: '5952', valor: 80 }] }],
    dctfs: [{ cnpj: CNPJ_B, competencia: '2026-04', debitos: [{ codigo: '5952-01', valor: 50 }] }],
  });
  const a = uma(resultados, CNPJ_A, '2026-04');
  const b = uma(resultados, CNPJ_B, '2026-04');
  assert.equal(a.classificacao, CLASSIFICACAO.SEM_DCTF);
  assert.equal(a.valorDctf, 0);
  assert.equal(b.classificacao, CLASSIFICACAO.SEM_REINF);
  assert.equal(b.valorReinf, 0);
});

test('competências diferentes do mesmo CNPJ não se misturam', () => {
  const { resultados } = cruzarReinfComDctf({
    reinf: [{ cnpj: CNPJ_A, competencia: '2026-01', retencoes: [{ codigo: '5952', valor: 10 }] }],
    dctfs: [{ cnpj: CNPJ_A, competencia: '2026-02', debitos: [{ codigo: '5952-01', valor: 10 }] }],
  });
  assert.equal(uma(resultados, CNPJ_A, '2026-01').classificacao, CLASSIFICACAO.SEM_DCTF);
  assert.equal(uma(resultados, CNPJ_A, '2026-02').classificacao, CLASSIFICACAO.SEM_REINF);
});

test('CNPJ com pontuação é normalizado e várias linhas são somadas', () => {
  const { resultados } = cruzarReinfComDctf({
    reinf: [{ cnpj: '11.222.333/0001-81', competencia: '2026-05', retencoes: [{ codigo: '5952', valor: 0.1 }, { codigo: '5952', valor: 0.2 }] }],
    dctfs: [{ cnpj: CNPJ_A, competencia: '2026-05', debitos: [{ codigo: '5952-01', valor: 0.3 }] }],
  });
  assert.equal(resultados.length, 1);
  assert.equal(resultados[0].classificacao, CLASSIFICACAO.CONFERE);
});

test('filtro de códigos da DCTFWeb: só os de retenção entram na soma', () => {
  const { resultados } = cruzarReinfComDctf({
    reinf: [{ cnpj: CNPJ_A, competencia: '2026-06', retencoes: [{ codigo: '5952', valor: 300 }] }],
    dctfs: [{ cnpj: CNPJ_A, competencia: '2026-06', debitos: [
      { codigo: '5952-01', valor: 300 },
      { codigo: '1708-01', valor: 999 },
    ] }],
    opcoes: { codigosRetencaoDctf: ['5952-01'] },
  });
  assert.equal(resultados[0].classificacao, CLASSIFICACAO.CONFERE);
  assert.equal(resultados[0].valorDctf, 300);
});

test('mês com DCTFWeb mas sem código de retenção conta como sem_dctf', () => {
  const { resultados } = cruzarReinfComDctf({
    reinf: [{ cnpj: CNPJ_A, competencia: '2026-07', retencoes: [{ codigo: '5952', valor: 40 }] }],
    dctfs: [{ cnpj: CNPJ_A, competencia: '2026-07', debitos: [{ codigo: '1708-01', valor: 40 }] }],
    opcoes: { codigosRetencaoDctf: ['5952-01'] },
  });
  assert.equal(resultados[0].classificacao, CLASSIFICACAO.SEM_DCTF);
});

test('entradas inválidas vão para ignorados sem derrubar o cruzamento', () => {
  const { resultados, ignorados } = cruzarReinfComDctf({
    reinf: [
      { cnpj: 'abc', competencia: '2026-03', retencoes: [{ codigo: '5952', valor: 1 }] },
      { cnpj: CNPJ_A, competencia: '03/2026', retencoes: [] },
      { cnpj: CNPJ_A, competencia: '2026-03', retencoes: [{ codigo: '5952', valor: 'x' }] },
    ],
    dctfs: [{ cnpj: CNPJ_A, competencia: '2026-03', debitos: [{ codigo: '5952-01', valor: 1 }] }],
  });
  assert.equal(ignorados.length, 3);
  assert.equal(uma(resultados, CNPJ_A, '2026-03').classificacao, CLASSIFICACAO.SEM_REINF);
});

test('listas vazias ou ausentes retornam resultado vazio', () => {
  assert.deepEqual(cruzarReinfComDctf({}), { resultados: [], ignorados: [] });
  assert.deepEqual(cruzarReinfComDctf({ reinf: [], dctfs: [] }).resultados, []);
});
