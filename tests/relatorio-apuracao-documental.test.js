const assert = require('node:assert/strict');
const test = require('node:test');

const { aplicarApuracaoDocumental } = require('../lib/relatorio');

test('DTI incorpora no potencial a apuração do motor que possui indício documental', () => {
  const grupos = [{ id: 'fiscal', teses: [{ id: 'T001', nome: 'Tema 69' }, { id: 'T046', nome: 'Monofásico' }] }];
  const motor = [
    { teseId: 'tema69', noPrazo: 1250.35, evidenciaDocumental: true },
    { teseId: 'monofasico', noPrazo: 800, evidenciaDocumental: false },
    { teseId: 'sem-mapeamento', noPrazo: 70, evidenciaDocumental: true }
  ];

  const r = aplicarApuracaoDocumental(grupos, motor);
  assert.equal(r.grupos[0].teses[0].valor, 1250.35);
  assert.equal(r.grupos[0].teses[1].valor, undefined);
  assert.deepEqual(r.motorSemVinculo.map((x) => x.teseId), ['sem-mapeamento']);
});
