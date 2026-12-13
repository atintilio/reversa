'use strict';
const { getSql } = require('../db');
const { HttpError } = require('../authz');
function need(ok, status, code, message) { if (!ok) throw new HttpError(status, code, message); }
function write(ctx) { need(['owner','admin','analyst'].includes(ctx.role), 403, 'FORBIDDEN', 'Seu perfil não permite esta ação.'); }
const uuid = (v) => /^[0-9a-f-]{36}$/i.test(String(v || ''));
const cents = (v) => { const n = Number(v); need(Number.isSafeInteger(n) && n >= 0, 400, 'INVALID_AMOUNT', 'Valor inválido.'); return n; };

async function finance(ctx, body) {
  write(ctx); need(['fixo','percentual','hibrido'].includes(body.model), 400, 'INVALID_MODEL', 'Modelo contratual inválido.');
  const sql = getSql();
  const c = (await sql`insert into finance_contracts (organization_id,tax_case_id,version,model,fixed_cents,rate,base,status,terms,created_by)
    values (${ctx.organization.id},${body.caseId || null},${Number(body.version || 1)},${body.model},${cents(body.fixedCents || 0)},${Number(body.rate || 0)},${body.base || 'recuperado'},'active',${JSON.stringify(body.terms || {})}::jsonb,${ctx.user.id}) returning *`)[0];
  return c;
}
async function receivable(ctx, body) {
  write(ctx); need(uuid(body.contractId), 400, 'INVALID_CONTRACT', 'Contrato financeiro inválido.');
  const sql = getSql();
  const found = (await sql`select * from finance_receivables where organization_id=${ctx.organization.id} and idempotency_key=${String(body.idempotencyKey || '')}`)[0];
  if (found) return { ...found, repeated: true };
  return (await sql`insert into finance_receivables (organization_id,tax_case_id,contract_id,state,amount_cents,due_at,idempotency_key,source_ref,created_by)
    values (${ctx.organization.id},${body.caseId || null},${body.contractId},${body.state || 'projected'},${cents(body.amountCents)},${body.dueAt || null},${body.idempotencyKey},${body.sourceRef || null},${ctx.user.id}) returning *`)[0];
}
async function project(ctx, body) {
  write(ctx); need(body.name && String(body.name).length <= 240, 400, 'INVALID_PROJECT', 'Nome do projeto obrigatório.');
  const sql = getSql(); return (await sql`insert into operational_projects (organization_id,taxpayer_id,tax_case_id,name,priority,owner_user_id,due_at,created_by)
    values (${ctx.organization.id},${body.taxpayerId || null},${body.caseId || null},${body.name},${body.priority || 'normal'},${body.ownerUserId || null},${body.dueAt || null},${ctx.user.id}) returning *`)[0];
}
async function task(ctx, body) {
  write(ctx); need(uuid(body.projectId) && body.title, 400, 'INVALID_TASK', 'Projeto e título são obrigatórios.');
  const sql = getSql(); const found = body.idempotencyKey ? (await sql`select * from operational_tasks where organization_id=${ctx.organization.id} and idempotency_key=${body.idempotencyKey}`)[0] : null;
  if (found) return { ...found, repeated: true };
  return (await sql`insert into operational_tasks (organization_id,project_id,title,assignee_user_id,due_at,idempotency_key,created_by)
    values (${ctx.organization.id},${body.projectId},${body.title},${body.assigneeUserId || null},${body.dueAt || null},${body.idempotencyKey || null},${ctx.user.id}) returning *`)[0];
}
async function notification(ctx, body) {
  write(ctx); need(body.kind && body.title && body.idempotencyKey, 400, 'INVALID_NOTIFICATION', 'Notificação incompleta.');
  const sql = getSql(); const found = (await sql`select * from operational_notifications where organization_id=${ctx.organization.id} and idempotency_key=${body.idempotencyKey}`)[0];
  if (found) return { ...found, repeated: true };
  return (await sql`insert into operational_notifications (organization_id,user_id,kind,title,body,target_path,priority,idempotency_key)
    values (${ctx.organization.id},${body.userId || null},${body.kind},${body.title},${body.body || null},${body.targetPath || null},${body.priority || 'normal'},${body.idempotencyKey}) returning *`)[0];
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
module.exports = { finance, receivable, project, task, notification, list };
