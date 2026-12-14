'use strict';
const { getSql } = require('../db');
const { HttpError } = require('../authz');
function need(ok, status, code, message) { if (!ok) throw new HttpError(status, code, message); }
function write(ctx) { need(['owner','admin','analyst'].includes(ctx.role), 403, 'FORBIDDEN', 'Seu perfil não permite esta ação.'); }
const uuid = (v) => /^[0-9a-f-]{36}$/i.test(String(v || ''));
const cents = (v) => { const n = Number(v); need(Number.isSafeInteger(n) && n >= 0, 400, 'INVALID_AMOUNT', 'Valor inválido.'); return n; };
const id = (v, code = 'INVALID_ID') => { need(uuid(v), 400, code, 'Identificador inválido.'); return String(v); };
const bodyText = (v, max = 240) => v == null ? null : String(v).slice(0, max);
const RECEIVABLE_STATES = ['potential','projected','contracted','due','invoiced','received','overdue','cancelled','adjusted'];
const PROJECT_STATES = ['backlog','in_progress','blocked','review','done','cancelled'];
const TASK_STATES = ['todo','doing','blocked','done','cancelled'];
const PRIORITIES = ['low','normal','high','urgent'];
async function auditOp(ctx, eventType, entityType, entityId, outcome = 'success') {
  try { await require('../audit').audit(eventType, { actorUserId: ctx.user.id, organizationId: ctx.organization.id, entityType, entityId, outcome }); } catch (_) {}
}

// Toda referência a outro registro só é aceita se pertencer à mesma organização (isolamento entre tenants).
const OWNED = {
  tax_cases: (sql, org, i) => sql`select id from tax_cases where organization_id=${org} and id=${i}`,
  taxpayers: (sql, org, i) => sql`select id from taxpayers where organization_id=${org} and id=${i}`,
  finance_contracts: (sql, org, i) => sql`select id from finance_contracts where organization_id=${org} and id=${i}`,
  operational_projects: (sql, org, i) => sql`select id from operational_projects where organization_id=${org} and id=${i}`
};
async function ownedRef(ctx, table, value, label) {
  if (value === undefined || value === null || value === '') return null;
  const i = id(value, 'INVALID_REFERENCE');
  const rows = await OWNED[table](getSql(), ctx.organization.id, i);
  need(rows[0], 400, 'INVALID_REFERENCE', `${label} não pertence a esta organização.`);
  return i;
}
async function ownedUser(ctx, value, label) {
  if (value === undefined || value === null || value === '') return null;
  const i = id(value, 'INVALID_REFERENCE');
  const rows = await getSql()`select user_id from organization_members where organization_id=${ctx.organization.id} and user_id=${i} and status='active'`;
  need(rows[0], 400, 'INVALID_REFERENCE', `${label} não é membro ativo desta organização.`);
  return i;
}

