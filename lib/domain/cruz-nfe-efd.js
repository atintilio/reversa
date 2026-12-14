'use strict';
// Cruzamento de NF-e (saída de lerNfeXml, nfe-xml.js) com os registros escriturados:
//   efd.icms         = resultado de lerEfdIcms (motor-efd-icms.js): usa notas (C100) e participantes (0150)
//   efd.contribuicoes = resultado de lerEfdContribuicoes (motor-creditos.js): usa itens e entradas (C170)
//
// Campos comparados (tolerância de R$ 0,01 por campo):
//   vNF (C100 VL_DOC), vICMS (C100 VL_ICMS), vIPI (C100 VL_IPI)  -> requer efd.icms
//   vPIS, vCOFINS (soma dos C170 VL_PIS / VL_COFINS)              -> requer efd.contribuicoes
//
// Status:
//   confere          vNF comparado e nenhuma diferença acima da tolerância
//   divergente       diferença acima da tolerância, documento cancelado na EFD, ou vNF sem valor escriturado
//   nao_escriturada  NF-e sem registro C100 correspondente
//   nao_na_nfe       registro escriturado (modelo 55, não cancelado) sem NF-e na entrada

const TOLERANCIA_CENTAVOS = 1; // |diferença| <= R$ 0,01
const COD_SIT_SEM_VALORES = { '02': 1, '03': 1, '04': 1, '05': 1 };
const CAMPOS_ICMS = ['vNF', 'vICMS', 'vIPI'];
const CAMPOS_CONTRIB = ['vPIS', 'vCOFINS'];

function digitos(s) { return String(s == null ? '' : s).replace(/\D+/g, ''); }
function chaveValida(s) { const d = digitos(s); return d.length === 44 ? d : ''; }
function numeroNorm(s) { const d = digitos(s); return d ? String(parseInt(d, 10)) : ''; }
function centavos(v) { return Math.round(Number(v) * 100); }
function r2(v) { return Math.round(Number(v) * 100) / 100; }

// Campos da chave de acesso (layout padrão da NF-e): cUF 2, AAMM 4, CNPJ 14, mod 2, série 3, nNF 9, ...
function dadosDaChave(chave) {
  if (!chave) return null;
  return { cnpj: chave.slice(6, 20), codMod: chave.slice(20, 22), serie: numeroNorm(chave.slice(22, 25)), numero: numeroNorm(chave.slice(25, 34)) };
}

// Uma linha por documento escriturado, fundindo EFD-ICMS (cabeçalho) e EFD-Contribuições (soma dos C170).
function registrosEfd(efd, lacunas, avisos) {
  const regs = [];
  const porChave = {};
  const participantes = {};
  if (efd.icms && Array.isArray(efd.icms.participantes)) {
    efd.icms.participantes.forEach(function (p) { participantes[p.codPart] = digitos(p.cnpj) || null; });
  }
  let semChave = 0, semCnpj = 0, orfaos = 0;

  if (efd.icms) {
    (efd.icms.notas || []).forEach(function (n) {
      if (n.semC100) { orfaos++; return; }
      const chave = chaveValida(n.chave);
      const reg = {
        fontes: { icms: true, contrib: false }, chave: chave, numero: numeroNorm(n.numDoc), serie: numeroNorm(n.ser),
        cnpjPart: participantes[n.codPart] || null, codMod: n.codMod || null, codSit: n.codSit || null, linha: n.linha,
        vlDoc: n.vlDoc, vlIcms: n.vlIcms, vlIpi: n.vlIpi, vlPis: null, vlCofins: null, itensContrib: 0
      };
      regs.push(reg);
      if (chave) (porChave[chave] = porChave[chave] || []).push(reg);
    });
    if (orfaos) avisos.push(orfaos + ' registro(s) C170/C190 sem C100 na EFD-ICMS/IPI: ignorados no cruzamento.');
  }

  if (efd.contribuicoes) {
    const grupos = {};
    const itens = [].concat(efd.contribuicoes.itens || [], efd.contribuicoes.entradas || []);
    itens.forEach(function (it) {
      const chave = chaveValida(it.chave);
      const k = chave ? 'c:' + chave : 'l:' + [it.linhaDoc, it.estab, numeroNorm(it.doc), numeroNorm(it.serie)].join('|');
      const g = grupos[k] || (grupos[k] = { chave: chave, numero: numeroNorm(it.doc), serie: numeroNorm(it.serie), vlPis: 0, vlCofins: 0, n: 0 });
      g.vlPis += Number(it.vlPis) || 0;
      g.vlCofins += Number(it.vlCofins) || 0;
      g.n++;
    });
    Object.keys(grupos).forEach(function (k) {
      const g = grupos[k];
      let reg = null;
      if (g.chave && porChave[g.chave]) reg = porChave[g.chave][0];
      if (!reg && !g.chave) {
        reg = regs.find(function (r) { return !r.chave && r.fontes.icms && !r.fontes.contrib && r.numero === g.numero && r.serie === g.serie; }) || null;
      }
      if (!reg) {
        const d = dadosDaChave(g.chave);
        reg = {
          fontes: { icms: false, contrib: false }, chave: g.chave, numero: d ? d.numero : g.numero, serie: d ? d.serie : g.serie,
          cnpjPart: null, codMod: d ? d.codMod : null, codSit: null, linha: null,
          vlDoc: null, vlIcms: null, vlIpi: null, vlPis: null, vlCofins: null, itensContrib: 0
        };
        regs.push(reg);
      }
      reg.fontes.contrib = true;
      reg.vlPis = r2(g.vlPis);
      reg.vlCofins = r2(g.vlCofins);
      reg.itensContrib = g.n;
    });
  }

  regs.forEach(function (r) {
    if (!r.chave) semChave++;
    else if (!r.codMod) r.codMod = dadosDaChave(r.chave).codMod;
    if (r.fontes.icms && !r.cnpjPart) semCnpj++;
  });
  if (semChave) lacunas.push(semChave + ' registro(s) escriturado(s) sem chave de acesso: conferidos por número, série e CNPJ do participante.');
  if (semCnpj) lacunas.push(semCnpj + ' C100 da EFD-ICMS/IPI sem CNPJ do participante (COD_PART sem 0150): não conferidos por número e série.');
  return regs;
}

