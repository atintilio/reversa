const test = require('node:test');
const assert = require('node:assert/strict');
const DOCI = require('../lib/doci-fontes');

test('DOCI exige fontes conforme regime, competência e esfera', () => {
  assert.deepEqual(DOCI.fontes({ regimePeriodo: 'Simples Nacional', tese: 'Monofásico' }), ['pgdas', 'das', 'nfe_saida']);
  assert.deepEqual(DOCI.fontes({ regimePeriodo: 'Lucro Presumido', competencia: '2024-12' }), ['efd_contribuicoes', 'dctf', 'darf', 'nfe']);
  assert.deepEqual(DOCI.fontes({ regimePeriodo: 'Lucro Presumido', competencia: '2025-01', tese: 'Monofásico' }), ['efd_contribuicoes', 'dctfweb_mit', 'darf', 'nfe_saida']);
  assert.deepEqual(DOCI.fontes({ esfera: 'previdenciario' }), ['esocial', 'dctfweb_previdenciaria', 'guia_previdenciaria']);
});

test('DOCI só classifica elegível com todas as fontes devidas', () => {
  const incompleta = DOCI.avaliar({ regimePeriodo: 'Simples Nacional', tese: 'Monofásico', fontes: ['pgdas', 'das'] });
  assert.equal(incompleta.classificacao, 'potencial_em_validacao');
  assert.deepEqual(incompleta.fontesAusentes, ['nfe_saida']);
  const completa = DOCI.avaliar({ regimePeriodo: 'Lucro Presumido', competencia: '2025-01', fontes: ['efd_contribuicoes', 'dctfweb_mit', 'darf', 'nfe'] });
  assert.equal(completa.classificacao, 'elegivel_para_execucao');
});

test('DOCI converte inventário documental em fontes sem presumir DAS ou NF-e de saída', () => {
  assert.equal(DOCI.fonteDocumento({ tipo: 'dctfweb', competencia: '2025-01' }), 'dctfweb_mit');
  assert.equal(DOCI.fonteDocumento({ tipo: 'pgdas', name: 'PGDAS-D.pdf' }), 'pgdas');
  assert.equal(DOCI.fonteDocumento({ tipo: 'nfe', name: 'entrada.xml' }), 'nfe');
  assert.equal(DOCI.fonteDocumento({ tipo: 'nfe', name: 'nfeProc.xml' }), 'nfe');
});
