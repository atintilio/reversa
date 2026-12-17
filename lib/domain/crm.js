const { getSql } = require('../db');
const { audit } = require('../audit');
const { HttpError } = require('../authz');
const diag = require('../diagnostico');
const agente = require('../agente');
const relatorio = require('../relatorio');
const H = require('./history');
const cruzamentosPainel = require('./cruzamentos-painel');

// Histórico do cliente: ligado ao card vigente (se houver).
async function hist(ctx, taxpayerId, kind, field, old, nu) {
  const c = await currentCase(ctx.organization.id, taxpayerId);
  await H.registrarMudancas(ctx, { orgId: ctx.organization.id, caseId: c && c.id, taxpayerId, kind }, [{ field, old, new: nu }]);
}

// CRM nativo (mesma sessão, mesma organização): funil = tax_cases.commercial_stage; contatos e linha do tempo por cliente.
const TYPES = ['note', 'call', 'meeting', 'email', 'task'];
const uuidOk = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
function need(cond, status, code, message) { if (!cond) throw new HttpError(status, code, message); }
const txt = (v, n) => (v == null ? null : String(v).trim().slice(0, n) || null);
const json = (v) => (v && typeof v === 'object' ? v : typeof v === 'string' ? JSON.parse(v) : {});
function quando(v) {
  if (v == null || v === '') return null;
  const d = new Date(v); need(!isNaN(d), 400, 'INVALID_DATE', 'Data inválida.'); return d.toISOString();
}

async function taxpayer(ctx, id) {
  need(uuidOk(id), 404, 'NOT_FOUND', 'Cliente não encontrado.');
  const t = (await getSql()`select id, legal_name, cnpj_normalized as cnpj, tax_regime, metadata from taxpayers
                            where id = ${id} and organization_id = ${ctx.organization.id} and status <> 'archived'`)[0];
  need(t, 404, 'NOT_FOUND', 'Cliente não encontrado.');
  return t;
}

async function currentCase(orgId, taxpayerId) {
  return (await getSql()`select c.id, c.commercial_stage, c.status, c.estimated_value, c.next_step, c.expected_close_date, c.owner_user_id, c.metadata->'comissao' as comissao, u.name as owner_name
                          from tax_cases c left join users u on u.id = c.owner_user_id
                          where c.taxpayer_id = ${taxpayerId} and c.organization_id = ${orgId}
                          order by (c.status = 'archived'), c.updated_at desc limit 1`)[0] || null;
}

