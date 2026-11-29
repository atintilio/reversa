const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('WhatsApp do aprovador é alternativa manual após o e-mail', () => {
  const html = fs.readFileSync(require.resolve('../execucao.html'), 'utf8');
  assert.match(html, /WhatsApp \(alternativo\)/);
  assert.match(html, /wa\.me/);
  assert.match(html, /não há disparo automático/);
});
