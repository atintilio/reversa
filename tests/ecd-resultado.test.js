const test = require('node:test');
const assert = require('node:assert/strict');
const { extrairResultadoEcd, resultadoDeDre } = require('../lib/domain/ecd-resultado');
const { cruzarEcdComEcf } = require('../lib/domain/cruz-ecd-ecf');
const MotorEcd = require('../motor-ecd');
const MotorEcf = require('../motor-ecf');

// Dados SINTÉTICOS. Posições do J150 conforme lib/sped/leiautes/ecd.json (campo n = posição n, REG = 1):
// 2 NU_ORDEM, 3 COD_AGL, 4 IND_COD_AGL, 5 NIVEL_AGL, 6 COD_AGL_SUP, 7 DESCR_COD_AGL,
// 8 VL_CTA_INI, 9 IND_DC_CTA_INI, 10 VL_CTA_FIN, 11 IND_DC_CTA_FIN, 12 IND_GRP_DRE, 13 NOTA_EXP_REF.
// Premissas P1 a P5 (ver lib/domain/ecd-resultado.js): descrição, sinal D/C e base do resultado não têm fonte no repo.
function j150(ordem, descricao, valorFin, dcFin) {
  return `|J150|${ordem}|3.13|A|1|3.1|${descricao}|0,00|C|${valorFin}|${dcFin}||`;
}
function ecdTexto(linhasJ150 = [], { cnpj = '99303403000177', nome = 'Teste S.A.' } = {}) {
  return ['|0000|LECD|01012025|31122025|' + nome + '|' + cnpj + '|SP||||||0|', ...linhasJ150, '|9999|1|'].join('\n');
}
function ecfTexto(valoresTrimestres, { cnpj = '99303403000177', nome = 'Teste S.A.' } = {}) {
  const linhas = [`|0000|LECF|0011|${cnpj}|${nome}|0|0|||20250101|20251231|N||0||`];
  valoresTrimestres.forEach((v) => {
    linhas.push('|M300|1|ATIVIDADE GERAL|R|||');
    if (v !== null) linhas.push(`|M300|2|LUCRO LIQUIDO ANTES DO IRPJ|L||${v}|`);
  });
  linhas.push('|9999|1|');
  return linhas.join('\n');
}
const lerEcd = (linhas, o) => MotorEcd.lerEcd(ecdTexto(linhas, o), 'ecd.txt');
const lerEcf = (valores, o) => MotorEcf.lerEcf(ecfTexto(valores, o), 'ecf.txt');

test('lucro: J150 de lucro do exercício com saldo credor (C) vira valor positivo', () => {
  const r = extrairResultadoEcd(ecdTexto([j150('10', 'LUCRO LIQUIDO DO EXERCICIO', '150000,50', 'C')]));
  assert.equal(r.existeJ150, true);
  assert.equal(r.resultado.valor, 150000.5);
  assert.equal(r.resultado.natureza, 'lucro');
  assert.equal(r.resultado.codAgl, '3.13');
  assert.equal(r.periodo.ini, '2025-01-01');
  assert.equal(r.periodo.fin, '2025-12-31');
  assert.ok(r.premissas.length >= 4, 'premissas P1 a P4 devem ser devolvidas');
});

test('prejuízo: saldo devedor (D) do exercício vira valor negativo', () => {
  const r = extrairResultadoEcd(ecdTexto([j150('10', 'PREJUIZO DO EXERCICIO', '20000,00', 'D')]));
  assert.equal(r.resultado.valor, -20000);
  assert.equal(r.resultado.natureza, 'prejuizo');
  assert.deepEqual(r.avisos, []);
});

test('ECD sem J150 gera aviso e não inventa resultado', () => {
  const r = extrairResultadoEcd(ecdTexto([]));
  assert.equal(r.existeJ150, false);
  assert.equal(r.resultado, null);
  assert.ok(r.avisos.some((a) => /sem registro J150/.test(a)));
});

test('J150 sem linha de lucro ou prejuízo identificável gera aviso', () => {
  const r = extrairResultadoEcd(ecdTexto([j150('10', 'RECEITA DE VENDAS', '900000,00', 'C')]));
  assert.equal(r.resultado, null);
  assert.ok(r.avisos.some((a) => /nenhuma linha de lucro ou prejuízo/.test(a)));
});

test('linha "antes do IRPJ" não é escolhida como resultado do exercício (P1)', () => {
  const r = extrairResultadoEcd(ecdTexto([
    j150('9', 'LUCRO ANTES DO IRPJ', '180000,00', 'C'),
    j150('10', 'LUCRO LIQUIDO DO EXERCICIO', '150000,00', 'C')
  ]));
  assert.equal(r.resultado.valor, 150000);
  assert.equal(r.resultado.descricao, 'LUCRO LIQUIDO DO EXERCICIO');
});

