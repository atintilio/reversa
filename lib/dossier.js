'use strict';

// Memória de cálculo auditável; mantém a fonte documental e não decide mérito jurídico.
function money(v) { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) : 0; }
function centavos(v) { const n = Number(v); return Number.isSafeInteger(n) ? n : 0; }
function linha(l = {}, { teseId = '', analysisId = '' } = {}) {
  const pis = centavos(l.pis); const cofins = centavos(l.cofins);
  const nominalCentavos = pis + cofins;
  const atualizadoCentavos = Number.isSafeInteger(l.atualizado) ? l.atualizado : nominalCentavos;
  const declarado = Number.isSafeInteger(l.declarado) ? l.declarado : null;
  const competencia = String(l.competencia || '');
  const documento = String(l.documento || l.chave || l.origem || 'sem-documento');
  const item = String(l.item || l.itemRef || 'sem-item');
  const sourceHash = /^[a-f0-9]{64}$/i.test(String(l.sourceHash || '')) ? String(l.sourceHash).toLowerCase() : null;
  return {
    competencia, registroOrigem: String(l.registro || l.registroOrigem || ''), campoOrigem: String(l.campo || l.campoOrigem || ''),
    linhaOrigem: Number.isSafeInteger(l.linha) ? l.linha : null, origem: String(l.origem || l.arquivo || ''),
    vinculoDocumental: `${documento}#${item}`, cstPis: String(l.cstPis || ''), cstCofins: String(l.cstCofins || ''), cfop: String(l.cfop || ''),
    pisCentavos: pis, cofinsCentavos: cofins, nominalCentavos, declaradoCentavos: declarado,
    divergenciaDeclaradaCentavos: declarado === null ? null : nominalCentavos - declarado, atualizadoCentavos, selicCentavos: atualizadoCentavos - nominalCentavos,
    perDcomp: l.perDcomp ? String(l.perDcomp) : null, usoAnterior: l.usoAnterior === true, sourceHash,
    chaveDuplicidade: [analysisId, teseId, competencia, documento, item].join('|')
  };
}
function memory(lines = [], { selic = 0 } = {}) {
  const itens = lines.map((l, i) => {
    const nominal = money(l.nominal != null ? l.nominal : l.valor);
    const taxa = Number(l.selicRate != null ? l.selicRate : selic) || 0;
    const atualizado = Math.round(nominal * (1 + taxa));
    return { id: String(l.id || `linha-${i + 1}`), materia: l.materia || l.nome || '', nominalCentavos: nominal, taxaSelic: taxa, atualizadoCentavos: atualizado, formula: `nominal × (1 + ${taxa})`, origem: l.origem || l.documento || null, referencia: l.referencia || null };
  });
  return { itens, nominalCentavos: itens.reduce((s, x) => s + x.nominalCentavos, 0), atualizadoCentavos: itens.reduce((s, x) => s + x.atualizadoCentavos, 0) };
}
function version(snapshot, previous = []) {
  const n = previous.length ? Math.max(...previous.map((x) => Number(x.versao) || 0)) + 1 : 1;
  return { versao: n, criadoEm: new Date().toISOString(), snapshot };
}
function workspace(client = {}) {
  return { clienteId: client.id || null, nome: client.nome || client.name || null, cnpj: client.cnpj || null, semDocumentos: !Number(client.documentos || client.documents || 0), diagnosticos: client.diagnosticos || [], dossies: client.dossies || [], execucoes: client.execucoes || [] };
}
module.exports = { money, linha, memory, version, workspace };
