// Compensação unificada (cruzada) entre tributos previdenciários e não previdenciários.
// Origem: Receita Federal, "Créditos e débitos que não podem ser informados em declaração de compensação" (v21/07/2025), seção 3 "Compensação Unificada - Tabela Prática";
// base legal citada no próprio documento: Lei 11.457/2007, art. 26-A, § 1º, I e II; IN RFB 2.055/2021, art. 76, XIX e XX.
// "Anterior" / "posterior" = em relação ao mês em que o contribuinte passou a ser obrigado à DCTF Web (regra do próprio documento).
'use strict';

const LINHAS = [
  // [crédito, débito, pode, nota]
  ['NP-ant', 'P-ant', false], ['NP-ant', 'P-post', false], ['NP-ant', 'NP-ant', true], ['NP-ant', 'NP-post', true],
  ['NP-post', 'P-ant', false], ['NP-post', 'P-post', true], ['NP-post', 'NP-ant', true], ['NP-post', 'NP-post', true],
  ['P-ant', 'P-ant', true, 'Sim apenas pelo PER/DCOMP, e só se o débito for de CPRB; do contrário, a compensação é informada em GFIP.'],
  ['P-ant', 'P-post', true], ['P-ant', 'NP-ant', false], ['P-ant', 'NP-post', false],
  ['P-post', 'P-ant', false], ['P-post', 'P-post', true], ['P-post', 'NP-ant', false], ['P-post', 'NP-post', true]
];

// Chaves: natureza ('previdenciario' | 'nao_previdenciario') e momento ('anterior' | 'posterior').
function codigo(natureza, momento) {
  const n = natureza === 'previdenciario' ? 'P' : 'NP';
  return momento === 'anterior' ? n + '-ant' : n + '-post';
}

function avaliarCompensacaoCruzada({ credito, debito, debitoCprb = false }) {
  const c = codigo(credito.natureza, credito.momento), d = codigo(debito.natureza, debito.momento);
  const linha = LINHAS.find((l) => l[0] === c && l[1] === d);
  if (!linha) return { pode: false, motivo: 'Combinação não prevista na tabela.' };
  const pode = linha[2];
  let meio = pode ? 'PER/DCOMP' : null;
  if (pode && c === 'P-ant' && d === 'P-ant') meio = debitoCprb ? 'PER/DCOMP' : 'GFIP';
  return {
    pode,
    meio,
    nota: linha[3] || null,
    origem: 'Receita Federal, Créditos e débitos que não podem ser informados em declaração de compensação (v21/07/2025), seção 3; Lei 11.457/2007, art. 26-A, § 1º; IN RFB 2.055/2021, art. 76, XIX e XX.'
  };
}

module.exports = { avaliarCompensacaoCruzada, LINHAS };
