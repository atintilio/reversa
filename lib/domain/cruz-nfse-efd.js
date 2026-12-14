'use strict';
// Cruzamento de NFS-e (saída de lerNfseXml, nfse-xml.js) com os documentos de serviço da EFD-Contribuições.
//
// REGISTRO DA EFD: A100 (Documento - Nota Fiscal de Serviço), que traz VL_DOC, VL_ISS, VL_PIS_RET e VL_COFINS_RET.
// C100/C170 (usados no cruzamento de NF-e) são de nota de mercadoria; NFS-e é escriturada em A100/A170.
//
// efd.servicos: lista normalizada de registros A100. Contrato de cada item:
//   { linha, chave, numero, serie, cnpjPart, codSit, vlDoc, vlIss, vlPisRet, vlCofinsRet }
//   cnpjPart   CNPJ do prestador (COD_PART via 0150)
//   vlPisRet / vlCofinsRet  null quando o arquivo não informa o campo: a retenção fica como não comparada.
// O leitor motor-creditos.js ainda não expõe, no A100, CHV_NFSE, COD_PART (CNPJ), VL_PIS_RET nem VL_COFINS_RET.
// Esse adaptador precisa existir antes do uso com arquivo real.
//
// Campos comparados (tolerância de R$ 0,01 por campo):
//   vServicos (ValorServicos) x VL_DOC                -> valor do documento
//   vIss (ValorIss)           x VL_ISS
//   vPisRet (ValorPis)        x VL_PIS_RET             -> só quando a EFD tiver o campo
//   vCofinsRet (ValorCofins)  x VL_COFINS_RET          -> só quando a EFD tiver o campo
// Campo ausente no XML ou no arquivo: fica em naoComparados, nunca vira confere.
//
// Vínculo: número da nota + CNPJ (prestador ou tomador da NFS-e) igual ao CNPJ do participante do A100.
// A NFS-e não traz chave de acesso de 44 dígitos, então não há casamento por chave.
//
// Status (mesmas classificações do cruzamento de NF-e):
//   confere          valor comparado e nenhuma diferença acima da tolerância
//   divergente       diferença acima da tolerância, documento cancelado na EFD, ou vServicos sem valor escriturado
//   nao_escriturada  NFS-e sem registro A100 correspondente
//   nao_na_nfe       registro A100 (não cancelado) sem NFS-e nas notas informadas

const TOLERANCIA_CENTAVOS = 1; // |diferença| <= R$ 0,01
const COD_SIT_SEM_VALORES = { '02': 1, '03': 1, '04': 1, '05': 1 };

function digitos(s) { return String(s == null ? '' : s).replace(/\D+/g, ''); }
function chaveValida(s) { const d = digitos(s); return d.length === 44 ? d : ''; }
function numeroNorm(s) { const d = digitos(s); return d ? String(parseInt(d, 10)) : ''; }
function centavos(v) { return Math.round(Number(v) * 100); }
function r2(v) { return Math.round(Number(v) * 100) / 100; }
function numOuNull(v) { return v === null || v === undefined || v === '' ? null : Number(v); }

// Uma linha por documento A100 escriturado.
function registrosEfd(servicos, lacunas) {
  let semCnpj = 0;
  const regs = servicos.map(function (s) {
    const cnpjPart = digitos(s.cnpjPart) || null;
    if (!cnpjPart) semCnpj++;
    return {
      chave: chaveValida(s.chave), numero: numeroNorm(s.numero), serie: numeroNorm(s.serie),
      cnpjPart: cnpjPart, codSit: s.codSit || null, linha: s.linha == null ? null : s.linha,
      vlDoc: numOuNull(s.vlDoc), vlIss: numOuNull(s.vlIss),
      vlPisRet: numOuNull(s.vlPisRet), vlCofinsRet: numOuNull(s.vlCofinsRet)
    };
  });
  if (semCnpj) lacunas.push(semCnpj + ' registro(s) A100 sem CNPJ do prestador (COD_PART sem 0150): não conferidos por número.');
  return regs;
}

