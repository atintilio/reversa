const { getSql } = require('../db');
const { audit } = require('../audit');
const { HttpError } = require('../authz');

// Diagnósticos identificados (DX-AAAA-0001) e versionados por cliente e tipo; CRM alimentado automaticamente.
const TIPOS = ['pis_cofins', 'previdenciario', 'icms', 'completo'];
const ROTULO = { pis_cofins: 'PIS/COFINS', previdenciario: 'Previdenciário', icms: 'ICMS', completo: 'Completo' };
const reais = (c) => (Math.round(Number(c) || 0) / 100).toFixed(2);

// Projeção preliminar: nunca mistura competências de regimes diferentes.
function segmentarPeriodo(competencias, mudancas = []) {
  const cortes = (Array.isArray(mudancas) ? mudancas : []).map((m) => ({ inicio: String(m.inicio || m.data || '').slice(0, 7), regime: String(m.regime || 'não informado') })).filter((m) => /^\d{4}-\d{2}$/.test(m.inicio)).sort((a, b) => a.inicio.localeCompare(b.inicio));
  return (Array.isArray(competencias) ? competencias : []).map((c) => {
    const mes = String(c.competencia || c.periodo || '').slice(0, 7);
    const corte = cortes.filter((m) => m.inicio <= mes).pop();
    return { ...c, competencia: mes, regime: c.regime || (corte && corte.regime) || 'não informado', segmento: corte ? corte.inicio : 'sem-regime-confirmado' };
  });
}

function mesesEntre(a, b) {
  if (!/^\d{4}-\d{2}$/.test(String(a)) || !/^\d{4}-\d{2}$/.test(String(b))) return 0;
  const [ay, am] = a.split('-').map(Number); const [by, bm] = b.split('-').map(Number);
  return Math.max(0, (by - ay) * 12 + bm - am + 1);
}

