// Importação dos arquivos baixados pelo ReceitanetBX-Serviço (logs JSON do manual) para o dossiê.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { importar, registros } = require('../coleta/receitanetbx');
const { createStore } = require('../lib/document-store');

const ORG = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const CLIENTE = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const h = (alg, b) => crypto.createHash(alg).update(b).digest('hex');

async function ambiente(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'rv-rbx-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const dirs = { logs: path.join(base, 'logs'), downloads: path.join(base, 'downloads'), docs: path.join(base, 'docs') };
  for (const d of Object.values(dirs)) await fs.mkdir(d);
  return { ...dirs, base, store: createStore(dirs.docs) };
}

test('leitor aceita lista, objeto com lista e uma linha por registro', () => {
  assert.equal(registros('[{"idpedido":1},{"idpedido":2}]').length, 2);
  assert.equal(registros('{"arquivos":[{"idpedido":1}]}').length, 1);
  assert.equal(registros('{"idpedido":1}\n{"idpedido":2}\n').length, 2);
  assert.equal(registros('').length, 0);
});

test('importa original conferido, identifica o cliente pelo CNPJ e não repete na segunda execução', async (t) => {
  const a = await ambiente(t);
  const efd = Buffer.from('|0000|006|0|||01012025|31012025|CLIENTE X|11222333000181|\n|9999|2|\n');
  const semCliente = Buffer.from('|0000|006|0|||01012025|31012025|OUTRA|99888777000166|\n');
  await fs.mkdir(path.join(a.downloads, 'pedido1'));
  await fs.writeFile(path.join(a.downloads, 'pedido1', 'EFD_CONTRIB_012025.txt'), efd);
  await fs.writeFile(path.join(a.downloads, 'OUTRA.txt'), semCliente);
  await fs.writeFile(path.join(a.logs, 'download.json'), JSON.stringify([
    { idpedido: 1, idarquivo: 10, caminhodownload: path.join(a.downloads, 'pedido1'), nome: 'EFD_CONTRIB_012025.txt', tamanho: efd.length, hash: h('sha1', efd), tipohash: 'SHA-1', ultimodownload: '2026-12-16T10:00:00' },
    { idpedido: 1, idarquivo: 11, caminhodownload: a.downloads, nome: 'OUTRA.txt', tamanho: semCliente.length, hash: h('sha256', semCliente), tipohash: 'SHA-256' }
  ]));
  const opcoes = { pastaLogs: a.logs, pastaDownloads: a.downloads, store: a.store, organizacao: ORG, clientePorCnpj: async (c) => (c === '11222333000181' ? CLIENTE : null), arquivoControle: path.join(a.logs, '.controle.json') };

  const simulado = await importar({ ...opcoes, simular: true });
  assert.equal(simulado.resumo.simulados, 1);
  assert.equal((await a.store.list(ORG, CLIENTE)).length, 0);

  const r = await importar(opcoes);
  assert.equal(r.resumo.importados, 1); assert.equal(r.resumo.pendentes, 1);
  assert.equal(r.resultados.find((x) => x.idarquivo === '11').motivo, 'CLIENTE_NAO_CADASTRADO');
  const docs = await a.store.list(ORG, CLIENTE);
  assert.equal(docs.length, 1); assert.equal(docs[0].identification.tipo, 'efd_contribuicoes'); assert.equal(docs[0].identification.competencia, '2025-01');

  const de_novo = await importar(opcoes);
  assert.equal(de_novo.resumo.importados, 0);
  assert.equal(de_novo.resumo.pendentes, 1); // o sem cliente volta a aparecer até ser cadastrado
});

test('formato do manual: log/downloads diário, uma linha por registro, md5 e caminho com o nome do arquivo', async (t) => {
  const a = await ambiente(t);
  const efd = Buffer.from('|0000|006|0|||01022025|28022025|CLIENTE X|11222333000181|\n');
  await fs.mkdir(path.join(a.logs, 'downloads'));
  await fs.writeFile(path.join(a.downloads, 'EFD_CONTRIB_022025.txt'), efd);
  await fs.writeFile(path.join(a.logs, 'downloads', '2026-12-16'), JSON.stringify({ timestamp: 1562005592, idpedido: 123456, idarquivo: 'ID1234', ultimodownload: '2026-12-16T18:25:43.511Z', nome: 'EFD_CONTRIB_022025.txt', tamanho: efd.length, caminhodownload: path.join(a.downloads, 'EFD_CONTRIB_022025.txt').replace(/\//g, '\\'), hash: h('md5', efd), tipohash: 'md5' }) + '\n');
  const r = await importar({ pastaLogs: a.logs, pastaDownloads: a.downloads, store: a.store, organizacao: ORG, clientePorCnpj: async () => CLIENTE });
  assert.equal(r.resumo.importados, 1, JSON.stringify(r.resultados));
});

test('recusa hash divergente, tamanho divergente e arquivo fora da pasta de downloads', async (t) => {
  const a = await ambiente(t);
  const bytes = Buffer.from('|0000|006|0|||01012025|31012025|CLIENTE X|11222333000181|\n');
  await fs.writeFile(path.join(a.downloads, 'ok.txt'), bytes);
  await fs.writeFile(path.join(a.base, 'fora.txt'), bytes);
  await fs.writeFile(path.join(a.logs, 'l.jsonl'), [
    { idpedido: 2, idarquivo: 1, caminhodownload: a.downloads, nome: 'ok.txt', hash: '0'.repeat(64), tipohash: 'SHA-256' },
    { idpedido: 2, idarquivo: 2, caminhodownload: a.downloads, nome: 'ok.txt', tamanho: 1 },
    { idpedido: 2, idarquivo: 3, caminhodownload: path.join(a.downloads, '..'), nome: 'fora.txt' },
    { idpedido: 2, idarquivo: 4, caminhodownload: a.downloads, nome: 'ok.txt', hash: 'abc', tipohash: 'CRC32' }
  ].map((x) => JSON.stringify(x)).join('\n'));
  const r = await importar({ pastaLogs: a.logs, pastaDownloads: a.downloads, store: a.store, organizacao: ORG, clientePorCnpj: async () => CLIENTE });
  assert.deepEqual(r.resultados.map((x) => x.motivo), ['HASH_DIVERGENTE', 'TAMANHO_DIVERGENTE', 'ARQUIVO_NAO_ENCONTRADO_NA_PASTA', 'TIPO_DE_HASH_DESCONHECIDO']);
  assert.equal((await a.store.list(ORG, CLIENTE)).length, 0);
});