// Localiza o registro A100 da NFS-e pelo número e por um dos CNPJs (prestador ou tomador).
function localizar(nfse, regs, usados) {
  const numero = numeroNorm(nfse.numero);
  const cnpjs = [nfse.prestadorCnpj, nfse.tomadorCnpj].filter(Boolean);
  if (!numero || !cnpjs.length) return null;
  const r = regs.find(function (x) {
    return !usados.has(x) && x.numero === numero && x.cnpjPart && cnpjs.indexOf(x.cnpjPart) >= 0;
  });
  return r ? { reg: r, criterio: 'numero_cnpj' } : null;
}

function nfseResumida(nfse) {
  return {
    numero: nfse.numero || '', codigoVerificacao: nfse.codigoVerificacao || '', dataEmissao: nfse.dataEmissao || null,
    prestadorCnpj: nfse.prestadorCnpj || null, tomadorCnpj: nfse.tomadorCnpj || null,
    issRetido: nfse.issRetido === undefined ? null : nfse.issRetido, valores: Object.assign({}, nfse.valores)
  };
}

function efdResumido(reg) {
  return {
    chave: reg.chave || '', numero: reg.numero || '', serie: reg.serie || '', codSit: reg.codSit || null,
    linha: reg.linha, cnpjPart: reg.cnpjPart || null,
    valores: { vlDoc: reg.vlDoc, vlIss: reg.vlIss, vlPisRet: reg.vlPisRet, vlCofinsRet: reg.vlCofinsRet }
  };
}

function compararCampos(nfse, reg) {
  const diferencas = [], naoComparados = [];
  const v = nfse.valores || {};
  const campos = [
    ['vServicos', v.vServicos, reg.vlDoc, 'EFD (A100) sem VL_DOC'],
    ['vIss', v.vIss, reg.vlIss, 'EFD (A100) sem VL_ISS'],
    ['vPisRet', v.vPisRet, reg.vlPisRet, 'EFD sem campo VL_PIS_RET ou não informado no arquivo'],
    ['vCofinsRet', v.vCofinsRet, reg.vlCofinsRet, 'EFD sem campo VL_COFINS_RET ou não informado no arquivo']
  ];
  const comparados = {};
  campos.forEach(function (c) {
    const campo = c[0], nfseVal = c[1], efdVal = c[2], motivoEfd = c[3];
    if (nfseVal === null || nfseVal === undefined) { naoComparados.push({ campo: campo, motivo: 'campo ausente no XML' }); return; }
    if (efdVal === null || efdVal === undefined) { naoComparados.push({ campo: campo, motivo: motivoEfd }); return; }
    comparados[campo] = true;
    const diff = centavos(nfseVal) - centavos(efdVal);
    if (Math.abs(diff) > TOLERANCIA_CENTAVOS) diferencas.push({ campo: campo, nfse: r2(nfseVal), efd: r2(efdVal), diferenca: r2(diff / 100) });
  });
  return { diferencas, naoComparados, vServicosComparado: !!comparados.vServicos };
}

function classificar(nfse, reg) {
  const c = compararCampos(nfse, reg);
  let status = 'confere', motivo = '';
  if (reg.codSit && COD_SIT_SEM_VALORES[reg.codSit]) {
    status = 'divergente';
    motivo = 'EFD registra o documento com COD_SIT ' + reg.codSit + ' (sem valores escriturados), mas a NFS-e existe';
  } else if (c.diferencas.length) {
    status = 'divergente';
    motivo = 'diferença acima de R$ 0,01 em ' + c.diferencas.map(function (d) { return d.campo; }).join(', ');
  } else if (!c.vServicosComparado) {
    status = 'divergente';
    motivo = 'vServicos sem valor escriturado para comparar (VL_DOC ausente)';
  }
  return { status, motivo, diferencas: c.diferencas, naoComparados: c.naoComparados };
}

