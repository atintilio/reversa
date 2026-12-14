const test = require('node:test');
const assert = require('node:assert/strict');
const MotorDarf = require('../motor-darf.js');
const MotorEcf = require('../motor-ecf.js');
const { cruzarDarfComEcf, trimestreCivil, situacaoDe } = require('../lib/domain/cruz-darf-ecf.js');

// ---- dados sintéticos -------------------------------------------------------------------------
const CNPJ_A = '11222333000181';
const CNPJ_B = '44555666000177';
const fmtCnpj = (c) => c.slice(0, 2) + '.' + c.slice(2, 5) + '.' + c.slice(5, 8) + '/' + c.slice(8, 12) + '-' + c.slice(12);
function reais(v) {
  const cents = Math.round(v * 100);
  const inteiro = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return 'R$ ' + inteiro + ',' + String(cents % 100).padStart(2, '0');
}

// Texto no layout de DARF (pdftotext -layout), marcado como sintético.
function darfTexto({ cnpj, trimestre, ano, codigo, principal }) {
  return [
    '  DOCUMENTO SINTÉTICO DE TESTE - DARF',
    '   01 NOME / TELEFONE', '   Empresa Sintética S.A. / (11) 0000-0000',
    '   02 PERÍODO DE APURAÇÃO', '   ' + trimestre + 'º TRIMESTRE/' + ano,
    '   03 NÚMERO DO CNPJ', '   ' + fmtCnpj(cnpj) + ' (CNPJ FICTÍCIO)',
    '   04 CÓDIGO DA RECEITA', '   ' + codigo,
    '   05 NÚMERO DE REFERÊNCIA', '   TESTE-' + ano + '-' + trimestre + '-' + codigo.replace('-', ''),
    '   06 DATA DE VENCIMENTO', '   30/04/' + (ano + 1),
    '   07 VALOR DO PRINCIPAL', '   ' + reais(principal),
    '   08 VALOR DA MULTA', '   R$ 0,00',
    '   09 VALOR DOS JUROS / ENCARGOS', '   R$ 0,00',
    '   10 VALOR TOTAL', '   ' + reais(principal)
  ].join('\n');
}
const darf = (o, nome) => MotorDarf.lerDarfTexto(darfTexto(o), nome);

// ECF no leiaute 12 com um bloco de trimestre por item de `trimestres`:
// { mes: 'T01'..'T04' (PER_APUR), fim: 'aaaammdd', resultado, irpj, csll, semM030 }
function ecfTexto({ cnpj, ano, trimestres }) {
  const L = [
    '|0000|LECF|0011|' + cnpj + '|Empresa Sintética S.A.|0|0|||' + ano + '0101|' + ano + '1231|N||0||'
  ];
  trimestres.forEach((t) => {
    if (!t.semM030) L.push('|M030|' + t.ini + '|' + t.fim + '|' + t.mes + '|');
    L.push('|M300|1|ATIVIDADE GERAL|R|||');
    L.push('|M300|2|Lucro Liquido Antes do IRPJ|L||' + t.resultado + ',00||');
  });
  trimestres.forEach((t) => {
    L.push('|N500|1|Valor da base de cálculo do IRPJ|' + t.resultado + ',00|');
  });
  trimestres.forEach((t) => {
    L.push('|N630|26|IMPOSTO DE RENDA A PAGAR|' + t.irpj + ',00|');
    L.push('|N670|21|CSLL A PAGAR|' + t.csll + ',00|');
  });
  return L.join('\r\n');
}

// Imposto que confere com a base: IRPJ 15% (sem adicional, base abaixo de R$ 60 mil/trimestre) e CSLL 9%.
// Para os testes usamos bases maiores e pagamentos exatos calculados pelo próprio motor.
function trimestreEcf(mes, fim, base, extra = {}) {
  const ini = { T01: '20250101', T02: '20250401', T03: '20250701', T04: '20251001' }[mes];
  return Object.assign({ mes, ini, fim, resultado: base, irpj: MotorEcf.irpj(base), csll: MotorEcf.csll(base) }, extra);
}
const ecfDe = (cnpj, ano, trimestres, nome) => MotorEcf.lerEcf(ecfTexto({ cnpj, ano, trimestres }), nome || 'ecf.txt');

const BASE = 2000000; // base de R$ 2.000.000 por trimestre; IRPJ e CSLL recalculados pelo próprio motor-ecf
const FIM = { T01: '20250331', T02: '20250630', T03: '20250930', T04: '20251231' };
const T1 = trimestreEcf('T01', FIM.T01, BASE);
const T2 = trimestreEcf('T02', FIM.T02, BASE);
const T3 = trimestreEcf('T03', FIM.T03, BASE);

