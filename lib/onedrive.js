'use strict';
// Cópia dos originais do dossiê para o OneDrive da Argus (Microsoft Graph, acesso de aplicativo).
// Com ONEDRIVE_GUARDA_PRINCIPAL=1, o OneDrive vira a guarda principal: depois de enviar e conferir
// a cópia byte a byte, o arquivo sai da VPS e o Reversa busca no OneDrive quando precisar.
// Configuração (/etc/reversa.env): MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET (já usados no e-mail),
// ONEDRIVE_USER (conta dona do OneDrive, ex.: documentos@argusprime.com.br) ou ONEDRIVE_DRIVE_ID,
// e ONEDRIVE_PASTA (pasta raiz, padrão "Reversa/Clientes").
// Permissão do aplicativo no Azure: Files.ReadWrite.All (aplicativo), com consentimento do administrador.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { OBRIGACOES } = require('../coleta/reversa-coletor/plano');

const GRAPH = 'https://graph.microsoft.com/v1.0';
const SIMPLES = 4 * 1024 * 1024;          // até 4 MB: envio direto
const BLOCO = 320 * 1024 * 10;            // sessão de envio: múltiplo de 320 KiB

const seguro = (s) => String(s || '').replace(/[\\/:*?"<>|#%\x00-\x1f]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120) || 'sem-nome';

function configurado(env = process.env) {
  return Boolean(env.MS_TENANT_ID && env.MS_CLIENT_ID && env.MS_CLIENT_SECRET && (env.ONEDRIVE_USER || env.ONEDRIVE_DRIVE_ID));
}

// Caminho no OneDrive: <pasta raiz>/<CNPJ - Cliente>/<Obrigação>/<ano>/<AAAA-MM>/<arquivo>
function caminho({ cliente, documento, raiz }) {
  const id = documento.identification || {};
  const ob = OBRIGACOES[id.tipo];
  const anual = ob && ob.periodicidade === 'anual';
  // Mensais: <ano>/<AAAA-MM>; anuais: <ano>; sem data: "sem-periodo".
  const periodo = id.competencia ? (anual ? id.competencia.slice(0, 4) : id.competencia.slice(0, 4) + '/' + id.competencia) : 'sem-periodo';
  const pasta = id.recibo ? 'Recibos' : (ob ? ob.nome : 'Outros documentos');
  const nome = (documento.names || [])[0] || documento.sha256.slice(0, 12);
  return [raiz || 'Reversa/Clientes', seguro((cliente.cnpj || 'sem-cnpj') + ' - ' + (cliente.nome || 'Cliente')), seguro(pasta), periodo.split('/').map(seguro).join('/'), seguro(nome)]
    .map((p, i) => (i === 0 ? String(p).split('/').map(seguro).join('/') : p)).join('/');
}

function criarCliente({ env = process.env, fetchImpl = fetch } = {}) {
  let token = null, expira = 0;
  async function acesso() {
    if (token && Date.now() < expira - 60000) return token;
    const r = await fetchImpl(`https://login.microsoftonline.com/${encodeURIComponent(env.MS_TENANT_ID)}/oauth2/v2.0/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.MS_CLIENT_ID, client_secret: env.MS_CLIENT_SECRET, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' })
    });
    if (!r.ok) throw Object.assign(new Error('ONEDRIVE_TOKEN_' + r.status), { code: 'ONEDRIVE_TOKEN' });
    const d = await r.json();
    token = d.access_token; expira = Date.now() + Number(d.expires_in || 3600) * 1000;
    return token;
  }
  const drive = env.ONEDRIVE_DRIVE_ID ? `${GRAPH}/drives/${encodeURIComponent(env.ONEDRIVE_DRIVE_ID)}` : `${GRAPH}/users/${encodeURIComponent(env.ONEDRIVE_USER)}/drive`;
  const item = (p) => `${drive}/root:/${p.split('/').map(encodeURIComponent).join('/')}`;

  async function chamar(url, opcoes = {}, tentativas = 4) {
    for (let i = 0; ; i++) {
      const r = await fetchImpl(url, { ...opcoes, headers: { Authorization: 'Bearer ' + await acesso(), ...(opcoes.headers || {}) } });
      // 429/503: o Microsoft pede para esperar (Retry-After). Tenta de novo sozinho.
      if ((r.status === 429 || r.status >= 500) && i < tentativas) {
        const espera = Math.min(60, Number(r.headers.get('retry-after')) || 2 ** i) * 1000;
        await new Promise((ok) => setTimeout(ok, env.ONEDRIVE_SEM_ESPERA ? 0 : espera));
        continue;
      }
      return r;
    }
  }

  // Envia um arquivo; se já existir com o mesmo conteúdo (mesmo tamanho), não reenvia.
  async function enviar(destino, buffer) {
    const existente = await chamar(item(destino));
    if (existente.ok) { const d = await existente.json(); if (Number(d.size) === buffer.length) return { id: d.id, webUrl: d.webUrl, jaExistia: true }; }
    if (buffer.length <= SIMPLES) {
      const r = await chamar(item(destino) + ':/content?@microsoft.graph.conflictBehavior=replace', { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: buffer });
      if (!r.ok) throw Object.assign(new Error('ONEDRIVE_ENVIO_' + r.status), { code: 'ONEDRIVE_ENVIO' });
      const d = await r.json(); return { id: d.id, webUrl: d.webUrl };
    }
    const s = await chamar(item(destino) + ':/createUploadSession', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace' } }) });
    if (!s.ok) throw Object.assign(new Error('ONEDRIVE_SESSAO_' + s.status), { code: 'ONEDRIVE_ENVIO' });
    const { uploadUrl } = await s.json();
    let ultimo;
    for (let ini = 0; ini < buffer.length; ini += BLOCO) {
      const parte = buffer.subarray(ini, ini + BLOCO);
      // A URL de sessão já é autorizada: não leva o token.
      ultimo = await fetchImpl(uploadUrl, { method: 'PUT', headers: { 'Content-Length': String(parte.length), 'Content-Range': `bytes ${ini}-${ini + parte.length - 1}/${buffer.length}` }, body: parte });
      if (!ultimo.ok) throw Object.assign(new Error('ONEDRIVE_BLOCO_' + ultimo.status), { code: 'ONEDRIVE_ENVIO' });
    }
    const d = await ultimo.json(); return { id: d.id, webUrl: d.webUrl };
  }
  // Baixa o conteúdo de um item (o Graph redireciona para um endereço já autorizado).
  async function baixar(id) {
    const r = await chamar(`${drive}/items/${encodeURIComponent(id)}/content`);
    if (!r.ok) throw Object.assign(new Error('ONEDRIVE_LEITURA_' + r.status), { code: 'ONEDRIVE_LEITURA' });
    return Buffer.from(await r.arrayBuffer());
  }
  return { enviar, baixar };
}

// Leitor usado pelo dossiê para documentos que já saíram da VPS. Nulo se o OneDrive não estiver configurado.
let leitor = null;
function leitorRemoto(env = process.env) {
  if (!configurado(env)) return null;
  if (!leitor) { const c = criarCliente({ env }); leitor = (remoto) => c.baixar(remoto.id); }
  return leitor;
}
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// Copia para o OneDrive os documentos completos do cliente que ainda não foram copiados.
// Controle em <REVERSA_DOCUMENT_ROOT>/<org>/<cliente>/onedrive.json (hash → item do OneDrive).
async function sincronizarCliente({ store, raizDocumentos, organizacao, cliente, onedrive, raiz, principal = process.env.ONEDRIVE_GUARDA_PRINCIPAL === '1' }) {
  const controleArq = path.join(raizDocumentos, organizacao, cliente.id, 'onedrive.json');
  let controle = {};
  try { controle = JSON.parse(await fs.readFile(controleArq, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  // Pendentes: ainda não copiados; ou, na guarda principal, copiados mas ainda ocupando a VPS.
  const docs = (await store.list(organizacao, cliente.id)).filter((d) => d.complete && (!controle[d.sha256] || (principal && !d.remoto)));
  const resultado = { copiados: 0, jaExistiam: 0, liberados: 0, falhas: [] };
  let mudou = false;
  for (const d of docs) {
    const destino = (controle[d.sha256] && controle[d.sha256].caminho) || caminho({ cliente, documento: d, raiz });
    try {
      const { buffer } = await store.content(organizacao, cliente.id, d.sha256);
      if (!controle[d.sha256]) {
        const r = await onedrive.enviar(destino, buffer);
        controle[d.sha256] = { caminho: destino, id: r.id, webUrl: r.webUrl || null, em: new Date().toISOString() };
        mudou = true;
        r.jaExistia ? resultado.jaExistiam++ : resultado.copiados++;
      }
      if (principal) {
        // Só apaga da VPS se a cópia baixada de volta do OneDrive for idêntica ao original.
        const volta = await onedrive.baixar(controle[d.sha256].id);
        if (sha(volta) !== d.sha256 || sha(buffer) !== d.sha256) throw Object.assign(new Error('COPIA_DIVERGENTE'), { code: 'COPIA_DIVERGENTE' });
        await store.liberar(organizacao, cliente.id, d.sha256, controle[d.sha256]);
        resultado.liberados++;
      }
    } catch (e) {
      resultado.falhas.push({ arquivo: destino, motivo: e.code || e.message });
    }
  }
  if (mudou) {
    const temp = controleArq + '.' + crypto.randomUUID() + '.tmp';
    await fs.writeFile(temp, JSON.stringify(controle), { mode: 0o600 });
    await fs.rename(temp, controleArq);
  }
  return resultado;
}

module.exports = { configurado, caminho, criarCliente, sincronizarCliente, seguro, leitorRemoto };
