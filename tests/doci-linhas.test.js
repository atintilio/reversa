const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Motor = require('../motor-creditos');
const DociLinhas = require('../doci-linhas');

test('memória DOCI por item conserva o hash do SPED e concilia a Selic', () => {
  const linhas = DociLinhas.linhas({
    competencias: [{ competencia: '2025-01', cnpj: '05875580000184', pis: 100, cofins: 200 }],
    detalhes: [{ competencia: '2025-01', cnpjMatriz: '05875580000184', arquivo: 'EFD.txt', linha: 42, chave: 'NFe', item: '1', pis: 40, cofins: 80 }]
  }, { linhas: [{ cnpj: '05875580000184', competencia: '2025-01', pisAt: 110, cofinsAt: 220 }] }, [{ nome: 'EFD.txt', hash: 'a'.repeat(64) }]);
  assert.deepEqual(linhas, [{ competencia: '2025-01', origem: 'EFD.txt', sourceHash: 'a'.repeat(64), registro: 'C170', campo: 'VL_ITEM', linha: 42,
    documento: 'NFe', item: '1', cstPis: undefined, cstCofins: undefined, cfop: undefined, pis: 40, cofins: 80, atualizado: 132 }]);
});

test('memória DOCI não leva linhas fora do recorte de cinco anos', () => {
  const linhas = DociLinhas.linhas({ detalhes: [
    { competencia: '2020-01', arquivo: 'antigo.txt', linha: 1, pis: 100, cofins: 200, possivelmentePrescrito: true },
    { competencia: '2025-01', arquivo: 'recente.txt', linha: 2, pis: 10, cofins: 20, possivelmentePrescrito: false }
  ] });
  assert.deepEqual(linhas.map((l) => l.origem), ['recente.txt']);
});

const pasta = process.env.REVERSA_EFD_TEST_DIR;
test('reprocessamento real conserva uma linha por item apurado e concilia total da tese', { skip: !pasta }, () => {
  const arquivos = fs.readdirSync(pasta).filter((n) => /\.txt$/i.test(n)).map((nome) => ({
    nome, texto: fs.readFileSync(path.join(pasta, nome), 'latin1'), hash: crypto.createHash('sha256').update(fs.readFileSync(path.join(pasta, nome))).digest('hex')
  }));
  const res = Motor.apurar(arquivos.map((a) => Motor.lerEfdContribuicoes(a.texto, a.nome)), { hoje: new Date('2026-11-27T15:00:00Z') });
  const linhas = res.teses.flatMap((t) => DociLinhas.linhas(t, null, arquivos));
  const totalLinhas = linhas.reduce((s, l) => s + l.pis + l.cofins, 0);
  const totalTeses = res.teses.reduce((s, t) => s + t.totalNoPrazo.pis + t.totalNoPrazo.cofins, 0);
  assert.equal(totalLinhas, totalTeses);
  assert.ok(linhas.every((l) => /^[a-f0-9]{64}$/.test(l.sourceHash)));
  assert.ok(linhas.every((l) => l.registro === 'C170' && l.campo === 'VL_ITEM' && l.documento));
});
