// Motor de créditos: A100 (NFS-e) e itens A170 com campos oficiais. Arquivo sintético, sem dados reais.
// Confere tema 118 (exclusão do ISS), retenções (VL_PIS_RET/VL_COFINS_RET), serviços essenciais (CST 50-66) e IRRF estimado.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../motor-creditos');

const L = (...c) => '|' + c.join('|') + '|';
const TXT = [
  L('0000', '006', '0', '', '01012025', '31012025', 'EMPRESA SINTETICA LTDA', '12345678000190', 'SC', '4205407', '', '', '0'),
  L('0110', '1', '1', '1', '1'),
  L('A010', '12345678000190'),
  // A: tomado (IND_OPER 0), ISS 1000,00, base 9000,00; retenções PIS 165,00 e COFINS 760,00
  L('A100', '0', '1', 'F001', '00', '1', '', '100', '', '05012025', '05012025', '10000,00', '0', '0,00', '10000,00', '165,00', '10000,00', '760,00', '165,00', '760,00', '1000,00'),
  L('A170', '1', 'SERV1', '', '10000,00', '0,00', '', '0', '01', '9000,00', '1,65', '148,50', '01', '9000,00', '7,60', '684,00'),
  // B: prestado (IND_OPER 1): não entra em IRRF nem em retenção
  L('A100', '1', '0', 'C001', '00', '1', '', '200', '', '06012025', '06012025', '5000,00', '0', '0,00', '5000,00', '82,50', '5000,00', '380,00', '0,00', '0,00', '0,00'),
  // C: tomado, retenções PIS 33,00 e COFINS 152,00; item sem crédito (CST 70)
  L('A100', '0', '1', 'F002', '00', '1', '', '300', '', '07012025', '07012025', '2000,00', '0', '0,00', '2000,00', '33,00', '2000,00', '152,00', '33,00', '152,00', '0,00'),
  L('A170', '1', 'SERV2', '', '2000,00', '0,00', '', '0', '70', '0,00', '0,00', '0,00', '70', '0,00', '0,00', '0,00'),
  // D: tomado, sem ISS; item com crédito (CST 50)
  L('A100', '0', '1', 'F003', '00', '1', '', '400', '', '08012025', '08012025', '3000,00', '0', '0,00', '3000,00', '0,00', '3000,00', '0,00', '0,00', '0,00', '0,00'),
  L('A170', '1', 'SERV3', '', '3000,00', '0,00', '', '0', '50', '3000,00', '1,65', '49,50', '50', '3000,00', '7,60', '228,00'),
  L('9999', '1')
].join('\r\n') + '\r\n';

function rodar() {
  const l = M.lerEfdContribuicoes(TXT, 'sintetico.txt');
  const r = M.apurar([l], { hoje: new Date('2025-02-10T12:00:00-03:00') });
  const tese = (id) => r.teses.find((t) => t.id === id);
  return { l, r, tese };
}

test('A100: campos oficiais lidos (ISS, retenções, indicador de operação, itens A170)', () => {
  const { l } = rodar();
  assert.deepEqual(l.erros, []);
  const a = l.a100.find((x) => x.numDoc === '100');
  assert.equal(a.vlIss, 100000);       // 1000,00
  assert.equal(a.vlPisRet, 16500);     // 165,00
  assert.equal(a.vlCofinsRet, 76000);  // 760,00
  assert.equal(a.indOper, '0');
  assert.equal(a.itens.length, 1);
  assert.equal(a.itens[0].cstPis, '01');
  assert.equal(a.itens[0].aliqPis, 1.65);
});

test('Tema 118: exclusão do ISS = min(ISS, base) x alíquota do documento (PIS 16,50 e COFINS 76,00)', () => {
  const { tese } = rodar();
  const t = tese('tema118');
  assert.equal(t.total.pis, 1650);
  assert.equal(t.total.cofins, 7600);
  assert.match(t.detalhes[0].fonte, /linha 4/);
});

test('Retenções: lançadas pelos campos VL_PIS_RET e VL_COFINS_RET, não pelo total do documento', () => {
  const { tese } = rodar();
  const t = tese('retencoesFederais');
  assert.equal(t.total.pis, 16500 + 3300);
  assert.equal(t.total.cofins, 76000 + 15200);
  assert.equal(t.detalhes.length, 2);
});

test('Serviços essenciais: crédito só dos itens A170 com CST de crédito (50 a 66)', () => {
  const { tese } = rodar();
  const t = tese('servicosEssenciais');
  assert.equal(t.total.pis, 4950);     // 3000,00 x 1,65%
  assert.equal(t.total.cofins, 22800); // 3000,00 x 7,60%
});

test('IRRF: estimativa separada, só tomadores, fora dos lançamentos de PIS/COFINS', () => {
  const { l, tese } = rodar();
  assert.equal(tese('retencaoIrAdm').total.pis, 0);
  assert.equal(l.irrfEstimativa.base, 1500000);  // 10000 + 2000 + 3000
  assert.equal(l.irrfEstimativa.valor, 22500);   // 1,5% (premissa a validar)
  assert.deepEqual(l.irrfEstimativa.linhas, [4, 7, 9]);
  const t = tese('retencaoIrAdm');
  assert.equal(t.aplicavel, true);
  assert.equal(t.estimativa, true);
  assert.equal(t.total.irrf, 22500);
  assert.equal(t.totalNoPrazo.irrf, 22500);
});
