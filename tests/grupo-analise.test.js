// CNPJ em espera bloqueia só a empresa afetada; grupo de análise sinaliza CNPJ com problema e raiz divergente.
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { createDb, freshRequire, call, cookieFrom } = require('./helpers');

process.env.SESSION_SECRET = 'teste-session-secret';
process.env.RESET_TOKEN_PEPPER = 'teste-pepper';
process.env.APP_BASE_URL = 'https://reversa.argusprime.com.br';
process.env.REVERSA_USERS = 'andre:senha-legada-1';
process.env.LEGACY_AUTH_UNTIL = '2099-12-31';

let sql; let api; let cookie; let orgId;
const v1 = (path, opts = {}) => call(api, { ...opts, url: '/api/v1/' + path, query: opts.query || {} });
const J = (r) => JSON.parse(r.body);
const CNPJ_OK = '11.222.333/0001-81'; // dígito verificador válido
const credito = (pis, cofins) => ({ id: 'T001', nome: 'Tese', natureza: 'credito', itens: 3, total: { pis, cofins }, totalNoPrazo: { pis, cofins } });
const analise = (cnpj, legalName) => v1('analyses', { method: 'POST', cookie, body: { taxpayer: { cnpj, legalName }, periodStart: '2021-01', periodEnd: '2025-12', engineVersion: '1', files: 1, teses: [credito(10000, 0)] } });

test.before(async () => {
  const d = await createDb(); sql = d.sql;
  freshRequire('lib/db').setSqlForTests(sql);
  orgId = (await sql`select id from organizations limit 1`)[0].id;
  const hash = await bcrypt.hash('Senha-forte-123', 4);
  const u = (await sql`insert into users (email, email_normalized, name, password_hash, status) values ('g@x.com','g@x.com','Gui',${hash},'active') returning id`)[0];
  await sql`insert into organization_members (organization_id, user_id, role, status) values (${orgId}, ${u.id}, 'admin', 'active')`;
  api = freshRequire('api/v1/[...route]');
  const login = await call(freshRequire('api/login'), { method: 'POST', cookie: 'rv_csrf=teste-grupo', body: { _csrf: 'teste-grupo', usuario: 'g@x.com', senha: 'Senha-forte-123' } });
  assert.equal(login.statusCode, 303, login.body);
  cookie = cookieFrom(login);
});

test('CNPJ incompleto ou inválido não gera documento; CNPJ válido segue', async () => {
  const incompleto = await analise('11.222.333/0001', 'Filial Sem Dígitos');
  assert.equal(incompleto.statusCode, 400, incompleto.body);
  assert.equal(J(incompleto).error.code, 'INVALID_CNPJ');
  const invalido = await analise('11.222.333/0001-82', 'Filial Dígito Errado');
  assert.equal(invalido.statusCode, 400, invalido.body);
  const ok = await analise(CNPJ_OK, 'Matriz');
  assert.equal(ok.statusCode, 201, ok.body);
});

test('grupo de análise: lista empresas com situação do CNPJ e sinaliza raiz divergente', async () => {
  const mk = (cnpj, nome) => sql`insert into taxpayers (organization_id, legal_name, cnpj, cnpj_normalized, tax_id, tax_id_type) values (${orgId}, ${nome}, ${cnpj}, ${cnpj}, ${cnpj}, 'CNPJ') returning id`;
  const a = (await sql`select id from taxpayers where cnpj_normalized = '11222333000181'`)[0].id; // matriz criada no teste anterior
  const b = (await mk('11222333000262', 'Empresa B'))[0].id;   // mesma raiz, outra filial
  const c = (await mk('12345678000195', 'Empresa C'))[0].id;   // raiz diferente
  const d = (await mk('112223330', 'Empresa D'))[0].id;          // incompleto
  for (const id of [a, b, c, d]) {
    const r = await v1(`taxpayers/${id}/grupo`, { method: 'PUT', cookie, body: { nome: 'Grupo X' } });
    assert.equal(r.statusCode, 200, r.body);
  }
  const g = J(await v1('grupos', { cookie, query: { nome: 'Grupo X' } }));
  assert.equal(g.empresas.length, 4);
  assert.equal(g.emEspera, 1);
  assert.equal(g.divergentes, 1);
  assert.equal(g.empresas.find((e) => e.legalName === 'Empresa C').divergenteDoGrupo, true);
  assert.equal(g.empresas.find((e) => e.legalName === 'Matriz').divergenteDoGrupo, false);
});

test('remover grupo de análise tira a empresa da lista', async () => {
  const id = (await sql`select id from taxpayers where legal_name = 'Empresa C'`)[0].id;
  assert.equal(J(await v1(`taxpayers/${id}/grupo`, { method: 'PUT', cookie, body: { nome: '' } })).grupoAnalise, null);
  assert.equal(J(await v1('grupos', { cookie, query: { nome: 'Grupo X' } })).empresas.length, 3);
});

test('situação cadastral na Receita aparece no grupo: baixada gera alerta; nunca consultada também', async () => {
  const matriz = (await sql`select id from taxpayers where cnpj_normalized = '11222333000181'`)[0].id;
  await sql`update taxpayers set metadata = jsonb_set(metadata, '{cnpj_publico}', '{"situacao":"BAIXADA","consultadoEm":"2026-12-10"}'::jsonb) where id = ${matriz}`;
  const g = J(await v1('grupos', { cookie, query: { nome: 'Grupo X' } }));
  const m = g.empresas.find((e) => e.legalName === 'Matriz');
  assert.equal(m.cadastroNaReceitaOk, false);
  assert.match(m.receitaAlerta, /BAIXADA/);
  const d = g.empresas.find((e) => e.legalName === 'Empresa D');
  assert.match(d.receitaAlerta, /não consultado/);
});