// ------------------------------------------------------------------ funil
async function pipeline(ctx, query = {}) {
  const sql = getSql();
  const comArquivados = Boolean(ctx.master) && String(query.arquivados || '') === '1';
  const rows = await sql`
    select t.id, t.legal_name, t.cnpj_normalized as cnpj, t.tax_regime, t.metadata->'perfil' as perfil,
           c.id as case_id, c.status as case_status, c.commercial_stage, c.estimated_value, c.metadata->>'potential_total_cents' as potential_total_cents, c.metadata->>'tax_paid_monthly_cents' as tax_paid_monthly_cents, c.next_step, c.expected_close_date, c.updated_at as case_updated_at,
           u.name as owner_name,
           (select max(a.created_at) from crm_activities a where a.taxpayer_id = t.id and a.organization_id = t.organization_id) as last_activity_at,
           (select count(*)::int from crm_activities a where a.taxpayer_id = t.id and a.organization_id = t.organization_id and a.type = 'task' and a.done_at is null) as open_tasks,
           (select count(*)::int from crm_activities a where a.taxpayer_id = t.id and a.organization_id = t.organization_id and a.type = 'task' and a.done_at is null and a.due_at < now()) as overdue_tasks,
           (select count(*)::int from crm_contacts k where k.taxpayer_id = t.id and k.organization_id = t.organization_id) as contacts
    from taxpayers t
    left join lateral (select * from tax_cases c where c.taxpayer_id = t.id and c.organization_id = t.organization_id
                       order by (c.status = 'archived'), c.updated_at desc limit 1) c on true
    left join users u on u.id = c.owner_user_id
    where t.organization_id = ${ctx.organization.id} and t.status <> 'archived' and (c.id is null or c.status <> 'archived' or ${comArquivados})
    order by lower(t.legal_name)`;
  // Situação da última assinatura eletrônica de cada caso (tabela da migração 023; sem ela, o funil segue sem o selo).
  const assin = {};
  try {
    (await sql`select distinct on (tax_case_id) tax_case_id, status from contract_signatures where organization_id = ${ctx.organization.id} order by tax_case_id, created_at desc`)
      .forEach((x) => { assin[x.tax_case_id] = { status: x.status }; });
  } catch (e) { /* migração 023 ainda não aplicada */ }
  return {
    clientes: rows.map((r) => ({
      assinatura: assin[r.case_id] || null,
      id: r.id, legalName: r.legal_name, cnpj: r.cnpj, taxRegime: r.tax_regime,
      caseId: r.case_id, caseStatus: r.case_status, excluido: r.case_status === 'archived', stage: r.commercial_stage || 'a_apresentar',
      estimatedValue: r.estimated_value == null ? null : Number(r.estimated_value),
      potentialValue: r.potential_total_cents == null ? null : Number(r.potential_total_cents) / 100,
      compensationMonthly: r.tax_paid_monthly_cents == null ? null : Number(r.tax_paid_monthly_cents) / 100,
      compensationMonths: r.tax_paid_monthly_cents > 0 && r.potential_total_cents != null ? Math.ceil(Number(r.potential_total_cents) / Number(r.tax_paid_monthly_cents)) : null,
      nextStep: r.next_step, expectedCloseDate: r.expected_close_date, owner: r.owner_name,
      lastActivityAt: r.last_activity_at || r.case_updated_at, openTasks: r.open_tasks, overdueTasks: r.overdue_tasks, contacts: r.contacts,
      diagnostico: diag.resumo({ regime: r.tax_regime, perfil: json(r.perfil) })
    }))
  };
}

// ------------------------------------------------------------------ ficha do cliente
async function client(ctx, id) {
  const sql = getSql();
  const t = await taxpayer(ctx, id);
  const meta = json(t.metadata);
  const c = await currentCase(ctx.organization.id, t.id);
  const contacts = await sql`select id, name, role, email, phone, is_primary, created_at from crm_contacts
                             where taxpayer_id = ${t.id} and organization_id = ${ctx.organization.id} order by is_primary desc, lower(name)`;
  const acts = await sql`select a.id, a.type, a.subject, a.body, a.due_at, a.done_at, a.meta, a.created_at, a.assignee_user_id,
                                cu.name as created_by_name, au.name as assignee_name
                         from crm_activities a left join users cu on cu.id = a.created_by left join users au on au.id = a.assignee_user_id
                         where a.taxpayer_id = ${t.id} and a.organization_id = ${ctx.organization.id}
                         order by coalesce(a.due_at, a.created_at) desc limit 300`;
  const stages = await sql`select metadata, created_at from audit_events where organization_id = ${ctx.organization.id}
                           and entity_type = 'tax_case' and event_type = 'case.stage_changed'
                           and entity_id in (select id from tax_cases where taxpayer_id = ${t.id}) order by created_at desc limit 50`;
  return {
    cliente: {
      id: t.id, legalName: t.legal_name, cnpj: t.cnpj, cnpjSituacao: require('../cnpj').situacao(t.cnpj), grupoAnalise: meta.grupo_analise || null, taxRegime: t.tax_regime, perfil: json(meta.perfil), publico: meta.cnpj_publico || null, enriquecimento: json(meta.enriquecimento), situacaoFiscal: json(meta.situacaoFiscal), apollo: json(meta.apollo), apolloAtivo: require('../apollo').ativo(),
      caso: c && { id: c.id, stage: c.commercial_stage, status: c.status, estimatedValue: c.estimated_value == null ? null : Number(c.estimated_value), nextStep: c.next_step, expectedCloseDate: c.expected_close_date, owner: c.owner_name, comissao: json(c.comissao) }
    },
    contatos: contacts.map((k) => ({ id: k.id, name: k.name, role: k.role, email: k.email, phone: k.phone, primary: k.is_primary })),
    atividades: acts.map((a) => ({ id: a.id, type: a.type, subject: a.subject, body: a.body, dueAt: a.due_at, doneAt: a.done_at, meta: json(a.meta), createdAt: a.created_at, createdBy: a.created_by_name, assigneeId: a.assignee_user_id, assignee: a.assignee_name })),
    fases: stages.map((s) => ({ ...json(s.metadata), at: s.created_at })),
    diagnostico: diag.diagnosticar({ regime: t.tax_regime, perfil: json(meta.perfil) }),
    agente: { configurado: agente.configurado(), modelo: agente.configurado() ? agente.modelo() : null }
  };
}

