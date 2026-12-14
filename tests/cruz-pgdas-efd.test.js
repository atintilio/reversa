const test = require('node:test');
const assert = require('node:assert/strict');
const { cruzarPgdasComEfd, STATUS } = require('../lib/domain/cruz-pgdas-efd.js');
const MP = require('../motor-pgdas.js');
const MC = require('../motor-creditos.js');

// Dados sintéticos. CNPJ fictício 12.345.678/0001-90.
const CNPJ = '12345678000190';
const CNPJ2 = '98765432000110';

const L = (...c) => '|' + c.join('|') + '|';

// EFD-Contribuições mínima: 0000 (leiaute oficial) + M210 com VL_REC_BRT no campo 2.
function efdTexto({ cnpj = CNPJ, ini = '01082024', fin = '31082024', rec = '50.000,00', retificadora = false, semM210 = false } = {}) {
  const linhas = [
    L('0000', '006', retificadora ? '1' : '0', '', '', ini, fin, 'EMPRESA SINTETICA LTDA', cnpj, 'SP', '3550308'),
  ];
  if (!semM210) {
    linhas.push(L('M210', '01', rec, rec, '0,00', '0,00', rec, '1,6500', '', '', '', '', '', '', '0,00'));
  }
  linhas.push(L('9999', String(linhas.length + 1)));
  return linhas.join('\r\n');
}

function efd(opcoes) {
  return MC.lerEfdContribuicoes(efdTexto(opcoes), 'efd-sintetica.txt');
}

// Registro PGDAS no formato consolidado do motor-pgdas.consolidar (atividades em reais).
function pgdas({ cnpj = CNPJ, competencia = '2024-08', receitas = [50000], erros = [], arquivo = 'pgdas-sintetico.pdf', retificadora = false } = {}) {
  return {
    arquivo, cnpj, competencia, retificadora, erros, avisos: [],
    atividades: receitas.map((r, i) => ({ descricao: 'Revenda de mercadorias ' + i, receita: r })),
  };
}

test('receita igual nos dois lados classifica como confere', () => {
  const [linha] = cruzarPgdasComEfd({ pgdas: [pgdas({ receitas: [50000] })], efd: [efd({ rec: '50.000,00' })] });
  assert.equal(linha.status, STATUS.CONFERE);
  assert.equal(linha.cnpj, CNPJ);
  assert.equal(linha.competencia, '2024-08');
  assert.equal(linha.receitaPgdas, 50000);
  assert.equal(linha.receitaEfd, 50000);
  assert.equal(linha.diferenca, 0);
});

test('diferença de exatamente R$ 0,01 ainda confere', () => {
  const [linha] = cruzarPgdasComEfd({ pgdas: [pgdas({ receitas: [50000.01] })], efd: [efd({ rec: '50.000,00' })] });
  assert.equal(linha.status, STATUS.CONFERE);
  assert.equal(linha.diferenca, 0.01);
});

test('diferença acima de R$ 0,01 é divergente com o PGDAS a maior', () => {
  const [linha] = cruzarPgdasComEfd({ pgdas: [pgdas({ receitas: [50000.02] })], efd: [efd({ rec: '50.000,00' })] });
  assert.equal(linha.status, STATUS.DIVERGENTE_A_MAIOR_PGDAS);
  assert.equal(linha.diferenca, 0.02);
});

test('EFD com receita maior que o PGDAS é divergente a maior na EFD', () => {
  const [linha] = cruzarPgdasComEfd({ pgdas: [pgdas({ receitas: [40000] })], efd: [efd({ rec: '50.000,00' })] });
  assert.equal(linha.status, STATUS.DIVERGENTE_A_MAIOR_EFD);
  assert.equal(linha.diferenca, -10000);
});

test('soma as atividades do PGDAS antes de comparar', () => {
  const [linha] = cruzarPgdasComEfd({ pgdas: [pgdas({ receitas: [30000, 20000.5] })], efd: [efd({ rec: '50.000,50' })] });
  assert.equal(linha.receitaPgdas, 50000.5);
  assert.equal(linha.status, STATUS.CONFERE);
});

test('sem PGDAS para uma EFD vira sem_pgdas', () => {
  const [linha] = cruzarPgdasComEfd({ pgdas: [], efd: [efd()] });
  assert.equal(linha.status, STATUS.SEM_PGDAS);
  assert.equal(linha.receitaPgdas, null);
  assert.equal(linha.receitaEfd, 50000);
});

