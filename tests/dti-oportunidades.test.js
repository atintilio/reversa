const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { linhasSimples } = require('../dti-oportunidades');

test('DTI inclui potencial documental PGDAS-D sem exigir confirmação do DAS para exibir o valor', () => {
  const linhas = linhasSimples([
    { cnpj: '12345678000199', competencia: '2024-03', pisMono: 10.12, cofinsMono: 45.67, pisCofinsMono: 55.79, arquivo: 'pgdas.pdf' },
    { cnpj: '12345678000199', competencia: '2021-01', pisMono: 4, cofinsMono: 5, pisCofinsMono: 9 }
  ], [], '2021-12');
  assert.deepEqual(linhas.map(({ competencia, pis, cofins }) => ({ competencia, pis, cofins })), [
    { competencia: '2024-03', pis: 1012, cofins: 4567 }
  ]);
});

test('PGDAS usa data real do pagamento quando existe e não inclui pagamento fora do prazo', () => {
  const linhas = linhasSimples([
    { cnpj: '12345678000199', competencia: '2020-01', pisMono: 1, cofinsMono: 2, pisCofinsMono: 3 },
    { cnpj: '12345678000199', competencia: '2024-01', pisMono: 4, cofinsMono: 5, pisCofinsMono: 9 }
  ], [
    { cnpj: '12345678000199', competencia: '2020-01', dataPagamento: '2024-06-30', pagamentoNoPrazo: true },
    { cnpj: '12345678000199', competencia: '2024-01', dataPagamento: '2020-02-01', pagamentoNoPrazo: false }
  ], '2021-12');
  assert.deepEqual(linhas.map((x) => x.competencia), ['2020-01']);
});

test('DTI mostra somente oportunidades calculadas e integra PGDAS-D sem teses pendentes de dimensionamento', () => {
  const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
  assert.match(html, /dadosCliente\(res, prev, sel, cli, opts\.pgdas/);
  assert.match(html, /PIS\/Cofins monofásicos — Simples Nacional/);
  assert.match(html, /Potencial identificado de PIS\/Cofins/);
  assert.doesNotMatch(html, /res\.catalogo\.filter\(function \(c\) \{ return !c\.calculada; \}\)/);
});
