const crypto = require('node:crypto');
const { getSql } = require('../db');
const { audit } = require('../audit');
const { HttpError } = require('../authz');
const Diag = require('./diagnosticos');
const DociFontes = require('../doci-fontes');
const Dossier = require('../dossier');

// Empresas (taxpayers), casos e análises por organização (PRD P1-1/P1-4, Tech Spec §13).
// Regra central (RB-09): nenhum valor entra como "aprovado" sem revisão humana.

const STAGES = ['a_apresentar', 'apresentado', 'aguardando_autorizacao', 'contrato', 'perdido'];
const CASE_STATUS = ['draft', 'under_review', 'qualified', 'in_progress', 'completed', 'archived'];
const NATUREZA_STATUS = { credito: 'recoverable_pending_approval', potencial: 'potential_to_validate', risco: 'risk_to_regularize' };

const digits = (s) => String(s || '').replace(/\D/g, '');
function cnpjValido(c) {
  c = digits(c);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const dv = (base) => {
    let soma = 0; let peso = base.length - 7;
    for (let i = 0; i < base.length; i++) { soma += Number(base[i]) * peso--; if (peso < 2) peso = 9; }
    const r = soma % 11; return r < 2 ? 0 : 11 - r;
  };
  const d1 = dv(c.slice(0, 12)); const d2 = dv(c.slice(0, 12) + d1);
  return c.endsWith(`${d1}${d2}`);
}
function validarTaxId(value, type = 'CNPJ') {
  const normalized = digits(value);
  const kind = String(type).toUpperCase().slice(0, 20);
  return { type: kind, value: normalized, valid: kind === 'CNPJ' ? cnpjValido(normalized) : normalized.length > 0 };
}
const cents = (v) => { const n = Math.round(Number(v) || 0); return Number.isFinite(n) ? n : 0; };
const sumPC = (o) => cents(o && o.pis) + cents(o && o.cofins);
function monthStart(c) { return /^\d{4}-\d{2}$/.test(String(c || '')) ? `${c}-01` : null; }
function monthEnd(c) {
  if (!/^\d{4}-\d{2}$/.test(String(c || ''))) return null;
  const [y, m] = c.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
const uuidOk = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));

function need(cond, status, code, message) { if (!cond) throw new HttpError(status, code, message); }

// ------------------------------------------------------------------ empresas
const PERFIL_IDS = require('../../teses-regras.js').PERFIL.map((p) => p.id);

async function listTaxpayers(ctx, query = {}) {
  const sql = getSql();
  const q = String(query.q || '').trim().toLowerCase();
  const qd = digits(q);
  const rows = await sql`
    select t.id, t.legal_name, t.cnpj_normalized as cnpj, coalesce(t.tax_id, t.cnpj_normalized) as tax_id, t.tax_id_type, t.tax_regime, t.status, t.updated_at, t.metadata->'perfil' as perfil,
           c.id as case_id, c.title as case_title, c.commercial_stage, c.status as case_status, c.estimated_value, c.updated_at as case_updated_at,
           (select count(*)::int from tax_cases x where x.taxpayer_id = t.id) as cases
    from taxpayers t
    left join lateral (select * from tax_cases c where c.taxpayer_id = t.id and c.organization_id = t.organization_id
                       order by (c.status = 'archived'), c.updated_at desc limit 1) c on true
    where t.organization_id = ${ctx.organization.id} and t.status <> 'archived'
      and (${q} = '' or lower(t.legal_name) like ${'%' + q + '%'} or (${qd} <> '' and t.cnpj_normalized like ${'%' + qd + '%'}))
    order by lower(t.legal_name)`;
  return rows.map((r) => ({
    id: r.id, legalName: r.legal_name, cnpj: r.cnpj, taxId: r.tax_id, taxIdType: r.tax_id_type || 'CNPJ', taxRegime: r.tax_regime, status: r.status, updatedAt: r.updated_at, cases: r.cases,
    perfil: (r.perfil && typeof r.perfil === 'object') ? r.perfil : (typeof r.perfil === 'string' ? JSON.parse(r.perfil) : {}),
    currentCase: r.case_id ? { id: r.case_id, title: r.case_title, stage: r.commercial_stage, status: r.case_status, estimatedValue: r.estimated_value == null ? null : Number(r.estimated_value), updatedAt: r.case_updated_at } : null
  }));
}

async function findOrCreateTaxpayer(ctx, { cnpj, legalName, taxRegime }) {
  const sql = getSql();
  const c = digits(cnpj);
  need(cnpjValido(c), 400, 'INVALID_CNPJ', 'CNPJ inválido.');
  const existing = (await sql`select id, legal_name from taxpayers where organization_id = ${ctx.organization.id} and cnpj_normalized = ${c}`)[0];
  if (existing) return { id: existing.id, created: false };
  const name = String(legalName || '').trim().slice(0, 240) || `Contribuinte ${c}`;
  const row = (await sql`insert into taxpayers (organization_id, legal_name, cnpj, cnpj_normalized, tax_id, tax_id_type, tax_regime)
                          values (${ctx.organization.id}, ${name}, ${c}, ${c}, ${c}, 'CNPJ', ${taxRegime ? String(taxRegime).slice(0, 50) : null}) returning id`)[0];
  await audit('taxpayer.created', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: row.id });
  return { id: row.id, created: true };
}

async function createTaxpayer(ctx, body) {
  const sql = getSql();
  const c = digits(body.cnpj);
  need(String(body.legalName || '').trim(), 400, 'INVALID_NAME', 'Informe a razão social.');
  need(cnpjValido(c), 400, 'INVALID_CNPJ', 'CNPJ inválido.');
  const dup = (await sql`select id from taxpayers where organization_id = ${ctx.organization.id} and cnpj_normalized = ${c}`)[0];
  need(!dup, 409, 'DUPLICATE_CNPJ', 'Já existe uma empresa com este CNPJ.');
  const t = await findOrCreateTaxpayer(ctx, { cnpj: c, legalName: body.legalName, taxRegime: body.taxRegime });
  if (body.grupo) await updateTaxpayer(ctx, t.id, { grupo: body.grupo });
  const caseId = await openCase(ctx, t.id, body.legalName, body.stage);
  return { id: t.id, caseId };
}