test('sem EFD para um PGDAS vira sem_efd', () => {
  const [linha] = cruzarPgdasComEfd({ pgdas: [pgdas()], efd: [] });
  assert.equal(linha.status, STATUS.SEM_EFD);
  assert.equal(linha.receitaPgdas, 50000);
  assert.equal(linha.receitaEfd, null);
});

test('EFD sem registro M210/M610 não tem receita utilizável e vira sem_efd com motivo', () => {
  const [linha] = cruzarPgdasComEfd({ pgdas: [pgdas()], efd: [efd({ semM210: true })] });
  assert.equal(linha.status, STATUS.SEM_EFD);
  assert.match(linha.motivo, /M210\/M610/);
});

test('PGDAS com erro de leitura não é usado e vira sem_pgdas com motivo', () => {
  const [linha] = cruzarPgdasComEfd({ pgdas: [pgdas({ erros: ['CNPJ não encontrado.'] })], efd: [efd()] });
  assert.equal(linha.status, STATUS.SEM_PGDAS);
  assert.equal(linha.motivo, 'PGDAS com erro de leitura');
});

test('uma linha por CNPJ e competência, ordenadas, com chaves de um lado só incluídas', () => {
  const linhas = cruzarPgdasComEfd({
    pgdas: [pgdas({ cnpj: CNPJ2, competencia: '2024-09' }), pgdas({ competencia: '2024-08' })],
    efd: [efd(), efd({ cnpj: CNPJ2, ini: '01092024', fin: '30092024', rec: '10.000,00' }), efd({ ini: '01092024', fin: '30092024', rec: '1,00' })],
  });
  assert.deepEqual(linhas.map((l) => [l.cnpj, l.competencia, l.status]), [
    [CNPJ, '2024-08', STATUS.CONFERE],
    [CNPJ, '2024-09', STATUS.SEM_PGDAS],
    [CNPJ2, '2024-09', STATUS.DIVERGENTE_A_MAIOR_PGDAS],
  ]);
});

test('com duas EFD para a mesma competência, prefere a retificadora única e avisa', () => {
  const original = efd({ rec: '40.000,00' });
  const retificadora = efd({ rec: '50.000,00', retificadora: true });
  const [linha] = cruzarPgdasComEfd({ pgdas: [pgdas()], efd: [original, retificadora] });
  assert.equal(linha.receitaEfd, 50000);
  assert.equal(linha.status, STATUS.CONFERE);
  assert.ok(linha.avisos.some((a) => /retificadora/.test(a)));
});

test('linha com PGDAS vindo de atividades traz aviso de cobertura parcial', () => {
  const [linha] = cruzarPgdasComEfd({ pgdas: [pgdas()], efd: [efd()] });
  assert.equal(linha.fontePgdas, 'atividades');
  assert.equal(linha.fonteEfd, 'M210');
  assert.ok(linha.avisos.some((a) => /somada das atividades/.test(a)));
});

test('entradas vazias ou ausentes devolvem lista vazia', () => {
  assert.deepEqual(cruzarPgdasComEfd({}), []);
  assert.deepEqual(cruzarPgdasComEfd({ pgdas: [], efd: [] }), []);
});

test('integração: PGDAS lido pelo motor-pgdas cruza com EFD lida pelo motor-creditos', () => {
  const texto = [
    'Programa Gerador do Documento de Arrecadação',
    'do Simples Nacional - Declaratório',
    'CNPJ Matriz: 12.345.678/0001-90',
    'Nome empresarial: EMPRESA SINTETICA LTDA',
    'Período de Apuração: 01/08/2024 a 31/08/2024',
    'Nº da Declaração: 000000000000001',
    '2.7) Informações da Declaração por Estabelecimento',
    'Revenda de mercadorias, exceto para o exterior - Sem substituição tributária/tributação',
    'monofásica/antecipação com encerramento de tributação',
    'Receita Bruta Informada: R$ 50.000,00',
    'IRPJ CSLL COFINS PIS/Pasep INSS/CPP ICMS IPI ISS Total',
    '0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00 0,00',
    'Totais do Estabelecimento',
  ].join('\n');
  const lido = MP.lerPdfTexto(texto, 'pgdas-sintetico.pdf');
  assert.deepEqual(lido.erros, []);
  const consolidados = MP.consolidar([lido]);
  const [linha] = cruzarPgdasComEfd({ pgdas: consolidados, efd: [efd({ rec: '50.000,00' })] });
  assert.equal(linha.cnpj, CNPJ);
  assert.equal(linha.competencia, '2024-08');
  assert.equal(linha.receitaPgdas, 50000);
  assert.equal(linha.status, STATUS.CONFERE);
});
