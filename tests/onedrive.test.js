// Cópia dos originais do dossiê para o OneDrive (Microsoft Graph simulado).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const od = require('../lib/onedrive');
const { createStore } = require('../lib/document-store');

const ORG = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const CLI = { id: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb', nome: 'Cliente: X/Y', cnpj: '11222333000181' };
const ENV = { MS_TENANT_ID: 't', MS_CLIENT_ID: 'c', MS_CLIENT_SECRET: 's', ONEDRIVE_USER: 'docs@argus', ONEDRIVE_SEM_ESPERA: '1' };

function graphFalso({ falhar429 = 0 } = {}) {
  const arquivos = new Map(); const chamadas = [];
  let limite = falhar429;
  const resp = (status, corpo, headers = {}) => ({ ok: status < 300, status, headers: { get: (k) => headers[k.toLowerCase()] || null }, json: async () => corpo });
  const fetchImpl = async (url, o = {}) => {
    chamadas.push({ url, method: o.method || 'GET', auth: (o.headers || {}).Authorization });
    if (url.includes('login.microsoftonline.com')) return resp(200, { access_token: 'tok', expires_in: 3600 });
    const m = decodeURIComponent(url).match(/root:\/(.*?)(?::\/content.*|:\/createUploadSession)?$/);
    if (o.method === 'PUT' && url.includes(':/content')) {
      if (limite-- > 0) return resp(429, {}, { 'retry-after': '1' });
      arquivos.set(m[1], Buffer.from(o.body)); return resp(201, { id: 'id-' + m[1], size: o.body.length, webUrl: 'https://od/' + m[1] });
    }
    if (!o.method || o.method === 'GET') return arquivos.has(m[1]) ? resp(200, { id: 'id-' + m[1], size: arquivos.get(m[1]).length }) : resp(404, {});
    return resp(400, {});
  };
  return { fetchImpl, arquivos, chamadas };
}

test('caminho organiza por cliente, obrigação e período, sem caracteres proibidos', () => {
  const doc = (tipo, competencia, extra = {}) => ({ sha256: 'f'.repeat(64), names: ['a.txt'], identification: { tipo, competencia, ...extra } });
  assert.equal(od.caminho({ cliente: CLI, documento: doc('efd_contribuicoes', '2025-01') }), 'Reversa/Clientes/11222333000181 - Cliente_ X_Y/EFD-Contribuições/2025/2025-01/a.txt');
  assert.equal(od.caminho({ cliente: CLI, documento: doc('ecd', '2023-01'), raiz: 'Argus/Docs' }), 'Argus/Docs/11222333000181 - Cliente_ X_Y/ECD/2023/a.txt');
  assert.match(od.caminho({ cliente: CLI, documento: doc('pdf', null, { recibo: true }) }), /\/Recibos\/sem-periodo\/a\.txt$/);
  assert.equal(od.configurado({}), false); assert.equal(od.configurado(ENV), true);
});

test('copia uma vez, refaz após limite do Microsoft e pula o que já foi copiado', async (t) => {
  const raiz = await fs.mkdtemp(path.join(os.tmpdir(), 'rv-od-'));
  t.after(() => fs.rm(raiz, { recursive: true, force: true }));
  const store = createStore(raiz);
  const bytes = Buffer.from('|0000|006|0|||01012025|31012025|CLIENTE X|11222333000181|\n');
  await store.upload(ORG, CLI.id, { name: 'EFD_CONTRIB_012025.txt', sha256: crypto.createHash('sha256').update(bytes).digest('hex'), size: bytes.length, offset: 0, data: bytes.toString('base64') });
  const g = graphFalso({ falhar429: 1 });
  const onedrive = od.criarCliente({ env: ENV, fetchImpl: g.fetchImpl });
  const r1 = await od.sincronizarCliente({ store, raizDocumentos: raiz, organizacao: ORG, cliente: CLI, onedrive, principal: false });
  assert.deepEqual(r1, { copiados: 1, jaExistiam: 0, liberados: 0, falhas: [] });
  assert.ok(g.arquivos.get('Reversa/Clientes/11222333000181 - Cliente_ X_Y/EFD-Contribuições/2025/2025-01/EFD_CONTRIB_012025.txt').equals(bytes));
  assert.ok(g.chamadas.filter((c) => !c.url.includes('login')).every((c) => c.auth === 'Bearer tok'));
  const antes = g.chamadas.length;
  const r2 = await od.sincronizarCliente({ store, raizDocumentos: raiz, organizacao: ORG, cliente: CLI, onedrive, principal: false });
  assert.deepEqual(r2, { copiados: 0, jaExistiam: 0, liberados: 0, falhas: [] });
  assert.equal(g.chamadas.length, antes);
});

test('guarda principal: confere a cópia, tira da VPS e busca no OneDrive quando precisar', async (t) => {
  const raiz = await fs.mkdtemp(path.join(os.tmpdir(), 'rv-od-'));
  t.after(() => fs.rm(raiz, { recursive: true, force: true }));
  const nuvem = new Map(); let corromper = true;
  const onedrive = {
    enviar: async (destino, buffer) => { nuvem.set('id-' + nuvem.size, Buffer.from(buffer)); return { id: 'id-' + (nuvem.size - 1) }; },
    baixar: async (id) => { const b = Buffer.from(nuvem.get(id)); if (corromper) b[0] ^= 1; return b; },
  };
  const store = createStore(raiz, { remoto: (r) => onedrive.baixar(r.id) });
  const bytes = Buffer.from('|0000|006|0|||01012025|31012025|CLIENTE X|11222333000181|\n');
  const hash = crypto.createHash('sha256').update(bytes).digest('hex');
  await store.upload(ORG, CLI.id, { name: 'EFD_CONTRIB_012025.txt', sha256: hash, size: bytes.length, offset: 0, data: bytes.toString('base64') });
  const arq = path.join(raiz, ORG, CLI.id, hash, 'content');

  // Cópia divergente: não apaga nada da VPS.
  const r1 = await od.sincronizarCliente({ store, raizDocumentos: raiz, organizacao: ORG, cliente: CLI, onedrive, principal: true });
  assert.equal(r1.liberados, 0); assert.equal(r1.falhas[0].motivo, 'COPIA_DIVERGENTE');
  await fs.access(arq);

  // Cópia certa: na próxima volta não reenvia, só confere e libera.
  corromper = false;
  const r2 = await od.sincronizarCliente({ store, raizDocumentos: raiz, organizacao: ORG, cliente: CLI, onedrive, principal: true });
  assert.deepEqual(r2, { copiados: 0, jaExistiam: 0, liberados: 1, falhas: [] });
  assert.equal(nuvem.size, 1);
  await assert.rejects(fs.access(arq));
  const doc = (await store.list(ORG, CLI.id))[0];
  assert.equal(doc.complete, true); assert.equal(doc.remoto.id, 'id-0');
  assert.ok((await store.content(ORG, CLI.id, hash)).buffer.equals(bytes));

  // OneDrive devolvendo algo diferente: o Reversa recusa.
  corromper = true;
  await assert.rejects(store.content(ORG, CLI.id, hash), /DOCUMENT_REMOTE_MISMATCH|não confere/);
  const r3 = await od.sincronizarCliente({ store, raizDocumentos: raiz, organizacao: ORG, cliente: CLI, onedrive, principal: true });
  assert.deepEqual(r3, { copiados: 0, jaExistiam: 0, liberados: 0, falhas: [] });
});
