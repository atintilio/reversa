/*
 * Reversa Tax — cruzamento DCTFWeb x EFD-Contribuições (débito de PIS e COFINS) por CNPJ e competência.
 *   dctfs: saída de MotorDctfWeb.consolidar() — uma entrada por CNPJ|competência, com debitos[{codigo, valor}].
 *   efd:   saídas de MotorCreditos.lerEfdContribuicoes() — uma por arquivo (usa meta e apuracaoM).
 * Débito na DCTFWeb: soma de valor (débito apurado) dos códigos de receita 6912 (PIS) e 5856 (COFINS).
 * Débito na EFD: apuracaoM.pis.devido (M200.VL_TOT_CONT_REC) e apuracaoM.cofins.devido (M600.VL_TOT_CONT_REC).
 * Só compara valores declarados: não aplica alíquota nem regra de cálculo.
 * Funciona no navegador (window.ReversaCruzDctfEfd) e no Node (module.exports).
 */
(function (root) {
  'use strict';
  var VERSAO = '0.1.0';
  var TOLERANCIA = 0.01;
  var TRIBUTOS = [
    { tributo: 'PIS', codigo: '6912', registro: 'M200', lado: 'pis' },
    { tributo: 'COFINS', codigo: '5856', registro: 'M600', lado: 'cofins' }
  ];

  function r2(n) { return Math.round(n * 100) / 100; }
  function digitos(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
  function listar(x) { return x == null ? [] : (Array.isArray(x) ? x : [x]); }
  function chave(cnpj, comp) { return cnpj + '|' + comp; }
  function temValor(v) { return typeof v === 'number' && isFinite(v); }

  // DCTFWeb: uma entrada por CNPJ|competência. Recibo sem detalhe (fonte null) não tem débito por código.
  function indexarDctfs(dctfs, avisos) {
    var mapa = {};
    listar(dctfs).forEach(function (c) {
      if (!c) return;
      var cnpj = digitos(c.cnpj), comp = c.competencia;
      if (!cnpj || !comp) { avisos.push('DCTFWeb sem CNPJ ou competência ignorada: ' + (c.documentos || []).join(', ')); return; }
      var k = chave(cnpj, comp);
      if (Object.prototype.hasOwnProperty.call(mapa, k)) { avisos.push('Mais de uma DCTFWeb consolidada para ' + cnpj + ' em ' + comp + '; usada a primeira.'); return; }
      mapa[k] = c;
    });
    return mapa;
  }

  // EFD: uma entrada por CNPJ|competência. Duplicada: vale a retificadora, como em MotorCreditos.apurar().
  function indexarEfd(lidos, avisos) {
    var mapa = {};
    listar(lidos).forEach(function (l) {
      var nome = (l && l.arquivo) || '(sem nome)';
      if (!l || !l.meta) { avisos.push('Arquivo EFD sem cabeçalho 0000 ignorado: ' + nome + '.'); return; }
      var cnpj = digitos(l.meta.cnpj), comp = l.meta.competencia;
      if (!cnpj || !comp || comp === '?') { avisos.push('EFD ' + nome + ' sem CNPJ ou período (DT_INI) válido; ignorada.'); return; }
      var k = chave(cnpj, comp), novo = { cnpj: cnpj, competencia: comp, arquivo: nome, retificadora: !!l.meta.retificadora, apuracaoM: l.apuracaoM || null };
      var atual = mapa[k];
      if (!atual) { mapa[k] = novo; return; }
      var fica = (!atual.retificadora && novo.retificadora) ? novo : atual;
      avisos.push('Dois arquivos EFD para ' + cnpj + ' em ' + comp + ' (' + atual.arquivo + ', ' + nome + '). Usado: ' + fica.arquivo + '.');
      mapa[k] = fica;
    });
    return mapa;
  }

  // Débito declarado na DCTFWeb para um código. Código ausente do período conta como zero (com observação).
  function debitoDctf(c, codigo) {
    var linhas = (c.debitos || []).filter(function (d) { return digitos(d.codigo).slice(0, 4) === codigo; });
    var obs = [], soma = 0;
    if (!linhas.length) obs.push('Código ' + codigo + ' não consta na DCTFWeb do período; considerado zero.');
    linhas.forEach(function (d) {
      if (temValor(d.valor)) soma += d.valor;
      else obs.push('Linha ' + d.codigo + ' sem valor de débito; não somada.');
    });
    return { valor: r2(soma), observacoes: obs };
  }

  // Débito mensal da EFD (M200 ou M600). null = registro ausente ou sem valor utilizável.
  // O MotorCreditos guarda valores em centavos inteiros (centavos() = reais x 100): converte para reais aqui.
  function debitoEfd(entrada, lado) {
    var a = entrada && entrada.apuracaoM && entrada.apuracaoM[lado];
    if (!a || !a.consolidacao || !temValor(a.devido)) return null;
    return r2(a.devido / 100);
  }

  function faltaEfd(entrada, t) {
    if (!entrada) return 'EFD-Contribuições não informada para a competência.';
    return 'Arquivo ' + entrada.arquivo + ' sem débito utilizável de ' + t.tributo + ': falta o registro ' + t.registro + ' (VL_TOT_CONT_REC).';
  }

  function faltaDctf(c) {
    if (!c) return 'DCTFWeb não informada para a competência.';
    return 'Só o recibo da DCTFWeb foi informado para a competência; falta a declaração completa ou o XML com o detalhe por código de receita.';
  }

  /**
   * Cruza o débito de PIS (6912) e de COFINS (5856) da DCTFWeb com o débito mensal da EFD-Contribuições.
   * @returns {{versao, tolerancia, resultados, resumo, avisos}}
   *   situacao: confere | dctf_maior | efd_maior | sem_dctf | sem_efd
   *   diferenca = dctf - efd (quando as duas fontes têm valor).
   */
  function cruzarDctfComEfd(entrada) {
    var e = entrada || {}, avisos = [];
    var dctfs = indexarDctfs(e.dctfs, avisos), efd = indexarEfd(e.efd, avisos);
    var chaves = Object.keys(dctfs).concat(Object.keys(efd).filter(function (k) { return !Object.prototype.hasOwnProperty.call(dctfs, k); })).sort();
    var resultados = [];

    chaves.forEach(function (k) {
      var partes = k.split('|'), cnpj = partes[0], comp = partes[1];
      var c = dctfs[k] || null, f = efd[k] || null;
      var dctfUsavel = !!(c && c.fonte);
      TRIBUTOS.forEach(function (t) {
        var valorEfd = debitoEfd(f, t.lado);
        var dctfInfo = dctfUsavel ? debitoDctf(c, t.codigo) : null;
        if (!dctfUsavel && valorEfd === null) {
          avisos.push('Sem débito utilizável de ' + t.tributo + ' para ' + cnpj + ' em ' + comp + ' (DCTFWeb: ' + (c ? 'só recibo' : 'ausente') + '; EFD: ' + (f ? 'sem ' + t.registro : 'ausente') + ').');
          return;
        }
        var linha = {
          cnpj: cnpj, competencia: comp, tributo: t.tributo, codigo: t.codigo,
          dctf: null, efd: null, diferenca: null, situacao: null, faltando: null,
          observacoes: [], documentosDctf: c ? (c.documentos || []) : [], arquivoEfd: f ? f.arquivo : null
        };
        if (dctfUsavel) linha.observacoes = dctfInfo.observacoes.slice();
        if (c && c.avisos && c.avisos.length) linha.observacoes = linha.observacoes.concat(c.avisos);
        if (dctfUsavel && valorEfd !== null) {
          linha.dctf = dctfInfo.valor;
          linha.efd = valorEfd;
          linha.diferenca = r2(linha.dctf - linha.efd);
          if (Math.abs(linha.diferenca) <= TOLERANCIA + 1e-9) linha.situacao = 'confere';
          else linha.situacao = linha.diferenca > 0 ? 'dctf_maior' : 'efd_maior';
        } else if (dctfUsavel) {
          linha.dctf = dctfInfo.valor;
          linha.situacao = 'sem_efd';
          linha.faltando = faltaEfd(f, t);
        } else {
          linha.efd = valorEfd;
          linha.situacao = 'sem_dctf';
          linha.faltando = faltaDctf(c);
        }
        resultados.push(linha);
      });
    });

    var resumo = { total: resultados.length, confere: 0, dctf_maior: 0, efd_maior: 0, sem_dctf: 0, sem_efd: 0 };
    resultados.forEach(function (r) { resumo[r.situacao]++; });
    return { versao: VERSAO, tolerancia: TOLERANCIA, resultados: resultados, resumo: resumo, avisos: avisos };
  }

  var api = { VERSAO: VERSAO, TOLERANCIA: TOLERANCIA, TRIBUTOS: TRIBUTOS, cruzarDctfComEfd: cruzarDctfComEfd };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ReversaCruzDctfEfd = api;
})(this);
