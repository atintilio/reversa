// Transmissão com autorização registrada. O Reversa só envia a versão exata autorizada, por quem tem papel
// de revisão, dentro da validade, sem revogação, sem envio anterior e com canal habilitado.
const crypto = require('crypto');
const { getSql } = require('../db');
const { audit } = require('../audit');
const { HttpError } = require('../authz');

const TIPOS = ['PER', 'DCOMP'];
const VALIDADE_HORAS = Number(process.env.TRANSMISSAO_VALIDADE_HORAS || 72);
// Por padrão, quem prepara não pode autorizar o mesmo pedido.
const SEGREGACAO = process.env.TRANSMISSAO_SEGREGACAO !== '0';

// Canais de envio habilitados por tipo. Em produção, vazio: nenhum envio acontece até um canal comprovado ser registrado.
// Canal padrão: assistido. O envio acontece no PER/DCOMP Web pelo aprovador; o Reversa registra o protocolo e o recibo.
let canais = { PER: { assistido: true }, DCOMP: { assistido: true } };
function registrarCanal(tipo, adaptador) { canais = { ...canais, [tipo]: adaptador }; }
function setCanaisForTests(c) { canais = c || {}; }
const PROTOCOLO_RE = /^[A-Za-z0-9][A-Za-z0-9.\-\/]{5,39}$/;

function need(cond, status, code, message) { if (!cond) throw new HttpError(status, code, message); }

function estavel(v) {
  if (Array.isArray(v)) return '[' + v.map(estavel).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + estavel(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
function hashDe(payload) { return crypto.createHash('sha256').update(estavel(payload)).digest('hex'); }

function exigeUsuario(ctx) { need(ctx.user && !ctx.user.legacy && ctx.user.id, 403, 'LEGACY_SESSION', 'Entre com seu e-mail: a sessão antiga não registra autoria.'); }
function exigeRevisao(ctx) { need(['owner', 'admin'].includes(ctx.role), 403, 'FORBIDDEN', 'Somente owner ou admin podem autorizar e enviar.'); }

async function preparar(ctx, body) {
  exigeUsuario(ctx);
  need(TIPOS.includes(body.tipo), 400, 'INVALID_TIPO', 'Tipo deve ser PER ou DCOMP.');
  need(body.payload && typeof body.payload === 'object', 400, 'INVALID_PAYLOAD', 'Informe o conteúdo do pedido.');
  const sql = getSql();
  const hash = hashDe(body.payload);
  const row = (await sql`insert into transmission_requests (organization_id, tipo, taxpayer_id, payload, payload_hash, prepared_by)
    values (${ctx.organization.id}, ${body.tipo}, ${body.taxpayerId || null}, ${JSON.stringify(body.payload)}::jsonb, ${hash}, ${ctx.user.id}) returning id`)[0];
  await audit('transmissao.preparada', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'transmission_request', entityId: row.id });
  return { id: row.id, tipo: body.tipo, payloadHash: hash };
}

async function autorizar(ctx, requestId, body) {
  exigeUsuario(ctx); exigeRevisao(ctx);
  const sql = getSql();
  const req = (await sql`select id, payload_hash, prepared_by from transmission_requests where id = ${requestId} and organization_id = ${ctx.organization.id}`)[0];
  need(req, 404, 'NOT_FOUND', 'Pedido não encontrado.');
  need(!(SEGREGACAO && req.prepared_by === ctx.user.id), 403, 'SEGREGACAO', 'Quem preparou o pedido não pode autorizá-lo.');
  need(body.payloadHash === req.payload_hash, 409, 'HASH_DIVERGENTE', 'O conteúdo autorizado não é o conteúdo atual do pedido.');
  const row = (await sql`insert into transmission_authorizations (organization_id, request_id, payload_hash, authorized_by, authorized_role, expires_at)
    values (${ctx.organization.id}, ${requestId}, ${req.payload_hash}, ${ctx.user.id}, ${ctx.role}, now() + (${VALIDADE_HORAS} || ' hours')::interval)
    returning id, expires_at`)[0];
  await audit('transmissao.autorizada', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'transmission_authorization', entityId: row.id });
  return { id: row.id, requestId, authorizedBy: ctx.user.id, authorizedRole: ctx.role, expiresAt: row.expires_at, payloadHash: req.payload_hash };
}

async function revogar(ctx, authId) {
  exigeUsuario(ctx); exigeRevisao(ctx);
  const sql = getSql();
  const r = (await sql`update transmission_authorizations set revoked_at = now(), revoked_by = ${ctx.user.id}
    where id = ${authId} and organization_id = ${ctx.organization.id} and revoked_at is null returning id`)[0];
  need(r, 404, 'NOT_FOUND', 'Autorização não encontrada ou já revogada.');
  await audit('transmissao.revogada', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'transmission_authorization', entityId: authId });
  return { id: authId, revogada: true };
}

async function registrarTentativa(ctx, authId, status, reason, protocolo) {
  const sql = getSql();
  await sql`insert into transmission_attempts (organization_id, authorization_id, status, reason, protocolo, attempted_by)
    values (${ctx.organization.id}, ${authId}, ${status}, ${reason || null}, ${protocolo || null}, ${ctx.user.id})`;
}

