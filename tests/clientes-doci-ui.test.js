const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('workspace expõe memória DOCI linha a linha', () => {
  const html = fs.readFileSync(require.resolve('../clientes.html'), 'utf8');
  assert.match(html, /memoriaDoci/);
  assert.match(html, /Vínculo documental/);
  assert.match(html, /PER\/DCOMP/);
});