async function getTaxpayer(ctx, id) {
  const sql = getSql();
  need(uuidOk(id), 404, 'NOT_FOUND', 'Empresa não encontrada.');
  const t = (await sql`select id, legal_name, cnpj_normalized as cnpj, coalesce(tax_id, cnpj_normalized) as tax_id, tax_id_type, tax_regime, status, metadata, created_at, updated_at
                        from taxpayers where id = ${id} and organization_id = ${ctx.organization.id}`)[0];
  need(t, 404, 'NOT_FOUND', 'Empresa não encontrada.');
  const cases = await sql`select id, title, status, commercial_stage, estimated_value, metadata, created_at, updated_at from tax_cases
                          where taxpayer_id = ${id} and organization_id = ${ctx.organization.id} order by updated_at desc`;
  const analyses = await sql`
    select a.id, a.tax_case_id, a.status, a.review_status, a.period_start, a.period_end, a.engine_version, a.result_summary, a.assumptions,
           a.calculated_at, a.reviewed_at, r.rule_key, u.name as created_by_name, rv.name as reviewed_by_name
    from tax_analyses a
    join tax_rule_versions r on r.id = a.tax_rule_version_id
    left join users u on u.id = a.created_by
    left join users rv on rv.id = a.reviewed_by
    join tax_cases c on c.id = a.tax_case_id
    where a.taxpayer_id = ${id} and c.organization_id = ${ctx.organization.id}
    order by a.calculated_at desc nulls last, a.created_at desc`;
  const stageEvents = await sql`select event_type, metadata, created_at from audit_events
                                where organization_id = ${ctx.organization.id} and entity_type = 'tax_case' and event_type in ('case.created','case.stage_changed')
                                  and entity_id in (select id from tax_cases where taxpayer_id = ${id}) order by created_at desc limit 50`;
  const findings = await sql`select f.analysis_id, f.source_line, f.document_ref, f.item_ref, f.cst_pis, f.cst_cofins, f.cfop, f.amount_pis, f.amount_cofins, f.classification, f.formula, f.data
    from tax_findings f join tax_analyses a on a.id = f.analysis_id
    where a.taxpayer_id = ${id} order by f.created_at, f.id limit 20000`;
  const findingsByAnalysis = new Map();
  findings.forEach((f) => {
    const linhas = findingsByAnalysis.get(f.analysis_id) || [];
    const formula = f.formula || {}; const data = f.data || {};
    linhas.push({ registroOrigem: formula.registro_origem || '', campoOrigem: formula.campo_origem || '', linhaOrigem: f.source_line,
      vinculoDocumental: f.document_ref, itemRef: f.item_ref, cstPis: f.cst_pis, cstCofins: f.cst_cofins, cfop: f.cfop,
      pisCentavos: Math.round(Number(f.amount_pis || 0) * 100), cofinsCentavos: Math.round(Number(f.amount_cofins || 0) * 100),
      nominalCentavos: Number(formula.nominal_centavos || 0), selicCentavos: Number(formula.selic_centavos || 0), atualizadoCentavos: Number(formula.atualizado_centavos || 0),
      competencia: data.competencia || '', origem: data.origem || '', declaradoCentavos: data.declarado_centavos == null ? null : Number(data.declarado_centavos),
      divergenciaDeclaradaCentavos: data.divergencia_declarada_centavos == null ? null : Number(data.divergencia_declarada_centavos), perDcomp: data.per_dcomp || null,
      usoAnterior: data.uso_anterior === true, sourceHash: data.source_hash || null, chaveDuplicidade: data.chave_duplicidade || '', duplicidade: data.duplicidade === true, classificacao: f.classification });
    findingsByAnalysis.set(f.analysis_id, linhas);
  });
  return {
    taxpayer: { id: t.id, legalName: t.legal_name, cnpj: t.cnpj, taxId: t.tax_id, taxIdType: t.tax_id_type || 'CNPJ', taxRegime: t.tax_regime, grupo: (t.metadata && t.metadata.grupo) || null, status: t.status, createdAt: t.created_at, updatedAt: t.updated_at },
    cases: cases.map((c) => ({ id: c.id, title: c.title, status: c.status, stage: c.commercial_stage, estimatedValue: c.estimated_value == null ? null : Number(c.estimated_value), metadata: c.metadata, createdAt: c.created_at, updatedAt: c.updated_at })),
    analyses: analyses.map((a) => ({
      id: a.id, caseId: a.tax_case_id, ruleKey: a.rule_key, status: a.status, reviewStatus: a.review_status,
      periodStart: a.period_start, periodEnd: a.period_end, engineVersion: a.engine_version, summary: a.result_summary, assumptions: a.assumptions,
      calculatedAt: a.calculated_at, createdBy: a.created_by_name, reviewedBy: a.reviewed_by_name, reviewedAt: a.reviewed_at,
      findings: findingsByAnalysis.get(a.id) || []
    })),
    history: stageEvents
  };
}

// Grupo econômico (ex.: prefeitura + fundos, câmara, autarquias). Guardado em metadata.grupo; CNPJ dos membros é opcional.
function grupoEconomico(g) {
  if (g == null || typeof g !== 'object' || Array.isArray(g)) return null;
  const membros = (Array.isArray(g.membros) ? g.membros : []).slice(0, 40).map((m) => {
    const c = digits(m && m.cnpj);
    return { nome: String((m && m.nome) || '').trim().slice(0, 200), cnpj: c && cnpjValido(c) ? c : '', papel: String((m && m.papel) || '').trim().slice(0, 60) };
  }).filter((m) => m.nome || m.cnpj);
  const nome = String(g.nome || '').trim().slice(0, 200);
  return membros.length || nome ? { nome, membros } : null;
}

async function updateTaxpayer(ctx, id, body) {
  const sql = getSql();
  need(uuidOk(id), 404, 'NOT_FOUND', 'Empresa não encontrada.');
  const t = (await sql`select id from taxpayers where id = ${id} and organization_id = ${ctx.organization.id}`)[0];
  need(t, 404, 'NOT_FOUND', 'Empresa não encontrada.');
  const name = body.legalName != null ? String(body.legalName).trim().slice(0, 240) : null;
  need(name !== '', 400, 'INVALID_NAME', 'Informe a razão social.');
  if (body.cnpj != null) {
    const novo = require('../cnpj').digitos(body.cnpj);
    need(require('../cnpj').situacao(novo).status === 'ok', 400, 'INVALID_CNPJ', 'CNPJ incompleto ou inválido: confira os 14 dígitos.');
    const outro = (await sql`select id from taxpayers where organization_id = ${ctx.organization.id} and cnpj_normalized = ${novo} and id <> ${id}`)[0];
    need(!outro, 409, 'CNPJ_DUPLICADO', 'Já existe uma empresa com este CNPJ nesta organização.');
    await sql`update taxpayers set cnpj = ${novo}, cnpj_normalized = ${novo}, tax_id = ${novo}, updated_at = now() where id = ${id} and organization_id = ${ctx.organization.id}`;
  }
  const regime = body.taxRegime != null ? String(body.taxRegime).trim().slice(0, 50) || null : undefined;
  await sql`update taxpayers set legal_name = coalesce(${name}, legal_name),
            tax_regime = case when ${regime === undefined} then tax_regime else ${regime === undefined ? null : regime} end,
            updated_at = now() where id = ${id}`;
  if (body.grupo !== undefined) {
    const grupo = grupoEconomico(body.grupo);
    if (grupo) await sql`update taxpayers set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{grupo}', ${JSON.stringify(grupo)}::jsonb), updated_at = now() where id = ${id}`;
    else await sql`update taxpayers set metadata = coalesce(metadata, '{}'::jsonb) - 'grupo', updated_at = now() where id = ${id}`;
  }
  if (body.perfil != null) {
    need(typeof body.perfil === 'object' && !Array.isArray(body.perfil), 400, 'INVALID_PROFILE', 'Perfil inválido.');
    const perfil = {};
    PERFIL_IDS.forEach((k) => { const v = body.perfil[k]; if (v === true || v === false) perfil[k] = v; });
    await sql`update taxpayers set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{perfil}', ${JSON.stringify(perfil)}::jsonb), updated_at = now() where id = ${id}`;
  }
  await audit('taxpayer.updated', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: id });
}