function linha(r, cnpj, ano, trimestre) {
  return r.linhas.find((l) => l.cnpj === cnpj && l.ano === ano && l.trimestre === trimestre);
}

// ---- motor de cruzamento ----------------------------------------------------------------------

test('dados sintéticos: o ECF de teste lê IRPJ e CSLL declarados', () => {
  const e = ecfDe(CNPJ_A, 2025, [T1]);
  assert.equal(e.cnpj, CNPJ_A);
  assert.equal(e.trimestres[0].pagoIrpj, T1.irpj);
  assert.equal(e.trimestres[0].pagoCsll, T1.csll);
});

test('tudo confere: DARF igual ao declarado em 1T e 2T, IRPJ e CSLL', () => {
  const ecf = ecfDe(CNPJ_A, 2025, [T1, T2]);
  const darfs = [
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: T1.irpj }),
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '6012-01', principal: T1.csll }),
    darf({ cnpj: CNPJ_A, trimestre: 2, ano: 2025, codigo: '0220-01', principal: T2.irpj }),
    darf({ cnpj: CNPJ_A, trimestre: 2, ano: 2025, codigo: '6012-01', principal: T2.csll })
  ];
  const r = cruzarDarfComEcf({ darfs, ecf: [ecf] });
  assert.equal(r.linhas.length, 2);
  assert.ok(r.linhas.every((l) => l.situacao === 'confere'), JSON.stringify(r.linhas));
  const l1 = linha(r, CNPJ_A, 2025, 1);
  assert.equal(l1.declarado, r2(T1.irpj + T1.csll));
  assert.equal(l1.pago, r2(T1.irpj + T1.csll));
  assert.equal(l1.diferenca, 0);
  assert.equal(l1.darfs, 2);
  assert.deepEqual(r.resumo.porSituacao, { confere: 2, pago_a_menos: 0, pago_a_mais: 0, sem_darf: 0, darf_sem_ecf: 0 });
});

test('pago_a_menos: IRPJ pago a menos que o declarado na ECF (diferença positiva)', () => {
  const ecf = ecfDe(CNPJ_A, 2025, [T1]);
  const darfs = [
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: T1.irpj - 1000 }),
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '6012-01', principal: T1.csll })
  ];
  const l = linha(cruzarDarfComEcf({ darfs, ecf: [ecf] }), CNPJ_A, 2025, 1);
  assert.equal(l.situacao, 'pago_a_menos');
  assert.equal(l.diferencaIrpj, 1000);
  assert.equal(l.diferencaCsll, 0);
  assert.equal(l.diferenca, 1000);
});

test('pago_a_mais: CSLL pago a mais que o declarado na ECF (diferença negativa)', () => {
  const ecf = ecfDe(CNPJ_A, 2025, [T1]);
  const darfs = [
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: T1.irpj }),
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '6012-01', principal: T1.csll + 250 })
  ];
  const l = linha(cruzarDarfComEcf({ darfs, ecf: [ecf] }), CNPJ_A, 2025, 1);
  assert.equal(l.situacao, 'pago_a_mais');
  assert.equal(l.diferencaCsll, -250);
  assert.equal(l.diferenca, -250);
});

test('tolerância de R$ 0,01: diferença de 0,01 confere; 0,02 não', () => {
  const ecf = ecfDe(CNPJ_A, 2025, [T1]);
  const com = (dif) => linha(cruzarDarfComEcf({
    darfs: [
      darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: T1.irpj - dif }),
      darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '6012-01', principal: T1.csll })
    ], ecf: [ecf]
  }), CNPJ_A, 2025, 1);
  assert.equal(com(0.01).situacao, 'confere');
  assert.equal(com(0.02).situacao, 'pago_a_menos');
});

test('sem_darf: trimestre declarado na ECF sem nenhum DARF', () => {
  const ecf = ecfDe(CNPJ_A, 2025, [T1, T2]);
  const darfs = [darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: T1.irpj })];
  const r = cruzarDarfComEcf({ darfs, ecf: [ecf] });
  const l2 = linha(r, CNPJ_A, 2025, 2);
  assert.equal(l2.situacao, 'sem_darf');
  assert.equal(l2.declarado, r2(T2.irpj + T2.csll));
  assert.equal(l2.pago, 0);
  assert.ok(l2.avisos.some((a) => /sem DARF/.test(a)));
});

