// Transmissão autorizada e registrada. Nenhum envio real: o canal de teste é um adaptador falso injetado só aqui.
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { createDb, freshRequire, call, cookieFrom } = require('./helpers');

process.env.SESSION_SECRET = 'teste-session-secret';
process.env.RESET_TOKEN_PEPPER = 'teste-pepper';
process.env.APP_BASE_URL = 'https://reversa.argusprime.com.br';
process.env.REVERSA_USERS = 'andre:senha-legada-1';
process.env.LEGACY_AUTH_UNTIL = '2099-12-31';
process.env.TRANSMISSAO_SEGREGACAO = '1';

let sql; let api; let T; let orgId; let cA; let cB; let cV; let uA; let uB;
const v1 = (path, opts = {}) => call(api, { ...opts, url: '/api/v1/' + path, query: opts.query || {} });
const J = (r) => JSON.parse(r.body);
const payload = (valor) => ({ tipo: 'PER', competencia: '2024-03', valorPedido: valor, creditos: [{ origem: 'PIS', valor }] });

async function login(email, role) {
  const hash = await bcrypt.hash('Senha-forte-123', 4);
  const u = (await sql`insert into users (email, email_normalized, name, password_hash, status) values (${email},${email},'U',${hash},'active') returning id`)[0];
  await sql`insert into organization_members (organization_id, user_id, role, status) values (${orgId}, ${u.id}, ${role}, 'active')`;
  const r = await call(freshRequire('api/login'), { method: 'POST', cookie: 'rv_csrf=teste-tx', body: { _csrf: 'teste-tx', usuario: email, senha: 'Senha-forte-123' } });
  assert.equal(r.statusCode, 303, r.body);
  return { id: u.id, cookie: cookieFrom(r) };
}

test.before(async () => {
  const d = await createDb(); sql = d.sql;
  freshRequire('lib/db').setSqlForTests(sql);
  orgId = (await sql`select id from organizations limit 1`)[0].id;
  api = freshRequire('api/v1/[...route]');
  T = freshRequire('lib/domain/transmissao');
  const a = await login('preparador@x.com', 'admin'); uA = a.id; cA = a.cookie;
  const b = await login('autorizador@x.com', 'owner'); uB = b.id; cB = b.cookie;
  const v = await login('leitor@x.com', 'viewer'); cV = v.cookie;
});

const preparar = (body, cookie = cA) => v1('transmissoes', { method: 'POST', cookie, body });
const autorizar = (rid, body, cookie = cB) => v1(`transmissoes/${rid}/autorizar`, { method: 'POST', cookie, body });
const enviar = (rid, aid, cookie = cB) => v1(`transmissoes/${rid}/autorizacoes/${aid}/enviar`, { method: 'POST', cookie, body: {} });
const revogar = (rid, aid, cookie = cB) => v1(`transmissoes/${rid}/autorizacoes/${aid}/revogar`, { method: 'POST', cookie, body: {} });

test('quem prepara não autoriza o próprio pedido (segregação)', async () => {
  const p = J(await preparar({ tipo: 'PER', payload: payload(100) }));
  const r = await autorizar(p.id, { payloadHash: p.payloadHash }, cA);
  assert.equal(r.statusCode, 403); assert.equal(J(r).error.code, 'SEGREGACAO');
});

test('viewer não autoriza; hash divergente não autoriza', async () => {
  const p = J(await preparar({ tipo: 'DCOMP', payload: payload(200) }));
  assert.equal((await autorizar(p.id, { payloadHash: p.payloadHash }, cV)).statusCode, 403);
  const r = await autorizar(p.id, { payloadHash: 'f'.repeat(64) });
  assert.equal(r.statusCode, 409); assert.equal(J(r).error.code, 'HASH_DIVERGENTE');
});

test('autorização registra quem autorizou, papel, validade e hash; envio sem canal é recusado e registrado', async () => {
  T.setCanaisForTests({});
  const p = J(await preparar({ tipo: 'PER', payload: payload(300) }));
  const a = J(await autorizar(p.id, { payloadHash: p.payloadHash }));
  assert.equal(a.authorizedBy, uB); assert.equal(a.authorizedRole, 'owner'); assert.equal(a.payloadHash, p.payloadHash);
  assert.ok(new Date(a.expiresAt).getTime() > Date.now());
  const r = await enviar(p.id, a.id);
  assert.equal(r.statusCode, 409); assert.equal(J(r).error.code, 'CANAL_NAO_HABILITADO');
  const tent = await sql`select status, reason from transmission_attempts where authorization_id = ${a.id}`;
  assert.deepEqual(tent.map((x) => [x.status, x.reason]), [['recusado', 'CANAL_NAO_HABILITADO']]);
});

