const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('diagnóstico envia os detalhes do motor como linhas DOCI', () => {
  const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
  const helper = fs.readFileSync(require.resolve('../doci-linhas'), 'utf8');
  assert.match(html, /DociLinhas\.linhas/);
  assert.match(helper, /registro: 'C170'/);
  assert.match(helper, /documento: d\.chave/);
});
