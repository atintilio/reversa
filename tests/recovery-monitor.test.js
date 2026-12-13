const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../lib/recovery-monitor');

test('T06 estados aceitam fluxo de compensação e rejeitam salto', () => {
  let op = { id: 'op-1', estado: 'credito_identificado' };
  for (const estado of ['credito_validado', 'credito_autorizado', 'operacao_preparada', 'operacao_transmitida', 'compensacao_declarada', 'compensacao_em_homologacao', 'compensacao_homologada']) op = M.transicionar(op, estado);
  assert.equal(op.estado, 'compensacao_homologada');
  assert.throws(() => M.transicionar(op, 'pendente'), /Transição inválida/);
});

test('T06 saldo impede utilização duplicada acima do original e aceita reversão', () => {
  const s = M.saldo([
    { id: 'credito-1', tipo: 'credito', valor: 10000 },
    { id: 'uso-1', tipo: 'utilizacao', valor: 3500 },
    { id: 'uso-2', tipo: 'reserva', valor: 2500 },
    { id: 'uso-2', tipo: 'reversao', valor: 500 }
  ]);
  assert.deepEqual(s, { original: 10000, utilizado: 5500, disponivel: 4500 });
  assert.throws(() => M.saldo([{ id: 'c', tipo: 'credito', valor: 100 }, { id: 'u', tipo: 'utilizacao', valor: 101 }]), /superior/);
});

test('T06 conciliação identifica divergência sem corrigir silenciosamente', () => {
  assert.deepEqual(M.conciliar({ original: 100, utilizado: 20, disponivel: 80 }, { original: 100, utilizado: 30, disponivel: 70 }), {
    confere: false,
    divergencias: [
      { campo: 'utilizado', esperado: 20, encontrado: 30 },
      { campo: 'disponivel', esperado: 80, encontrado: 70 }
    ]
  });
});
