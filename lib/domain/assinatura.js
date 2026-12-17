// Envio do contrato para assinatura eletrônica (SignuDoc) a partir do CRM.
// Fluxo: Apresentado → "Enviar para assinatura" → Aguardando autorização → (webhook envelope.completed) → Contrato.
const crypto = require('node:crypto');
const { getSql } = require('../db');
const { HttpError } = require('../authz');
const { audit } = require('../audit');
const SignuDoc = require('../signudoc');
const Contrato = require('../contrato');
const Regras = require('../../teses-regras');
const History = require('./history');

const uuidOk = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
function need(cond, status, code, message) { if (!cond) throw new HttpError(status, code, message); }
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '')) && String(v).length <= 200;
const PODE_ENVIAR = ['apresentado', 'aguardando_autorizacao'];
const ATIVOS = ['enviando', 'sent'];
const MAX_PDF = 700 * 1024; // o corpo JSON da API aceita até 1 MB; base64 ocupa ~4/3
// Posição do campo de assinatura na última página (frações a partir do canto superior esquerdo). [VALIDAR] com o modelo final do contrato.
const CAMPO = { x: 0.1, y0: 0.72, passo: 0.09, largura: 0.4, altura: 0.06 };

let clienteFn = () => SignuDoc.cliente();
function _setCliente(fn) { clienteFn = fn; }

async function caso(ctx, taxpayerId) {
  need(uuidOk(taxpayerId), 404, 'NOT_FOUND', 'Cliente não encontrado.');
  const c = (await getSql()`select c.id, c.commercial_stage, c.status, t.legal_name, t.cnpj_normalized as cnpj
    from tax_cases c join taxpayers t on t.id = c.taxpayer_id
    where c.taxpayer_id = ${taxpayerId} and c.organization_id = ${ctx.organization.id} and t.organization_id = ${ctx.organization.id}
    order by (c.status = 'archived'), c.updated_at desc limit 1`)[0];
  need(c, 404, 'NOT_FOUND', 'Cliente não encontrado.');
  return c;
}

const linha = (r) => r && ({ id: r.id, envelopeId: r.envelope_id, status: r.status, title: r.title, signers: r.signers, origem: r.origem,
  ultimoEvento: r.last_event, criadoEm: r.created_at, atualizadoEm: r.updated_at, concluidoEm: r.completed_at, temAssinado: !!r.tem_assinado });

async function situacao(ctx, taxpayerId) {
  const c = await caso(ctx, taxpayerId);
  const rows = await getSql()`select id, envelope_id, status, title, signers, origem, last_event, created_at, updated_at, completed_at, (signed_pdf is not null) as tem_assinado
    from contract_signatures where tax_case_id = ${c.id} and organization_id = ${ctx.organization.id} order by created_at desc limit 10`;
  return { configurado: SignuDoc.config().ok, fase: c.commercial_stage, podeEnviar: PODE_ENVIAR.includes(c.commercial_stage) && !rows.some((r) => ATIVOS.includes(r.status)),
    atual: linha(rows[0]), historico: rows.map(linha) };
}

function paginas(pdf) { const n = (pdf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) || []).length; return Math.max(1, n); }

async function pdfDoContrato(ctx, c, body) {
  if (body.pdfBase64) {
    const b = Buffer.from(String(body.pdfBase64), 'base64');
    need(b.length > 0 && b.length <= MAX_PDF && b.subarray(0, 5).toString('latin1') === '%PDF-', 400, 'INVALID_PDF', 'Anexe o contrato em PDF (até 700 KB).');
    return { pdf: b, origem: 'enviado' };
  }
  const a = await require('./client-authorizations').ultima(ctx.organization.id, c.id);
  need(a && a.snapshot, 409, 'CONTRACT_MISSING', 'Não há contrato gerado para este cliente. Anexe o PDF do contrato.');
  const ids = (a.selected_theses && a.selected_theses.length ? a.selected_theses : (a.snapshot.theses || []).map((t) => t.id)).filter((id) => Regras.TESES.some((t) => t.id === id));
  return { pdf: await Contrato.pdf(Contrato.montar(a.snapshot, ids), null), origem: 'gerado' };
}

