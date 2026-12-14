/*
 * Reversa — motor de apuração (v0.2)
 * Leitura da EFD-Contribuições e apuração das teses de PIS/COFINS para
 * empresas do Lucro Real (não cumulativo) e do Lucro Presumido (cumulativo).
 *
 * Teses calculadas:
 *   tema69      Exclusão do ICMS destacado da base (STF, Tema 69)           -> soma no recuperável
 *   monofasico  Revenda de produtos monofásicos tributada por engano         -> soma no recuperável
 *   icmsSt      Exclusão do ICMS-ST da base do substituído (STJ, Tema 1125) -> soma no recuperável
 *   insumos     Levantamento de entradas sem crédito (STJ, Temas 779/780)   -> potencial a validar
 *   lei14592    Crédito tomado sobre ICMS após 05/2023 (só Lucro Real)      -> risco (passivo)
 *
 * Em monitoramento: Tema 118, Tema 1067, Tema 1093 e PERSE. O PERSE exige
 * dados de habilitação, atividade e vigência que não existem na EFD isolada.
 *
 * Todos os valores monetários em CENTAVOS (inteiros).
 * Funciona no navegador (window.MotorCreditos) e no Node (module.exports).
 */
(function (root) {
  'use strict';

  var VERSAO_MOTOR = '0.3.0';

  // ---------------------------------------------------------------- utilidades

  /**
   * "1234,56" -> 123456 (centavos). Vazio -> 0.
   * Formato do SPED: vírgula decimal, sem separador de milhar. Tolerâncias (sinalizadas por `aviso`, se informado):
   *   "1234.56" / "1234.5" (sem vírgula, ponto com 1 ou 2 casas) -> lido como DECIMAL  (aviso 'pontoDecimal')
   *   "1.234" (sem vírgula, ponto com 3 casas)                    -> lido como milhar, como antes (aviso 'pontoAmbiguo')
   * @param {string} txt
   * @param {function(string, string)=} aviso  chamado com (tipo, texto original)
   */
  function centavos(txt, aviso) {
    if (txt === undefined || txt === null) return 0;
    var s = String(txt).trim();
    if (s === '') return 0;
    var n;
    if (s.indexOf(',') < 0 && /^[-+]?\d+\.\d{1,2}$/.test(s)) {
      if (aviso) aviso('pontoDecimal', s);
      n = Number(s);
    } else {
      if (aviso && s.indexOf(',') < 0 && /^[-+]?\d+\.\d{3}(\.\d{3})*$/.test(s)) aviso('pontoAmbiguo', s);
      n = Number(s.replace(/\./g, '').replace(',', '.'));
    }
    if (!isFinite(n)) throw new Error('Valor numérico inválido: "' + txt + '"');
    return Math.round(n * 100);
  }

  /** "1,6500" -> 1.65 (alíquota percentual). */
  function aliquota(txt) {
    if (txt === undefined || txt === null || String(txt).trim() === '') return 0;
    var n = Number(String(txt).trim().replace(',', '.'));
    if (!isFinite(n)) throw new Error('Alíquota inválida: "' + txt + '"');
    return n;
  }

  /** "12,50000" -> 12.5 (quantidade). */
  function quantidade(txt) {
    if (txt === undefined || txt === null || String(txt).trim() === '') return 0;
    var n = Number(String(txt).trim().replace(/\./g, '').replace(',', '.'));
    if (!isFinite(n)) throw new Error('Quantidade inválida: "' + txt + '"');
    return n;
  }

  /** "31012024" -> {iso:"2024-01-31", ano:2024, mes:1} */
  function data(txt) {
    var s = String(txt || '').trim();
    if (!/^\d{8}$/.test(s)) return null;
    var d = +s.slice(0, 2), m = +s.slice(2, 4), a = +s.slice(4, 8);
    return { iso: a + '-' + s.slice(2, 4) + '-' + s.slice(0, 2), ano: a, mes: m, dia: d };
  }

  function competencia(d) {
    return d ? d.ano + '-' + (d.mes < 10 ? '0' : '') + d.mes : '?';
  }

  // Estima o marco prescricional pelo vencimento de PIS/COFINS (dia 25 do mês seguinte);
  // sem comprovante de pagamento, a data efetiva precisa ser confirmada no DOCI.
  function possivelmentePrescrito(comp, hoje) {
    var m = /^(\d{4})-(\d{2})$/.exec(String(comp || ''));
    if (!m) return true;
    var limite = new Date(+m[1], +m[2], 25, 23, 59, 59, 999);
    limite.setFullYear(limite.getFullYear() + 5);
    return limite < hoje;
  }

  /** Divide a linha "|REG|A|B|" em ["REG","A","B"]. */
  function campos(linha) {
    var p = linha.split('|');
    if (p.length < 3 || p[0] !== '') return null;
    if (p[p.length - 1] === '' || p[p.length - 1] === '\r') p.pop();
    p.shift();
    return p;
  }

  function soDigitos(s) { return String(s || '').replace(/\D/g, ''); }
  function sufixoCfop(cfop) { return String(cfop || '').slice(-3); }

  // ---------------------------------------------------------- layout (campos)
  // Índices 0-based conforme o Guia Prático da EFD-Contribuições.
  // Esta tabela é a RESERVA (usada só se o catálogo oficial não estiver carregado) e a referência
  // do teste de paridade. O leiaute que o motor usa vem do catálogo oficial:
  // lib/sped/leiautes/leiaute-efd-contribuicoes.js, gerado do catálogo oficial (Guia Prático v1.35)
  // por scripts/gera-leiautes-motor.js. Mesmo índice, nome oficial do catálogo.
  var L_LEGADO = {
    '0000': { COD_VER: 1, TIPO_ESCRIT: 2, IND_SIT_ESP: 3, NUM_REC_ANT: 4, DT_INI: 5, DT_FIN: 6, NOME: 7, CNPJ: 8, UF: 9, COD_MUN: 10 },
    '0110': { COD_INC_TRIB: 1, IND_APRO_CRED: 2, COD_TIPO_CONT: 3, IND_REG_CUM: 4 },
    '0111': { REC_BRU_NCUM_TRIB_MI: 1, REC_BRU_NCUM_NT_MI: 2, REC_BRU_NCUM_EXP: 3, REC_BRU_CUM: 4, REC_BRU_TOTAL: 5 },
    'M105': { NAT_BC_CRED: 1, CST_PIS: 2, VL_BC_PIS_TOT: 3, VL_BC_PIS_CUM: 4, VL_BC_PIS_NC: 5, VL_BC_PIS: 6 },
    '0140': { COD_EST: 1, NOME: 2, CNPJ: 3 },
    '0150': { COD_PART: 1, NOME: 2, COD_PAIS: 3, CNPJ: 4, CPF: 5 },
    '0200': { COD_ITEM: 1, DESCR_ITEM: 2, UNID_INV: 5, TIPO_ITEM: 6, COD_NCM: 7, EX_IPI: 8 },
    'C010': { CNPJ: 1, IND_ESCRI: 2 },
    'C100': { IND_OPER: 1, IND_EMIT: 2, COD_PART: 3, COD_MOD: 4, COD_SIT: 5, SER: 6, NUM_DOC: 7, CHV_NFE: 8, DT_DOC: 9, DT_E_S: 10, VL_DOC: 11, VL_DESC: 13, VL_MERC: 15, VL_ICMS: 21, VL_PIS: 25, VL_COFINS: 26 },
    'C170': { NUM_ITEM: 1, COD_ITEM: 2, DESCR_COMPL: 3, QTD: 4, UNID: 5, VL_ITEM: 6, VL_DESC: 7, CST_ICMS: 9, CFOP: 10,
              VL_BC_ICMS: 12, ALIQ_ICMS: 13, VL_ICMS: 14, VL_BC_ICMS_ST: 15, ALIQ_ST: 16, VL_ICMS_ST: 17, VL_IPI: 23,
              CST_PIS: 24, VL_BC_PIS: 25, ALIQ_PIS: 26, VL_PIS: 29, CST_COFINS: 30, VL_BC_COFINS: 31, ALIQ_COFINS: 32, VL_COFINS: 35 },
    'C180': { COD_MOD: 1, DT_DOC_INI: 2, DT_DOC_FIN: 3, COD_ITEM: 4, COD_NCM: 5, EX_IPI: 6, VL_TOT_ITEM: 7 },
    'C181': { CST: 1, CFOP: 2, VL_ITEM: 3, VL_DESC: 4, VL_BC: 5, ALIQ: 6, VL_TRIB: 9 },
    'C185': { CST: 1, CFOP: 2, VL_ITEM: 3, VL_DESC: 4, VL_BC: 5, ALIQ: 6, VL_TRIB: 9 },
    'M100': { COD_CRED: 1, IND_CRED_ORI: 2, VL_CRED: 7, VL_CRED_DISP: 11, IND_DESC_CRED: 12, VL_CRED_DESC: 13, SLD_CRED: 14 },
    'M500': { COD_CRED: 1, IND_CRED_ORI: 2, VL_CRED: 7, VL_CRED_DISP: 11, IND_DESC_CRED: 12, VL_CRED_DESC: 13, SLD_CRED: 14 },
    // ---- Bloco A: notas fiscais de serviços (NFS-e) — VL_ISS para o Tema 118.
    'A010': { CNPJ: 1 },
    'A100': { IND_OPER: 1, IND_EMIT: 2, COD_PART: 3, COD_SIT: 4, SER: 5, SUB: 6, NUM_DOC: 7, CHV_NFSE: 8, DT_DOC: 9, DT_EXE_SERV: 10, VL_DOC: 11,
              IND_PGTO: 12, VL_DESC: 13, VL_BC_PIS: 14, VL_PIS: 15, VL_BC_COFINS: 16, VL_COFINS: 17, VL_PIS_RET: 18, VL_COFINS_RET: 19, VL_ISS: 20 },
    // ---- Bloco F e apuração M (Guia Prático da EFD-Contribuições; REG = índice 0). Ver nota de fontes abaixo.
    'F010': { CNPJ: 1 },
    'F100': { IND_OPER: 1, COD_PART: 2, COD_ITEM: 3, DT_OPER: 4, VL_OPER: 5, CST_PIS: 6, VL_BC_PIS: 7, ALIQ_PIS: 8, VL_PIS: 9,
              CST_COFINS: 10, VL_BC_COFINS: 11, ALIQ_COFINS: 12, VL_COFINS: 13, NAT_BC_CRED: 14, IND_ORIG_CRED: 15, COD_CTA: 16, COD_CCUS: 17, DESC_DOC_OPER: 18 },
    'F120': { NAT_BC_CRED: 1, IDENT_BEM_IMOB: 2, IND_ORIG_CRED: 3, IND_UTIL_BEM_IMOB: 4, VL_OPER_DEP: 5, PARC_OPER_NAO_BC_CRED: 6,
              CST_PIS: 7, VL_BC_PIS: 8, ALIQ_PIS: 9, VL_PIS: 10, CST_COFINS: 11, VL_BC_COFINS: 12, ALIQ_COFINS: 13, VL_COFINS: 14, COD_CTA: 15, COD_CCUS: 16, DESC_BEM_IMOB: 17 },
    'F130': { NAT_BC_CRED: 1, IDENT_BEM_IMOB: 2, IND_ORIG_CRED: 3, IND_UTIL_BEM_IMOB: 4, MES_OPER_AQUIS: 5, VL_OPER_AQUIS: 6, PARC_OPER_NAO_BC_CRED: 7, VL_BC_CRED: 8, IND_NR_PARC: 9,
              CST_PIS: 10, VL_BC_PIS: 11, ALIQ_PIS: 12, VL_PIS: 13, CST_COFINS: 14, VL_BC_COFINS: 15, ALIQ_COFINS: 16, VL_COFINS: 17, COD_CTA: 18, COD_CCUS: 19, DESC_BEM_IMOB: 20 },
    'F150': { NAT_BC_CRED: 1, VL_TOT_EST: 2, EST_IMP: 3, VL_BC_EST: 4, VL_BC_MEN_EST: 5, CST_PIS: 6, ALIQ_PIS: 7, VL_CRED_PIS: 8,
              CST_COFINS: 9, ALIQ_COFINS: 10, VL_CRED_COFINS: 11, DESC_EST: 12, COD_CTA: 13 },
    'F500': { VL_REC_CAIXA: 1, CST_PIS: 2, VL_DESC_PIS: 3, VL_BC_PIS: 4, ALIQ_PIS: 5, VL_PIS: 6, CST_COFINS: 7, VL_DESC_COFINS: 8, VL_BC_COFINS: 9, ALIQ_COFINS: 10, VL_COFINS: 11, COD_MOD: 12, CFOP: 13, COD_CTA: 14, INFO_COMPL: 15 },
    'F510': { VL_REC_CAIXA: 1, CST_PIS: 2, VL_DESC_PIS: 3, QUANT_BC_PIS: 4, ALIQ_PIS_QUANT: 5, VL_PIS: 6, CST_COFINS: 7, VL_DESC_COFINS: 8, QUANT_BC_COFINS: 9, ALIQ_COFINS_QUANT: 10, VL_COFINS: 11, COD_MOD: 12, CFOP: 13, COD_CTA: 14, INFO_COMPL: 15 },
    'F550': { VL_REC_COMP: 1, CST_PIS: 2, VL_DESC_PIS: 3, VL_BC_PIS: 4, ALIQ_PIS: 5, VL_PIS: 6, CST_COFINS: 7, VL_DESC_COFINS: 8, VL_BC_COFINS: 9, ALIQ_COFINS: 10, VL_COFINS: 11, COD_MOD: 12, CFOP: 13, COD_CTA: 14, INFO_COMPL: 15 },
    'F560': { VL_REC_COMP: 1, CST_PIS: 2, VL_DESC_PIS: 3, QUANT_BC_PIS: 4, ALIQ_PIS_QUANT: 5, VL_PIS: 6, CST_COFINS: 7, VL_DESC_COFINS: 8, QUANT_BC_COFINS: 9, ALIQ_COFINS_QUANT: 10, VL_COFINS: 11, COD_MOD: 12, CFOP: 13, COD_CTA: 14, INFO_COMPL: 15 },
    // M200 (PIS) e M600 (COFINS) têm o mesmo leiaute; M210 e M610 também (a alíquota/base mudam só de nome).
    'M200': { VL_TOT_CONT_NC_PER: 1, VL_TOT_CRED_DESC: 2, VL_TOT_CRED_DESC_ANT: 3, VL_TOT_CONT_NC_DEV: 4, VL_RET_NC: 5, VL_OUT_DED_NC: 6, VL_CONT_NC_REC: 7,
              VL_TOT_CONT_CUM_PER: 8, VL_RET_CUM: 9, VL_OUT_DED_CUM: 10, VL_CONT_CUM_REC: 11, VL_TOT_CONT_REC: 12 },
    'M210': { COD_CONT: 1, VL_REC_BRT: 2, VL_BC_CONT: 3, VL_AJUS_ACRES_BC: 4, VL_AJUS_REDUC_BC: 5, VL_BC_CONT_AJUS: 6, ALIQ: 7, QUANT_BC: 8, ALIQ_QUANT: 9,
              VL_CONT_APUR: 10, VL_AJUS_ACRES: 11, VL_AJUS_REDUC: 12, VL_CONT_DIFER: 13, VL_CONT_DIFER_ANT: 14, VL_CONT_PER: 15 },
    // Bloco 1: controle de creditos fiscais (Guia Pratico v1.35, registro 1100 e 1500).
    // A chave do registro e PER_APU_CRED + ORIG_CRED + CNPJ_SUC + COD_CRED.
    '1100': { PER_APU_CRED: 1, ORIG_CRED: 2, CNPJ_SUC: 3, COD_CRED: 4, VL_CRED_APU: 5, VL_CRED_EXT_APU: 6,
              VL_TOT_CRED_APU: 7, VL_CRED_DESC_PA_ANT: 8, VL_CRED_PER_PA_ANT: 9, VL_CRED_DCOMP_PA_ANT: 10,
              SD_CRED_DISP_EFD: 11, VL_CRED_DESC_EFD: 12, VL_CRED_PER_EFD: 13, VL_CRED_DCOMP_EFD: 14,
              VL_CRED_TRANS: 15, VL_CRED_OUT: 16, SLD_CRED_FIM: 17 },
    '9999': { QTD_LIN: 1 }
  };
  L_LEGADO.M600 = L_LEGADO.M200; L_LEGADO.M610 = L_LEGADO.M210;
  var LEIAUTE_CATALOGO = (typeof module !== 'undefined' && module.exports)
    ? require('./lib/sped/leiautes/leiaute-efd-contribuicoes.js')
    : (root.SPED_LEIAUTE_EFD_CONTRIBUICOES || null);
  var LEIAUTE_PADRAO = LEIAUTE_CATALOGO || L_LEGADO;
  ['F500', 'F510', 'F550', 'F560'].forEach(function (reg) {
    if (!LEIAUTE_PADRAO[reg]) LEIAUTE_PADRAO[reg] = L_LEGADO[reg];
  });
  // FONTES (confirmadas nesta sessão): nomes e ordem dos campos de F100, F120, F130, F150, M200, M210, M600 e M610 conferidos na
  // reprodução do leiaute do Guia Prático (documentacao.senior.com.br, "Leiaute - SPED Contribuições", bloco F e bloco M) e no índice
  // do Guia Prático v1.34 (registros e páginas). O PDF oficial da RFB não pôde ser baixado do ambiente (proxy bloqueou); as posições
  // também conferem com as 12 EFD reais de teste (F100 com 18 campos após REG, M200 com 12, M210 com 15).
  // NÃO CONFIRMADO: o nome do campo 19 do F100 aparece como DESC_COMPL na reprodução e DESC_DOC_OPER no pedido; a posição é a mesma.
  // NÃO CONFIRMADO: domínio de IND_OPER no F100 (usado: 0 = crédito, 1 = receita/contribuição; outros valores vão para "outras operações")
  //   e a Tabela 4.3.7 (NAT_BC_CRED) completa; só 05 e 06 foram rotuladas, a partir das 12 EFD de teste e do enunciado.
  var MIN_CAMPOS = { '0000': 11, '0140': 4, '0200': 9, 'C010': 3, 'C100': 27, 'C170': 36, 'C180': 8, 'C181': 10, 'C185': 10, 'M100': 15, 'M500': 15,
                       // Mínimos permissivos (só até os campos que o motor usa), para não perder registros com cauda truncada.
                       'A010': 2, 'A100': 21,
                       'F010': 2, 'F100': 15, 'F120': 15, 'F130': 18, 'F150': 12, 'F500': 16, 'F510': 16, 'F550': 16, 'F560': 16, 'M200': 13, 'M210': 12, 'M600': 13, 'M610': 12 };
  var NAT_BC_CRED_ROTULO = { '05': 'Aluguéis de prédios locados de pessoa jurídica', '06': 'Aluguéis de máquinas e equipamentos locados de pessoa jurídica' };
  var NAT_ALUGUEL = { '05': 1, '06': 1 };
  var SIT_ROTULO = { '02': 'documento cancelado', '03': 'escrituração extemporânea de documento cancelado', '04': 'documento denegado', '05': 'numeração inutilizada' };

  var REGIME = { '1': 'Não cumulativo', '2': 'Cumulativo', '3': 'Misto (não cumulativo e cumulativo)' };
  var SIT_VALIDAS = { '00': 1, '01': 1, '06': 1, '07': 1, '08': 1 };
  var CST_TRIBUTADOS = { '01': 1, '02': 1 };
  // CST de crédito de PIS/COFINS (Tabela 4.3.3/4.3.4): 50 a 66
  function CST_CREDITO(c) { var n = parseInt(c, 10); return n >= 50 && n <= 66; }
  var CST_ENTRADA_COM_CREDITO = { '50': 1, '51': 1, '52': 1, '53': 1, '54': 1, '55': 1, '56': 1 };
  var CST_ENTRADA_SEM_CREDITO = { '70': 1, '71': 1, '72': 1, '73': 1, '74': 1, '75': 1, '98': 1, '99': 1 };

  // Saídas de mercadoria adquirida de terceiros (revenda). Últimos 3 dígitos do CFOP.
  var CFOP_REVENDA = { '102': 1, '104': 1, '106': 1, '108': 1, '110': 1, '114': 1, '117': 1, '119': 1, '123': 1, '403': 1, '405': 1, '655': 1, '656': 1, '667': 1 };
  // Entradas típicas de insumo, frete, serviço e consumo (candidatas ao levantamento de insumos).
  var CFOP_INSUMO = { '101': 1, '111': 1, '116': 1, '120': 1, '122': 1, '126': 1, '128': 1, '351': 1, '352': 1, '353': 1, '354': 1, '356': 1, '407': 1, '556': 1, '653': 1, '933': 1 };

  var ALIQ_NC = { pis: 1.65, cofins: 7.6 };
  var RE_VT = /VALE[ .\-]?TRANSP|\bVT\b|AUXILIO[ -]TRANSPORTE/;
  var INICIO_LEI_14592 = '2023-05';   // MP 1.159/2023 (efeitos a partir de 01/05/2023), convertida na Lei 14.592/2023

  // ---------------------------------------------- tabela inicial de monofásicos
  // Prefixos de NCM. É uma tabela de PARTIDA: o resultado sai como "a conferir NCM a NCM".
  var MONOFASICOS = [
    { grupo: 'Farmacêuticos', base: 'Lei 10.147/2000, art. 1º, I, "a"',
      prefixos: ['3001', '3003', '3004', '3002101', '3002102', '3002103', '3002201', '3002202', '30029020', '30029092', '30029099', '30051010', '3006301', '3006302', '30066000'],
      excecoes: ['30039056', '30049046'] },
    { grupo: 'Perfumaria e higiene pessoal', base: 'Lei 10.147/2000, art. 1º, I, "b"',
      prefixos: ['3303', '3304', '3305', '3306', '3307', '34011190', '34012010', '96032100'], excecoes: [] },
    { grupo: 'Pneus e câmaras de ar', base: 'Lei 10.485/2002, art. 5º',
      prefixos: ['4011', '4013'], excecoes: [] },
    // Anexo I da Lei 10.485/2002 (texto compilado do Planalto). "NCM:EX" = só com o Ex da TIPI informado no EX_IPI.
    { grupo: 'Autopeças (Anexo I)', base: 'Lei 10.485/2002, art. 3º, § 2º, e Anexo I',
      prefixos: ['40161010', '40169990:03,05', '6813', '70071100', '70072100', '70091000', '73201000:01', '83012000', '83023000',
        '84073390', '84073490', '84082', '840991', '840999', '841330', '84139100:01', '84148021', '84148022', '84152', '84212300', '84213100',
        '84314100', '84314200', '84339090', '84818099:01,02', '848310', '84832000', '848330', '848340', '848350', '850520', '85071000', '8511',
        '851220', '85123000', '851240', '85129000', '85272', '85365090:01', '853910', '85443000', '870600', '8707', '8708',
        '90292010', '90299010', '90303921', '90318040', '9032892', '91040000', '94012000'], excecoes: [] },
    // Anexo II: a peça só é monofásica quando destinada às máquinas e veículos listados (84.29, 8433, 87.01 a 87.06...).
    { grupo: 'Autopeças (Anexo II, conferir aplicação)', base: 'Lei 10.485/2002, art. 3º, § 2º, e Anexo II',
      prefixos: ['4009', '8431', '84089090', '84122110', '84122190', '84123110', '84136019', '84148019', '84149039', '84329000',
        '84811000', '84812090', '84818092', '848360', '85011019'], excecoes: [] }
  ];

  function classificarMonofasico(ncm, exIpi, extras) {
    var n = soDigitos(ncm);
    if (n.length < 4) return null;
    for (var i = 0; i < MONOFASICOS.length; i++) {
      var g = MONOFASICOS[i];
      if (g.excecoes.some(function (e) { return n.indexOf(e) === 0; })) return null;
      if (g.grupo.indexOf('Perfumaria') === 0 && n.indexOf('34011190') === 0 && soDigitos(exIpi) === '01') return null;
      if (g.prefixos.some(function (p) {
        var x = p.split(':'); if (n.indexOf(x[0]) !== 0) return false;
        return !x[1] || x[1].split(',').indexOf(soDigitos(exIpi).padStart(2, '0')) >= 0; // código com Ex: só vale com o Ex da TIPI
      })) return { grupo: g.grupo, base: g.base };
    }
    for (var j = 0; j < (extras || []).length; j++) {
      var p = soDigitos(extras[j]);
      if (p.length >= 4 && n.indexOf(p) === 0) return { grupo: 'Incluído pelo usuário (' + p + ')', base: 'Tabela complementar informada pelo usuário' };
    }
    return null;
  }

  // ------------------------------------------------- resumos do bloco F e da apuração M

  function somaCst(mapa, cst, vlOper, bc, vl) {
    var k = cst || '(vazio)';
    var o = mapa[k] || (mapa[k] = { lancamentos: 0, vlOper: 0, base: 0, valor: 0 });
    o.lancamentos++; o.vlOper += vlOper; o.base += bc; o.valor += vl;
  }

  /**
   * Resume os registros do bloco F; estimativas de teses usam somente cruzamentos descritos em apurar().
   *   receitas : F100 com IND_OPER = 1, por CST de PIS e de COFINS (VL_OPER, base e contribuição)
   *   creditos : F100 (IND_OPER = 0), F120, F130 e F150, por NAT_BC_CRED
   *   aluguel  : subtotal dos créditos com NAT_BC_CRED 05 e 06
   */
  function resumirBlocoF(F) {
    var tiposConsolidados = ['F500', 'F510', 'F550', 'F560'];
    var r = {
      presente: !!(F.f100.length || F.f120.length || F.f130.length || F.f150.length || tiposConsolidados.some(function (reg) { return F[reg.toLowerCase()].length; })),
      registros: { F100: F.f100.length, F120: F.f120.length, F130: F.f130.length, F150: F.f150.length, F500: F.f500.length, F510: F.f510.length, F550: F.f550.length, F560: F.f560.length },
      receitas: { lancamentos: 0, vlOper: 0, pis: 0, cofins: 0, porCstPis: {}, porCstCofins: {} },
      creditos: { lancamentos: 0, pis: 0, cofins: 0, porNat: {} },
      aluguel: { pis: 0, cofins: 0, base: 0 },
      outrasOperacoes: { lancamentos: 0, vlOper: 0 },
      consolidados: { porRegistro: {}, linhas: [] }
    };
    function credito(nat, origem, base, pis, cofins) {
      var k = nat || '(sem NAT_BC_CRED)';
      var o = r.creditos.porNat[k] || (r.creditos.porNat[k] = { natBcCred: nat, rotulo: NAT_BC_CRED_ROTULO[nat] || null, lancamentos: 0, base: 0, pis: 0, cofins: 0, origens: { F100: 0, F120: 0, F130: 0, F150: 0 } });
      o.lancamentos++; o.base += base; o.pis += pis; o.cofins += cofins; o.origens[origem]++;
      r.creditos.lancamentos++; r.creditos.pis += pis; r.creditos.cofins += cofins;
      if (NAT_ALUGUEL[nat]) { r.aluguel.pis += pis; r.aluguel.cofins += cofins; r.aluguel.base += base; }
    }
    F.f100.forEach(function (x) {
      if (x.indOper === '1') {
        r.receitas.lancamentos++; r.receitas.vlOper += x.vlOper; r.receitas.pis += x.vlPis; r.receitas.cofins += x.vlCofins;
        somaCst(r.receitas.porCstPis, x.cstPis, x.vlOper, x.bcPis, x.vlPis);
        somaCst(r.receitas.porCstCofins, x.cstCofins, x.vlOper, x.bcCofins, x.vlCofins);
      } else if (x.indOper === '0') credito(x.natBcCred, 'F100', x.bcPis, x.vlPis, x.vlCofins);
      else { r.outrasOperacoes.lancamentos++; r.outrasOperacoes.vlOper += x.vlOper; }
    });
    F.f120.forEach(function (x) { credito(x.natBcCred, 'F120', x.bcPis, x.vlPis, x.vlCofins); });
    F.f130.forEach(function (x) { credito(x.natBcCred, 'F130', x.bcPis, x.vlPis, x.vlCofins); });
    F.f150.forEach(function (x) { credito(x.natBcCred, 'F150', x.vlBcEst, x.vlCredPis, x.vlCredCofins); });
    tiposConsolidados.forEach(function (reg) {
      var linhas = F[reg.toLowerCase()];
      if (!linhas.length) return;
      var t = r.consolidados.porRegistro[reg] = { lancamentos: linhas.length, receita: 0, basePis: 0, pis: 0, baseCofins: 0, cofins: 0, quantidadePis: 0, quantidadeCofins: 0 };
      linhas.forEach(function (x) {
        t.receita += x.receita; t.pis += x.vlPis; t.cofins += x.vlCofins;
        t.basePis += x.basePis; t.baseCofins += x.baseCofins;
        t.quantidadePis += x.quantidadePis; t.quantidadeCofins += x.quantidadeCofins;
        r.consolidados.linhas.push(x);
      });
    });
    return r;
  }

  /** Resume M200/M210 (PIS) e M600/M610 (COFINS). `devido` = VL_TOT_CONT_REC (campo 13 do M200/M600). */
  function resumirApuracaoM(M, avisos) {
    function lado(cons, det, nome) {
      var o = { presente: cons.length > 0 || det.length > 0, consolidacao: null, detalhes: det, devido: 0, contribuicaoPeriodo: 0, creditosDescontados: 0, receitaBruta: 0, baseCalculo: 0 };
      if (cons.length) {
        var c = {};
        cons.forEach(function (x) { Object.keys(x).forEach(function (k) { if (k !== 'linha') c[k] = (c[k] || 0) + x[k]; }); });
        o.consolidacao = c; o.devido = c.VL_TOT_CONT_REC; o.creditosDescontados = c.VL_TOT_CRED_DESC;
        if (cons.length > 1 && avisos) avisos.push(cons.length + ' registros ' + nome + ' no mesmo arquivo: valores somados (o leiaute prevê um por período).');
      }
      det.forEach(function (d) { o.contribuicaoPeriodo += d.VL_CONT_PER; o.receitaBruta += d.VL_REC_BRT; o.baseCalculo += d.VL_BC_CONT; });
      return o;
    }
    var pis = lado(M.m200, M.m210, 'M200'), cofins = lado(M.m600, M.m610, 'M600');
    return { presente: pis.presente || cofins.presente, pis: pis, cofins: cofins };
  }

  // ------------------------------------------------------------------ parser

  /**
   * Lê o texto de uma EFD-Contribuições.
   * @returns {{arquivo, meta, itens, entradas, produtos, avisos, erros, estatisticas}}
   *   itens    = itens C170 de notas de SAÍDA válidas
   *   entradas = itens C170 de notas de ENTRADA válidas
   */
  /**
   * Lê um arquivo EFD-Contribuições.
   * opcoes.leiaute: mapa de leiaute alternativo (o teste de paridade usa a tabela antiga
   * para provar que o catálogo oficial não muda o resultado).
   */
  function lerEfdContribuicoes(texto, nomeArquivo, opcoes) {
    var L = (opcoes && opcoes.leiaute) || LEIAUTE_PADRAO;
    var res = {
      arquivo: nomeArquivo || '(sem nome)',
      meta: null, itens: [], entradas: [], consolidados: [], saldoCredito: { pis: 0, cofins: 0, registros: 0 }, creditosApropriados: { pis: 0, cofins: 0, registros: 0 }, rateio: { apropriacao: '', rec: null, m105: [], m505: [] }, produtos: 0, avisos: [], erros: [],
      estatisticas: { linhas: 0, registros: {}, c100Saida: 0, c100Entrada: 0, c100SaidaSemItens: 0, c100Ignorados: 0, consolidados: 0, itensSemNcm: 0 },
      // Bloco 1: posicao de creditos por competencia de origem (registros 1100 e 1500).
      creditosPosicao: [],
      // Credito apurado no periodo (M100 = PIS, M500 = Cofins): e o valor que o PER/DCOMP Web
      // pede na aba "Valores Apurados", por mes de apuracao e codigo de credito.
      creditosApurados: []
    };
    var linhas = texto.split(/\r?\n/);
    // arquivo transmitido (.txt do ReceitaNet) traz a assinatura PKCS#7 depois do |9999|: ela não é SPED
    for (var fim = 0; fim < linhas.length; fim++) if (linhas[fim].indexOf('|9999|') === 0) { linhas.length = fim + 1; break; }
    var part0150 = {}; // COD_PART -> CNPJ do participante (registro 0150)
    var estab = null, estab0140 = null, doc = null, docTemItem = false, qtd9999 = null, c180 = null;
    var cadastro = {};   // "cnpj|cod" e "*|cod" -> {ncm, descr, exIpi, unid}
    var estabF = null;
    var F = { f100: [], f120: [], f130: [], f150: [], f500: [], f510: [], f550: [], f560: [], a100: [] }, aNota = null;
    var M = { m200: [], m210: [], m600: [], m610: [] };
    var descartes = {};            // 'sit:02' / 'oper:2' -> {tipo, valor, notas, itens}
    var pontos = {}, ambiguos = {}; // registro -> {n, ex}
    function cv(t) {
      return centavos(t, function (tipo, txt) {
        var mapa = tipo === 'pontoDecimal' ? pontos : ambiguos;
        var o = mapa[reg] || (mapa[reg] = { n: 0, ex: txt });
        o.n++;
      });
    }

    function fecharDoc() {
      if (doc && doc.saida && doc.valida && !docTemItem) res.estatisticas.c100SaidaSemItens++;
      doc = null; docTemItem = false;
    }
    function produto(cod) {
      return cadastro[estab + '|' + cod] || cadastro['*|' + cod] || null;
    }
    function lerFConsolidado(reg, f, linha, cv) {
      var q = L[reg], monetario = reg === 'F500' || reg === 'F550';
      return {
        registro: reg, linha: linha, estabelecimento: estabF || '',
        receita: cv(f[q.VL_REC_CAIXA != null ? q.VL_REC_CAIXA : q.VL_REC_COMP]),
        cstPis: f[q.CST_PIS] || '', descontoPis: cv(f[q.VL_DESC_PIS]), basePis: monetario ? cv(f[q.VL_BC_PIS]) : 0,
        quantidadePis: monetario ? 0 : quantidade(f[q.QUANT_BC_PIS]), aliquotaPis: monetario ? aliquota(f[q.ALIQ_PIS]) : aliquota(f[q.ALIQ_PIS_QUANT]), vlPis: cv(f[q.VL_PIS]),
        cstCofins: f[q.CST_COFINS] || '', descontoCofins: cv(f[q.VL_DESC_COFINS]), baseCofins: monetario ? cv(f[q.VL_BC_COFINS]) : 0,
        quantidadeCofins: monetario ? 0 : quantidade(f[q.QUANT_BC_COFINS]), aliquotaCofins: monetario ? aliquota(f[q.ALIQ_COFINS]) : aliquota(f[q.ALIQ_COFINS_QUANT]), vlCofins: cv(f[q.VL_COFINS]),
        modelo: f[q.COD_MOD] || '', cfop: f[q.CFOP] || '', conta: f[q.COD_CTA] || '', informacao: f[q.INFO_COMPL] || ''
      };
    }

    for (var i = 0; i < linhas.length; i++) {
      var bruta = linhas[i];
      if (bruta.trim() === '') continue;
      var nLinha = i + 1;
      var f = campos(bruta);
      if (!f) { res.erros.push('Linha ' + nLinha + ': formato inválido (não começa com "|").'); continue; }
      var reg = f[0];
      res.estatisticas.linhas++;
      res.estatisticas.registros[reg] = (res.estatisticas.registros[reg] || 0) + 1;

      if (MIN_CAMPOS[reg] && f.length < MIN_CAMPOS[reg]) {
        res.erros.push('Linha ' + nLinha + ': registro ' + reg + ' com ' + f.length + ' campos (esperado ≥ ' + MIN_CAMPOS[reg] + ').');
        continue;
      }

      try {
        if (reg === '0000') {
          if (/^\d{8}$/.test(f[3])) {
            res.erros.push('Este arquivo parece ser uma EFD ICMS/IPI, não uma EFD-Contribuições.');
            return res;
          }
          var x = L['0000'];
          res.meta = {
            versaoLeiaute: f[x.COD_VER],
            retificadora: f[x.TIPO_ESCRIT] === '1',
            recAnterior: f[x.NUM_REC_ANT] || '',
            dtIni: data(f[x.DT_INI]), dtFin: data(f[x.DT_FIN]),
            nome: f[x.NOME], cnpj: f[x.CNPJ], uf: f[x.UF],
            regime: null, regimeCodigo: null
          };
          res.meta.competencia = competencia(res.meta.dtIni);
        } else if (reg === '0110') {
          if (res.meta) {
            res.meta.regimeCodigo = f[L['0110'].COD_INC_TRIB];
            res.rateio.apropriacao = f[L['0110'].IND_APRO_CRED] || '';
            res.meta.regime = REGIME[res.meta.regimeCodigo] || ('Código ' + f[1]);
          }
        } else if (reg === '0111') {
          var q = L['0111'];
          res.rateio.rec = { ncTrib: cv(f[q.REC_BRU_NCUM_TRIB_MI]), ncNt: cv(f[q.REC_BRU_NCUM_NT_MI]), ncExp: cv(f[q.REC_BRU_NCUM_EXP]), cum: cv(f[q.REC_BRU_CUM]), total: cv(f[q.REC_BRU_TOTAL]) };
        } else if (reg === 'M105' || reg === 'M505') {
          var q5 = L.M105;
          res.rateio[reg === 'M105' ? 'm105' : 'm505'].push({ natBcCred: f[q5.NAT_BC_CRED] || '', cst: f[q5.CST_PIS] || '', tot: cv(f[q5.VL_BC_PIS_TOT]), cum: cv(f[q5.VL_BC_PIS_CUM]), nc: cv(f[q5.VL_BC_PIS_NC]) });
        } else if (reg === '0140') {
          estab0140 = f[L['0140'].CNPJ] || null;
        } else if (reg === '0150') {
          var p0150 = L['0150'];
          if (f[p0150.COD_PART]) part0150[f[p0150.COD_PART]] = f[p0150.CNPJ] || null;
        } else if (reg === '0200') {
          var z = L['0200'];
          var info = { ncm: soDigitos(f[z.COD_NCM]), descr: f[z.DESCR_ITEM] || '', exIpi: f[z.EX_IPI] || '', unid: f[z.UNID_INV] || '' };
          cadastro[(estab0140 || '*') + '|' + f[z.COD_ITEM]] = info;
          if (!cadastro['*|' + f[z.COD_ITEM]]) cadastro['*|' + f[z.COD_ITEM]] = info;
          res.produtos++;
        } else if (reg === 'C010') {
          fecharDoc();
          estab = f[L.C010.CNPJ];
          if (f[L.C010.IND_ESCRI] === '1') {
            res.avisos.push('Estabelecimento ' + estab + ' escriturado de forma consolidada (C180/C181/C185): analisado apenas para monofásicos.');
          }
        } else if (reg === 'C180') {
          res.estatisticas.consolidados++;
          var q = L.C180, pc = produto(f[q.COD_ITEM]);
          c180 = { estab: estab, codItem: f[q.COD_ITEM], ncm: soDigitos(f[q.COD_NCM]) || (pc ? pc.ncm : ''), exIpi: f[q.EX_IPI] || (pc ? pc.exIpi : ''),
                   descricao: pc ? pc.descr : '', data: data(f[q.DT_DOC_INI]), porCfop: {} };
        } else if (reg === 'C181' || reg === 'C185') {
          res.estatisticas.consolidados++;
          if (!c180) { res.avisos.push('Linha ' + nLinha + ': ' + reg + ' sem C180 anterior — ignorado.'); continue; }
          var qc = L[reg], pis = reg === 'C181';
          var alvo = c180.porCfop[f[qc.CFOP]];
          if (!alvo) {
            alvo = c180.porCfop[f[qc.CFOP]] = { linha: nLinha, estab: c180.estab, doc: 'consolidado', serie: '', chave: '', data: c180.data ? c180.data.iso : '', item: '', codItem: c180.codItem,
              descricao: c180.descricao, ncm: c180.ncm, exIpi: c180.exIpi, qtd: 0, unid: '', cfop: f[qc.CFOP], cstIcms: '',
              vlItem: 0, vlDesc: 0, vlIcms: 0, vlIcmsSt: 0, vlIpi: 0, cstPis: '', bcPis: 0, aliqPis: 0, vlPis: 0, cstCofins: '', bcCofins: 0, aliqCofins: 0, vlCofins: 0, consolidado: true };
            res.consolidados.push(alvo);
          }
          if (pis) { alvo.cstPis = f[qc.CST]; alvo.vlItem = cv(f[qc.VL_ITEM]); alvo.vlDesc = cv(f[qc.VL_DESC]); alvo.bcPis = cv(f[qc.VL_BC]); alvo.aliqPis = aliquota(f[qc.ALIQ]); alvo.vlPis = cv(f[qc.VL_TRIB]); }
          else { alvo.cstCofins = f[qc.CST]; if (!alvo.vlItem) alvo.vlItem = cv(f[qc.VL_ITEM]); alvo.bcCofins = cv(f[qc.VL_BC]); alvo.aliqCofins = aliquota(f[qc.ALIQ]); alvo.vlCofins = cv(f[qc.VL_TRIB]); }
        } else if (reg === 'C190') {
          res.estatisticas.consolidados++;
        } else if (reg === 'M100' || reg === 'M500') {
          var qm = L[reg], sld = cv(f[qm.SLD_CRED]);
          res.saldoCredito[reg === 'M100' ? 'pis' : 'cofins'] += sld; res.saldoCredito.registros++;
          res.creditosApropriados[reg === 'M100' ? 'pis' : 'cofins'] += cv(f[qm.VL_CRED]); res.creditosApropriados.registros++; // créditos da própria escrituração (informativo)
          // crédito apurado no período (Guia v1.35): é o valor que o PER/DCOMP Web pede na aba
          // "Valores Apurados", por mês de apuração e código de crédito.
          res.creditosApurados.push({
            tributo: reg === 'M100' ? 'pis' : 'cofins',
            codCredito: f[qm.COD_CRED] || '',
            indCredOri: f[qm.IND_CRED_ORI] || '',
            vlCred: cv(f[qm.VL_CRED]),
            vlCredDisp: cv(f[qm.VL_CRED_DISP]),
            indDescCred: f[qm.IND_DESC_CRED] || '',
            vlCredDesc: cv(f[qm.VL_CRED_DESC]),
            sldCred: sld
          });
        } else if (reg === 'C100') {
          fecharDoc();
          var c = L.C100;
          var saida = f[c.IND_OPER] === '1';
          var entrada = f[c.IND_OPER] === '0';
          var sitOk = !!SIT_VALIDAS[f[c.COD_SIT]];
          doc = {
            linha: nLinha, estab: estab, numero: f[c.NUM_DOC], serie: f[c.SER], chave: f[c.CHV_NFE],
            modelo: f[c.COD_MOD], data: data(f[c.DT_DOC]), sit: f[c.COD_SIT],
            saida: saida, entrada: entrada, valida: sitOk
          };
          var motivoDescarte = !sitOk ? 'sit:' + (f[c.COD_SIT] || '(vazio)') : (!saida && !entrada ? 'oper:' + (f[c.IND_OPER] || '(vazio)') : null);
          if (motivoDescarte) {
            var dsc = descartes[motivoDescarte] || (descartes[motivoDescarte] = { tipo: motivoDescarte.slice(0, motivoDescarte.indexOf(':')), valor: motivoDescarte.slice(motivoDescarte.indexOf(':') + 1), notas: 0, itens: 0 });
            dsc.notas++;
            doc.descarte = motivoDescarte;
          }
          if (!sitOk) res.estatisticas.c100Ignorados++;
          else if (!saida && !entrada) res.estatisticas.c100Ignorados++;
          else if (saida) res.estatisticas.c100Saida++;
          else if (entrada) res.estatisticas.c100Entrada++;
        } else if (reg === 'C170') {
          if (!doc) { res.avisos.push('Linha ' + nLinha + ': C170 sem C100 anterior — ignorado.'); continue; }
          docTemItem = true;
          if (!doc.valida || !(doc.saida || doc.entrada)) { if (doc.descarte) descartes[doc.descarte].itens++; continue; }
          var k = L.C170;
          var prod = produto(f[k.COD_ITEM]);
          if (!prod || !prod.ncm) res.estatisticas.itensSemNcm++;
          var it = {
            linha: nLinha, linhaDoc: doc.linha, estab: doc.estab,
            doc: doc.numero, serie: doc.serie, chave: doc.chave, data: doc.data ? doc.data.iso : '',
            item: f[k.NUM_ITEM], codItem: f[k.COD_ITEM], descricao: prod ? prod.descr : '', ncm: prod ? prod.ncm : '', exIpi: prod ? prod.exIpi : '',
            qtd: quantidade(f[k.QTD]), unid: f[k.UNID] || '', cfop: f[k.CFOP], cstIcms: f[k.CST_ICMS] || '',
            vlItem: cv(f[k.VL_ITEM]), vlDesc: cv(f[k.VL_DESC]), vlIcms: cv(f[k.VL_ICMS]),
            vlIcmsSt: cv(f[k.VL_ICMS_ST]), vlIpi: cv(f[k.VL_IPI]),
            cstPis: f[k.CST_PIS], bcPis: cv(f[k.VL_BC_PIS]), aliqPis: aliquota(f[k.ALIQ_PIS]), vlPis: cv(f[k.VL_PIS]),
            cstCofins: f[k.CST_COFINS], bcCofins: cv(f[k.VL_BC_COFINS]), aliqCofins: aliquota(f[k.ALIQ_COFINS]), vlCofins: cv(f[k.VL_COFINS])
          };
          (doc.saida ? res.itens : res.entradas).push(it);
        } else if (reg === 'A010') {
          estabF = f[L.A010.CNPJ] || null; aNota = null;
        } else if (reg === 'A100') {
          // A100 (Documento - NFS-e): campos oficiais VL_ISS, VL_BC_PIS, VL_PIS, VL_BC_COFINS, VL_COFINS.
          // CST e alíquota de PIS/COFINS NÃO existem no A100: estão nos itens A170 filhos (lidos abaixo).
          var aA = L.A100;
          aNota = { linha: nLinha, estab: estabF, chave: f[aA.CHV_NFSE] || '', codPart: f[aA.COD_PART] || '', codSit: f[aA.COD_SIT] || '', ser: f[aA.SER] || '', numDoc: f[aA.NUM_DOC] || '', data: (data(f[aA.DT_DOC]) || {}).iso || '',
            vlDoc: cv(f[aA.VL_DOC]), vlIss: cv(f[aA.VL_ISS]),
            bcPis: cv(f[aA.VL_BC_PIS]), vlPis: cv(f[aA.VL_PIS]),
            bcCofins: cv(f[aA.VL_BC_COFINS]), vlCofins: cv(f[aA.VL_COFINS]),
            vlPisRet: cv(f[aA.VL_PIS_RET]), vlCofinsRet: cv(f[aA.VL_COFINS_RET]), indOper: String(f[aA.IND_OPER] || ''), itens: [] };
          F.a100.push(aNota);
        } else if (reg === 'A170') {
          // A170 (itens do documento) pertence ao último A100 lido.
          var aI = L.A170;
          if (aNota) aNota.itens.push({ linha: nLinha, cstPis: f[aI.CST_PIS] || '', bcPis: cv(f[aI.VL_BC_PIS]), aliqPis: aliquota(f[aI.ALIQ_PIS]), vlPis: cv(f[aI.VL_PIS]),
            cstCofins: f[aI.CST_COFINS] || '', bcCofins: cv(f[aI.VL_BC_COFINS]), aliqCofins: aliquota(f[aI.ALIQ_COFINS]), vlCofins: cv(f[aI.VL_COFINS]) });
        } else if (reg === 'F010') {
          estabF = f[L.F010.CNPJ] || null;
        } else if (reg === 'F100') {
          var a1 = L.F100;
          F.f100.push({ linha: nLinha, estab: estabF, indOper: f[a1.IND_OPER], codPart: f[a1.COD_PART] || '', codItem: f[a1.COD_ITEM] || '', data: (data(f[a1.DT_OPER]) || {}).iso || '',
            vlOper: cv(f[a1.VL_OPER]), cstPis: f[a1.CST_PIS] || '', bcPis: cv(f[a1.VL_BC_PIS]), aliqPis: aliquota(f[a1.ALIQ_PIS]), vlPis: cv(f[a1.VL_PIS]),
            cstCofins: f[a1.CST_COFINS] || '', bcCofins: cv(f[a1.VL_BC_COFINS]), aliqCofins: aliquota(f[a1.ALIQ_COFINS]), vlCofins: cv(f[a1.VL_COFINS]),
            natBcCred: f[a1.NAT_BC_CRED] || '', indOrigCred: f[a1.IND_ORIG_CRED] || '', codCta: f[a1.COD_CTA] || '', codCcus: f[a1.COD_CCUS] || '', descricao: f[a1.DESC_DOC_OPER] || '' });
        } else if (reg === 'F120' || reg === 'F130') {
          var a2 = L[reg], dep = reg === 'F120';
          F[dep ? 'f120' : 'f130'].push({ linha: nLinha, estab: estabF, natBcCred: f[a2.NAT_BC_CRED] || '', identBem: f[a2.IDENT_BEM_IMOB] || '', indOrigCred: f[a2.IND_ORIG_CRED] || '', indUtil: f[a2.IND_UTIL_BEM_IMOB] || '',
            vlOperBem: cv(f[dep ? a2.VL_OPER_DEP : a2.VL_OPER_AQUIS]), mesAquis: dep ? '' : (f[a2.MES_OPER_AQUIS] || ''), parcNaoBc: cv(f[a2.PARC_OPER_NAO_BC_CRED]), vlBcCred: dep ? 0 : cv(f[a2.VL_BC_CRED]),
            cstPis: f[a2.CST_PIS] || '', bcPis: cv(f[a2.VL_BC_PIS]), aliqPis: aliquota(f[a2.ALIQ_PIS]), vlPis: cv(f[a2.VL_PIS]),
            cstCofins: f[a2.CST_COFINS] || '', bcCofins: cv(f[a2.VL_BC_COFINS]), aliqCofins: aliquota(f[a2.ALIQ_COFINS]), vlCofins: cv(f[a2.VL_COFINS]),
            codCta: f[a2.COD_CTA] || '', descricao: f[a2.DESC_BEM_IMOB] || '' });
        } else if (reg === 'F150') {
          var a3 = L.F150;
          F.f150.push({ linha: nLinha, estab: estabF, natBcCred: f[a3.NAT_BC_CRED] || '', vlTotEst: cv(f[a3.VL_TOT_EST]), vlBcEst: cv(f[a3.VL_BC_EST]),
            cstPis: f[a3.CST_PIS] || '', aliqPis: aliquota(f[a3.ALIQ_PIS]), vlCredPis: cv(f[a3.VL_CRED_PIS]),
            cstCofins: f[a3.CST_COFINS] || '', aliqCofins: aliquota(f[a3.ALIQ_COFINS]), vlCredCofins: cv(f[a3.VL_CRED_COFINS]), descricao: f[a3.DESC_EST] || '' });
        } else if (reg === 'F500' || reg === 'F510' || reg === 'F550' || reg === 'F560') {
          F[reg.toLowerCase()].push(lerFConsolidado(reg, f, nLinha, cv));
        } else if (reg === 'M200' || reg === 'M600') {
          var a4 = L.M200, o4 = {};
          Object.keys(a4).forEach(function (n) { o4[n] = cv(f[a4[n]]); });
          o4.linha = nLinha;
          M[reg === 'M200' ? 'm200' : 'm600'].push(o4);
        } else if (reg === 'M210' || reg === 'M610') {
          var a5 = L.M210, o5 = { linha: nLinha, codCont: f[a5.COD_CONT] || '', aliq: aliquota(f[a5.ALIQ]), quantBc: f[a5.QUANT_BC] || '', aliqQuant: f[a5.ALIQ_QUANT] || '' };
          ['VL_REC_BRT', 'VL_BC_CONT', 'VL_AJUS_ACRES_BC', 'VL_AJUS_REDUC_BC', 'VL_BC_CONT_AJUS', 'VL_CONT_APUR', 'VL_AJUS_ACRES', 'VL_AJUS_REDUC', 'VL_CONT_DIFER', 'VL_CONT_DIFER_ANT', 'VL_CONT_PER']
            .forEach(function (n) { o5[n] = cv(f[a5[n]]); });
          M[reg === 'M210' ? 'm210' : 'm610'].push(o5);
        } else if (reg === '1100' || reg === '1500') {
          // Bloco 1 (Guia Pratico v1.35): controle de creditos fiscais.
          // Chave: PER_APU_CRED + ORIG_CRED + CNPJ_SUC + COD_CRED.
          var q1 = L[reg];
          res.creditosPosicao.push({
            tributo: reg === '1100' ? 'pis' : 'cofins',
            competenciaCredito: f[q1.PER_APU_CRED] || '',
            origem: f[q1.ORIG_CRED] || '',
            cnpjSuc: f[q1.CNPJ_SUC] || '',
            codCredito: f[q1.COD_CRED] || '',
            creditoApurado: cv(f[q1.VL_CRED_APU]),
            creditoExtemporaneo: cv(f[q1.VL_CRED_EXT_APU]),
            creditoTotal: cv(f[q1.VL_TOT_CRED_APU]),
            usadoDescontoAnterior: cv(f[q1.VL_CRED_DESC_PA_ANT]),
            usadoPerAnterior: cv(f[q1.VL_CRED_PER_PA_ANT]),
            usadoDcompAnterior: cv(f[q1.VL_CRED_DCOMP_PA_ANT]),
            saldoDisponivel: cv(f[q1.SD_CRED_DISP_EFD]),
            usadoDesconto: cv(f[q1.VL_CRED_DESC_EFD]),
            pedidoPer: cv(f[q1.VL_CRED_PER_EFD]),
            pedidoDcomp: cv(f[q1.VL_CRED_DCOMP_EFD]),
            transferido: cv(f[q1.VL_CRED_TRANS]),
            usadoOutros: cv(f[q1.VL_CRED_OUT]),
            saldoFinal: cv(f[q1.SLD_CRED_FIM])
          });
        } else if (reg === '9999') {
          qtd9999 = parseInt(f[L['9999'].QTD_LIN], 10);
        }
      } catch (e) {
        res.erros.push('Linha ' + nLinha + ': ' + e.message);
      }
    }
    fecharDoc();

    res.blocoF = resumirBlocoF(F);
    res.a100 = F.a100;
    res.participantes0150 = part0150;
    // vale-transporte já lançado como crédito no F100 (descrição): abatido da base da tese valeTransporte para não duplicar crédito já tomado
    res.vtApropriado = { base: 0, pis: 0, cofins: 0, lancamentos: 0 };
    F.f100.forEach(function (x) {
      if (x.indOper === '0' && RE_VT.test(String(x.descricao || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) {
        res.vtApropriado.base += x.bcPis; res.vtApropriado.pis += x.vlPis; res.vtApropriado.cofins += x.vlCofins; res.vtApropriado.lancamentos++;
      }
    });
    res.apuracaoM = resumirApuracaoM(M, res.avisos);
    if (res.blocoF.presente) res.avisos.push('Bloco F lido (F100/F120/F130/F150 e consolidados F500/F510/F550/F560): valores declarados são exibidos no resumo por registro; o motor não transforma valores consolidados em crédito sem correspondência documental e regra de cálculo.');

    // Descartes que antes eram silenciosos: agrupados por motivo, com contagem.
    Object.keys(descartes).sort().forEach(function (k) {
      var d = descartes[k], itens = d.itens ? ' (' + d.itens + ' item(ns) C170 descartado(s))' : '';
      if (d.tipo === 'sit') res.avisos.push(d.notas + ' nota(s) C100 com COD_SIT "' + d.valor + '"' + (SIT_ROTULO[d.valor] ? ' (' + SIT_ROTULO[d.valor] + ')' : '') + ' ignorada(s)' + itens + ': só entram COD_SIT 00, 01, 06, 07 e 08.');
      else res.avisos.push(d.notas + ' nota(s) C100 com IND_OPER "' + d.valor + '" ignorada(s)' + itens + ': só entram IND_OPER 0 (entrada) e 1 (saída).');
    });
    function avisoPontos(mapa, texto) {
      var regs = Object.keys(mapa).sort();
      if (!regs.length) return;
      var total = regs.reduce(function (n, r) { return n + mapa[r].n; }, 0);
      res.avisos.push(total + ' valor(es) ' + texto + ' em ' + regs.map(function (r) { return r + ' (' + mapa[r].n + ', ex.: "' + mapa[r].ex + '")'; }).join(', ') + '. Confira o arquivo de origem.');
    }
    avisoPontos(pontos, 'monetário(s) com ponto decimal e sem vírgula lido(s) como decimal');
    avisoPontos(ambiguos, 'monetário(s) com ponto e 3 casas, sem vírgula, lido(s) como separador de milhar (ambíguo)');

    if (!res.meta) res.erros.push('Registro 0000 não encontrado: o arquivo não é uma EFD-Contribuições válida.');
    else if (!res.meta.regimeCodigo) res.avisos.push('Registro 0110 ausente: regime de apuração não identificado.');
    if (qtd9999 === null) res.avisos.push('Registro 9999 ausente: o arquivo pode estar incompleto.');
    else if (qtd9999 !== res.estatisticas.linhas) res.avisos.push('Registro 9999 informa ' + qtd9999 + ' linhas, mas o arquivo tem ' + res.estatisticas.linhas + '. O arquivo pode estar truncado ou editado.');
    if (res.estatisticas.c100SaidaSemItens > 0) res.avisos.push(res.estatisticas.c100SaidaSemItens + ' nota(s) de saída sem itens C170: não analisadas nesta versão.');
    if (res.consolidados.length > 0) res.avisos.push(res.consolidados.length + ' linha(s) de escrituração consolidada (C180/C181/C185) lida(s): usadas na tese dos monofásicos; sem ICMS destacado, não entram no Tema 69.');
    var totalItens = res.itens.length + res.entradas.length;
    if (totalItens > 0 && res.estatisticas.itensSemNcm === totalItens) res.avisos.push('Nenhum item tem NCM no cadastro (0200): a tese dos monofásicos não pode ser verificada neste arquivo.');
    else if (res.estatisticas.itensSemNcm > 0) res.avisos.push(res.estatisticas.itensSemNcm + ' item(ns) sem NCM no cadastro (0200).');
    return res;
  }

  // ------------------------------------------------------------------- regras

  function valorTributo(vl, bc, aliq) {
    return vl > 0 ? vl : Math.round(bc * aliq / 100);
  }

  /**
   * Tema 69 — exclusão do ICMS destacado da base do PIS/COFINS.
   *   base_correta  = max(0, VL_ITEM − VL_DESC − VL_ICMS)
   *   excesso_base  = min(VL_ICMS, max(0, VL_BC − base_correta))
   *   crédito       = excesso_base × alíquota declarada
   */
  function calcularItem(it) {
    var baseCorreta = Math.max(0, it.vlItem - it.vlDesc - it.vlIcms);
    function trib(cst, bc, aliq) {
      if (!CST_TRIBUTADOS[cst]) return { excesso: 0, credito: 0, status: 'CST ' + cst + ' fora do escopo' };
      if (it.vlIcms <= 0) return { excesso: 0, credito: 0, status: 'Sem ICMS destacado' };
      var excesso = Math.min(it.vlIcms, Math.max(0, bc - baseCorreta));
      if (excesso === 0) return { excesso: 0, credito: 0, status: 'ICMS já excluído' };
      return { excesso: excesso, credito: Math.round(excesso * aliq / 100), status: 'Crédito' };
    }
    var p = trib(it.cstPis, it.bcPis, it.aliqPis);
    var c = trib(it.cstCofins, it.bcCofins, it.aliqCofins);
    return {
      baseCorreta: baseCorreta,
      excessoPis: p.excesso, creditoPis: p.credito, statusPis: p.status,
      excessoCofins: c.excesso, creditoCofins: c.credito, statusCofins: c.status
    };
  }

  /** Monofásico: revenda de produto monofásico tributada (CST 01/02) -> restituição integral do PIS/COFINS pago. */
  function calcularMonofasico(it, extras) {
    var cls = classificarMonofasico(it.ncm, it.exIpi, extras);
    if (!cls) return null;
    var r = { grupo: cls.grupo, base: cls.base, pis: 0, cofins: 0, status: '' };
    if (!CFOP_REVENDA[sufixoCfop(it.cfop)]) { r.status = 'CFOP ' + it.cfop + ' não é de revenda'; return r; }
    var tribPis = !!CST_TRIBUTADOS[it.cstPis], tribCof = !!CST_TRIBUTADOS[it.cstCofins];
    if (!tribPis && !tribCof) { r.status = 'Já sem tributação (CST ' + it.cstPis + ')'; return r; }
    r.pis = tribPis ? valorTributo(it.vlPis, it.bcPis, it.aliqPis) : 0;
    r.cofins = tribCof ? valorTributo(it.vlCofins, it.bcCofins, it.aliqCofins) : 0;
    r.status = (r.pis || r.cofins) ? 'Crédito — conferir NCM' : 'Tributado sem valor';
    return r;
  }

  /** Custo médio unitário de ICMS-ST nas entradas, por estabelecimento + código do item. */
  function indiceSt(entradas) {
    var idx = {};
    entradas.forEach(function (e) {
      if (e.vlIcmsSt <= 0 || e.qtd <= 0) return;
      var k = e.estab + '|' + e.codItem;
      var a = idx[k] || (idx[k] = { st: 0, qtd: 0, unids: {}, notas: 0 });
      a.st += e.vlIcmsSt; a.qtd += e.qtd; a.unids[e.unid] = 1; a.notas++;
    });
    return idx;
  }

  /**
   * ICMS-ST (substituído) — Tema 1125 STJ.
   * Só saídas com CST ICMS x60 (ICMS cobrado anteriormente por ST), CFOP de revenda e PIS/COFINS tributados.
   *   st_atribuído  = quantidade vendida × (ICMS-ST das entradas ÷ quantidade das entradas)
   *   base_correta  = max(0, VL_ITEM − VL_DESC − st_atribuído)
   *   excesso_base  = min(st_atribuído, max(0, VL_BC − base_correta))
   */
  function calcularIcmsSt(it, idx) {
    if (String(it.cstIcms).slice(-2) !== '60') return null;
    if (!CFOP_REVENDA[sufixoCfop(it.cfop)]) return null;
    var r = { stUnit: 0, stAtribuido: 0, excessoPis: 0, excessoCofins: 0, pis: 0, cofins: 0, status: '', semEntrada: false };
    if (!CST_TRIBUTADOS[it.cstPis] && !CST_TRIBUTADOS[it.cstCofins]) { r.status = 'CST ' + it.cstPis + ' fora do escopo'; return r; }
    var a = idx[it.estab + '|' + it.codItem];
    if (!a) { r.status = 'Sem entrada com ICMS-ST para o item'; r.semEntrada = true; return r; }
    var unids = Object.keys(a.unids);
    if (unids.length !== 1 || unids[0] !== it.unid) { r.status = 'Unidade divergente (' + unids.join('/') + ' × ' + it.unid + ') — conferir 0220'; return r; }
    r.stUnit = a.st / a.qtd;
    r.stAtribuido = Math.round(it.qtd * r.stUnit);
    var baseCorreta = Math.max(0, it.vlItem - it.vlDesc - r.stAtribuido);
    if (CST_TRIBUTADOS[it.cstPis]) { r.excessoPis = Math.min(r.stAtribuido, Math.max(0, it.bcPis - baseCorreta)); r.pis = Math.round(r.excessoPis * it.aliqPis / 100); }
    if (CST_TRIBUTADOS[it.cstCofins]) { r.excessoCofins = Math.min(r.stAtribuido, Math.max(0, it.bcCofins - baseCorreta)); r.cofins = Math.round(r.excessoCofins * it.aliqCofins / 100); }
    r.status = (r.pis || r.cofins) ? 'Crédito' : 'ICMS-ST já excluído';
    return r;
  }

  /** Insumos (só não cumulativo): entrada sem crédito em CFOP típico de insumo -> potencial a validar. */
  function calcularInsumo(e, comp) {
    if (!CST_ENTRADA_SEM_CREDITO[e.cstPis]) return null;
    if (!CFOP_INSUMO[sufixoCfop(e.cfop)]) return null;
    var semIcms = comp >= INICIO_LEI_14592;
    var base = Math.max(0, e.vlItem - e.vlDesc + e.vlIpi - (semIcms ? e.vlIcms : 0));
    return { base: base, pis: Math.round(base * ALIQ_NC.pis / 100), cofins: Math.round(base * ALIQ_NC.cofins / 100),
             status: 'A validar (essencialidade/relevância)' + (semIcms ? ' — base sem ICMS' : '') };
  }

  /** Lei 14.592/2023: a partir de 05/2023 o ICMS não entra na base do crédito. Detecta crédito tomado sobre ICMS. */
  function calcularRisco14592(e, comp) {
    if (comp < INICIO_LEI_14592) return null;
    if (!CST_ENTRADA_COM_CREDITO[e.cstPis] || e.vlIcms <= 0) return null;
    var baseMax = Math.max(0, e.vlItem - e.vlDesc + e.vlIpi - e.vlIcms);
    var exPis = Math.min(e.vlIcms, Math.max(0, e.bcPis - baseMax));
    var exCof = CST_ENTRADA_COM_CREDITO[e.cstCofins] ? Math.min(e.vlIcms, Math.max(0, e.bcCofins - baseMax)) : 0;
    if (!exPis && !exCof) return null;
    return { excessoPis: exPis, excessoCofins: exCof,
             pis: Math.round(exPis * e.aliqPis / 100), cofins: Math.round(exCof * e.aliqCofins / 100),
             status: 'Crédito sobre ICMS — risco de glosa' };
  }

  // ------------------------------------------------------------ catálogo

  var CATALOGO = [
    { id: 'tema69', nome: 'Exclusão do ICMS da base do PIS/COFINS', curto: 'ICMS na base (Tema 69)',
      classificacao: 'Pacificada', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STF, RE 574.706 (Tema 69), com modulação a partir de 15/03/2017; ICMS a excluir é o destacado na nota (ED julgados em 13/05/2021). PGFN, Parecer SEI 7.698/2021/ME.' },
    { id: 'monofasico', nome: 'Revenda de produtos monofásicos tributada por engano', curto: 'Monofásicos (revenda)',
      classificacao: 'Pacificada (correção de erro)', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Lei 10.147/2000 (farmacêuticos e perfumaria) e Lei 10.485/2002 (autopeças, pneus e câmaras): alíquota zero na revenda por atacadista ou varejista. Pagamento indevido restituível (CTN, arts. 165 e 168).' },
    { id: 'icmsSt', nome: 'Exclusão do ICMS-ST da base do PIS/COFINS do substituído', curto: 'ICMS-ST (Tema 1125)',
      classificacao: 'Pacificada', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STJ, Tema 1.125 (REsp 1.896.678 e 1.958.265), efeitos a partir de 15/03/2017 (modulação redefinida em 20/06/2024). PGFN, Parecer SEI 4.090/2024/MF; Receita Federal, Solução de Consulta Cosit 100/2025 (recuperação administrativa; valor a excluir é o destacado nas notas).' },
    { id: 'insumos', nome: 'Créditos de insumos não aproveitados — Tema 779/780', curto: 'Tema 779/780 — insumos',
      classificacao: 'Pacificada no conceito, prova caso a caso', natureza: 'potencial', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'STJ, REsp 1.221.170 (Temas 779 e 780): insumo pelo critério de essencialidade ou relevância, com análise casuística e prova. PGFN, página de créditos de PIS/COFINS atualizada em 28/04/2026. O motor faz triagem por entrada/CFOP; não reconhece crédito sem análise do processo produtivo, fornecedor, vedações legais e documentação.' },
    { id: 'lei14592', nome: 'Crédito tomado sobre ICMS após a Lei 14.592/2023', curto: 'Risco: ICMS no crédito',
      classificacao: 'Verificação de risco', natureza: 'risco', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'Lei 14.592/2023 (conversão da MP 1.159/2023): a partir de 05/2023 o ICMS destacado não integra a base dos créditos. Crédito tomado sobre ICMS pode ser glosado e deve ser compensado antes de pedir restituição.' },
    { id: 'saldoCredor', nome: 'Saldo credor de PIS/COFINS acumulado e não utilizado', curto: 'Saldo credor acumulado (M100/M500)',
      classificacao: 'Consolidada em lei — destino depende da origem do crédito', natureza: 'potencial', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'Leis 10.637/2002, art. 5º, e 10.833/2003, art. 6º; Lei 11.033/2004, art. 17; IN RFB 2.055/2021. Saldo informado pela própria empresa nos registros M100 (PIS) e M500 (COFINS) da última competência lida. Ressarcimento ou compensação dependem da origem do crédito (exportação, suspensão, alíquota zero) e da conferência da escrituração.' },
    { id: 'valeTransporte', nome: 'Crédito de PIS/COFINS sobre vale-transporte', curto: 'Vale-transporte (insumo/despesa com pessoal)',
      classificacao: 'Em disputa — validar (sem precedente vinculante favorável)', natureza: 'potencial', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'STJ, Tema 779 (REsp 1.221.170/PR: essencialidade e relevância); PN COSIT 5/2018. A IN RFB 2.121/2022, art. 176, e as Soluções de Consulta Cosit só admitem o crédito em hipóteses restritas (mão de obra empregada diretamente no processo produtivo; conferir o texto vigente). Há decisões favoráveis isoladas em primeira instância (liminares) e decisões contrárias de tribunais regionais; não há precedente vinculante a favor. Só a parcela custeada pelo empregador gera crédito (a descontada do empregado, até 6% do salário, não). Valor informado por competência (EFD-Contribuições não traz o vale-transporte como item de nota).' },
    { id: 'veiculosUsados', nome: 'Revenda de veículos usados equiparada à consignação — rateio de créditos pela margem', curto: 'Veículos usados (rateio pela margem)',
      classificacao: 'Em disputa — validar (amparo em solução de consulta, sem precedente judicial vinculante)', natureza: 'potencial', regimes: 'Só empresa com os dois regimes (Lucro Real, cumulativo e não cumulativo, com rateio proporcional)', calculada: true,
      fundamento: 'Lei 9.716/1998, art. 5º (equiparação da venda de veículos usados à consignação); Leis 10.637/2002 e 10.833/2003, art. 3º, §§ 7º a 9º, e arts. 8º, VII, "c", e 10, VII, "c"; IN SRF 247/2002, art. 100, e IN SRF 404/2004, art. 21; Parecer Cosit 45/2003; Solução de Consulta Cosit 543/2017 (19/12/2017): na equiparação a receita de usados é só a margem (venda menos custo de aquisição), também no rateio dos créditos comuns. Fontes consultadas são secundárias: conferir o texto oficial da SC 543/2017.' },
    { id: 'tema118', nome: 'Exclusão do ISS da base do PIS/COFINS', curto: 'ISS na base (Tema 118)',
      classificacao: 'Cenário preliminar — decisão de aproveitamento pelo responsável', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STF, RE 592.616 (Tema 118). O DTI estima o valor identificado nas escriturações; o responsável decide a estratégia e o DOCI confirma documentos, pagamentos e usos anteriores.' },
    { id: 'tema1067', nome: 'Exclusão do PIS/COFINS da própria base', curto: 'PIS/COFINS na própria base (Tema 1067)',
      classificacao: 'Cenário preliminar — decisão de aproveitamento pelo responsável', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STF, RE 1.233.096 (Tema 1.067). Estimativa aritmética a partir dos valores declarados na EFD-Contribuições; não representa crédito comprovado nem saldo disponível.' },
    { id: 'devolucoesPisCofins', nome: 'PIS/COFINS — operações de devolução identificadas no SPED Fiscal', curto: 'Devoluções — potencial PIS/COFINS',
      classificacao: 'Cenário preliminar por CFOP', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Estimativa aritmética sobre C190 em CFOP 1201/2201/2203, às alíquotas cumulativas ou não cumulativas informadas no EFD-Contribuições. Sinal não prova a vinculação à venda original, o estorno na apuração federal ou pagamento; conferir no DOCI.' },
    { id: 'beneficioIcmsPisCofins', nome: 'PIS/COFINS — cenário sobre ajustes de crédito outorgado de ICMS', curto: 'Crédito outorgado — cenário PIS/COFINS',
      classificacao: 'Cenário preliminar sobre base estimada', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Estimativa sobre ajustes E111 SP020799 com descrição de crédito outorgado, abatidos por SP000299, às alíquotas do regime identificado na EFD-Contribuições. O sinal não confirma a natureza, o tratamento federal ou a tributação efetiva dos ajustes; conferir no DOCI.' },
    { id: 'vendaAtivoPiscofins', nome: 'PIS/COFINS declarados sobre venda de ativo imobilizado', curto: 'Venda de ativo — PIS/COFINS declarados',
      classificacao: 'Cenário preliminar — confirmar operação e recolhimento no DOCI', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Sinal de PIS/COFINS declarado em registros F500/F550 com CFOP 5551/6551. A memória do DTI identifica o valor declarado; operação, tratamento fiscal e pagamento são comprovados no DOCI.' },
    { id: 'tema1093', nome: 'Crédito na compra de monofásicos para revenda', curto: 'Crédito na compra de monofásicos',
      classificacao: 'Desfavorável — não recomendada', natureza: 'monitorar', regimes: 'Só Lucro Real', calculada: true,
      fundamento: 'STJ, Tema 1.093: vedado o crédito sobre aquisição de bens sujeitos à tributação monofásica para revenda.' },
    { id: 'perse', nome: 'PERSE — PIS/Cofins sobre receitas de atividades elegíveis', curto: 'PERSE (revisão por competência)',
      classificacao: 'Calculável — Lei 14.148/2021 (texto original, período mais amplo); confirmar condições de permanência no programa', natureza: 'potencial', regimes: 'Conforme habilitação, atividade e regime', calculada: true,
      fundamento: 'Lei 14.148/2021, alterações da Lei 14.859/2024, ADE RFB nº 2/2025 e avaliação oficial do Governo. O benefício dependia de atividade/CNAE e receita diretamente elegível, habilitação e demais requisitos; o teto fiscal foi declarado exaurido em março de 2025. Não é quantificado pelo EFD sozinho.' },
    { id: 'reintegra', nome: 'REINTEGRA — restituição/ressarcimento de PIS/COFINS sobre exportação de manufaturados', curto: 'REINTEGRA (exportação manufaturados)',
      classificacao: 'Vigente por lei — conferir habilitação e NCM', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Lei 12.546/2011, arts. 52 a 54 (REINTEGRA), regulamentado pelo Decreto 8.543/2015. Alíquota 2% sobre receita de exportação de produtos industrializados (CFOP 7.xxx nos registros C170). Crédito ressarcível ou compensável. Requer habilitação no REINTEGRA; NCM e processo produtivo devem ser conferidos.' },
    { id: 'retencoesFederais', nome: 'Retenções federais indevidas ou excessivas (PIS/COFINS retidos na fonte)', curto: 'Retenções federais (PIS/COFINS fonte)',
      classificacao: 'Restituível — conferir cabimento e prazo', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Lei 9.430/1996, art. 64; IN RFB 1.234/2012. PIS/COFINS retidos pela fonte pagadora em pagamentos a pessoas jurídicas prestadoras de serviços. Valor retido informado pelo declarante nos registros A100 do EFD-Contribuições. Restituição ou compensação via PER/DCOMP, observado o prazo de 5 anos (CTN, art. 168).' },
    { id: 'fap', nome: 'Revisão do FAP — Fator Acidentário de Prevenção', curto: 'FAP (revisão administrativa)',
      classificacao: 'Tema provável — revisão periódica com alto potencial de homologação tácita', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true, risco: 'baixo',
      fundamento: 'Lei 10.666/2003, art. 10; Decreto 3.048/1999, arts. 202-A a 202-C; Resolução CNPS 1.316/2010 e atualizações. O FAP é calculado anualmente pelo INSS com base em dados de CAGED, RAIS e CAT. A revisão administrativa periódica tem alto potencial de recuperação via contestação ou homologação tácita. Cálculo estimado com base na massa salarial do eSocial/folha; confirmar com processo INSS/PREVS.' },
    { id: 'rat', nome: 'Revisão do RAT/GILRAT — grau de risco da atividade', curto: 'RAT/GILRAT (revisão enquadramento)',
      classificacao: 'Revisão administrativa', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Lei 8.212/1991, art. 22, II; Decreto 3.048/1999, art. 202; IN RFB 2.110/2022. O RAT (1%, 2% ou 3%) depende do CNAE principal e é multiplicado pelo FAP. A revisão do CNAE ou contestação do FAP pode reduzir a contribuição, mas requer análise da RAIS e do CNPJ junto ao INSS. Não é quantificável pelo EFD-Contribuições.' },
    { id: 'ncm', nome: 'Revisão de NCM/classificação fiscal com impacto tributário', curto: 'NCM — revisão de classificação',
      classificacao: 'Revisão operacional — análise por produto', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'TIPI (Decreto 11.158/2022); Regulamento IPI (Decreto 7.212/2010); RIPI; Resolução CAMEX 125/2016 (Nomenclatura Comum do Mercosul). Reclassificação de NCM pode reduzir IPI, PIS/COFINS e ICMS. Exige análise produto a produto com laudos técnicos. Não é quantificável automaticamente sem catálogo de produtos e laudos.' },
    { id: 'cide', nome: 'CIDE sobre remessas ao exterior', curto: 'CIDE-Tecnologia (remessas exterior)',
      classificacao: 'Judicial — analisar contratos', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Lei 10.168/2000 (CIDE sobre royalties e serviços tecnológicos); Lei 10.332/2001; Decreto 4.195/2002. Incide sobre pagamentos ao exterior por uso de tecnologia, assistência técnica, transferência de tecnologia. A revisão depende da análise dos contratos internacionais e do BACEN (COBREX/MR). Não é quantificável pelo EFD-Contribuições.' },
    { id: 'ncmIntegrada', nome: 'Revisão integrada de NCM', curto: 'NCM — revisão integrada multi-tributo',
      classificacao: 'Revisão operacional — análise integrada', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'TIPI/NCM; RIPI; Lei 10.147/2000 e 10.485/2002 (monofásicos); Decreto 11.158/2022. Revisão da classificação de NCM com análise do impacto simultâneo em IPI, PIS/COFINS, ICMS e monofásicos. Requer catálogo de produtos e laudos técnicos. Não é quantificável automaticamente pelo EFD.' },
    { id: 'retencaoIrAdm', nome: 'Retenção de IR — ADM', curto: 'IR retido (pessoa jurídica — ADM)',
      classificacao: 'Restituível — estimativa; conferir cabimento e comprovante', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true, risco: 'moderado',
      fundamento: 'Lei 9.430/1996, art. 64; IN RFB 1.234/2012. IRRF retido por órgãos públicos e tomadores em pagamentos a pessoas jurídicas prestadoras de serviços. A EFD-Contribuições não traz o IR retido: o valor do DTI é estimativa (VL_DOC das notas tomadas x 1,5%, premissa a validar) até a conferência com o comprovante de retenção e a DIRF/e-Financeira do pagador.' },
    // ---- motores calculada:false (EFD não suficiente para cálculo exato) ----
    { id: 'monofasicoSimples', tese: 'T003', nome: 'PIS/COFINS monofásico não segregado no Simples Nacional', curto: 'Monofásicos (Simples Nacional)',
      classificacao: 'Pacificada (correção de erro)', natureza: 'credito', regimes: 'Simples Nacional', calculada: true,
      fundamento: 'Lei 10.147/2000; Lei 10.485/2002; LC 123/2006, art. 18, §§ 4º e 4-A. O Simples Nacional tributou indevidamente receitas de revenda de monofásicos, incluindo-as na alíquota do Anexo I. Exige PGDAS-D ou DAS segregado por produto; não quantificável pelo EFD-Contribuições.' },
    { id: 'prevSalMaternidade', tese: 'T004', nome: 'CPSS sobre salário-maternidade', curto: 'INSS — salário-maternidade',
      classificacao: 'Pacificada (RE 576.967, Tema 72)', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STF, RE 576.967 (Tema 72): inconstitucional a incidência de CPSS sobre salário-maternidade. A quantificação exige GFIP/eSocial e folha de pagamento; não disponível no EFD-Contribuições.' },
    { id: 'prevAvisoPrevio', tese: 'T005', nome: 'CPSS sobre aviso-prévio indenizado', curto: 'INSS — aviso-prévio indenizado',
      classificacao: 'Pacificada (REsp 1.230.957, Tema 478)', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STJ, REsp 1.230.957 (Tema 478): aviso-prévio indenizado tem natureza indenizatória, não salarial. A quantificação exige GFIP/eSocial e folha de pagamento; não disponível no EFD-Contribuições.' },
    { id: 'prevAfastamento', tese: 'T006', nome: 'CPSS sobre primeiros 15 dias de afastamento', curto: 'INSS — 15 dias afastamento',
      classificacao: 'Pacificada (REsp 1.230.957, Tema 478)', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STJ, REsp 1.230.957 (Tema 478): os primeiros 15 dias de afastamento por doença custeados pelo empregador têm natureza indenizatória. A quantificação exige GFIP/eSocial; não disponível no EFD-Contribuições.' },
    { id: 'prevTercoFerias', tese: 'T007', nome: 'CPSS sobre terço constitucional de férias', curto: 'INSS — terço de férias',
      classificacao: 'Variável por modalidade (gozadas/indenizadas)', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STF, RE 1.072.485 (Tema 985): férias gozadas — incide CPSS; STJ, REsp 1.230.957 (Tema 478): férias indenizadas — não incide. Requer análise da folha e GFIP/eSocial; não disponível no EFD-Contribuições.' },
    { id: 'prevTerceiros', tese: 'T008', nome: 'Limitação da base das contribuições a terceiros (20 salários mínimos)', curto: 'INSS — teto contribuições terceiros',
      classificacao: 'Judicial — analisar cabimento', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STF, ARE 1.294.788 (Tema 1.079, pendente) e jurisprudência dos TRFs: controvérsia sobre a limitação da base das contribuições destinadas a terceiros (SENAI, SESI, SENAC etc.) a 20 salários mínimos. Exige análise da folha de pagamento e GFIP/eSocial.' },
    { id: 'creditosExtemporaneos', tese: 'T012', nome: 'Créditos extemporâneos de PIS/COFINS', curto: 'PIS/COFINS créditos extemporâneos',
      classificacao: 'Consolidada em lei', natureza: 'credito', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'IN RFB 2.121/2022, art. 173: créditos não aproveitados no período de apuração podem ser aproveitados em competências posteriores dentro do prazo de 5 anos (CTN, art. 168). Exige reconstituição da escrituração de períodos anteriores.' },
    { id: 'icmsImobilizado', tese: 'T013', nome: 'Créditos de ICMS sobre ativo imobilizado', curto: 'ICMS — ativo imobilizado',
      classificacao: 'Consolidada (LC 87/1996)', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'LC 87/1996 (Lei Kandir), art. 20: direito ao crédito de ICMS na aquisição de bens para o ativo permanente, apropriado em 48 parcelas mensais. Calculado a partir do EFD ICMS/IPI (registro G125, campo VL_PARC_APROP). Passe opts.efdIcms com os resultados de lerEfdIcms().' },
    { id: 'icmsEnergia', tese: 'T014', nome: 'Créditos de ICMS sobre energia elétrica (uso industrial)', curto: 'ICMS — energia elétrica (indústria)',
      classificacao: 'Consolidada (LC 87/1996)', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'LC 87/1996, art. 20, §§ 1º e 2º; CONFAZ, Convênio ICMS 15/1981 e atualizações. Crédito de ICMS sobre energia elétrica consumida em processo industrial. Exige SPED Fiscal e faturas de energia; não disponível no EFD-Contribuições.' },
    { id: 'icmsInsumos', tese: 'T015', nome: 'Créditos de ICMS sobre insumos e ativos com apropriação incorreta', curto: 'ICMS — créditos insumos (revisão)',
      classificacao: 'Revisão operacional', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'LC 87/1996, art. 20; RIPI (Decreto 7.212/2010). Revisão dos créditos de ICMS não aproveitados ou apropriados incorretamente sobre entradas de insumos, matérias-primas e materiais de acondicionamento. Exige SPED Fiscal.' },
    { id: 'fretePisCofins', tese: 'T017', nome: 'Créditos de PIS/COFINS sobre fretes e armazenagem', curto: 'PIS/COFINS — fretes e armazenagem',
      classificacao: 'Consolidada em lei, caso a caso', natureza: 'potencial', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'Leis 10.637/2002 e 10.833/2003, art. 3º, IX; IN RFB 2.121/2022, art. 177. Crédito sobre frete na operação de venda (pagamento do comprador) e custos de armazenagem. Exige análise de notas fiscais e contratos de frete; EFD-Contribuições registra parcialmente (campo vlDesc e operações de saída).' },
    { id: 'energiaPisCofins', tese: 'T018', nome: 'Créditos de PIS/COFINS sobre energia elétrica', curto: 'PIS/COFINS — energia elétrica',
      classificacao: 'Consolidada em lei', natureza: 'potencial', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'Leis 10.637/2002 e 10.833/2003, art. 3º, III; IN RFB 2.121/2022, art. 176. Crédito sobre energia elétrica consumida na produção ou prestação de serviços. Exige NF de energia e registro no EFD-Contribuições (CFOP 1.252/2.252); a triagem automática fica sujeita à CFOP declarada.' },
    { id: 'depreciacaoPisCofins', tese: 'T019', nome: 'Créditos de PIS/COFINS sobre depreciação de ativos', curto: 'PIS/COFINS — depreciação',
      classificacao: 'Consolidada em lei', natureza: 'potencial', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'Leis 10.637/2002 e 10.833/2003, art. 3º, VI e VII; IN RFB 2.121/2022, arts. 169 a 175. Crédito calculado sobre depreciação de máquinas, equipamentos e edificações. Exige controle do ativo imobilizado (SPED Contábil/ECD) e planilha de depreciação; não disponível no EFD-Contribuições.' },
    { id: 'servicosEssenciais', tese: 'T020', nome: 'Créditos de PIS/COFINS sobre serviços essenciais à atividade', curto: 'PIS/COFINS — serviços essenciais',
      classificacao: 'Caso a caso — Tema 779/780', natureza: 'potencial', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'STJ, REsp 1.221.170 (Temas 779 e 780); IN RFB 2.121/2022, art. 176. Crédito sobre serviços contratados na atividade-fim (manutenção, TI, segurança, limpeza industrial, locação de máquinas). Exige análise de contratos e notas de serviços; EFD-Contribuições registra via Block A, mas a essencialidade requer análise do objeto do contrato.' },
    { id: 'icmsStErro', tese: 'T021', nome: 'ICMS-ST pago indevidamente por erro de apuração', curto: 'ICMS-ST — erro de apuração',
      classificacao: 'Restituível (via administrativa estadual)', natureza: 'credito', regimes: 'Lucro Real, Presumido e Simples', calculada: true,
      fundamento: 'LC 87/1996, art. 10; Convênios ICMS estaduais sobre restituição de ST. Erros na base de cálculo, alíquota ou MVA resultam em ST recolhida a maior. Exige análise das notas fiscais e guias de recolhimento (GNREs); não disponível no EFD-Contribuições.' },
    { id: 'icmsStDiferenca', tese: 'T022', nome: 'ICMS-ST — diferença entre base presumida e efetiva', curto: 'ICMS-ST — base presumida vs efetiva',
      classificacao: 'Provável — RE 593.849 (Tema 201 STF): direito à restituição quando preço efetivo < base presumida', natureza: 'potencial', regimes: 'Lucro Real, Presumido e Simples', calculada: true,
      fundamento: 'STF, ADI 2.777 e ADI 2.675 (complementação); RE 593.849 (Tema 201): direito à restituição quando o preço efetivo for inferior à base presumida. Exige controle de preços efetivos de venda e confronto com MVA; não disponível no EFD-Contribuições.' },
    { id: 'creditosStPisCofins', tese: 'T023', nome: 'Créditos de PIS/COFINS sobre o ICMS-ST', curto: 'PIS/COFINS — crédito sobre ICMS-ST',
      classificacao: 'Judicial — Tema 1.125 (efeitos para frente)', natureza: 'potencial', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'STJ, Tema 1.125 (REsp 1.896.678 e 1.958.265): após a exclusão do ICMS-ST da base do PIS/COFINS, discute-se o creditamento proporcional. Exige análise das entradas com ICMS-ST e da posição jurisprudencial vigente; não quantificável automaticamente pelo EFD-Contribuições.' },
    { id: 'icmsFrete', tese: 'T024', nome: 'Créditos de ICMS sobre fretes', curto: 'ICMS — fretes',
      classificacao: 'Consolidada (LC 87/1996)', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'LC 87/1996, art. 20; CTN, art. 149. Crédito de ICMS sobre frete na entrada de mercadorias (CIF) e, em alguns estados, frete na saída. Exige análise do SPED Fiscal e conhecimentos de transporte; não disponível no EFD-Contribuições.' },
    { id: 'icmsProdutosIntermed', tese: 'T025', nome: 'Créditos de ICMS sobre produtos intermediários', curto: 'ICMS — produtos intermediários',
      classificacao: 'Consolidada (LC 87/1996 + RIPI)', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'LC 87/1996, art. 20; RIPI, art. 226. Crédito de ICMS sobre produtos intermediários utilizados no processo industrial (embora não se integrem ao produto final). Exige análise do SPED Fiscal e do processo produtivo; não disponível no EFD-Contribuições.' },
    { id: 'prevVerbaIndeniz', tese: 'T028', nome: 'INSS sobre verbas de natureza indenizatória', curto: 'INSS — verbas indenizatórias',
      classificacao: 'Judicial/administrativa — analisar rubrica a rubrica', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STJ, REsp 1.230.957 (Tema 478); IN RFB 2.110/2022. Verbas de caráter indenizatório não compõem a base de cálculo das contribuições previdenciárias. Exige análise da folha de pagamento rubrica a rubrica; não disponível no EFD-Contribuições.' },
    { id: 'irpjSelic', tese: 'T029', nome: 'IRPJ/CSLL sobre Selic em repetição de indébito', curto: 'IRPJ/CSLL — Selic (indébito)',
      classificacao: 'Pacificada (RE 1.063.187, Tema 962)', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STF, RE 1.063.187 (Tema 962): a Selic recebida em restituição/compensação de tributos não compõe a base do IRPJ/CSLL. Exige o histórico de DCOMP/PER e a Selic acumulada no período; não disponível no EFD-Contribuições.' },
    { id: 'irpjHospitalar', tese: 'T030', nome: 'IRPJ/CSLL — serviços hospitalares com alíquota reduzida (Lucro Presumido)', curto: 'IRPJ/CSLL — hospitalar (presumido)',
      classificacao: 'Judicial/administrativa — conferir enquadramento', natureza: 'potencial', regimes: 'Só Lucro Presumido', calculada: true,
      fundamento: 'Lei 9.249/1995, art. 15, § 1º, III, "a"; IN RFB 1.700/2017. Serviços hospitalares beneficiados com presunção de 8%/12% em vez de 32%. Exige análise da atividade e comprovação do enquadramento como "serviços hospitalares"; não disponível no EFD-Contribuições.' },
    { id: 'creditosPresumidosIcms', tese: 'T033', nome: 'Créditos presumidos de ICMS — impacto no PIS/COFINS', curto: 'PIS/COFINS — créditos presumidos ICMS',
      classificacao: 'Judicial — Tema STJ pendente', natureza: 'monitorar', regimes: 'Só Lucro Real', calculada: true,
      fundamento: 'STJ, REsp 1.945.110 e 1.987.158 (afetados): discussão sobre se créditos presumidos de ICMS integram a base do PIS/COFINS. Exige análise dos benefícios de ICMS e sua natureza (subvenção para custeio vs. investimento); não quantificável automaticamente.' },
    { id: 'icmsIncentivosIrpj', tese: 'T034', nome: 'Incentivos fiscais de ICMS na base do IRPJ/CSLL (Lucro Real)', curto: 'IRPJ/CSLL — incentivos ICMS (real)',
      classificacao: 'Judicial — Tema 1.182 STJ', natureza: 'monitorar', regimes: 'Só Lucro Real', calculada: true,
      fundamento: 'STJ, EREsp 1.517.492 e Tema 1.182: incentivos fiscais de ICMS (crédito presumido e outros) não integram a base do IRPJ/CSLL quando caracterizados como subvenção para investimento (Lei 12.973/2014, art. 30). Exige análise do benefício estadual e sua classificação contábil-fiscal; não disponível no EFD-Contribuições.' },
    { id: 'icmsIncentivosPresumido', tese: 'T035', nome: 'Incentivos de ICMS na base do IRPJ/CSLL (Lucro Presumido)', curto: 'IRPJ/CSLL — incentivos ICMS (presumido)',
      classificacao: 'Judicial — analisar cabimento no Presumido', natureza: 'monitorar', regimes: 'Só Lucro Presumido', calculada: true,
      fundamento: 'STJ, REsp 1.517.492; LC 160/2017. No Lucro Presumido a base é a receita bruta; discute-se se créditos presumidos e subvenções de ICMS a ela se integram. Exige análise dos benefícios estaduais; não disponível no EFD-Contribuições.' },
    { id: 'issIrpjPresumido', tese: 'T036', nome: 'ISS na base do IRPJ/CSLL no Lucro Presumido', curto: 'IRPJ/CSLL — ISS (presumido)',
      classificacao: 'Judicial — analisar cabimento', natureza: 'monitorar', regimes: 'Só Lucro Presumido', calculada: true,
      fundamento: 'LC 116/2003; STF, RE 592.616 (Tema 118, pendente). Por analogia ao Tema 69, discute-se se o ISS integra a base da receita bruta para fins de IRPJ/CSLL no Presumido. Decisões isoladas favoráveis; sem precedente vinculante. Não quantificável pelo EFD-Contribuições.' },
    { id: 'tustTusd', tese: 'T037', nome: 'TUSD/TUST e ICMS sobre energia elétrica', curto: 'ICMS — TUSD/TUST energia',
      classificacao: 'Judicial — Tema 1.100 STJ', natureza: 'monitorar', regimes: 'Lucro Real, Presumido e Simples', calculada: true,
      fundamento: 'STJ, REsp 1.163.020 e Tema 1.100: TUSD e TUST devem compor a base de cálculo do ICMS na energia elétrica (entendimento pró-Fisco). Clientes que não recolheram sobre essas parcelas podem ter passivo; clientes que recolheram podem ter crédito se a UF tributou indevidamente. Exige análise das faturas de energia e da legislação estadual.' },
    { id: 'icmsEnergiaAliquota', tese: 'T038', nome: 'Alíquotas majoradas de ICMS sobre energia elétrica e telecom', curto: 'ICMS — alíquota energia/telecom',
      classificacao: 'Judicial — ADI 7.195 e correlatas', natureza: 'monitorar', regimes: 'Lucro Real, Presumido e Simples', calculada: true,
      fundamento: 'STF, ADI 7.195 e ADIs correlatas: alíquotas de ICMS sobre energia elétrica e telecom acima da alíquota geral (seletividade inversa) são inconstitucionais. Exige análise das faturas e da legislação estadual; quantificação depende da diferença de alíquota e da base de consumo.' },
    { id: 'icmsEnergiaAdicional', tese: 'T039', nome: 'Fundos estaduais e adicionais de ICMS sobre energia (FUNCEP e similares)', curto: 'ICMS — adicionais estaduais energia',
      classificacao: 'Judicial — analisar UF', natureza: 'monitorar', regimes: 'Lucro Real, Presumido e Simples', calculada: true,
      fundamento: 'ADIs e ações estaduais sobre fundos de combate à pobreza financiados por adicional de ICMS sobre energia (CE, PI, MA, entre outros). Constitucionalidade debatida. Exige análise das faturas de energia e da legislação estadual específica.' },
    { id: 'jcp', tese: 'T040', nome: 'Juros sobre Capital Próprio — dedução extemporânea', curto: 'JCP — dedução extemporânea',
      classificacao: 'Judicial — analisar cabimento', natureza: 'potencial', regimes: 'Só Lucro Real', calculada: true,
      fundamento: 'Lei 9.249/1995, art. 9º; IN RFB 1.700/2017. JCP calculado sobre períodos anteriores pode ser deduzido em período corrente, desde que dentro dos 5 anos (CTN, art. 168). Exige análise do patrimônio líquido histórico e dos JCPs já distribuídos; não disponível no EFD-Contribuições.' },
    { id: 'funrural', tese: 'T041', nome: 'Funrural — imposto sobre receita bruta do produtor rural', curto: 'Funrural (produtor rural)',
      classificacao: 'Judicial — Tema 420/670 STF', natureza: 'monitorar', regimes: 'Lucro Real, Presumido e Simples', calculada: true,
      fundamento: 'STF, RE 718.874 (Tema 420): constitucional a contribuição do empregador rural pessoa física; RE 363.852 (Tema 670): inconstitucional a contribuição sobre receita bruta do produtor rural. Situação depende do tipo de produtor e do período. Exige análise da nota de entrada e da GFIP/eSocial.' },
    { id: 'pisCofinsImportacao', tese: 'T042', nome: 'PIS/COFINS-Importação — base de cálculo e adicionais', curto: 'PIS/COFINS-Importação',
      classificacao: 'Judicial — Temas 1 (STF) e correlatos', natureza: 'monitorar', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STF, RE 559.937 (Tema 1): inconstitucional a inclusão do próprio PIS/COFINS-Importação na base de cálculo. Exige análise do DI/DUIMP e dos recolhimentos de DARF; não disponível no EFD-Contribuições (requer cruzamento com SISCOMEX/DUIMP).' },
    { id: 'tributacaoExterior', tese: 'T045', nome: 'Tributação de lucros de controladas/coligadas no exterior', curto: 'IRPJ/CSLL — lucros no exterior',
      classificacao: 'Judicial — Tema STF correlato', natureza: 'monitorar', regimes: 'Só Lucro Real', calculada: true,
      fundamento: 'Lei 12.973/2014, arts. 76 a 92; IN RFB 1.520/2014. Tributação do IRPJ/CSLL sobre lucros de coligadas e controladas no exterior. Exige análise dos balanços das entidades no exterior e dos laudos de preço de transferência; não disponível no EFD-Contribuições.' },
    { id: 'icmsStRessarcimento', tese: 'T047', nome: 'ICMS-ST — ressarcimento por operações subsequentes', curto: 'ICMS-ST — ressarcimento',
      classificacao: 'Consolidada (Convênios ICMS estaduais)', natureza: 'credito', regimes: 'Lucro Real, Presumido e Simples', calculada: true,
      fundamento: 'LC 87/1996, art. 10; Convênios ICMS (Protocolo ICMS 41/2008 e estaduais). Substituído tem direito ao ressarcimento do ICMS-ST quando pratica operação isenta, não tributada ou com base de cálculo inferior à presumida. Exige controle de estoque e operações de saída; não disponível no EFD-Contribuições.' },
    { id: 'ipiInsumos', tese: 'T048', nome: 'IPI destacado em entradas industriais (CFOP 1101)', curto: 'IPI — sinal em entradas industriais',
      classificacao: 'Sinal documental preliminar — validar apropriação', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'RIPI (Decreto 7.212/2010), arts. 226 a 258. Crédito de IPI sobre matérias-primas, produtos intermediários e material de embalagem utilizados na industrialização. Exige SPED Fiscal (EFD ICMS/IPI) e controle de entradas; não disponível no EFD-Contribuições.' },
    { id: 'ipiClassificacao', tese: 'T049', nome: 'IPI — revisão de classificação fiscal e alíquota', curto: 'IPI — revisão NCM/alíquota',
      classificacao: 'Revisão operacional — análise por produto', natureza: 'potencial', regimes: 'Lucro Real, Presumido e Simples', calculada: true,
      fundamento: 'TIPI (Decreto 11.158/2022); RIPI (Decreto 7.212/2010); Regulamento Aduaneiro. Reclassificação de NCM pode alterar a alíquota de IPI e reduzir o tributo devido. Exige análise produto a produto com laudos técnicos; não quantificável automaticamente.' },
    { id: 'ipiDevolucoes', tese: 'T050', nome: 'IPI — créditos sobre devoluções e ajustes', curto: 'IPI — créditos de devoluções',
      classificacao: 'Consolidada (RIPI)', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'RIPI (Decreto 7.212/2010), arts. 231 a 234. Crédito de IPI sobre mercadorias devolvidas pelo comprador. Exige NF de devolução e controle no SPED Fiscal (EFD ICMS/IPI); não disponível no EFD-Contribuições.' },
    { id: 'icmsSubvencoes', tese: 'T051', nome: 'ICMS — benefícios fiscais, créditos outorgados e subvenções para investimento', curto: 'ICMS — subvenções e benefícios',
      classificacao: 'Judicial — LC 160/2017 e Tema 1.182', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'LC 160/2017; Lei 12.973/2014, art. 30; STJ, Tema 1.182. Créditos outorgados, reduções de base, isenções e outros incentivos de ICMS podem ser excluídos da base do IRPJ/CSLL quando caracterizados como subvenção para investimento. Exige análise dos atos estaduais e da contabilização; não disponível no EFD-Contribuições.' },
    { id: 'icmsDifal', tese: 'T052', nome: 'ICMS-DIFAL em operações entre contribuintes (interestadual)', curto: 'ICMS — DIFAL contribuintes',
      classificacao: 'Judicial — ADI 5.469 / Tema 1.093', natureza: 'monitorar', regimes: 'Lucro Real, Presumido e Simples', calculada: true,
      fundamento: 'EC 87/2015; Convênio ICMS 93/2015 (declarado inconstitucional pelo STF, ADI 5.469); LC 190/2022. Exige análise das notas fiscais de saída interestaduais e da vigência da LC 190/2022 (a partir de 2023); não quantificável automaticamente pelo EFD-Contribuições.' },
    { id: 'icmsDifalConsumidor', tese: 'T053', nome: 'ICMS-DIFAL para consumidor final não contribuinte', curto: 'ICMS — DIFAL e-commerce',
      classificacao: 'Judicial — ADI 5.469 / LC 190/2022', natureza: 'monitorar', regimes: 'Lucro Real, Presumido e Simples', calculada: true,
      fundamento: 'EC 87/2015; LC 190/2022. Exige análise das vendas para consumidor final de outra UF e do período aplicável; não quantificável automaticamente pelo EFD-Contribuições.' },
    { id: 'icmsTransferencias', tese: 'T054', nome: 'ICMS nas transferências entre estabelecimentos do mesmo titular', curto: 'ICMS — transferências (ADC 49)',
      classificacao: 'Pacificada (ADC 49/ADI 1.945)', natureza: 'credito', regimes: 'Lucro Real, Presumido e Simples', calculada: true,
      fundamento: 'STF, ADC 49/ADI 1.945: transferências entre filiais do mesmo contribuinte não constituem fato gerador do ICMS. LC 204/2023 regulamentou o aproveitamento do crédito. Exige análise das notas de transferência no SPED Fiscal; não disponível no EFD-Contribuições.' },
    { id: 'bensServicosNc', tese: 'T055', nome: 'PIS/COFINS — créditos sobre bens e serviços utilizados na atividade', curto: 'PIS/COFINS — bens e serviços na atividade',
      classificacao: 'Caso a caso — Tema 779/780', natureza: 'potencial', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'STJ, REsp 1.221.170 (Temas 779 e 780); IN RFB 2.121/2022, arts. 176 e 177. Crédito ampliado sobre insumos (critério de essencialidade/relevância). Exige análise de contratos e NFs de serviços e bens; EFD-Contribuições registra parcialmente (Block C e A).' },
    { id: 'embalagens', tese: 'T056', nome: 'PIS/COFINS sobre embalagens e materiais de acondicionamento', curto: 'PIS/COFINS — embalagens',
      classificacao: 'Consolidada em lei', natureza: 'potencial', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'Leis 10.637/2002 e 10.833/2003, art. 3º, II; IN RFB 2.121/2022, art. 176. Crédito sobre embalagens e materiais de acondicionamento utilizados na produção ou comercialização. Exige análise das entradas no EFD-Contribuições (CFOP e descrição dos itens).' },
    { id: 'manutencaoAtivos', tese: 'T057', nome: 'PIS/COFINS sobre manutenção e conservação de máquinas e ativos', curto: 'PIS/COFINS — manutenção de ativos',
      classificacao: 'Consolidada em lei, caso a caso', natureza: 'potencial', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'Leis 10.637/2002 e 10.833/2003, art. 3º, II e IX; Solução de Consulta COSIT 101/2021. Crédito sobre peças, serviços de manutenção e conservação de bens do ativo imobilizado. Exige análise das NFs de entrada e dos contratos; EFD-Contribuições registra parcialmente.' },
    { id: 'combustivelPisCofins', tese: 'T058', nome: 'PIS/COFINS sobre combustíveis (transporte, agro e indústria)', curto: 'PIS/COFINS — combustíveis',
      classificacao: 'Consolidada em lei, limitada a CFOPs', natureza: 'potencial', regimes: 'Só Lucro Real (não cumulativo)', calculada: true,
      fundamento: 'Leis 10.637/2002 e 10.833/2003, art. 3º, II; IN RFB 2.121/2022, art. 176. Crédito sobre combustíveis utilizados em veículos próprios na atividade de transporte, produção ou colheita. Exige análise do tipo de uso e das NFs (EFD-Contribuições registra parcialmente por CFOP).' },
    { id: 'prevRevisaoRubricas', tese: 'T059', nome: 'Contribuições previdenciárias — revisão de rubricas e incidências', curto: 'INSS — revisão de rubricas',
      classificacao: 'Revisão operacional', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'IN RFB 2.110/2022; jurisprudência do STJ sobre natureza salarial x indenizatória. Revisão sistemática das rubricas da folha para identificar incidências indevidas ou ausentes de CPSS/CPRB. Exige folha de pagamento, GFIP/eSocial e DCTFWeb; não disponível no EFD-Contribuições.' },
    { id: 'ratAtividade', tese: 'T061', nome: 'RAT/GILRAT por atividade preponderante por estabelecimento', curto: 'RAT — atividade por CNPJ',
      classificacao: 'Revisão administrativa', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Lei 8.212/1991, art. 22, II; Decreto 3.048/1999, art. 202; IN RFB 2.110/2022. Cada estabelecimento tem seu próprio CNAE e RAT; uma empresa com várias filiais pode ter RATs diferentes por unidade. Exige análise da RAIS, do CAGED e do CNPJ de cada estabelecimento junto ao INSS.' },
    { id: 'prevHorasDobradas', tese: 'T062', nome: 'CPSS sobre horas dobradas em domingos e feriados', curto: 'INSS — horas dobradas',
      classificacao: 'Judicial — analisar cabimento', natureza: 'monitorar', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'CLT, art. 73; súmulas e OJs do TST; jurisprudência dos TRFs. Discute-se se o adicional de hora dobrada (domingos e feriados) tem natureza indenizatória ou salarial. Exige análise da folha de pagamento e GFIP/eSocial; não disponível no EFD-Contribuições.' },
    { id: 'prevPlr', tese: 'T063', nome: 'CPSS sobre PLR paga conforme Lei 10.101/2000', curto: 'INSS — PLR',
      classificacao: 'Consolidada em lei', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Lei 10.101/2000; STJ, REsp 1.361.610 (Tema 622): PLR paga em conformidade com a Lei 10.101/2000 não integra a base de cálculo das contribuições previdenciárias. Exige análise dos acordos de PLR e da folha de pagamento; não disponível no EFD-Contribuições.' },
    { id: 'prevLicencaPaternidade', tese: 'T064', nome: 'CPSS sobre licença-paternidade', curto: 'INSS — licença-paternidade',
      classificacao: 'Judicial — analisar cabimento', natureza: 'monitorar', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'CF/1988, art. 7º, XIX e ADCT art. 10, § 1º; CLT, art. 473, III. Por analogia à tese do salário-maternidade, discute-se se a licença-paternidade tem natureza indenizatória. Sem precedente vinculante. Exige análise da folha e GFIP/eSocial.' },
    { id: 'prevGratificacoes', tese: 'T065', nome: 'CPSS sobre gratificações e prêmios eventuais', curto: 'INSS — gratificações eventuais',
      classificacao: 'Judicial/administrativa — analisar rubrica', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'CLT, art. 457; IN RFB 2.110/2022; jurisprudência do STJ. Gratificações e prêmios pagos por liberalidade, sem habitualidade, podem ser de natureza indenizatória. Exige análise da folha de pagamento e dos acordos coletivos; não disponível no EFD-Contribuições.' },
    { id: 'prevAuxAlimentacao', tese: 'T066', nome: 'CPSS sobre auxílio-alimentação (PAT e não-PAT)', curto: 'INSS — auxílio-alimentação',
      classificacao: 'Judicial — analisar modalidade', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Lei 6.321/1976 (PAT); STF, RE 1.396.052 (Tema 1.189); IN RFB 2.110/2022. Auxílio-alimentação pago via PAT tem caráter indenizatório; fora do PAT há incidência. Exige análise da modalidade de pagamento e da adesão ao PAT; não disponível no EFD-Contribuições.' },
    { id: 'prevValeTransporte', tese: 'T067', nome: 'CPSS sobre vale-transporte', curto: 'INSS — vale-transporte',
      classificacao: 'Consolidada em lei', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Lei 7.418/1985; Decreto 95.247/1987; STJ, REsp 1.230.957 (Tema 478): vale-transporte tem natureza indenizatória, não salarial. A parcela custeada pelo empregador (acima de 6% do salário) não integra a base de CPSS. Exige folha de pagamento; não disponível no EFD-Contribuições.' },
    { id: 'prevAssistenciaMedica', tese: 'T068', nome: 'CPSS sobre plano de saúde e assistência médica', curto: 'INSS — assistência médica/plano saúde',
      classificacao: 'Consolidada (Súmula 310/STJ)', natureza: 'credito', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'STJ, Súmula 310: plano de saúde fornecido pelo empregador não integra o salário de contribuição. IN RFB 2.110/2022, art. 109. Exige análise da folha de pagamento e dos contratos de benefícios; não disponível no EFD-Contribuições.' },
    { id: 'ratDiversos', tese: 'T069', nome: 'RAT/GILRAT — reflexos sobre 13º salário, DSR e dias não trabalhados', curto: 'RAT — 13º/DSR/falta',
      classificacao: 'Revisão administrativa', natureza: 'potencial', regimes: 'Lucro Real e Presumido', calculada: true,
      fundamento: 'Decreto 3.048/1999, art. 214 e seguintes; IN RFB 2.110/2022. O RAT incide sobre a remuneração, incluindo 13º salário, DSR e bases reflexas. Erros no cálculo dessas bases podem gerar recolhimentos a maior. Exige análise da folha de pagamento e GFIP/eSocial.' }
  ];

  var COLUNAS = {
    ipiInsumos: [
      ['registro', 'Registro', 't'], ['linhaOrigem', 'Linha SPED', 'n'], ['numDoc', 'NF', 't'], ['codItem', 'Item', 't'], ['descricao', 'Descrição', 't'], ['cfop', 'CFOP', 't'],
      ['base', 'Valor do item', 'm'], ['vlIpi', 'IPI destacado', 'm'], ['ipi', 'IPI sinal preliminar', 'm'], ['status', 'Situação', 't']],
    tema69: [
      ['data', 'Data', 't'], ['doc', 'NF', 't'], ['item', 'Item', 't'], ['cfop', 'CFOP', 't'], ['vlItem', 'Valor item', 'm'], ['vlIcms', 'ICMS', 'm'],
      ['bcPis', 'Base PIS decl.', 'm'], ['baseCorreta', 'Base correta', 'm'], ['excessoPis', 'Excesso base', 'm'], ['pis', 'Crédito PIS', 'm'], ['cofins', 'Crédito COFINS', 'm'], ['status', 'Situação', 't']],
    monofasico: [
      ['data', 'Data', 't'], ['doc', 'NF', 't'], ['codItem', 'Produto', 't'], ['ncm', 'NCM', 't'], ['grupo', 'Grupo', 't'], ['cfop', 'CFOP', 't'],
      ['cstPis', 'CST', 't'], ['vlItem', 'Valor item', 'm'], ['pis', 'PIS pago', 'm'], ['cofins', 'COFINS pago', 'm'], ['status', 'Situação', 't']],
    icmsSt: [
      ['data', 'Data', 't'], ['doc', 'NF', 't'], ['codItem', 'Produto', 't'], ['qtd', 'Qtd', 'n'], ['cstIcms', 'CST ICMS', 't'], ['vlItem', 'Valor item', 'm'],
      ['stAtribuido', 'ICMS-ST atribuído', 'm'], ['excessoPis', 'Excesso base', 'm'], ['pis', 'Crédito PIS', 'm'], ['cofins', 'Crédito COFINS', 'm'], ['status', 'Situação', 't']],
    insumos: [
      ['data', 'Data', 't'], ['doc', 'NF', 't'], ['codItem', 'Produto', 't'], ['descricao', 'Descrição', 't'], ['cfop', 'CFOP', 't'], ['cstPis', 'CST', 't'],
      ['base', 'Base potencial', 'm'], ['pis', 'PIS potencial', 'm'], ['cofins', 'COFINS potencial', 'm'], ['status', 'Situação', 't']],
    saldoCredor: [
      ['competencia', 'Última competência', 't'], ['cnpjMatriz', 'CNPJ', 't'], ['arquivo', 'Arquivo', 't'], ['pis', 'Saldo PIS', 'm'], ['cofins', 'Saldo COFINS', 'm'], ['status', 'Situação', 't']],
    valeTransporte: [
      ['competencia', 'Competência', 't'], ['cnpjMatriz', 'CNPJ', 't'], ['modo', 'Modo', 't'], ['valorBruto', 'Total pago', 'm'], ['origemPago', 'Origem', 't'],
      ['descontoEmpregado', 'Desconto do empregado', 'm'], ['origemDesconto', 'Origem', 't'],
      ['jaApropriado', 'Já creditado (F100)', 'm'], ['base', 'Base líquida da empresa', 'm'], ['pis', 'PIS potencial', 'm'], ['cofins', 'COFINS potencial', 'm'], ['status', 'Situação', 't']],
    veiculosUsados: [
      ['competencia', 'Competência', 't'], ['cnpjMatriz', 'CNPJ', 't'], ['modo', 'Modo', 't'], ['vendaUsados', 'Venda de usados', 'm'], ['origemVenda', 'Origem', 't'],
      ['custoUsados', 'Custo de aquisição', 'm'], ['origemCusto', 'Origem', 't'], ['margem', 'Margem', 'm'],
      ['coefDeclarado', 'Coeficiente declarado (%)', 't'], ['coefMargem', 'Coeficiente pela margem (%)', 't'], ['baseComumPis', 'Créditos comuns (base PIS)', 'm'], ['baseComumCofins', 'Créditos comuns (base COFINS)', 'm'],
      ['pis', 'PIS potencial', 'm'], ['cofins', 'COFINS potencial', 'm'], ['status', 'Situação', 't']],
    lei14592: [
      ['data', 'Data', 't'], ['doc', 'NF', 't'], ['codItem', 'Produto', 't'], ['cfop', 'CFOP', 't'], ['vlItem', 'Valor item', 'm'], ['vlIcms', 'ICMS', 'm'],
      ['bcPis', 'Base do crédito', 'm'], ['excessoPis', 'ICMS na base', 'm'], ['pis', 'PIS em risco', 'm'], ['cofins', 'COFINS em risco', 'm'], ['status', 'Situação', 't']],
    tema118: [
      ['competencia', 'Competência', 't'], ['cnpjMatriz', 'CNPJ', 't'], ['arquivo', 'Arquivo', 't'],
      ['numDoc', 'NF Serviço', 't'], ['data', 'Data', 't'],
      ['vlIss', 'ISS', 'm'], ['pis', 'PIS crédito', 'm'], ['cofins', 'COFINS crédito', 'm'], ['status', 'Situação', 't']],
    tema1067: [
      ['data', 'Data', 't'], ['doc', 'NF', 't'], ['item', 'Item', 't'], ['cfop', 'CFOP', 't'], ['vlItem', 'Valor item', 'm'],
      ['bcPis', 'Base PIS decl.', 'm'], ['vlPis', 'PIS declarado', 'm'], ['vlCofins', 'COFINS declarado', 'm'],
      ['excessoPis', 'PIS sobre si mesmo', 'm'], ['pis', 'Crédito PIS', 'm'], ['cofins', 'Crédito COFINS', 'm'], ['status', 'Situação', 't']],
    devolucoesPisCofins: [
      ['competencia', 'Competência', 't'], ['registro', 'Registro', 't'], ['cfop', 'CFOP', 't'], ['base', 'Valor C190', 'm'],
      ['pis', 'PIS estimado', 'm'], ['cofins', 'COFINS estimada', 'm'], ['status', 'Situação', 't']],
    beneficioIcmsPisCofins: [
      ['competencia', 'Competência', 't'], ['registro', 'Registro', 't'], ['codigoAjuste', 'Código E111', 't'], ['base', 'Base líquida estimada', 'm'],
      ['pis', 'PIS estimado', 'm'], ['cofins', 'COFINS estimada', 'm'], ['status', 'Situação', 't']],
    vendaAtivoPiscofins: [
      ['competencia', 'Competência', 't'], ['cfop', 'CFOP', 't'], ['receita', 'Receita declarada', 'm'], ['cstPis', 'CST PIS', 't'], ['cstCofins', 'CST COFINS', 't'],
      ['vlPis', 'PIS declarado', 'm'], ['vlCofins', 'COFINS declarado', 'm'], ['status', 'Situação', 't']],
    reintegra: [
      ['data', 'Data', 't'], ['doc', 'NF', 't'], ['item', 'Item', 't'], ['cfop', 'CFOP', 't'], ['vlItem', 'Valor item', 'm'],
      ['vlDesc', 'Desconto', 'm'], ['base', 'Base exportação', 'm'], ['pis', 'PIS (0,5%)', 'm'], ['cofins', 'COFINS (1,5%)', 'm'], ['status', 'Situação', 't']],
    retencoesFederais: [
      ['numDoc', 'NF/Recibo', 't'], ['data', 'Data', 't'], ['vlDoc', 'Valor do documento', 'm'], ['vlIss', 'ISS retido', 'm'],
      ['pis', 'PIS retido', 'm'], ['cofins', 'COFINS retido', 'm'], ['status', 'Situação', 't']],
    icmsImobilizado: [
      ['competencia', 'Competência', 't'], ['cnpjMatriz', 'CNPJ', 't'], ['arquivo', 'Arquivo EFD ICMS', 't'],
      ['pis', 'ICMS CIAP (parcela)', 'm'], ['status', 'Situação', 't']]
  };

  /**
   * Por que uma tese ficou sem valor? Nunca deixa o zero mudo: aponta o que o arquivo tem (ou não tem).
   * Devolve { arquivos: [...], motivos: { idTese: 'texto' } }.
   */
  function explicarLeitura(usados, T, corte5anos) {
    var arquivos = usados.map(function (l) {
      var e = l.estatisticas || {};
      var registrosF = l.blocoF && l.blocoF.registros || {};
      return { arquivo: l.arquivo, competencia: l.meta.competencia, regime: l.meta.regime || '—',
               saidas: l.itens.length, entradas: (l.entradas || []).length, consolidados: (l.consolidados || []).length,
               produtos: l.produtos, saldoM: l.saldoCredito ? l.saldoCredito.registros : 0, c100SemItens: e.c100SaidaSemItens || 0,
               blocoF: Object.keys(registrosF).reduce(function (n, reg) { return n + registrosF[reg]; }, 0) };
    });
    var saidas = [], entradas = [], consol = [];
    usados.forEach(function (l) { saidas = saidas.concat(l.itens); entradas = entradas.concat(l.entradas || []); consol = consol.concat(l.consolidados || []); });
    var semItens = arquivos.reduce(function (n, a) { return n + a.c100SemItens; }, 0);
    var naoCum = usados.some(function (l) { return l.meta.regimeCodigo === '1' || l.meta.regimeCodigo === '3'; });
    var m = {};
    var bf = { lanc: 0, receita: 0, credPis: 0, credCofins: 0, creditosLanc: 0, consolidados: {} };
    usados.forEach(function (l) {
      if (!l.blocoF || !l.blocoF.presente || (corte5anos && l.meta.competencia <= corte5anos)) return;
      bf.lanc += Object.keys(l.blocoF.registros).reduce(function (n, reg) { return n + l.blocoF.registros[reg]; }, 0);
      bf.receita += l.blocoF.receitas.vlOper; bf.credPis += l.blocoF.creditos.pis; bf.credCofins += l.blocoF.creditos.cofins; bf.creditosLanc += l.blocoF.creditos.lancamentos;
      Object.keys(l.blocoF.consolidados.porRegistro).forEach(function (reg) {
        var origem = l.blocoF.consolidados.porRegistro[reg], destino = bf.consolidados[reg] || (bf.consolidados[reg] = { receita: 0, basePis: 0, pis: 0, baseCofins: 0, cofins: 0, lancamentos: 0 });
        destino.receita += origem.receita; destino.basePis += origem.basePis; destino.pis += origem.pis; destino.baseCofins += origem.baseCofins; destino.cofins += origem.cofins; destino.lancamentos += origem.lancamentos;
      });
    });
    // Sufixo para zeros de tese: quando a receita/crédito está no bloco F, diz isso em vez de só "nenhuma saída".
    function sufixoF(tese, lado) {
      if (!bf.lanc) return '';
      var partes = [];
      if (lado === 'saida' && bf.receita) partes.push('receita de ' + formatarReais(bf.receita) + ' no F100');
      Object.keys(bf.consolidados).sort().forEach(function (reg) {
        var x = bf.consolidados[reg];
        partes.push(reg + ': receita ' + formatarReais(x.receita) + ', base PIS ' + formatarReais(x.basePis) + ', PIS declarado ' + formatarReais(x.pis) + ', base COFINS ' + formatarReais(x.baseCofins) + ' e COFINS declarada ' + formatarReais(x.cofins));
      });
      if (lado === 'entrada' && bf.creditosLanc) partes.push('créditos de ' + formatarReais(bf.credPis) + ' de PIS e ' + formatarReais(bf.credCofins) + ' de COFINS em F100/F120/F130/F150');
      return ' Receitas e créditos estão no bloco F' + (partes.length ? ' (' + partes.join('; ') + ')' : '') + '; a tese ' + tese +
        ' pode ser estimada por registros agregados quando há cruzamento conciliado. Sem a conciliação ou os dados de item exigidos pela tese, o valor fica sem quantificação; confira os avisos da memória.';
    }
    function algum(arr, fn) { return arr.some(fn); }
    var base0 = semItens ? ' Há ' + semItens + ' nota(s) de saída sem itens C170 (registro C100 sem detalhe): sem o item não há como calcular.' : '';
    if (!T.tema69.aplicavel || !T.tema69.total.itensComValor) {
      if (!saidas.length) m.tema69 = 'Nenhuma saída com itens C170 nos arquivos.' + sufixoF('do Tema 69', 'saida') + base0 + (consol.length ? ' A escrituração consolidada (C180/C181/C185) não traz o ICMS destacado.' : '');
      else if (!algum(saidas, function (i) { return i.vlIcms > 0; })) m.tema69 = 'Nenhum item de saída tem ICMS destacado (campo VL_ICMS do C170 zerado ou vazio). Sem o ICMS por item, a exclusão não pode ser calculada.';
      else if (!algum(saidas, function (i) { return CST_TRIBUTADOS[i.cstPis] || CST_TRIBUTADOS[i.cstCofins]; })) m.tema69 = 'Nenhuma saída com CST 01 ou 02 de PIS/COFINS (tributação normal): os itens estão com outros CST.';
      else m.tema69 = 'Nos itens com ICMS, a base de PIS/COFINS declarada já está sem o ICMS (BC igual ou menor que a base correta): não há excesso a recuperar.';
    }
    if (!T.monofasico.aplicavel || !T.monofasico.total.itensComValor) {
      var comNcm = saidas.concat(consol).filter(function (i) { return i.ncm; });
      if (!comNcm.length) m.monofasico = (saidas.length || consol.length ? 'Nenhum item de saída tem NCM (cadastro 0200 ausente ou sem NCM): sem NCM não é possível identificar monofásicos.' : 'Nenhuma saída com itens de nota fiscal nos arquivos.' + sufixoF('dos monofásicos', 'saida'));
      else if (!algum(comNcm, function (i) { return classificarMonofasico(i.ncm, i.exIpi, extrasGlobais); })) m.monofasico = 'Nenhum NCM vendido está na tabela de monofásicos (farmacêuticos, perfumaria, pneus e autopeças dos Anexos I e II da Lei 10.485/2002). Combustíveis e bebidas dependem de tabela complementar.';
      else m.monofasico = 'Há NCM monofásico, mas a venda não é de revenda (CFOP) ou o PIS/COFINS já está sem tributação (CST diferente de 01/02).';
    }
    if (!T.icmsSt.aplicavel || !T.icmsSt.total.itensComValor) {
      if (!algum(saidas, function (i) { return String(i.cstIcms).slice(-2) === '60'; })) m.icmsSt = (saidas.length ? 'Nenhuma saída com CST de ICMS final 60 (ICMS cobrado anteriormente por substituição tributária).' : 'Nenhuma saída com itens C170 nos arquivos.' + sufixoF('do ICMS-ST', 'saida'));
      else m.icmsSt = 'Há saídas com ICMS-ST (CST x60), mas sem a entrada correspondente com ICMS-ST nos meses enviados, ou com unidades divergentes. Envie também os meses de compra.';
    }
    if (!T.insumos.aplicavel) m.insumos = !naoCum ? 'Tese só do regime não cumulativo; os arquivos são de regime cumulativo.' : (entradas.length ? 'Nenhuma entrada sem crédito (CST 70 a 75, 98, 99) em CFOP típico de insumo.' : 'Nenhuma entrada (C170 de notas de entrada) nos arquivos.' + sufixoF('de insumos', 'entrada'));
    if (!T.lei14592.aplicavel) m.lei14592 = !naoCum ? 'Verificação só do regime não cumulativo.' : 'Nenhum crédito (CST 50 a 56) tomado sobre ICMS a partir de 05/2023.' + (entradas.length ? '' : sufixoF('da Lei 14.592', 'entrada'));
    if (!T.saldoCredor.aplicavel) m.saldoCredor = !naoCum ? 'Saldo credor só no regime não cumulativo.' : 'Registros M100/M500 (apuração de créditos) ausentes nos arquivos.';
    return { arquivos: arquivos, motivos: m };
  }
  var extrasGlobais = [];

  /** Monta blocoF e apuracaoM do resultado de apurar(): linhas por competência, totais e conferência F x M. */
  function resumirPorCompetencia(usados) {
    var linhasF = [], linhasM = [];
    var totF = { receita: 0, pisReceita: 0, cofinsReceita: 0, creditoPis: 0, cofinsCredito: 0, aluguelPis: 0, aluguelCofins: 0 };
    var totM = { devidoPis: 0, devidoCofins: 0 };
    usados.forEach(function (l) {
      var base = { cnpj: l.meta.cnpj, nome: l.meta.nome, competencia: l.meta.competencia, arquivo: l.arquivo };
      var bf = l.blocoF, am = l.apuracaoM;
      if (bf && bf.presente) {
        linhasF.push(Object.assign({}, base, {
          registros: bf.registros, receita: bf.receitas.vlOper, receitaLancamentos: bf.receitas.lancamentos,
          contribuicaoPis: bf.receitas.pis, contribuicaoCofins: bf.receitas.cofins,
          receitaPorCstPis: bf.receitas.porCstPis, receitaPorCstCofins: bf.receitas.porCstCofins,
          creditoPis: bf.creditos.pis, creditoCofins: bf.creditos.cofins, creditoPorNat: bf.creditos.porNat,
          creditoAluguelPis: bf.aluguel.pis, creditoAluguelCofins: bf.aluguel.cofins, baseAluguel: bf.aluguel.base,
          outrasOperacoes: bf.outrasOperacoes, consolidados: bf.consolidados
        }));
        totF.receita += bf.receitas.vlOper; totF.pisReceita += bf.receitas.pis; totF.cofinsReceita += bf.receitas.cofins;
        totF.creditoPis += bf.creditos.pis; totF.cofinsCredito += bf.creditos.cofins; totF.aluguelPis += bf.aluguel.pis; totF.aluguelCofins += bf.aluguel.cofins;
      }
      if (am && am.presente) {
        var lm = Object.assign({}, base, {
          devidoPis: am.pis.devido, devidoCofins: am.cofins.devido,
          contribuicaoPeriodoPis: am.pis.contribuicaoPeriodo, contribuicaoPeriodoCofins: am.cofins.contribuicaoPeriodo,
          creditosDescontadosPis: am.pis.creditosDescontados, creditosDescontadosCofins: am.cofins.creditosDescontados,
          receitaBrutaPis: am.pis.receitaBruta, receitaBrutaCofins: am.cofins.receitaBruta,
          detalhesPis: am.pis.detalhes, detalhesCofins: am.cofins.detalhes
        });
        // Conferência F x M: informativa. O bloco F é só parte da apuração (há C, A, D também), então diferenças não são erro.
        if (bf && bf.presente) {
          lm.conferencia = {
            pis: { contribuicaoBlocoF: bf.receitas.pis, contribuicaoM210: am.pis.contribuicaoPeriodo, creditoBlocoF: bf.creditos.pis, creditoDescontadoM200: am.pis.creditosDescontados },
            cofins: { contribuicaoBlocoF: bf.receitas.cofins, contribuicaoM610: am.cofins.contribuicaoPeriodo, creditoBlocoF: bf.creditos.cofins, creditoDescontadoM600: am.cofins.creditosDescontados }
          };
          lm.conferencia.pis.difContribuicao = am.pis.contribuicaoPeriodo - bf.receitas.pis;
          lm.conferencia.cofins.difContribuicao = am.cofins.contribuicaoPeriodo - bf.receitas.cofins;
          lm.conferencia.pis.difCredito = am.pis.creditosDescontados - bf.creditos.pis;
          lm.conferencia.cofins.difCredito = am.cofins.creditosDescontados - bf.creditos.cofins;
        }
        linhasM.push(lm);
        totM.devidoPis += am.pis.devido; totM.devidoCofins += am.cofins.devido;
      }
    });
    return {
      blocoF: { presente: linhasF.length > 0, competencias: linhasF, total: totF },
      apuracaoM: { presente: linhasM.length > 0, competencias: linhasM, total: totM }
    };
  }

  // ------------------------------------------------------------ apuração

  /**
   * Processa um conjunto de arquivos já lidos.
   * @param {Array} lidos  saídas de lerEfdContribuicoes
   * @param {{hoje?: Date, ncmsExtras?: string[]}} opts
   */
  function apurar(lidos, opts) {
    opts = opts || {};
    var hoje = opts.hoje || new Date();
    var extras = opts.ncmsExtras || [];
    extrasGlobais = extras;
    var efdIcmsCiap = {};
    (opts.efdIcms || []).forEach(function (ei) {
      if (!ei || !ei.blocoG || !ei.blocoG.totalParcAprop) return;
      var comp = ei.ini ? ei.ini.substring(0, 7) : null;
      var cnpj = ei.cnpj ? String(ei.cnpj).replace(/\D/g, '') : null;
      if (comp && cnpj) efdIcmsCiap[cnpj + '|' + comp] = { total: ei.blocoG.totalParcAprop, arquivo: ei.arquivo || '' };
    });
    // aviso sobre ICMS: movido para após construção de T (ver abaixo)
    var corte5anos = (hoje.getFullYear() - 5) + '-' + String(hoje.getMonth() + 1).padStart(2, '0');
    var avisos = [], porChave = {};
    var efdFiscal = {};
    (opts.efdIcms || []).forEach(function (ei) {
      if (!ei || !ei.cnpj || !ei.ini || !ei.resumoC190) return;
      var ck = String(ei.cnpj).replace(/\D/g, '') + '|' + String(ei.ini).slice(0, 7), old = efdFiscal[ck];
      if (!old || (String(ei.codFin) === '1' && String(old.codFin) !== '1')) efdFiscal[ck] = ei;
    });

    lidos.forEach(function (l) {
      if (!l.meta || (l.erros.length && !l.itens.length && !(l.entradas || []).length)) return;
      var chave = l.meta.cnpj + '|' + l.meta.competencia;
      var atual = porChave[chave];
      if (atual) {
        var fica = (!atual.meta.retificadora && l.meta.retificadora) ? l : atual;
        avisos.push('Dois arquivos para ' + l.meta.cnpj + ' em ' + l.meta.competencia + ' (' + atual.arquivo + ', ' + l.arquivo + '). Usado: ' + fica.arquivo + '.');
        porChave[chave] = fica;
      } else porChave[chave] = l;
    });
    var usados = Object.keys(porChave).sort().map(function (k) { return porChave[k]; });

    // Resultado por tese
    var T = {};
    CATALOGO.forEach(function (c) {
      if (!c.calculada) return;
      T[c.id] = { id: c.id, nome: c.nome, curto: c.curto, classificacao: c.classificacao, natureza: c.natureza, regimes: c.regimes, fundamento: c.fundamento,
                  colunas: COLUNAS[c.id], total: { pis: 0, cofins: 0, itens: 0, itensComValor: 0 }, totalNoPrazo: { pis: 0, cofins: 0 },
                  competencias: {}, detalhes: [], avisos: [], aplicavel: false };
    });
    // Diagnóstico: avisa quando EFD ICMS/IPI não foi fornecido — motor icmsImobilizado depende dele
    if (!(opts.efdIcms || []).length && T.icmsImobilizado)
      T.icmsImobilizado.avisos.push('ATENÇÃO: EFD ICMS/IPI não carregado (opts.efdIcms vazio ou ausente). Motor icmsImobilizado não calculou. Passe os arquivos EFD ICMS/IPI via lerEfdIcms() para habilitar o cálculo das parcelas CIAP (G125.VL_PARC_APROP).');
    function lancar(id, l, comp, prescrito, linha, pis, cofins) {
      var t = T[id];
      t.aplicavel = true;
      var ck = l.meta.cnpj + '|' + comp;
      var lc = t.competencias[ck] || (t.competencias[ck] = { cnpj: l.meta.cnpj, nome: l.meta.nome, competencia: comp, regime: l.meta.regime || '—', arquivo: l.arquivo,
                                                             retificadora: l.meta.retificadora, possivelmentePrescrito: prescrito, itens: 0, itensComValor: 0, pis: 0, cofins: 0 });
      linha.pis = pis; linha.cofins = cofins; linha.competencia = comp; linha.cnpjMatriz = l.meta.cnpj; linha.arquivo = l.arquivo; linha.possivelmentePrescrito = prescrito;
      t.detalhes.push(linha);
      lc.itens++; t.total.itens++;
      if (pis || cofins) { lc.itensComValor++; t.total.itensComValor++; }
      lc.pis += pis; lc.cofins += cofins; t.total.pis += pis; t.total.cofins += cofins;
      if (!prescrito && id !== 'saldoCredor') { t.totalNoPrazo.pis += pis; t.totalNoPrazo.cofins += cofins; }
    }
      function lancarIpi(l, comp, prescrito, linha, ipi) {
        var t = T.ipiInsumos;
        if (!t || !ipi) return;
        t.aplicavel = true;
        t.total.ipi = (t.total.ipi || 0) + ipi;
        var ck = l.meta.cnpj + '|' + comp;
        var lc = t.competencias[ck] || (t.competencias[ck] = { cnpj: l.meta.cnpj, nome: l.meta.nome, competencia: comp, regime: l.meta.regime || '—', arquivo: l.arquivo,
          retificadora: l.meta.retificadora, possivelmentePrescrito: prescrito, itens: 0, itensComValor: 0, pis: 0, cofins: 0, ipi: 0 });
        linha.ipi = ipi; linha.pis = 0; linha.cofins = 0; linha.competencia = comp; linha.cnpjMatriz = l.meta.cnpj; linha.arquivo = l.arquivo; linha.possivelmentePrescrito = prescrito;
        t.detalhes.push(linha); lc.itens++; lc.itensComValor++; t.total.itens++; t.total.itensComValor++; lc.ipi += ipi;
        if (!prescrito) t.totalNoPrazo.ipi = (t.totalNoPrazo.ipi || 0) + ipi;
      }

    // Índice de ICMS-ST de entradas de todos os arquivos usados (mesmo CNPJ/estabelecimento)
    var todasEntradas = [];
    usados.forEach(function (l) { (l.entradas || []).forEach(function (e) { todasEntradas.push(e); }); });
    var idxSt = indiceSt(todasEntradas);
    var stSemEntrada = { receita: 0, itens: 0 };

      // DTI preliminar a partir do SPED Fiscal: mantém as cenarizações fora do DOCI e usa o regime da EFD-Contribuições.
      var porRegime = {};
      usados.forEach(function (l) { (porRegime[l.meta.cnpj] || (porRegime[l.meta.cnpj] = [])).push(l); });
      function contribuinteFiscal(f, comp) {
        var lista = porRegime[String(f.cnpj || '').replace(/\D/g, '')] || [];
        var exato = lista.filter(function (l) { return l.meta.competencia === comp; })[0];
        if (exato) return exato;
        var anteriores = lista.filter(function (l) { return l.meta.competencia <= comp; }).sort(function (a, b) { return b.meta.competencia.localeCompare(a.meta.competencia); });
        return anteriores[0] || lista.slice().sort(function (a, b) { return a.meta.competencia.localeCompare(b.meta.competencia); })[0] || null;
      }
      function aliquotas(l) {
        return l && (l.meta.regimeCodigo === '1' || l.meta.regimeCodigo === '3') ? { pis: 1.65, cofins: 7.6 } : { pis: 0.65, cofins: 3 };
      }
      function repartir(base, aliquotasPct) {
        var total = Math.round(base * (aliquotasPct.pis + aliquotasPct.cofins) / 100);
        var pis = Math.round(base * aliquotasPct.pis / 100);
        return { pis: pis, cofins: total - pis };
      }
      Object.keys(efdFiscal).sort().forEach(function (chaveFiscal) {
        var f = efdFiscal[chaveFiscal], cnpjFiscal = String(f.cnpj || '').replace(/\D/g, ''), compFiscal = String(f.ini || '').slice(0, 7);
        if (!cnpjFiscal || !/^\d{4}-\d{2}$/.test(compFiscal)) return;
        var ref = contribuinteFiscal(f, compFiscal);
        if (!ref) { T.devolucoesPisCofins.avisos.push(compFiscal + ': cenário não calculado — sem EFD-Contribuições para identificar regime e alíquotas.'); T.beneficioIcmsPisCofins.avisos.push(compFiscal + ': cenário não calculado — sem EFD-Contribuições para identificar regime e alíquotas.'); return; }
        var taxa = aliquotas(ref), baseDev = 0, cfops = {}, ajustes = [], baseOut = 0;
        (f.resumoC190 || []).forEach(function (g) {
          if (['1201', '2201', '2203'].indexOf(String(g.cfop)) < 0) return;
          baseDev += Number(g.vlOpr || 0); cfops[g.cfop] = (cfops[g.cfop] || 0) + Number(g.vlOpr || 0);
        });
        if (baseDev) {
          var dev = repartir(Math.round(baseDev * 100), taxa), prescritoDev = possivelmentePrescrito(compFiscal, hoje);
          lancar('devolucoesPisCofins', ref, compFiscal, prescritoDev,
            { registro: 'C190', cfops: cfops, base: Math.round(baseDev * 100), aliquotaPis: taxa.pis, aliquotaCofins: taxa.cofins,
              status: 'Potencial preliminar: base agregada de devoluções; verificar vínculo com venda original e estorno federal no DOCI' }, dev.pis, dev.cofins);
        }
        (f.ajustesE111 || []).forEach(function (a) {
          var c = String(a.codAjApur || ''), desc = String(a.descrComplAj || ''), compA = String(a.periodo && a.periodo.ini || f.ini || '').slice(0, 7);
          if (compA !== compFiscal) return;
          if (c === 'SP020799' && /(credito|creditto) outorgado/i.test(desc)) { baseOut += Number(a.vlAjApur || 0); ajustes.push({ codigo: c, descricao: desc, valor: Number(a.vlAjApur || 0) }); }
          else if (c === 'SP000299') { baseOut -= Number(a.vlAjApur || 0); ajustes.push({ codigo: c, descricao: desc, valor: -Number(a.vlAjApur || 0) }); }
        });
        if (baseOut) {
          var out = repartir(Math.round(baseOut * 100), taxa), prescritoOut = possivelmentePrescrito(compFiscal, hoje);
          lancar('beneficioIcmsPisCofins', ref, compFiscal, prescritoOut,
            { registro: 'E111', codigoAjuste: 'SP020799 − SP000299', ajustes: ajustes, base: Math.round(baseOut * 100), aliquotaPis: taxa.pis, aliquotaCofins: taxa.cofins,
              status: 'Cenário preliminar sobre ajustes E111 líquidos; tratamento fiscal do incentivo e inclusão em receita tributável precisam de validação no DOCI' }, out.pis, out.cofins);
        }
        (f.notas || []).forEach(function (nt) {
          (nt.itens || []).forEach(function (it) {
            if (String(it.cfop) !== '1101' || !(Number(it.vlIpi) > 0)) return;
            var ipiCent = Math.round(Number(it.vlIpi) * 100), refIpi = ref.meta.cnpj === cnpjFiscal ? ref : {
              meta: { cnpj: cnpjFiscal, nome: f.empresa || ref.meta.nome, regime: ref.meta.regime, regimeCodigo: ref.meta.regimeCodigo, retificadora: false }, arquivo: f.arquivo
            };
            lancarIpi(refIpi, compFiscal, possivelmentePrescrito(compFiscal, hoje),
              { registro: 'C170', linhaOrigem: it.linha || nt.linha, numDoc: nt.numDoc, codItem: it.codItem, descricao: it.descrCompl, cfop: it.cfop,
                vlItem: Math.round(Number(it.vlItem || 0) * 100), vlIpi: ipiCent, base: Math.round(Number(it.vlItem || 0) * 100),
                status: 'IPI destacado em entrada industrial; validar utilização, escrituração e saldo do crédito no DOCI' }, ipiCent);
          });
        });
      });

    // Compatibilidade com v0.1 (tela e PDF do Tema 69)
    var detalhes = [], competencias = {}, tot = { excessoPis: 0, creditoPis: 0, excessoCofins: 0, creditoCofins: 0, itens: 0, itensComCredito: 0 };
    var totPrazo = { creditoPis: 0, creditoCofins: 0 };
    var regimes = {};

    usados.forEach(function (l) {
      var comp = l.meta.competencia;
      var prescrito = possivelmentePrescrito(comp, hoje);
      var naoCumulativo = l.meta.regimeCodigo === '1' || l.meta.regimeCodigo === '3';
      regimes[l.meta.regime || '—'] = 1;
      var cKey = l.meta.cnpj + '|' + comp;
      var linhaComp = competencias[cKey] = {
        cnpj: l.meta.cnpj, nome: l.meta.nome, competencia: comp, regime: l.meta.regime || '—',
        arquivo: l.arquivo, retificadora: l.meta.retificadora, possivelmentePrescrito: prescrito,
        itens: 0, itensComCredito: 0, excessoPis: 0, creditoPis: 0, excessoCofins: 0, creditoCofins: 0
      };

      l.itens.forEach(function (it) {
        var r = calcularItem(it);
        var mono = calcularMonofasico(it, extras);
        var st = calcularIcmsSt(it, idxSt);

        // Prioridade: a restituição integral do monofásico absorve as exclusões de base no mesmo item.
        if (mono && (mono.pis || mono.cofins)) {
          ['Pis', 'Cofins'].forEach(function (s) {
            if (r['credito' + s]) { r['credito' + s] = 0; r['excesso' + s] = 0; r['status' + s] = 'Coberto pela tese dos monofásicos'; }
          });
          if (st && (st.pis || st.cofins)) { st.pis = 0; st.cofins = 0; st.status = 'Coberto pela tese dos monofásicos'; }
        }

        var d = Object.assign({ competencia: comp, cnpjMatriz: l.meta.cnpj, arquivo: l.arquivo }, it, r);
        detalhes.push(d);
        linhaComp.itens++; tot.itens++;
        if (r.creditoPis || r.creditoCofins) { linhaComp.itensComCredito++; tot.itensComCredito++; }
        ['excessoPis', 'creditoPis', 'excessoCofins', 'creditoCofins'].forEach(function (c) { linhaComp[c] += r[c]; tot[c] += r[c]; });
        if (!prescrito) { totPrazo.creditoPis += r.creditoPis; totPrazo.creditoCofins += r.creditoCofins; }

        lancar('tema69', l, comp, prescrito, Object.assign({}, it, { baseCorreta: r.baseCorreta, excessoPis: r.excessoPis, excessoCofins: r.excessoCofins, status: r.statusPis }), r.creditoPis, r.creditoCofins);
        if (mono) lancar('monofasico', l, comp, prescrito, Object.assign({}, it, { grupo: mono.grupo, base: mono.base, status: mono.status }), mono.pis, mono.cofins);
        if (st) {
          if (st.semEntrada) { stSemEntrada.receita += it.vlItem - it.vlDesc; stSemEntrada.itens++; }
          lancar('icmsSt', l, comp, prescrito, Object.assign({}, it, { stAtribuido: st.stAtribuido, excessoPis: st.excessoPis, excessoCofins: st.excessoCofins, status: st.status }), st.pis, st.cofins);
        }

        // tema1067: exclusão do PIS/COFINS da própria base. Excesso = aliq * (vlPis + vlCofins).
        if (CST_TRIBUTADOS[it.cstPis] || CST_TRIBUTADOS[it.cstCofins]) {
          var exP67 = 0, exC67 = 0;
          var excBase67 = (it.vlPis || 0) + (it.vlCofins || 0);
          if (CST_TRIBUTADOS[it.cstPis] && it.aliqPis > 0 && excBase67 > 0)
            exP67 = Math.round(it.aliqPis / 100 * excBase67);
          if (CST_TRIBUTADOS[it.cstCofins] && it.aliqCofins > 0 && excBase67 > 0)
            exC67 = Math.round(it.aliqCofins / 100 * excBase67);
          if (exP67 || exC67)
            lancar('tema1067', l, comp, prescrito,
              Object.assign({}, it, { excessoPis: exP67, status: 'Crédito potencial — aguardar julgamento STF' }),
              exP67, exC67);
        }
      });

      // DTI: F550/F500 + C190 permite estimativa agregada quando não há C170;
      // o DOCI confirma os valores por documento e impede somar a mesma operação de novo.
      if (!(l.itens || []).length && l.blocoF && l.blocoF.consolidados) {
        var consol = l.blocoF.consolidados.linhas || [];
        var fRegistro = consol.some(function (x) { return x.registro === 'F550'; }) ? 'F550' : 'F500';
        var fRows = consol.filter(function (x) { return x.registro === fRegistro; });
        var fiscal = efdFiscal[l.meta.cnpj + '|' + comp];
        if (fRows.length) {
          var porCfop = {};
          fRows.forEach(function (x) { if (!x.cfop) return; (porCfop[x.cfop] || (porCfop[x.cfop] = [])).push(x); });
          var matched69 = 0, unmatched69 = 0;
          Object.keys(porCfop).sort().forEach(function (cfop) {
            var rows = porCfop[cfop], recCent = rows.reduce(function (s, x) { return s + x.receita; }, 0);
            var saidas190 = fiscal && fiscal.resumoC190.filter(function (x) { return x.sentido === 'saida' && x.cfop === cfop; });
            if (!saidas190 || !saidas190.length) { unmatched69++; return; }
            var vlOprCent = Math.round(saidas190.reduce(function (s, x) { return s + x.vlOpr; }, 0) * 100);
            if (Math.abs(recCent - vlOprCent) > 100) { unmatched69++; return; }
            var vlIcms = saidas190.reduce(function (s, x) { return s + x.vlIcms; }, 0) * 100;
            function excessoBase(lado, cst) {
              var tributadas = rows.filter(function (x) { return CST_TRIBUTADOS[x[cst]]; });
              var base = tributadas.reduce(function (s, x) { return s + x['base' + lado]; }, 0);
              var baseAntesIcms = tributadas.reduce(function (s, x) { return s + Math.max(0, x.receita - x['desconto' + lado]); }, 0);
              var receitaTributada = tributadas.reduce(function (s, x) { return s + x.receita; }, 0);
              var icmsAlocado = recCent ? vlIcms * receitaTributada / recCent : 0;
              var excesso = Math.min(icmsAlocado, Math.max(0, base - Math.max(0, baseAntesIcms - icmsAlocado)));
              var aliquota = base ? tributadas.reduce(function (s, x) { return s + x['base' + lado] * x['aliquota' + lado]; }, 0) / base : 0;
              return Math.round(excesso * aliquota / 100);
            }
            var credPis = excessoBase('Pis', 'cstPis'), credCofins = excessoBase('Cofins', 'cstCofins');
            if (!credPis && !credCofins) { unmatched69++; return; }
            matched69++;
            lancar('tema69', l, comp, prescrito, { registro: fRegistro + ' × C190', cfop: cfop, receita: recCent,
              vlIcms: Math.round(vlIcms), arquivoFiscal: fiscal.arquivo,
              status: 'Estimativa preliminar agregada por CFOP após comparar a base declarada com receita, descontos e ICMS; conferir NF e pagamento no DOCI' }, credPis, credCofins);
          });
          if (matched69) T.tema69.avisos.push(comp + ': estimativa preliminar por ' + matched69 + ' grupo(s) F550/F500 × C190; grupos sem conciliação por CFOP não quantificados' + (unmatched69 ? ' (' + unmatched69 + ')' : '') + '.');
          else if (fRows.length) T.tema69.avisos.push(comp + ': há ' + fRows.length + ' linha(s) ' + fRegistro + ', mas sem conciliação de receita com C190 por CFOP; não foi atribuído valor ao Tema 69 agregado.');

          var ativo = fRows.filter(function (x) { return x.cfop === '5551' || x.cfop === '6551'; });
          ativo.forEach(function (x) {
            if (!(x.vlPis || x.vlCofins)) return;
            lancar('vendaAtivoPiscofins', l, comp, prescrito, { registro: fRegistro, linhaOrigem: x.linha, cfop: x.cfop, receita: x.receita,
              cstPis: x.cstPis, cstCofins: x.cstCofins, fonteRegistro: fRegistro,
              status: 'Valor declarado em cenário de venda de ativo; operação, pagamento e eventual recuperação anterior a confirmar no DOCI' }, x.vlPis, x.vlCofins);
          });
        }

        if (!l.itens.length) {
          var tributosF = fRows.reduce(function (s, x) { return s + x.vlPis + x.vlCofins; }, 0);
          if (tributosF > 0) {
            fRows.forEach(function (x) {
              var tributos = x.vlPis + x.vlCofins;
              if (!tributos || x.cfop === '5551' || x.cfop === '6551') return; // venda de ativo é cenário alternativo à exclusão da própria base
              var p67 = CST_TRIBUTADOS[x.cstPis] ? Math.round(tributos * x.aliquotaPis / 100) : 0;
              var c67 = CST_TRIBUTADOS[x.cstCofins] ? Math.round(tributos * x.aliquotaCofins / 100) : 0;
              if (p67 || c67) lancar('tema1067', l, comp, prescrito, { registro: fRegistro, linhaOrigem: x.linha, cfop: x.cfop,
                vlPis: x.vlPis, vlCofins: x.vlCofins, excessoPis: p67,
                status: 'Cenário preliminar sobre tributos declarados em ' + fRegistro + ' às alíquotas do arquivo; DOCI confirma por documento e recolhimento' }, p67, c67);
            });
          }
        }
      }

      (l.consolidados || []).forEach(function (it) {
        var mono = calcularMonofasico(it, extras);
        if (mono) lancar('monofasico', l, comp, prescrito, Object.assign({}, it, { grupo: mono.grupo, base: mono.base, status: mono.status + ' (consolidado C180/C181/C185)' }), mono.pis, mono.cofins);
      });

      if (naoCumulativo) {
        (l.entradas || []).forEach(function (e) {
          var ins = calcularInsumo(e, comp);
          if (ins) lancar('insumos', l, comp, prescrito, Object.assign({}, e, { base: ins.base, status: ins.status }), ins.pis, ins.cofins);
          var rk = calcularRisco14592(e, comp);
          if (rk) lancar('lei14592', l, comp, prescrito, Object.assign({}, e, { excessoPis: rk.excessoPis, excessoCofins: rk.excessoCofins, status: rk.status }), rk.pis, rk.cofins);
        });
      }

      // tema118 — exclusão do ISS da base do PIS/COFINS (STF RE 592.616). Campos oficiais:
      // A100 campo 21 (VL_ISS); itens A170 campos 9-11 (CST_PIS, VL_BC_PIS, ALIQ_PIS) e 13-15 (COFINS).
      // Exclusão = min(VL_ISS, base do documento) x alíquota efetiva ponderada pela base dos itens tributados.
      // Sem itens A170 tributados, não há PIS/COFINS a excluir e nada é lançado (não é "zero" por erro de leitura).
      (l.a100 || []).forEach(function (a) {
        if (!a.vlIss) return;
        var itens = a.itens || [];
        var pisI = itens.filter(function (i) { return CST_TRIBUTADOS[i.cstPis] && i.bcPis > 0 && i.aliqPis > 0; });
        var cofI = itens.filter(function (i) { return CST_TRIBUTADOS[i.cstCofins] && i.bcCofins > 0 && i.aliqCofins > 0; });
        var bcP = pisI.reduce(function (s, i) { return s + i.bcPis; }, 0), bcC = cofI.reduce(function (s, i) { return s + i.bcCofins; }, 0);
        var aqP = bcP ? pisI.reduce(function (s, i) { return s + i.bcPis * i.aliqPis; }, 0) / bcP : 0;
        var aqC = bcC ? cofI.reduce(function (s, i) { return s + i.bcCofins * i.aliqCofins; }, 0) / bcC : 0;
        var exP = bcP ? Math.round(Math.min(a.vlIss, bcP) * aqP / 100) : 0;
        var exC = bcC ? Math.round(Math.min(a.vlIss, bcC) * aqC / 100) : 0;
        if (exP || exC)
          lancar('tema118', l, comp, prescrito,
            { numDoc: a.numDoc, data: a.data, vlIss: a.vlIss, bcPis: bcP, aliqPis: Math.round(aqP * 10000) / 10000,
              bcCofins: bcC, aliqCofins: Math.round(aqC * 10000) / 10000,
              fonte: 'EFD-Contribuições linha ' + a.linha + ' (A100 campo 21 VL_ISS; A170 campos 9-11 e 13-15)',
              status: 'Crédito potencial — aguardar julgamento STF (RE 592.616, Tema 118)' }, exP, exC);
      });
    // reintegra — Lei 12.546/2011 arts. 52-54: 2% sobre receita de exportação de manufaturados (CFOP 7.xxx)
    // pis = 0,5%; cofins = 1,5% (proporção do total de 2%)
    (l.itens || []).forEach(function (it) {
      if (!it.cfop || String(it.cfop).charAt(0) !== '7') return;
      var base = Math.max(0, (it.vlItem || 0) - (it.vlDesc || 0));
      if (!base) return;
      var pisRei = Math.round(base * 0.5 / 100);
      var cofinsRei = Math.round(base * 1.5 / 100);
      if (pisRei || cofinsRei)
        lancar('reintegra', l, comp, prescrito,
          { data: it.data || '', doc: it.doc || '', item: it.item || '', cfop: it.cfop,
            vlItem: it.vlItem || 0, vlDesc: it.vlDesc || 0, base: base,
            status: 'REINTEGRA — conferir habilitação e elegibilidade do NCM' }, pisRei, cofinsRei);
    });

    // retencoesFederais — PIS/COFINS retidos na fonte: campos oficiais VL_PIS_RET (19) e VL_COFINS_RET (20) do A100.
    // VL_PIS e VL_COFINS do A100 são o total do documento, não o retido.
    (l.a100 || []).forEach(function (a) {
      if (!a.vlPisRet && !a.vlCofinsRet) return;
      lancar('retencoesFederais', l, comp, prescrito,
        { numDoc: a.numDoc, data: a.data, vlDoc: a.vlDoc, vlIss: a.vlIss, fonte: 'EFD-Contribuições linha ' + a.linha + ' (A100 campos 19 e 20)',
          status: 'PIS/COFINS retidos na fonte — conferir cabimento e restituição (PER/DCOMP)' }, a.vlPisRet, a.vlCofinsRet);
    });

    // fretePisCofins, energiaPisCofins, manutencaoAtivos — Bloco F por NAT_BC_CRED
    if (naoCumulativo && l.blocoF && l.blocoF.creditos && l.blocoF.creditos.porNat) {
      var pn = l.blocoF.creditos.porNat;
      [['fretePisCofins', '07'], ['energiaPisCofins', '04'], ['manutencaoAtivos', '06']]
        .forEach(function (par) {
          var nat = pn[par[1]];
          if (nat && (nat.pis || nat.cofins))
            lancar(par[0], l, comp, prescrito,
              { natBcCred: par[1], base: nat.base, lancamentos: nat.lancamentos,
                status: 'Crédito apurado pelo EFD-Contribuições (NAT_BC_CRED = ' + par[1] + ')' }, nat.pis, nat.cofins);
        });
      // depreciacaoPisCofins: NAT 08 (arrendamento) + 09 (imobilizado)
      var dep = { pis: 0, cofins: 0, base: 0, lancamentos: 0 };
      ['08', '09'].forEach(function (n) {
        if (pn[n]) { dep.pis += pn[n].pis; dep.cofins += pn[n].cofins; dep.base += pn[n].base; dep.lancamentos += pn[n].lancamentos; }
      });
      if (dep.pis || dep.cofins)
        lancar('depreciacaoPisCofins', l, comp, prescrito,
          { natBcCred: '08+09', base: dep.base, lancamentos: dep.lancamentos,
            status: 'Crédito apurado pelo EFD-Contribuições (NAT_BC_CRED = 08/09 — arrendamento e imobilizado)' }, dep.pis, dep.cofins);
    }

    // creditosStPisCofins — C170 entradas com ICMS-ST (Tema 1.125 STJ)
    if (naoCumulativo) {
      (l.entradas || []).forEach(function (e) {
        if (!(e.vlIcmsSt > 0)) return;
        var base = e.vlIcmsSt;
        var pis = Math.round(base * ALIQ_NC.pis / 100), cofins = Math.round(base * ALIQ_NC.cofins / 100);
        if (pis || cofins)
          lancar('creditosStPisCofins', l, comp, prescrito,
            Object.assign({}, e, { base: base,
              status: 'Crédito PIS/COFINS sobre ICMS-ST — Tema 1.125 STJ (efeitos para frente)' }), pis, cofins);
      });
    }

      // icmsImobilizado — CIAP: parcela mensal apurada no EFD ICMS/IPI (G125.VL_PARC_APROP)
      var ciap = efdIcmsCiap[l.meta.cnpj + '|' + comp];
      if (ciap && ciap.total)
        lancar('icmsImobilizado', l, comp, prescrito,
          { arquivo: ciap.arquivo, status: 'Parcela CIAP apurada no EFD ICMS/IPI (G125) — conferir escrituração e destaque na EFD' },
          ciap.total, 0);
      else if ((opts.efdIcms || []).length && T.icmsImobilizado)
        T.icmsImobilizado.avisos.push('ATENÇÃO: EFD ICMS/IPI carregado mas sem parcela CIAP (G125.VL_PARC_APROP) para ' + l.meta.cnpj + ' em ' + comp + '. Verifique se o arquivo do período está incluído, se o Bloco G foi escriturado e se o campo VL_PARC_APROP está preenchido (não pode ser zero ou vazio).');

    // creditosExtemporaneos — registros 1100/1500 (VL_CRED_EXT_APU)
    if (naoCumulativo) {
      var extPis = 0, extCofins = 0;
      (l.creditosPosicao || []).forEach(function (p) {
        if (p.creditoExtemporaneo > 0) {
          if (p.tributo === 'pis') extPis += p.creditoExtemporaneo;
          else extCofins += p.creditoExtemporaneo;
        }
      });
      if (extPis || extCofins)
        lancar('creditosExtemporaneos', l, comp, prescrito,
          { status: 'Créditos extemporâneos declarados nos registros 1100/1500 — conferir prazo de 5 anos (CTN art. 168) e reconstituição da escrituração' }, extPis, extCofins);
    }

    // servicosEssenciais — Block A: crédito dos itens A170 com CST de crédito (50 a 66), por documento.
    if (naoCumulativo) {
      var sPis = 0, sCofins = 0, sN = 0;
      (l.a100 || []).forEach(function (a) {
        var pI = 0, cI = 0;
        (a.itens || []).forEach(function (i) {
          if (CST_CREDITO(i.cstPis)) pI += i.vlPis || 0;
          if (CST_CREDITO(i.cstCofins)) cI += i.vlCofins || 0;
        });
        if (pI || cI) { sPis += pI; sCofins += cI; sN++; }
      });
      if (sPis || sCofins)
        lancar('servicosEssenciais', l, comp, prescrito,
          { lancamentos: sN, status: 'Crédito sobre itens A170 com CST de crédito (' + sN + ' NF(s)) — conferir essencialidade à atividade (Temas 779/780 STJ); pode haver sobreposição com retencoesFederais' }, sPis, sCofins);
    }

    // embalagens — Block C, CFOP 1.052/2.052 ou descrição
    if (naoCumulativo) {
      var emPis = 0, emCofins = 0, emN = 0;
      (l.entradas || []).forEach(function (e) {
        if (!(e.vlPis || e.vlCofins)) return;
        var cfop = String(e.cfop || ''), desc = String(e.descricao || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        if (/^[12]\.052/.test(cfop) || /EMBAL|ACONDICION/.test(desc)) { emPis += e.vlPis || 0; emCofins += e.vlCofins || 0; emN++; }
      });
      if (emPis || emCofins)
        lancar('embalagens', l, comp, prescrito,
          { lancamentos: emN, status: 'Embalagens/acondicionamento com PIS/COFINS declarado (' + emN + ' item(ns), CFOP 1.052/2.052 ou descrição) — conferir uso na produção ou comercialização' }, emPis, emCofins);
    }

    // combustivelPisCofins — Block C, CFOP 1.653/2.653 ou descrição
    if (naoCumulativo) {
      var cbPis = 0, cbCofins = 0, cbN = 0;
      (l.entradas || []).forEach(function (e) {
        if (!(e.vlPis || e.vlCofins)) return;
        var cfop = String(e.cfop || ''), desc = String(e.descricao || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        if (/^[12]\.653/.test(cfop) || /COMBUST|DIESEL|GASOLINA|ETANOL|GNV/.test(desc)) { cbPis += e.vlPis || 0; cbCofins += e.vlCofins || 0; cbN++; }
      });
      if (cbPis || cbCofins)
        lancar('combustivelPisCofins', l, comp, prescrito,
          { lancamentos: cbN, status: 'Combustíveis com PIS/COFINS declarado (' + cbN + ' item(ns), CFOP 1.653/2.653 ou descrição) — conferir uso em veículo próprio na atividade' }, cbPis, cbCofins);
    }

    // bensServicosNc — Block C: todas as entradas com PIS/COFINS declarado (critério de essencialidade/relevância)
    if (naoCumulativo) {
      var bnPis = 0, bnCofins = 0, bnN = 0;
      (l.entradas || []).forEach(function (e) { if (e.vlPis || e.vlCofins) { bnPis += e.vlPis || 0; bnCofins += e.vlCofins || 0; bnN++; } });
      if (bnPis || bnCofins)
        lancar('bensServicosNc', l, comp, prescrito,
          { lancamentos: bnN, status: 'Bens/serviços Block C com PIS/COFINS declarado (' + bnN + ' item(ns)) — conferir essencialidade/relevância (Temas 779/780 STJ); inclui embalagens e combustíveis já listados em outros motores' }, bnPis, bnCofins);
    }

    // insumos (Temas 779/780 STJ) — entradas com BC declarada mas crédito não tomado
    if (naoCumulativo) {
      var insSemCred = [], insPis = 0, insCofins = 0;
      (l.entradas || []).forEach(function (e) {
        // BC declarada mas vlPis/vlCofins = 0: crédito possível não aproveitado
        if ((e.bcPis > 0 || e.bcCofins > 0) && !e.vlPis && !e.vlCofins)
          insSemCred.push({ cfop: e.cfop, ncm: e.ncm, bcPis: e.bcPis, bcCofins: e.bcCofins, descricao: e.descricao });
        // shortcut: alíquota NC padrão 1,65%/7,6%; ajustar se alíquota diferenciada
        if (e.bcPis > 0 && !e.vlPis) insPis += Math.round(e.bcPis * 165);
        if (e.bcCofins > 0 && !e.vlCofins) insCofins += Math.round(e.bcCofins * 760);
      });
      if (insSemCred.length)
        lancar('insumos', l, comp, prescrito,
          { lancamentos: insSemCred.length, itens: insSemCred, status: insSemCred.length + ' item(ns) com BC declarada e crédito não tomado — avaliar essencialidade/relevância (STJ Temas 779/780); valor estimado pelas alíquotas-padrão NC (1,65%/7,6%); conferir se alíquotas diferenciadas se aplicam' },
          insPis, insCofins);
    }

    // pisCofinsImportacao — Block C: entradas com CFOP 3.xxx (importação direta)
    var impPis = 0, impCofins = 0, impN = 0;
    (l.entradas || []).forEach(function (e) {
      if (String(e.cfop || '').charAt(0) === '3' && (e.vlPis || e.vlCofins)) {
        impPis += e.vlPis || 0; impCofins += e.vlCofins || 0; impN++;
      }
    });
    if (impPis || impCofins)
      lancar('pisCofinsImportacao', l, comp, prescrito,
        { lancamentos: impN, status: 'Block C: ' + impN + ' item(ns) com CFOP 3.xxx — conferir se aproveitou crédito PIS/COFINS-Importação (Lei 10.865/2004, art. 15)' }, impPis, impCofins);

    // IRRF — estimativa separada (não é PIS/COFINS, não entra nos totais de crédito).
    // Base: VL_DOC dos documentos em que a empresa é tomadora (A100 IND_OPER = 0), com alíquota presumida de 1,5%.
    // A EFD-Contribuições não traz o IR retido: o valor é estimativa até o comprovante de retenção.
    var irrf = { base: 0, valor: 0, notas: 0, linhas: [], premissa: 'alíquota presumida 1,5%; validar com a legislação do tipo de serviço (Lei 9.430/1996, art. 64) e com o comprovante de retenção' };
    (l.a100 || []).forEach(function (a) {
      if (a.indOper !== '0' || !a.vlDoc) return;
      var v = Math.round(a.vlDoc * 0.015);
      irrf.base += a.vlDoc; irrf.valor += v; irrf.notas++; irrf.linhas.push(a.linha);
    });
    l.irrfEstimativa = irrf;

    });

    // Aviso interno: STF (não bloqueia o cálculo)
    T.tema118.avisos.push('RESSALVA JURÍDICA (uso interno): STF RE 592.616, Tema 118 — placar 5 × 5, sem data para retomada. Alto risco. Decisão sobre aproveitamento é do responsável pelo caso.');
    T.tema1067.avisos.push('Cenário preliminar (uso interno): STF RE 1.233.096, Tema 1.067. O valor é aritmético sobre tributos declarados; não prova pagamento ou saldo disponível. A decisão de estratégia é do responsável pelo caso.');

    // Avisos diagnósticos — motores federais sem dados suficientes no EFD-Contribuições
    if (T.irpjSelic) T.irpjSelic.avisos.push('DIAGNÓSTICO: quantificação requer histórico de DCOMP/PER — IRPJ/CSLL sobre Selic em repetição de indébito não está no EFD-Contribuições; levantar processos administrativos/judiciais');
    if (T.irpjHospitalar) T.irpjHospitalar.avisos.push('DIAGNÓSTICO: motor disponível para Lucro Presumido — requer análise de atividade hospitalar e enquadramento na alíquota reduzida (Lei 9.249/1995, art. 15, §1º, III, a); dados não disponíveis no EFD-Contribuições');
    if (T.icmsIncentivosIrpj) T.icmsIncentivosIrpj.avisos.push('DIAGNÓSTICO: motor para Lucro Real — requer benefícios estaduais de ICMS, balanço contábil e LALUR; dados não disponíveis no EFD-Contribuições; verificar com contabilidade');
    if (T.icmsIncentivosPresumido) T.icmsIncentivosPresumido.avisos.push('DIAGNÓSTICO: motor para Lucro Presumido — requer análise dos benefícios estaduais de ICMS; dados não disponíveis no EFD-Contribuições; verificar com contabilidade');
    if (T.issIrpjPresumido) T.issIrpjPresumido.avisos.push('DIAGNÓSTICO: motor para Lucro Presumido — requer declarações municipais de ISS; dados não disponíveis no EFD-Contribuições');
    if (T.jcp) T.jcp.avisos.push('DIAGNÓSTICO: motor para Lucro Real — requer patrimônio líquido histórico (ECD/LALUR) para cálculo dos Juros sobre Capital Próprio (Lei 9.249/1995, art. 9º); dados não disponíveis no EFD-Contribuições');
    if (T.funrural) T.funrural.avisos.push('DIAGNÓSTICO: quantificação requer GFIP ou eSocial — contribuição sobre receita bruta rural (SENAR/RAT) não consta no EFD-Contribuições');
    if (T.ipiInsumos && !T.ipiInsumos.aplicavel) T.ipiInsumos.avisos.push((opts.efdIcms || []).length
      ? 'DIAGNÓSTICO: EFD ICMS/IPI lido, mas nenhum valor positivo de IPI em C170 com CFOP 1101 foi identificado.'
      : 'DIAGNÓSTICO: quantificação requer EFD ICMS/IPI (SPED Fiscal) — créditos de IPI sobre insumos e produtos intermediários não estão no EFD-Contribuições.');
    if (T.ipiDevolucoes) T.ipiDevolucoes.avisos.push('DIAGNÓSTICO: quantificação requer EFD ICMS/IPI (SPED Fiscal) com NF de devoluções — créditos de IPI sobre devoluções não estão no EFD-Contribuições');
    if (T.monofasicoSimples) T.monofasicoSimples.avisos.push('DIAGNÓSTICO: motor para Simples Nacional — requer PGDAS-D para identificar PIS/COFINS monofásico não segregado; dados não disponíveis no EFD-Contribuições');
    if (T.perse) T.perse.avisos.push('DIAGNÓSTICO: calcular conforme Lei 14.148/2021 (texto original — período mais amplo de elegibilidade); confirmar CNAE elegível, habilitação vigente e receitas diretamente vinculadas à atividade de eventos; confrontar com alterações da Lei 14.859/2024 e ADE RFB nº 2/2025 para definir período efetivo; decisão de permanência no programa é do responsável pelo caso');
    // --- Motores previdenciários / FAP / RAT: bridging do motor-esocial ---
    if (opts.esocial && opts.esocial.teses) {
      var esocTeses = opts.esocial.teses;
      var esocCnpj = (opts.esocial.empregador && opts.esocial.empregador.cnpj) || '00000000000000';
      var esocNome = (opts.esocial.empregador && opts.esocial.empregador.nome) || '';
      var esocL = { meta: { cnpj: esocCnpj, nome: esocNome, regime: 'eSocial', regimeCodigo: '0', retificadora: false }, arquivo: 'eSocial' };
      var prevMap = [
        ['fap', 'T009'], ['rat', 'T010'],
        ['prevSalMaternidade', 'T004'], ['prevAvisoPrevio', 'T005'],
        ['prevAfastamento', 'T006'], ['prevTercoFerias', 'T007'],
        ['prevTerceiros', 'T008'], ['ratAtividade', 'T061'],
        ['prevHorasDobradas', 'T062'], ['prevPlr', 'T063'],
        ['prevLicencaPaternidade', 'T064'], ['prevGratificacoes', 'T065'],
        ['prevAuxAlimentacao', 'T066'], ['prevAssistenciaMedica', 'T068'],
        ['ratDiversos', 'T069'], ['prevVerbaIndeniz', 'T028'],
        ['prevRevisaoRubricas', 'T059']
      ];
      prevMap.forEach(function (pair) {
        var motorId = pair[0], teseId = pair[1];
        if (!T[motorId]) return;
        var tese = esocTeses.filter(function (t) { return t.id === teseId; })[0];
        if (!tese || !tese.porComp) return;
        Object.keys(tese.porComp).sort().forEach(function (comp) {
          var pc = tese.porComp[comp];
          var val = Math.round((pc.valor || 0) * 100);
          if (!val) return;
          var prescrito = possivelmentePrescrito(comp, hoje);
          lancar(motorId, esocL, comp, prescrito,
            { fonte: 'eSocial', tese: teseId, base: pc.base || 0, status: 'Calculado via motor-esocial' }, val, 0);
        });
      });
    }

    // --- Diagnósticos dos motores dependentes de dados externos ---
    if (T.fap && !T.fap.aplicavel) T.fap.avisos.push('DIAGNÓSTICO: calcular via opts.esocial (massa salarial) × diferença de FAP vigente/contestado; confirmar com processo INSS/PREVS; prazo anual de contestação; fontes: NTEP, CAT, RAIS e CAGED');
    if (T.rat && !T.rat.aplicavel) T.rat.avisos.push('DIAGNÓSTICO: requer análise do CNAE principal por estabelecimento (RAIS/CAGED) e histórico de FAP; confrontar RAT declarado vs RAT correto; não quantificável pelo EFD-Contribuições');
    if (T.ratAtividade && !T.ratAtividade.aplicavel) T.ratAtividade.avisos.push('DIAGNÓSTICO: requer CNAE por CNPJ de cada filial e dados INSS — RAT pode variar por estabelecimento; não disponível no EFD-Contribuições');
    if (T.ratDiversos && !T.ratDiversos.aplicavel) T.ratDiversos.avisos.push('DIAGNÓSTICO: requer folha de pagamento completa (13º, DSR, bases reflexas) e GFIP/eSocial; erros na base do RAT não são identificáveis pelo EFD-Contribuições');
    if (T.ncm) T.ncm.avisos.push('DIAGNÓSTICO: requer catálogo de produtos e laudos técnicos para reclassificação de NCM; impacta IPI, PIS/COFINS e ICMS; não quantificável automaticamente');
    if (T.ncmIntegrada) T.ncmIntegrada.avisos.push('DIAGNÓSTICO: requer análise integrada multi-tributo (IPI, PIS/COFINS, ICMS, monofásicos) por NCM; catálogo de produtos e laudos técnicos necessários');
    if (T.cide) T.cide.avisos.push('DIAGNÓSTICO: requer contratos internacionais e análise de remessas ao exterior (BACEN/COBREX); não disponível no EFD-Contribuições');
    if (T.tema1093) T.tema1093.avisos.push('DIAGNÓSTICO: STJ Tema 1.093 — vedado crédito sobre aquisição de bens sujeitos à tributação monofásica para revenda; classificação desfavorável; analisar cabimento antes de usar');
    if (T.monofasicoSimples) T.monofasicoSimples.avisos.push('DIAGNÓSTICO: motor para Simples Nacional — requer PGDAS-D com segregação por produto monofásico; não disponível no EFD-Contribuições');
    if (T.prevSalMaternidade && !T.prevSalMaternidade.aplicavel) T.prevSalMaternidade.avisos.push('DIAGNÓSTICO: requer folha de pagamento e GFIP/eSocial — CPSS sobre salário-maternidade (Tema 72 STF); não disponível no EFD-Contribuições');
    if (T.prevAvisoPrevio && !T.prevAvisoPrevio.aplicavel) T.prevAvisoPrevio.avisos.push('DIAGNÓSTICO: requer folha de pagamento e GFIP/eSocial — CPSS sobre aviso-prévio indenizado (Tema 478 STJ); não disponível no EFD-Contribuições');
    if (T.prevAfastamento && !T.prevAfastamento.aplicavel) T.prevAfastamento.avisos.push('DIAGNÓSTICO: requer folha de pagamento e GFIP/eSocial — CPSS sobre 15 dias de afastamento (Tema 478 STJ); não disponível no EFD-Contribuições');
    if (T.prevTercoFerias && !T.prevTercoFerias.aplicavel) T.prevTercoFerias.avisos.push('DIAGNÓSTICO: requer folha de pagamento e GFIP/eSocial — CPSS sobre terço de férias (gozadas: incide; indenizadas: não incide per Tema 478 STJ); não disponível no EFD-Contribuições');
    if (T.prevTerceiros && !T.prevTerceiros.aplicavel) T.prevTerceiros.avisos.push('DIAGNÓSTICO: requer folha de pagamento e GFIP/eSocial — base das contribuições a terceiros limitada a 20 SM (Tema 1.079 STF pendente); não disponível no EFD-Contribuições');
    if (T.prevVerbaIndeniz && !T.prevVerbaIndeniz.aplicavel) T.prevVerbaIndeniz.avisos.push('DIAGNÓSTICO: requer análise rubrica a rubrica da folha de pagamento e GFIP/eSocial — INSS sobre verbas indenizatórias (Tema 478 STJ); não disponível no EFD-Contribuições');
    if (T.prevRevisaoRubricas && !T.prevRevisaoRubricas.aplicavel) T.prevRevisaoRubricas.avisos.push('DIAGNÓSTICO: requer folha de pagamento completa, GFIP/eSocial e DCTFWeb — revisão sistemática de rubricas com incidência indevida ou ausente; não disponível no EFD-Contribuições');
    if (T.prevHorasDobradas && !T.prevHorasDobradas.aplicavel) T.prevHorasDobradas.avisos.push('DIAGNÓSTICO: requer folha de pagamento e GFIP/eSocial — CPSS sobre horas dobradas (domingos/feriados); análise de natureza salarial vs indenizatória; não disponível no EFD-Contribuições');
    if (T.prevPlr && !T.prevPlr.aplicavel) T.prevPlr.avisos.push('DIAGNÓSTICO: requer acordos de PLR e folha de pagamento — CPSS sobre PLR conforme Lei 10.101/2000 (Tema 622 STJ); não disponível no EFD-Contribuições');
    if (T.prevLicencaPaternidade && !T.prevLicencaPaternidade.aplicavel) T.prevLicencaPaternidade.avisos.push('DIAGNÓSTICO: requer folha de pagamento e GFIP/eSocial — CPSS sobre licença-paternidade (tese análoga ao Tema 72 STF; sem precedente vinculante); não disponível no EFD-Contribuições');
    if (T.prevGratificacoes && !T.prevGratificacoes.aplicavel) T.prevGratificacoes.avisos.push('DIAGNÓSTICO: requer análise da folha e dos acordos coletivos — CPSS sobre gratificações/prêmios eventuais sem habitualidade; não disponível no EFD-Contribuições');
    if (T.prevAuxAlimentacao && !T.prevAuxAlimentacao.aplicavel) T.prevAuxAlimentacao.avisos.push('DIAGNÓSTICO: requer análise da modalidade (PAT vs não-PAT) e folha de pagamento — CPSS sobre auxílio-alimentação (Tema 1.189 STF); não disponível no EFD-Contribuições');
    if (T.prevValeTransporte) T.prevValeTransporte.avisos.push('DIAGNÓSTICO: requer folha de pagamento — CPSS sobre vale-transporte (Tema 478 STJ; parcela do empregador acima de 6% do salário não integra base); não disponível no EFD-Contribuições');
    if (T.prevAssistenciaMedica && !T.prevAssistenciaMedica.aplicavel) T.prevAssistenciaMedica.avisos.push('DIAGNÓSTICO: requer análise da folha e contratos de benefícios — CPSS sobre plano de saúde/assistência médica (Súmula 310 STJ); não disponível no EFD-Contribuições');
    if (T.icmsEnergia) T.icmsEnergia.avisos.push('DIAGNÓSTICO: requer SPED Fiscal (EFD ICMS/IPI) e faturas de energia elétrica — ICMS sobre energia elétrica em processo industrial (LC 87/1996, art. 20); não disponível no EFD-Contribuições');
    if (T.icmsInsumos) T.icmsInsumos.avisos.push('DIAGNÓSTICO: requer SPED Fiscal (EFD ICMS/IPI) — ICMS sobre insumos com crédito não aproveitado ou incorreto (LC 87/1996, art. 20); não disponível no EFD-Contribuições');
    if (T.icmsStErro) T.icmsStErro.avisos.push('DIAGNÓSTICO: requer análise de NFs e GNREs — ICMS-ST pago a maior por erro de apuração (MVA/base errada); não disponível no EFD-Contribuições');
    if (T.icmsStDiferenca) T.icmsStDiferenca.avisos.push('DIAGNÓSTICO: requer controle de preços efetivos de venda vs MVA/base presumida — RE 593.849 (Tema 201 STF); solicitar SPED Fiscal para confronto; não disponível no EFD-Contribuições');
    if (T.icmsFrete) T.icmsFrete.avisos.push('DIAGNÓSTICO: requer SPED Fiscal e conhecimentos de transporte — ICMS sobre fretes CIF na entrada (LC 87/1996, art. 20); não disponível no EFD-Contribuições');
    if (T.icmsProdutosIntermed) T.icmsProdutosIntermed.avisos.push('DIAGNÓSTICO: requer SPED Fiscal e análise do processo produtivo — ICMS sobre produtos intermediários (LC 87/1996 + RIPI); não disponível no EFD-Contribuições');
    if (T.icmsSubvencoes) T.icmsSubvencoes.avisos.push('DIAGNÓSTICO: requer análise dos benefícios estaduais de ICMS e contabilização — subvenção para investimento dedutível do IRPJ/CSLL (LC 160/2017; Tema 1.182 STJ); não disponível no EFD-Contribuições');
    if (T.icmsDifal) T.icmsDifal.avisos.push('DIAGNÓSTICO: requer NFs de saída interestaduais e análise da vigência da LC 190/2022 — ICMS-DIFAL entre contribuintes; não disponível no EFD-Contribuições');
    if (T.icmsDifalConsumidor) T.icmsDifalConsumidor.avisos.push('DIAGNÓSTICO: requer análise das vendas para consumidor final de outra UF e do período aplicável — ICMS-DIFAL e-commerce (LC 190/2022); não disponível no EFD-Contribuições');
    if (T.icmsTransferencias) T.icmsTransferencias.avisos.push('DIAGNÓSTICO: requer NFs de transferência no SPED Fiscal — ADC 49/ADI 1.945 + LC 204/2023: transferências entre filiais não são fato gerador do ICMS; não disponível no EFD-Contribuições');
    if (T.tustTusd) T.tustTusd.avisos.push('DIAGNÓSTICO: requer faturas de energia elétrica e análise da legislação estadual — TUSD/TUST na base do ICMS (Tema 1.100 STJ); não disponível no EFD-Contribuições');
    if (T.icmsEnergiaAliquota) T.icmsEnergiaAliquota.avisos.push('DIAGNÓSTICO: requer faturas de energia/telecom e legislação estadual — alíquotas majoradas de ICMS (ADI 7.195 e correlatas); não disponível no EFD-Contribuições');
    if (T.icmsEnergiaAdicional) T.icmsEnergiaAdicional.avisos.push('DIAGNÓSTICO: requer faturas de energia e legislação estadual específica — fundos estaduais (FUNCEP e similares) sobre ICMS energia; não disponível no EFD-Contribuições');
    if (T.creditosPresumidosIcms) T.creditosPresumidosIcms.avisos.push('DIAGNÓSTICO: requer análise dos benefícios estaduais de ICMS e sua classificação — créditos presumidos na base do PIS/COFINS (Tema STJ pendente); não disponível no EFD-Contribuições');
    if (T.tributacaoExterior) T.tributacaoExterior.avisos.push('DIAGNÓSTICO: requer balanços de controladas/coligadas no exterior e laudos de preço de transferência — IRPJ/CSLL sobre lucros no exterior (Lei 12.973/2014); não disponível no EFD-Contribuições');
    if (T.icmsStRessarcimento) T.icmsStRessarcimento.avisos.push('DIAGNÓSTICO: requer controle de estoque e operações de saída — ICMS-ST: ressarcimento quando operação subsequente for isenta/NT ou base inferior à presumida (LC 87/1996, art. 10); não disponível no EFD-Contribuições');
    if (T.ipiClassificacao) T.ipiClassificacao.avisos.push('DIAGNÓSTICO: requer análise produto a produto com laudos técnicos — revisão de classificação NCM/alíquota IPI (TIPI/RIPI); não disponível no EFD-Contribuições');

    var ultimoPorCnpj = {};
    usados.forEach(function (l) { if (!ultimoPorCnpj[l.meta.cnpj] || l.meta.competencia > ultimoPorCnpj[l.meta.cnpj].meta.competencia) ultimoPorCnpj[l.meta.cnpj] = l; });
    Object.keys(ultimoPorCnpj).forEach(function (cnpj) {
      var l = ultimoPorCnpj[cnpj];
      if (!(l.meta.regimeCodigo === '1' || l.meta.regimeCodigo === '3')) return;
      var sp = l.saldoCredito.pis, sc = l.saldoCredito.cofins;
      if (!l.saldoCredito.registros) return;
      lancar('saldoCredor', l, l.meta.competencia, false, { status: (sp || sc) ? 'Saldo informado nos registros M100/M500 — conferir origem' : 'Sem saldo credor informado' }, sp, sc);
    });

    // Vale-transporte (T097), por competência. Total pago: manual (opts.valeTransporte, sobrescreve) > ECD (opts.ecd, lidos de motor-ecd).
    var VT_DESCONTO_PADRAO = 0.06;
    // Parcela do empregado: manual > eSocial (opts.esocialVt = { 'AAAA-MM': reais }, de MotorEsocialExtra.descontoValeTransporte) > conta de desconto da ECD > desconhecida (null).
    // Só regime não cumulativo. Valores em centavos. Cada valor guarda a origem (ECD | eSocial | manual | EFD).
    var vtIn = opts.valeTransporte || {}, vtEsoc = opts.esocialVt || {}, vtEnt = {}, vtSemEfd = {};
    var cent = function (x) { return Math.round(Number(x) * 100) || 0; };
    if ((opts.ecd || []).length) {
      var MEcd = (typeof root !== 'undefined' && root.MotorEcd) || (function () { try { return require('./motor-ecd.js'); } catch (e) { return null; } })();
      (opts.ecd || []).forEach(function (ecd) {
        if (!MEcd || !MEcd.valeTransporte) return;
        var rr = MEcd.valeTransporte(ecd), raiz = String(ecd.cnpj || '').replace(/\D/g, '').slice(0, 8);
        rr.avisos.forEach(function (m) { T.valeTransporte.avisos.push('ECD ' + (ecd.arquivo || raiz) + ': ' + m); });
        if (rr.contasDespesa.length) T.valeTransporte.avisos.push('ECD ' + (ecd.arquivo || raiz) + ': contas lidas como vale-transporte: ' + rr.contasDespesa.slice(0, 5).map(function (c) { return c.conta + ' ' + c.nome; }).join('; ') + '. Vale-transporte em conta genérica de benefícios não é separado: conferir o plano de contas.');
        Object.keys(rr.porCompetencia).forEach(function (comp) {
          var x = rr.porCompetencia[comp];
          if (!(x.totalPago > 0)) return;
          vtEnt[raiz + '|' + comp] = { raiz: raiz, comp: comp, bruto: cent(x.totalPago), origemBruto: 'ECD',
            desc: x.descontoContabil == null ? null : cent(x.descontoContabil), origemDesc: x.descontoContabil == null ? null : 'ECD' };
        });
      });
    }
    Object.keys(vtIn).forEach(function (comp) { // manual sobrescreve o que veio da ECD na mesma competência
      var v = vtIn[comp], obj = typeof v === 'object' && v, bruto = cent(obj ? v.valor : v);
      if (bruto <= 0) return;
      Object.keys(vtEnt).forEach(function (k) { if (vtEnt[k].comp === comp) delete vtEnt[k]; });
      var temDesc = obj && v.descontoEmpregado != null && isFinite(Number(v.descontoEmpregado));
      vtEnt['*|' + comp] = { raiz: null, comp: comp, bruto: bruto, origemBruto: 'manual', desc: temDesc ? cent(v.descontoEmpregado) : null, origemDesc: temDesc ? 'manual' : null };
    });
    Object.keys(vtEnt).forEach(function (k) { // parcela do empregado: eSocial vale mais que a conta contábil de desconto
      var e = vtEnt[k];
      if (e.origemDesc !== 'manual' && vtEsoc[e.comp] != null && isFinite(Number(vtEsoc[e.comp]))) { e.desc = cent(vtEsoc[e.comp]); e.origemDesc = 'eSocial'; }
    });
    var vtModos = {};
    Object.keys(vtEnt).sort(function (a, b) { return vtEnt[a].comp < vtEnt[b].comp ? -1 : vtEnt[a].comp > vtEnt[b].comp ? 1 : a < b ? -1 : 1; }).forEach(function (k) {
      var e = vtEnt[k], comp = e.comp;
      var alvos = usados.filter(function (l) { return l.meta.competencia === comp && (e.raiz == null || String(l.meta.cnpj).replace(/\D/g, '').slice(0, 8) === e.raiz); });
      if (!alvos.length) { vtSemEfd[comp] = 1; return; }
      var lista = alvos;
      var jaTotal = alvos.reduce(function (s, l) { return s + ((l.vtApropriado && l.vtApropriado.base) || 0); }, 0);
      if (e.raiz != null) { // ECD é da empresa toda: lança uma vez só (na matriz, se houver) e abate o crédito de todos os arquivos
        lista = [alvos.filter(function (l) { return /0001\d\d$/.test(String(l.meta.cnpj).replace(/\D/g, '')); })[0] || alvos[0]];
      }
      lista.forEach(function (l) {
        if (!(l.meta.regimeCodigo === '1' || l.meta.regimeCodigo === '3')) { T.valeTransporte.avisos.push('Competência ' + comp + ' (' + l.meta.cnpj + '): regime cumulativo, sem crédito de PIS/COFINS.'); return; }
        var prescrito = possivelmentePrescrito(comp, hoje);
        var ja = e.raiz != null ? jaTotal : ((l.vtApropriado && l.vtApropriado.base) || 0);
        var desconhecido = e.desc == null, desc = desconhecido ? Math.round(e.bruto * VT_DESCONTO_PADRAO) : e.desc; // sem dado real: desconto padrão de 6% sobre o valor pago (revisão final após contrato)
        var base = Math.max(0, e.bruto - desc - ja);
        var modo = e.origemBruto === 'manual' ? (e.origemDesc === 'eSocial' ? 'Manual + eSocial' : 'Manual') : (e.origemDesc === 'eSocial' ? 'ECD + eSocial' : 'ECD apenas');
        vtModos[modo] = 1;
        lancar('valeTransporte', l, comp, prescrito, { valorBruto: e.bruto, totalPago: e.bruto, descontoEmpregado: desc, jaApropriado: ja, base: base, baseLiquidaEmpresa: base,
          modo: modo, origemPago: e.origemBruto, origemDesconto: desconhecido ? 'padrão 6%' : e.origemDesc, origemJaCreditado: 'EFD',
          status: 'A validar — tese em disputa' + (ja ? ' (descontado o crédito já lançado no F100)' : '') +
            (desconhecido ? ' · Estimativa — desconto padrão de 6% do valor pago (sem eSocial/conta de desconto); revisar na etapa final, após a assinatura do contrato' : '') },
          Math.round(base * ALIQ_NC.pis / 100), Math.round(base * ALIQ_NC.cofins / 100));
      });
    });
    Object.keys(vtSemEfd).sort().forEach(function (c) { T.valeTransporte.avisos.push('Competência ' + c + ': sem EFD-Contribuições correspondente; valor não calculado.'); });
    Object.keys(vtEsoc).forEach(function (c) { if (!Object.keys(vtEnt).some(function (k) { return vtEnt[k].comp === c; })) T.valeTransporte.avisos.push('Competência ' + c + ': desconto de vale-transporte lido no eSocial, mas sem valor pago (ECD ou manual) para calcular.'); });
    T.valeTransporte.modo = Object.keys(vtModos).join(' / ') || null;
    if (T.valeTransporte.modo) T.valeTransporte.avisos.push('Modo de apuração: ' + T.valeTransporte.modo + '. Total pago, parcela do empregado e base líquida da empresa aparecem separados por competência, com a origem de cada valor.');
    if (T.valeTransporte.aplicavel) T.valeTransporte.avisos.push('Tese em disputa: a Receita só admite o crédito para mão de obra empregada diretamente na produção ou prestação do serviço (IN RFB 2.121/2022, art. 176 — conferir). Valor potencial, fora do recuperável; depende de decisão judicial ou de pedido administrativo. Se a empresa já tomou crédito, ele foi abatido apenas quando o F100 descreve o vale-transporte.');

    // Veículos usados equiparados à consignação (T098): rateio dos créditos comuns (0111 + M105/M505) recalculado com a margem no lugar da venda total.
    // Venda e custo por competência: manual (opts.veiculosUsados {'AAAA-MM': {venda, custo}}, sobrescreve) > ECD (opts.ecd) > EFD (itens de saída/entrada de veículo usado).
    var vuIn = opts.veiculosUsados || {}, vuEnt = {}, vuSemEfd = {}, vuModos = {};
    var normV = function (t) { return String(t || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
    var RE_VEIC = /VEICUL|AUTOMOVEL|CARRO\b|CAMINHONETE|CAMIONETE|MOTOCICLETA|\bMOTO\b|UTILITARIO|PICK ?UP|\bSUV\b|SEDAN|HATCH/, RE_USADO = /USAD|SEMI ?NOV/;
    var ehVeicUsado = function (it) {
      var d = normV(it.descricao), ncm = String(it.ncm || '').replace(/\D/g, '');
      return (/^(8703|8704|8711)/.test(ncm) || RE_VEIC.test(d)) && RE_USADO.test(d);
    };
    var raizDe = function (l) { return String(l.meta.cnpj).replace(/\D/g, '').slice(0, 8); };
    var efdVC = {}; // raiz|comp -> { venda, custo } somados nos arquivos EFD
    usados.forEach(function (l) {
      var v = 0, c = 0;
      l.itens.forEach(function (it) { if (ehVeicUsado(it)) v += (it.vlItem || 0) - (it.vlDesc || 0); });
      (l.entradas || []).forEach(function (it) { if (ehVeicUsado(it)) c += (it.vlItem || 0) - (it.vlDesc || 0); });
      if (v > 0 || c > 0) { var k = raizDe(l) + '|' + l.meta.competencia; var x = efdVC[k] = efdVC[k] || { venda: 0, custo: 0 }; x.venda += v; x.custo += c; }
    });
    Object.keys(efdVC).forEach(function (k) {
      var x = efdVC[k], pz = k.split('|');
      if (x.venda > 0) vuEnt[k] = { raiz: pz[0], comp: pz[1], venda: x.venda, custo: x.custo, origemVenda: 'EFD', origemCusto: x.custo > 0 ? 'EFD' : 'não identificado' };
    });
    (opts.ecd || []).forEach(function (ecd) {
      var MEcd = (typeof root !== 'undefined' && root.MotorEcd) || (function () { try { return require('./motor-ecd.js'); } catch (e) { return null; } })();
      if (!MEcd || !MEcd.veiculosUsados) return;
      var rr = MEcd.veiculosUsados(ecd), raiz = String(ecd.cnpj || '').replace(/\D/g, '').slice(0, 8);
      rr.avisos.forEach(function (m) { T.veiculosUsados.avisos.push('ECD ' + (ecd.arquivo || raiz) + ': ' + m); });
      if (rr.contasVenda.length || rr.contasCusto.length) T.veiculosUsados.avisos.push('ECD ' + (ecd.arquivo || raiz) + ': contas lidas — venda: ' + (rr.contasVenda.map(function (c) { return c.conta + ' ' + c.nome; }).join('; ') || '—') + '; custo: ' + (rr.contasCusto.map(function (c) { return c.conta + ' ' + c.nome; }).join('; ') || '—') + '.');
      Object.keys(rr.porCompetencia).forEach(function (comp) {
        var x = rr.porCompetencia[comp];
        if (!(x.venda > 0)) return;
        var venda = cent(x.venda), custo = cent(x.custo), ef = efdVC[raiz + '|' + comp];
        var oc = 'ECD';
        if (!(custo > 0) && ef && ef.custo > 0) { custo = ef.custo; oc = 'EFD'; } else if (!(custo > 0)) oc = 'não identificado';
        vuEnt[raiz + '|' + comp] = { raiz: raiz, comp: comp, venda: venda, custo: custo, origemVenda: 'ECD', origemCusto: oc };
      });
    });
    Object.keys(vuIn).forEach(function (comp) { // manual sobrescreve o que veio de ECD/EFD na mesma competência
      var v = vuIn[comp] || {}, venda = cent(v.venda), custo = cent(v.custo);
      if (venda <= 0) return;
      Object.keys(vuEnt).forEach(function (k) { if (vuEnt[k].comp === comp) delete vuEnt[k]; });
      vuEnt['*|' + comp] = { raiz: null, comp: comp, venda: venda, custo: custo, origemVenda: 'manual', origemCusto: custo > 0 ? 'manual' : 'não identificado' };
    });
    Object.keys(vuEnt).sort(function (a, b) { return vuEnt[a].comp < vuEnt[b].comp ? -1 : vuEnt[a].comp > vuEnt[b].comp ? 1 : a < b ? -1 : 1; }).forEach(function (k) {
      var e = vuEnt[k], comp = e.comp;
      var alvos = usados.filter(function (l) { return l.meta.competencia === comp && (e.raiz == null || raizDe(l) === e.raiz); });
      if (!alvos.length) { vuSemEfd[comp] = 1; return; }
      var l = alvos.filter(function (x) { return /0001\d\d$/.test(String(x.meta.cnpj).replace(/\D/g, '')); })[0] || alvos[0]; // 0111 e M105/M505 são da escrituração da matriz
      var tag = 'Competência ' + comp + ' (' + l.meta.cnpj + '): ';
      if (l.meta.regimeCodigo !== '3') { T.veiculosUsados.avisos.push(tag + 'não aplicável: a empresa não está nos dois regimes (cumulativo e não cumulativo) na EFD (0110).'); return; }
      var r = l.rateio || {};
      if (r.apropriacao && r.apropriacao !== '2') { T.veiculosUsados.avisos.push(tag + 'não aplicável: os créditos não são apropriados por rateio proporcional (0110, IND_APRO_CRED = ' + r.apropriacao + ').'); return; }
      if (!r.rec || !(r.rec.total > 0)) { T.veiculosUsados.avisos.push(tag + 'EFD sem o registro 0111 (receita bruta para o rateio): não foi possível recalcular o coeficiente.'); return; }
      if (!(e.custo > 0)) { T.veiculosUsados.avisos.push(tag + 'venda de usados de ' + formatarReais(e.venda) + ' identificada (' + e.origemVenda + '), mas o custo de aquisição não foi identificado: informe-o em opts.veiculosUsados para calcular a margem.'); return; }
      var prescrito = possivelmentePrescrito(comp, hoje);
      var nc = r.rec.ncTrib + r.rec.ncNt + r.rec.ncExp, margem = Math.max(0, e.venda - e.custo), reduz = e.venda - margem;
      var coefDecl = nc / r.rec.total, den = r.rec.total - reduz, coefNovo = den > 0 ? nc / den : coefDecl;
      var pct = function (x) { return (Math.round(x * 10000) / 100).toFixed(2) + '%'; };
      var baseComum = function (rows) { return rows.filter(function (x) { return x.cum > 0; }).reduce(function (s, x) { return s + x.tot; }, 0); };
      var bPis = baseComum(r.m105), bCof = baseComum(r.m505);
      var totPis = r.m105.reduce(function (s, x) { return s + x.tot; }, 0), ncPis = r.m105.reduce(function (s, x) { return s + x.nc; }, 0);
      var notas = [];
      var jaMargem = r.rec.cum < e.venda - 100; // receita cumulativa menor que a venda de usados: a venda total não está no 0111
      if (totPis > 0 && Math.abs(ncPis / totPis - coefDecl) > 0.005) notas.push('o coeficiente efetivo do M105 (' + pct(ncPis / totPis) + ') difere do calculado pelo 0111 (' + pct(coefDecl) + ')');
      var dif = jaMargem ? 0 : (coefNovo - coefDecl);
      var pis = Math.round(bPis * dif * ALIQ_NC.pis / 100), cofins = Math.round(bCof * dif * ALIQ_NC.cofins / 100);
      var modo = e.origemVenda === e.origemCusto ? e.origemVenda : e.origemVenda + ' + ' + e.origemCusto;
      vuModos[modo] = 1;
      var st = jaMargem ? 'Sem diferença — a receita cumulativa do 0111 (' + formatarReais(r.rec.cum) + ') é menor que a venda de usados: a margem parece já usada no rateio'
        : (!(bPis || bCof) ? 'Sem créditos comuns rateados (M105/M505) no período' : 'A validar — tese em disputa');
      st += (e.origemCusto === 'EFD' ? ' · Custo estimado pelas entradas de veículos usados no mês; confirmar por operação' : '') +
        ' · Confirmar a opção pela equiparação à consignação (Lei 9.716/1998, art. 5º) e o controle de custo e margem por operação' + (notas.length ? ' · Atenção: ' + notas.join('; ') : '');
      lancar('veiculosUsados', l, comp, prescrito, { modo: modo, vendaUsados: e.venda, origemVenda: e.origemVenda, custoUsados: e.custo, origemCusto: e.origemCusto, margem: margem,
        coefDeclarado: pct(coefDecl), coefMargem: pct(coefNovo), baseComumPis: bPis, baseComumCofins: bCof, status: st }, pis, cofins);
    });
    Object.keys(vuSemEfd).sort().forEach(function (c) { T.veiculosUsados.avisos.push('Competência ' + c + ': sem EFD-Contribuições correspondente; valor não calculado.'); });
    T.veiculosUsados.modo = Object.keys(vuModos).join(' / ') || null;
    if (T.veiculosUsados.aplicavel) T.veiculosUsados.avisos.push('Tese em disputa: depende de a empresa ter optado pela equiparação à consignação (Lei 9.716/1998, art. 5º) e de manter controle de custo e margem por operação. O amparo é a Solução de Consulta Cosit 543/2017 (19/12/2017), lida em fontes secundárias: conferir o texto oficial. Valor potencial, fora do recuperável; crédito escritural, sem Selic.');

    if (stSemEntrada.itens > 0) {
      T.icmsSt.avisos.push(stSemEntrada.itens + ' item(ns) vendidos com ICMS-ST (CST x60) sem entrada correspondente nos arquivos (receita de ' + formatarReais(stSemEntrada.receita) +
        '). Para quantificar, carregue os meses de compra ou a EFD ICMS/IPI.');
    }
    if (T.monofasico.aplicavel) T.monofasico.avisos.push('Classificação por NCM a partir de tabela inicial: confira NCM a NCM e a condição de revendedor antes do pedido.');
    if (T.insumos.aplicavel) T.insumos.avisos.push('Valores potenciais, não somados ao recuperável: cada item depende de análise de essencialidade ou relevância e de o fornecedor ser pessoa jurídica.');
    if (T.lei14592.aplicavel) T.lei14592.avisos.push('Passivo potencial: se confirmado, deve ser regularizado e abatido antes de pedir restituição.');

    var leitura = explicarLeitura(usados, T, corte5anos);
    var resumoF = resumirPorCompetencia(usados);
    // IRRF retido na fonte (estimativa): valor próprio em total.irrf, nunca somado a PIS/COFINS.
    var irrfTot = { base: 0, valor: 0, notas: 0, linhas: [], premissa: '' };
    usados.forEach(function (l) {
      var q = l.irrfEstimativa; if (!q || !q.valor) return;
      irrfTot.base += q.base; irrfTot.valor += q.valor; irrfTot.notas += q.notas;
      irrfTot.linhas = irrfTot.linhas.concat(q.linhas.map(function (n) { return l.meta.cnpj + ' · EFD linha ' + n; }));
      irrfTot.premissa = q.premissa;
    });
    if (T.retencaoIrAdm) {
      var tIr = T.retencaoIrAdm;
      tIr.irrf = irrfTot; tIr.estimativa = true;
      tIr.total.irrf = irrfTot.valor; tIr.totalNoPrazo.irrf = irrfTot.valor;
      tIr.aplicavel = irrfTot.valor > 0;
      tIr.avisos.push('ESTIMATIVA: IRRF retido calculado sobre o VL_DOC das notas tomadas (A100 IND_OPER 0) com alíquota presumida de 1,5%. Não é retenção comprovada: a EFD-Contribuições não traz o IR retido. Confirmar com o comprovante de retenção e a DIRF/e-Financeira do pagador.');
    }
    var teses = CATALOGO.filter(function (c) { return c.calculada; }).map(function (c) {
      var t = T[c.id];
      t.competencias = Object.keys(t.competencias).sort().map(function (k) { return t.competencias[k]; });
      return t;
    });
    // Créditos escriturais já apropriados na escrituração (M100/M500) e utilizados contra os débitos do mês: informativo, NÃO é oportunidade nem entra nos totais.
    var credAprov = { linhas: [], total: { pis: 0, cofins: 0 }, nota: 'Créditos escriturais apropriados e utilizados (informativo, não é oportunidade). Já foram descontados das contribuições a recolher na própria EFD; recuperar de novo exigiria crédito não apropriado.' };
    usados.forEach(function (l) {
      var ca = l.creditosApropriados; if (!ca || !(ca.pis || ca.cofins)) return;
      credAprov.linhas.push({ cnpj: l.meta.cnpj, competencia: l.meta.competencia, pis: ca.pis, cofins: ca.cofins, saldoPis: l.saldoCredito.pis, saldoCofins: l.saldoCredito.cofins });
      credAprov.total.pis += ca.pis; credAprov.total.cofins += ca.cofins;
    });
    credAprov.linhas.sort(function (a, b) { return a.competencia < b.competencia ? -1 : 1; });
    if (T.saldoCredor) T.saldoCredor.avisos.push('Saldo transportado informado em M100/M500 não entrou no potencial: os registros lidos não demonstram a competência de formação nem o saldo ainda disponível após utilizações anteriores.');
    var recuperavel = { pis: 0, cofins: 0 }, recuperavelNoPrazo = { pis: 0, cofins: 0 }, potencial = { pis: 0, cofins: 0 }, risco = { pis: 0, cofins: 0 };
    teses.forEach(function (t) {
      if (t.natureza === 'credito') {
        recuperavel.pis += t.totalNoPrazo.pis; recuperavel.cofins += t.totalNoPrazo.cofins;
        recuperavelNoPrazo.pis += t.totalNoPrazo.pis; recuperavelNoPrazo.cofins += t.totalNoPrazo.cofins;
      } else if (t.natureza === 'potencial') { potencial.pis += t.totalNoPrazo.pis; potencial.cofins += t.totalNoPrazo.cofins; potencial.irrf = (potencial.irrf || 0) + (t.totalNoPrazo.irrf || 0); }
      else if (t.natureza === 'risco') { risco.pis += t.total.pis; risco.cofins += t.total.cofins; }
    });

    return {
      versaoMotor: VERSAO_MOTOR,
      tese: 'Exclusão do ICMS da base de cálculo do PIS/COFINS (STF, Tema 69 — RE 574.706)',
      geradoEm: hoje.toISOString(),
      regimes: Object.keys(regimes),
      // Tema 69 (formato v0.1)
      competencias: Object.keys(competencias).sort().map(function (k) { return competencias[k]; }),
      total: tot, totalNoPrazo: totPrazo, detalhes: detalhes,
      // Todas as teses
      teses: teses,
      resumo: { recuperavel: recuperavel, recuperavelNoPrazo: recuperavelNoPrazo, potencial: potencial, risco: risco },
      creditosAproveitados: credAprov.linhas.length ? credAprov : null,
      catalogo: CATALOGO,
      leitura: leitura,
      // Bloco F e apuração M resumidos por CNPJ/competência; estimativas preliminares estão detalhadas nas teses.
      blocoF: resumoF.blocoF,
      apuracaoM: resumoF.apuracaoM,
      avisos: avisos
    };
  }

  function formatarReais(c) {
    var neg = c < 0; c = Math.abs(Math.round(c));
    var s = Math.floor(c / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    var r = (c % 100).toString(); if (r.length < 2) r = '0' + r;
    return (neg ? '-' : '') + 'R$ ' + s + ',' + r;
  }

  var api = {
    VERSAO_MOTOR: VERSAO_MOTOR,
    lerEfdContribuicoes: lerEfdContribuicoes,
    calcularItem: calcularItem,
    calcularMonofasico: calcularMonofasico,
    calcularIcmsSt: calcularIcmsSt,
    possivelmentePrescrito: possivelmentePrescrito,
    classificarMonofasico: classificarMonofasico,
    apurar: apurar,
    resumirBlocoF: resumirBlocoF, resumirApuracaoM: resumirApuracaoM,
    CATALOGO: CATALOGO, MONOFASICOS: MONOFASICOS,
    LEIAUTE: LEIAUTE_PADRAO, LEIAUTE_LEGADO: L_LEGADO, LEIAUTE_CATALOGO: LEIAUTE_CATALOGO,
    centavos: centavos, aliquota: aliquota, quantidade: quantidade, formatarReais: formatarReais
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MotorCreditos = api;
})(typeof window !== 'undefined' ? window : this);