async function members(ctx) {
  const rows = await getSql()`select u.id, u.name from organization_members m join users u on u.id = m.user_id
                              where m.organization_id = ${ctx.organization.id} and m.status = 'active' and u.status = 'active' order by lower(u.name)`;
  return { membros: rows.map((r) => ({ id: r.id, name: r.name })) };
}

// ------------------------------------------------------------------ contatos
function contactFields(body) {
  const email = txt(body.email, 240);
  need(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 400, 'INVALID_EMAIL', 'E-mail inválido.');
  return { role: txt(body.role, 120), email, phone: txt(body.phone, 40), primary: body.primary === true };
}

async function createContact(ctx, body) {
  const t = await taxpayer(ctx, body.taxpayerId);
  const name = txt(body.name, 160); need(name, 400, 'INVALID_NAME', 'Informe o nome do contato.');
  const f = contactFields(body);
  const sql = getSql();
  if (f.primary) await sql`update crm_contacts set is_primary = false where taxpayer_id = ${t.id} and organization_id = ${ctx.organization.id}`;
  const row = (await sql`insert into crm_contacts (organization_id, taxpayer_id, name, role, email, phone, is_primary, created_by)
                         values (${ctx.organization.id}, ${t.id}, ${name}, ${f.role}, ${f.email}, ${f.phone}, ${f.primary}, ${ctx.user.id}) returning id`)[0];
  await audit('crm.contact.created', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: t.id });
  await hist(ctx, t.id, 'contato', 'contato', null, 'criado: ' + name);
  return { id: row.id };
}

async function updateContact(ctx, id, body) {
  need(uuidOk(id), 404, 'NOT_FOUND', 'Contato não encontrado.');
  const sql = getSql();
  const k = (await sql`select id, taxpayer_id, name, role, email, phone, is_primary from crm_contacts where id = ${id} and organization_id = ${ctx.organization.id}`)[0];
  need(k, 404, 'NOT_FOUND', 'Contato não encontrado.');
  const name = txt(body.name, 160); need(name, 400, 'INVALID_NAME', 'Informe o nome do contato.');
  const f = contactFields(body);
  if (f.primary) await sql`update crm_contacts set is_primary = false where taxpayer_id = ${k.taxpayer_id} and organization_id = ${ctx.organization.id}`;
  await sql`update crm_contacts set name = ${name}, role = ${f.role}, email = ${f.email}, phone = ${f.phone}, is_primary = ${f.primary}, updated_at = now() where id = ${id}`;
  await audit('crm.contact.updated', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: k.taxpayer_id });
  const cc = await currentCase(ctx.organization.id, k.taxpayer_id);
  await H.registrarMudancas(ctx, { orgId: ctx.organization.id, caseId: cc && cc.id, taxpayerId: k.taxpayer_id, kind: 'contato' }, [
    { field: 'contato: nome', old: k.name, new: name }, { field: 'contato: cargo', old: k.role, new: f.role },
    { field: 'contato: e-mail', old: k.email, new: f.email }, { field: 'contato: telefone', old: k.phone, new: f.phone },
    { field: 'contato: principal', old: k.is_primary, new: f.primary }]);
}

async function deleteContact(ctx, id) {
  need(uuidOk(id), 404, 'NOT_FOUND', 'Contato não encontrado.');
  const k = (await getSql()`delete from crm_contacts where id = ${id} and organization_id = ${ctx.organization.id} returning taxpayer_id, name`)[0];
  need(k, 404, 'NOT_FOUND', 'Contato não encontrado.');
  await hist(ctx, k.taxpayer_id, 'contato', 'contato', k.name, 'removido');
  await audit('crm.contact.deleted', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: k.taxpayer_id });
}

