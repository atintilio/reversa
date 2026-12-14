const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { linhasSimples } = require('../dti-oportunidades');

test('DTI inclui potencial documental PGDAS-D sem exigir confirmação do DAS para exibir o valor', () => {
  const linhas = linhasSimples([
    { cnpj: '12345678000199', competencia: '2024-03', pisMono: 10.12, cofinsMono: 45.67, pisCofinsMono: 55.79, arquivo: 'pgdas.pdf' },
    { cnpj: '12345678000199', competencia: '2021-01', pisMono: 4, cofinsMono: 5, pisCofinsMono: 9 }
  ]);
  assert.deepEqual(linhas.map(({ competencia, pis, cofins }) => ({ competencia, pis, cofins })), [
    { competencia: '2021-01', pis: 400, cofins: 500 },
    { competencia: '2024-03', pis: 1012, cofins: 4567 }
  ]);
});

test('DTI conserva valor mesmo com pagamento fora do prazo e identifica situação para DOCI', () => {
  const linhas = linhasSimples([
    { cnpj: '12345678000199', competencia: '2020-01', pisMono: 1, cofinsMono: 2, pisCofinsMono: 3 },
    { cnpj: '12345678000199', competencia: '2024-01', pisMono: 4, cofinsMono: 5, pisCofinsMono: 9 }
  ], [
    { cnpj: '12345678000199', competencia: '2020-01', dataPagamento: '2024-06-30', pagamentoNoPrazo: true },
    { cnpj: '12345678000199', competencia: '2024-01', dataPagamento: '2020-02-01', pagamentoNoPrazo: false }
  ]);
  assert.deepEqual(linhas.map((x) => [x.competencia, x.pagamentoNoPrazo]), [['2020-01', true], ['2024-01', false]]);
});

test('DTI mostra somente oportunidades calculadas e integra PGDAS-D sem teses pendentes de dimensionamento', () => {
  const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
  assert.match(html, /dadosCliente\(res, prev, sel, cli, opts\.pgdas/);
  assert.match(html, /PIS\/Cofins monofásicos — Simples Nacional/);
  assert.match(html, /Total bruto dos valores calculados/);
  assert.match(html, /var totalOutrosAt = res\.teses\.filter\(function \(t\) \{ return t\.aplicavel && motorFederal\(t\.id\)/);
  assert.match(html, /var potencialTeses = \(ecdFederal \? ecdFederal\.centavos : 0\) \+ \(motoresNetos \? motoresNetos\.atualizado : 0\) \+ totalOutrosAt \+ potencialSimples;/);
  const cliente = html.slice(html.indexOf('function dadosCliente'), html.indexOf('function gerar('));
  assert.match(cliente, /x\.aplicavel && x\.id !== 'ipiInsumos'/);
  assert.doesNotMatch(cliente, /!c\.possivelmentePrescrito/);
  assert.doesNotMatch(html, /res\.catalogo\.filter\(function \(c\) \{ return !c\.calculada; \}\)/);
});
