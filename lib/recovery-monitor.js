'use strict';

// Núcleo puro da Tarefa 06. Não acessa banco, não transmite e não altera saldos
// persistidos: a camada de domínio/API deve persistir o resultado de forma transacional.
const ESTADOS = Object.freeze([
  'credito_identificado', 'credito_validado', 'credito_autorizado', 'operacao_preparada',
  'operacao_transmitida', 'aguardando_processamento', 'compensacao_declarada',
  'compensacao_em_homologacao', 'compensacao_homologada', 'compensacao_nao_homologada',
  'restituicao_solicitada', 'restituicao_reconhecida', 'restituicao_recebida',
  'indeferida', 'cancelada', 'pendente'
]);

const TERMINAIS = new Set(['compensacao_homologada', 'restituicao_recebida', 'indeferida', 'cancelada']);
const TRANSICOES = Object.freeze({
  credito_identificado: ['credito_validado', 'pendente', 'cancelada'],
  credito_validado: ['credito_autorizado', 'pendente', 'cancelada'],
  credito_autorizado: ['operacao_preparada', 'pendente', 'cancelada'],
  operacao_preparada: ['operacao_transmitida', 'pendente', 'cancelada'],
  operacao_transmitida: ['aguardando_processamento', 'compensacao_declarada', 'restituicao_solicitada', 'pendente'],
  aguardando_processamento: ['compensacao_declarada', 'restituicao_solicitada', 'pendente'],
  compensacao_declarada: ['compensacao_em_homologacao', 'pendente', 'cancelada'],
  compensacao_em_homologacao: ['compensacao_homologada', 'compensacao_nao_homologada', 'pendente'],
  compensacao_nao_homologada: ['pendente', 'cancelada'],
  restituicao_solicitada: ['restituicao_reconhecida', 'indeferida', 'pendente'],
  restituicao_reconhecida: ['restituicao_recebida', 'indeferida', 'pendente'],
  pendente: ['credito_validado', 'credito_autorizado', 'operacao_preparada', 'operacao_transmitida', 'cancelada'],
  compensacao_homologada: [], restituicao_recebida: [], indeferida: [], cancelada: []
});

function centavos(v) {
  const n = Math.round(Number(v));
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('Valor deve ser inteiro não negativo em centavos.');
  return n;
}

function validarEstado(estado) {
  if (!ESTADOS.includes(estado)) throw new Error('Estado de recuperação inválido.');
  return estado;
}

function podeTransicionar(de, para) {
  validarEstado(de); validarEstado(para);
  return de !== para && (TRANSICOES[de] || []).includes(para);
}

function transicionar(op, para) {
  const atual = { ...op, estado: validarEstado(op.estado || 'credito_identificado') };
  if (!podeTransicionar(atual.estado, para)) throw new Error(`Transição inválida: ${atual.estado} → ${para}.`);
  return { ...atual, estado: para, atualizadoEm: new Date().toISOString() };
}

function saldo(lancamentos = []) {
  const usado = new Map();
  let original = 0;
  for (const l of lancamentos) {
    const id = String(l.id || '');
    const valor = centavos(l.valor);
    if (!id) throw new Error('Lançamento sem identificador.');
    if (l.tipo === 'credito') original += valor;
    else if (l.tipo === 'utilizacao' || l.tipo === 'reserva' || l.tipo === 'restituicao') usado.set(id, (usado.get(id) || 0) + valor);
    else if (l.tipo === 'reversao') usado.set(id, Math.max(0, (usado.get(id) || 0) - valor));
    else throw new Error('Tipo de lançamento inválido.');
  }
  const utilizado = [...usado.values()].reduce((a, v) => a + v, 0);
  if (utilizado > original) throw new Error('Utilização superior ao crédito original.');
  return { original, utilizado, disponivel: original - utilizado };
}

function conciliar(a, b, tolerancia = 0) {
  const campos = ['original', 'utilizado', 'disponivel'];
  const divergencias = campos.filter((c) => Math.abs(Number(a && a[c] || 0) - Number(b && b[c] || 0)) > tolerancia)
    .map((campo) => ({ campo, esperado: Number(a[campo] || 0), encontrado: Number(b[campo] || 0) }));
  return { confere: divergencias.length === 0, divergencias };
}

module.exports = { ESTADOS, TERMINAIS, TRANSICOES, validarEstado, podeTransicionar, transicionar, saldo, conciliar };
