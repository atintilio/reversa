const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('diagnóstico envia os detalhes do motor como linhas DOCI', () => {
  const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
  assert.match(html, /linhasDoci/);
  assert.match(html, /registro: 'C170'/);
  assert.match(html, /documento: d\.chave/);
});