// ------------------------------------------------------------------ casos
async function openCase(ctx, taxpayerId, legalName, stage) {
  const sql = getSql();
  const current = (await sql`select id from tax_cases where taxpayer_id = ${taxpayerId} and organization_id = ${ctx.organization.id}
                             and status not in ('completed','archived') order by updated_at desc limit 1`)[0];
  if (current) return current.id;
  const st = STAGES.includes(stage) ? stage : 'a_apresentar';
  const row = (await sql`insert into tax_cases (organization_id, owner_user_id, title, status, commercial_stage, taxpayer_id, metadata)
                         values (${ctx.organization.id}, ${ctx.user.id}, ${`Diagnóstico — ${String(legalName || '').slice(0, 200)}`}, 'draft', ${st}, ${taxpayerId}, '{}'::jsonb)
                         returning id`)[0];
  await audit('case.created', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'tax_case', entityId: row.id, metadata: { stage: st } });
  await require('./history').registrarMudancas(ctx, { orgId: ctx.organization.id, caseId: row.id, taxpayerId, kind: 'edicao' }, [{ field: 'card', old: null, new: 'criado' }]);
  return row.id;
}

async function listCases(ctx, query = {}) {
  const sql = getSql();
  const stage = STAGES.includes(query.stage) ? query.stage : '';
  const taxpayerId = uuidOk(query.taxpayer_id) ? query.taxpayer_id : null;
  const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 200);
  const offset = Math.max(Number(query.offset) || 0, 0);
  const rows = await sql`
    select c.id, c.title, c.status, c.commercial_stage, c.estimated_value, c.updated_at, t.id as taxpayer_id, t.legal_name, t.cnpj_normalized as cnpj
    from tax_cases c left join taxpayers t on t.id = c.taxpayer_id
    where c.organization_id = ${ctx.organization.id}
      and (${stage} = '' or c.commercial_stage = ${stage})
      and (${taxpayerId}::uuid is null or c.taxpayer_id = ${taxpayerId}::uuid)
    order by c.updated_at desc, c.id
    limit ${limit} offset ${offset}`;
  return { limit, offset, cases: rows.map((r) => ({ id: r.id, title: r.title, status: r.status, stage: r.commercial_stage, estimatedValue: r.estimated_value == null ? null : Number(r.estimated_value), updatedAt: r.updated_at, taxpayer: r.taxpayer_id ? { id: r.taxpayer_id, legalName: r.legal_name, cnpj: r.cnpj } : null })) };
}

async function createCase(ctx, body) {
  const sql = getSql();
  need(uuidOk(body.taxpayerId), 400, 'INVALID_TAXPAYER', 'Informe a empresa.');
  const t = (await sql`select id, legal_name from taxpayers where id = ${body.taxpayerId} and organization_id = ${ctx.organization.id}`)[0];
  need(t, 404, 'NOT_FOUND', 'Empresa não encontrada.');
  const title = String(body.title || '').trim().slice(0, 240) || `Diagnóstico PIS/Cofins — ${t.legal_name}`;
  const st = STAGES.includes(body.stage) ? body.stage : 'a_apresentar';
  const row = (await sql`insert into tax_cases (organization_id, owner_user_id, title, status, commercial_stage, taxpayer_id)
                         values (${ctx.organization.id}, ${ctx.user.id}, ${title}, 'draft', ${st}, ${t.id}) returning id`)[0];
  await audit('case.created', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'tax_case', entityId: row.id, metadata: { stage: st } });
  await require('./history').registrarMudancas(ctx, { orgId: ctx.organization.id, caseId: row.id, taxpayerId: t.id, kind: 'edicao' }, [{ field: 'card', old: null, new: 'criado' }]);
  return { id: row.id };
}

