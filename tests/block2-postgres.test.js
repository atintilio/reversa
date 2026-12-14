// Bloco 2 contra PostgreSQL real (PGlite com as migrations do projeto): roteamento HTTP, recebimentos
// idempotentes e atômicos, teto de recebimento, isolamento entre organizações e bloqueio de dependências.
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { createDb, freshRequire, call, cookieFrom } = require('./helpers');

process.env.SESSION_SECRET = 'teste-session-secret';
process.env.RESET_TOKEN_PEPPER = 'teste-pepper';
delete process.env.LLM_API_KEY;
const origError = console.error; console.error = () => {};

const SENHA = 'Senha-forte-123';
let sql; let api; let login; let admin; let leitor; let adminB;
let orgA; let orgB; let caseA; let caseB; let ownerA; let ownerB;
let contrato; let recebivel; let projeto; let projB; let t1; let t2; let notificacao;

async function user(email, orgId, role) {
  const u = (await sql`insert into users (email, email_normalized, name, password_hash, status) values (${email}, ${email}, ${email}, ${await bcrypt.hash(SENHA, 4)}, 'active') returning id`)[0];
  await sql`insert into organization_members (organization_id, user_id, role, status) values (${orgId}, ${u.id}, ${role}, 'active')`;
  return u.id;
}
const v1 = (path, opts = {}) => call(api, { ...opts, url: '/api/v1/' + path, query: opts.query || {} });
const J = (r) => JSON.parse(r.body);
// Contagens com templates explícitos: o executor de teste (PGlite) não expõe sql.unsafe.
const count = async (table, where, value) => {
  const n = table === 'finance_receivables' ? (await sql`select count(*)::int as n from finance_receivables where organization_id = ${value}`)
    : table === 'operational_notifications' ? (await sql`select count(*)::int as n from operational_notifications where organization_id = ${value}`)
    : table === 'operational_tasks' ? (await sql`select count(*)::int as n from operational_tasks where title = ${value}`)
    : table === 'finance_receipt_events' ? (await sql`select count(*)::int as n from finance_receipt_events where source_ref = ${value}`)
    : null;
  if (!n) throw new Error('tabela não mapeada no teste: ' + table);
  return Number(n[0].n);
};

test.before(async () => {
  ({ sql } = await createDb());
  freshRequire('lib/db').setSqlForTests(sql);
  api = freshRequire('api/v1/[...route]');
  const H = { login: freshRequire('api/login') };
  login = async (email) => cookieFrom(await call(H.login, { method: 'POST', cookie: 'rv_csrf=tok', body: { _csrf: 'tok', usuario: email, senha: SENHA } }));
  orgA = (await sql`insert into organizations (name) values ('Org A') returning id`)[0].id;
  orgB = (await sql`insert into organizations (name) values ('Org B') returning id`)[0].id;
  await user('admin@a.com', orgA, 'admin'); admin = await login('admin@a.com');
  await user('leitor@a.com', orgA, 'viewer'); leitor = await login('leitor@a.com');
  ownerA = await user('analista@a.com', orgA, 'analyst');
  await user('admin@b.com', orgB, 'admin'); adminB = await login('admin@b.com');
  ownerB = (await sql`select user_id from organization_members where organization_id=${orgB} limit 1`)[0].user_id;
  caseA = (await sql`insert into tax_cases (organization_id, title) values (${orgA}, 'Caso A') returning id`)[0].id;
  caseB = (await sql`insert into tax_cases (organization_id, title) values (${orgB}, 'Caso B') returning id`)[0].id;
  const tp = (await sql`insert into taxpayers (organization_id, legal_name, cnpj, cnpj_normalized) values (${orgA}, 'Cliente A', '11222333000181', '11222333000181') returning id`)[0].id;

  contrato = J(await v1('operacao/contratos', { method: 'POST', cookie: admin, body: { model: 'percentual', rate: 10, caseId: caseA, terms: {} } })).id;
  recebivel = J(await v1('operacao/recebiveis', { method: 'POST', cookie: admin, body: { contractId: contrato, caseId: caseA, amountCents: 10000, idempotencyKey: 'rec-1' } })).id;
  projeto = J(await v1('operacao/projetos', { method: 'POST', cookie: admin, body: { name: 'Projeto A', taxpayerId: tp, caseId: caseA, ownerUserId: ownerA } })).id;
  projB = J(await v1('operacao/projetos', { method: 'POST', cookie: adminB, body: { name: 'Projeto B' } })).id;
  t1 = J(await v1('operacao/tarefas', { method: 'POST', cookie: admin, body: { projectId: projeto, title: 'Tarefa 1' } })).id;
  t2 = J(await v1('operacao/tarefas', { method: 'POST', cookie: admin, body: { projectId: projeto, title: 'Tarefa 2' } })).id;
  await v1(`operacao/tarefas/${t2}/dependencias`, { method: 'POST', cookie: admin, body: { dependsOnId: t1 } });
  notificacao = J(await v1('operacao/notificacoes', { method: 'POST', cookie: admin, body: { kind: 'alerta', title: 'Aviso', idempotencyKey: 'n-1', userId: ownerA } })).id;
});
test.after(() => { console.error = origError; });

