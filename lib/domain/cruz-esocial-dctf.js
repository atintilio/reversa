/*
 * Reversa Tax — cruzamento da contribuição patronal apurada no eSocial (motor-esocial.js) com o débito
 * previdenciário declarado na DCTFWeb (motor-dctfweb.js), por CNPJ raiz e competência.
 *
 * Entrada:
 *   esocial: resultado de MotorEsocial.apurar(lidos, opts)
 *   dctfs:   débitos consolidados por CNPJ e competência (saída de MotorDctfWeb.consolidar(lidos))
 *
 * Total patronal do eSocial (por competência): soma de `porCompetencia` das teses de contribuição sobre rubricas
 *   (TESES_CONTRIBUICAO). Valor = base × alíquota já aplicada pelo motor: CPP 20% + RAT×FAP + terceiros.
 *   Ficam de fora: INSS do segurado (T074, T088), revisões de FAP/RAT (T009, T010, T061), duplicidades e
 *   recolhimentos já feitos (T089–T096), regime alternativo (T085) e demais teses de exclusão de base.
 *   Rubricas sem tese associada não entram: o total é um piso, não a contribuição integral devida.
 *
 * Total previdenciário da DCTFWeb (por competência): soma de `valor` (débito apurado) dos códigos
 *   previdenciários patronais (PREV_CODIGOS, ou grupo "CONTRIBUIÇÃO PREVIDENCIÁRIA"). Fonte dos códigos:
 *   Manual DCTFWeb jan/2025, p. 76 (grupo "Previdenciária Patronal"): 1138-04, 1138-01, 1646-01.
 *   Os códigos de segurados (1082-01, 1099-01; SEGURADO_CODIGOS) são excluídos desta comparação.
 *   Ressalva: vigência confirmada só pelo manual de jan/2025.
 *
 * Situação, por CNPJ raiz e competência (tolerância de R$ 0,01):
 *   confere       eSocial = DCTFWeb
 *   dctf_maior    DCTFWeb > eSocial
 *   esocial_maior eSocial > DCTFWeb
 *   sem_dctf      eSocial com valor e nenhum débito previdenciário na DCTFWeb
 *   sem_esocial   débito previdenciário na DCTFWeb em competência que o eSocial não cobre
 * Competência sem valor nos dois lados não gera linha.
 *
 * Funciona no navegador (window.CruzEsocialDctf) e no Node (module.exports).
 */