async function updateCase(ctx, id, body) {
  const sql = getSql();
  need(uuidOk(id), 404, 'NOT_FOUND', 'Caso não encontrado.');
  const c = (await sql`select id, taxpayer_id, title, commercial_stage, status, next_step, expected_close_date, owner_user_id, metadata->'comissao' as comissao from tax_cases where id = ${id} and organization_id = ${ctx.organization.id}`)[0];
  need(c, 404, 'NOT_FOUND', 'Caso não encontrado.');
  need(c.status !== 'archived' || ctx.master, 409, 'ARCHIVED', 'Este card foi excluído pela equipe Argus Prime.');
  // Depois do contrato, o caso em execução é conduzido só pela plataforma (Argus Prime).
  if (ctx.organization.kind !== 'plataforma' && !ctx.master) need(!(await require('./execucao').emExecucao(id)), 409, 'EM_EXECUCAO', 'Caso em execução pela Argus Prime: alterações só pela equipe Argus.');
  const stage = body.stage != null ? String(body.stage) : null;
  const status = body.status != null ? String(body.status) : null;
  const title = body.title != null ? String(body.title).trim().slice(0, 240) : null;
  need(!stage || STAGES.includes(stage), 400, 'INVALID_STAGE', 'Fase inválida.');
  need(!status || CASE_STATUS.includes(status), 400, 'INVALID_STATUS', 'Situação inválida.');
  need(title !== '', 400, 'INVALID_TITLE', 'Informe o título.');
  // CRM: próximo passo e previsão de fechamento (string vazia limpa o campo).
  const hasNext = body.nextStep !== undefined; const nextStep = hasNext ? (String(body.nextStep || '').trim().slice(0, 240) || null) : null;
  const hasClose = body.expectedCloseDate !== undefined;
  const close = hasClose && body.expectedCloseDate ? String(body.expectedCloseDate) : null;
  need(!close || /^\d{4}-\d{2}-\d{2}$/.test(close), 400, 'INVALID_DATE', 'Data inválida.');
  // Dono do card (membro ativo da organização do card).
  const hasOwner = body.ownerUserId !== undefined; let ownerId = null;
  if (hasOwner && body.ownerUserId) {
    need(uuidOk(body.ownerUserId), 400, 'INVALID_ASSIGNEE', 'Responsável inválido.');
    need((await sql`select 1 from organization_members where organization_id = ${ctx.organization.id} and user_id = ${body.ownerUserId} and status = 'active'`)[0], 400, 'INVALID_ASSIGNEE', 'Responsável não é membro ativo.');
    ownerId = body.ownerUserId;
  }
  // Comissão do parceiro (fase de contrato): guarda base e % de honorários; o % de comissão vem do contrato do parceiro.
  let comissao = null;
  if (body.comissao && typeof body.comissao === 'object') {
    const n = (v) => { const x = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? Math.round(x * 100) / 100 : NaN; };
    const base = body.comissao.base === '' || body.comissao.base == null ? null : n(body.comissao.base);
    const hon = n(body.comissao.honorariosPct);
    need(base === null || (base >= 0 && base < 1e13), 400, 'INVALID_VALUE', 'Base de cálculo inválida.');
    need(hon >= 0 && hon <= 100, 400, 'INVALID_VALUE', 'Honorários devem ficar entre 0% e 100%.');
    comissao = { base, honorariosPct: hon, atualizadoEm: new Date().toISOString(), por: ctx.user.name };
  }
  await sql`update tax_cases set commercial_stage = coalesce(${stage}, commercial_stage), status = coalesce(${status}, status),
            title = coalesce(${title}, title),
            owner_user_id = case when ${hasOwner} then ${ownerId}::uuid else owner_user_id end,
            next_step = case when ${hasNext} then ${nextStep} else next_step end,
            expected_close_date = case when ${hasClose} then ${close}::date else expected_close_date end,
            metadata = case when ${comissao !== null} then coalesce(metadata, '{}'::jsonb) || jsonb_build_object('comissao', ${JSON.stringify(comissao)}::jsonb) else metadata end,
            updated_at = now() where id = ${id}`;
  if (comissao) await audit('case.commission_saved', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'tax_case', entityId: id, metadata: { honorarios_pct: comissao.honorariosPct } });
  if (stage && stage !== c.commercial_stage) {
    await audit('case.stage_changed', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'tax_case', entityId: id, metadata: { from: c.commercial_stage, to: stage, by: ctx.user.name, via_argus: Boolean(ctx.viaArgus) } });
  }
  // Histórico: só o que realmente mudou.
  const H = require('./history'); const hc = { orgId: ctx.organization.id, caseId: id, taxpayerId: c.taxpayer_id };
  const dia = (v) => (v ? new Date(v).toISOString().slice(0, 10) : null);
  await H.registrarMudancas(ctx, { ...hc, kind: 'fase' }, [{ field: 'fase', old: c.commercial_stage, new: stage || c.commercial_stage }]);
  const antes = (c.comissao && typeof c.comissao === 'object') ? c.comissao : {};
  await H.registrarMudancas(ctx, { ...hc, kind: 'edicao' }, [
    { field: 'situação', old: c.status, new: status || c.status },
    { field: 'título', old: c.title, new: title != null ? title : c.title },
    { field: 'próximo passo', old: c.next_step, new: hasNext ? nextStep : c.next_step },
    { field: 'previsão de fechamento', old: dia(c.expected_close_date), new: hasClose ? close : dia(c.expected_close_date) },
    { field: 'responsável', old: c.owner_user_id, new: hasOwner ? ownerId : c.owner_user_id },
    { field: 'base da comissão', old: antes.base, new: comissao ? comissao.base : antes.base },
    { field: 'honorários (%)', old: antes.honorariosPct, new: comissao ? comissao.honorariosPct : antes.honorariosPct }
  ]);
  if (status && status !== c.status) await audit('case.status_changed', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'tax_case', entityId: id, metadata: { from: c.status, to: status } });
}

// Exclusão lógica: só a equipe Argus. O card sai do funil e dos totais, e pode ser restaurado.
async function archiveCase(ctx, id, motivo) {
  need(ctx.master, 403, 'FORBIDDEN', 'Somente a equipe Argus Prime pode excluir cards.');
  need(uuidOk(id), 404, 'NOT_FOUND', 'Caso não encontrado.');
  const why = String(motivo || '').trim().slice(0, 500);
  need(why, 400, 'REASON_REQUIRED', 'Informe o motivo da exclusão.');
  const sql = getSql();
  const c = (await sql`select id, taxpayer_id, status from tax_cases where id = ${id} and organization_id = ${ctx.organization.id}`)[0];
  need(c, 404, 'NOT_FOUND', 'Caso não encontrado.');
  need(c.status !== 'archived', 409, 'ALREADY_ARCHIVED', 'O card já está excluído.');
  const meta = { status_anterior: c.status, por: ctx.user.name, em: new Date().toISOString(), motivo: why };
  await sql`update tax_cases set status = 'archived', metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('arquivado', ${JSON.stringify(meta)}::jsonb), updated_at = now() where id = ${id}`;
  await audit('case.archived', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'tax_case', entityId: id, metadata: { motivo: why, via_argus: true } });
  await require('./history').registrarMudancas(ctx, { orgId: ctx.organization.id, caseId: id, taxpayerId: c.taxpayer_id, kind: 'exclusao' }, [{ field: 'card', old: 'ativo', new: 'excluído: ' + why }]);
  return { ok: true };
}

async function restoreCase(ctx, id) {
  need(ctx.master, 403, 'FORBIDDEN', 'Somente a equipe Argus Prime pode restaurar cards.');
  need(uuidOk(id), 404, 'NOT_FOUND', 'Caso não encontrado.');
  const sql = getSql();
  const c = (await sql`select id, taxpayer_id, status, metadata->'arquivado'->>'status_anterior' as anterior from tax_cases where id = ${id} and organization_id = ${ctx.organization.id}`)[0];
  need(c, 404, 'NOT_FOUND', 'Caso não encontrado.');
  need(c.status === 'archived', 409, 'NOT_ARCHIVED', 'O card não está excluído.');
  const volta = CASE_STATUS.includes(c.anterior) && c.anterior !== 'archived' ? c.anterior : 'under_review';
  await sql`update tax_cases set status = ${volta}, metadata = coalesce(metadata, '{}'::jsonb) - 'arquivado', updated_at = now() where id = ${id}`;
  await audit('case.restored', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'tax_case', entityId: id, metadata: { via_argus: true } });
  await require('./history').registrarMudancas(ctx, { orgId: ctx.organization.id, caseId: id, taxpayerId: c.taxpayer_id, kind: 'restauracao' }, [{ field: 'card', old: 'excluído', new: 'restaurado' }]);
  return { ok: true };
}

// ------------------------------------------------------------------ análises (resultado do motor no navegador)
async function ruleVersion(ruleKey, version, tese) {
  const sql = getSql();
  await sql`insert into tax_rule_versions (rule_key, version, status, source_refs, definition)
            values (${ruleKey}, ${version}, 'draft', '[]'::jsonb, ${JSON.stringify({ source: 'browser_engine', name: tese.nome, natureza: tese.natureza })}::jsonb)
            on conflict (rule_key, version) do nothing`;
  return (await sql`select id from tax_rule_versions where rule_key = ${ruleKey} and version = ${version}`)[0].id;
}