function emitentesDaNfe(nfe) {
  return [nfe.emitenteCnpj, nfe.destinatarioCnpj].filter(Boolean);
}

// Localiza o registro escriturado da NF-e: primeiro pela chave, depois por número, série e CNPJ do participante.
function localizar(nfe, regs, usados) {
  const chave = chaveValida(nfe.chave);
  if (chave) {
    const r = regs.find(function (x) { return !usados.has(x) && x.chave === chave; });
    if (r) return { reg: r, criterio: 'chave' };
  }
  const numero = numeroNorm(nfe.numero), serie = numeroNorm(nfe.serie), cnpjs = emitentesDaNfe(nfe);
  if (!numero || !cnpjs.length) return null;
  const r = regs.find(function (x) {
    return !usados.has(x) && !x.chave && x.numero === numero && x.serie === serie && x.cnpjPart && cnpjs.indexOf(x.cnpjPart) >= 0;
  });
  return r ? { reg: r, criterio: 'numero_serie' } : null;
}

function nfeResumida(nfe) {
  return {
    chave: chaveValida(nfe.chave) || '', numero: nfe.numero || '', serie: nfe.serie || '',
    emitenteCnpj: nfe.emitenteCnpj || null, destinatarioCnpj: nfe.destinatarioCnpj || null,
    dataEmissao: nfe.dataEmissao || null, valores: Object.assign({}, nfe.valores)
  };
}

function efdResumido(reg) {
  return {
    fontes: Object.assign({}, reg.fontes), chave: reg.chave || '', numero: reg.numero || '', serie: reg.serie || '',
    codMod: reg.codMod || null, codSit: reg.codSit || null, linha: reg.linha, cnpjPart: reg.cnpjPart || null,
    valores: { vlDoc: reg.vlDoc, vlIcms: reg.vlIcms, vlIpi: reg.vlIpi, vlPis: reg.vlPis, vlCofins: reg.vlCofins }
  };
}

function compararCampos(nfe, reg, efd) {
  const diferencas = [], naoComparados = [];
  const v = nfe.valores || {};
  const fonteIcms = !!reg.fontes.icms;
  const fonteContrib = !!reg.fontes.contrib && reg.itensContrib > 0;
  const campos = [
    ['vNF', v.vNF, reg.vlDoc, fonteIcms, 'EFD-ICMS/IPI não informada ou C100 sem VL_DOC'],
    ['vICMS', v.vICMS, reg.vlIcms, fonteIcms, 'EFD-ICMS/IPI não informada'],
    ['vIPI', v.vIPI, reg.vlIpi, fonteIcms, 'EFD-ICMS/IPI não informada'],
    ['vPIS', v.vPIS, reg.vlPis, fonteContrib, 'EFD-Contribuições não informada ou documento sem C170'],
    ['vCOFINS', v.vCOFINS, reg.vlCofins, fonteContrib, 'EFD-Contribuições não informada ou documento sem C170']
  ];
  const comparados = {};
  campos.forEach(function (c) {
    const campo = c[0], nfeVal = c[1], efdVal = c[2], disponivel = c[3], motivo = c[4];
    if (nfeVal === null || nfeVal === undefined) { naoComparados.push({ campo: campo, motivo: 'campo ausente no XML' }); return; }
    if (!disponivel) { naoComparados.push({ campo: campo, motivo: motivo }); return; }
    comparados[campo] = true;
    const diff = centavos(nfeVal) - centavos(efdVal || 0);
    if (Math.abs(diff) > TOLERANCIA_CENTAVOS) diferencas.push({ campo: campo, nfe: r2(nfeVal), efd: r2(efdVal || 0), diferenca: r2(diff / 100) });
  });
  return { diferencas, naoComparados, vNFComparado: !!comparados.vNF };
}

