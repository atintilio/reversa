'use strict';

const { getSql } = require('../db');
const { HttpError } = require('../authz');
const monitor = require('../recovery-monitor');

const uuidOk = (id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ''));
function need(ok, status, code, message) { if (!ok) throw new HttpError(status, code, message); }
function escrita(ctx) { need(['owner', 'admin', 'analyst'].includes(ctx.role), 403, 'FORBIDDEN', 'Seu perfil não permite esta ação.'); }
function cents(v) {
  const n = Number(v);
  need(Number.isSafeInteger(n) && n >= 0, 400, 'INVALID_AMOUNT', 'Valor deve ser inteiro não negativo em centavos.');
  return n;
}
function linha(r) {
  return { id: r.id, caseId: r.tax_case_id, taxpayerId: r.taxpayer_id, thesisId: r.thesis_id, competence: r.competence,
    modality: r.modality, state: r.state, original: Number(r.original_cents), atualizado: Number(r.updated_cents),
    autorizado: Number(r.authorized_cents), rejeitado: Number(r.rejected_cents), restituido: Number(r.refunded_cents),
    protocolo: r.protocol, prazo: r.deadline_at, fontes: r.source_refs || [], criadoEm: r.created_at, atualizadoEm: r.updated_at };
}

async function carregar(ctx, id) {
  need(uuidOk(id), 404, 'NOT_FOUND', 'Operação não encontrada.');
  const r = (await getSql()`select * from recovery_operations where id = ${id} and organization_id = ${ctx.organization.id}`)[0];
  need(r, 404, 'NOT_FOUND', 'Operação não encontrada.');
  return r;
}

async function list(ctx, query = {}) {
  const sql = getSql();
  const rows = await sql`select * from recovery_operations where organization_id = ${ctx.organization.id}
    ${query.caseId && uuidOk(query.caseId) ? sql`and tax_case_id = ${query.caseId}` : sql``}
    ${query.state && monitor.ESTADOS.includes(String(query.state)) ? sql`and state = ${String(query.state)}` : sql``}
    order by updated_at desc limit 500`;
  return { operacoes: rows.map(linha), estados: monitor.ESTADOS, terminais: [...monitor.TERMINAIS] };
}

async function create(ctx, body = {}) {
  escrita(ctx);
  need(uuidOk(body.caseId) && uuidOk(body.taxpayerId), 400, 'INVALID_REFERENCE', 'Caso e contribuinte são obrigatórios.');
  need(['compensacao', 'restituicao'].includes(body.modality), 400, 'INVALID_MODALITY', 'Modalidade inválida.');
  const sql = getSql();
  const c = (await sql`select c.id, c.organization_id, c.taxpayer_id as case_taxpayer_id from tax_cases c where c.id = ${body.caseId} and c.organization_id = ${ctx.organization.id}`)[0];
  need(c, 404, 'NOT_FOUND', 'Caso não encontrado.');
  need(String(c.case_taxpayer_id) === String(body.taxpayerId), 400, 'TAXPAYER_MISMATCH', 'O contribuinte não pertence ao caso selecionado.');
  const row = (await sql`insert into recovery_operations (organization_id, tax_case_id, taxpayer_id, thesis_id, competence, modality,
      original_cents, updated_cents, authorized_cents, source_refs, protocol, deadline_at, created_by)
    values (${ctx.organization.id}, ${body.caseId}, ${body.taxpayerId}, ${body.thesisId || null}, ${body.competence || null}, ${body.modality},
      ${cents(body.originalCents || 0)}, ${cents(body.updatedCents || 0)}, ${cents(body.authorizedCents || 0)}, ${JSON.stringify(body.sourceRefs || [])}::jsonb,
      ${body.protocol || null}, ${body.deadlineAt || null}, ${ctx.user.id}) returning *`)[0];
  await sql`insert into recovery_operation_events (operation_id, state_to, kind, note, actor_user_id, actor_label)
    values (${row.id}, ${row.state}, 'criacao', ${body.note || null}, ${ctx.user.id}, ${ctx.user.name || null})`;
  return linha(row);
}

async function get(ctx, id) {
  const row = await carregar(ctx, id), sql = getSql();
  const entries = await sql`select id, entry_key, entry_type, amount_cents, source_ref, note, created_at from recovery_operation_entries where operation_id = ${id} order by created_at, id`;
  const events = await sql`select state_from, state_to, kind, note, official_response, protocol, actor_label, created_at from recovery_operation_events where operation_id = ${id} order by created_at, id`;
  const saldo = monitor.saldo(entries.map((e) => ({ id: e.entry_key, tipo: e.entry_type, valor: Number(e.amount_cents) })));
  return { ...linha(row), saldo, lancamentos: entries.map((e) => ({ id: e.id, chave: e.entry_key, tipo: e.entry_type, valor: Number(e.amount_cents), fonte: e.source_ref, nota: e.note, em: e.created_at })), eventos: events };
}

async function transition(ctx, id, body = {}) {
  escrita(ctx);
  const row = await carregar(ctx, id), para = monitor.validarEstado(body.state);
  need(monitor.podeTransicionar(row.state, para), 409, 'INVALID_TRANSITION', `Transição inválida: ${row.state} → ${para}.`);
  const sql = getSql();
  const updated = (await sql`update recovery_operations set state = ${para}, updated_at = now() where id = ${id} and organization_id = ${ctx.organization.id} returning *`)[0];
  await sql`insert into recovery_operation_events (operation_id, state_from, state_to, kind, note, official_response, protocol, actor_user_id, actor_label)
    values (${id}, ${row.state}, ${para}, ${body.kind || 'transicao'}, ${body.note || null}, ${JSON.stringify(body.officialResponse || {})}::jsonb,
      ${body.protocol || null}, ${ctx.user.id}, ${ctx.user.name || null})`;
  return linha(updated);
}

async function entry(ctx, id, body = {}) {
  escrita(ctx);
  await carregar(ctx, id);
  const key = String(body.key || '').trim();
  need(key && key.length <= 180, 400, 'INVALID_ENTRY', 'Lançamento precisa de uma chave idempotente.');
  need(['credito', 'utilizacao', 'reserva', 'restituicao', 'reversao'].includes(body.type), 400, 'INVALID_ENTRY', 'Tipo de lançamento inválido.');
  const amount = cents(body.amountCents);
  const sql = getSql();
  const found = (await sql`select id from recovery_operation_entries where operation_id = ${id} and entry_key = ${key}`)[0];
  if (found) return { ...await get(ctx, id), repetido: true };
  const entries = await sql`select entry_key, entry_type, amount_cents from recovery_operation_entries where operation_id = ${id}`;
  const saldo = monitor.saldo([...entries.map((e) => ({ id: e.entry_key, tipo: e.entry_type, valor: Number(e.amount_cents) })), { id: key, tipo: body.type, valor: amount }]);
  const inserted = (await sql`insert into recovery_operation_entries (operation_id, entry_key, entry_type, amount_cents, source_ref, note, created_by)
    values (${id}, ${key}, ${body.type}, ${amount}, ${body.sourceRef || null}, ${body.note || null}, ${ctx.user.id}) returning id`)[0];
  await sql`update recovery_operations set updated_at = now() where id = ${id}`;
  return { ...await get(ctx, id), lancamentoId: inserted.id, saldo };
}

module.exports = { list, create, get, transition, entry };
