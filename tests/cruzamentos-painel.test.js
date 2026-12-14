// Painel de cruzamentos do cliente. Dados sintéticos: nenhum número real.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { cruzamentosDoCliente, DEFINICOES } = require('../lib/domain/cruzamentos-painel');

const CNPJ = '11222333000181';
const CLIENTE = { id: 'c1', legalName: 'EMPRESA EXEMPLO LTDA', cnpj: CNPJ };
const porId = (r, id) => r.cruzamentos.find((c) => c.id === id);

test('sem nenhuma fonte, todo cruzamento sai como sem_fonte com motivo e sem diferenças', () => {
  const r = cruzamentosDoCliente({ cliente: CLIENTE, fontes: {} });
  assert.equal(r.cruzamentos.length, DEFINICOES.length);
  for (const c of r.cruzamentos) {
    assert.equal(c.situacao, 'sem_fonte', c.id);
    assert.ok(c.motivo && c.motivo.length > 0, `motivo de ${c.id}`);
    assert.deepEqual(c.diferencas, []);
  }
  assert.equal(r.cliente.legalName, 'EMPRESA EXEMPLO LTDA');
});

test('lista vazia conta como fonte ausente', () => {
  const r = cruzamentosDoCliente({ cliente: CLIENTE, fontes: { dctfs: [], darfs: [] } });
  const c = porId(r, 'dctf_darf');
  assert.equal(c.situacao, 'sem_fonte');
  assert.match(c.motivo, /DCTFWeb consolidada não informada/);
  assert.match(c.motivo, /DARFs pagas não informada/);
});

test('fonte parcial: cruzamento sem a segunda fonte aponta qual falta', () => {
  const dctfs = [{ cnpj: CNPJ, competencia: '2026-03', debitos: [{ codigo: '6912-01', valor: 1000 }] }];
  const r = cruzamentosDoCliente({ cliente: CLIENTE, fontes: { dctfs } });
  const c = porId(r, 'dctf_darf');
  assert.equal(c.situacao, 'sem_fonte');
  assert.match(c.motivo, /DARFs pagas não informada/);
  assert.doesNotMatch(c.motivo, /DCTFWeb consolidada/);
});

test('DCTFWeb e DARF batendo geram situação confere sem diferenças', () => {
  const fontes = {
    dctfs: [{ cnpj: CNPJ, competencia: '2026-03', debitos: [{ codigo: '6912-01', valor: 1000 }] }],
    darfs: [{ cnpj: CNPJ, codigoReceita: '6912', principal: 1000, periodo: { ano: 2026, mes: 3 } }]
  };
  const c = porId(cruzamentosDoCliente({ cliente: CLIENTE, fontes }), 'dctf_darf');
  assert.equal(c.situacao, 'confere');
  assert.equal(c.conferidos, 1);
  assert.deepEqual(c.diferencas, []);
});

test('DCTFWeb sem DARF aparece como diferença com aviso', () => {
  const fontes = {
    dctfs: [{ cnpj: CNPJ, competencia: '2026-03', debitos: [{ codigo: '6912-01', valor: 1000 }] }],
    darfs: [{ cnpj: CNPJ, codigoReceita: '5856', principal: 10, periodo: { ano: 2026, mes: 2 } }]
  };
  const c = porId(cruzamentosDoCliente({ cliente: CLIENTE, fontes }), 'dctf_darf');
  assert.equal(c.situacao, 'com_diferencas');
  const situacoes = c.diferencas.map((d) => d.situacao).sort();
  assert.deepEqual(situacoes, ['darf_sem_dctf', 'sem_darf']);
  assert.ok(c.diferencas.every((d) => d.avisos.length > 0));
});

test('ECD e ECF iguais: confere; campo divergente vira diferença', () => {
  const ecd = { cnpj: CNPJ, empresa: 'EMPRESA EXEMPLO LTDA', ini: '2025-01-01', fin: '2025-12-31' };
  const ecfOk = { cnpj: CNPJ, empresa: 'empresa exemplo ltda', ano: 2025, dtIni: '2025-01-01', dtFin: '2025-12-31' };
  const ok = porId(cruzamentosDoCliente({ cliente: CLIENTE, fontes: { ecd, ecf: [ecfOk] } }), 'ecd_ecf');
  assert.equal(ok.situacao, 'confere');
  assert.ok(ok.avisos.length > 0, 'campos não comparados pelos motores viram aviso');
  assert.ok(ok.avisos.every((a) => /Não comparado/.test(a)));

  const ecfDiff = { ...ecfOk, empresa: 'OUTRA EMPRESA', dtFin: '2025-06-30' };
  const dif = porId(cruzamentosDoCliente({ cliente: CLIENTE, fontes: { ecd, ecf: [ecfDiff] } }), 'ecd_ecf');
  assert.equal(dif.situacao, 'com_diferencas');
  assert.deepEqual(dif.diferencas.map((d) => d.referencia).sort(), ['empresa', 'periodo_fim']);
});

