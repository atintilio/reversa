'use strict';
/*
 * Cruzamento ECD x ECF por CNPJ e ano-calendário. SOMENTE LEITURA: não aplica tese tributária.
 *
 * Entrada: objetos já lidos por motor-ecd.lerEcd(texto) e motor-ecf.lerEcf(texto).
 * Compara apenas os campos que os DOIS motores realmente leem:
 *   - cnpj              ECD 0000.CNPJ          x ECF 0000.CNPJ
 *   - empresa           ECD 0000.NOME          x ECF 0000.NOME (comparado sem caixa e sem espaços extras)
 *   - ano_calendario    ECD 0000.DT_FIN (ano)  x ECF 0000.DT_FIN (ano)
 *   - periodo_inicio    ECD 0000.DT_INI        x ECF 0000.DT_INI
 *   - periodo_fim       ECD 0000.DT_FIN        x ECF 0000.DT_FIN
 * Classificação (campo `classificacao`, somente 0000):
 *   sem_ecd    : não há ECD para o cruzamento
 *   sem_ecf    : não há ECF para o cruzamento
 *   divergente : algum campo comparado difere (ou está ausente de um dos lados)
 *   confere    : todos os campos comparados batem
 *
 * Resultado do exercício (campo `resultado`, separado do 0000):
 *   ECD: linha de lucro/prejuízo do J150 (lib/domain/ecd-resultado.js, premissas P1 a P4).
 *   ECF: soma de M300 TIPO_LANCAMENTO "L" (Lucro Líquido Antes do IRPJ) nos trimestres.
 *   Diferença = ECD - ECF; tolerância R$ 0,01.
 *   classificacao: sem_resultado_ecd (J150 ausente ou sem linha identificada, com aviso),
 *   sem_resultado_ecf, incompleto (algum trimestre sem resultado), confere, divergente.
 *   Premissa P5: a base do J150 e a do M300 (antes ou depois do IRPJ) não estão confirmadas no
 *   repositório; a comparação só é válida depois dessa validação.
 */

const { resultadoDeDre, PREMISSAS_RESULTADO_ECD } = require('./ecd-resultado');

const TOLERANCIA_VALOR = 0.01;

const digits = (s) => String(s == null ? '' : s).replace(/\D/g, '');
const normTexto = (s) => String(s == null ? '' : s).normalize('NFC').trim().replace(/\s+/g, ' ').toUpperCase();
const anoDe = (data) => (/^\d{4}-\d{2}-\d{2}$/.test(String(data || '')) ? String(data).slice(0, 4) : '');

// Campos comparados: cada lado extrai o valor do objeto que o respectivo motor devolve.
const CAMPOS = [
  { campo: 'cnpj', tipo: 'texto', ecd: (d) => digits(d.cnpj), ecf: (f) => digits(f.cnpj) },
  { campo: 'empresa', tipo: 'texto', ecd: (d) => normTexto(d.empresa), ecf: (f) => normTexto(f.empresa) },
  { campo: 'ano_calendario', tipo: 'texto', ecd: (d) => anoDe(d.fin), ecf: (f) => (f.ano == null ? '' : String(f.ano)) },
  { campo: 'periodo_inicio', tipo: 'texto', ecd: (d) => String(d.ini || ''), ecf: (f) => String(f.dtIni || '') },
  { campo: 'periodo_fim', tipo: 'texto', ecd: (d) => String(d.fin || ''), ecf: (f) => String(f.dtFin || '') }
];

// Campos que só um dos motores lê (ou lê sem valor comparável). Lista fixa, conferida contra os motores.
const NAO_COMPARADOS = [
  { campo: 'contas (I050), saldos (I155), planoReferencial (I051)', lado: 'ecd', motivo: 'ECF não lê contas nem saldos de conta' },
  { campo: 'lancamentos (I200/I250), escrituracao, versaoLeiaute, finalidade', lado: 'ecd', motivo: 'ECF não lê' },
  { campo: 'balanco (J100)', lado: 'ecd', motivo: 'ECF não lê balanço' },
  { campo: 'dre (J150), exceto a linha de lucro/prejuízo do exercício', lado: 'ecd', motivo: 'só a linha de resultado entra no bloco resultado; demais linhas da DRE não são comparadas; ECF não lê DRE' },
  { campo: 'resultado (M300, lucro antes do IRPJ) e resultadoCsll (M350, lucro antes da CSLL)', lado: 'ecf', motivo: 'resultado (M300) entra só no bloco resultado, somado por ano; resultadoCsll (M350) não é comparado' },
  { campo: 'trimestres: adicoes, exclusoes, baseIrpj, baseCsll, pagoIrpj, pagoCsll', lado: 'ecf', motivo: 'ECD não lê tributos, adições, exclusões nem bases' },
  { campo: 'formaTrib, regimeFiscal, periodos (M030)', lado: 'ecf', motivo: 'ECD não lê' }
];

