// Envio do contrato para assinatura eletrônica (SignuDoc) a partir do CRM.
// Fluxo: Apresentado → "Enviar para assinatura" → Aguardando autorização → (webhook envelope.completed) → Contrato.
const crypto = require('node:crypto');
const { getSql } = require('../db');
const { HttpError } = require('../authz');
const { audit } = require('../audit');
const SignuDoc = require('../signudoc');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const Contrato = require('../contrato');
const Regras = require('../../teses-regras');
const History = require('./history');

const uuidOk = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
function need(cond, status, code, message) { if (!cond) throw new HttpError(status, code, message); }
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '')) && String(v).length <= 200;
const PODE_ENVIAR = ['apresentado', 'aguardando_autorizacao'];
const ATIVOS = ['enviando', 'sent'];
const MAX_ARQ = 3 * 1024 * 1024; // por arquivo; a rota aceita até 12 MB de corpo (base64 ocupa ~4/3)
const QUALIDADES = { representante_legal: 'Representante legal (sócio ou administrador)', procurador: 'Procurador' };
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
  ultimoEvento: r.last_event, arquivos: r.arquivos, criadoEm: r.created_at, atualizadoEm: r.updated_at, concluidoEm: r.completed_at, temAssinado: !!r.tem_assinado });

async function situacao(ctx, taxpayerId) {
  const c = await caso(ctx, taxpayerId);
  const rows = await getSql()`select id, envelope_id, status, title, signers, origem, last_event, created_at, updated_at, completed_at, (signed_pdf is not null) as tem_assinado
    from contract_signatures where tax_case_id = ${c.id} and organization_id = ${ctx.organization.id} order by created_at desc limit 10`;
  const arquivos = rows[0] ? await getSql()`select id, signer_ref, tipo, nome from contract_signature_files where signature_id = ${rows[0].id} order by signer_ref, tipo` : [];
  if (rows[0]) rows[0].arquivos = arquivos.map((f) => ({ id: f.id, signer: f.signer_ref, tipo: f.tipo, nome: f.nome }));
  return { configurado: SignuDoc.config().ok, fase: c.commercial_stage, podeEnviar: PODE_ENVIAR.includes(c.commercial_stage) && !rows.some((r) => ATIVOS.includes(r.status)),
    atual: linha(rows[0]), historico: rows.map(linha) };
}