async function saveAnalyses(ctx, body) {
  need(!ctx.user.legacy, 403, 'LEGACY_SESSION', 'Entre com seu e-mail para salvar diagnósticos (o login antigo não grava autoria).');
  const sql = getSql();
  const tp = body.taxpayer || {};
  const taxpayer = await findOrCreateTaxpayer(ctx, { cnpj: tp.cnpj, legalName: tp.legalName, taxRegime: tp.taxRegime });
  // CNPJ em espera (incompleto ou inválido no cadastro) não gera documentos; as demais empresas seguem.
  const cadastro = (await sql`select cnpj_normalized from taxpayers where id = ${taxpayer.id}`)[0];
  need(require('../cnpj').situacao(cadastro && cadastro.cnpj_normalized).status === 'ok', 409, 'CNPJ_EM_ESPERA',
    'Este CNPJ está em espera (incompleto ou inválido). Corrija o cadastro antes de gerar documentos desta empresa.');
  let caseId = body.caseId;
  if (caseId) {
    need(uuidOk(caseId), 404, 'NOT_FOUND', 'Caso não encontrado.');
    const c = (await sql`select id from tax_cases where id = ${caseId} and organization_id = ${ctx.organization.id} and taxpayer_id = ${taxpayer.id}`)[0];
    need(c, 404, 'NOT_FOUND', 'Caso não encontrado.');
  } else {
    caseId = await openCase(ctx, taxpayer.id, tp.legalName);
  }
  const pStart = monthStart(body.periodStart); const pEnd = monthEnd(body.periodEnd || body.periodStart);
  need(pStart && pEnd, 400, 'INVALID_PERIOD', 'Período inválido.');
  const version = String(body.engineVersion || '0').slice(0, 40);
  const tipo = body.tipo === 'previdenciario' ? 'previdenciario' : 'pis_cofins';
  const teses = (Array.isArray(body.teses) ? body.teses : []).filter((t) => t && NATUREZA_STATUS[t.natureza] && t.id !== 'efd-tecnico-total').slice(0, 30);
  const escrituracaoIcms = body.technicalSummary && typeof body.technicalSummary === 'object' ? body.technicalSummary : null;
  const memoriaHash = crypto.createHash('sha256').update(JSON.stringify({ teses, escrituracaoIcms })).digest('hex');
  // sem teses = diagnóstico gerado sem oportunidades (registrado com valor zero)
  // Mesmo resultado já registrado como vigente (mesmos valores, período e motor): não cria versão nova.
  let preTotal = 0; let preNoPrazo = 0;
  for (const t of teses) {
    if (t.natureza !== 'risco') preTotal += Math.max(0, tipo === 'previdenciario' || Number.isSafeInteger(t.valorCentavos) ? cents(t.valorCentavos) : sumPC(t.total));
    if (t.natureza === 'credito') preNoPrazo += tipo === 'previdenciario' || Number.isSafeInteger(t.valorNoPrazoCentavos) ? cents(t.valorNoPrazoCentavos) : sumPC(t.totalNoPrazo);
  }
  const igual = (await sql`select d.code, d.versao, d.tax_case_id from diagnostics d
    where d.taxpayer_id = ${taxpayer.id} and d.organization_id = ${ctx.organization.id} and d.tipo = ${tipo} and d.status = 'vigente'
      and d.valor_total = ${(preTotal / 100).toFixed(2)} and d.valor_no_prazo = ${(preNoPrazo / 100).toFixed(2)}
      and d.periodo_ini = ${pStart} and d.periodo_fim = ${pEnd} and d.engine_version = ${version} and (d.resumo->>'teses')::int = ${teses.length}
      and coalesce(d.resumo->>'memoriaHash', '') = ${memoriaHash}`)[0];
  if (igual) {
    const casoVigente = igual.tax_case_id || caseId;
    await Diag.somarVigentes(ctx, taxpayer.id, casoVigente);
    return { taxpayerId: taxpayer.id, caseId: casoVigente, diagnosticCode: igual.code, versao: igual.versao, tipo, repetido: true, pendencias: [], analyses: [] };
  }
  const batch = crypto.randomUUID();
  const ids = [];
  let potencialTotal = 0;
  let creditoNoPrazo = 0; let creditoTotal = 0;
  for (const t of teses) {
    // previdenciário: o motor eSocial envia centavos em valorCentavos/valorNoPrazoCentavos
    const total = tipo === 'previdenciario' || Number.isSafeInteger(t.valorCentavos) ? cents(t.valorCentavos) : sumPC(t.total);
    const noPrazo = tipo === 'previdenciario' || Number.isSafeInteger(t.valorNoPrazoCentavos) ? cents(t.valorNoPrazoCentavos) : sumPC(t.totalNoPrazo);
    if (t.natureza !== 'risco') potencialTotal += Math.max(0, total);
    let status = total === 0 && noPrazo === 0 ? 'not_applicable' : NATUREZA_STATUS[t.natureza];
    if (t.natureza === 'credito') { creditoNoPrazo += noPrazo; creditoTotal += total; }
    const summary = {
      batch_id: batch, tese_id: String(t.id).slice(0, 40), nome: String(t.nome || t.curto || '').slice(0, 200), natureza: t.natureza, unidade: 'centavos',
      esfera: 'federal',
      tipo, pis: cents(t.total && t.total.pis), cofins: cents(t.total && t.total.cofins), total,
      pis_no_prazo: cents(t.totalNoPrazo && t.totalNoPrazo.pis), cofins_no_prazo: cents(t.totalNoPrazo && t.totalNoPrazo.cofins), no_prazo: noPrazo,
      itens_com_valor: cents(t.itens), arquivos: Math.max(0, Math.min(10000, Number(body.files) || 0))
    };
    const selicAplicada = t.selicAplicada === true || t.origemDado === 'motor_selic_estimativa' || (Array.isArray(t.memoria) && t.memoria.some((l) => l && Number.isSafeInteger(l.atualizado) && l.atualizado > l.pis + l.cofins)) || (Number.isSafeInteger(t.valorCentavos) && t.valorCentavos > sumPC(t.total));
    if (t.origemDado === 'ecd_saldo') summary.composicao = {
      origem: String(t.origem || '').slice(0, 255), conta: String(t.conta || '').slice(0, 160), codigoConta: String(t.codigoConta || '').slice(0, 40),
      contaPai: String(t.contaPai || '').slice(0, 160), codigoContaPai: String(t.codigoContaPai || '').slice(0, 40), periodoInicio: String(t.periodoInicio || '').slice(0, 10),
      periodoFim: String(t.periodoFim || '').slice(0, 10), competencia: String(t.competencia || '').slice(0, 7), saldoInicialCentavos: cents(t.saldoInicialCentavos),
      debitosCentavos: cents(t.debitosCentavos), creditosCentavos: cents(t.creditosCentavos), naturezaValor: 'saldo_contabil_historico', selicAplicada: false, total_centavos: total
    };
    else if (selicAplicada) summary.composicao = { naturezaValor: 'motor_atualizado', selicAplicada: true, principal_centavos: sumPC(t.total), selic_centavos: total - sumPC(t.total), total_centavos: total };
    const doci = t.doci && typeof t.doci === 'object' ? t.doci : null;
    if (doci) {
      const controle = DociFontes.avaliar({ esfera: tipo, regimePeriodo: doci.regimePeriodo, competencia: doci.competencia, tese: summary.nome, ipi: doci.ipi === true, fontes: doci.fontes });
      summary.doci = { regimePeriodo: DociFontes.regime(doci.regimePeriodo), competencia: String(doci.competencia || ''), fontesObrigatorias: controle.fontesObrigatorias, fontesAusentes: controle.fontesAusentes || [], classificacao: controle.classificacao, motivo: controle.motivo || null };
      if (controle.classificacao !== 'elegivel_para_execucao' && status === 'recoverable_pending_approval') status = 'potential_to_validate';
    }
    if (Array.isArray(t.memoria)) {
      summary.memoria = t.memoria.filter((l) => l && /^\d{4}-(0[1-9]|1[0-2])$/.test(l.competencia) &&
        typeof l.origem === 'string' && l.origem.trim() && Number.isSafeInteger(l.pis) && Number.isSafeInteger(l.cofins) &&
        Number.isSafeInteger(l.pis + l.cofins)).slice(0, 600).map((l) => {
        const nominal = l.pis + l.cofins;
        const atualizado = Number.isSafeInteger(l.atualizado) && Number.isSafeInteger(l.atualizado - nominal) ? l.atualizado : null;
        return { competencia: l.competencia, origem: l.origem.slice(0, 255), pis: l.pis, cofins: l.cofins, nominal,
          selic: atualizado === null ? null : atualizado - nominal, atualizado };
      });
    }
    const assumptions = [
      t.origemDado === 'ecd_saldo' ? `ECD ${String(t.periodoFim || '').slice(0, 4)}: saldo de abertura de R$ ${(cents(t.saldoInicialCentavos) / 100).toFixed(2)} na conta ${String(t.codigoConta || '')} (${String(t.conta || '')}), subordinada a ${String(t.codigoContaPai || '')} (${String(t.contaPai || '')}); débitos no exercício: R$ ${(cents(t.debitosCentavos) / 100).toFixed(2)}; créditos: R$ ${(cents(t.creditosCentavos) / 100).toFixed(2)}; saldo final: R$ ${(total / 100).toFixed(2)}. A conta classifica o valor como “Simples Nacional a Recuperar”, mas a ECD disponível não detalha as competências, produtos/NCM ou operações que formaram o saldo.` : tipo === 'previdenciario' ? 'Resultado do motor no navegador sobre os eventos eSocial informados; XML não armazenado.' : 'Resultado do motor no navegador sobre a EFD-Contribuições informada; SPED não armazenado.',
      t.natureza === 'credito' ? 'Valor pendente de revisão e aprovação humana; não é crédito reconhecido.' : t.natureza === 'potencial' ? 'Potencial a validar (essencialidade/relevância e prova documental).' : 'Risco a regularizar antes de qualquer pedido.',
      t.origemDado === 'ecd_saldo' ? 'Sem atualização pela Selic; valor histórico conforme a ECD.' : selicAplicada ? 'Atualização estimada pela Selic sobre valores dos motores; datas de recolhimento precisam de confirmação.' : 'Sem correção pela Selic.'
    ];
    const ruleId = await ruleVersion(`${tipo}.${summary.tese_id}`, version, t);
    const row = (await sql`insert into tax_analyses (tax_case_id, taxpayer_id, tax_rule_version_id, period_start, period_end, engine_version, status, review_status,
                                                      result_summary, assumptions, calculated_at, created_by)
                           values (${caseId}, ${taxpayer.id}, ${ruleId}, ${pStart}, ${pEnd}, ${version}, ${status}, 'pending',
                                   ${JSON.stringify(summary)}::jsonb, ${JSON.stringify(assumptions)}::jsonb, now(), ${ctx.user.id}) returning id`)[0];
    const linhas = Array.isArray(t.linhas) ? t.linhas : [];
    need(linhas.length <= 20000, 400, 'TOO_MANY_DOCI_LINES', 'O DOCI excede 20.000 linhas; envie o lote em partes sem omitir linhas.');
    const normalizadas = linhas.map((linha) => Dossier.linha(linha, { teseId: summary.tese_id, analysisId: row.id }));
    const ocorrencias = new Map(); normalizadas.forEach((linha) => ocorrencias.set(linha.chaveDuplicidade, (ocorrencias.get(linha.chaveDuplicidade) || 0) + 1));
    for (const linha of normalizadas) {
      const duplicidade = ocorrencias.get(linha.chaveDuplicidade) > 1;
      await sql`insert into tax_findings (analysis_id, source_line, document_ref, item_ref, cst_pis, cst_cofins, cfop, amount_pis, amount_cofins, classification, reason, formula, data)
        values (${row.id}, ${linha.linhaOrigem}, ${linha.vinculoDocumental.slice(0, 120)}, ${linha.vinculoDocumental.split('#').pop().slice(0, 120)},
          ${linha.cstPis || null}, ${linha.cstCofins || null}, ${linha.cfop || null}, ${(linha.pisCentavos / 100).toFixed(2)}, ${(linha.cofinsCentavos / 100).toFixed(2)},
          ${status}, ${summary.nome || 'Linha DOCI'}, ${JSON.stringify({ registro_origem: linha.registroOrigem, campo_origem: linha.campoOrigem, nominal_centavos: linha.nominalCentavos, selic_centavos: linha.selicCentavos, atualizado_centavos: linha.atualizadoCentavos })}::jsonb,
          ${JSON.stringify({ competencia: linha.competencia, origem: linha.origem, source_hash: linha.sourceHash, declarado_centavos: linha.declaradoCentavos, divergencia_declarada_centavos: linha.divergenciaDeclaradaCentavos, per_dcomp: linha.perDcomp, uso_anterior: linha.usoAnterior, chave_duplicidade: linha.chaveDuplicidade, duplicidade })}::jsonb)`;
    }
    ids.push(row.id);
  }
  const dx = await Diag.registrar(ctx, { taxpayerId: taxpayer.id, caseId, tipo, valorTotal: (potencialTotal / 100).toFixed(2), valorNoPrazo: (creditoNoPrazo / 100).toFixed(2),
    periodoIni: pStart, periodoFim: pEnd, engineVersion: version, batchId: batch, resumo: { teses: teses.length, arquivos: Math.max(0, Number(body.files) || 0), memoriaHash, escrituracaoIcms } });
  await sql`update tax_cases set status = case when status = 'draft' then 'under_review' else status end,
            metadata = metadata || ${JSON.stringify({ last_batch_id: batch, potential_total_cents: potencialTotal })}::jsonb,
            updated_at = now() where id = ${caseId}`;
  await require('./history').registrarMudancas(ctx, { orgId: ctx.organization.id, caseId, taxpayerId: taxpayer.id, kind: 'diagnostico' }, [{ field: 'diagnóstico', old: null, new: `${dx.code} v${dx.versao} (${tipo})` }]);
  await Diag.somarVigentes(ctx, taxpayer.id, caseId);
  const crm = await Diag.alimentarCrm(ctx, dx, taxpayer.id, caseId, { corpo: `Período ${body.periodStart} a ${body.periodEnd || body.periodStart}; ${teses.length} teses.`, contato: body.contato });
  await audit('tax.analysis.created', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'tax_case', entityId: caseId, metadata: { batch_id: batch, analyses: ids.length, engine_version: version } });
  return { taxpayerId: taxpayer.id, caseId, batchId: batch, analyses: ids, diagnosticCode: dx.code, versao: dx.versao, tipo, pendencias: crm.pendencias };
}

