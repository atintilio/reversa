(function (root) {
  'use strict';
  function linhasSimples(declaracoes, confronto) {
    return (declaracoes || []).filter(function (p) {
      if (!p || !p.cnpj || !p.competencia || Number(p.pisCofinsMono || 0) <= 0) return false;
      return true;
    }).map(function (p) {
      var c = (confronto || []).find(function (x) {
        // CNPJ completo (14 dígitos): filial não usa comprovante da matriz; comprovante sem CNPJ não é atribuído.
        return x.competencia === p.competencia && !!x.cnpj && String(x.cnpj).replace(/\D/g, '') === String(p.cnpj).replace(/\D/g, '');
      });
      return { competencia: p.competencia, arquivo: p.arquivo || '', cnpj: p.cnpj, retificadora: !!p.retificadora,
        pis: Math.round(Number(p.pisMono || 0) * 100), cofins: Math.round(Number(p.cofinsMono || 0) * 100),
        dataPagamento: c && c.dataPagamento || null, pagamentoNoPrazo: c ? c.pagamentoNoPrazo : null };
    }).sort(function (a, b) { return a.competencia.localeCompare(b.competencia); });
  }
  var api = { linhasSimples: linhasSimples };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DtiOportunidades = api;
})(typeof window !== 'undefined' ? window : globalThis);
