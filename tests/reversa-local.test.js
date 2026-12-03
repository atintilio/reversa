const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');

const { criarServidor } = require('../scripts/reversa-local.js');

function requisitar(porta, caminho) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: porta, path: caminho }, (res) => {
      let corpo = '';
      res.setEncoding('utf8');
      res.on('data', (parte) => { corpo += parte; });
      res.on('end', () => resolve({ status: res.statusCode, tipo: res.headers['content-type'], corpo }));
    }).on('error', reject);
  });
}

test('servidor local expõe o diagnóstico apenas no loopback e não expõe API', async (t) => {
  const servidor = criarServidor(path.resolve(__dirname, '..'));
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  t.after(() => servidor.close());
  const porta = servidor.address().port;

  const pagina = await requisitar(porta, '/?local=1');
  assert.equal(pagina.status, 200);
  assert.match(pagina.tipo, /^text\/html/);
  assert.match(pagina.corpo, /Reversa/);

  const api = await requisitar(porta, '/api/v1/analyses');
  assert.equal(api.status, 404);
});