async function enviar(ctx, taxpayerId, body = {}) {
  const c = await caso(ctx, taxpayerId);
  need(c.status !== 'archived', 409, 'CASE_ARCHIVED', 'Card excluído.');
  need(PODE_ENVIAR.includes(c.commercial_stage), 409, 'STAGE', 'O contrato é enviado depois da apresentação (fase Apresentado).');
  const signers = Array.isArray(body.signers) ? body.signers : [];
  need(signers.length >= 1 && signers.length <= 5 && signers.every((s) => s && String(s.name || '').trim().length >= 3 && String(s.name).length <= 120 && emailOk(s.email))
    && new Set(signers.map((s) => String(s.email).toLowerCase())).size === signers.length, 400, 'INVALID_SIGNERS', 'Informe nome e e-mail de cada signatário (até 5, sem repetir e-mail).');
  const dias = body.expiresInDays == null ? 15 : Number(body.expiresInDays);
  need(Number.isInteger(dias) && dias >= 1 && dias <= 90, 400, 'INVALID_EXPIRY', 'Prazo de 1 a 90 dias.');
  const sql = getSql();
  need(!(await sql`select 1 from contract_signatures where tax_case_id = ${c.id} and status in ('enviando', 'sent') limit 1`).length, 409, 'ALREADY_SENT', 'Já existe contrato aguardando assinatura. Cancele-o antes de enviar outro.');
  const { pdf, origem } = await pdfDoContrato(ctx, c, body);
  const sha = crypto.createHash('sha256').update(pdf).digest('hex');
  const title = ('Contrato de prestação de serviços tributários · ' + c.legal_name).slice(0, 240);
  const lista = signers.map((s, i) => ({ ref: 's' + (i + 1), name: String(s.name).trim(), email: String(s.email).trim().toLowerCase() }));
  const row = (await sql`insert into contract_signatures (organization_id, tax_case_id, title, signers, pdf_sha256, origem, created_by)
    values (${ctx.organization.id}, ${c.id}, ${title}, ${JSON.stringify(lista)}::jsonb, ${sha}, ${origem}, ${ctx.user.id}) returning id`)[0];
  const ult = paginas(pdf);
  const fields = lista.flatMap((s, i) => {
    const y = Math.min(CAMPO.y0 + i * CAMPO.passo, 0.9);
    return [{ signer: s.ref, type: 'signature', page: ult, x: CAMPO.x, y, width: CAMPO.largura, height: CAMPO.altura },
      { signer: s.ref, type: 'date', page: ult, x: CAMPO.x + CAMPO.largura + 0.05, y: y + 0.02, width: 0.2, height: 0.03 }];
  });
  let env;
  try {
    env = await clienteFn().criarEnvelope(pdf, { title, signers: lista.map((s) => ({ ...s, requireEmailCode: true })), fields,
      metadata: { reversa_assinatura: row.id, reversa_caso: c.id },
      send: { expiresInDays: dias, reminderIntervalDays: 3, permittedUseConfirmed: true, delivery: 'email' } }, row.id);
  } catch (e) {
    await sql`update contract_signatures set status = 'falhou', last_event = ${String(e.code || 'erro').slice(0, 40)}, updated_at = now() where id = ${row.id}`;
    throw new HttpError(e.status || 502, e.code || 'SIGNUDOC_ERROR', e.message);
  }
  const envId = String((env && (env.id || (env.envelope && env.envelope.id))) || '');
  need(envId, 502, 'SIGNUDOC_ERROR', 'O serviço de assinatura não devolveu o envelope.');
  await sql`update contract_signatures set envelope_id = ${envId}, status = 'sent', last_event = 'envelope.sent', updated_at = now() where id = ${row.id}`;
  await audit('contract.signature.sent', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'tax_case', entityId: c.id,
    metadata: { signature_id: row.id, envelope_id: envId, pdf_sha256: sha, origem, signers: lista.length } });
  if (c.commercial_stage === 'apresentado') {
    await sql`update tax_cases set commercial_stage = 'aguardando_autorizacao', updated_at = now() where id = ${c.id} and commercial_stage = 'apresentado'`;
    await History.registrarMudancas(ctx, { orgId: ctx.organization.id, caseId: c.id, taxpayerId: null, kind: 'fase' }, [{ field: 'fase', old: 'apresentado', new: 'aguardando_autorizacao' }]);
  }
  return situacao(ctx, taxpayerId);
}