// nfses: array de notas de lerNfseXml(...).notas
// efd:   { servicos: [registros A100 normalizados, ver contrato no topo] }
function cruzarNfseComEfd(opts) {
  const nfses = (opts && opts.nfses) || [];
  const efd = (opts && opts.efd) || {};
  const lacunas = [], avisos = [];
  const temServicos = Array.isArray(efd.servicos);
  if (!temServicos) lacunas.push('EFD-Contribuições (A100) não informada: nenhuma NFS-e conferida.');
  if (temServicos && efd.servicos.length && efd.servicos.every(function (s) { return s.vlPisRet == null && s.vlCofinsRet == null; })) {
    lacunas.push('EFD sem VL_PIS_RET e VL_COFINS_RET nos registros A100: retenções de PIS/COFINS não conferidas.');
  }
  nfses.forEach(function (n) {
    if (!n.prestadorCnpj && !n.tomadorCnpj) lacunas.push('NFS-e ' + (n.numero || '(sem número)') + ' sem CNPJ de prestador nem de tomador: não conferível.');
  });

  const regs = temServicos ? registrosEfd(efd.servicos, lacunas) : [];
  const usados = new Set();
  const itens = [];

  nfses.forEach(function (nfse) {
    const loc = localizar(nfse, regs, usados);
    if (!loc) {
      itens.push({ status: 'nao_escriturada', numero: nfse.numero || '', criterio: null, nfse: nfseResumida(nfse), efd: null, diferencas: [], naoComparados: [], motivo: 'NFS-e sem registro A100 correspondente' });
      return;
    }
    usados.add(loc.reg);
    const cls = classificar(nfse, loc.reg);
    itens.push({ status: cls.status, numero: nfse.numero || '', criterio: loc.criterio, nfse: nfseResumida(nfse), efd: efdResumido(loc.reg), diferencas: cls.diferencas, naoComparados: cls.naoComparados, motivo: cls.motivo });
  });

  const ignorados = { cancelados: 0 };
  const naoNaNfe = [];
  regs.forEach(function (reg) {
    if (usados.has(reg)) return;
    if (reg.codSit && COD_SIT_SEM_VALORES[reg.codSit]) { ignorados.cancelados++; return; }
    naoNaNfe.push(reg);
  });
  naoNaNfe.forEach(function (reg) {
    itens.push({ status: 'nao_na_nfe', numero: reg.numero || '', criterio: null, nfse: null, efd: efdResumido(reg), diferencas: [], naoComparados: [],
      motivo: 'registro A100 escriturado sem NFS-e nas notas informadas' });
  });
  if (naoNaNfe.some(function (r) { return !r.cnpjPart; })) lacunas.push('Registros A100 sem CNPJ do prestador: listados como nao_na_nfe por cautela.');

  const resumo = { confere: 0, divergente: 0, nao_escriturada: 0, nao_na_nfe: 0, ignorados: ignorados };
  itens.forEach(function (i) { resumo[i.status]++; });
  return { itens, resumo, lacunas, avisos };
}


// Adaptador: saída do motor-creditos.js (res.a100 + res.participantes0150) para o contrato de efd.servicos.
// COD_PART é convertido em CNPJ pelo registro 0150. Campo de retenção ausente no arquivo vira null (não comparado).
function servicosDeMotorEfd(res) {
  const part = (res && res.participantes0150) || {};
  return ((res && res.a100) || []).map(function (a) {
    return {
      linha: a.linha, chave: a.chave || null, numero: a.numDoc || null, serie: a.ser || null,
      cnpjPart: part[a.codPart] || null, codSit: a.codSit || null, vlDoc: a.vlDoc,
      vlIss: a.vlIss, vlPisRet: a.vlPisRet == null ? null : a.vlPisRet, vlCofinsRet: a.vlCofinsRet == null ? null : a.vlCofinsRet,
    };
  });
}

module.exports = { cruzarNfseComEfd, servicosDeMotorEfd, TOLERANCIA_CENTAVOS };
