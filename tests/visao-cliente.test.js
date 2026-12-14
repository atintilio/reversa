// Comportamento: a versão do cliente não omite nenhuma tese aplicável e aplica os rótulos editados.
const test = require('node:test');
const assert = require('node:assert/strict');
const { visaoGrupos, SEG_DE_ROTULO } = require('../lib/relatorio.js');

const grupos = [{ id: 'fiscal', teses: [
  { id: 'T001', nome: 'provável', seguranca: 'verde' },
  { id: 'T002', nome: 'possível', seguranca: 'amarelo' },
  { id: 'T007', nome: 'remota', seguranca: 'vermelho' },
  { id: 'T062', nome: 'remota oculta antes', seguranca: 'vermelho' },
] }];

test('versão do cliente mantém todas as teses, inclusive remotas e as antes ocultas', () => {
  const v = visaoGrupos(grupos, false, {});
  const ids = v[0].teses.map((t) => t.id).sort();
  assert.deepEqual(ids, ['T001', 'T002', 'T007', 'T062']);
});

test('versão interna também mantém todas as teses com o risco original', () => {
  const v = visaoGrupos(grupos, true, {});
  assert.equal(v[0].teses.length, 4);
  assert.equal(v[0].teses.find((t) => t.id === 'T007').seguranca, 'vermelho');
});

test('rótulo editado pelo responsável substitui o risco na versão do cliente', () => {
  const v = visaoGrupos(grupos, false, { T001: 'remoto', T007: 'provavel' });
  assert.equal(v[0].teses.find((t) => t.id === 'T001').seguranca, 'vermelho');
  assert.equal(v[0].teses.find((t) => t.id === 'T007').seguranca, 'verde');
  assert.equal(v[0].teses.length, 4, 'editar rótulo não remove tese');
});

test('rótulo inválido é ignorado e o risco original é mantido', () => {
  const v = visaoGrupos(grupos, false, { T002: 'bogus' });
  assert.equal(v[0].teses.find((t) => t.id === 'T002').seguranca, 'amarelo');
});

test('mapa de rótulos cobre os três níveis', () => {
  assert.deepEqual(SEG_DE_ROTULO, { provavel: 'verde', possivel: 'amarelo', remoto: 'vermelho' });
});