// ------------------------------------------------------------------ linha do tempo e tarefas
async function assignee(ctx, v) {
  if (v == null || v === '') return null;
  need(uuidOk(v), 400, 'INVALID_ASSIGNEE', 'Responsável inválido.');
  const m = (await getSql()`select 1 from organization_members where organization_id = ${ctx.organization.id} and user_id = ${v} and status = 'active'`)[0];
  need(m, 400, 'INVALID_ASSIGNEE', 'Responsável não é membro ativo.');
  return v;
}

async function createActivity(ctx, body) {
  need(!ctx.user.legacy, 403, 'LEGACY_SESSION', 'Entre com seu e-mail para registrar atividades.');
  const t = await taxpayer(ctx, body.taxpayerId);
  const type = String(body.type || ''); need(TYPES.includes(type), 400, 'INVALID_TYPE', 'Tipo inválido.');
  const subject = txt(body.subject, 240); const text = txt(body.body, 20000);
  need(subject || text, 400, 'EMPTY', 'Escreva o assunto ou o texto.');
  const due = quando(body.dueAt);
  need(type !== 'task' || due, 400, 'DUE_REQUIRED', 'Informe o prazo da tarefa.');
  const who = type === 'task' ? (await assignee(ctx, body.assigneeId)) || ctx.user.id : null;
  const c = await currentCase(ctx.organization.id, t.id);
  const done = type !== 'task' && body.done !== false ? new Date().toISOString() : null;
  const row = (await getSql()`insert into crm_activities (organization_id, taxpayer_id, case_id, type, subject, body, due_at, done_at, assignee_user_id, created_by)
                              values (${ctx.organization.id}, ${t.id}, ${c ? c.id : null}, ${type}, ${subject}, ${text}, ${due}, ${type === 'task' ? null : done}, ${who}, ${ctx.user.id}) returning id`)[0];
  await audit('crm.activity.created', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: t.id, metadata: { type } });
  await hist(ctx, t.id, 'atividade', type, null, 'criada: ' + (subject || String(text).slice(0, 80)));
  return { id: row.id };
}

async function updateActivity(ctx, id, body) {
  need(uuidOk(id), 404, 'NOT_FOUND', 'Atividade não encontrada.');
  const sql = getSql();
  const a = (await sql`select id, type, taxpayer_id, subject, body, due_at, done_at, assignee_user_id from crm_activities where id = ${id} and organization_id = ${ctx.organization.id}`)[0];
  need(a, 404, 'NOT_FOUND', 'Atividade não encontrada.');
  const mud = [];
  if (body.done != null) {
    await sql`update crm_activities set done_at = ${body.done ? new Date().toISOString() : null}, updated_at = now() where id = ${id}`;
    mud.push({ field: a.type + ': concluída', old: Boolean(a.done_at), new: Boolean(body.done) });
  }
  if (body.subject !== undefined || body.body !== undefined || body.dueAt !== undefined || body.assigneeId !== undefined) {
    need(a.type !== 'agent', 400, 'READ_ONLY', 'A análise do agente não é editável.');
    const cur = (await sql`select subject, body, due_at, assignee_user_id from crm_activities where id = ${id}`)[0];
    const subject = body.subject !== undefined ? txt(body.subject, 240) : cur.subject;
    const text = body.body !== undefined ? txt(body.body, 20000) : cur.body;
    need(subject || text, 400, 'EMPTY', 'Escreva o assunto ou o texto.');
    const due = body.dueAt !== undefined ? quando(body.dueAt) : cur.due_at;
    need(a.type !== 'task' || due, 400, 'DUE_REQUIRED', 'Informe o prazo da tarefa.');
    const who = body.assigneeId !== undefined && a.type === 'task' ? (await assignee(ctx, body.assigneeId)) || ctx.user.id : cur.assignee_user_id;
    await sql`update crm_activities set subject = ${subject}, body = ${text}, due_at = ${due}, assignee_user_id = ${who}, updated_at = now() where id = ${id}`;
    mud.push({ field: a.type + ': assunto', old: a.subject, new: subject }, { field: a.type + ': texto', old: a.body, new: text },
      { field: a.type + ': prazo', old: a.due_at ? new Date(a.due_at).toISOString() : null, new: due ? new Date(due).toISOString() : null },
      { field: a.type + ': responsável', old: a.assignee_user_id, new: who });
  }
  if (mud.length) { const cc = await currentCase(ctx.organization.id, a.taxpayer_id); await H.registrarMudancas(ctx, { orgId: ctx.organization.id, caseId: cc && cc.id, taxpayerId: a.taxpayer_id, kind: 'atividade' }, mud); }
  await audit('crm.activity.updated', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: a.taxpayer_id, metadata: { type: a.type } });
}

