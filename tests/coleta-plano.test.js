// Janela móvel de 60 meses e conferência do dossiê (código compartilhado pelo plugin e pelo servidor).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const P = require('../coleta/reversa-coletor/plano');

test('janela usa os 60 meses encerrados e anda com o mês', () => {
  const dez = P.janela(new Date('2026-12-16T12:00:00-03:00'));
  assert.equal(dez.inicio, '2021-12'); assert.equal(dez.fim, '2026-11'); assert.equal(dez.meses.length, 60);
  assert.deepEqual(dez.anos, [2021, 2022, 2023, 2024, 2025]);
  const jan = P.janela(new Date('2027-01-05T12:00:00-03:00'));
  assert.equal(jan.inicio, '2022-01'); assert.equal(jan.fim, '2026-12');
  assert.deepEqual(jan.anos, [2022, 2023, 2024, 2025, 2026]);
});

test('virada do mês segue o horário de São Paulo, não o UTC', () => {
  // 01/01/2027 01:00 UTC ainda é 31/12/2026 em São Paulo.
  assert.equal(P.janela(new Date('2027-01-01T01:00:00Z')).fim, '2026-11');
  assert.equal(P.janela(new Date('2027-01-01T03:30:00Z')).fim, '2026-12');
});

test('plano marca presentes, faltantes, versões e ignora recibos e meses fora da janela', () => {
  const agora = new Date('2026-12-16T12:00:00-03:00');
  const plano = P.montar({
    agora, obrigacoes: 'efd_contribuicoes,ecd,inexistente',
    documentos: [
      { tipo: 'efd_contribuicoes', competencia: '2026-11', sha256: 'a', name: 'orig.txt' },
      { tipo: 'efd_contribuicoes', competencia: '2026-11', sha256: 'b', name: 'retif.txt', retificadora: true },
      { tipo: 'efd_contribuicoes', competencia: '2026-10', sha256: 'c', recibo: true },
      { tipo: 'efd_contribuicoes', competencia: '2021-11', sha256: 'd' },
      { tipo: 'ecd', competencia: '2023-01', sha256: 'e' }
    ]
  });
  assert.deepEqual(plano.obrigacoes.map((o) => o.tipo), ['efd_contribuicoes', 'ecd']);
  const efd = plano.obrigacoes[0];
  assert.equal(efd.esperadas, 60); assert.equal(efd.presentes, 1);
  const nov = efd.itens.find((i) => i.periodo === '2026-11');
  assert.equal(nov.versoes, 2); assert.equal(nov.documentos[1].retificadora, true);
  assert.equal(efd.itens.find((i) => i.periodo === '2026-10').estado, 'ausente');
  const ecd = plano.obrigacoes[1];
  assert.equal(ecd.esperadas, 5); assert.equal(ecd.itens.find((i) => i.periodo === '2023').estado, 'presente');
  assert.equal(plano.resumo.esperadas, 65); assert.equal(plano.resumo.presentes, 2);
});

test('sem obrigação válida, usa as que chegam pelo ReceitanetBX', () => {
  assert.deepEqual(P.normalizaObrigacoes(''), ['efd_contribuicoes', 'efd_icms_ipi', 'ecd', 'ecf']);
});

test('rota /taxpayers/:id/coleta devolve o plano a partir do dossiê', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'rv-coleta-'));
  const env = process.env.REVERSA_DOCUMENT_ROOT; process.env.REVERSA_DOCUMENT_ROOT = root;
  t.after(async () => { if (env === undefined) delete process.env.REVERSA_DOCUMENT_ROOT; else process.env.REVERSA_DOCUMENT_ROOT = env; await fs.rm(root, { recursive: true, force: true }); });
  const authz = require('../lib/authz'), tax = require('../lib/domain/tax');
  const org = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', client = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
  t.mock.method(authz, 'context', async (req) => {
    if (!req.headers.cookie) throw new authz.HttpError(401, 'UNAUTHENTICATED', 'Sessão necessária.');
    return { organization: { id: org }, user: { id: org }, role: 'viewer' };
  });
  t.mock.method(tax, 'getTaxpayer', async (ctx, id) => { if (id !== client) throw new authz.HttpError(404, 'NOT_FOUND', 'x'); return { taxpayer: { id, legal_name: 'Cliente X', cnpj: '11222333000181' } }; });
  const store = require('../lib/document-store').createStore(root);
  const ultimo = P.janela().fim.replace('-', '');
  const bytes = Buffer.from(`|0000|006|0|||01${ultimo.slice(4)}${ultimo.slice(0, 4)}|28${ultimo.slice(4)}${ultimo.slice(0, 4)}|CLIENTE X|11222333000181|\n`);
  await store.upload(org, client, { name: `PISCOFINS_${ultimo}01_${ultimo}28.txt`, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), size: bytes.length, offset: 0, data: bytes.toString('base64') });
  const routeFile = require.resolve('../api/v1/[...route]'); delete require.cache[routeFile];
  const handler = require(routeFile);
  async function call(cookie, id = client) {
    let status = 200, body;
    await handler({ method: 'GET', url: `/api/v1/taxpayers/${id}/coleta`, query: { obrigacoes: 'efd_contribuicoes' }, headers: { cookie } },
      { set statusCode(s) { status = s; }, get statusCode() { return status; }, setHeader() {}, end(b) { body = JSON.parse(b); } });
    return { status, body };
  }
  assert.equal((await call('')).status, 401);
  assert.equal((await call('x', org)).status, 404);
  const ok = await call('x');
  assert.equal(ok.status, 200);
  assert.equal(ok.body.cliente.nome, 'Cliente X');
  const efd = ok.body.plano.obrigacoes[0];
  assert.equal(efd.presentes, 1);
  assert.equal(efd.itens[59].estado, 'presente');
});
