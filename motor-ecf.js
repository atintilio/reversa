/*
 * Reversa Tax — motor da ECF: lê a ECF (Lucro Real trimestral) e estima o IRPJ/CSLL pago a maior
 * por despesas dedutíveis que foram adicionadas à base como "não dedutíveis".
 *
 * Registros lidos (leiaute 12 do Manual de Orientacao da ECF, Ato Cofis 02/2026):
 *   0000 (empresa: CNPJ no campo 04, DT_INI/DT_FIN nos campos 10 e 11),
 *   M030/N030 (periodo: DT_INI, DT_FIN, PER_APUR),
 *   M300/M350 (resultado, adicoes e exclusoes: CODIGO, DESCRICAO, TIPO_LANCAMENTO, VALOR no campo 06),
 *   N500/N650 (base), N630/N670 (imposto a pagar: VALOR no campo 04).
 *
 * Regra (tese "despesa dedutível adicionada por erro"), aprovada pelo André em 19/10/2026:
 *   Classes de adição pela descrição (palavras-chave), sempre listadas para conferência humana:
 *     - dedutível adicionada por erro: provisão de férias e 13º salário; perdas no recebimento de créditos;
 *       multas contratuais compensatórias.
 *     - indedutível, adição correta (controle): multas punitivas fiscais e de trânsito; doações sem amparo legal;
 *       despesas particulares de sócios.
 *     - sem classe reconhecida: não entra no cálculo; vai para "a classificar" pela equipe técnica.
 *   Valor = IRPJ recalculado (15% + adicional de 10% sobre o que passa de R$ 60 mil por trimestre) e CSLL (9%)
 *   sobre a base reduzida pela despesa. Valor nominal, sem a atualização pela Selic.
 *   Prazo: 5 anos do pagamento (CTN, art. 168, I).
 *   A base legal exata de cada tipo de despesa deve ser confirmada pela equipe técnica antes de ir ao relatório do cliente.
 * Funciona no navegador (window.MotorEcf) e no Node (module.exports).
 */