async function deleteActivity(ctx, id) {
  need(uuidOk(id), 404, 'NOT_FOUND', 'Atividade não encontrada.');
  const a = (await getSql()`delete from crm_activities where id = ${id} and organization_id = ${ctx.organization.id} returning taxpayer_id, type, subject`)[0];
  need(a, 404, 'NOT_FOUND', 'Atividade não encontrada.');
  await hist(ctx, a.taxpayer_id, 'atividade', a.type, a.subject, 'removida');
  await audit('crm.activity.deleted', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: a.taxpayer_id, metadata: { type: a.type } });
}

async function tasks(ctx, query = {}) {
  const todas = query.scope === 'all';
  const rows = await getSql()`
    select a.id, a.subject, a.body, a.due_at, a.done_at, a.taxpayer_id, t.legal_name, au.name as assignee_name
    from crm_activities a join taxpayers t on t.id = a.taxpayer_id left join users au on au.id = a.assignee_user_id
    where a.organization_id = ${ctx.organization.id} and a.type = 'task' and a.done_at is null
      and (${todas} or a.assignee_user_id = ${ctx.user.id || null})
    order by a.due_at asc nulls last limit 200`;
  return { tarefas: rows.map((r) => ({ id: r.id, subject: r.subject, body: r.body, dueAt: r.due_at, taxpayerId: r.taxpayer_id, legalName: r.legal_name, assignee: r.assignee_name })) };
}

// ------------------------------------------------------------------ CNPJ público e agente
// Nova consulta (Receita + Apollo) sob demanda; respeita o teto diário de créditos do Apollo.
async function enriquecerAgora(ctx, id) {
  const t = await taxpayer(ctx, id);
  const c = await currentCase(ctx.organization.id, t.id);
  const r = await require('../enriquecimento').enriquecer(ctx, t.id, c && c.id, { forcar: true });
  await audit('crm.enriquecer', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: t.id });
  return { receita: Boolean(r.consultado), apollo: r.apollo || { ativo: false }, cliente: (await client(ctx, id)).cliente };
}

async function refreshCnpj(ctx, id, opts = {}) {
  const t = await taxpayer(ctx, id);
  const pub = await diag.consultarCnpj(t.cnpj, opts.fetchImpl);
  need(pub, 404, 'CNPJ_NOT_FOUND', 'CNPJ não encontrado na base pública.');
  await getSql()`update taxpayers set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{cnpj_publico}', ${JSON.stringify(pub)}::jsonb), updated_at = now() where id = ${t.id}`;
  await audit('crm.cnpj.refreshed', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: t.id });
  return { publico: pub, sugestaoPerfil: diag.sugerirPerfil(pub) };
}

async function runAgent(ctx, id, body = {}, opts = {}) {
  need(!ctx.user.legacy, 403, 'LEGACY_SESSION', 'Entre com seu e-mail para usar o agente.');
  need(agente.configurado(), 503, 'AGENT_NOT_CONFIGURED', 'Agente de IA ainda não configurado (LLM_API_KEY).');
  const d = await client(ctx, id);
  const c = d.cliente;
  const dados = {
    nome: c.legalName, cnpj: c.cnpj, regime: c.taxRegime, perfil: c.perfil, publico: c.publico,
    fase: c.caso ? c.caso.stage : 'a_apresentar', proximoPasso: c.caso && c.caso.nextStep, valorMotor: c.caso ? c.caso.estimatedValue : null,
    diagnostico: d.diagnostico, contatos: d.contatos, atividades: d.atividades.filter((a) => a.type !== 'agent')
  };
  const pergunta = txt(body.pergunta, 1000);
  const r = pergunta ? await agente.perguntar(dados, pergunta, opts) : await agente.analisar(dados, opts);
  const caso = await currentCase(ctx.organization.id, c.id);
  const meta = { modelo: r.modelo, uso: r.uso || null, ...(r.analise ? { analise: r.analise } : { pergunta }) };
  const row = (await getSql()`insert into crm_activities (organization_id, taxpayer_id, case_id, type, subject, body, done_at, meta, created_by)
                              values (${ctx.organization.id}, ${c.id}, ${caso ? caso.id : null}, 'agent', ${pergunta ? `Pergunta: ${pergunta.slice(0, 200)}` : 'Análise do agente'},
                                      ${r.texto}, now(), ${JSON.stringify(meta)}::jsonb, ${ctx.user.id}) returning id`)[0];
  await audit('crm.agent.ran', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: c.id, metadata: { modelo: r.modelo, tipo: pergunta ? 'pergunta' : 'analise' } });
  return { id: row.id, texto: r.texto, analise: r.analise || null };
}


