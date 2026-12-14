// Reversa Tax — cruzamento de retenções declaradas no EFD-Reinf x débitos de retenção da DCTFWeb.
//
// Entrada da Reinf: estrutura NORMALIZADA (ainda não há leitor de EFD-Reinf no repositório):
//   { cnpj, competencia: 'AAAA-MM', retencoes: [{ codigo, valor, naoRetido? }] }
//   naoRetido = principal + adicional não retidos (ou depositados em juízo), a partir de 09/2026 abate o valor (NT 05/2026).
// Entrada da DCTFWeb: saída de MotorDctfWeb.consolidar() (lib: motor-dctfweb.js):
//   { cnpj, competencia: 'AAAA-MM', debitos: [{ codigo: 'NNNN-NN', valor }] }
//
// Comparação por CNPJ + competência, com tolerância de R$ 0,01 (aritmética em centavos).
// Classificações: confere | dctf_maior | reinf_maior | sem_dctf | sem_reinf.

'use strict';

const TOLERANCIA_CENTAVOS = 1; // R$ 0,01

// Nota Técnica EFD-Reinf 05/2026: a partir da competência 09/2026, a DCTFWeb recebe do R-2010 só o
// saldo devido da retenção (valor a reter − valor não retido, principal + adicional). Valores não
// retidos por decisão judicial ou depositados em juízo deixam de ser enviados. Aplica-se a todos os códigos.
const COMPETENCIA_SALDO_NT_05_2026 = '2026-09';

const CLASSIFICACAO = {
  CONFERE: 'confere',
  DCTF_MAIOR: 'dctf_maior',
  REINF_MAIOR: 'reinf_maior',
  SEM_DCTF: 'sem_dctf',
  SEM_REINF: 'sem_reinf',
};

function normalizarCnpj(cnpj) {
  const d = String(cnpj == null ? '' : cnpj).replace(/\D/g, '');
  return d.length === 14 ? d : null;
}

function normalizarCompetencia(c) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(c == null ? '' : c));
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null;
  return m[1] + '-' + m[2];
}

// Converte valor monetário para centavos inteiros (evita erro de ponto flutuante).
function paraCentavos(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

function chave(cnpj, competencia) {
  return cnpj + '|' + competencia;
}

/**
 * Soma valores por CNPJ + competência.
 * `filtroCodigos` (Set opcional) restringe os códigos somados.
 */
function agregar(itens, listaCampo, filtroCodigos, ignorados, rotulo, saldoNt) {
  const mapa = new Map();
  (itens || []).forEach((item, i) => {
    const cnpj = normalizarCnpj(item && item.cnpj);
    const competencia = normalizarCompetencia(item && item.competencia);
    if (!cnpj || !competencia) {
      ignorados.push({ origem: rotulo, indice: i, motivo: 'CNPJ ou competência inválidos' });
      return;
    }
    const k = chave(cnpj, competencia);
    const acc = mapa.get(k) || { cnpj, competencia, centavos: 0, linhas: 0 };
    const usaSaldo = !!saldoNt && competencia >= COMPETENCIA_SALDO_NT_05_2026;
    (Array.isArray(item[listaCampo]) ? item[listaCampo] : []).forEach((linha, j) => {
      if (filtroCodigos && !filtroCodigos.has(String(linha && linha.codigo))) return;
      let c = paraCentavos(linha && linha.valor);
      if (c === null) {
        ignorados.push({ origem: rotulo, indice: i, linha: j, motivo: 'valor não numérico' });
        return;
      }
      if (usaSaldo && linha.naoRetido != null) {
        const nr = paraCentavos(linha.naoRetido);
        if (nr === null) {
          ignorados.push({ origem: rotulo, indice: i, linha: j, motivo: 'valor não retido não numérico' });
          return;
        }
        if (nr > c) {
          ignorados.push({ origem: rotulo, indice: i, linha: j, motivo: 'valor não retido maior que a retenção' });
        }
        c = Math.max(0, c - nr);
      }
      acc.centavos += c;
      acc.linhas += 1;
    });
    mapa.set(k, acc);
  });
  return mapa;
}

/**
 * Cruza retenções declaradas no EFD-Reinf com os débitos de retenção da DCTFWeb.
 *
 * @param {object} params
 * @param {Array<{cnpj, competencia, retencoes: Array<{codigo, valor}>}>} params.reinf
 * @param {Array<{cnpj, competencia, debitos: Array<{codigo, valor}>}>} params.dctfs
 * @param {object} [params.opcoes]
 * @param {string[]} [params.opcoes.codigosRetencaoDctf] códigos de receita da DCTFWeb que são retenção
 *   (se omitido, somam-se todos os débitos do mês; a lista de códigos não é inferida aqui)
 * @returns {{ resultados: Array, ignorados: Array }}
 *   resultados: [{ cnpj, competencia, classificacao, valorReinf, valorDctf, diferenca }]
 *   valores em reais (number); diferenca = valorDctf - valorReinf.
 */
function cruzarReinfComDctf({ reinf = [], dctfs = [], opcoes = {} } = {}) {
  const ignorados = [];
  const filtro = Array.isArray(opcoes.codigosRetencaoDctf)
    ? new Set(opcoes.codigosRetencaoDctf.map(String))
    : null;

  const mReinf = agregar(reinf, 'retencoes', null, ignorados, 'reinf', true);
  const mDctf = agregar(dctfs, 'debitos', filtro, ignorados, 'dctf');

  const chaves = new Set([...mReinf.keys(), ...mDctf.keys()]);
  const resultados = [...chaves].sort().map((k) => {
    const r = mReinf.get(k);
    const d = mDctf.get(k);
    const temReinf = !!r && r.linhas > 0;
    const temDctf = !!d && d.linhas > 0;
    const cReinf = temReinf ? r.centavos : 0;
    const cDctf = temDctf ? d.centavos : 0;
    const diff = cDctf - cReinf;
    let classificacao;
    if (!temReinf) classificacao = CLASSIFICACAO.SEM_REINF;
    else if (!temDctf) classificacao = CLASSIFICACAO.SEM_DCTF;
    else if (Math.abs(diff) <= TOLERANCIA_CENTAVOS) classificacao = CLASSIFICACAO.CONFERE;
    else if (diff > 0) classificacao = CLASSIFICACAO.DCTF_MAIOR;
    else classificacao = CLASSIFICACAO.REINF_MAIOR;
    const origem = r || d;
    return {
      cnpj: origem.cnpj,
      competencia: origem.competencia,
      classificacao,
      valorReinf: cReinf / 100,
      valorDctf: cDctf / 100,
      diferenca: diff / 100,
    };
  });

  return { resultados, ignorados };
}

module.exports = { cruzarReinfComDctf, CLASSIFICACAO, TOLERANCIA_CENTAVOS };
