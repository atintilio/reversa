const test = require('node:test');
const assert = require('node:assert');
const C = require('../lib/domain/cruz-esocial-dctf.js');

// Dados fictícios no formato de saída de MotorEsocial.apurar (teses com porCompetencia) e de MotorDctfWeb.consolidar.
const RAIZ = '11222333';
function esocial(teses, extra) {
  return Object.assign({
    empregador: { cnpjRaiz: RAIZ, nome: 'EMPRESA TESTE' },
    periodo: { inicio: '2025-01', fim: '2025-03', competencias: 3 },
    premissas: { cpp: 0.2, terceiros: 0.058 },
    escopo: { ok: true, motivo: null },
    teses: teses
  }, extra || {});
}
const tese = (id, valores) => ({ id, porCompetencia: Object.keys(valores).sort().map((c) => ({ competencia: c, valor: valores[c], noPrazo: false })) });
const dctf = (cnpj, competencia, debitos) => ({ cnpj, competencia, erros: [], debitos });
const PREV = (valor) => ({ codigo: '1138-04', descricao: 'CP PATRONAL - CONTRIBUINTES INDIVIDUAIS', grupo: 'CONTRIBUIÇÃO PREVIDENCIÁRIA PATRONAL', valor, saldo: valor });
const IRRF = { codigo: '1708-06', descricao: 'IRRF - REMUNER SERV PRESTADOS POR PJ', grupo: 'IRRF', valor: 1039, saldo: 1039 };

function linha(r, comp, raiz = RAIZ) { return r.linhas.find((l) => l.competencia === comp && l.cnpjRaiz === raiz); }

test('confere quando eSocial e DCTFWeb batem no mesmo mês', () => {
  const es = esocial([tese('T004', { '2025-01': 1000.0 }), tese('T065', { '2025-01': 250.5 })]);
  const ds = [dctf('11222333000181', '2025-01', [PREV(1250.5)])];
  const r = C.cruzarEsocialComDctf({ esocial: es, dctfs: ds });
  const l = linha(r, '2025-01');
  assert.strictEqual(l.situacao, 'confere');
  assert.strictEqual(l.esocial, 1250.5);
  assert.strictEqual(l.dctf, 1250.5);
  assert.strictEqual(l.diferenca, 0);
  assert.deepStrictEqual(l.cnpjs, ['11222333000181']);
  assert.deepStrictEqual(l.codigosDctf, ['1138-04']);
});

test('tolerância de R$ 0,01: diferença de um centavo confere, dois centavos não', () => {
  const ds = (v) => [dctf('11222333000181', '2025-01', [PREV(v)])];
  const es = esocial([tese('T004', { '2025-01': 100 })]);
  assert.strictEqual(linha(C.cruzarEsocialComDctf({ esocial: es, dctfs: ds(100.01) }), '2025-01').situacao, 'confere');
  assert.strictEqual(linha(C.cruzarEsocialComDctf({ esocial: es, dctfs: ds(99.99) }), '2025-01').situacao, 'confere');
  assert.strictEqual(linha(C.cruzarEsocialComDctf({ esocial: es, dctfs: ds(100.02) }), '2025-01').situacao, 'dctf_maior');
  assert.strictEqual(linha(C.cruzarEsocialComDctf({ esocial: es, dctfs: ds(99.98) }), '2025-01').situacao, 'esocial_maior');
});

test('dctf_maior e esocial_maior com diferença assinada', () => {
  const es = esocial([tese('T004', { '2025-01': 800, '2025-02': 500 })]);
  const ds = [dctf('11222333000181', '2025-01', [PREV(1000)]), dctf('11222333000181', '2025-02', [PREV(300)])];
  const r = C.cruzarEsocialComDctf({ esocial: es, dctfs: ds });
  const a = linha(r, '2025-01'), b = linha(r, '2025-02');
  assert.strictEqual(a.situacao, 'dctf_maior');
  assert.strictEqual(a.diferenca, -200);
  assert.strictEqual(b.situacao, 'esocial_maior');
  assert.strictEqual(b.diferenca, 200);
  assert.strictEqual(r.resumo.dctf_maior, 1);
  assert.strictEqual(r.resumo.esocial_maior, 1);
});

test('sem_dctf: eSocial com valor e sem débito previdenciário na DCTFWeb', () => {
  const es = esocial([tese('T004', { '2025-03': 420 })]);
  const ds = [dctf('11222333000181', '2025-03', [IRRF])]; // só IRRF: não conta como previdenciário
  const r = C.cruzarEsocialComDctf({ esocial: es, dctfs: ds });
  const l = linha(r, '2025-03');
  assert.strictEqual(l.situacao, 'sem_dctf');
  assert.strictEqual(l.dctf, null);
  assert.strictEqual(l.diferenca, 420);
});

test('competência coberta pelo eSocial sem valor e sem DCTFWeb não gera linha', () => {
  const es = esocial([tese('T004', { '2025-01': 100 })]);
  const r = C.cruzarEsocialComDctf({ esocial: es, dctfs: [] });
  assert.strictEqual(linha(r, '2025-02'), undefined);
  assert.strictEqual(linha(r, '2025-01').situacao, 'sem_dctf');
});

