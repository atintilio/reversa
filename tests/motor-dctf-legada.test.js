'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../motor-dctf-legada');

function r12(cnpj, comp, grupo, codigo, periodicidade, centavos) {
  return 'R12' + cnpj + comp + '0' + '0'.repeat(8) + grupo + codigo + periodicidade + comp + '00' + '0'.repeat(22) + String(centavos).padStart(14, '0') + '3' + '0'.repeat(33);
}

test('lê R12 M/T em centavos, elimina conteúdo duplicado e prefere retificadora', () => {
  const cnpj = '12345678000199';
  const original = r12(cnpj, '202205', '06', '810902', 'M', 12345);
  const retif = ['R10 declared debit', 'R11 declared payment', r12(cnpj, '202205', '06', '810902', 'M', 23456), r12(cnpj, '202205', '07', '217201', 'M', 67890)].join('\n');
  const r = M.consolidar([
    { nome: 'DCTFM36-202205-ORIGI.dec', texto: original },
    { nome: 'DCTFM36-202205-RETIF.dec', texto: retif },
    { nome: 'DCTFM36-202205-RETIF.dec', texto: retif }
  ]);
  assert.equal(r.lancamentos.length, 2);
  assert.deepEqual(r.lancamentos.map(x => [x.cnpj, x.grupoTributo, x.codigoReceita, x.competencia, x.periodoApuracao, x.valorCompensadoCentavos, x.periodicidade]), [
    [cnpj, '06', '810902', '2022-05', '202205', 23456, 'M'], [cnpj, '07', '217201', '2022-05', '202205', 67890, 'M']
  ]);
  assert.match(r.lancamentos[0].arquivo, /RETIF/);
  assert.deepEqual(r.tiposRegistro, { R10: 1, R11: 1, R12: 3 });
  assert.equal(r.avisos.length, 0);
});
