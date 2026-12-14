// Fluxo completo dentro do Reversa, com arquivos e dados sintéticos:
// EFD-Contribuições (texto) → motor de créditos → caso e análises → aprovação com prova no dossiê → painel → gates de transmissão.
// PARA ANTES DO ENVIO: nenhum canal oficial é habilitado; o teste confere que nada é enviado sem autorização e canal.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const os = require('node:os'); const path = require('node:path');
const { mkdtemp, rm } = require('node:fs/promises');
const { createDb, freshRequire, call, cookieFrom } = require('./helpers');
const M = require('../motor-creditos');

process.env.SESSION_SECRET = 'teste-session-secret';
process.env.RESET_TOKEN_PEPPER = 'teste-pepper';
process.env.APP_BASE_URL = 'https://reversa.argusprime.com.br';
process.env.REVERSA_USERS = 'andre:senha-legada-1';
process.env.LEGACY_AUTH_UNTIL = '2099-12-31';
process.env.TRANSMISSAO_SEGREGACAO = '1';

const CNPJ = '12.345.678/0001-95';
const SENHA = 'Senha-forte-123';

// 1) EFD-Contribuições sintético (mesma estrutura do teste de A100, CNPJ e nomes fictícios)
const L = (...c) => '|' + c.join('|') + '|';
const EFD = [
  L('0000', '006', '0', '', '01012025', '31012025', 'EMPRESA SINTETICA LTDA', '12345678000195', 'SC', '4205407', '', '', '0'),
  L('0110', '1', '1', '1', '1'),
  L('A010', '12345678000195'),
  L('A100', '0', '1', 'F001', '00', '1', '', '100', '', '05012025', '05012025', '10000,00', '0', '0,00', '10000,00', '165,00', '10000,00', '760,00', '165,00', '760,00', '1000,00'),
  L('A170', '1', 'SERV1', '', '10000,00', '0,00', '', '0', '01', '9000,00', '1,65', '148,50', '01', '9000,00', '7,60', '684,00'),
  L('A100', '0', '1', 'F003', '00', '1', '', '400', '', '08012025', '08012025', '3000,00', '0', '0,00', '3000,00', '0,00', '3000,00', '0,00', '0,00', '0,00', '0,00'),
  L('A170', '1', 'SERV3', '', '3000,00', '0,00', '', '0', '50', '3000,00', '1,65', '49,50', '50', '3000,00', '7,60', '228,00'),
  L('9999', '1')
].join('\r\n') + '\r\n';

let sql; let api; let H; let orgId; let admin; let analista; let caseId; let taxpayerId; let analyses = []; let teses = [];
let root; let anteriorRoot;
const v1 = (p, o = {}) => call(api, { ...o, url: '/api/v1/' + p, query: o.query || {} });
const J = (r) => JSON.parse(r.body);

async function usuario(email, role) {
  const hash = await bcrypt.hash(SENHA, 4);
  const u = (await sql`insert into users (email, email_normalized, name, password_hash, status) values (${email}, ${email}, 'U', ${hash}, 'active') returning id`)[0];
  await sql`insert into organization_members (organization_id, user_id, role, status) values (${orgId}, ${u.id}, ${role}, 'active')`;
  const r = await call(H.login, { method: 'POST', cookie: 'rv_csrf=tok', body: { _csrf: 'tok', usuario: email, senha: SENHA } });
  assert.equal(r.statusCode, 303, r.body);
  return { id: u.id, cookie: cookieFrom(r) };
}

test.before(async () => {
  ({ sql } = await createDb());
  freshRequire('lib/db').setSqlForTests(sql);
  api = freshRequire('api/v1/[...route]');
  H = { login: freshRequire('api/login') };
  orgId = (await sql`select id from organizations order by created_at limit 1`)[0].id;
  admin = await usuario('admin@fluxo.test', 'admin');
  analista = await usuario('ana@fluxo.test', 'analyst');
  root = await mkdtemp(path.join(os.tmpdir(), 'reversa-fluxo-'));
  anteriorRoot = process.env.REVERSA_DOCUMENT_ROOT; process.env.REVERSA_DOCUMENT_ROOT = root;
});
test.after(async () => {
  if (anteriorRoot === undefined) delete process.env.REVERSA_DOCUMENT_ROOT; else process.env.REVERSA_DOCUMENT_ROOT = anteriorRoot;
  await rm(root, { recursive: true, force: true });
});

test('etapa 1 · motor: EFD sintético gera teses aplicáveis com IRRF em coluna própria', () => {
  const l = M.lerEfdContribuicoes(EFD, 'efd-sintetico.txt');
  assert.deepEqual(l.erros, []);
  const r = M.apurar([l], { hoje: new Date('2025-02-10T12:00:00-03:00') });
  teses = r.teses.filter((t) => t.aplicavel);
  const ir = teses.find((t) => t.id === 'retencaoIrAdm');
  assert.ok(ir && ir.estimativa === true && ir.total.pis === 0 && ir.total.cofins === 0, 'IRRF separado de PIS/COFINS');
  assert.ok(teses.some((t) => t.natureza === 'credito' && (t.totalNoPrazo.pis + t.totalNoPrazo.cofins) > 0), 'há crédito no prazo');
});