async function review(ctx, id, body) {
  need(!ctx.user.legacy, 403, 'LEGACY_SESSION', 'Entre com seu e-mail para registrar revisões.');
  const sql = getSql();
  need(uuidOk(id), 404, 'NOT_FOUND', 'Análise não encontrada.');
  const a = (await sql`select a.id, a.status, a.review_status, a.tax_case_id, a.taxpayer_id, a.result_summary from tax_analyses a join tax_cases c on c.id = a.tax_case_id
                       where a.id = ${id} and c.organization_id = ${ctx.organization.id}`)[0];
  need(a, 404, 'NOT_FOUND', 'Análise não encontrada.');
  const decision = String(body.decision || '');
  need(['approve', 'reject', 'return'].includes(decision), 400, 'INVALID_DECISION', 'Decisão inválida.');
  const note = String(body.note || '').trim().slice(0, 2000);
  need(decision === 'approve' || note, 400, 'NOTE_REQUIRED', 'Explique o motivo da rejeição ou devolução.');
  let prova = null;
  if (decision === 'approve') {
    const resumo = a.result_summary || {};
    need(resumo.tese_id !== 'efd-tecnico-total' && resumo.no_prazo > 0 &&
      ['recoverable_pending_approval', 'recoverable_approved', 'potential_to_validate'].includes(a.status),
    409, 'NO_APPROVABLE_OPPORTUNITY', 'Selecione uma oportunidade apurada com valor positivo. Escrituração isolada e riscos ficam no dossiê.');
    const e = body.prova || {};
    const texto = (v) => typeof v === 'string' ? v.trim().slice(0, 1600) : '';
    const arquivos = Array.isArray(e.arquivos) ? [...new Set(e.arquivos)] : [];
    prova = { arquivos, fundamento: texto(e.fundamento), memoria: texto(e.memoria), conciliacao: texto(e.conciliacao) };
    need(arquivos.length > 0 && arquivos.length <= 20 && arquivos.every((id) => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id)) &&
      prova.fundamento && prova.memoria && prova.conciliacao,
    400, 'DOSSIER_EVIDENCE_REQUIRED', 'Indique os documentos, a regra aplicável, a memória e a conferência de uso anterior ou sobreposição.');
    const store = require('../document-store').createStore(process.env.REVERSA_DOCUMENT_ROOT);
    const originais = await Promise.all(arquivos.map((id) => store.status(ctx.organization.id, a.taxpayer_id, id)));
    need(originais.every((d) => d.complete), 400, 'DOSSIER_DOCUMENT_NOT_FOUND', 'Preserve os documentos de origem no dossiê deste cliente antes de aprovar.');
    if (resumo.doci) {
      const fontes = originais.map((d) => DociFontes.fonteDocumento({ ...(d.identification || {}), name: (d.names || [])[0] })).filter(Boolean);
      const controle = DociFontes.avaliar({
        esfera: resumo.tipo, regimePeriodo: resumo.doci.regimePeriodo, competencia: resumo.doci.competencia,
        tese: resumo.nome, fontes
      });
      need(controle.classificacao === 'elegivel_para_execucao', 409, 'DOCI_SOURCES_REQUIRED',
        'Os originais selecionados não cobrem todas as fontes legalmente devidas para o regime e a competência.');
      resumo.doci = { ...resumo.doci, fontesComprovadas: fontes, fontesAusentes: [], classificacao: controle.classificacao };
    }
  }
  const reviewStatus = { approve: 'approved', reject: 'rejected', return: 'in_review' }[decision];
  let status = a.status;
  if (prova) status = 'recoverable_approved';
  if (decision !== 'approve' && a.status === 'recoverable_approved') status = 'recoverable_pending_approval';
  await sql`update tax_analyses set review_status = ${reviewStatus}, status = ${status}, reviewed_by = ${ctx.user.id}, reviewed_at = now(),
      result_summary = ${JSON.stringify({ ...a.result_summary, prova_depuracao: prova })}::jsonb, updated_at = now() where id = ${id}`;
  await sql`insert into tax_review_events (analysis_id, actor_user_id, from_status, to_status, decision, metadata)
            values (${id}, ${ctx.user.id}, ${a.status}, ${status}, ${note || null}, ${JSON.stringify({ decision, review_status: reviewStatus, prova })}::jsonb)`;
  await audit('tax.analysis.reviewed', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'tax_analysis', entityId: id, metadata: { decision } });
  return { status, reviewStatus };
}

