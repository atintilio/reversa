(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DociLinhas = api;
})(typeof window !== 'undefined' ? window : this, function () {
  function linhas(t, ajuste, arquivos) {
    return (t.detalhes || []).filter(function (d) { return !d.possivelmentePrescrito && (d.pis || d.cofins); }).map(function (d) {
      var nominal = Number(d.pis || 0) + Number(d.cofins || 0), atualizado = nominal;
      var competencia = (t.competencias || []).filter(function (c) { return c.competencia === d.competencia; })[0];
      var selic = ajuste && ajuste.linhas && ajuste.linhas.find(function (l) { return l.cnpj === d.cnpjMatriz && l.competencia === d.competencia; });
      if (selic && competencia && (competencia.pis || competencia.cofins)) atualizado = Math.round(nominal * (selic.pisAt + selic.cofinsAt) / (competencia.pis + competencia.cofins));
      var arquivo = (arquivos || []).find(function (a) { return a.nome === d.arquivo; });
      return { competencia: d.competencia, origem: d.arquivo, sourceHash: arquivo && arquivo.hash, registro: 'C170', campo: 'VL_ITEM', linha: d.linha,
        documento: d.chave || d.doc || d.arquivo, item: d.item || d.codItem, cstPis: d.cstPis, cstCofins: d.cstCofins, cfop: d.cfop,
        pis: Number(d.pis || 0), cofins: Number(d.cofins || 0), atualizado: atualizado };
    });
  }
  return { linhas: linhas };
});
