(function (root) {
  'use strict';

  var REGIMES_CONTRIB = {
    '1': 'nao_cumulativo',
    '2': 'cumulativo',
    '3': 'misto'
  };
  var ROTULOS_CONTRIB = {
    nao_cumulativo: 'PIS/Cofins não cumulativo',
    cumulativo: 'PIS/Cofins cumulativo',
    misto: 'PIS/Cofins misto',
    nao_identificado: 'Regime de PIS/Cofins não identificado'
  };
  var ROTULOS_FISCAIS = {
    simples: 'Simples Nacional', real: 'Lucro Real', presumido: 'Lucro Presumido',
    arbitrado: 'Lucro Arbitrado', imune: 'Imune do IRPJ', isento: 'Isento do IRPJ'
  };

  function digitos(v) { return String(v || '').replace(/\D/g, ''); }
  function raiz(cnpj) { return digitos(cnpj).slice(0, 8); }
  function chave(cnpj, comp) { return raiz(cnpj) + '|' + comp; }
  function compValida(c) { return /^\d{4}-\d{2}$/.test(String(c || '')) && Number(c.slice(5, 7)) >= 1 && Number(c.slice(5, 7)) <= 12; }
  function dataComp(v) {
    var s = String(v || '');
    if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
    if (/^\d{8}$/.test(s)) return s.slice(0, 4) + '-' + s.slice(4, 6);
    return null;
  }
  function meses(inicio, fim, ano) {
    var a = dataComp(inicio), b = dataComp(fim);
    if (!a && ano) a = String(ano) + '-01';
    if (!b && ano) b = String(ano) + '-12';
    if (!compValida(a) || !compValida(b) || a > b) return [];
    var out = [], y = Number(a.slice(0, 4)), m = Number(a.slice(5, 7)), ey = Number(b.slice(0, 4)), em = Number(b.slice(5, 7));
    while (y < ey || (y === ey && m <= em)) {
      out.push(y + '-' + String(m).padStart(2, '0'));
      if (++m > 12) { m = 1; y++; }
    }
    return out;
  }
  function blocoKey(x) {
    return [x.regimeFiscal || '', (x.regimesPossiveis || []).join(','), x.regimeContribuicao || '', x.conflito ? '!' : ''].join('|');
  }
  function mesSeguinte(a, b) {
    var y = Number(a.slice(0, 4)), m = Number(a.slice(5, 7));
    if (++m > 12) { m = 1; y++; }
    return b === y + '-' + String(m).padStart(2, '0');
  }
  function unir(a, b) {
    (b || []).forEach(function (x) { if (a.indexOf(x) < 0) a.push(x); });
    return a;
  }

  // Mantém separadas as provas do regime empresarial e da incidência de PIS/Cofins.
  function consolidar(fontes) {
    fontes = fontes || {};
    var por = {}, alvo = raiz(fontes.cnpj), cnpjs = {};
    function registrarCnpj(c) { var r = raiz(c); if (r) cnpjs[r] = true; }
    (fontes.pgdas || []).forEach(function (x) { if (x && !(x.erros && x.erros.length)) registrarCnpj(x.cnpj); });
    (fontes.ecf || []).forEach(function (x) { if (x) registrarCnpj(x.cnpj); });
    (fontes.efdContribuicoes || []).forEach(function (x) { if (x && x.meta) registrarCnpj(x.meta.cnpj); });
    var raizes = Object.keys(cnpjs);
    if (!alvo && raizes.length > 1) return { periodos: [], blocos: [], empresaAmbigua: true };
    if (!alvo && raizes.length === 1) alvo = raizes[0];
    function get(cnpj, comp) {
      if (!cnpj || !compValida(comp)) return null;
      var k = chave(cnpj, comp), r = por[k];
      if (!r) r = por[k] = { cnpjRaiz: raiz(cnpj), competencia: comp, regimeFiscal: null,
        regimesPossiveis: [], regimeContribuicao: null, fontesFiscal: [], fontesContribuicao: [], conflito: false };
      return r;
    }
    function addFiscal(cnpj, comp, regimes, fonte) {
      var r = get(cnpj, comp);
      if (!r) return;
      regimes = (regimes || []).filter(Boolean).filter(function (v, i, a) { return a.indexOf(v) === i; });
      if (regimes.length) {
        if (!r.regimesPossiveis.length) r.regimesPossiveis = regimes.slice();
        else {
          var compativeis = intersecao(r.regimesPossiveis, regimes);
          if (compativeis.length) r.regimesPossiveis = compativeis;
          else { r.conflito = true; unir(r.regimesPossiveis, regimes); }
        }
        r.regimeFiscal = !r.conflito && r.regimesPossiveis.length === 1 ? r.regimesPossiveis[0] : null;
      }
      if (r.fontesFiscal.indexOf(fonte) < 0) r.fontesFiscal.push(fonte);
    }

    (fontes.pgdas || []).forEach(function (p) {
      if (!p || (p.erros && p.erros.length)) return;
      if (alvo && raiz(p.cnpj) !== alvo) return;
      addFiscal(p.cnpj, p.competencia, ['simples'], 'PGDAS-D');
    });

    // ECF com forma única informa o regime do período fiscal. Formas combinadas ficam como intervalo possível.
    var ecfs = [], vistosEcf = {};
    (fontes.ecf || []).forEach(function (e) {
      if (!e || !e.cnpj) return;
      if (alvo && raiz(e.cnpj) !== alvo) return;
      var k = digitos(e.cnpj) + '|' + (e.ano || '');
      if (vistosEcf[k] == null) { vistosEcf[k] = ecfs.length; ecfs.push(e); }
      else {
        var i = vistosEcf[k], anterior = ecfs[i];
        if (e.retificadora || !anterior.retificadora) ecfs[i] = e;
      }
    });
    ecfs.forEach(function (e) {
      var possiveis = e.regimesPossiveis || (e.regimeFiscal ? [e.regimeFiscal] : []);
      meses(e.dtIni, e.dtFin, e.ano).forEach(function (comp) { addFiscal(e.cnpj, comp, possiveis, 'ECF · registro 0010'); });
    });

    var efdUnica = {}, efdOrdem = [];
    (fontes.efdContribuicoes || []).forEach(function (e) {
      if (!e || !e.meta || !e.meta.cnpj || !compValida(e.meta.competencia)) return;
      if (alvo && raiz(e.meta.cnpj) !== alvo) return;
      var k = digitos(e.meta.cnpj) + '|' + e.meta.competencia, anterior = efdUnica[k];
      if (!anterior) { efdUnica[k] = e; efdOrdem.push(k); }
      else if (!anterior.meta.retificadora && e.meta.retificadora) efdUnica[k] = e;
    });
    efdOrdem.map(function (k) { return efdUnica[k]; }).forEach(function (e) {
      if (!e || !e.meta || !e.meta.cnpj || !compValida(e.meta.competencia)) return;
      var r = get(e.meta.cnpj, e.meta.competencia);
      if (!r) return;
      var modo = REGIMES_CONTRIB[String(e.meta.regimeCodigo || '')] || 'nao_identificado';
      if (r.regimeContribuicao && r.regimeContribuicao !== modo) r.regimeContribuicao = 'misto';
      else r.regimeContribuicao = modo;
      var f = 'EFD-Contribuições · registro 0110';
      if (r.fontesContribuicao.indexOf(f) < 0) r.fontesContribuicao.push(f);
    });

    var periodos = Object.keys(por).sort().map(function (k) { return por[k]; });
    periodos.forEach(function (p) {
      if (p.regimeFiscal === 'simples' && p.regimeContribuicao && p.regimeContribuicao !== 'cumulativo') {
        p.conflito = true; p.regimeFiscal = null;
      }
    });
    var blocos = [];
    periodos.forEach(function (p) {
      var chaveAtual = blocoKey(p), ultimo = blocos[blocos.length - 1];
      if (ultimo && ultimo.chave === chaveAtual && ultimo.cnpjRaiz === p.cnpjRaiz && mesSeguinte(ultimo.fim, p.competencia)) {
        ultimo.fim = p.competencia;
        unir(ultimo.fontesFiscal, p.fontesFiscal); unir(ultimo.fontesContribuicao, p.fontesContribuicao);
      }
      else blocos.push({ chave: chaveAtual, cnpjRaiz: p.cnpjRaiz, inicio: p.competencia, fim: p.competencia,
        regimeFiscal: p.regimeFiscal, regimesPossiveis: p.regimesPossiveis.slice(), regimeContribuicao: p.regimeContribuicao,
        fontesFiscal: p.fontesFiscal.slice(), fontesContribuicao: p.fontesContribuicao.slice(), conflito: p.conflito });
    });
    return { periodos: periodos, blocos: blocos, empresaAmbigua: false };
  }

  function intersecao(a, b) { return (a || []).filter(function (v) { return (b || []).indexOf(v) >= 0; }); }
  function avaliarTese(tese, timeline, perfil, regras) {
    var trs = regras || (root && root.TesesRegras);
    var ps = timeline && timeline.periodos || [], aplicaveis = [], indeterminados = [], fora = [];
    ps.forEach(function (p) {
      var c = { perfil: perfil || {} }, regimeConhecido = false;
      if (p.regimeFiscal && !p.conflito) { c.regime = p.regimeFiscal; regimeConhecido = true; }
      if (p.regimeContribuicao && p.regimeContribuicao !== 'nao_identificado') c.regimeContribuicao = p.regimeContribuicao;
      var av = trs ? trs.avaliar(tese, c) : { estado: 'verificar' };
      var esperadosContrib = tese.regimesContribuicao || [];
      if (p.conflito) indeterminados.push(p);
      else if (esperadosContrib.length && c.regimeContribuicao) {
        if (esperadosContrib.indexOf(c.regimeContribuicao) >= 0) aplicaveis.push(p);
        else if (c.regimeContribuicao === 'misto' && esperadosContrib.some(function (r) { return r === 'nao_cumulativo'; })) indeterminados.push(p);
        else fora.push(p);
      } else if (regimeConhecido) {
        if (av.estado === 'nao') fora.push(p); else aplicaveis.push(p);
      } else if (p.regimesPossiveis && p.regimesPossiveis.length) {
        var possiveis = intersecao(tese.regimes, p.regimesPossiveis);
        if (possiveis.length) indeterminados.push(p); else fora.push(p);
      } else indeterminados.push(p);
    });
    var geral = trs ? trs.avaliar(tese, { perfil: perfil || {} }) : { estado: 'verificar' };
    var estado = geral.estado === 'nao' ? 'nao' : (aplicaveis.length || indeterminados.length || !ps.length ? 'verificar' : 'nao');
    return { estado: estado, aplicaveis: aplicaveis, indeterminados: indeterminados, fora: fora,
      descricao: timeline && timeline.empresaAmbigua ? 'Documentos de mais de um CNPJ na fila; analisar cada empresa separadamente' : descrever(aplicaveis, indeterminados, fora) };
  }
  function mesFmt(c) { return c ? c.slice(5, 7) + '/' + c.slice(0, 4) : ''; }
  function intervalos(lista) {
    if (!lista.length) return '';
    var cs = lista.map(function (p) { return p.competencia; }).sort();
    var out = [], ini = cs[0], fim = cs[0];
    for (var i = 1; i < cs.length; i++) {
      if (mesSeguinte(fim, cs[i])) fim = cs[i];
      else { out.push(mesFmt(ini) + (fim !== ini ? ' a ' + mesFmt(fim) : '')); ini = fim = cs[i]; }
    }
    out.push(mesFmt(ini) + (fim !== ini ? ' a ' + mesFmt(fim) : ''));
    return out.join(', ');
  }
  function descrever(aplicaveis, indeterminados, fora) {
    var out = [];
    if (aplicaveis.length) out.push('regime compatível observado em ' + intervalos(aplicaveis));
    if (indeterminados.length) out.push('regime/segregação por competência a conferir em ' + intervalos(indeterminados));
    if (fora.length) out.push('regime incompatível com a tese em ' + intervalos(fora));
    return out.join('; ') || 'sem competência de regime identificada';
  }
  function rotuloFiscal(regime) { return ROTULOS_FISCAIS[regime] || regime || 'Regime empresarial não identificado'; }
  function rotuloContrib(regime) { return ROTULOS_CONTRIB[regime] || ROTULOS_CONTRIB.nao_identificado; }

  var api = { VERSAO: '1.0.0', consolidar: consolidar, avaliarTese: avaliarTese,
    rotuloFiscal: rotuloFiscal, rotuloContribuicao: rotuloContrib, meses: meses };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RegimePeriodos = api;
})(typeof window !== 'undefined' ? window : globalThis);
