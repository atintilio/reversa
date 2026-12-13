'use strict';

const crypto = require('node:crypto');

const text = (value) => String(value == null ? '' : value).trim();
const key = (value) => text(value).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
const list = (value) => [...new Set((Array.isArray(value) ? value : value == null ? [] : [value]).map(text).filter(Boolean))].sort();

function sha256(value) {
  return crypto.createHash('sha256').update(Buffer.isBuffer(value) ? value : Buffer.from(String(value || ''))).digest('hex');
}

function normalizeDocument(document = {}) {
  const name = text(document.name || document.filename || document.path);
  const hash = text(document.sha256 || document.hash).toLowerCase() || sha256(document.content || document.buffer || '');
  const competence = text(document.competencia || document.period || document.competence) || null;
  const type = key(document.tipo || document.type || 'outro') || 'outro';
  const origin = text(document.origin || document.origem || document.source);
  const refs = list(document.references || document.referencias || document.reference);
  const identity = [text(document.clientId || document.clienteId), type, competence || '', hash].join('|');
  return {
    ...document, name, sha256: hash, tipo: type, competencia: competence, origem: origin || null,
    referencias: refs, logicalKey: identity, normalized: true
  };
}

function deduplicateDocuments(documents = []) {
  const unique = [], duplicates = [], byHash = new Map();
  for (const raw of Array.isArray(documents) ? documents : []) {
    const document = normalizeDocument(raw);
    const previous = byHash.get(document.sha256);
    if (previous) {
      duplicates.push({ ...document, duplicateOf: previous.id });
      previous.names = list([...(previous.names || []), document.name]);
    } else {
      const item = { ...document, id: text(document.id) || `document-${unique.length + 1}`, names: list([document.name]) };
      byHash.set(document.sha256, item); unique.push(item);
    }
  }
  return { documents: unique, duplicates, duplicateCount: duplicates.length };
}

function traceDocuments(documents = [], evidence = []) {
  const docs = Array.isArray(documents) ? documents.map(normalizeDocument) : [];
  const byHash = new Map(docs.map((d) => [d.sha256, d]));
  const links = (Array.isArray(evidence) ? evidence : []).map((raw, index) => {
    const ref = text(raw.documentId || raw.document || raw.sha256 || raw.hash);
    const document = byHash.get(ref) || docs.find((d) => d.id === ref || d.name === ref);
    return { id: text(raw.id) || `evidence-${index + 1}`, documentId: document ? document.id : ref || null,
      documentoSha256: document ? document.sha256 : /^[a-f0-9]{64}$/.test(ref) ? ref : null,
      referencia: text(raw.reference || raw.referencia || raw.location), tipo: text(raw.type || raw.tipo || 'suporte'),
      status: document ? 'vinculada' : 'documento_nao_localizado' };
  });
  return { documents: docs, links, unresolved: links.filter((link) => link.status !== 'vinculada') };
}

function overlapKeys(opportunity = {}) {
  return {
    documents: list(opportunity.documentIds || opportunity.documents || opportunity.documentos).map(key),
    records: list(opportunity.records || opportunity.registros || opportunity.registro).map(key),
    payments: list(opportunity.payments || opportunity.pagamentos || opportunity.payment).map(key),
    competences: list(opportunity.competencias || opportunity.competence || opportunity.periods).map(key),
    bases: list(opportunity.bases || opportunity.base || opportunity.calculationBase).map(key)
  };
}

function detectOpportunityOverlaps(opportunities = []) {
  const items = (Array.isArray(opportunities) ? opportunities : []).map((opportunity, index) => ({ ...opportunity, id: text(opportunity.id) || `opportunity-${index + 1}`, _keys: overlapKeys(opportunity) }));
  const conflicts = [];
  for (let i = 0; i < items.length; i += 1) for (let j = i + 1; j < items.length; j += 1) {
    const shared = {};
    for (const dimension of Object.keys(items[i]._keys)) {
      const values = items[i]._keys[dimension].filter((value) => items[j]._keys[dimension].includes(value));
      if (values.length) shared[dimension] = values;
    }
    if (Object.keys(shared).length) conflicts.push({ opportunityIds: [items[i].id, items[j].id], shared, status: 'pendente' });
  }
  return { conflicts, hasPending: conflicts.length > 0, opportunities: items.map(({ _keys, ...item }) => item) };
}

function reconcileOpportunities(opportunities = [], decisions = {}) {
  const report = detectOpportunityOverlaps(opportunities);
  const decisionsById = decisions && typeof decisions === 'object' ? decisions : {};
  const unresolved = report.conflicts.filter((conflict) => !conflict.opportunityIds.every((id) => ['separada', 'consolidada', 'excluida'].includes(text(decisionsById[id]))));
  return { ...report, unresolved, readyForApproval: unresolved.length === 0 };
}

module.exports = { normalizeDocument, deduplicateDocuments, traceDocuments, detectOpportunityOverlaps, reconcileOpportunities, sha256 };
