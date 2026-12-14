'use strict';
/*
 * Reversa Tax — cruzamento DARF x ECF por CNPJ e trimestre (IRPJ 0220 e CSLL 6012).
 *
 * Não reimplementa a conferência: usa motor-ecf.apurar().conferencia (declarado na ECF) e
 * motor-darf.conferirComEcf() (pago em DARF), uma vez por CNPJ, para que DARFs de empresas
 * diferentes nunca se somem no mesmo trimestre (conferirComEcf indexa só por ano-trimestre).
 *
 * Chave de trimestre: motor-ecf numera os trimestres pela ordem no arquivo (t.n = 1..4), não pelo
 * trimestre civil. Aqui o trimestre civil vem do PER_APUR do M030 (T01..T04) ou, na falta dele,
 * do mês de DT_FIN; sem M030 usa a ordem do arquivo e avisa.
 */
const MotorDarf = require('../../motor-darf.js');
const MotorEcf = require('../../motor-ecf.js');

const TOLERANCIA = 0.01;
const TRIBUTOS_CONFERIDOS = { '0220': 'IRPJ', '6012': 'CSLL' };
const SITUACOES = ['confere', 'pago_a_menos', 'pago_a_mais', 'sem_darf', 'darf_sem_ecf'];

function r2(n) { return Math.round(n * 100) / 100; }
function digitos(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
function chave(cnpj, ano, trimestre) { return cnpj + '|' + ano + '|' + trimestre; }

// Trimestre civil (1..4) de um trimestre de uma ECF (t = e.trimestres[i]). Retorna { trimestre, origem }.
function trimestreCivil(ecf, t) {
  const per = (ecf.periodos || [])[t.n - 1];
  if (per && /^T0[1-4]$/.test(per.cod)) return { trimestre: Number(per.cod.slice(2)), origem: 'M030' };
  if (per && /^\d{8}$/.test(per.fin || '')) {
    const mes = Number(per.fin.slice(4, 6));
    if (mes >= 3 && mes % 3 === 0) return { trimestre: mes / 3, origem: 'M030' };
  }
  return { trimestre: t.n, origem: 'ordem' };
}

// Uma ECF por CNPJ+ano: reenvio (original + retificadora) vale o último arquivo, sem somar duas vezes.
function ecfsValidas(ecfs, avisos) {
  const porChave = {};
  (ecfs || []).forEach(function (e) {
    const cnpj = digitos(e.cnpj);
    if (!cnpj) { avisos.push('ECF ' + (e.arquivo || '(sem nome)') + ': sem CNPJ; não foi cruzada.'); return; }
    const k = cnpj + '|' + e.ano;
    if (porChave[k]) avisos.push('ECF ' + (e.arquivo || '') + ': mesma empresa e ano de "' + porChave[k].arquivo + '"; vale o último arquivo enviado.');
    porChave[k] = e;
  });
  return Object.keys(porChave).map(function (k) { return porChave[k]; });
}

// Declarado na ECF por CNPJ, indexado por ano-trimestre civil.
function declaradoDaEcf(cnpj, ecf, avisos) {
  const decl = {};
  const apuracao = MotorEcf.apurar([ecf], {});
  apuracao.avisos.forEach(function (a) { avisos.push(cnpj + ' — ' + a); });
  if (!(apuracao.conferencia || []).length) {
    avisos.push(cnpj + ' — ECF ' + ecf.ano + ': sem trimestre trimestral conferível (ECF anual ou sem M300); DARFs do ano não foram cruzados.');
  }
  (apuracao.conferencia || []).forEach(function (c) {
    const t = ecf.trimestres[c.trimestre - 1];
    if (!t) return;
    const civil = trimestreCivil(ecf, t);
    if (civil.origem === 'ordem') avisos.push(cnpj + ' — ECF ' + c.ano + ': sem M030; ' + c.trimestre + 'º trimestre do arquivo tratado como ' + civil.trimestre + 'T.');
    decl[chave(cnpj, c.ano, civil.trimestre)] = { ano: c.ano, trimestre: civil.trimestre, irpjDeclarado: r2(c.irpjDeclarado || 0), csllDeclarada: r2(c.csllDeclarada || 0) };
  });
  return decl;
}

function situacaoDe(temEcf, declarado, pago, temDarf) {
  if (!temEcf) return 'darf_sem_ecf';
  if (!temDarf) return Math.abs(declarado) <= TOLERANCIA ? 'confere' : 'sem_darf';
  const diferenca = r2(declarado - pago);
  if (Math.abs(diferenca) <= TOLERANCIA) return 'confere';
  return diferenca > 0 ? 'pago_a_menos' : 'pago_a_mais';
}

/*
 * darfs: saídas de MotorDarf.lerDarfTexto (uma por DARF, com cnpj de 14 dígitos).
 * ecf: saídas de MotorEcf.lerEcf (uma por ECF).
 * Retorna { linhas, resumo, avisos }. Cada linha, por CNPJ e trimestre civil, traz:
 *   irpjDeclarado, csllDeclarada, declarado (ECF); irpjPago, csllPago, pago (DARF);
 *   diferencaIrpj, diferencaCsll, diferenca (declarado - pago); situacao; darfs; avisos.
 * situacao: confere | pago_a_menos | pago_a_mais | sem_darf | darf_sem_ecf (tolerância R$ 0,01).
 */
function cruzarDarfComEcf({ darfs, ecf } = {}) {
  const avisos = [];
  const linhas = [];

  // 1) ECF: declarado por CNPJ
  const declaradoPorCnpj = {};
  ecfsValidas(ecf, avisos).forEach(function (e) {
    const cnpj = digitos(e.cnpj);
    declaradoPorCnpj[cnpj] = Object.assign(declaradoPorCnpj[cnpj] || {}, declaradoDaEcf(cnpj, e, avisos));
  });

  // 2) DARF: IRPJ/CSLL trimestrais por CNPJ; PIS/Cofins ficam de fora da conferência
  const darfsPorCnpj = {};
  (darfs || []).forEach(function (d) {
    const nome = d.arquivo || d.referencia || '(sem nome)';
    const cnpj = digitos(d.cnpj);
    if (!cnpj) { avisos.push('DARF ' + nome + ': sem CNPJ; não foi cruzada.'); return; }
    if (d.codigoReceita && MotorDarf.CODIGOS[d.codigoReceita] && !TRIBUTOS_CONFERIDOS[d.codigoReceita]) return;
    (darfsPorCnpj[cnpj] = darfsPorCnpj[cnpj] || []).push(d);
  });

  // 3) Une ECF e DARF por CNPJ com conferirComEcf. Trimestres só de DARF entram com declarado zero.
  const cnpjs = Object.keys(Object.assign({}, declaradoPorCnpj, darfsPorCnpj));
  cnpjs.forEach(function (cnpj) {
    const darfsDoCnpj = darfsPorCnpj[cnpj] || [];
    const decl = declaradoPorCnpj[cnpj] || {};
    const entradas = Object.keys(decl).map(function (k) { return decl[k]; });
    darfsDoCnpj.forEach(function (d) {
      if (!d.periodo || !d.periodo.trimestre || !d.periodo.ano) return;
      const k = chave(cnpj, d.periodo.ano, d.periodo.trimestre);
      if (!decl[k]) { decl[k] = { ano: d.periodo.ano, trimestre: d.periodo.trimestre, irpjDeclarado: 0, csllDeclarada: 0, soDarf: true }; entradas.push(decl[k]); }
    });
    const conf = MotorDarf.conferirComEcf(darfsDoCnpj, entradas);
    conf.avisos.forEach(function (a) { if (!/sem trimestre correspondente na ECF/.test(a)) avisos.push(cnpj + ' — ' + a); });

    conf.trimestres.forEach(function (t) {
      const k = chave(cnpj, t.ano, t.trimestre);
      const temEcf = !decl[k].soDarf;
      const doTri = darfsDoCnpj.filter(function (d) { return d.periodo && d.periodo.ano === t.ano && d.periodo.trimestre === t.trimestre; });
      const temDarf = doTri.length > 0;
      const irpjDecl = temEcf ? r2(t.irpjDeclarado) : 0, csllDecl = temEcf ? r2(t.csllDeclarada) : 0;
      const irpjPago = r2(t.irpjPago || 0), csllPago = r2(t.csllPago || 0);
      const declarado = r2(irpjDecl + csllDecl), pago = r2(irpjPago + csllPago);
      const difI = r2(irpjDecl - irpjPago), difC = r2(csllDecl - csllPago);
      const avisosLinha = [];
      if (!temEcf) avisosLinha.push('DARF sem trimestre correspondente na ECF.');
      if (temEcf && !temDarf && Math.abs(declarado) > TOLERANCIA) avisosLinha.push('Declarado na ECF sem DARF.');
      if (temEcf && temDarf && difI * difC < 0 && Math.abs(difI) > TOLERANCIA && Math.abs(difC) > TOLERANCIA) {
        avisosLinha.push('IRPJ e CSLL com diferenças de sinal oposto; situação pela diferença líquida.');
      }
      linhas.push({
        cnpj: cnpj, ano: t.ano, trimestre: t.trimestre,
        irpjDeclarado: irpjDecl, csllDeclarada: csllDecl, declarado: declarado,
        irpjPago: irpjPago, csllPago: csllPago, pago: pago,
        diferencaIrpj: difI, diferencaCsll: difC, diferenca: r2(declarado - pago),
        situacao: situacaoDe(temEcf, declarado, pago, temDarf),
        darfs: doTri.length,
        avisos: avisosLinha
      });
    });
  });

  linhas.sort(function (a, b) {
    if (a.cnpj !== b.cnpj) return a.cnpj < b.cnpj ? -1 : 1;
    return (a.ano - b.ano) || (a.trimestre - b.trimestre);
  });
  linhas.forEach(function (l) { l.avisos.forEach(function (a) { avisos.push(l.cnpj + ' ' + l.trimestre + 'T/' + l.ano + ': ' + a); }); });
  const resumo = { porSituacao: {} };
  SITUACOES.forEach(function (s) { resumo.porSituacao[s] = 0; });
  linhas.forEach(function (l) { resumo.porSituacao[l.situacao]++; });
  return { linhas: linhas, resumo: resumo, avisos: avisos.filter(function (a, i) { return avisos.indexOf(a) === i; }) };
}

module.exports = { cruzarDarfComEcf, trimestreCivil, situacaoDe, TOLERANCIA, SITUACOES };