test('darf_sem_ecf: DARF de trimestre que a ECF não tem, e DARF de CNPJ sem ECF', () => {
  const ecf = ecfDe(CNPJ_A, 2025, [T1]);
  const darfs = [
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: T1.irpj }),
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '6012-01', principal: T1.csll }),
    darf({ cnpj: CNPJ_A, trimestre: 4, ano: 2025, codigo: '6012-01', principal: 5000 }),
    darf({ cnpj: CNPJ_B, trimestre: 1, ano: 2025, codigo: '0220-01', principal: 7000 })
  ];
  const r = cruzarDarfComEcf({ darfs, ecf: [ecf] });
  assert.equal(linha(r, CNPJ_A, 2025, 4).situacao, 'darf_sem_ecf');
  assert.equal(linha(r, CNPJ_A, 2025, 4).csllPago, 5000);
  assert.equal(linha(r, CNPJ_B, 2025, 1).situacao, 'darf_sem_ecf');
  assert.equal(linha(r, CNPJ_B, 2025, 1).irpjPago, 7000);
  assert.equal(linha(r, CNPJ_A, 2025, 1).situacao, 'confere');
});

test('CNPJs diferentes no mesmo trimestre não se misturam', () => {
  // A paga o IRPJ do 1T integral; B deve pagar o seu, mas paga zero. Somados dariam confere.
  const ecfA = ecfDe(CNPJ_A, 2025, [T1]);
  const ecfB = ecfDe(CNPJ_B, 2025, [T1]);
  const darfs = [
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: T1.irpj }),
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '6012-01', principal: T1.csll }),
    darf({ cnpj: CNPJ_B, trimestre: 1, ano: 2025, codigo: '6012-01', principal: T1.csll })
  ];
  const r = cruzarDarfComEcf({ darfs, ecf: [ecfA, ecfB] });
  assert.equal(linha(r, CNPJ_A, 2025, 1).situacao, 'confere');
  const lb = linha(r, CNPJ_B, 2025, 1);
  assert.equal(lb.situacao, 'pago_a_menos');
  assert.equal(lb.diferencaIrpj, T1.irpj);
  assert.ok(!r.avisos.some((a) => /CNPJs diferentes entre os DARFs/.test(a)), 'não deve avisar CNPJs misturados');
});

test('trimestre civil vem do M030 (PER_APUR), não da ordem no arquivo', () => {
  // ECF de empresa que começa no 2º trimestre: o 1º bloco do arquivo é o 2T civil.
  const ecf = ecfDe(CNPJ_A, 2025, [T2, T3]);
  assert.equal(ecf.trimestres[0].n, 1);
  const darfs = [
    darf({ cnpj: CNPJ_A, trimestre: 2, ano: 2025, codigo: '0220-01', principal: T2.irpj }),
    darf({ cnpj: CNPJ_A, trimestre: 2, ano: 2025, codigo: '6012-01', principal: T2.csll }),
    darf({ cnpj: CNPJ_A, trimestre: 3, ano: 2025, codigo: '0220-01', principal: T3.irpj }),
    darf({ cnpj: CNPJ_A, trimestre: 3, ano: 2025, codigo: '6012-01', principal: T3.csll })
  ];
  const r = cruzarDarfComEcf({ darfs, ecf: [ecf] });
  assert.deepEqual(r.linhas.map((l) => [l.trimestre, l.situacao]), [[2, 'confere'], [3, 'confere']]);
});

test('trimestreCivil: M030 tem prioridade; sem M030 usa a ordem e marca a origem', () => {
  const t = { n: 1 };
  assert.deepEqual(trimestreCivil({ periodos: [{ cod: 'T03', fin: '20250930' }] }, t), { trimestre: 3, origem: 'M030' });
  assert.deepEqual(trimestreCivil({ periodos: [{ cod: '', fin: '20250630' }] }, t), { trimestre: 2, origem: 'M030' });
  assert.deepEqual(trimestreCivil({ periodos: [] }, t), { trimestre: 1, origem: 'ordem' });
});

test('situacaoDe: ECF sem DARF e DARF sem ECF', () => {
  assert.equal(situacaoDe(true, 0, 0, false), 'confere');
  assert.equal(situacaoDe(true, 100, 0, false), 'sem_darf');
  assert.equal(situacaoDe(false, 0, 100, true), 'darf_sem_ecf');
});

test('PIS e Cofins (6912/5856) não entram na conferência', () => {
  const ecf = ecfDe(CNPJ_A, 2025, [T1]);
  const pis = MotorDarf.lerDarfTexto(darfTexto({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '6912-01', principal: 999 }).replace('1º TRIMESTRE/2025', '03/2025'), 'pis.txt');
  const darfs = [
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: T1.irpj }),
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '6012-01', principal: T1.csll }),
    pis
  ];
  const r = cruzarDarfComEcf({ darfs, ecf: [ecf] });
  assert.equal(r.linhas.length, 1);
  assert.equal(linha(r, CNPJ_A, 2025, 1).situacao, 'confere');
});