test('mais de uma linha candidata: usa a última e avisa (P1)', () => {
  const r = resultadoDeDre([
    { cod: 'A', descricao: 'LUCRO LIQUIDO DO EXERCICIO', vlFin: 10, dcFin: 'C' },
    { cod: 'B', descricao: 'PREJUIZO DO EXERCICIO', vlFin: 5, dcFin: 'D' }
  ]);
  assert.equal(r.resultado.codAgl, 'B');
  assert.equal(r.resultado.valor, -5);
  assert.ok(r.avisos.some((a) => /2 linhas/.test(a)));
});

test('indicador D/C ausente: valor sem sinal e aviso (P3)', () => {
  const r = resultadoDeDre([{ cod: 'X', descricao: 'LUCRO LIQUIDO DO EXERCICIO', vlFin: 300, dcFin: '' }]);
  assert.equal(r.resultado.valor, 300);
  assert.ok(r.avisos.some((a) => /sem indicador D\/C/.test(a)));
});

test('extrairResultadoEcd aceita array de linhas além de texto', () => {
  const linhas = ecdTexto([j150('10', 'LUCRO LIQUIDO DO EXERCICIO', '1,00', 'C')]).split('\n');
  assert.equal(extrairResultadoEcd(linhas).resultado.valor, 1);
});

test('cruzamento: resultado ECD x soma do M300 da ECF confere (soma de trimestres)', () => {
  const ecd = lerEcd([j150('10', 'LUCRO LIQUIDO DO EXERCICIO', '150000,50', 'C')]);
  const ecf = lerEcf(['100000,25', '50000,25']);
  const r = cruzarEcdComEcf({ ecd, ecf });
  assert.equal(r.resultado.classificacao, 'confere');
  assert.equal(r.resultado.ecd.valor, 150000.5);
  assert.equal(r.resultado.ecf.valor, 150000.5);
  assert.equal(r.resultado.diferenca, 0);
});

test('cruzamento: prejuízo ECD x ECF positiva é divergente, com diferença', () => {
  const ecd = lerEcd([j150('10', 'PREJUIZO DO EXERCICIO', '20000,00', 'D')]);
  const r = cruzarEcdComEcf({ ecd, ecf: lerEcf(['15000,00', '5000,00']) });
  assert.equal(r.resultado.classificacao, 'divergente');
  assert.equal(r.resultado.diferenca, -40000);
});

test('cruzamento: diferença de R$ 0,01 confere; R$ 0,02 diverge (tolerância)', () => {
  const ecd = lerEcd([j150('10', 'LUCRO LIQUIDO DO EXERCICIO', '100000,00', 'C')]);
  assert.equal(cruzarEcdComEcf({ ecd, ecf: lerEcf(['99999,99']) }).resultado.classificacao, 'confere');
  assert.equal(cruzarEcdComEcf({ ecd, ecf: lerEcf(['99999,98']) }).resultado.classificacao, 'divergente');
});

test('cruzamento: ECD sem J150 gera classificação sem_resultado_ecd com aviso; 0000 continua conferindo', () => {
  const ecd = lerEcd([]);
  const r = cruzarEcdComEcf({ ecd, ecf: lerEcf(['100,00']) });
  assert.equal(r.resultado.classificacao, 'sem_resultado_ecd');
  assert.ok(r.resultado.avisos.some((a) => /sem registro J150/.test(a)));
  assert.equal(r.classificacao, 'confere', 'a classificação do 0000 não muda por causa do resultado');
});

test('cruzamento: ECF sem linha de resultado gera sem_resultado_ecf', () => {
  const ecd = lerEcd([j150('10', 'LUCRO LIQUIDO DO EXERCICIO', '100,00', 'C')]);
  assert.equal(cruzarEcdComEcf({ ecd, ecf: lerEcf([null, null]) }).resultado.classificacao, 'sem_resultado_ecf');
});

test('cruzamento: trimestre sem resultado na ECF gera incompleto com soma parcial', () => {
  const ecd = lerEcd([j150('10', 'LUCRO LIQUIDO DO EXERCICIO', '100,00', 'C')]);
  const r = cruzarEcdComEcf({ ecd, ecf: lerEcf(['100,00', null]) });
  assert.equal(r.resultado.classificacao, 'incompleto');
  assert.equal(r.resultado.ecf.faltantes, 1);
  assert.ok(r.resultado.avisos.some((a) => /soma parcial/.test(a)));
});

test('cruzamento: campos do 0000 e resultado não se misturam (divergência de CNPJ não altera resultado)', () => {
  const ecd = lerEcd([j150('10', 'LUCRO LIQUIDO DO EXERCICIO', '100,00', 'C')], { cnpj: '11222333000181' });
  const r = cruzarEcdComEcf({ ecd, ecf: lerEcf(['100,00']) });
  assert.equal(r.classificacao, 'divergente');
  assert.equal(r.resultado.classificacao, 'confere');
});