function projetarAmostra(competencias, opts = {}) {
  const rows = segmentarPeriodo(competencias, opts.mudancasRegime);
  const fim = String(opts.periodoFim || rows.map((r) => r.competencia).sort().pop() || '').slice(0, 7);
  const janela = Math.min(60, Math.max(1, Number(opts.janelaMeses || 60)));
  const grupos = new Map();
  rows.forEach((r) => { const k = `${r.regime}|${r.segmento}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(r); });
  const segmentos = [...grupos.values()].map((amostra) => {
    const soma = amostra.reduce((s, r) => s + (Number(r.valor || r.potencial || 0) || 0), 0);
    const media = amostra.length ? soma / amostra.length : 0;
    const inicio = amostra.map((r) => r.competencia).sort()[0] || fim;
    const meses = Number(opts.mesesPorSegmento || Math.min(janela, mesesEntre(inicio, fim)) || amostra.length || 0);
    const cobertura = meses ? Math.min(1, amostra.length / meses) : 0;
    const confianca = cobertura >= 0.75 ? 'alta' : cobertura >= 0.4 ? 'média' : 'baixa';
    return { regime: amostra[0].regime, segmento: amostra[0].segmento, amostra: amostra.length, periodoInicio: inicio, periodoFim: fim, mesesProjetados: meses, cobertura, confianca, mediaMensal: media, potencialProjetado: media * meses,
      limitacoes: cobertura < 1 ? ['Amostra incompleta no segmento', 'Projeção depende da confirmação dos documentos restantes'] : [] };
  });
  return { segmentos, potencialProjetado: segmentos.reduce((s, x) => s + x.potencialProjetado, 0), limitacoes: segmentos.flatMap((x) => x.limitacoes) };
}

// Registra uma nova versão: a anterior do mesmo cliente e tipo passa a "substituido".
async function registrar(ctx, p) {
  const sql = getSql();
  if (!TIPOS.includes(p.tipo)) throw new HttpError(400, 'INVALID_TYPE', 'Tipo de diagnóstico inválido.');
  const prev = (await sql`select coalesce(max(versao), 0)::int as v from diagnostics where taxpayer_id = ${p.taxpayerId} and tipo = ${p.tipo}`)[0].v;
  const versao = prev + 1;
  await sql`update diagnostics set status = 'substituido' where taxpayer_id = ${p.taxpayerId} and tipo = ${p.tipo} and status = 'vigente'`;
  const seq = Number((await sql`select nextval('diagnostics_code_seq') as n`)[0].n);
  const code = `DX-${new Date().getUTCFullYear()}-${String(seq).padStart(4, '0')}`;
  const row = (await sql`insert into diagnostics (organization_id, taxpayer_id, tax_case_id, code, tipo, versao, status, valor_total, valor_no_prazo,
      periodo_ini, periodo_fim, engine_version, batch_id, resumo, created_by)
    values (${ctx.organization.id}, ${p.taxpayerId}, ${p.caseId || null}, ${code}, ${p.tipo}, ${versao}, 'vigente', ${p.valorTotal || 0}, ${p.valorNoPrazo || 0},
      ${p.periodoIni || null}, ${p.periodoFim || null}, ${p.engineVersion || null}, ${p.batchId || null}, ${JSON.stringify(p.resumo || {})}::jsonb, ${ctx.user.id})
    returning id`)[0];
  await audit('diagnostic.created', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'diagnostic', entityId: row.id, metadata: { code, tipo: p.tipo, versao, taxpayer_id: p.taxpayerId } });
  return { id: row.id, code, versao, tipo: p.tipo };
}

// Valor de referência do CRM = valores acionáveis administrativamente (valor no prazo: últimos 5 anos + 13º
// quando aplicável). Valores prescritos não compõem o DTI nem as etapas seguintes. ICMS permanece demonstrativo estadual separado.
async function somarVigentes(ctx, taxpayerId, caseId) {
  const sql = getSql();
  const s = (await sql`select coalesce(sum(valor_no_prazo), 0) as t from diagnostics where taxpayer_id = ${taxpayerId} and organization_id = ${ctx.organization.id} and status = 'vigente' and tipo in ('pis_cofins', 'previdenciario')`)[0].t;
  if (caseId) await sql`update tax_cases set estimated_value = ${Number(s).toFixed(2)}, updated_at = now() where id = ${caseId} and organization_id = ${ctx.organization.id}`;
  return Number(s);
}

// Responsável informado pelo parceiro: vira contato principal confirmado; se já existe, só completa campos vazios.
async function registrarContatoParceiro(ctx, taxpayerId, c) {
  const sql = getSql(); const org = ctx.organization.id;
  const t = (v, n) => { const x = String(v == null ? '' : v).trim().slice(0, n); return x || null; };
  const nome = t(c.nome, 160); const cargo = t(c.cargo, 120); const email = t(c.email, 240) ? String(c.email).trim().toLowerCase() : null; const tel = t(c.telefone, 40);
  if (!nome && !email && !tel) return null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return null;
  const lista = await sql`select id, name, role, email, phone, is_primary from crm_contacts where organization_id = ${org} and taxpayer_id = ${taxpayerId}`;
  const sug = (x) => /Sugerido \((Receita|Apollo)\)/.test(String(x.role || ''));
  const igual = lista.find((x) => !sug(x) && ((email && x.email && x.email.toLowerCase() === email) || (nome && x.name && x.name.toLowerCase() === nome.toLowerCase())));
  if (igual) {
    await sql`update crm_contacts set role = coalesce(role, ${cargo}), email = coalesce(email, ${email}), phone = coalesce(phone, ${tel}), updated_at = now() where id = ${igual.id}`;
    return igual.id;
  }
  const temPrincipal = lista.some((x) => x.is_primary && !sug(x));
  await sql`update crm_contacts set is_primary = false where organization_id = ${org} and taxpayer_id = ${taxpayerId} and is_primary and role like '%Sugerido (%'`;
  const row = (await sql`insert into crm_contacts (organization_id, taxpayer_id, name, role, email, phone, is_primary, created_by)
    values (${org}, ${taxpayerId}, ${nome || email || 'Responsável'}, ${cargo}, ${email}, ${tel}, ${!temPrincipal}, ${ctx.user.id}) returning id`)[0];
  await audit('crm.contact.created', { organizationId: org, actorUserId: ctx.user.id, entityType: 'taxpayer', entityId: taxpayerId, metadata: { origem: 'diagnostico', por: 'parceiro' } });
  return row.id;
}

// CRM automático: linha do tempo com o código e tarefa de pendência cadastral (sem duplicar).
async function alimentarCrm(ctx, d, taxpayerId, caseId, extra = {}) {
  const sql = getSql();
  const org = ctx.organization.id;
  await sql`insert into crm_activities (organization_id, taxpayer_id, case_id, type, subject, body, created_by, meta)
    values (${org}, ${taxpayerId}, ${caseId || null}, 'agent', ${`Diagnóstico ${d.code} (${ROTULO[d.tipo]}) v${d.versao} gerado`},
      ${extra.corpo || null}, ${ctx.user.id}, ${JSON.stringify({ diagnostico: d.code, tipo: d.tipo, versao: d.versao })}::jsonb)`;
  if (extra.contato) { try { await registrarContatoParceiro(ctx, taxpayerId, extra.contato); } catch (e) { /* contato opcional */ } }
  try { await require('../enriquecimento').enriquecer(ctx, taxpayerId, caseId); } catch (e) { /* enriquecimento nunca interrompe o diagnóstico */ }
  const contatos = (await sql`select email, phone, is_primary, role from crm_contacts where organization_id = ${org} and taxpayer_id = ${taxpayerId}`)
    .filter((c) => !/Sugerido \((Receita|Apollo)\)/.test(String(c.role || ''))); // contato sugerido ainda não conta como confirmado
  const prim = contatos.find((c) => c.is_primary) || contatos[0];
  const campos = [];
  if (!prim) campos.push('contato');
  else {
    if (!prim.email) campos.push('e-mail');
    if (!prim.phone) campos.push('telefone');
  }
  if (!campos.length) return { pendencias: [] };
  const aberta = (await sql`select id from crm_activities where organization_id = ${org} and taxpayer_id = ${taxpayerId} and type = 'task' and done_at is null
    and meta->>'pendencia' = 'true' limit 1`)[0];
  if (aberta) { await sql`update crm_activities set subject = ${`Completar cadastro: ${campos.join(', ')}`}, meta = ${JSON.stringify({ pendencia: true, campos })}::jsonb, updated_at = now() where id = ${aberta.id}`; return { pendencias: campos }; }
  const owner = caseId ? (await sql`select owner_user_id from tax_cases where id = ${caseId}`)[0] : null;
  await sql`insert into crm_activities (organization_id, taxpayer_id, case_id, type, subject, due_at, assignee_user_id, created_by, meta)
    values (${org}, ${taxpayerId}, ${caseId || null}, 'task', ${`Completar cadastro: ${campos.join(', ')}`}, now() + interval '3 days',
      ${(owner && owner.owner_user_id) || ctx.user.id}, ${ctx.user.id}, ${JSON.stringify({ pendencia: true, campos })}::jsonb)`;
  return { pendencias: campos };
}

async function listar(ctx, taxpayerId) {
  const rows = await getSql()`select id, code, tipo, versao, status, valor_total, valor_no_prazo, periodo_ini, periodo_fim, engine_version, created_at, batch_id, tax_case_id
    from diagnostics where organization_id = ${ctx.organization.id} and taxpayer_id = ${taxpayerId} order by created_at desc`;
  return { diagnostics: rows.map((r) => ({ id: r.id, code: r.code, tipo: r.tipo, versao: r.versao, status: r.status, valorTotal: Number(r.valor_total), valorNoPrazo: Number(r.valor_no_prazo), periodoIni: r.periodo_ini, periodoFim: r.periodo_fim, engineVersion: r.engine_version, createdAt: r.created_at, batchId: r.batch_id, caseId: r.tax_case_id })) };
}

module.exports = { registrar, somarVigentes, alimentarCrm, listar, TIPOS, ROTULO, reais, segmentarPeriodo, projetarAmostra, mesesEntre };
