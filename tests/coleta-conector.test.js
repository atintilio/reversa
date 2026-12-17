// Conector único: fila de todas as fontes, retentativas e pausas.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { splitStatements } = require('../scripts/migrate');
const c = require('../coleta/conector');

async function novoDb() {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  for (const f of ['001_controle.sql', '002_conector.sql'])
    for (const s of splitStatements(fs.readFileSync(path.join(__dirname, '..', 'coleta', 'db', f), 'utf8'))) await db.exec(s);
  const o = (await db.query("insert into outorgantes (tipo_documento, documento, nome) values ('cnpj','12345678000195','X') returning id")).rows[0].id;
  const a = (await db.query("insert into autorizacoes (outorgante_id, outorgado_tipo, status, confirmada_em, validade_ate) values ($1,'cnpj','ativa', '2026-01-01', '2030-01-01') returning id", [o])).rows[0].id;
  return { db, a };
}
const DIA20 = new Date('2026-12-20T15:00:00Z');
const erro = (code) => Object.assign(new Error(code), { code });

test('planeja 5 anos de todas as fontes e não duplica ao rodar de novo', async () => {
  const { db, a } = await novoDb();
  const p = c.planejar({ fontes: ['receitanetbx'], agora: DIA20 });
  assert.equal(p.length, 60 * 2 + 5 * 2);
  assert.ok(c.planejar({ agora: DIA20 }).some((x) => x.fonte === 'ecac' && x.competencia === 'atual'));
  assert.equal(await c.enfileirar(db, a, p), 130);
  assert.equal(await c.enfileirar(db, a, p), 0);
});

test('fonte sem adaptador fica parada; com adaptador conclui', async () => {
  const { db, a } = await novoDb();
  await c.enfileirar(db, a, [{ fonte: 'reinf', obrigacao: 'efd_reinf', competencia: '2025-01' }, { fonte: 'ecac', obrigacao: 'dctf', competencia: '2025-01' }]);
  const vistos = [];
  const r = await c.executarCiclo({ db, agora: () => DIA20, adaptadores: { reinf: { executar: async (p) => { vistos.push(p); return { arquivos: 2 }; } } } });
  assert.equal(r.find((x) => x.fonte === 'reinf').status, 'concluido');
  assert.equal(r.find((x) => x.fonte === 'ecac').status, 'sem_adaptador');
  assert.equal(vistos[0].cnpj, '12345678000195');
  const aud = await db.query("select acao from auditoria");
  assert.deepEqual(aud.rows.map((x) => x.acao), ['coleta.concluido']);
});

test('indisponibilidade pausa a fonte, não gasta tentativa e volta sozinha', async () => {
  const { db, a } = await novoDb();
  await c.enfileirar(db, a, [{ fonte: 'ecac', obrigacao: 'dctf', competencia: '2025-01' }]);
  let fora = true;
  const ad = { ecac: { executar: async () => { if (fora) throw erro('INDISPONIVEL'); return { arquivos: 1 }; } } };
  await c.executarCiclo({ db, agora: () => DIA20, adaptadores: ad });
  let p = (await db.query('select * from pedidos_coleta')).rows[0];
  assert.equal(p.estado, 'pendente'); assert.equal(p.tentativas, 0);
  const r2 = await c.executarCiclo({ db, agora: () => new Date(DIA20.getTime() + 5 * 60000), adaptadores: ad });
  assert.equal(r2.find((x) => x.fonte === 'ecac').status, 'pausada');
  fora = false;
  await c.executarCiclo({ db, agora: () => new Date(DIA20.getTime() + 16 * 60000), adaptadores: ad });
  p = (await db.query('select * from pedidos_coleta')).rows[0];
  assert.equal(p.estado, 'concluido');
  assert.equal((await db.query('select count(*)::int n from pausas_fonte')).rows[0].n, 0);
});

test('desfechos: procuração vai para humano, sem documento é final, falha técnica re-tenta até desistir', async () => {
  const { db, a } = await novoDb();
  await c.enfileirar(db, a, [{ fonte: 'reinf', obrigacao: 'efd_reinf', competencia: '2025-01' }]);
  await c.executarCiclo({ db, agora: () => DIA20, adaptadores: { reinf: { executar: async () => { throw erro('PROCURACAO_INSUFICIENTE'); } } } });
  assert.equal((await db.query('select estado from pedidos_coleta')).rows[0].estado, 'aguardando_humano');

  await c.enfileirar(db, a, [{ fonte: 'simples', obrigacao: 'pgdas_d', competencia: '2025-01' }]);
  await c.executarCiclo({ db, agora: () => DIA20, adaptadores: { simples: { executar: async () => { throw erro('NAO_ENCONTRADO'); } } } });
  assert.equal((await db.query("select estado from pedidos_coleta where fonte='simples'")).rows[0].estado, 'sem_documento');

  await c.enfileirar(db, a, [{ fonte: 'receitanetbx', obrigacao: 'ecd', competencia: '2024' }]);
  let t = DIA20.getTime();
  for (let i = 0; i < c.MAX_TENTATIVAS; i++) {
    await c.executarCiclo({ db, agora: () => new Date(t), adaptadores: { receitanetbx: { executar: async () => { throw new Error('x'); } } } });
    t += 25 * 3600 * 1000;
  }
  const p = (await db.query("select * from pedidos_coleta where fonte='receitanetbx'")).rows[0];
  assert.equal(p.estado, 'falhou'); assert.equal(p.tentativas, c.MAX_TENTATIVAS);
  assert.equal(c.espera(1), 15 * 60000); assert.equal(c.espera(20), 24 * 3600000);
});

test('eSocial respeita dias 1–7 e limite diário', async () => {
  const { db, a } = await novoDb();
  await c.enfileirar(db, a, c.planejar({ fontes: ['esocial'], agora: DIA20 }));
  const ad = { esocial: { executar: async () => ({ arquivos: 1 }) } };
  const r = await c.executarCiclo({ db, agora: () => new Date('2026-12-03T15:00:00Z'), adaptadores: ad });
  assert.equal(r.find((x) => x.fonte === 'esocial').status, 'fora_da_janela');
  for (let i = 0; i < 12; i++) await c.executarCiclo({ db, agora: () => new Date(DIA20.getTime() + i * 60000), adaptadores: ad });
  assert.equal((await db.query("select count(*)::int n from pedidos_coleta where estado='concluido'")).rows[0].n, 10);
  assert.deepEqual(await c.situacao(db, a), [{ fonte: 'esocial', estado: 'concluido', n: 10 }, { fonte: 'esocial', estado: 'pendente', n: 50 }]);
});
