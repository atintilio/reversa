const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../lib/dossier');

test('memória conserva fórmula e origem e concilia nominal/Selic', () => {
  const r = D.memory([{ materia: 'PIS', nominal: 100, selicRate: .1, documento: 'efd.xml', referencia: 'M100-1' }]);
  assert.equal(r.nominalCentavos, 10000); assert.equal(r.atualizadoCentavos, 11000);
  assert.equal(r.itens[0].origem, 'efd.xml'); assert.match(r.itens[0].formula, /nominal/);
});
test('versões e workspace permitem cliente sem documentos', () => {
  assert.equal(D.version({}, []).versao, 1); assert.equal(D.version({}, [{ versao: 1 }]).versao, 2);
  assert.equal(D.workspace({ id: 'c1' }).semDocumentos, true);
});

test('linha DOCI preserva origem, vínculo documental, valores e chave de duplicidade', () => {
  const linha = D.linha({
    competencia: '2025-01', origem: 'EFD_2025-01.txt', registro: 'C170', campo: 'VL_ITEM', linha: 4821,
    documento: '35250111222333000181550010000001231000001234', item: '3', cstPis: '01', cstCofins: '01',
    pis: 188891, cofins: 0, declarado: 200000, atualizado: 210000, perDcomp: 'PER-123', usoAnterior: false,
    sourceHash: 'a'.repeat(64)
  }, { teseId: 'T001', analysisId: 'analise-1' });
  assert.equal(linha.registroOrigem, 'C170');
  assert.equal(linha.vinculoDocumental, '35250111222333000181550010000001231000001234#3');
  assert.equal(linha.nominalCentavos, 188891);
  assert.equal(linha.selicCentavos, 21109);
  assert.equal(linha.divergenciaDeclaradaCentavos, -11109);
  assert.equal(linha.perDcomp, 'PER-123');
  assert.equal(linha.sourceHash, 'a'.repeat(64));
  assert.match(linha.chaveDuplicidade, /^analise-1\|T001\|2025-01\|/);
});