(function (root) {
  'use strict';
  var VERSAO = '0.1.0';

  // ------------------------------------------------------------------ catálogo de leiaute
  var CATALOGO_ECF = null;
  try {
    if (typeof require === 'function') {
      CATALOGO_ECF = require('./lib/sped/leiautes/ecf.json');
    } else if (typeof root !== 'undefined' && root.CATALOGO_ECF) {
      CATALOGO_ECF = root.CATALOGO_ECF;
    }
  } catch (e) { /* catálogo não disponível — usará posições hardcoded como fallback */ }

  var posMap = {};
  var catalogoAvisos = [];
  if (CATALOGO_ECF && CATALOGO_ECF.registros) {
    Object.keys(CATALOGO_ECF.registros).forEach(function (reg) {
      var campos = CATALOGO_ECF.registros[reg].campos;
      if (!Array.isArray(campos)) return;
      posMap[reg] = {};
      campos.forEach(function (c) { if (c && c.nome && c.pos) posMap[reg][c.nome] = c.pos; });
    });
  } else {
    catalogoAvisos.push('Catálogo ECF (ecf.json) não carregado; usando posições de campo hardcoded. Atualize o leiaute manualmente se a Receita alterar o registro.');
  }

  function p(reg, campo, fallback) {
    return (posMap[reg] && posMap[reg][campo]) ? posMap[reg][campo] : fallback;
  }
  function dataSped(v) { v = String(v || '').replace(/\D/g, ''); return v.length === 8 ? v.slice(0, 4) + '-' + v.slice(4, 6) + '-' + v.slice(6, 8) : ''; }
  var ALIQ_IRPJ = 0.15, ADIC_IRPJ = 0.10, LIMITE_ADIC_MES = 20000, ALIQ_CSLL = 0.09;

  // Ordem importa: o primeiro que casa vence. "revisar" e "indedutivel" vêm antes das dedutíveis.
  var CLASSES = [
    { classe: 'revisar', tipo: 'Reversão (exige análise humana)', re: /REVERS[ÃA]O/i },
    { classe: 'indedutivel', tipo: 'Provisão de contingência', re: /CONTING[ÊE]NCI/i },
    { classe: 'indedutivel', tipo: 'Multas punitivas fiscais e de trânsito', re: /MULTAS?.*(PUNITIV|FISCA|TR[ÂA]NSITO)/i },
    { classe: 'indedutivel', tipo: 'Doações sem amparo legal', re: /DOA[ÇC](Ã|A|Õ|O)(O|ES)?.*SEM/i },
    { classe: 'indedutivel', tipo: 'Despesas particulares de sócios', re: /PARTICULARES?.*S[ÓO]CIOS?/i },
    { classe: 'dedutivel', tipo: 'Provisão de férias e 13º salário', re: /PROVIS[AÃ]O.*(F[ÉE]RIAS|13\s*[ºo°]?\s*SAL)|F[ÉE]RIAS.*13\s*[ºo°]?\s*SAL/i },
    { classe: 'dedutivel', tipo: 'Perdas no recebimento de créditos', re: /^(?!.*PROVIS)\s*PERDAS?.*(RECEBIMENTO|CLIENTES|DUPLICATAS)/i },
    { classe: 'dedutivel', tipo: 'Multas contratuais compensatórias', re: /MULTAS?.*(CONTRATUA|COMPENSAT[ÓO]RIA)/i }
  ];

  // "1.234,56" → 1234.56; "1234.56" (ponto decimal) → 1234.56; ambíguo → NaN (o leitor avisa)
  function num(s) {
    s = String(s == null ? '' : s).trim();
    if (!s) return 0;
    if (s.indexOf(',') >= 0) return parseFloat(s.replace(/\./g, '').replace(',', '.')) || 0;
    if (/^-?\d+\.\d{1,2}$/.test(s)) return parseFloat(s);
    return parseFloat(s.replace(/\./g, '')) || 0;
  }
  function r2(v) { return Math.round(v * 100) / 100; }
  function irpj(base) { return r2(Math.max(0, base) * ALIQ_IRPJ + Math.max(0, base - LIMITE_ADIC_MES * 3) * ADIC_IRPJ); }
  function csll(base) { return r2(Math.max(0, base) * ALIQ_CSLL); }
  function classificar(desc) {
    for (var i = 0; i < CLASSES.length; i++) if (CLASSES[i].re.test(desc)) return CLASSES[i];
    return null;
  }
  // FIM_TRI[i] = fim do trimestre i+1 em aaaammdd (usado como fallback quando não há M030)
  var FIM_TRI = ['0331', '0630', '0930', '1231']; // mmdd; combina com e.ano para formar aaaammdd
  // ECF usa aaaammdd; extrai ano e mês, retorna último dia do mês seguinte (vencimento estimado)
  function fimMesSeguinte(dtFin) { // aaaammdd → 'aaaa-mm-dd' do último dia do mês seguinte
    dtFin = String(dtFin || '').replace(/\D/g, ''); // aceita aaaammdd (bruto) ou aaaa-mm-dd (ISO)
    var ano = +dtFin.slice(0, 4), mes = +dtFin.slice(4, 6);
    // Date.UTC(ano, mes+1, 0): mês mes+1 em índice 0-based = mes seguinte 1-based; dia 0 = último dia anterior
    var d = new Date(Date.UTC(ano, mes + 1, 0));
    return isNaN(d) ? null : d.toISOString().slice(0, 10);
  }
  function ehTrimestral(cod) { return /^(T0[1-4]|00[1-4])$/.test(String(cod || '')); }

  // ------------------------------------------------------------------ leiaute 12
  // Posicoes do Manual de Orientacao da ECF (leiaute 12, Ato Cofis 02/2026):
  //   0000       : 1 REG | 2 NOME_ESC | 3 COD_VER | 4 CNPJ | 5 NOME | 6 IND_SIT_INI_PER
  //                | 7 SIT_ESPECIAL | 8 PAT_REMAN_CIS | 9 DT_SIT_ESP | 10 DT_INI | 11 DT_FIN
  //                | 12 RETIFICADORA | 13 NUM_REC | 14 TIP_ECF
  //   M030 / N030: 1 REG | 2 DT_INI | 3 DT_FIN | 4 PER_APUR (T01..T04, A00, A01..)
  //   M300 / M350: 1 REG | 2 CODIGO | 3 DESCRICAO | 4 TIPO_LANCAMENTO (R/L/A/E)
  //                | 5 IND_RELACAO | 6 VALOR | 7 HIST_LAN_LAL
  //   N500/N630/N650/N670: 1 REG | 2 CODIGO | 3 DESCRICAO | 4 VALOR
  // As tabelas dinamicas oficiais (M300A, M300R, M300B, M300C, M350A...) dizem:
  //   TIPO_LANCAMENTO "L" = linha de resultado (Lucro Liquido Antes do IRPJ / Lucro Antes da CSLL);
  //   "R" = linha de grupo ou total (ATIVIDADE GERAL, ADICOES, EXCLUSOES);
  //   "A" = adicao; "E" = exclusao.
  var RE_LUCRO_IRPJ = /LUCRO\s*L[IÍ]QUIDO\s*ANTES\s*DO\s*IRPJ/i;
  var RE_LUCRO_CSLL = /LUCRO\s*ANTES\s*DA\s*CSLL/i;
  var RE_ADICOES = /^ADI[ÇC][ÕO]ES$/i;
  var RE_EXCLUSOES = /^EXCLUS[ÕO]ES$/i;
  var FORMA_TRIB_ECF = {
    '1': { texto: 'Lucro Real', regimes: ['real'] },
    '2': { texto: 'Lucro Real ou Arbitrado', regimes: ['real', 'arbitrado'] },
    '3': { texto: 'Lucro Presumido ou Real', regimes: ['presumido', 'real'] },
    '4': { texto: 'Lucro Presumido, Real ou Arbitrado', regimes: ['presumido', 'real', 'arbitrado'] },
    '5': { texto: 'Lucro Presumido', regimes: ['presumido'] },
    '6': { texto: 'Lucro Arbitrado', regimes: ['arbitrado'] },
    '7': { texto: 'Lucro Presumido ou Arbitrado', regimes: ['presumido', 'arbitrado'] },
    '8': { texto: 'Imune do IRPJ', regimes: ['imune'] },
    '9': { texto: 'Isento do IRPJ', regimes: ['isento'] }
  };

  function lerEcf(texto, nome) {
    var out = { arquivo: nome || '', tipo: 'ecf', cnpj: '', empresa: '', ano: null, formaTrib: '', formaTribPer: '', formaApuracao: '', regimeFiscal: null, regimesPossiveis: [], trimestres: [], avisos: catalogoAvisos.slice(), periodos: [] };
    var linhas = String(texto || '').split(/\r?\n/), q = -1, tri = null, ponto = false;
    var n500 = [], n630 = [], n650 = [], n670 = [];
    function novoTrimestre() {
      q++;
      return out.trimestres[q] = { n: q + 1, resultado: null, adicoes: [], adicoesItens: 0,
        exclusoes: 0, exclusoesItens: 0, adicoesIrpjTotal: null,
        resultadoCsll: null, adicoesCsll: [], adicoesCsllItens: 0,
        exclusoesCsll: 0, exclusoesCsllItens: 0, adicoesCsllTotal: null,
        pagoIrpj: 0, pagoCsll: 0, baseIrpj: 0, baseCsll: 0 };
    }
    linhas.forEach(function (ln) {
      var f = ln.split('|');
      if (f.length < 3 || f[0] !== '') return;
      var reg = f[1];
      if (reg === 'M300' || reg === 'M350' || reg === 'N500' || reg === 'N650' || reg === 'N630' || reg === 'N670') {
        var idxValor = (reg === 'M300' || reg === 'M350') ? p(reg, 'VALOR', 6) : p(reg, 'VALOR', 4);
        if (/\d\.\d{1,2}$/.test(f[idxValor] || '')) ponto = true;
      }
      if (reg === '0000') {
        // 0000: pos4=CNPJ | pos5=NOME | pos10=DT_INI | pos11=DT_FIN | pos3=COD_VER (para LECF check)
        out.empresa = f[p('0000', 'NOME', 5)] || '';
        out.cnpj = (f[p('0000', 'CNPJ', 4)] || '').replace(/\D/g, '');
        out.dtIni = dataSped(f[p('0000', 'DT_INI', 10)]); out.dtFin = dataSped(f[p('0000', 'DT_FIN', 11)]);
        out.ano = +String(out.dtFin || '').slice(0, 4) || null;
        out.retificadora = /^(?:S|1|SIM)$/i.test(f[p('0000', 'RETIFICADORA', 12)] || '');
        if (f[p('0000', 'NOME_ESC', 2)] !== 'LECF') out.avisos.push('O arquivo não é uma ECF (registro 0000 sem LECF).');
      } else if (reg === '0010') {
        // O leiaute varia entre versões; localiza FORMA_TRIB pelo par com FORMA_APUR (A/T).
        var posForma = p('0010', 'FORMA_TRIB', 5);
        for (var k = 3; k <= 7; k++) if (/^[1-9]$/.test(f[k] || '') && /^[AT]$/.test(f[k + 1] || '')) { posForma = k; break; }
        out.formaTrib = f[posForma] || '';
        out.formaApuracao = f[posForma + 1] === 'A' ? 'anual' : f[posForma + 1] === 'T' ? 'trimestral' : '';
        out.formaTribPer = f[p('0010', 'FORMA_TRIB_PER', 7)] || '';
        var forma = FORMA_TRIB_ECF[out.formaTrib];
        out.regimesPossiveis = forma ? forma.regimes.slice() : [];
        out.regimeFiscal = forma && forma.regimes.length === 1 ? forma.regimes[0] : null;
        out.regimeFiscalTexto = forma ? forma.texto : 'Forma de tributação não identificada';
        if (!forma) out.avisos.push('Registro 0010 sem FORMA_TRIB reconhecida; regime empresarial não identificado pela ECF.');
        else if (forma.regimes.length > 1) out.avisos.push('ECF informa enquadramento combinado (' + forma.texto + '); a forma por período precisa ser conferida antes de atribuir regime a cada competência.');
      } else if (reg === 'M030' || reg === 'N030') {
        // M030/N030: pos2=DT_INI | pos3=DT_FIN | pos4=PER_APUR
        out.periodos.push({ cod: f[p(reg, 'PER_APUR', 4)] || '', ini: dataSped(f[p(reg, 'DT_INI', 2)]), fin: dataSped(f[p(reg, 'DT_FIN', 3)]), bloco: reg });
      } else if (reg === 'M300' || reg === 'M350') {
        // M300/M350: pos2=CODIGO | pos3=DESCRICAO | pos4=TIPO_LANCAMENTO | pos5=IND_RELACAO | pos6=VALOR
        var codigo = f[p(reg, 'CODIGO', 2)] || '', desc = (f[p(reg, 'DESCRICAO', 3)] || '').trim(), tipo = (f[p(reg, 'TIPO_LANCAMENTO', 4)] || '').trim().toUpperCase(), valor = num(f[p(reg, 'VALOR', 6)]);
        var cs = reg === 'M350';
        if (tipo === 'L' && (cs ? RE_LUCRO_CSLL.test(desc) : RE_LUCRO_IRPJ.test(desc))) {
          // linha de resultado. O trimestre foi aberto pela linha "ATIVIDADE GERAL" (M300);
          // sem ela (tabelas M300B/M300C), e a propria linha de resultado que abre o trimestre.
          if (cs) {
            if (!tri) tri = novoTrimestre();
            tri.resultadoCsll = valor;
          } else {
            if (!tri || tri.resultado !== null) tri = novoTrimestre();
            tri.resultado = valor;
          }
          return;
        }
        if (tipo === 'R' && !cs && /ATIVIDADE GERAL/i.test(desc)) {
          // a linha "ATIVIDADE GERAL" (codigo 1) abre o trimestre do M300
          if (!tri || tri.resultado !== null || tri.adicoesIrpjTotal !== null || tri.adicoes.length) tri = novoTrimestre();
          return;
        }
        if (!tri) tri = novoTrimestre();
        if (tipo === 'R') {
          if (RE_ADICOES.test(desc)) { if (cs) tri.adicoesCsllTotal = valor; else tri.adicoesIrpjTotal = valor; }
          else if (RE_EXCLUSOES.test(desc)) { if (cs) tri.exclusoesCsll = valor; else tri.exclusoes = valor; }
          return; // ATIVIDADE GERAL e as demais linhas de grupo nao tem valor proprio
        }
        if (tipo === 'A') {
          var item = { cod: codigo, descricao: desc, valor: valor };
          if (cs) { tri.adicoesCsll.push(item); tri.adicoesCsllItens += valor; } else { tri.adicoes.push(item); tri.adicoesItens += valor; }
          return;
        }
        if (tipo === 'E') {
          // exclusao: o manual traz o valor com sinal negativo; o motor soma o modulo
          if (cs) tri.exclusoesCsllItens += Math.abs(valor);
          else tri.exclusoesItens += Math.abs(valor);
          return;
        }
      } else if (reg === 'N500' || reg === 'N650' || reg === 'N630' || reg === 'N670') {
        // N500/N630/N650/N670: pos2=CODIGO | pos3=DESCRICAO | pos4=VALOR
        var reg2 = { cod: f[p(reg, 'CODIGO', 2)] || '', descricao: (f[p(reg, 'DESCRICAO', 3)] || '').trim(), valor: num(f[p(reg, 'VALOR', 4)]) };
        if (reg === 'N500') n500.push(reg2);
        else if (reg === 'N650') n650.push(reg2);
        else if (reg === 'N630') n630.push(reg2);
        else n670.push(reg2);
      }
    });
    // As bases e os impostos a pagar vem na ordem dos periodos (1 por trimestre).
    function aplica(lista, fn) {
      lista.forEach(function (it, i) { var t = out.trimestres[i]; if (t) fn(t, it); });
    }
    // N500: codigo 1 = base do IRPJ (o codigo 2 e a base apos compensacao de prejuizos)
    aplica(n500, function (t, it) { if (it.cod === '1') t.baseIrpj = it.valor; });
    // N650: codigo 1 = base da CSLL
    aplica(n650, function (t, it) { if (it.cod === '1') t.baseCsll = it.valor; });
    // N630: "IMPOSTO DE RENDA A PAGAR" (codigo 26 na tabela A; 23 nas tabelas B e C)
    aplica(n630, function (t, it) {
      if (/A\s*PAGAR/i.test(it.descricao) || it.cod === '26' || it.cod === '23') t.pagoIrpj = it.valor;
    });
    // N670: "CSLL A PAGAR" (codigo 21)
    aplica(n670, function (t, it) {
      if (/CSLL\s*A\s*PAGAR/i.test(it.descricao) || it.cod === '21') t.pagoCsll = it.valor;
    });
    // Os periodos: o Bloco M (M030) e o Bloco N (N030) repetem os mesmos periodos; usa o M030.
    var periodosM = out.periodos.filter(function (p) { return p.bloco === 'M030'; });
    if (periodosM.length) out.periodos = periodosM;
    if (ponto) out.avisos.push('Há valores com ponto decimal (ex.: 1234.56): foram lidos como decimais; confira o arquivo.');
    if (!out.cnpj) out.avisos.push('Registro 0000 não encontrado ou sem CNPJ.');
    if (!out.trimestres.length) out.avisos.push('Nenhum trimestre (M300/N630) encontrado: a ECF pode não ser do Lucro Real trimestral.');
    return out;
  }

  function apurar(ecfs, opts) {
    opts = opts || {};
    var hojeStr = (opts.hoje ? new Date(opts.hoje) : new Date()).toISOString().slice(0, 10);
    var avisos = [], teses = [], aClassificar = [], conferencia = [], mantidas = [], revisao = [], total = { irpj: 0, csll: 0, valor: 0, valorNoPrazo: 0 };
    var linhas = [], vistos = {};
    // mesma empresa e ano enviados duas vezes (original + retificadora): vale o último, sem dobrar
    var lista = [];
    (ecfs || []).forEach(function (e) {
      var k = e.cnpj + '|' + e.ano;
      if (e.cnpj && e.ano && vistos[k] !== undefined) { avisos.push(e.arquivo + ': mesma empresa e ano de "' + lista[vistos[k]].arquivo + '"; vale o último arquivo enviado, sem somar duas vezes.'); lista[vistos[k]] = e; }
      else { vistos[k] = lista.length; lista.push(e); }
    });
    lista.forEach(function (e) {
      (e.avisos || []).forEach(function (a) { avisos.push(e.arquivo + ': ' + a); });
      e.trimestres.forEach(function (t) {
        var rot = e.arquivo + ' ' + t.n + 'º trimestre';
        var per = e.periodos[t.n - 1];
        if (per && !ehTrimestral(per.cod)) { revisao.push({ arquivo: e.arquivo, trimestre: t.n, motivo: 'período não trimestral (M030 ' + per.cod + ')' }); avisos.push(rot + ': o período não é trimestral (M030 ' + per.cod + '); a ECF anual/estimativa não é calculada por este motor.'); return; }
        if (!per) avisos.push(rot + ': sem período M030; usei o fim de trimestre padrão para o prazo.');
        var adicIrpj = t.adicoesIrpjTotal == null ? t.adicoesItens : t.adicoesIrpjTotal;
        var adicCsll = t.adicoesCsllTotal == null ? (t.adicoesCsllItens || adicIrpj) : t.adicoesCsllTotal;
        var exclIrpj = t.exclusoes || t.exclusoesItens;
        var exclCsll = t.exclusoesCsll || t.exclusoesCsllItens || exclIrpj;
        var base = (t.resultado || 0) + adicIrpj - exclIrpj;
        var baseCs = (t.resultadoCsll == null ? (t.resultado || 0) : t.resultadoCsll) + adicCsll - exclCsll;
        var irpjCalc = irpj(base), csllCalc = csll(baseCs);
        var ok = Math.abs(irpjCalc - t.pagoIrpj) < 0.01 && Math.abs(csllCalc - t.pagoCsll) < 0.01;
        conferencia.push({ ano: e.ano, trimestre: t.n, base: r2(base), baseCsll: r2(baseCs), irpjCalculado: irpjCalc, irpjDeclarado: t.pagoIrpj, csllCalculada: csllCalc, csllDeclarada: t.pagoCsll, confere: ok });
        var somaDet = t.adicoes.reduce(function (s, a) { return s + a.valor; }, 0);
        if (t.adicoes.length && t.adicoesIrpjTotal != null && Math.abs(somaDet - t.adicoesIrpjTotal) > 0.01) avisos.push(rot + ': as adições detalhadas não somam o total declarado.');
        if (!t.adicoes.length && adicIrpj > 0) { avisos.push(rot + ': as adições vêm sem detalhe (só o total de R$ ' + t.adicoesIrpjTotal.toFixed(2) + '); não há como identificar despesa dedutível.'); return; }
        // classifica os itens do IRPJ (M300) e, em separado, os da CSLL (M350; sem M350 detalhado, usa os do IRPJ)
        function separar(itensBase) {
          var indev = 0, itens = [];
          itensBase.forEach(function (a) {
            var c = classificar(a.descricao);
            if (!c || c.classe === 'revisar') { aClassificar.push({ arquivo: e.arquivo, ano: e.ano, trimestre: t.n, descricao: a.descricao, valor: a.valor, motivo: c ? c.tipo : 'descrição não reconhecida' }); return; }
            if (c.classe === 'dedutivel') { indev += a.valor; itens.push({ descricao: a.descricao, tipo: c.tipo, valor: a.valor }); }
            else if (itensBase === t.adicoes) mantidas.push({ arquivo: e.arquivo, ano: e.ano, trimestre: t.n, descricao: a.descricao, tipo: c.tipo, valor: a.valor });
          });
          return { indev: indev, itens: itens };
        }
        var si = separar(t.adicoes);
        if (!si.indev) return;
        if (!ok || !t.pagoIrpj) { revisao.push({ arquivo: e.arquivo, trimestre: t.n, motivo: 'imposto declarado não confere com o recalculado' }); avisos.push(rot + ': o imposto declarado não confere com o recalculado pela base (ou não há pagamento); o trimestre não entrou no valor — confira antes de usar.'); return; }
        var detCs = t.adicoesCsll.length ? t.adicoesCsll : t.adicoes;
        var sc = detCs === t.adicoes ? si : separar(detCs);
        var dIrpj = Math.min(r2(irpjCalc - irpj(base - si.indev)), t.pagoIrpj), dCsll = Math.min(r2(csllCalc - csll(baseCs - sc.indev)), t.pagoCsll);
        var venc = (per && fimMesSeguinte(per.fin)) || fimMesSeguinte((e.ano || '') + FIM_TRI[t.n - 1]);
        if (!venc) { avisos.push(rot + ': sem data para calcular o prazo; trimestre não entrou no valor.'); return; }
        var limite = new Date(venc); limite.setUTCFullYear(limite.getUTCFullYear() + 5);
        var prazoLimite = limite.toISOString().slice(0, 10), noPrazo = hojeStr <= prazoLimite, valor = r2(dIrpj + dCsll);
        if (valor <= 0) return;
        linhas.push({ arquivo: e.arquivo, cnpj: e.cnpj, ano: e.ano, trimestre: t.n, baseOriginal: r2(base), despesaIndevida: r2(si.indev), itens: si.itens, irpj: dIrpj, csll: dCsll, valor: valor, vencimentoEstimado: venc, prazoLimite: prazoLimite, noPrazo: noPrazo });
        total.irpj += dIrpj; total.csll += dCsll; total.valor += valor; if (noPrazo) total.valorNoPrazo += valor;
      });
    });
    if (linhas.length) teses.push({ id: 'ECF-DEDUT', nome: 'Despesas dedutíveis adicionadas indevidamente ao lucro real (IRPJ/CSLL)', tributo: 'IRPJ/CSLL', linhas: linhas, valor: r2(total.valor), valorNoPrazo: r2(total.valorNoPrazo) });
    return {
      versao: VERSAO, teses: teses, total: { irpj: r2(total.irpj), csll: r2(total.csll), valor: r2(total.valor), valorNoPrazo: r2(total.valorNoPrazo) },
      aClassificar: aClassificar, adicoesMantidas: mantidas, revisao: revisao, conferencia: conferencia, avisos: avisos.filter(function (a, i) { return avisos.indexOf(a) === i; }),
      premissas: { irpj: ALIQ_IRPJ, adicional: ADIC_IRPJ, limiteAdicionalTrimestre: LIMITE_ADIC_MES * 3, csll: ALIQ_CSLL, selic: 'não aplicada (valores nominais)' }
    };
  }

  var api = { VERSAO: VERSAO, lerEcf: lerEcf, apurar: apurar, classificar: classificar, irpj: irpj, csll: csll };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MotorEcf = api;
})(typeof self !== 'undefined' ? self : this);