test('mais de uma ECF não é escolhida pelo painel: sai como sem_fonte', () => {
  const ecd = { cnpj: CNPJ, empresa: 'X', ini: '2025-01-01', fin: '2025-12-31' };
  const ecf = { cnpj: CNPJ, empresa: 'X', ano: 2025, dtIni: '2025-01-01', dtFin: '2025-12-31' };
  const c = porId(cruzamentosDoCliente({ cliente: CLIENTE, fontes: { ecd, ecf: [ecf, ecf] } }), 'ecd_ecf');
  assert.equal(c.situacao, 'sem_fonte');
  assert.match(c.motivo, /Mais de uma ECF/);
});

test('NF-e exige ao menos uma EFD; sem EFD sai como sem_fonte', () => {
  const nfes = [{ chave: '1'.repeat(44) }];
  const c = porId(cruzamentosDoCliente({ cliente: CLIENTE, fontes: { nfes } }), 'nfe_efd');
  assert.equal(c.situacao, 'sem_fonte');
  assert.match(c.motivo, /EFD-ICMS\/IPI ou EFD-Contribuições não informada/);
});

test('Reinf sem leitor no repositório fica sem_fonte; com estrutura normalizada compara', () => {
  const semReinf = porId(cruzamentosDoCliente({ cliente: CLIENTE, fontes: {} }), 'reinf_dctf');
  assert.equal(semReinf.situacao, 'sem_fonte');

  // Alterado: o painel agora compara só os códigos da Lei 9.711/98 (1141-06, 1162-01) na DCTFWeb.
  // O código 5952 anterior não é retenção da Lei 9.711 e passou a ficar de fora.
  const fontes = {
    reinf: [{ cnpj: CNPJ, competencia: '2026-03', retencoes: [{ codigo: '1162-01', valor: 100 }] }],
    dctfs: [{ cnpj: CNPJ, competencia: '2026-03', debitos: [{ codigo: '1162-01', valor: 100 }] }]
  };
  const c = porId(cruzamentosDoCliente({ cliente: CLIENTE, fontes }), 'reinf_dctf');
  assert.equal(c.situacao, 'confere');
});

test('painel Reinf x DCTFWeb ignora débitos que não são retenção da Lei 9.711/98', () => {
  const fontes = {
    reinf: [{ cnpj: CNPJ, competencia: '2026-03', retencoes: [{ codigo: '1162-01', valor: 100 }] }],
    dctfs: [{ cnpj: CNPJ, competencia: '2026-03', debitos: [{ codigo: '1162-01', valor: 100 }, { codigo: '1708-06', valor: 900 }] }]
  };
  const c = porId(cruzamentosDoCliente({ cliente: CLIENTE, fontes }), 'reinf_dctf');
  assert.equal(c.situacao, 'confere');
  assert.equal(c.diferencas.length, 0);
});

test('codigosRetencaoLei9711 devolve cópia mutável dos códigos 1141-06 e 1162-01', () => {
  const { codigosRetencaoLei9711, RETENCAO_LEI_9711 } = require('../lib/domain/codigos-dctf');
  const a = codigosRetencaoLei9711();
  assert.deepEqual(a, ['1141-06', '1162-01']);
  a.push('9999-99');
  assert.deepEqual(codigosRetencaoLei9711(), ['1141-06', '1162-01']);
  assert.deepEqual([...RETENCAO_LEI_9711], ['1141-06', '1162-01']);
});

test('cruzarReinfComDctf sem opcoes mantém o comportamento padrão (soma todos os débitos do mês)', () => {
  const { cruzarReinfComDctf } = require('../lib/domain/cruz-reinf-dctf');
  const r = cruzarReinfComDctf({
    reinf: [{ cnpj: CNPJ, competencia: '2026-03', retencoes: [{ codigo: '1162-01', valor: 100 }] }],
    dctfs: [{ cnpj: CNPJ, competencia: '2026-03', debitos: [{ codigo: '1162-01', valor: 100 }, { codigo: '1708-06', valor: 900 }] }],
  });
  assert.equal(r.resultados[0].valorDctf, 1000);
  assert.equal(r.resultados[0].classificacao, 'dctf_maior');
});

test('resposta inclui o nome de cada cruzamento para a tela', () => {
  const r = cruzamentosDoCliente({ cliente: CLIENTE, fontes: {} });
  assert.ok(r.cruzamentos.every((c) => typeof c.nome === 'string' && c.nome.length > 0));
});

test('clientes.html tem a seção e busca o endpoint de cruzamentos', () => {
  const html = fs.readFileSync(require.resolve('../clientes.html'), 'utf8');
  assert.match(html, /Cruzamentos entre documentos/);
  assert.match(html, /\/cruzamentos'/);
  assert.match(html, /id="p-cruzamentos"/);
});