(function (root) {
  'use strict';
  var VERSAO = '0.1.0';
  var TOLERANCIA_CENTAVOS = 1; // R$ 0,01

  // Códigos previdenciários PATRONAIS da DCTFWeb, grupo "Previdenciária Patronal" do Manual DCTFWeb (jan/2025), p. 76:
  //   1138-04 (CP patronal, contribuintes individuais, já usado nos dados de teste de tests/motor-dctfweb.test.js),
  //   1138-01 e 1646-01. Vigência confirmada só pelo manual de jan/2025: conferir antes de uso em produção.
  var PREV_CODIGOS = ['1138-04', '1138-01', '1646-01'];
  // Débitos de segurados: NÃO entram na comparação patronal, mesmo que o grupo/descrição case com PREV_GRUPO.
  var SEGURADO_CODIGOS = ['1082-01', '1099-01'];
  var PREV_GRUPO = /CONTRIBUI[ÇC][ÃA]O PREVIDENCI/i;

  // Teses do motor-esocial.js (núcleo e extra) que somam a contribuição patronal apurada.
  var TESES_CONTRIBUICAO = ['T004', 'T005', 'T006', 'T007', 'T028', 'T059', 'T062', 'T063', 'T064', 'T065', 'T066', 'T067', 'T068', 'T069', 'T071', 'T072', 'T073', 'T076'];

  var SITUACOES = ['confere', 'dctf_maior', 'esocial_maior', 'sem_dctf', 'sem_esocial'];

  function cent(v) { return Math.round(Number(v || 0) * 100); }
  function reais(c) { return Math.round(c) / 100; }
  function soma(lista) { return lista.reduce(function (s, x) { return s + x; }, 0); }

  function raizDoCnpj(c) { return String(c || '').replace(/\D/g, '').slice(0, 8); }

  // Débito previdenciário: pelo código (já no formato NNNN-NN) ou pelo grupo/descrição do tributo.
  function ehPrevidenciario(d) {
    if (!d) return false;
    var codigo = String(d.codigo || '');
    if (SEGURADO_CODIGOS.indexOf(codigo) >= 0) return false;
    if (PREV_CODIGOS.indexOf(codigo) >= 0) return true;
    return PREV_GRUPO.test(String(d.grupo || '')) || PREV_GRUPO.test(String(d.descricao || ''));
  }

  // Meses (AAAA-MM) de início a fim, inclusive.
  function intervaloMeses(ini, fim) {
    var out = [];
    if (!ini || !fim || !/^\d{4}-\d{2}$/.test(ini) || !/^\d{4}-\d{2}$/.test(fim)) return out;
    var a = +ini.slice(0, 4), m = +ini.slice(5, 7), fa = +fim.slice(0, 4), fm = +fim.slice(5, 7);
    while (a < fa || (a === fa && m <= fm)) {
      out.push(a + '-' + (m < 10 ? '0' : '') + m);
      m++; if (m > 12) { m = 1; a++; }
    }
    return out;
  }

  // Total patronal do eSocial por competência, em centavos.
  function totalEsocial(esocial, teses) {
    var porComp = {}, usadas = [], avisos = [];
    var lista = (esocial && esocial.teses) || [];
    lista.forEach(function (t) {
      if (teses.indexOf(t.id) < 0) return;
      usadas.push(t.id);
      (t.porCompetencia || []).forEach(function (p) {
        porComp[p.competencia] = (porComp[p.competencia] || 0) + cent(p.valor);
      });
    });
    return { porComp: porComp, usadas: usadas, avisos: avisos };
  }

  // Débito previdenciário da DCTFWeb por raiz e competência, em centavos.
  function totalDctf(dctfs) {
    var mapa = {}, avisos = [];
    (dctfs || []).forEach(function (c) {
      if (!c || !c.cnpj || !c.competencia) return;
      if (c.erros && c.erros.length) return;
      var prev = (c.debitos || []).filter(ehPrevidenciario);
      if (!prev.length) return;
      var k = raizDoCnpj(c.cnpj) + '|' + c.competencia;
      var e = mapa[k] = mapa[k] || { raiz: raizDoCnpj(c.cnpj), competencia: c.competencia, cents: 0, cnpjs: [], codigos: [] };
      if (e.cnpjs.indexOf(c.cnpj) < 0) e.cnpjs.push(c.cnpj);
      prev.forEach(function (d) {
        e.cents += cent(d.valor);
        if (e.codigos.indexOf(d.codigo) < 0) e.codigos.push(d.codigo);
      });
    });
    return { mapa: mapa, avisos: avisos };
  }

  function cruzarEsocialComDctf(entrada) {
    entrada = entrada || {};
    var esocial = entrada.esocial || null;
    var dctfs = entrada.dctfs || [];
    var teses = Array.isArray(entrada.teses) && entrada.teses.length ? entrada.teses : TESES_CONTRIBUICAO;
    var avisos = [];

    var raiz = esocial && esocial.empregador ? raizDoCnpj(esocial.empregador.cnpjRaiz) : '';
    var bloqueado = !!(esocial && esocial.escopo && esocial.escopo.ok === false);
    var cobertura = [];
    if (!esocial) avisos.push('Sem apuração do eSocial: nenhuma competência coberta.');
    else if (!raiz) avisos.push('eSocial sem CNPJ raiz (empregador.cnpjRaiz): o cruzamento não identifica o contribuinte.');
    else if (bloqueado) avisos.push('Apuração do eSocial bloqueada por escopo (' + (esocial.escopo.motivo || 'regime fora do escopo') + '): nenhuma competência coberta.');
    else if (esocial.periodo) cobertura = intervaloMeses(esocial.periodo.inicio, esocial.periodo.fim);

    var te = raiz && !bloqueado ? totalEsocial(esocial, teses) : { porComp: {}, usadas: [], avisos: [] };
    var td = totalDctf(dctfs);
    var coberta = {}; cobertura.forEach(function (c) { coberta[c] = 1; });

    // Competências com algum valor de um dos lados, por raiz.
    var chaves = {};
    Object.keys(td.mapa).forEach(function (k) { chaves[k] = 1; });
    if (raiz && !bloqueado) cobertura.forEach(function (c) { chaves[raiz + '|' + c] = 1; });

    var linhas = Object.keys(chaves).sort().map(function (k) {
      var partes = k.split('|'), r = partes[0], comp = partes[1];
      var d = td.mapa[k] || null;
      var dctfCent = d ? d.cents : null;
      var emEsocial = !!(raiz && r === raiz && coberta[comp]);
      var eCent = emEsocial ? (te.porComp[comp] || 0) : null;
      var linha = { cnpjRaiz: r, cnpjs: d ? d.cnpjs : [], competencia: comp, codigosDctf: d ? d.codigos : [],
        esocial: eCent == null ? null : reais(eCent), dctf: dctfCent == null ? null : reais(dctfCent), diferenca: null, situacao: null };
      if (!emEsocial && dctfCent != null) linha.situacao = 'sem_esocial';
      else if (emEsocial && dctfCent == null) {
        if (eCent > TOLERANCIA_CENTAVOS || eCent < -TOLERANCIA_CENTAVOS) linha.situacao = 'sem_dctf';
        else return null;
      } else if (emEsocial && dctfCent != null) {
        var diff = eCent - dctfCent;
        linha.diferenca = reais(diff);
        if (Math.abs(diff) <= TOLERANCIA_CENTAVOS) linha.situacao = 'confere';
        else linha.situacao = diff > 0 ? 'esocial_maior' : 'dctf_maior';
      } else return null;
      if (linha.situacao === 'sem_dctf') linha.diferenca = reais(eCent);
      if (linha.situacao === 'sem_esocial') linha.diferenca = reais(-dctfCent);
      return linha;
    }).filter(Boolean);

    var resumo = { competencias: linhas.length, esocial: 0, dctf: 0 };
    SITUACOES.forEach(function (s) { resumo[s] = 0; });
    linhas.forEach(function (l) {
      resumo[l.situacao]++;
      resumo.esocial = reais(cent(resumo.esocial) + cent(l.esocial || 0));
      resumo.dctf = reais(cent(resumo.dctf) + cent(l.dctf || 0));
    });

    if (raiz && !bloqueado && cobertura.length && !Object.keys(te.porComp).length) avisos.push('eSocial sem teses de contribuição sobre rubricas: o total patronal do eSocial está zerado nas competências cobertas.');
    if (raiz && !bloqueado) avisos.push('Total do eSocial é um piso: rubricas sem tese associada não entram na soma.');

    return {
      versao: VERSAO,
      tolerancia: reais(TOLERANCIA_CENTAVOS),
      premissas: {
        // Valores dependem de premissas do motor: CPP 20% fixo; terceiros 5,8% estimado (salvo opts do motor); RAT×FAP do S-1005.
        dependeDePremissa: true,
        cpp: esocial && esocial.premissas ? esocial.premissas.cpp : null,
        terceiros: esocial && esocial.premissas ? esocial.premissas.terceiros : null,
        teses: teses.slice(),
        tesesUsadas: te.usadas,
        codigosDctf: PREV_CODIGOS.slice(),
        pagamento: 'nao-confirmado' // o eSocial estima o devido; a DCTFWeb é a declaração
      },
      cnpjRaiz: raiz || null,
      linhas: linhas,
      resumo: resumo,
      avisos: avisos.concat(te.avisos, td.avisos).filter(function (a, i, arr) { return arr.indexOf(a) === i; })
    };
  }

  var api = { VERSAO: VERSAO, TESES_CONTRIBUICAO: TESES_CONTRIBUICAO, PREV_CODIGOS: PREV_CODIGOS, ehPrevidenciario: ehPrevidenciario,
    cruzarEsocialComDctf: cruzarEsocialComDctf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CruzEsocialDctf = api;
})(typeof self !== 'undefined' ? self : this);