async function enviar(ctx, authId) {
  exigeUsuario(ctx); exigeRevisao(ctx);
  const sql = getSql();
  const a = (await sql`select a.id, a.payload_hash, a.expires_at, a.revoked_at, r.tipo, r.payload, r.payload_hash as hash_atual
    from transmission_authorizations a join transmission_requests r on r.id = a.request_id
    where a.id = ${authId} and a.organization_id = ${ctx.organization.id}`)[0];
  need(a, 404, 'NOT_FOUND', 'Autorização não encontrada.');
  need(!a.revoked_at, 409, 'AUTORIZACAO_REVOGADA', 'Esta autorização foi revogada.');
  need(new Date(a.expires_at).getTime() > Date.now(), 409, 'AUTORIZACAO_EXPIRADA', 'Esta autorização venceu. É preciso autorizar de novo.');
  need(hashDe(a.payload) === a.payload_hash && a.payload_hash === a.hash_atual, 409, 'CONTEUDO_ALTERADO', 'O conteúdo mudou depois da autorização. Autorize de novo.');
  const enviado = (await sql`select 1 from transmission_attempts where authorization_id = ${authId} and status = 'enviado'`)[0];
  need(!enviado, 409, 'JA_ENVIADA', 'Esta autorização já foi enviada.');
  const incerto = (await sql`select 1 from transmission_attempts where authorization_id = ${authId} and status = 'incerto'`)[0];
  need(!incerto, 409, 'RESULTADO_INCERTO', 'Um envio anterior teve resultado incerto. Confira no canal oficial antes de qualquer nova tentativa.');
  const canal = canais[a.tipo];
  if (!canal) {
    await registrarTentativa(ctx, authId, 'recusado', 'CANAL_NAO_HABILITADO');
    throw new HttpError(409, 'CANAL_NAO_HABILITADO', 'Canal oficial de envio não habilitado. Nada foi enviado.');
  }
  if (canal.assistido) {
    throw new HttpError(409, 'ENVIO_ASSISTIDO', 'Envio pelo PER/DCOMP Web, pelo aprovador, com o certificado do cliente. Depois do envio, registre o protocolo do recibo.');
  }
  let resultado;
  try {
    resultado = await canal.enviar({ tipo: a.tipo, payload: a.payload, chaveIdempotencia: authId });
  } catch (e) {
    await registrarTentativa(ctx, authId, 'incerto', 'RESPOSTA_NAO_RECEBIDA');
    throw new HttpError(409, 'RESULTADO_INCERTO', 'O canal não confirmou o envio. Confira no canal oficial antes de tentar de novo.');
  }
  await registrarTentativa(ctx, authId, 'enviado', null, resultado && resultado.protocolo);
  await audit('transmissao.enviada', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'transmission_authorization', entityId: authId });
  return { id: authId, status: 'enviado', protocolo: (resultado && resultado.protocolo) || null };
}

// Registra o protocolo do recibo obtido no PER/DCOMP Web, depois do envio assistido, vinculado à autorização.
async function registrarProtocolo(ctx, authId, body) {
  exigeUsuario(ctx); exigeRevisao(ctx);
  const protocolo = String(body.protocolo || '').trim();
  need(PROTOCOLO_RE.test(protocolo), 400, 'PROTOCOLO_INVALIDO', 'Protocolo inválido: informe o número do recibo como aparece no PER/DCOMP Web.');
  const sql = getSql();
  const a = (await sql`select a.id, a.payload_hash, a.expires_at, a.revoked_at, r.payload, r.payload_hash as hash_atual, r.tipo
    from transmission_authorizations a join transmission_requests r on r.id = a.request_id
    where a.id = ${authId} and a.organization_id = ${ctx.organization.id}`)[0];
  need(a, 404, 'NOT_FOUND', 'Autorização não encontrada.');
  need(!a.revoked_at, 409, 'AUTORIZACAO_REVOGADA', 'Esta autorização foi revogada.');
  need(new Date(a.expires_at).getTime() > Date.now(), 409, 'AUTORIZACAO_EXPIRADA', 'Esta autorização venceu.');
  need(hashDe(a.payload) === a.payload_hash && a.payload_hash === a.hash_atual, 409, 'CONTEUDO_ALTERADO', 'O conteúdo mudou depois da autorização. Autorize de novo.');
  const ja = (await sql`select 1 from transmission_attempts where authorization_id = ${authId} and status = 'enviado'`)[0];
  need(!ja, 409, 'JA_ENVIADA', 'Esta autorização já tem protocolo registrado.');
  const dup = (await sql`select 1 from transmission_attempts where organization_id = ${ctx.organization.id} and protocolo = ${protocolo} and status = 'enviado'`)[0];
  need(!dup, 409, 'PROTOCOLO_DUPLICADO', 'Este protocolo já está registrado em outro envio.');
  await registrarTentativa(ctx, authId, 'enviado', 'ASSISTIDO', protocolo);
  await audit('transmissao.protocolo_registrado', { organizationId: ctx.organization.id, actorUserId: ctx.user.id, entityType: 'transmission_authorization', entityId: authId });
  return { id: authId, status: 'enviado', protocolo, registradoPor: ctx.user.id };
}

module.exports = { preparar, autorizar, revogar, enviar, registrarProtocolo, registrarCanal, setCanaisForTests, hashDe, TIPOS, SEGREGACAO };
