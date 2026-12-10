// GET /api/v1/selic usando a série acumulada simulada do Sicalc/Receita.
process.env.SESSION_SECRET = 'selic-test-secret';
process.env.APP_BASE_URL = 'https://reversa.test';
process.env.LEGACY_AUTH_UNTIL = 'off';
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { createDb, freshRequire, call } = require('./helpers');

let db, api, cookie, fontes;
const original = globalThis.fetch;
const v1 = (o = {}) => call(api, { url: '/api/v1/selic', cookie, ...o });
const resp = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });

function serie(url) {
  const m = /acumulada\/(\d{4}-\d{2}-01)\/(\d{4}-\d{2}-01)$/.exec(url);
  if (!m) throw new Error('endpoint Sicalc inesperado');
  const mes = (s) => { const [a, n] = s.slice(0, 7).split('-').map(Number); return new Date(Date.UTC(a, n - 1, 1)); };
  const fmt = (d) => d.toISOString().slice(0, 10);
  const start = mes(m[1]), end = mes(m[2]), out = [];
  for (let d = start; d <= end; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    out.push({ data: fmt(d), valor: String((end.getUTCFullYear() - d.getUTCFullYear()) * 12 + end.getUTCMonth() - d.getUTCMonth()) });
  }
  return out;
}
function simular({ falha = false } = {}) {
  globalThis.fetch = async (url) => {
    assert.match(String(url), /^https:\/\/sicalc\.receita\.fazenda\.gov\.br\/sicalc\/api\/selic\/acumulada\//);
    assert.doesNotMatch(String(url), /bcb\.gov\.br/i);
    return falha ? resp([], false, 503) : resp(serie(String(url)));
  };
}

test.before(async () => {
  let sql; ({ sql, db } = await createDb()); freshRequire('lib/db').setSqlForTests(sql);
  api = freshRequire('api/v1/[...route]'); fontes = freshRequire('lib/selic-fontes');
  const org = (await sql`select id from organizations where kind = 'plataforma'`)[0].id;
  const hash = await bcrypt.hash('senha-de-teste', 4);
  const uid = (await sql`insert into users (email,email_normalized,name,password_hash,status) values ('s@argus.test','s@argus.test','s',${hash},'active') returning id`)[0].id;
  await sql`insert into organization_members (organization_id,user_id,role,status) values (${org},${uid},'viewer','active')`;
  cookie = await freshRequire('lib/auth').createSession(uid);
});
test.after(async () => { globalThis.fetch = original; await db.close(); });
test.beforeEach(() => fontes.limparCache());

test('exige autenticação', async () => {
  simular();
  assert.equal((await v1({ cookie: '' })).statusCode, 401);
});

test('usa série oficial Sicalc, converte acumulados em taxas mensais e informa origem', async () => {
  simular();
  const r = await v1(), b = JSON.parse(r.body);
  const agora = new Date(), mesAtual = agora.getFullYear() + '-' + String(agora.getMonth() + 1).padStart(2, '0');
  const ultimo = new Date(Date.UTC(agora.getFullYear(), agora.getMonth() - 1, 1)).toISOString().slice(0, 7);
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['cache-control'], 's-maxage=43200, stale-while-revalidate=86400');
  assert.equal(b.tabela['2025-02'], 1);
  assert.equal(b.ultimaCompetencia, ultimo);
  assert.ok(!b.tabela[mesAtual], 'mês corrente não é tratado como taxa mensal publicada');
  assert.deepEqual(b.divergencias, []);
  assert.ok(b.fontes.every((f) => f.ok));
  assert.match(b.fontes[0].nome, /Receita Federal.*Sicalc/);
  assert.match(b.aviso, /Sicalc\/Receita Federal/);
  assert.ok(b.atualizadoEm);
});

test('cache em memória evita nova consulta ao Sicalc', async () => {
  let n = 0; simular(); const f = globalThis.fetch;
  globalThis.fetch = async (u, o) => { n++; return f(u, o); };
  await v1(); const depois = n; await v1();
  assert.equal(n, depois);
});

test('falha na consulta oficial deixa Selic indisponível e não usa outra fonte', async () => {
  simular({ falha: true });
  const r = await v1(), b = JSON.parse(r.body);
  assert.equal(r.statusCode, 503);
  assert.equal(b.error.code, 'SELIC_UNAVAILABLE');
  assert.match(b.error.message, /Selic indisponível — valores sem atualização/);
  assert.match(b.fontes[0].nome, /Sicalc/);
});

test('lacuna no acumulado do Sicalc é rejeitada, sem preencher taxa por estimativa', () => {
  const M = require('../lib/selic-fontes');
  const agora = new Date(2026, 11, 9);
  assert.throws(() => M.normalizarSicalcAcumulada([
    { data: '2026-10-01T00:00:00', valor: '2.00' },
    { data: '2026-12-01T00:00:00', valor: '0.00' }
  ], agora), /lacuna na série mensal/);
});

test('mapeia cada diferença acumulada para o mês a que o Sicalc a atribui', () => {
  const M = require('../lib/selic-fontes');
  const tabela = M.normalizarSicalcAcumulada([
    { data: '2026-10-01T00:00:00', valor: '1.97' },
    { data: '2026-11-01T00:00:00', valor: '1.00' },
    { data: '2026-12-01T00:00:00', valor: '0.00' }
  ], new Date(2026, 11, 9));
  assert.equal(tabela['2026-10'], 0.97);
  assert.equal(tabela['2026-11'], 1);
  assert.equal(tabela['2026-12'], undefined);
});
