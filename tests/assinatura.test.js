// Contrato para assinatura (SignuDoc) a partir do CRM: envio, webhook assinado, mudança de fase.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { createDb, freshRequire, call, cookieFrom } = require('./helpers');

process.env.SESSION_SECRET = 'teste-session-secret';
process.env.RESET_TOKEN_PEPPER = 'teste-pepper';
process.env.SIGNUDOC_URL = 'https://assina.exemplo.test';
process.env.SIGNUDOC_API_KEY = 'sdk_teste';
const SEGREDO = Buffer.from('segredo-de-teste-123').toString('base64');
process.env.SIGNUDOC_WEBHOOK_SECRET = 'whsec_' + SEGREDO;
const origError = console.error; console.error = () => {};

let sql, api, H, org, admin, leitor, cliente, caso;
const enviados = [];
const falso = {
  criarEnvelope: async (pdf, dados, idem) => { enviados.push({ pdf, dados, idem }); return { id: 'env_1', status: 'sent' }; },
  lembrar: async () => ({}), cancelar: async () => ({}),
  assinado: async () => Buffer.from('%PDF-assinado'), certificado: async () => Buffer.from('%PDF-cert')
};
const SENHA = 'Senha-forte-123';
async function user(email, orgId, role) {
  const u = (await sql`insert into users (email, email_normalized, name, password_hash, status) values (${email}, ${email}, ${'U ' + role}, ${await bcrypt.hash(SENHA, 4)}, 'active') returning id`)[0];
  await sql`insert into organization_members (organization_id, user_id, role, status) values (${orgId}, ${u.id}, ${role}, 'active')`;
}
const login = async (email) => cookieFrom(await call(H.login, { method: 'POST', cookie: 'rv_csrf=tok', body: { _csrf: 'tok', usuario: email, senha: SENHA } }));
const v1 = (path, opts = {}) => call(api, { ...opts, url: '/api/v1/' + path, query: opts.query || {} });
const J = (r) => JSON.parse(r.body);
function assinar(corpo, id = 'msg_' + crypto.randomUUID(), ts = Math.floor(Date.now() / 1000)) {
  const s = crypto.createHmac('sha256', Buffer.from(SEGREDO, 'base64')).update(`${id}.${ts}.${corpo}`).digest('base64');
  return { 'webhook-id': id, 'webhook-timestamp': String(ts), 'webhook-signature': 'v1,' + s };
}
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Pages >> 2 0 obj << /Type /Page >> 3 0 obj << /Type /Page >>\n%%EOF').toString('base64');

test.before(async () => {
  ({ sql } = await createDb());
  freshRequire('lib/db').setSqlForTests(sql);
  api = freshRequire('api/v1/[...route]');
  freshRequire('lib/domain/assinatura')._setCliente(() => falso);
  H = { login: freshRequire('api/login') };
  org = (await sql`select id from organizations order by created_at limit 1`)[0].id;
  await user('admin@argus.com', org, 'admin'); admin = await login('admin@argus.com');
  await user('leo@argus.com', org, 'viewer'); leitor = await login('leo@argus.com');
  const r = J(await v1('taxpayers', { method: 'POST', cookie: admin, body: { legalName: 'Metalúrgica Teste Ltda', cnpj: '11222333000181', taxRegime: 'Lucro Real' } }));
  cliente = r.id; caso = r.caseId;
});
test.after(() => { console.error = origError; });

test('ASS-001 só envia depois da apresentação, com signatários válidos, e leitor não envia', async () => {
  const corpo = { signers: [{ name: 'Carla Diretora', email: 'carla@cliente.com' }], pdfBase64: PDF };
  assert.equal((await v1(`crm/clients/${cliente}/assinatura`, { method: 'POST', cookie: admin, body: corpo })).statusCode, 409);
  await sql`update tax_cases set commercial_stage = 'apresentado' where id = ${caso}`;
  assert.equal((await v1(`crm/clients/${cliente}/assinatura`, { method: 'POST', cookie: leitor, body: corpo })).statusCode, 403);
  assert.equal((await v1(`crm/clients/${cliente}/assinatura`, { method: 'POST', cookie: admin, body: { ...corpo, signers: [{ name: 'X', email: 'ruim' }] } })).statusCode, 400);
  assert.equal((await v1(`crm/clients/${cliente}/assinatura`, { method: 'POST', cookie: admin, body: { ...corpo, pdfBase64: Buffer.from('nao pdf').toString('base64') } })).statusCode, 400);
  const r = await v1(`crm/clients/${cliente}/assinatura`, { method: 'POST', cookie: admin, body: corpo });
  assert.equal(r.statusCode, 201);
  const s = J(r);
  assert.equal(s.atual.status, 'sent'); assert.equal(s.atual.envelopeId, 'env_1'); assert.equal(s.podeEnviar, false);
  const e = enviados[0];
  assert.equal(e.idem, s.atual.id);
  assert.equal(e.dados.send.permittedUseConfirmed, true);
  assert.ok(e.dados.fields.some((f) => f.type === 'signature' && f.signer === 's1' && f.page === 2), 'assinatura na última página');
  assert.equal((await sql`select commercial_stage from tax_cases where id = ${caso}`)[0].commercial_stage, 'aguardando_autorizacao');
  assert.equal((await v1(`crm/clients/${cliente}/assinatura`, { method: 'POST', cookie: admin, body: corpo })).statusCode, 409, 'um envio ativo por vez');
});

test('ASS-002 webhook: assinatura inválida recusada; concluído leva a Contrato e guarda o PDF assinado; repetido ignorado', async () => {
  const corpo = JSON.stringify({ type: 'envelope.completed', timestamp: new Date().toISOString(), data: { envelope: { id: 'env_1', status: 'completed' } } });
  const ruim = { ...assinar(corpo), 'webhook-signature': 'v1,' + Buffer.alloc(32).toString('base64') };
  assert.equal((await call(api, { method: 'POST', url: '/api/v1/signudoc-webhook', body: corpo, headers: ruim })).statusCode, 401);
  const velho = assinar(corpo, 'msg_velho', Math.floor(Date.now() / 1000) - 600);
  assert.equal((await call(api, { method: 'POST', url: '/api/v1/signudoc-webhook', body: corpo, headers: velho })).statusCode, 400);
  const h = assinar(corpo);
  assert.equal((await call(api, { method: 'POST', url: '/api/v1/signudoc-webhook', body: corpo, headers: h })).statusCode, 200);
  assert.equal(J(await call(api, { method: 'POST', url: '/api/v1/signudoc-webhook', body: corpo, headers: h })).repetido, true);
  assert.equal((await sql`select commercial_stage from tax_cases where id = ${caso}`)[0].commercial_stage, 'contrato');
  const s = J(await v1(`crm/clients/${cliente}/assinatura`, { cookie: leitor }));
  assert.equal(s.atual.status, 'completed'); assert.equal(s.atual.temAssinado, true);
  const pdf = await v1(`crm/clients/${cliente}/assinatura/assinado/${s.atual.id}`, { cookie: leitor });
  assert.equal(pdf.statusCode, 200); assert.ok(pdf.body.startsWith('%PDF'));
});