async function ativo(ctx, taxpayerId) {
  const c = await caso(ctx, taxpayerId);
  const r = (await getSql()`select id, envelope_id from contract_signatures where tax_case_id = ${c.id} and organization_id = ${ctx.organization.id} and status = 'sent' order by created_at desc limit 1`)[0];
  need(r, 409, 'NO_ACTIVE', 'Não há contrato aguardando assinatura.');
  return { c, r };
}
async function lembrar(ctx, taxpayerId) {
  const { r } = await ativo(ctx, taxpayerId);
  try { await clienteFn().lembrar(r.envelope_id); } catch (e) { throw new HttpError(e.status || 502, e.code || 'SIGNUDOC_ERROR', e.message); }
  return { ok: true };
}
async function cancelar(ctx, taxpayerId, body = {}) {
  const motivo = String(body.motivo || '').trim();
  need(motivo.length >= 5 && motivo.length <= 500, 400, 'REASON_REQUIRED', 'Informe o motivo do cancelamento.');
  const { c, r } = await ativo(ctx, taxpayerId);
  try { await clienteFn().cancelar(r.envelope_id, motivo); } catch (e) { throw new HttpError(e.status || 502, e.code || 'SIGNUDOC_ERROR', e.message); }
  await getSql()`update contract_signatures set status = 'voided', last_event = 'envelope.voided', updated_at = now() where id = ${r.id}`;
  await audit('contract.signature.voided', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'tax_case', entityId: c.id, metadata: { signature_id: r.id, motivo } });
  return situacao(ctx, taxpayerId);
}
async function arquivo(ctx, taxpayerId, id, tipo) {
  const c = await caso(ctx, taxpayerId);
  need(uuidOk(id), 404, 'NOT_FOUND', 'Arquivo não encontrado.');
  const r = (await getSql()`select signed_pdf, certificate_pdf from contract_signatures where id = ${id} and tax_case_id = ${c.id} and organization_id = ${ctx.organization.id}`)[0];
  const b = r && (tipo === 'certificado' ? r.certificate_pdf : r.signed_pdf);
  need(b, 404, 'NOT_FOUND', 'Arquivo ainda não disponível.');
  return { nome: (tipo === 'certificado' ? 'Certificado-assinatura-' : 'Contrato-assinado-') + c.cnpj + '.pdf', pdf: Buffer.from(b) };
}

// Webhook público do SignuDoc: assinatura verificada, entrega repetida ignorada, estado só avança.
const FINAIS = { 'envelope.completed': 'completed', 'envelope.declined': 'declined', 'envelope.voided': 'voided', 'envelope.expired': 'expired' };
async function webhook(req) {
  const corpo = typeof req.rawBody === 'string' ? req.rawBody : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
  let wid;
  try { wid = SignuDoc.verificarWebhook(req.headers || {}, corpo); } catch (e) { throw new HttpError(e.status || 400, e.code || 'INVALID_WEBHOOK', e.message); }
  let ev; try { ev = JSON.parse(corpo); } catch { throw new HttpError(400, 'INVALID_WEBHOOK', 'Corpo inválido.'); }
  const sql = getSql();
  if (!(await sql`insert into signudoc_webhook_events (webhook_id) values (${wid}) on conflict do nothing returning webhook_id`).length) return { ok: true, repetido: true };
  const envId = String(ev && ev.data && ev.data.envelope && ev.data.envelope.id || '');
  const r = envId && (await sql`select s.*, t.legal_name from contract_signatures s join tax_cases c on c.id = s.tax_case_id join taxpayers t on t.id = c.taxpayer_id where s.envelope_id = ${envId}`)[0];
  if (!r) return { ok: true, ignorado: true };
  const tipo = String(ev.type || '').slice(0, 40);
  const final = FINAIS[tipo];
  if (!final) { await sql`update contract_signatures set last_event = ${tipo}, updated_at = now() where id = ${r.id} and status = 'sent'`; return { ok: true }; }
  if (r.status !== 'sent') return { ok: true, ignorado: true };
  let assinado = null, certificado = null;
  if (final === 'completed') {
    try { const cli = clienteFn(); assinado = await cli.assinado(envId); certificado = await cli.certificado(envId); }
    catch (e) { console.error('signudoc_download', e.code || e.message); }
  }
  await sql`update contract_signatures set status = ${final}, last_event = ${tipo}, updated_at = now(), completed_at = ${final === 'completed' ? new Date() : null},
    signed_pdf = ${assinado}, certificate_pdf = ${certificado} where id = ${r.id}`;
  await audit('contract.signature.' + final, { organizationId: r.organization_id, entityType: 'tax_case', entityId: r.tax_case_id, metadata: { signature_id: r.id, envelope_id: envId } });
  if (final === 'completed') {
    const mov = (await sql`update tax_cases c set commercial_stage = 'contrato', updated_at = now() from (select commercial_stage as de from tax_cases where id = ${r.tax_case_id}) v
      where c.id = ${r.tax_case_id} and c.commercial_stage in ('a_apresentar', 'apresentado', 'aguardando_autorizacao') returning v.de`)[0];
    if (mov) await History.registrarSistema({ orgId: r.organization_id, caseId: r.tax_case_id, kind: 'fase', field: 'fase', old: mov.de, nu: 'contrato', nome: 'Assinatura eletrônica (SignuDoc)' });
  }
  return { ok: true };
}

module.exports = { situacao, enviar, lembrar, cancelar, arquivo, webhook, _setCliente, CAMPO };