// ------------------------------------------------------------------ relatório executivo (PDF)
const mes = (d) => { const x = new Date(d); return isNaN(x) ? String(d).slice(0, 7) : `${String(x.getUTCMonth() + 1).padStart(2, '0')}/${x.getUTCFullYear()}`; };
// Classificações editáveis pelo responsável antes do PDF do cliente. Cada alteração fica auditada.
const ROTULOS = ['provavel', 'possivel', 'remoto'];
const ROTULO_DE_SEGURANCA = { verde: 'provavel', amarelo: 'possivel', vermelho: 'remoto' };
function listaTeses(d) {
  return d.diagnostico.flatMap((g) => g.teses.map((t) => ({ id: t.id, nome: t.nome, grupo: g.id, valor: t.valor != null ? Number(t.valor) : null, padrao: ROTULO_DE_SEGURANCA[t.seguranca] || null })))
    .filter((t) => t.padrao);
}
function rotulosValidos(entrada, lista) {
  if (entrada == null) return {};
  const { HttpError } = require('../authz');
  if (typeof entrada !== 'object' || Array.isArray(entrada)) throw new HttpError(400, 'ROTULOS_INVALIDOS', 'Classificações em formato inválido.');
  const conhecidas = new Set(lista.map((t) => t.id));
  const out = {};
  for (const [teseId, rotulo] of Object.entries(entrada)) {
    if (!conhecidas.has(teseId)) throw new HttpError(400, 'TESE_DESCONHECIDA', 'Tese não aplicável a este diagnóstico: ' + teseId);
    if (!ROTULOS.includes(rotulo)) throw new HttpError(400, 'ROTULO_INVALIDO', 'Classificação inválida para ' + teseId + '.');
    out[teseId] = rotulo;
  }
  return out;
}
async function reportTeses(ctx, id) {
  const d = await client(ctx, id);
  return { rotulos: ROTULOS, teses: listaTeses(d).map((t) => ({ id: t.id, nome: t.nome, grupo: t.grupo, valor: t.valor, rotuloPadrao: t.padrao })) };
}