function cpfValido(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}
// Celular brasileiro com DDD: 11 dígitos começando por 9 depois do DDD (aceita +55 na frente).
function celularValido(v) { const d = String(v || '').replace(/\D/g, '').replace(/^55(?=\d{11}$)/, ''); return /^[1-9]{2}9\d{8}$/.test(d) ? d : null; }
const cpfFmt = (d) => d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
const celFmt = (d) => d.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
// Arquivo enviado em base64: só PDF, JPEG ou PNG, conferido pelos primeiros bytes.
function arquivoDe(a, rotulo) {
  need(a && typeof a === 'object' && a.base64, 400, 'FILE_REQUIRED', 'Anexe ' + rotulo + '.');
  const b = Buffer.from(String(a.base64), 'base64');
  need(b.length > 0 && b.length <= MAX_ARQ, 400, 'INVALID_FILE', rotulo[0].toUpperCase() + rotulo.slice(1) + ': até 3 MB.');
  const mime = b.subarray(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf' : (b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : (b.subarray(1, 4).toString('latin1') === 'PNG' ? 'image/png' : null));
  need(mime, 400, 'INVALID_FILE', rotulo[0].toUpperCase() + rotulo.slice(1) + ': envie PDF, JPG ou PNG.');
  return { nome: String(a.nome || rotulo).replace(/[^\w.\- ()À-ú]/g, '').slice(0, 200) || rotulo, mime, b, sha: crypto.createHash('sha256').update(b).digest('hex') };
}
function validarSignatarios(lista) {
  need(Array.isArray(lista) && lista.length >= 1 && lista.length <= 5, 400, 'INVALID_SIGNERS', 'Informe de 1 a 5 signatários.');
  const out = lista.map((s, i) => {
    const n = i + 1;
    need(s && String(s.name || '').trim().length >= 5 && String(s.name).length <= 120, 400, 'INVALID_SIGNERS', `Signatário ${n}: nome completo.`);
    need(emailOk(s.email), 400, 'INVALID_SIGNERS', `Signatário ${n}: e-mail inválido.`);
    need(cpfValido(s.cpf), 400, 'INVALID_SIGNERS', `Signatário ${n}: CPF inválido.`);
    const cel = celularValido(s.celular);
    need(cel, 400, 'INVALID_SIGNERS', `Signatário ${n}: celular com DDD (ex.: (11) 91234-5678).`);
    need(QUALIDADES[s.qualidade], 400, 'INVALID_SIGNERS', `Signatário ${n}: informe se é representante legal ou procurador.`);
    const identidade = arquivoDe(s.identidade, `o documento de identidade do signatário ${n}`);
    const procuracao = s.qualidade === 'procurador' ? arquivoDe(s.procuracao, `a procuração do signatário ${n}`) : null;
    return { ref: 's' + n, name: String(s.name).trim(), email: String(s.email).trim().toLowerCase(), cpf: String(s.cpf).replace(/\D/g, ''), celular: cel, qualidade: s.qualidade, identidade, procuracao };
  });
  need(new Set(out.map((s) => s.email)).size === out.length && new Set(out.map((s) => s.cpf)).size === out.length, 400, 'INVALID_SIGNERS', 'Signatários repetidos (mesmo e-mail ou CPF).');
  return out;
}
// Contrato + anexo de qualificação dos signatários + procurações. Devolve o PDF final e a última página do contrato (onde vão as assinaturas).
async function montarPdf(contrato, titulo, lista) {
  const doc = await PDFDocument.load(contrato);
  const paginasContrato = doc.getPageCount();
  const fonte = await doc.embedFont(StandardFonts.Helvetica), negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const pg = doc.addPage([595.28, 841.89]); let y = 780;
  const txt = (t, f = fonte, tam = 10, cor = rgb(0.05, 0.13, 0.22)) => { pg.drawText(String(t), { x: 64, y, size: tam, font: f, color: cor }); y -= tam + 6; };
  txt('ANEXO I — QUALIFICAÇÃO DOS SIGNATÁRIOS DA CONTRATANTE', negrito, 12); y -= 6;
  txt(titulo.slice(0, 95), fonte, 9, rgb(0.36, 0.4, 0.45)); y -= 10;
  lista.forEach((s, i) => {
    txt(`${i + 1}. ${s.name}`, negrito, 11);
    txt(`CPF ${cpfFmt(s.cpf)} · celular ${celFmt(s.celular)} · ${s.email}`);
    txt(`Qualidade: ${QUALIDADES[s.qualidade]}${s.procuracao ? ' — procuração anexa a este contrato' : ''}`);
    txt(`Documento de identidade conferido (SHA-256 ${s.identidade.sha.slice(0, 16)}…)`, fonte, 8, rgb(0.36, 0.4, 0.45)); y -= 8;
  });
  let k = 2;
  for (const s of lista.filter((x) => x.procuracao)) {
    const capa = doc.addPage([595.28, 841.89]);
    capa.drawText(`ANEXO ${['', '', 'II', 'III', 'IV', 'V', 'VI'][k++]} — PROCURAÇÃO DE ${s.name.toUpperCase()}`.slice(0, 90), { x: 64, y: 780, size: 12, font: negrito });
    const a = s.procuracao;
    if (a.mime === 'application/pdf') {
      let src; try { src = await PDFDocument.load(a.b, { ignoreEncryption: true }); } catch { throw new HttpError(400, 'INVALID_FILE', `Não foi possível ler a procuração de ${s.name}.`); }
      (await doc.copyPages(src, src.getPageIndices())).forEach((p) => doc.addPage(p));
    } else {
      const img = a.mime === 'image/png' ? await doc.embedPng(a.b) : await doc.embedJpg(a.b);
      const esc = Math.min(467 / img.width, 680 / img.height, 1);
      capa.drawImage(img, { x: 64, y: 760 - img.height * esc, width: img.width * esc, height: img.height * esc });
    }
  }
  return { pdf: Buffer.from(await doc.save()), ultima: paginasContrato };
}

async function pdfDoContrato(ctx, c, body) {
  if (body.pdfBase64) {
    const b = Buffer.from(String(body.pdfBase64), 'base64');
    need(b.length > 0 && b.length <= MAX_ARQ && b.subarray(0, 5).toString('latin1') === '%PDF-', 400, 'INVALID_PDF', 'Anexe o contrato em PDF (até 3 MB).');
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
  const lista = validarSignatarios(body.signers);
  const dias = body.expiresInDays == null ? 15 : Number(body.expiresInDays);
  need(Number.isInteger(dias) && dias >= 1 && dias <= 90, 400, 'INVALID_EXPIRY', 'Prazo de 1 a 90 dias.');
  const sql = getSql();
  need(!(await sql`select 1 from contract_signatures where tax_case_id = ${c.id} and status in ('enviando', 'sent') limit 1`).length, 409, 'ALREADY_SENT', 'Já existe contrato aguardando assinatura. Cancele-o antes de enviar outro.');
  const base = await pdfDoContrato(ctx, c, body);
  const origem = base.origem;
  const title = ('Contrato de prestação de serviços tributários · ' + c.legal_name).slice(0, 240);
  let montado; try { montado = await montarPdf(base.pdf, title, lista); } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(400, 'INVALID_PDF', 'Não foi possível ler o PDF do contrato.'); }
  const pdf = montado.pdf;
  const sha = crypto.createHash('sha256').update(pdf).digest('hex');
  const resumo = lista.map((s) => ({ ref: s.ref, name: s.name, email: s.email, cpf: s.cpf, celular: s.celular, qualidade: s.qualidade }));
  const row = (await sql`insert into contract_signatures (organization_id, tax_case_id, title, signers, pdf_sha256, origem, created_by)
    values (${ctx.organization.id}, ${c.id}, ${title}, ${JSON.stringify(resumo)}::jsonb, ${sha}, ${origem}, ${ctx.user.id}) returning id`)[0];
  for (const s of lista) for (const [tipo, a] of [['identidade', s.identidade], ['procuracao', s.procuracao]]) if (a) {
    await sql`insert into contract_signature_files (organization_id, signature_id, signer_ref, tipo, nome, mime, sha256, conteudo)
      values (${ctx.organization.id}, ${row.id}, ${s.ref}, ${tipo}, ${a.nome}, ${a.mime}, ${a.sha}, ${a.b})`;
  }
  const ult = montado.ultima;
  const fields = lista.flatMap((s, i) => {
    const y = Math.min(CAMPO.y0 + i * CAMPO.passo, 0.9);
    return [{ signer: s.ref, type: 'signature', page: ult, x: CAMPO.x, y, width: CAMPO.largura, height: CAMPO.altura },
      { signer: s.ref, type: 'date', page: ult, x: CAMPO.x + CAMPO.largura + 0.05, y: y + 0.02, width: 0.2, height: 0.03 }];
  });
  let env;
  try {
    env = await clienteFn().criarEnvelope(pdf, { title, signers: lista.map((s) => ({ ref: s.ref, name: s.name, email: s.email, requireEmailCode: true })), fields,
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

async function documento(ctx, taxpayerId, fileId) {
  const c = await caso(ctx, taxpayerId);
  need(uuidOk(fileId), 404, 'NOT_FOUND', 'Documento não encontrado.');
  const f = (await getSql()`select f.nome, f.mime, f.conteudo from contract_signature_files f join contract_signatures s on s.id = f.signature_id
    where f.id = ${fileId} and s.tax_case_id = ${c.id} and f.organization_id = ${ctx.organization.id}`)[0];
  need(f, 404, 'NOT_FOUND', 'Documento não encontrado.');
  return { nome: f.nome, mime: f.mime, conteudo: Buffer.from(f.conteudo) };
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

module.exports = { situacao, enviar, documento, cpfValido, celularValido, lembrar, cancelar, arquivo, webhook, _setCliente, CAMPO };
