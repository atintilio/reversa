const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { periodosPendencias, retificacoes } = require('../doci-governanca');

test('DOCI inclui a tabela de lacunas e oferece planilha como anexo separado', () => {
  const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
  assert.match(html, /Documentos faltantes por período identificado/);
  assert.match(html, /id="btn-retificacoes-xlsx"/);
  assert.match(html, /ANEXO-RETIFICACOES-/);
});

test('lista pendências documentais no período observado sem declarar ausência fora do conjunto', () => {
  const rows = periodosPendencias({ pgdas: [{ competencia: '2024-03' }], confronto: [], prevPeriodos: ['2024-03'], dctfweb: [], comprovantes: [] });
  assert.deepEqual(rows.map((r) => [r.periodo, r.documento]), [
    ['2024-03', 'Comprovante de pagamento do DAS'],
    ['2024-03', 'DARF/GPS pago ou comprovante de retenção'],
    ['2024-03', 'DCTFWeb e recibo']
  ]);
});

test('aponta lacunas mensais apenas dentro do intervalo de períodos recebido', () => {
  const rows = periodosPendencias({ efd: [{ meta: { competencia: '2024-01', cnpj: '123' } }, { meta: { competencia: '2024-03', cnpj: '123' } }] });
  assert.deepEqual(rows, [{ cnpj: '123', periodo: '2024-02', documento: 'EFD-Contribuições', motivo: 'Não localizado no conjunto processado; verificar a entrega no e-CAC' }]);
});

test('compara valores entre declaração original e retificadora e não inventa justificativa', () => {
  const rows = retificacoes({ pgdas: [
    { cnpj: '123', competencia: '2024-01', totalDas: 100, atividades: [{ pis: 2, cofins: 3 }], arquivo: 'original.pdf' },
    { cnpj: '123', competencia: '2024-01', retificadora: true, totalDas: 80, atividades: [{ pis: 1, cofins: 2 }], recibo: 'R2', arquivo: 'retificada.pdf' }
  ] });
  const das = rows.find((r) => r.campo === 'Total DAS declarado');
  assert.equal(das.valorOriginal, 10000);
  assert.equal(das.valorRetificador, 8000);
  assert.equal(das.diferenca, -2000);
  assert.equal(das.razao, 'Não informada nos documentos analisados');
});