async function report(ctx, id, query = {}, body = null) {
  const d = await client(ctx, id);
  const grupo = ['fiscal', 'prev'].includes(query.grupo) ? query.grupo : null;
  let grupos = d.diagnostico.filter((g) => !grupo || g.id === grupo);
  const caso = d.cliente.caso;
  // Valores estimados e teses aprovadas vêm da última autorização do caso (link de aprovação do cliente).
  const aut = caso ? await require('./client-authorizations').ultima(ctx.organization.id, caso.id) : null;
  const aprovadas = String(query.aprovadas || '') === '1';
  if (aprovadas && !(aut && aut.accepted_at)) throw new (require('../authz').HttpError)(409, 'NOT_APPROVED', 'O cliente ainda não aprovou as teses deste caso.');
  if (aut) {
    const porId = new Map(aut.snapshot.theses.map((t) => [t.id, t]));
    const sel = new Set(aut.selected_theses || []);
    grupos = grupos.map((g) => ({ ...g, teses: g.teses
      .filter((t) => !aprovadas || sel.has(t.id))
      .map((t) => { const a = porId.get(t.id); return a && a.value != null ? { ...t, valor: Number(a.value) } : t; }) }));
  }
  const link = body && require('./client-authorizations').linkValido(body.link) ? body.link : null;
  let motor = [];
  if (caso && (!grupo || grupo === 'fiscal')) {
    const rows = await getSql()`select a.result_summary, a.review_status, a.period_start, a.period_end from tax_analyses a join tax_cases c on c.id = a.tax_case_id
                                where a.tax_case_id = ${caso.id} and c.organization_id = ${ctx.organization.id}
                                  and a.result_summary->>'batch_id' = c.metadata->>'last_batch_id' and a.status <> 'not_applicable'`;
    motor = rows.flatMap((r) => { const s = json(r.result_summary); const base = [{
      teseId: s.tese_id, nome: s.nome, esfera: s.esfera || 'federal', natureza: s.natureza, noPrazo: s.natureza === 'potencial' ? Number(s.total || 0) / 100 : Number(s.no_prazo || 0) / 100, total: Number(s.total || 0) / 100, revisao: r.review_status,
      composicao: s.composicao || null,
      evidenciaDocumental: Number(s.itens_com_valor || 0) > 0 && Number(s.arquivos || 0) > 0,
      periodo: r.period_start ? `${mes(r.period_start)} a ${mes(r.period_end)}` : null }];
      const ds = s.composicao_tecnica && Array.isArray(s.composicao_tecnica.detalhes) ? s.composicao_tecnica.detalhes : [];
      return base.concat(ds.map((d) => ({ nome: `EFD ICMS/IPI — ${d.competencia || d.arquivo}`, esfera: 'estadual', natureza: 'potencial', noPrazo: Number(d.credito || 0) + Number(d.saldoCredorATransportar || 0), total: Number(d.credito || 0) + Number(d.saldoCredorATransportar || 0), revisao: r.review_status, periodo: d.competencia || null, detalhe: d })));
    }).filter((m) => m.natureza === 'credito' || m.natureza === 'potencial' || m.natureza === 'risco').sort((a, b) => b.noPrazo - a.noPrazo);
  }
  const ultima = d.atividades.find((a) => a.type === 'agent' && a.meta && a.meta.analise);
  const versao = query.versao === 'tecnica' ? 'tecnica' : 'cliente';
  // Regra: nenhuma tese aplicável é omitida do cliente. Só muda a classificação, e só quando o responsável edita.
  const lista = listaTeses(d);
  const rotulos = versao === 'cliente' ? rotulosValidos(body && body.rotulos, lista) : {};
  const alteracoes = lista.filter((t) => rotulos[t.id] && rotulos[t.id] !== t.padrao).map((t) => ({ teseId: t.id, nome: t.nome, de: t.padrao, para: rotulos[t.id] }));
  // Cruzamentos entre documentos (escopo fiscal): fontes por requisição; sem elas, a seção mostra 'sem fonte' com o motivo.
  const cruzamentos = !grupo || grupo === 'fiscal' ? cruzamentosPainel.cruzamentosDoCliente({ cliente: d.cliente, fontes: fontesDaRequisicao(query.fontes) }) : null;
  const pdf = await relatorio.gerar({ cliente: d.cliente, grupos, motor, agente: ultima ? ultima.meta.analise : null, situacaoFiscal: d.cliente.situacaoFiscal, versao, aprovadas: aprovadas ? { por: aut.representative_name, em: aut.accepted_at } : null, linkAprovacao: link, rotulosCliente: rotulos, cruzamentos });
  await audit('crm.report.exported', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: id, metadata: { grupo: grupo || 'todos', versao, aprovadas, comLink: !!link, alteracoesClassificacao: alteracoes.length } });
  if (alteracoes.length) await audit('crm.report.labels_changed', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: id, metadata: { versao, alteracoes } });
  const slug = d.cliente.legalName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return { pdf, nome: `Diagnostico-${versao === 'tecnica' ? 'Tecnico-Interno' : aprovadas ? 'Teses-Aprovadas' : 'Preliminar'}-${slug}${grupo ? '-' + (grupo === 'prev' ? 'Previdenciario' : 'Fiscal') : ''}.pdf` };
}


// Grupo de análise: agrupamento feito pelo levantamento (não é declaração legal de grupo econômico).
// Guardado em taxpayers.metadata.grupo_analise.
const GRUPO_MAX = 120;

