'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Fiscal = require('../lib/fiscal-intelligence');

test('normaliza identidade documental de forma determinística', () => {
  const a = Fiscal.normalizeDocument({ filename: '  EFD.XML ', type: ' EFD ', period: '2024-01', content: 'abc', references: ['B', 'A', 'A'] });
  const b = Fiscal.normalizeDocument({ name: 'EFD.XML', tipo: 'efd', competencia: '2024-01', content: 'abc', referencias: ['A', 'B'] });
  assert.equal(a.name, 'EFD.XML'); assert.equal(a.tipo, 'efd'); assert.equal(a.sha256, b.sha256); assert.equal(a.logicalKey, b.logicalKey); assert.deepEqual(a.referencias, ['A', 'B']);
});

test('deduplica conteúdo, preserva nomes e não elimina documentos distintos', () => {
  const result = Fiscal.deduplicateDocuments([{ id: 'a', name: 'a.xml', content: 'same' }, { id: 'b', name: 'copia.xml', content: 'same' }, { id: 'c', name: 'b.xml', content: 'other' }]);
  assert.equal(result.documents.length, 2); assert.equal(result.duplicates[0].duplicateOf, 'a'); assert.deepEqual(result.documents[0].names, ['a.xml', 'copia.xml']);
});

test('mantém rastreabilidade e explicita evidência ausente', () => {
  const docs = Fiscal.deduplicateDocuments([{ id: 'doc-1', name: 'darf.pdf', content: 'x' }]).documents;
  const trace = Fiscal.traceDocuments(docs, [{ id: 'e1', documentId: 'doc-1', reference: 'página 2' }, { id: 'e2', documentId: 'missing' }]);
  assert.equal(trace.links[0].status, 'vinculada'); assert.equal(trace.links[1].status, 'documento_nao_localizado'); assert.equal(trace.unresolved.length, 1);
});

test('sinaliza sobreposição por documento, competência ou base sem apagar linhas', () => {
  const result = Fiscal.reconcileOpportunities([{ id: 'a', documentIds: ['d1'], competencias: ['2024-01'], bases: ['base-x'] }, { id: 'b', documentos: ['d1'], competencia: '2024-01', base: 'base-x' }]);
  assert.equal(result.opportunities.length, 2); assert.deepEqual(result.conflicts[0].shared.documents, ['d1']); assert.equal(result.readyForApproval, false);
  const approved = Fiscal.reconcileOpportunities(result.opportunities, { a: 'separada', b: 'separada' });
  assert.equal(approved.readyForApproval, true);
});
