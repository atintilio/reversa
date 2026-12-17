// Cliente mínimo da API v1 do SignuDoc (assinatura eletrônica) e verificação dos webhooks (Standard Webhooks).
// Configuração só por ambiente: SIGNUDOC_URL, SIGNUDOC_API_KEY, SIGNUDOC_WEBHOOK_SECRET. Nenhum valor fica no código.
const crypto = require('node:crypto');

function config(env = process.env) {
  const url = String(env.SIGNUDOC_URL || '').replace(/\/+$/, '');
  return { url, key: env.SIGNUDOC_API_KEY || '', secret: env.SIGNUDOC_WEBHOOK_SECRET || '', ok: !!(url && env.SIGNUDOC_API_KEY) };
}

function erro(status, code, message) { const e = new Error(message); e.status = status; e.code = code; return e; }

function cliente(env = process.env, fetchImpl = (...a) => fetch(...a)) {
  const c = config(env);
  if (!c.ok) throw erro(503, 'SIGNUDOC_NOT_CONFIGURED', 'Assinatura eletrônica ainda não configurada no servidor.');
  async function chamar(metodo, caminho, { body, headers = {}, binario = false } = {}) {
    let r;
    try { r = await fetchImpl(c.url + '/api/v1' + caminho, { method: metodo, body, headers: { Authorization: 'Bearer ' + c.key, ...headers }, signal: AbortSignal.timeout(30000) }); }
    catch { throw erro(502, 'SIGNUDOC_UNAVAILABLE', 'O serviço de assinatura não respondeu. Tente de novo em instantes.'); }
    if (!r.ok) {
      let msg = ''; try { const j = await r.json(); msg = (j.error && (j.error.message || j.error.code)) || ''; } catch { /* sem corpo */ }
      throw erro(r.status >= 500 ? 502 : 400, 'SIGNUDOC_ERROR', 'O serviço de assinatura recusou o pedido' + (msg ? ': ' + String(msg).slice(0, 200) : '.'));
    }
    return binario ? Buffer.from(await r.arrayBuffer()) : r.json();
  }
  return {
    // Cria e envia o envelope numa chamada (multipart: file + data).
    criarEnvelope(pdf, dados, idempotencia) {
      const fd = new FormData();
      fd.append('file', new Blob([pdf], { type: 'application/pdf' }), 'contrato.pdf');
      fd.append('data', JSON.stringify(dados));
      return chamar('POST', '/envelopes', { body: fd, headers: idempotencia ? { 'Idempotency-Key': idempotencia } : {} });
    },
    envelope: (id) => chamar('GET', '/envelopes/' + encodeURIComponent(id)),
    lembrar: (id) => chamar('POST', '/envelopes/' + encodeURIComponent(id) + '/remind'),
    cancelar: (id, motivo) => chamar('POST', '/envelopes/' + encodeURIComponent(id) + '/void', { body: JSON.stringify({ reason: motivo }), headers: { 'Content-Type': 'application/json' } }),
    assinado: (id) => chamar('GET', '/envelopes/' + encodeURIComponent(id) + '/files/signed', { binario: true }),
    certificado: (id) => chamar('GET', '/envelopes/' + encodeURIComponent(id) + '/files/certificate', { binario: true })
  };
}

// Standard Webhooks: assinatura v1 = base64(HMAC-SHA256(id.timestamp.corpo)) com a chave em base64 depois de "whsec_".
function verificarWebhook(headers, corpo, env = process.env, agora = Date.now()) {
  const { secret } = config(env);
  if (!secret) throw erro(503, 'SIGNUDOC_NOT_CONFIGURED', 'Webhook de assinatura não configurado.');
  const id = String(headers['webhook-id'] || ''), ts = String(headers['webhook-timestamp'] || ''), sig = String(headers['webhook-signature'] || '');
  if (!id || !/^\d+$/.test(ts) || !sig) throw erro(400, 'INVALID_WEBHOOK', 'Cabeçalhos do webhook ausentes.');
  if (Math.abs(agora / 1000 - Number(ts)) > 300) throw erro(400, 'INVALID_WEBHOOK', 'Webhook fora da janela de 5 minutos.');
  const chave = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const esperado = crypto.createHmac('sha256', chave).update(`${id}.${ts}.${corpo}`).digest();
  const ok = sig.split(' ').some((p) => {
    const [v, b64] = p.split(',');
    if (v !== 'v1' || !b64) return false;
    const recebido = Buffer.from(b64, 'base64');
    return recebido.length === esperado.length && crypto.timingSafeEqual(recebido, esperado);
  });
  if (!ok) throw erro(401, 'INVALID_SIGNATURE', 'Assinatura do webhook inválida.');
  return id;
}

module.exports = { config, cliente, verificarWebhook };
