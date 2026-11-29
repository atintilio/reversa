'use strict';

// Matriz do DOCI: a fonte é exigida somente quando é devida para o regime e a tese.
function regime(valor) {
  const v = String(valor || '').toLowerCase();
  if (/simples/.test(v)) return 'SIMPLES';
  if (/presum|cumulativ/.test(v)) return 'PRESUMIDO';
  return null;
}

function fontes({ esfera = 'nao_previdenciario', regimePeriodo, competencia, ipi = false, tese = '' } = {}) {
  const r = regime(regimePeriodo);
  if (esfera === 'previdenciario') return ['esocial', 'dctfweb_previdenciaria', 'guia_previdenciaria'];
  if (!r) return [];
  if (ipi) return ['efd_icms_ipi', 'e520', 'nfe'];
  const nome = String(tese).toLowerCase();
  if (r === 'SIMPLES') return ['pgdas', 'das', /monof/.test(nome) ? 'nfe_saida' : 'nfe'];
  // Desde 01/2025 a declaração federal do Lucro Presumido é a DCTFWeb/MIT.
  const declaracao = String(competencia || '') >= '2025-01' ? 'dctfweb_mit' : 'dctf';
  return ['efd_contribuicoes', declaracao, 'darf', /monof/.test(nome) ? 'nfe_saida' : 'nfe'];
}

function avaliar(linha = {}) {
  const r = regime(linha.regimePeriodo);
  const obrigatorias = fontes(linha);
  if (!r) return { classificacao: 'potencial_em_validacao', motivo: 'regime_nao_identificado', fontesObrigatorias: [] };
  const recebidas = new Set(Array.isArray(linha.fontes) ? linha.fontes : []);
  const ausentes = obrigatorias.filter((f) => !recebidas.has(f));
  return { classificacao: ausentes.length ? 'potencial_em_validacao' : 'elegivel_para_execucao', fontesObrigatorias: obrigatorias, fontesAusentes: ausentes };
}

module.exports = { regime, fontes, avaliar };