// ------------------------------------------------------------------ dashboard
async function dashboard(ctx) {
  const sql = getSql();
  const rows = await sql`
    select c.id as case_id, c.commercial_stage, c.status as case_status, c.updated_at, c.metadata, t.id as taxpayer_id, t.legal_name, t.cnpj_normalized as cnpj,
           a.status, a.review_status, a.result_summary
    from tax_cases c
    left join taxpayers t on t.id = c.taxpayer_id
    left join tax_analyses a on a.tax_case_id = c.id and a.result_summary->>'batch_id' = c.metadata->>'last_batch_id'
    where c.organization_id = ${ctx.organization.id} and c.status <> 'archived'`;
  const total = { cases: 0, withAnalysis: 0, pendingApproval: 0, approved: 0, potential: 0, risk: 0, identified: 0, totalPotential: 0, compensationMonthly: 0, compensationMonths: null, compensationBalance12m: 0 };
  const stages = Object.fromEntries(STAGES.map((s) => [s, { id: s, cases: 0, value: 0 }]));
  const theses = {};
  const cases = {};
  for (const r of rows) {
    if (!cases[r.case_id]) {
      const meta = r.metadata && typeof r.metadata === 'object' ? r.metadata : {};
      cases[r.case_id] = { id: r.case_id, stage: r.commercial_stage, taxpayer: r.taxpayer_id ? { id: r.taxpayer_id, legalName: r.legal_name, cnpj: r.cnpj } : null, updatedAt: r.updated_at, pendingApproval: 0, approved: 0, potential: 0, risk: 0, hasAnalysis: false, compensationMonthly: Number(meta.tax_paid_monthly_cents || 0) || 0 };
    }
    const c = cases[r.case_id];
    if (!r.result_summary) continue;
    c.hasAnalysis = true;
    const s = r.result_summary; const v = Number(s.no_prazo || 0); const vt = Number(s.total || 0);
    if (s.tese_id === 'efd-tecnico-total') continue;
    const aprovadoComProva = r.status === 'recoverable_approved' && Boolean(s.prova_depuracao);
    if (aprovadoComProva) c.approved += v;
    else if (r.status === 'recoverable_pending_approval' || r.status === 'recoverable_approved') c.pendingApproval += v;
    else if (r.status === 'potential_to_validate') c.potential += v;
    else if (r.status === 'risk_to_regularize') c.risk += vt;
    if (r.status !== 'not_applicable') {
      const k = s.tese_id;
      if (!theses[k]) theses[k] = { id: k, name: s.nome, nature: s.natureza, value: 0, approved: 0, cases: 0 };
      const val = s.natureza === 'risco' ? vt : v;
      theses[k].value += val; theses[k].cases += 1;
      if (aprovadoComProva) theses[k].approved += val;
    }
  }
  const list = Object.values(cases);
  for (const c of list) {
    total.cases += 1; if (c.hasAnalysis) total.withAnalysis += 1;
    total.pendingApproval += c.pendingApproval; total.approved += c.approved; total.potential += c.potential; total.risk += c.risk;
    const st = stages[c.stage] || stages.a_apresentar; st.cases += 1; st.value += c.pendingApproval + c.approved;
  }
  total.identified = total.pendingApproval + total.approved;
  total.totalPotential = total.identified + total.potential;
  for (const c of list) {
    const estoque = c.approved;
    total.compensationMonthly += c.compensationMonthly;
    total.compensationBalance12m += Math.max(estoque - c.compensationMonthly * 12, 0);
    if (c.compensationMonthly > 0) {
      const meses = Math.ceil(estoque / c.compensationMonthly);
      total.compensationMonths = total.compensationMonths == null ? meses : Math.max(total.compensationMonths, meses);
    }
    c.compensationMonths = c.compensationMonthly > 0 ? Math.ceil(estoque / c.compensationMonthly) : null;
    c.compensationBalance12m = Math.max(estoque - c.compensationMonthly * 12, 0);
  }
  const order = ['credito', 'potencial', 'risco'];
  return {
    generatedAt: new Date().toISOString(), unit: 'centavos', total,
    stages: STAGES.map((s) => stages[s]),
    theses: Object.values(theses).sort((a, b) => (a.nature === b.nature ? b.value - a.value : order.indexOf(a.nature) - order.indexOf(b.nature))),
    cases: list.sort((a, b) => (b.pendingApproval + b.approved) - (a.pendingApproval + a.approved))
  };
}

