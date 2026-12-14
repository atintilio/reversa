'use strict';
/*
 * Resultado do exercício extraído da ECD (registro J150). SOMENTE LEITURA: não aplica tese tributária.
 *
 * Leiaute J150 conforme o repositório (lib/sped/leiautes/ecd.json, registro J150, e motor-ecd.js):
 *   2 NU_ORDEM, 3 COD_AGL, 4 IND_COD_AGL, 5 NIVEL_AGL, 6 COD_AGL_SUP, 7 DESCR_COD_AGL,
 *   8 VL_CTA_INI, 9 IND_DC_CTA_INI, 10 VL_CTA_FIN, 11 IND_DC_CTA_FIN, 12 IND_GRP_DRE, 13 NOTA_EXP_REF
 * Campos lidos por motor-ecd.lerEcd em `dre`. O leiaute NÃO traz tabela de códigos do plano
 * referencial; as premissas abaixo NÃO têm fonte no repositório e precisam ser validadas:
 *
 *   P1 [premissa a validar] a linha de resultado do exercício é identificada pela descrição:
 *      contém LUCRO ou PREJUIZO, contém LIQUIDO ou EXERCICIO, e não contém ANTES. Se houver mais de
 *      uma candidata, usa-se a última (linha de conclusão da DRE) e um aviso é emitido.
 *   P2 [premissa a validar] o valor do exercício é VL_CTA_FIN (campo 10) da linha identificada.
 *   P3 [premissa a validar] IND_DC_CTA_FIN = C significa lucro (positivo) e D significa prejuízo (negativo).
 *   P4 [premissa a validar] J150 não distingue, no leiaute, resultado antes e depois dos tributos.
 *      O extrator devolve a linha identificada sem afirmar se ela é antes ou depois de IRPJ/CSLL.
 */

const motorEcd = require('../../motor-ecd');

const PREMISSAS = [
  'P1: linha de resultado identificada pela descrição (LUCRO/PREJUIZO + LIQUIDO/EXERCICIO, sem ANTES); o repositório não tem tabela de COD_AGL.',
  'P2: valor do exercício = VL_CTA_FIN (campo 10 do J150).',
  'P3: IND_DC_CTA_FIN C = lucro, D = prejuízo.',
  'P4: o J150 não distingue resultado antes e depois dos tributos no leiaute do repositório.'
];

const semAcento = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

function ehCandidata(linha) {
  const d = semAcento(linha.descricao);
  return /LUCRO|PREJUIZO/.test(d) && /LIQUIDO|EXERCICIO/.test(d) && !/ANTES/.test(d);
}

// Recebe as linhas J150 já lidas por motor-ecd.lerEcd (campo `dre`).
function resultadoDeDre(dre) {
  const linhas = Array.isArray(dre) ? dre : [];
  const avisos = [];
  const base = { fonte: 'ECD J150', existeJ150: linhas.length > 0, linhas: linhas.length, resultado: null, premissas: PREMISSAS.slice(), avisos };

  if (!linhas.length) {
    avisos.push('ECD sem registro J150: resultado do exercício não identificado.');
    return base;
  }

  const candidatas = linhas.filter(ehCandidata);
  if (!candidatas.length) {
    avisos.push('J150 presente, mas nenhuma linha de lucro ou prejuízo do exercício foi identificada (P1).');
    return base;
  }
  if (candidatas.length > 1) {
    avisos.push('J150 com ' + candidatas.length + ' linhas de lucro ou prejuízo do exercício; usada a última (P1).');
  }

  const linha = candidatas[candidatas.length - 1];
  const magnitude = Number(linha.vlFin) || 0;
  let valor = magnitude;
  if (linha.dcFin === 'D') valor = -magnitude;
  else if (linha.dcFin !== 'C') avisos.push('Linha J150 ' + linha.cod + ' sem indicador D/C válido (' + (linha.dcFin || 'vazio') + '); valor lido sem sinal (P3).');

  base.resultado = {
    codAgl: linha.cod,
    descricao: linha.descricao,
    valor: Math.round(valor * 100) / 100,
    natureza: valor > 0 ? 'lucro' : valor < 0 ? 'prejuizo' : 'zero',
    indDc: linha.dcFin || ''
  };
  return base;
}

// Entrada: texto SPED da ECD (string) ou array de linhas. Usa o leitor motor-ecd.lerEcd (sem reimplementar o parse).
function extrairResultadoEcd(linhasOuTexto) {
  const texto = Array.isArray(linhasOuTexto) ? linhasOuTexto.join('\n') : String(linhasOuTexto || '');
  const ecd = motorEcd.lerEcd(texto, 'ecd');
  const r = resultadoDeDre(ecd.dre);
  // Avisos do leitor que dizem respeito ao J150 (formato, valor não numérico, campos faltantes).
  r.avisos = r.avisos.concat((ecd.avisos || []).filter((a) => /\(J150\)/.test(a)));
  return { ...r, periodo: { ini: ecd.ini, fin: ecd.fin }, cnpj: ecd.cnpj };
}

module.exports = { extrairResultadoEcd, resultadoDeDre, PREMISSAS_RESULTADO_ECD: PREMISSAS };