async function finance(ctx, body) {
  write(ctx); need(['fixo','percentual','hibrido'].includes(body.model), 400, 'INVALID_MODEL', 'Modelo contratual inválido.');
  const caseId = await ownedRef(ctx, 'tax_cases', body.caseId, 'Caso fiscal');
  const sql = getSql();
  return (await sql`insert into finance_contracts (organization_id,tax_case_id,version,model,fixed_cents,rate,base,status,terms,created_by)
    values (${ctx.organization.id},${caseId},${Number(body.version || 1)},${body.model},${cents(body.fixedCents || 0)},${Number(body.rate || 0)},${body.base || 'recuperado'},'active',${JSON.stringify(body.terms || {})}::jsonb,${ctx.user.id}) returning *`)[0];
}
async function receivable(ctx, body) {
  write(ctx); need(uuid(body.contractId), 400, 'INVALID_CONTRACT', 'Contrato financeiro inválido.');
  const contractId = await ownedRef(ctx, 'finance_contracts', body.contractId, 'Contrato financeiro');
  const caseId = await ownedRef(ctx, 'tax_cases', body.caseId, 'Caso fiscal');
  const state = body.state || 'projected'; need(RECEIVABLE_STATES.includes(state), 400, 'INVALID_STATUS', 'Estado do recebível inválido.');
  const key = String(body.idempotencyKey || ''); need(key && key.length <= 180, 400, 'INVALID_IDEMPOTENCY', 'Chave de idempotência obrigatória.');
  const sql = getSql();
  const found = (await sql`select * from finance_receivables where organization_id=${ctx.organization.id} and idempotency_key=${key}`)[0];
  if (found) return { ...found, repeated: true };
  return (await sql`insert into finance_receivables (organization_id,tax_case_id,contract_id,state,amount_cents,due_at,idempotency_key,source_ref,created_by)
    values (${ctx.organization.id},${caseId},${contractId},${state},${cents(body.amountCents)},${body.dueAt || null},${key},${bodyText(body.sourceRef)},${ctx.user.id}) returning *`)[0];
}
async function project(ctx, body) {
  write(ctx); need(body.name && String(body.name).length <= 240, 400, 'INVALID_PROJECT', 'Nome do projeto obrigatório.');
  const priority = body.priority || 'normal'; need(PRIORITIES.includes(priority), 400, 'INVALID_PRIORITY', 'Prioridade inválida.');
  const taxpayerId = await ownedRef(ctx, 'taxpayers', body.taxpayerId, 'Contribuinte');
  const caseId = await ownedRef(ctx, 'tax_cases', body.caseId, 'Caso fiscal');
  const owner = await ownedUser(ctx, body.ownerUserId, 'Responsável');
  const sql = getSql(); return (await sql`insert into operational_projects (organization_id,taxpayer_id,tax_case_id,name,priority,owner_user_id,due_at,created_by)
    values (${ctx.organization.id},${taxpayerId},${caseId},${body.name},${priority},${owner},${body.dueAt || null},${ctx.user.id}) returning *`)[0];
}
async function task(ctx, body) {
  write(ctx); need(uuid(body.projectId) && body.title && String(body.title).length <= 240, 400, 'INVALID_TASK', 'Projeto e título são obrigatórios.');
  const projectId = await ownedRef(ctx, 'operational_projects', body.projectId, 'Projeto');
  const assignee = await ownedUser(ctx, body.assigneeUserId, 'Responsável');
  const sql = getSql(); const key = body.idempotencyKey ? String(body.idempotencyKey) : null;
  const found = key ? (await sql`select * from operational_tasks where organization_id=${ctx.organization.id} and idempotency_key=${key}`)[0] : null;
  if (found) return { ...found, repeated: true };
  return (await sql`insert into operational_tasks (organization_id,project_id,title,assignee_user_id,due_at,idempotency_key,created_by)
    values (${ctx.organization.id},${projectId},${body.title},${assignee},${body.dueAt || null},${key},${ctx.user.id}) returning *`)[0];
}
async function notification(ctx, body) {
  write(ctx); need(body.kind && body.title && body.idempotencyKey, 400, 'INVALID_NOTIFICATION', 'Notificação incompleta.');
  need(String(body.kind).length <= 40 && String(body.title).length <= 240, 400, 'INVALID_NOTIFICATION', 'Notificação incompleta.');
  const userId = await ownedUser(ctx, body.userId, 'Destinatário');
  const sql = getSql(); const key = String(body.idempotencyKey);
  const found = (await sql`select * from operational_notifications where organization_id=${ctx.organization.id} and idempotency_key=${key}`)[0];
  if (found) return { ...found, repeated: true };
  return (await sql`insert into operational_notifications (organization_id,user_id,kind,title,body,target_path,priority,idempotency_key)
    values (${ctx.organization.id},${userId},${body.kind},${body.title},${bodyText(body.body, 4000)},${bodyText(body.targetPath, 500)},${body.priority || 'normal'},${key}) returning *`)[0];
}
async function list(ctx, kind) {
  const sql = getSql();
  if (kind === 'contratos') return sql`select * from finance_contracts where organization_id=${ctx.organization.id} order by created_at desc limit 200`;
  if (kind === 'recebiveis') return sql`select * from finance_receivables where organization_id=${ctx.organization.id} order by updated_at desc limit 200`;
  if (kind === 'projetos') return sql`select * from operational_projects where organization_id=${ctx.organization.id} order by updated_at desc limit 200`;
  if (kind === 'tarefas') return sql`select * from operational_tasks where organization_id=${ctx.organization.id} order by updated_at desc limit 500`;
  if (kind === 'notificacoes') return sql`select * from operational_notifications where organization_id=${ctx.organization.id} order by created_at desc limit 200`;
  throw new HttpError(404, 'NOT_FOUND', 'Recurso operacional não encontrado.');
}
const ONE = {
  contratos: (sql, org, i) => sql`select * from finance_contracts where organization_id=${org} and id=${i}`,
  recebiveis: (sql, org, i) => sql`select * from finance_receivables where organization_id=${org} and id=${i}`,
  projetos: (sql, org, i) => sql`select * from operational_projects where organization_id=${org} and id=${i}`,
  tarefas: (sql, org, i) => sql`select * from operational_tasks where organization_id=${org} and id=${i}`,
  notificacoes: (sql, org, i) => sql`select * from operational_notifications where organization_id=${org} and id=${i}`
};
async function getOne(ctx, kind, entityId) {
  need(ONE[kind], 404, 'NOT_FOUND', 'Recurso operacional não encontrado.');
  const rows = await ONE[kind](getSql(), ctx.organization.id, id(entityId));
  need(rows[0], 404, 'NOT_FOUND', 'Registro não encontrado.'); return rows[0];
}
async function updateContract(ctx, entityId, body) {
  write(ctx); const old = await getOne(ctx, 'contratos', entityId); const sql = getSql();
  const status = body.status || old.status; need(['draft','active','superseded','cancelled'].includes(status), 400, 'INVALID_STATUS', 'Status contratual inválido.');
  const row = (await sql`update finance_contracts set version=${Number(body.version || old.version)}, model=${body.model || old.model}, fixed_cents=${body.fixedCents == null ? old.fixed_cents : cents(body.fixedCents)}, rate=${body.rate == null ? old.rate : Number(body.rate)}, base=${body.base || old.base}, status=${status}, terms=${JSON.stringify(body.terms || old.terms)}::jsonb where organization_id=${ctx.organization.id} and id=${entityId} returning *`)[0];
  await auditOp(ctx, 'finance_contract.updated', 'finance_contract', entityId); return row;
}
async function updateReceivable(ctx, entityId, body) {
  write(ctx); const old = await getOne(ctx, 'recebiveis', entityId); const sql = getSql();
  const state = body.state || old.state;
  need(RECEIVABLE_STATES.includes(state), 400, 'INVALID_STATUS', 'Estado do recebível inválido.');
  const amount = body.amountCents == null ? old.amount_cents : cents(body.amountCents); need(amount >= Number(old.received_cents), 409, 'AMOUNT_BELOW_RECEIVED', 'Valor abaixo do já recebido.');
  const row = (await sql`update finance_receivables set amount_cents=${amount}, due_at=${body.dueAt === undefined ? old.due_at : body.dueAt}, state=${state}, source_ref=${body.sourceRef === undefined ? old.source_ref : bodyText(body.sourceRef)}, updated_at=now() where organization_id=${ctx.organization.id} and id=${entityId} returning *`)[0];
  await auditOp(ctx, 'finance_receivable.updated', 'finance_receivable', entityId); return row;
}
async function receiptByKey(entityId, key) {
  return (await getSql()`select id from finance_receipt_events where receivable_id=${entityId} and source_ref=${key}`)[0];
}
// Um único comando grava o evento e soma o recebido, com a trava de teto no próprio UPDATE.
// Se o evento falhar (chave repetida, restrição única), o UPDATE também é desfeito.
async function recordReceipt(ctx, entityId, body) {
  write(ctx); const sql = getSql(); const old = await getOne(ctx, 'recebiveis', entityId);
  const amount = cents(body.amountCents); need(amount > 0, 400, 'INVALID_AMOUNT', 'Recebimento deve ser positivo.');
  const key = String(body.idempotencyKey || ''); need(key && key.length <= 240, 400, 'INVALID_IDEMPOTENCY', 'Chave de idempotência obrigatória.');
  if (await receiptByKey(entityId, key)) return { ...old, repeated: true };
  const kind = String(body.kind || 'receipt').slice(0, 30);
  let rows;
  try {
    rows = await sql`with upd as (
        update finance_receivables set received_cents = received_cents + ${amount}::bigint,
          state = case when received_cents + ${amount}::bigint = amount_cents then 'received' else 'invoiced' end, updated_at = now()
        where organization_id = ${ctx.organization.id} and id = ${entityId} and received_cents + ${amount}::bigint <= amount_cents
        returning *
      ), ins as (
        insert into finance_receipt_events (receivable_id, kind, amount_cents, source_ref, created_by)
        select id, ${kind}::varchar, ${amount}::bigint, ${key}::varchar, ${ctx.user.id}::uuid from upd returning id
      ) select * from upd`;
  } catch (error) {
    if (error && error.code === '23505' && await receiptByKey(entityId, key)) return { ...old, repeated: true };
    throw error;
  }
  need(rows[0], 409, 'OVER_RECEIPT', 'Recebimento excede o recebível.');
  await auditOp(ctx, 'finance_receivable.received', 'finance_receivable', entityId); return rows[0];
}
async function updateProject(ctx, entityId, body) {
  write(ctx); const old = await getOne(ctx, 'projetos', entityId); const sql = getSql(); const state = body.state || old.state;
  need(PROJECT_STATES.includes(state), 400, 'INVALID_STATUS', 'Estado do projeto inválido.');
  const priority = body.priority || old.priority; need(PRIORITIES.includes(priority), 400, 'INVALID_PRIORITY', 'Prioridade inválida.');
  const owner = body.ownerUserId === undefined ? old.owner_user_id : await ownedUser(ctx, body.ownerUserId, 'Responsável');
  const row = (await sql`update operational_projects set name=${body.name || old.name}, state=${state}, priority=${priority}, owner_user_id=${owner}, due_at=${body.dueAt === undefined ? old.due_at : body.dueAt}, updated_at=now() where organization_id=${ctx.organization.id} and id=${entityId} returning *`)[0]; await auditOp(ctx, 'project.updated', 'project', entityId); return row;
}
async function updateTask(ctx, entityId, body) {
  write(ctx); const old = await getOne(ctx, 'tarefas', entityId); const sql = getSql(); const state = body.state || old.state;
  need(TASK_STATES.includes(state), 400, 'INVALID_STATUS', 'Estado da tarefa inválido.');
  if (state === 'done') { const blockers = await sql`select t.id from operational_task_dependencies d join operational_tasks t on t.id=d.depends_on_id where d.task_id=${entityId} and t.organization_id=${ctx.organization.id} and t.state not in ('done','cancelled')`; need(!blockers.length, 409, 'DEPENDENCY_BLOCKED', 'A tarefa possui dependências pendentes.'); }
  const assignee = body.assigneeUserId === undefined ? old.assignee_user_id : await ownedUser(ctx, body.assigneeUserId, 'Responsável');
  const row = (await sql`update operational_tasks set title=${body.title || old.title}, state=${state}, assignee_user_id=${assignee}, due_at=${body.dueAt === undefined ? old.due_at : body.dueAt}, updated_at=now() where organization_id=${ctx.organization.id} and id=${entityId} returning *`)[0]; await auditOp(ctx, 'task.updated', 'task', entityId); return row;
}
async function dependency(ctx, taskId, body) {
  write(ctx); const dep = id(body.dependsOnId); need(taskId !== dep, 400, 'INVALID_DEPENDENCY', 'Uma tarefa não pode depender de si mesma.'); const sql = getSql();
  const pair = await sql`select a.project_id as task_project_id, b.project_id as dep_project_id from operational_tasks a join operational_tasks b on b.id=${dep} where a.organization_id=${ctx.organization.id} and a.id=${taskId} and b.organization_id=${ctx.organization.id}`; need(pair[0], 404, 'NOT_FOUND', 'Tarefa não encontrada.'); need(String(pair[0].task_project_id) === String(pair[0].dep_project_id), 400, 'INVALID_DEPENDENCY', 'Dependências devem pertencer ao mesmo projeto.');
  const cycle = await sql`with recursive reach(id) as (select depends_on_id from operational_task_dependencies where task_id=${dep} union select d.depends_on_id from operational_task_dependencies d join reach r on r.id=d.task_id) select 1 from reach where id=${taskId} limit 1`; need(!cycle.length, 409, 'DEPENDENCY_CYCLE', 'Dependência circular não permitida.');
  return (await sql`insert into operational_task_dependencies (task_id,depends_on_id) values (${taskId},${dep}) on conflict do nothing returning *`)[0] || { task_id: taskId, depends_on_id: dep, repeated: true };
}
async function markNotificationRead(ctx, entityId) { write(ctx); const sql = getSql(); const row = (await sql`update operational_notifications set read_at=coalesce(read_at,now()) where organization_id=${ctx.organization.id} and id=${id(entityId)} returning *`)[0]; need(row,404,'NOT_FOUND','Notificação não encontrada.'); return row; }
module.exports = { finance, receivable, project, task, notification, list, getOne, updateContract, updateReceivable, recordReceipt, updateProject, updateTask, dependency, markNotificationRead };
