const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../motor-comprovantes.js');

test('recibo PGDAS-D é reconhecido e fica disponível para cruzamento', () => {
  const texto = `RECIBO DE ENTREGA DA APURAÇÃO NO PGDAS-D
Nome Empresarial CNPJ da Matriz
PERSONAL DESIGN PECAS AUTOMOTIVAS LTDA 05.875.580/0001-84
Período de
Apuração
01/2024
Total do
Débito
Exigível
R$ 449,84
Número do Recibo
01.07.26251.0192194-1`;
  const r = M.lerPdfTexto(texto, 'PGDASD-RECIBO.pdf');
  assert.equal(r.tipo, 'PGDAS-RECIBO');
  assert.equal(r.cnpj, '05875580000184');
  assert.equal(r.competencia, '2024-01');
  assert.equal(r.valorTotal, 449.84);
  assert.deepEqual(r.erros, []);
});

test('prazo de restituição do DAS conta da data de pagamento e exige comprovante dentro dos cinco anos', () => {
  assert.equal(M.noPrazo('2021-12-04', new Date('2026-12-04T12:00:00-03:00')), true);
  assert.equal(M.noPrazo('2021-12-03', new Date('2026-12-04T12:00:00-03:00')), false);
  assert.equal(M.noPrazo('2026-12-05', new Date('2026-12-04T12:00:00-03:00')), false);
  assert.equal(M.noPrazo(null, new Date('2026-12-04T12:00:00-03:00')), false);
  assert.equal(M.noPrazo('2021-02-29', new Date('2026-12-04T12:00:00-03:00')), false);
});

test('confronto PGDAS preserva a data do DAS pago e separa pagamento recente de antigo', () => {
  const pg = [{ cnpj: '12345678000199', competencia: '2021-11', pisCofinsMono: 100, pisMono: 30, cofinsMono: 70 }];
  const recibo = (dataPagamento) => ({ tipo: 'DAS', cnpj: '12345678000199', competencia: '2021-11', dataPagamento, erros: [] });
  // Janela móvel de 5 anos a partir da data de referência (14/12/2026): corte em 14/12/2021.
  const REF = new Date(2026, 11, 14);
  const recente = M.confrontar(pg, [recibo('2021-12-20')], REF)[0];
  const antigo = M.confrontar(pg, [recibo('2021-12-13')], REF)[0];
  const semCnpj = M.confrontar(pg, [{ ...recibo('2021-12-20'), cnpj: null }], REF)[0];
  assert.equal(recente.dataPagamento, '2021-12-20');
  assert.equal(recente.pagamentoNoPrazo, true);
  assert.equal(antigo.pagamentoNoPrazo, false);
  assert.equal(semCnpj.dasPago, false, 'comprovante sem CNPJ não prova o pagamento desta empresa');
});