test('DARF sem CNPJ e ECF sem CNPJ viram aviso e ficam de fora', () => {
  const ecf = ecfDe(CNPJ_A, 2025, [T1]);
  const semCnpj = MotorDarf.lerDarfTexto(darfTexto({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: 10 }).replace(/03 NÚMERO DO CNPJ[\s\S]*?04 CÓDIGO/, '04 CÓDIGO'), 'sem-cnpj.txt');
  const r = cruzarDarfComEcf({ darfs: [semCnpj], ecf: [ecf, ecfDe('', 2025, [T1], 'ecf-sem-cnpj.txt')] });
  assert.ok(r.avisos.some((a) => /DARF sem-cnpj.txt: sem CNPJ/.test(a)));
  assert.ok(r.avisos.some((a) => /ecf-sem-cnpj.txt: sem CNPJ/.test(a)));
  assert.equal(linha(r, CNPJ_A, 2025, 1).situacao, 'sem_darf');
});

test('mesma empresa e ano enviados duas vezes: vale o último, sem dobrar', () => {
  const original = ecfDe(CNPJ_A, 2025, [T1], 'original.txt');
  const retif = ecfDe(CNPJ_A, 2025, [T1], 'retificadora.txt');
  const darfs = [
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: T1.irpj }),
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '6012-01', principal: T1.csll })
  ];
  const r = cruzarDarfComEcf({ darfs, ecf: [original, retif] });
  assert.equal(r.linhas.length, 1);
  assert.equal(linha(r, CNPJ_A, 2025, 1).situacao, 'confere');
  assert.ok(r.avisos.some((a) => /mesma empresa e ano/.test(a)));
});

test('ECF sem M030: aviso de trimestre pela ordem do arquivo', () => {
  const sem = trimestreEcf('T01', FIM.T01, BASE, { semM030: true });
  const ecf = ecfDe(CNPJ_A, 2025, [sem]);
  const darfs = [
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: sem.irpj }),
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '6012-01', principal: sem.csll })
  ];
  const r = cruzarDarfComEcf({ darfs, ecf: [ecf] });
  assert.equal(linha(r, CNPJ_A, 2025, 1).situacao, 'confere');
  assert.ok(r.avisos.some((a) => /sem M030/.test(a)));
});

test('IRPJ e CSLL com diferenças de sinal opostas: aviso e situação pela líquida', () => {
  const ecf = ecfDe(CNPJ_A, 2025, [T1]);
  const darfs = [
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: T1.irpj + 500 }),
    darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '6012-01', principal: T1.csll - 300 })
  ];
  const l = linha(cruzarDarfComEcf({ darfs, ecf: [ecf] }), CNPJ_A, 2025, 1);
  assert.equal(l.diferencaIrpj, -500);
  assert.equal(l.diferencaCsll, 300);
  assert.equal(l.diferenca, -200);
  assert.equal(l.situacao, 'pago_a_mais');
  assert.ok(l.avisos.some((a) => /sinal oposto/.test(a)));
});

test('ECF anual (sem trimestres trimestrais) avisa e DARFs do ano aparecem como darf_sem_ecf', () => {
  const anual = MotorEcf.lerEcf([
    '|0000|LECF|0011|' + CNPJ_A + '|Empresa|0|0|||20250101|20251231|N||0||',
    '|M030|20250101|20251231|A00|',
    '|M300|1|ATIVIDADE GERAL|R|||',
    '|M300|2|Lucro Liquido Antes do IRPJ|L||2000000,00||'
  ].join('\r\n'), 'anual.txt');
  const darfs = [darf({ cnpj: CNPJ_A, trimestre: 1, ano: 2025, codigo: '0220-01', principal: 1000 })];
  const r = cruzarDarfComEcf({ darfs, ecf: [anual] });
  assert.equal(linha(r, CNPJ_A, 2025, 1).situacao, 'darf_sem_ecf');
  assert.ok(r.avisos.some((a) => /sem trimestre trimestral conferível/.test(a)));
});

test('entradas vazias não quebram', () => {
  const r = cruzarDarfComEcf({});
  assert.deepEqual(r.linhas, []);
  assert.deepEqual(r.resumo.porSituacao, { confere: 0, pago_a_menos: 0, pago_a_mais: 0, sem_darf: 0, darf_sem_ecf: 0 });
});

function r2(n) { return Math.round(n * 100) / 100; }