async function definirGrupoAnalise(ctx, id, nome) {
  const t = await taxpayer(ctx, id);
  const sql = getSql();
  const limpo = String(nome == null ? '' : nome).trim().slice(0, GRUPO_MAX);
  if (limpo) {
    await sql`update taxpayers set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{grupo_analise}', to_jsonb(${limpo}::text)), updated_at = now() where id = ${t.id} and organization_id = ${ctx.organization.id}`;
  } else {
    await sql`update taxpayers set metadata = coalesce(metadata, '{}'::jsonb) - 'grupo_analise', updated_at = now() where id = ${t.id} and organization_id = ${ctx.organization.id}`;
  }
  await audit('crm.grupo_analise.updated', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: t.id });
  return { id: t.id, grupoAnalise: limpo || null };
}

// Empresas do grupo com a situação do CNPJ. Raiz (8 dígitos) diferente da maioria do grupo é sinalizada para conferência.
async function grupoAnalise(ctx, nome) {
  const { situacao } = require('../cnpj');
  const rows = await getSql()`select id, legal_name, cnpj_normalized, metadata from taxpayers
    where organization_id = ${ctx.organization.id} and metadata->>'grupo_analise' = ${String(nome || '').trim().slice(0, GRUPO_MAX)}
    order by legal_name`;
  // Situação cadastral da Receita já consultada (BrasilAPI, guardada em cnpj_publico). Sem nova chamada aqui.
  const empresas = rows.map((r) => {
    const pub = json(r.metadata).cnpj_publico || null;
    const receita = pub ? { situacao: pub.situacao || null, consultadoEm: pub.consultadoEm || null } : null;
    const ativa = !!receita && /^ativa$/i.test(String(receita.situacao || '').trim());
    return { id: r.id, legalName: r.legal_name, cnpj: r.cnpj_normalized, situacao: situacao(r.cnpj_normalized),
      receita, cadastroNaReceitaOk: ativa, receitaAlerta: !receita ? 'CNPJ ainda não consultado na Receita' : (ativa ? null : `situação na Receita: ${receita.situacao || 'não informada'}`) };
  });
  const contagem = {};
  empresas.filter((e) => e.situacao.status === 'ok').forEach((e) => { const raiz = e.cnpj.slice(0, 8); contagem[raiz] = (contagem[raiz] || 0) + 1; });
  const maioria = Object.keys(contagem).sort((a, b) => contagem[b] - contagem[a])[0];
  empresas.forEach((e) => { e.divergenteDoGrupo = !!(maioria && e.situacao.status === 'ok' && e.cnpj.slice(0, 8) !== maioria); });
  const emEspera = empresas.filter((e) => e.situacao.status !== 'ok').length;
  return { nome: String(nome || '').trim(), empresas, emEspera, divergentes: empresas.filter((e) => e.divergenteDoGrupo).length };
}

// Fontes dos cruzamentos vêm por requisição (`fontes`, JSON com os lidos já normalizados de cada documento).
// Não há persistência por cliente ainda: sem `fontes`, cada cruzamento sai como 'sem_fonte' com o motivo.
function fontesDaRequisicao(raw) {
  if (raw == null || raw === '') return {};
  let f = raw;
  if (typeof raw === 'string') {
    try { f = JSON.parse(raw); } catch { throw new HttpError(400, 'FONTES_INVALIDAS', 'fontes deve ser JSON válido.'); }
  }
  if (!f || typeof f !== 'object' || Array.isArray(f)) throw new HttpError(400, 'FONTES_INVALIDAS', 'fontes deve ser um objeto JSON.');
  return f;
}

async function cruzamentos(ctx, id, query = {}) {
  const d = await client(ctx, id);
  const fontes = fontesDaRequisicao(query.fontes);
  return { ...cruzamentosPainel.cruzamentosDoCliente({ cliente: d.cliente, fontes }), fontesInformadas: cruzamentosPainel.fontesRecebidas(fontes) };
}

module.exports = { definirGrupoAnalise, grupoAnalise, cruzamentos, enriquecerAgora, report, reportTeses, pipeline, client, members, createContact, updateContact, deleteContact, createActivity, updateActivity, deleteActivity, tasks, refreshCnpj, runAgent, TYPES };