function iguais(a, b, tipo) {
  if (tipo === 'valor') return Math.abs(Number(a) - Number(b)) <= TOLERANCIA_VALOR + 1e-9;
  return a === b;
}

// Soma o resultado (M300 "L") dos trimestres da ECF. null quando nenhum trimestre tem resultado.
function resultadoEcf(ecf) {
  const tris = Array.isArray(ecf.trimestres) ? ecf.trimestres : [];
  const faltantes = tris.filter((t) => t.resultado == null).length;
  if (!tris.length || faltantes === tris.length) return { valor: null, trimestres: tris.length, faltantes };
  const valor = tris.reduce((s, t) => s + (t.resultado == null ? 0 : t.resultado), 0);
  return { valor: Math.round(valor * 100) / 100, trimestres: tris.length, faltantes };
}

function compararResultado(ecd, ecf) {
  const avisos = [];
  const r = { tolerancia: TOLERANCIA_VALOR, classificacao: null, ecd: null, ecf: null, diferenca: null, avisos, premissas: PREMISSAS_RESULTADO_ECD.slice() };
  const lado = resultadoDeDre(ecd.dre);
  avisos.push(...lado.avisos);
  if (!lado.resultado) { r.classificacao = 'sem_resultado_ecd'; return r; }
  r.ecd = lado.resultado;

  const f = resultadoEcf(ecf);
  if (f.valor === null) { avisos.push('ECF sem linha de resultado (M300 "L") nos trimestres.'); r.classificacao = 'sem_resultado_ecf'; return r; }
  if (f.faltantes > 0) avisos.push('ECF: ' + f.faltantes + ' de ' + f.trimestres + ' trimestre(s) sem resultado; soma parcial.');
  r.ecf = { valor: f.valor, trimestres: f.trimestres, faltantes: f.faltantes };

  r.diferenca = Math.round((lado.resultado.valor - f.valor) * 100) / 100;
  if (f.faltantes > 0) r.classificacao = 'incompleto';
  else r.classificacao = iguais(lado.resultado.valor, f.valor, 'valor') ? 'confere' : 'divergente';
  return r;
}

function cruzarEcdComEcf(entrada) {
  const { ecd, ecf } = entrada || {};
  const base = { tolerancia: TOLERANCIA_VALOR, camposComparados: [], divergencias: [], naoComparados: NAO_COMPARADOS.slice(), avisos: [], resultado: null };
  if (!ecd) return { ...base, classificacao: 'sem_ecd', avisos: ['Sem ECD para o cruzamento.'] };
  if (!ecf) return { ...base, classificacao: 'sem_ecf', avisos: ['Sem ECF para o cruzamento.'] };

  for (const c of CAMPOS) {
    const a = c.ecd(ecd), b = c.ecf(ecf);
    base.camposComparados.push(c.campo);
    if (a === '' || b === '') {
      base.divergencias.push({ campo: c.campo, ecd: a, ecf: b,
        motivo: a === '' && b === '' ? 'ausente nos dois arquivos' : (a === '' ? 'ausente na ECD' : 'ausente na ECF') });
    } else if (!iguais(a, b, c.tipo)) {
      base.divergencias.push({ campo: c.campo, ecd: a, ecf: b, motivo: 'valores diferentes' });
    }
  }
  const resultado = compararResultado(ecd, ecf);
  return { ...base, classificacao: base.divergencias.length ? 'divergente' : 'confere', resultado };
}

module.exports = { cruzarEcdComEcf, CAMPOS_COMPARADOS: CAMPOS.map((c) => c.campo), NAO_COMPARADOS, TOLERANCIA_VALOR };