// ── T003: PIS/COFINS monofásico não segregado no Simples Nacional ──────────────
// O motor-pgdas roda no navegador; o POST envia o resultado já consolidado.
// body: { taxpayerId, caseId, dados: [{competencia:'YYYY-MM', pisCofinsMono, pisMono, cofinsMono},...], files:N }
async function analisarPgdas(ctx, body = {}) {
  const sql = getSql();
  need(uuidOk(body.taxpayerId), 400, 'INVALID_TAXPAYER', 'taxpayerId inválido.');
  const taxpayer = (await sql`select id from taxpayers where id = ${body.taxpayerId} and organization_id = ${ctx.organization.id}`)[0];
  need(taxpayer, 404, 'NOT_FOUND', 'Contribuinte não encontrado.');
  const caseId = body.caseId || null;
  if (caseId) need(uuidOk(caseId), 400, 'INVALID_CASE', 'caseId inválido.');

  const dados = Array.isArray(body.dados) ? body.dados : [];
  need(dados.length > 0, 400, 'NO_DATA', 'Informe ao menos um período do PGDAS-D.');

  // Confronto com comprovantes (opcional): body.comprovantes = saída de MotorComprovantes.consolidar()
  const MC = require('../../motor-comprovantes.js');
  const comprovantes = Array.isArray(body.comprovantes) ? body.comprovantes : [];
  const confronto = comprovantes.length > 0 ? MC.confrontar(dados, comprovantes) : [];

  // Recorte operacional do DTI por competência; o prazo de restituição do DAS corre do pagamento.
  const hoje = new Date();
  const corte5anos = `${hoje.getFullYear() - 5}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;

  let totalCents = 0; let noPrazoCents = 0;
  let periodoIni = null; let periodoFim = null;

  for (const d of dados) {
    const comp = String(d.competencia || '');
    if (!/^\d{4}-\d{2}$/.test(comp)) continue;
    // A competência limita o universo analisado; elegibilidade legal requer comprovante DAS e data de pagamento.
    const cf = confronto.find((c) => c.competencia === comp);
    const base = cf ? cf.recuperavel : (Number(d.pisCofinsMono) || 0);
    const val = Math.round(base * 100);
    if (val <= 0) continue;
    if (comp <= corte5anos) continue;
    totalCents += val;
    if (cf && cf.recuperavel > 0 && MC.noPrazo(cf.dataPagamento, hoje)) noPrazoCents += val;
    const pDate = comp + '-01';
    if (!periodoIni || pDate < periodoIni) periodoIni = pDate;
    const pDateFim = comp + '-28';
    if (!periodoFim || pDateFim > periodoFim) periodoFim = pDateFim;
  }

  need(totalCents > 0, 400, 'NO_MONO', 'Nenhum valor monofásico encontrado nos períodos informados.');

  const version = '1.0.0'; // motor-pgdas VERSAO
  const batch = crypto.randomUUID();
  const files = Math.max(0, Math.min(10000, Number(body.files) || dados.length));

  // Resumo de confronto para o diagnóstico
  const resumoConfronto = confronto.length > 0 ? {
    total: confronto.length,
    pago: confronto.filter((c) => c.status === 'pago').length,
    nao_pago: confronto.filter((c) => c.status === 'nao_pago').length,
    compensado: confronto.filter((c) => c.status === 'compensado' || c.status === 'parcialmente_compensado').length
  } : null;

  const dx = await Diag.registrar(ctx, {
    taxpayerId: taxpayer.id, caseId, tipo: 'pis_cofins',
    valorTotal: (totalCents / 100).toFixed(2),
    valorNoPrazo: (noPrazoCents / 100).toFixed(2),
    periodoIni, periodoFim, engineVersion: version, batchId: batch,
    resumo: { teses: 1, tese: 'T003', arquivos: files, corte5anos, competencias: dados.length, confronto: resumoConfronto }
  });

  if (caseId) {
    await Diag.somarVigentes(ctx, taxpayer.id, caseId);
    await require('./history').registrarMudancas(ctx,
      { orgId: ctx.organization.id, caseId, taxpayerId: taxpayer.id, kind: 'diagnostico' },
      [{ field: 'diagnóstico', old: null, new: `${dx.code} v${dx.versao} (pis_cofins/T003)` }]);
  }
  await audit('tax.pgdas.diagnostico', { organizationId: ctx.organization.id, actorUserId: ctx.user.id,
    entityType: 'taxpayer', entityId: taxpayer.id, metadata: { batch_id: batch, competencias: dados.length } });
  return { taxpayerId: taxpayer.id, caseId, batchId: batch, diagnosticCode: dx.code, versao: dx.versao, tipo: 'pis_cofins', confronto: confronto.length > 0 ? confronto : undefined };
}

module.exports = { findOrCreateTaxpayer, openCase, listTaxpayers, createTaxpayer, getTaxpayer, updateTaxpayer, listCases, createCase, updateCase, archiveCase, restoreCase, saveAnalyses, analisarPgdas, listDiagnostics: (ctx, id) => Diag.listar(ctx, id), review, dashboard, cnpjValido, validarTaxId, STAGES };
