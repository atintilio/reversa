const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../lib/governance-controls');

test('T10 redige segredos, documentos e identificadores sensíveis', () => {
  const out = G.redact({ token: 'x', cnpj: 'x', nested: { password: 'y' }, ok: 'preserve' });
  assert.deepEqual(out, { token: '[redacted]', cnpj: '[redacted]', nested: { password: '[redacted]' }, ok: 'preserve' });
});

test('T10 exige isolamento por organização', () => {
  assert.equal(G.assertTenant('a', 'a'), true);
  assert.throws(() => G.assertTenant('a', 'b'), (e) => e.code === 'TENANT_MISMATCH' && e.status === 403);
});

test('T10 verifica manifesto documental por SHA-256 e versão', () => {
  const entries = [{ name: 'a.txt', content: 'abc', version: 2 }];
  assert.equal(G.verifyManifest(entries, [{ key: 'a.txt', sha256: G.sha256('abc'), version: 2 }]).ok, true);
  assert.equal(G.verifyManifest(entries, [{ key: 'a.txt', content: 'alterado', version: 2 }]).ok, false);
});
