const test = require('node:test');
const assert = require('node:assert/strict');
const { cruzarEcdComEcf, CAMPOS_COMPARADOS, NAO_COMPARADOS } = require('../lib/domain/cruz-ecd-ecf');
const MotorEcd = require('../motor-ecd');
const MotorEcf = require('../motor-ecf');

// Arquivos sintéticos. Posições conforme os motores: ECD 0000 (REG=1, LECD=2, DT_INI=3, DT_FIN=4, NOME=5, CNPJ=6);
// ECF 0000 (CNPJ=4, NOME=5, DT_INI=10, DT_FIN=11, NOME_ESC=2).
function ecdTexto({ cnpj = '99303403000177', nome = 'Teste S.A.', ini = '01012025', fin = '31122025' } = {}) {
  return `|0000|LECD|${ini}|${fin}|${nome}|${cnpj}|SP|\n|9999|1|\n`;
}
function ecfTexto({ cnpj = '99303403000177', nome = 'Teste S.A.', ini = '20250101', fin = '20251231' } = {}) {
  return `|0000|LECF|0011|${cnpj}|${nome}|0|0|||${ini}|${fin}|N||0||\n|9999|1|\n`;
}
const lerEcd = (o) => MotorEcd.lerEcd(ecdTexto(o), 'ecd.txt');
const lerEcf = (o) => MotorEcf.lerEcf(ecfTexto(o), 'ecf.txt');

test('arquivos sintéticos conhecidos: ECD e ECF do mesmo CNPJ e ano conferem', () => {
  const r = cruzarEcdComEcf({ ecd: lerEcd(), ecf: lerEcf() });
  assert.equal(r.classificacao, 'confere');
  assert.deepEqual(r.divergencias, []);
  assert.deepEqual(r.camposComparados, ['cnpj', 'empresa', 'ano_calendario', 'periodo_inicio', 'periodo_fim']);
});

test('CNPJ com pontuação diferente ainda confere (comparado só com dígitos)', () => {
  const ecd = { cnpj: '99.303.403/0001-77', empresa: 'Teste S.A.', ini: '2025-01-01', fin: '2025-12-31' };
  const ecf = { cnpj: '99303403000177', empresa: 'Teste S.A.', ano: 2025, dtIni: '2025-01-01', dtFin: '2025-12-31' };
  assert.equal(cruzarEcdComEcf({ ecd, ecf }).classificacao, 'confere');
});

test('empresa com caixa e espaços diferentes confere', () => {
  const ecd = lerEcd({ nome: 'teste   s.a.' });
  const ecf = lerEcf({ nome: 'Teste S.A.' });
  assert.equal(cruzarEcdComEcf({ ecd, ecf }).classificacao, 'confere');
});

test('CNPJ diferente é divergente', () => {
  const r = cruzarEcdComEcf({ ecd: lerEcd({ cnpj: '11222333000181' }), ecf: lerEcf() });
  assert.equal(r.classificacao, 'divergente');
  assert.deepEqual(r.divergencias.map((d) => d.campo), ['cnpj']);
});

test('ano-calendário diferente entre ECD e ECF é divergente', () => {
  const ecd = lerEcd({ ini: '01012024', fin: '31122024' });
  const r = cruzarEcdComEcf({ ecd, ecf: lerEcf() });
  assert.equal(r.classificacao, 'divergente');
  const campos = r.divergencias.map((d) => d.campo);
  assert.ok(campos.includes('ano_calendario'));
  assert.ok(campos.includes('periodo_inicio'));
  assert.ok(campos.includes('periodo_fim'));
});

test('nome da empresa diferente é divergente', () => {
  const r = cruzarEcdComEcf({ ecd: lerEcd({ nome: 'Outra Ltda' }), ecf: lerEcf() });
  assert.equal(r.classificacao, 'divergente');
  assert.equal(r.divergencias[0].campo, 'empresa');
});

test('campo ausente em um dos lados é divergente com motivo', () => {
  const ecd = lerEcd();
  const ecf = { ...lerEcf(), cnpj: '' };
  const r = cruzarEcdComEcf({ ecd, ecf });
  assert.equal(r.classificacao, 'divergente');
  const d = r.divergencias.find((x) => x.campo === 'cnpj');
  assert.equal(d.motivo, 'ausente na ECF');
});

test('campo ausente nos dois lados é divergente com motivo de ausência dupla', () => {
  const ecd = { ...lerEcd(), cnpj: '' };
  const ecf = { ...lerEcf(), cnpj: '' };
  const r = cruzarEcdComEcf({ ecd, ecf });
  assert.equal(r.divergencias.find((x) => x.campo === 'cnpj').motivo, 'ausente nos dois arquivos');
});

test('sem ECD ou sem ECF é classificado como sem_ecd e sem_ecf', () => {
  assert.equal(cruzarEcdComEcf({ ecd: null, ecf: lerEcf() }).classificacao, 'sem_ecd');
  assert.equal(cruzarEcdComEcf({ ecd: lerEcd(), ecf: undefined }).classificacao, 'sem_ecf');
  assert.equal(cruzarEcdComEcf({}).classificacao, 'sem_ecd');
});

test('lista de campos não comparados traz saldos da ECD e resultado da ECF', () => {
  const r = cruzarEcdComEcf({ ecd: lerEcd(), ecf: lerEcf() });
  const textos = r.naoComparados.map((x) => x.campo).join(' | ');
  assert.match(textos, /saldos \(I155\)/);
  assert.match(textos, /resultado \(M300/);
  assert.equal(r.naoComparados.length, NAO_COMPARADOS.length);
  assert.ok(r.naoComparados.every((x) => x.lado === 'ecd' || x.lado === 'ecf'));
});

test('campos comparados exportados coincidem com os lidos pelos dois motores', () => {
  assert.deepEqual(CAMPOS_COMPARADOS, ['cnpj', 'empresa', 'ano_calendario', 'periodo_inicio', 'periodo_fim']);
});
