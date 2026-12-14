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
 * Tolerância para valores monetários: R$ 0,01. Nenhum par monetário é lido pelos dois motores
 * hoje (ver NAO_COMPARADOS), então a comparação numérica existe mas não é acionada.
 *
 * Classificação:
 *   sem_ecd    : não há ECD para o cruzamento
 *   sem_ecf    : não há ECF para o cruzamento
 *   divergente : algum campo comparado difere (ou está ausente de um dos lados)
 *   confere    : todos os campos comparados batem
 */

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
  { campo: 'dre (J150)', lado: 'ecd', motivo: 'ECD lê as linhas da DRE sem campo de resultado do exercício; ECF não lê DRE' },
  { campo: 'resultado (M300, lucro antes do IRPJ) e resultadoCsll (M350, lucro antes da CSLL)', lado: 'ecf', motivo: 'ECD não extrai resultado do exercício; ECF é trimestral e a ECD é anual' },
  { campo: 'trimestres: adicoes, exclusoes, baseIrpj, baseCsll, pagoIrpj, pagoCsll', lado: 'ecf', motivo: 'ECD não lê tributos, adições, exclusões nem bases' },
  { campo: 'formaTrib, regimeFiscal, periodos (M030)', lado: 'ecf', motivo: 'ECD não lê' }
];

function iguais(a, b, tipo) {
  if (tipo === 'valor') return Math.abs(Number(a) - Number(b)) <= TOLERANCIA_VALOR + 1e-9;
  return a === b;
}

function cruzarEcdComEcf(entrada) {
  const { ecd, ecf } = entrada || {};
  const base = { tolerancia: TOLERANCIA_VALOR, camposComparados: [], divergencias: [], naoComparados: NAO_COMPARADOS.slice(), avisos: [] };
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
  return { ...base, classificacao: base.divergencias.length ? 'divergente' : 'confere' };
}

module.exports = { cruzarEcdComEcf, CAMPOS_COMPARADOS: CAMPOS.map((c) => c.campo), NAO_COMPARADOS, TOLERANCIA_VALOR };