test('sem_esocial: débito previdenciário em competência fora da cobertura do eSocial', () => {
  const es = esocial([tese('T004', { '2025-01': 100 })]);
  const ds = [dctf('11222333000181', '2024-12', [PREV(77)])];
  const r = C.cruzarEsocialComDctf({ esocial: es, dctfs: ds });
  const l = linha(r, '2024-12');
  assert.strictEqual(l.situacao, 'sem_esocial');
  assert.strictEqual(l.esocial, null);
  assert.strictEqual(l.dctf, 77);
});

test('CNPJ de outra raiz não é cruzado com o eSocial', () => {
  const es = esocial([tese('T004', { '2025-01': 100 })]);
  const ds = [dctf('99888777000161', '2025-01', [PREV(100)])];
  const r = C.cruzarEsocialComDctf({ esocial: es, dctfs: ds });
  const outra = r.linhas.find((l) => l.cnpjRaiz === '99888777');
  assert.strictEqual(outra.situacao, 'sem_esocial');
  assert.strictEqual(linha(r, '2025-01').situacao, 'sem_dctf');
});

test('filiais da mesma raiz somam na competência', () => {
  const es = esocial([tese('T004', { '2025-01': 300 })]);
  const ds = [dctf('11222333000181', '2025-01', [PREV(200)]), dctf('11222333000262', '2025-01', [PREV(100)])];
  const l = linha(C.cruzarEsocialComDctf({ esocial: es, dctfs: ds }), '2025-01');
  assert.strictEqual(l.situacao, 'confere');
  assert.deepStrictEqual(l.cnpjs, ['11222333000181', '11222333000262']);
});

test('código previdenciário por grupo, e códigos não previdenciários ficam de fora', () => {
  assert.strictEqual(C.ehPrevidenciario({ codigo: '1138-04' }), true);
  assert.strictEqual(C.ehPrevidenciario({ codigo: '9999-99', grupo: 'CONTRIBUIÇÃO PREVIDENCIÁRIA PATRONAL' }), true);
  assert.strictEqual(C.ehPrevidenciario(IRRF), false);
  const es = esocial([tese('T004', { '2025-01': 1039 })]);
  const r = C.cruzarEsocialComDctf({ esocial: es, dctfs: [dctf('11222333000181', '2025-01', [IRRF])] });
  assert.strictEqual(linha(r, '2025-01').situacao, 'sem_dctf');
});

test('teses fora do total patronal (segurado, RAT/FAP, duplicidades) não entram no eSocial', () => {
  const es = esocial([
    tese('T004', { '2025-01': 100 }),
    tese('T074', { '2025-01': 500 }), // INSS do segurado
    tese('T009', { '2025-01': 60 }),  // revisão do FAP
    tese('T092', { '2025-01': 40 })   // guia paga em duplicidade
  ]);
  const r = C.cruzarEsocialComDctf({ esocial: es, dctfs: [dctf('11222333000181', '2025-01', [PREV(100)])] });
  assert.strictEqual(linha(r, '2025-01').esocial, 100);
  assert.strictEqual(linha(r, '2025-01').situacao, 'confere');
  assert.deepStrictEqual(r.premissas.tesesUsadas, ['T004']);
});

test('eSocial bloqueado por escopo: nenhuma competência coberta, DCTFWeb vira sem_esocial', () => {
  const es = esocial([tese('T004', { '2025-01': 100 })], { escopo: { ok: false, motivo: 'regime fora do escopo (classTrib 21)' } });
  const r = C.cruzarEsocialComDctf({ esocial: es, dctfs: [dctf('11222333000181', '2025-01', [PREV(100)])] });
  assert.strictEqual(linha(r, '2025-01').situacao, 'sem_esocial');
  assert.ok(r.avisos.some((a) => /bloqueada por escopo/.test(a)));
});

test('premissas do motor são expostas e o resultado marca dependência de premissa', () => {
  const r = C.cruzarEsocialComDctf({ esocial: esocial([tese('T004', { '2025-01': 10 })]), dctfs: [] });
  assert.strictEqual(r.premissas.dependeDePremissa, true);
  assert.strictEqual(r.premissas.cpp, 0.2);
  assert.strictEqual(r.premissas.terceiros, 0.058);
  assert.strictEqual(r.tolerancia, 0.01);
  assert.ok(r.avisos.some((a) => /piso/.test(a)));
});

test('sem apuração do eSocial ou sem CNPJ raiz: avisa e não cruza', () => {
  const ds = [dctf('11222333000181', '2025-01', [PREV(100)])];
  const semEs = C.cruzarEsocialComDctf({ esocial: null, dctfs: ds });
  assert.strictEqual(linha(semEs, '2025-01').situacao, 'sem_esocial');
  assert.ok(semEs.avisos.some((a) => /Sem apuração/.test(a)));
  const semRaiz = C.cruzarEsocialComDctf({ esocial: esocial([], { empregador: {} }), dctfs: ds });
  assert.strictEqual(linha(semRaiz, '2025-01').situacao, 'sem_esocial');
  assert.ok(semRaiz.avisos.some((a) => /CNPJ raiz/.test(a)));
});

test('exporta cruzarEsocialComDctf', () => {
  assert.strictEqual(typeof C.cruzarEsocialComDctf, 'function');
  // Alterado: lista ampliada de '1138-04' para os códigos patronais do Manual DCTFWeb jan/2025, p. 76.
  assert.deepStrictEqual(C.PREV_CODIGOS, ['1138-04', '1138-01', '1646-01']);
});