test('conteúdo alterado depois da autorização impede o envio', async () => {
  const p = J(await preparar({ tipo: 'PER', payload: payload(400) }));
  const a = J(await autorizar(p.id, { payloadHash: p.payloadHash }));
  await sql`update transmission_requests set payload = ${JSON.stringify(payload(999))}::jsonb where id = ${p.id}`;
  T.setCanaisForTests({ PER: { enviar: async () => ({ protocolo: 'X' }) } });
  const r = await enviar(p.id, a.id);
  assert.equal(J(r).error.code, 'CONTEUDO_ALTERADO');
  T.setCanaisForTests({});
});

test('revogada não envia; envio com canal confirmado grava protocolo e não repete', async () => {
  const p = J(await preparar({ tipo: 'PER', payload: payload(500) }));
  const a = J(await autorizar(p.id, { payloadHash: p.payloadHash }));
  await revogar(p.id, a.id);
  assert.equal(J(await enviar(p.id, a.id)).error.code, 'AUTORIZACAO_REVOGADA');

  const p2 = J(await preparar({ tipo: 'PER', payload: payload(600) }));
  const a2 = J(await autorizar(p2.id, { payloadHash: p2.payloadHash }));
  let chamadas = 0;
  T.setCanaisForTests({ PER: { enviar: async (x) => { chamadas++; assert.equal(x.chaveIdempotencia, a2.id); return { protocolo: 'REC-1' }; } } });
  const ok = await enviar(p2.id, a2.id);
  assert.equal(ok.statusCode, 200, ok.body);
  assert.equal(J(ok).protocolo, 'REC-1');
  const de_novo = await enviar(p2.id, a2.id);
  assert.equal(J(de_novo).error.code, 'JA_ENVIADA');
  assert.equal(chamadas, 1);
  T.setCanaisForTests({});
});

test('resposta não recebida vira resultado incerto e bloqueia novo envio até conferência', async () => {
  const p = J(await preparar({ tipo: 'DCOMP', payload: payload(700) }));
  const a = J(await autorizar(p.id, { payloadHash: p.payloadHash }));
  T.setCanaisForTests({ DCOMP: { enviar: async () => { throw new Error('timeout'); } } });
  const r = await enviar(p.id, a.id);
  assert.equal(J(r).error.code, 'RESULTADO_INCERTO');
  T.setCanaisForTests({ DCOMP: { enviar: async () => ({ protocolo: 'NAO-DEVE-IR' }) } });
  const de_novo = await enviar(p.id, a.id);
  assert.equal(J(de_novo).error.code, 'RESULTADO_INCERTO');
  T.setCanaisForTests({});
});

test('canal assistido: o sistema não envia; registra o protocolo do recibo, vinculado à autorização', async () => {
  T.setCanaisForTests({ PER: { assistido: true }, DCOMP: { assistido: true } });
  const p = J(await preparar({ tipo: 'PER', payload: payload(800) }));
  const a = J(await autorizar(p.id, { payloadHash: p.payloadHash }));
  const r = await enviar(p.id, a.id);
  assert.equal(J(r).error.code, 'ENVIO_ASSISTIDO');
  assert.equal((await sql`select count(*)::int n from transmission_attempts where authorization_id = ${a.id}`)[0].n, 0);
  const ruim = await v1(`transmissoes/${p.id}/autorizacoes/${a.id}/protocolo`, { method: 'POST', cookie: cB, body: { protocolo: '!' } });
  assert.equal(J(ruim).error.code, 'PROTOCOLO_INVALIDO');
  const ok = await v1(`transmissoes/${p.id}/autorizacoes/${a.id}/protocolo`, { method: 'POST', cookie: cB, body: { protocolo: 'REC-2026-000123' } });
  assert.equal(ok.statusCode, 200, ok.body);
  assert.equal(J(ok).protocolo, 'REC-2026-000123');
  const de_novo = await v1(`transmissoes/${p.id}/autorizacoes/${a.id}/protocolo`, { method: 'POST', cookie: cB, body: { protocolo: 'REC-2026-000124' } });
  assert.equal(J(de_novo).error.code, 'JA_ENVIADA');
});

test('protocolo repetido em outro envio é recusado; revogada não recebe protocolo', async () => {
  T.setCanaisForTests({ PER: { assistido: true } });
  const p1 = J(await preparar({ tipo: 'PER', payload: payload(810) }));
  const a1 = J(await autorizar(p1.id, { payloadHash: p1.payloadHash }));
  const p2 = J(await preparar({ tipo: 'PER', payload: payload(820) }));
  const a2 = J(await autorizar(p2.id, { payloadHash: p2.payloadHash }));
  const dup = await v1(`transmissoes/${p2.id}/autorizacoes/${a2.id}/protocolo`, { method: 'POST', cookie: cB, body: { protocolo: 'REC-2026-000123' } });
  assert.equal(J(dup).error.code, 'PROTOCOLO_DUPLICADO');
  await revogar(p1.id, a1.id);
  const rev = await v1(`transmissoes/${p1.id}/autorizacoes/${a1.id}/protocolo`, { method: 'POST', cookie: cB, body: { protocolo: 'REC-2026-000999' } });
  assert.equal(J(rev).error.code, 'AUTORIZACAO_REVOGADA');
});