function classificar(nfe, reg, efd) {
  const c = compararCampos(nfe, reg, efd);
  let status = 'confere', motivo = '';
  if (reg.codSit && COD_SIT_SEM_VALORES[reg.codSit]) {
    status = 'divergente';
    motivo = 'EFD registra o documento com COD_SIT ' + reg.codSit + ' (sem valores escriturados), mas a NF-e existe';
  } else if (c.diferencas.length) {
    status = 'divergente';
    motivo = 'diferença acima de R$ 0,01 em ' + c.diferencas.map(function (d) { return d.campo; }).join(', ');
  } else if (!c.vNFComparado) {
    status = 'divergente';
    motivo = 'vNF sem valor escriturado para comparar (EFD-ICMS/IPI não informada ou C100 sem VL_DOC)';
  }
  return { status, motivo, diferencas: c.diferencas, naoComparados: c.naoComparados };
}

// nfes: array de notas de lerNfeXml(...).notas
// efd:  { icms?: lerEfdIcms(...), contribuicoes?: lerEfdContribuicoes(...) }
function cruzarNfeComEfd(opts) {
  const nfes = (opts && opts.nfes) || [];
  const efd = (opts && opts.efd) || {};
  const lacunas = [], avisos = [];
  if (!efd.icms) lacunas.push('EFD-ICMS/IPI não informada: vNF, vICMS e vIPI não conferidos.');
  if (!efd.contribuicoes) lacunas.push('EFD-Contribuições não informada: vPIS e vCOFINS não conferidos.');
  if (efd.contribuicoes) lacunas.push('motor-creditos.js não expõe o cabeçalho do C100 (VL_DOC, VL_PIS, VL_COFINS): PIS e COFINS vêm da soma dos C170, que pode diferir do total da nota se houver item sem C170.');

  const regs = registrosEfd(efd, lacunas, avisos);
  const usados = new Set();
  const itens = [];
  const naoNaNfeCandidatos = [];

  nfes.forEach(function (nfe) {
    const loc = localizar(nfe, regs, usados);
    if (!loc) {
      itens.push({ status: 'nao_escriturada', chave: chaveValida(nfe.chave), criterio: null, nfe: nfeResumida(nfe), efd: null, diferencas: [], naoComparados: [], motivo: 'NF-e sem registro C100 correspondente' });
      return;
    }
    usados.add(loc.reg);
    const cls = classificar(nfe, loc.reg, efd);
    itens.push({ status: cls.status, chave: chaveValida(nfe.chave) || loc.reg.chave || '', criterio: loc.criterio, nfe: nfeResumida(nfe), efd: efdResumido(loc.reg), diferencas: cls.diferencas, naoComparados: cls.naoComparados, motivo: cls.motivo });
  });

  const ignorados = { outroModelo: 0, cancelados: 0 };
  regs.forEach(function (reg) {
    if (usados.has(reg)) return;
    if (reg.codMod && reg.codMod !== '55') { ignorados.outroModelo++; return; }
    if (reg.codSit && COD_SIT_SEM_VALORES[reg.codSit]) { ignorados.cancelados++; return; }
    naoNaNfeCandidatos.push(reg);
  });
  naoNaNfeCandidatos.forEach(function (reg) {
    itens.push({ status: 'nao_na_nfe', chave: reg.chave || '', criterio: null, nfe: null, efd: efdResumido(reg), diferencas: [], naoComparados: [],
      motivo: reg.codMod ? 'registro escriturado sem NF-e nas notas informadas' : 'registro escriturado sem NF-e nas notas informadas (modelo não identificado)' });
  });
  if (naoNaNfeCandidatos.some(function (r) { return !r.codMod; })) lacunas.push('Registros sem modelo identificado (sem chave e sem COD_MOD): listados como nao_na_nfe por cautela.');

  const resumo = { confere: 0, divergente: 0, nao_escriturada: 0, nao_na_nfe: 0, ignorados: ignorados };
  itens.forEach(function (i) { resumo[i.status]++; });
  return { itens, resumo, lacunas, avisos };
}

module.exports = { cruzarNfeComEfd, TOLERANCIA_CENTAVOS };
