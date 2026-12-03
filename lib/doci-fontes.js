'use strict';

// Matriz do DOCI: a fonte é exigida somente quando é devida para o regime e a tese.
function regime(valor) {
  const v = String(valor || '').toLowerCase();
  if (/simples/.test(v)) return 'SIMPLES';
  if (/real|n[ãa]o\s*cumulativ/.test(v)) return 'REAL';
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

function fonteDocumento(documento = {}) {
  const tipo = String(documento.tipo || '').toLowerCase();
  const nome = String(documento.name || documento.nome || '').toLowerCase();
  const competencia = String(documento.competencia || '');
  if (tipo === 'efd_contribuicoes') return 'efd_contribuicoes';
  if (tipo === 'pgdas') return /\bdas\b/.test(nome) ? 'das' : 'pgdas';
  if (tipo === 'darf') return 'darf';
  // O envelope nfeProc não indica, sozinho, se a nota é de saída.
  if (tipo === 'nfe') return /sa[ií]da/i.test(nome) ? 'nfe_saida' : 'nfe';
  if (tipo === 'esocial') return 'esocial';
  if (tipo === 'efd_icms_ipi') return 'efd_icms_ipi';
  if (tipo === 'e520') return 'e520';
  if (tipo === 'dctf') return 'dctf';
  if (tipo === 'dctfweb_previdenciaria') return 'dctfweb_previdenciaria';
  if (tipo === 'dctfweb_mit') return 'dctfweb_mit';
  if (tipo === 'dctfweb') return competencia >= '2025-01' ? 'dctfweb_mit' : 'dctf';
  return null;
}

function avaliar(linha = {}) {
  const r = regime(linha.regimePeriodo);
  const obrigatorias = fontes(linha);
  if (!r) return { classificacao: 'potencial_em_validacao', motivo: 'regime_nao_identificado', fontesObrigatorias: [] };
  const recebidas = new Set((Array.isArray(linha.fontes) ? linha.fontes : [])
    .map((fonte) => typeof fonte === 'string' ? fonte : fonteDocumento(fonte)).filter(Boolean));
  const ausentes = obrigatorias.filter((f) => !recebidas.has(f));
  return { classificacao: ausentes.length ? 'potencial_em_validacao' : 'elegivel_para_execucao', fontesObrigatorias: obrigatorias, fontesAusentes: ausentes };
}

module.exports = { regime, fontes, fonteDocumento, avaliar };