test('GET de um contrato específico devolve o registro, não a lista', async () => {
  const r = J(await v1(`operacao/contratos/${contrato}`, { cookie: admin }));
  assert.equal(r.id, contrato); assert.equal(r.itens, undefined);
  const lista = J(await v1('operacao/contratos', { cookie: admin }));
  assert.ok(Array.isArray(lista.itens));
});

test('POST em recebimentos registra o pagamento e não cria outro recebível', async () => {
  const antes = await count('finance_receivables', 'organization_id = $1', orgA);
  const r = J(await v1(`operacao/recebiveis/${recebivel}/recebimentos`, { method: 'POST', cookie: admin, body: { amountCents: 4000, idempotencyKey: 'pag-1' } }));
  assert.equal(Number(r.received_cents), 4000); assert.equal(r.state, 'invoiced');
  assert.equal(await count('finance_receivables', 'organization_id = $1', orgA), antes);
});

test('mesma chave de recebimento repetida não soma duas vezes', async () => {
  const r = J(await v1(`operacao/recebiveis/${recebivel}/recebimentos`, { method: 'POST', cookie: admin, body: { amountCents: 4000, idempotencyKey: 'pag-1' } }));
  assert.equal(r.repeated, true); assert.equal(Number(r.received_cents), 4000);
});

test('chaves simultâneas iguais gravam um único recebimento', async () => {
  const respostas = await Promise.all(Array.from({ length: 5 }, () =>
    v1(`operacao/recebiveis/${recebivel}/recebimentos`, { method: 'POST', cookie: admin, body: { amountCents: 1000, idempotencyKey: 'pag-2' } })));
  assert.ok(respostas.every((r) => JSON.parse(r.body).received_cents !== undefined), 'todas as respostas devem trazer o recebível');
  const linha = (await sql`select received_cents from finance_receivables where id=${recebivel}`)[0];
  assert.equal(Number(linha.received_cents), 5000);
  assert.equal(await count('finance_receipt_events', 'source_ref = $1', 'pag-2'), 1);
});

test('recebimento acima do saldo é recusado e nada é gravado', async () => {
  const r = J(await v1(`operacao/recebiveis/${recebivel}/recebimentos`, { method: 'POST', cookie: admin, body: { amountCents: 99999, idempotencyKey: 'pag-3' } }));
  assert.equal(r.error.code, 'OVER_RECEIPT');
  assert.equal(Number((await sql`select received_cents from finance_receivables where id=${recebivel}`)[0].received_cents), 5000);
  assert.equal(await count('finance_receipt_events', 'source_ref = $1', 'pag-3'), 0);
});

test('referências a registros de outra organização são recusadas', async () => {
  const tarefa = J(await v1('operacao/tarefas', { method: 'POST', cookie: admin, body: { projectId: projB, title: 'Invasão' } }));
  assert.equal(tarefa.error.code, 'INVALID_REFERENCE');
  const receb = J(await v1('operacao/recebiveis', { method: 'POST', cookie: admin, body: { contractId: contrato, caseId: caseB, amountCents: 100, idempotencyKey: 'x-1' } }));
  assert.equal(receb.error.code, 'INVALID_REFERENCE');
  const proj = J(await v1(`operacao/projetos/${projeto}`, { method: 'PATCH', cookie: admin, body: { ownerUserId: ownerB } }));
  assert.equal(proj.error.code, 'INVALID_REFERENCE');
  assert.equal(await count('operational_tasks', 'title = $1', 'Invasão'), 0);
});

test('visualizador não consegue gravar recebimento', async () => {
  const r = J(await v1(`operacao/recebiveis/${recebivel}/recebimentos`, { method: 'POST', cookie: leitor, body: { amountCents: 10, idempotencyKey: 'pag-leitor' } }));
  assert.equal(r.error.code, 'FORBIDDEN');
});

test('tarefa com dependência aberta não pode ser concluída; após concluir a anterior, pode', async () => {
  const bloqueada = J(await v1(`operacao/tarefas/${t2}`, { method: 'PATCH', cookie: admin, body: { state: 'done' } }));
  assert.equal(bloqueada.error.code, 'DEPENDENCY_BLOCKED');
  const primeira = J(await v1(`operacao/tarefas/${t1}`, { method: 'PATCH', cookie: admin, body: { state: 'done' } }));
  assert.equal(primeira.state, 'done');
  const liberada = J(await v1(`operacao/tarefas/${t2}`, { method: 'PATCH', cookie: admin, body: { state: 'done' } }));
  assert.equal(liberada.state, 'done');
});

test('notificação é marcada como lida pela própria rota, sem criar outra', async () => {
  const antes = await count('operational_notifications', 'organization_id = $1', orgA);
  const r = J(await v1(`operacao/notificacoes/${notificacao}/lida`, { method: 'POST', cookie: admin }));
  assert.ok(r.read_at);
  assert.equal(await count('operational_notifications', 'organization_id = $1', orgA), antes);
});