test('etapa 2 · caso: análises salvas; crédito pendente de aprovação; IRRF é potencial', async () => {
  const r = await v1('taxpayers', { method: 'POST', cookie: analista.cookie, body: { legalName: 'Empresa Sintetica Ltda', cnpj: CNPJ, taxRegime: 'Lucro Real' } });
  assert.equal(r.statusCode, 201, r.body);
  ({ id: taxpayerId, caseId } = J(r));
  const body = { taxpayer: { cnpj: CNPJ, legalName: 'Empresa Sintetica Ltda' }, periodStart: '2025-01', periodEnd: '2025-01', engineVersion: 'fluxo-teste', files: 1, teses: teses.map((t) => ({ id: t.id, nome: t.nome, natureza: t.natureza, total: t.total, totalNoPrazo: t.totalNoPrazo, itens: t.total.itens || 0 })) };
  const a = await v1('analyses', { method: 'POST', cookie: analista.cookie, body });
  assert.equal(a.statusCode, 201, a.body);
  analyses = J(a).analyses;
  assert.ok(analyses.length >= 2);
  const rows = await sql`select status, review_status from tax_analyses where tax_case_id = ${caseId}`;
  assert.ok(rows.every((x) => x.review_status === 'pending'));
  assert.ok(rows.some((x) => x.status === 'recoverable_pending_approval'));
});

test('etapa 3 · aprovação: exige prova; com prova no dossiê, aprova e o painel reflete', async () => {
  const cred = (await sql`select id from tax_analyses where tax_case_id = ${caseId} and status = 'recoverable_pending_approval' limit 1`)[0].id;
  const semProva = await v1(`analyses/${cred}/review`, { method: 'POST', cookie: admin.cookie, body: { decision: 'approve' } });
  assert.equal(semProva.statusCode, 400, 'sem prova não aprova');
  const conteudo = Buffer.from('NFS-e sintetica 100 - ISS 1000,00 - base 10000,00');
  const sha = crypto.createHash('sha256').update(conteudo).digest('hex');
  const store = require('../lib/document-store').createStore(root);
  const [{ organization_id: o, taxpayer_id: t }] = await sql`select c.organization_id, a.taxpayer_id from tax_analyses a join tax_cases c on c.id = a.tax_case_id where a.id = ${cred}`;
  await store.upload(o, t, { name: 'nfse-100.xml', size: conteudo.length, offset: 0, sha256: sha, data: conteudo.toString('base64') });
  const ok = await v1(`analyses/${cred}/review`, { method: 'POST', cookie: admin.cookie, body: { decision: 'approve', note: 'Conferido', prova: { arquivos: [sha], fundamento: 'Exclusão do ISS da base (tema 118)', memoria: 'Memória de cálculo sintética', conciliacao: 'Conferida com a EFD sintética' } } });
  assert.equal(ok.statusCode, 200, ok.body);
  const d = J(await v1('dashboard', { cookie: admin.cookie }));
  assert.ok(d.total.approved > 0);
  assert.equal((await sql`select count(*)::int n from tax_review_events where analysis_id = ${cred}`)[0].n, 1);
});

test('etapa 4 · transmissão: sem autorização e sem canal oficial, nada é enviado', async () => {
  const T = freshRequire('lib/domain/transmissao');
  const enviados = [];
  T.setCanaisForTests({});
  const pedido = await v1('transmissoes', { method: 'POST', cookie: analista.cookie, body: { tipo: 'PER', taxpayerId, payload: { tipo: 'PER', competencia: '2025-01', valorPedido: 1500, creditos: [{ origem: 'PIS', valor: 1500 }] } } });
  assert.equal(pedido.statusCode, 201, pedido.body);
  const reqId = J(pedido).id, hash = J(pedido).payloadHash;
  // quem preparou não autoriza (segregação)
  assert.equal((await v1(`transmissoes/${reqId}/autorizar`, { method: 'POST', cookie: analista.cookie, body: { payloadHash: hash } })).statusCode, 403);
  const aut = await v1(`transmissoes/${reqId}/autorizar`, { method: 'POST', cookie: admin.cookie, body: { payloadHash: hash } });
  assert.equal(aut.statusCode, 201, aut.body);
  const authId = J(aut).id;
  const envio = await v1(`transmissoes/${reqId}/autorizacoes/${authId}/enviar`, { method: 'POST', cookie: admin.cookie, body: {} });
  assert.equal(envio.statusCode, 409, 'sem canal, não envia');
  assert.equal(J(envio).error.code, 'CANAL_NAO_HABILITADO');
  assert.equal(enviados.length, 0);
  assert.equal((await sql`select count(*)::int n from transmission_attempts where authorization_id = ${authId} and status = 'enviado'`)[0].n, 0);
});
