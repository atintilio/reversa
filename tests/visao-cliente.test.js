// Comportamento: a versão do cliente não omite nenhuma tese aplicável e aplica os rótulos editados.
const test = require('node:test');
const assert = require('node:assert/strict');
const { visaoGrupos, SEG_DE_ROTULO } = require('../lib/relatorio.js');

const grupos = [{ id: 'fiscal', teses: [
  { id: 'T001', nome: 'provável', seguranca: 'verde' },
  { id: 'T002', nome: 'possível', seguranca: 'amarelo' },
  { id: 'T007', nome: 'remota', seguranca: 'vermelho' },
  { id: 'T062', nome: 'remota oculta antes', seguranca: 'vermelho' },
] }];

test('versão do cliente mantém todas as teses, inclusive remotas e as antes ocultas', () => {
  const v = visaoGrupos(grupos, false, {});
  const ids = v[0].teses.map((t) => t.id).sort();
  assert.deepEqual(ids, ['T001', 'T002', 'T007', 'T062']);
});

test('versão interna também mantém todas as teses com o risco original', () => {
  const v = visaoGrupos(grupos, true, {});
  assert.equal(v[0].teses.length, 4);
  assert.equal(v[0].teses.find((t) => t.id === 'T007').seguranca, 'vermelho');
});

test('rótulo editado pelo responsável substitui o risco na versão do cliente', () => {
  const v = visaoGrupos(grupos, false, { T001: 'remoto', T007: 'provavel' });
  assert.equal(v[0].teses.find((t) => t.id === 'T001').seguranca, 'vermelho');
  assert.equal(v[0].teses.find((t) => t.id === 'T007').seguranca, 'verde');
  assert.equal(v[0].teses.length, 4, 'editar rótulo não remove tese');
});

test('rótulo inválido é ignorado e o risco original é mantido', () => {
  const v = visaoGrupos(grupos, false, { T002: 'bogus' });
  assert.equal(v[0].teses.find((t) => t.id === 'T002').seguranca, 'amarelo');
});

test('mapa de rótulos cobre os três níveis', () => {
  assert.deepEqual(SEG_DE_ROTULO, { provavel: 'verde', possivel: 'amarelo', remoto: 'vermelho' });
});

// Seção "Cruzamentos entre documentos" do relatório. Dados sintéticos: nenhum número real.
const { gerar, resumoCruzamentos } = require('../lib/relatorio.js');
const { cruzamentosDoCliente } = require('../lib/domain/cruzamentos-painel.js');
const CLIENTE_SINTETICO = { legalName: 'EMPRESA EXEMPLO LTDA', cnpj: '11222333000181' };
const CNPJ_SINTETICO = '11222333000181';

test('cruzamentos sem fonte: o texto do relatório diz sem fonte e traz o motivo', () => {
  const itens = resumoCruzamentos(cruzamentosDoCliente({ cliente: CLIENTE_SINTETICO, fontes: {} }));
  assert.equal(itens.length, 8);
  assert.ok(itens.every((i) => i.rotulo === 'sem fonte'));
  assert.match(itens[0].linhas[0], /^Sem fonte: DCTFWeb consolidada não informada/);
});

test('com fontes sintéticas, a classificação de cada cruzamento aparece no texto', () => {
  const fontes = {
    dctfs: [{ cnpj: CNPJ_SINTETICO, competencia: '2026-03', debitos: [{ codigo: '6912-01', valor: 1000 }] }],
    darfs: [{ cnpj: CNPJ_SINTETICO, codigoReceita: '5856', principal: 10, periodo: { ano: 2026, mes: 2 } }]
  };
  const itens = resumoCruzamentos(cruzamentosDoCliente({ cliente: CLIENTE_SINTETICO, fontes }));
  const dctfDarf = itens.find((i) => i.nome.startsWith('DCTFWeb x DARF'));
  assert.equal(dctfDarf.situacao, 'com_diferencas');
  assert.equal(dctfDarf.rotulo, 'divergente');
  assert.equal(dctfDarf.linhas[0], '0 item(ns) conferido(s); 2 com diferença.');
  assert.ok(dctfDarf.linhas.some((l) => /sem_darf|darf_sem_dctf/.test(l)), 'diferenças listadas por referência');
  // Cruzamento sem a segunda fonte continua sem fonte, sem inventar diferença.
  const eCf = itens.find((i) => i.nome.startsWith('DARF x ECF'));
  assert.equal(eCf.rotulo, 'sem fonte');
  assert.ok(!eCf.linhas.some((l) => /diferença \(/.test(l)));
});

test('cruzamento que confere aparece como confere', () => {
  const fontes = {
    dctfs: [{ cnpj: CNPJ_SINTETICO, competencia: '2026-03', debitos: [{ codigo: '6912-01', valor: 1000 }] }],
    darfs: [{ cnpj: CNPJ_SINTETICO, codigoReceita: '6912', principal: 1000, periodo: { ano: 2026, mes: 3 } }]
  };
  const itens = resumoCruzamentos(cruzamentosDoCliente({ cliente: CLIENTE_SINTETICO, fontes }));
  assert.equal(itens.find((i) => i.nome.startsWith('DCTFWeb x DARF')).rotulo, 'confere');
});

test('resumoCruzamentos aceita o objeto do painel ou a lista direta, e lista vazia não quebra', () => {
  const r = cruzamentosDoCliente({ cliente: CLIENTE_SINTETICO, fontes: {} });
  assert.equal(resumoCruzamentos(r).length, resumoCruzamentos(r.cruzamentos).length);
  assert.deepEqual(resumoCruzamentos([]), []);
  assert.deepEqual(resumoCruzamentos(undefined), []);
});

const contarPaginas = (pdf) => (pdf.toString('latin1').match(/\/Type \/Page[^s]/g) || []).length;

test('relatório sem cruzamentos continua gerando um PDF', async () => {
  const pdf = await gerar({ cliente: CLIENTE_SINTETICO, grupos: [], motor: [], agente: null, versao: 'cliente' });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});

test('relatório com cruzamentos ganha a seção; com fontes sintéticas também gera', async () => {
  const base = await gerar({ cliente: CLIENTE_SINTETICO, grupos: [], motor: [], agente: null, versao: 'cliente' });
  const semFonte = await gerar({ cliente: CLIENTE_SINTETICO, grupos: [], motor: [], agente: null, versao: 'cliente', cruzamentos: cruzamentosDoCliente({ cliente: CLIENTE_SINTETICO, fontes: {} }) });
  const comFonte = await gerar({ cliente: CLIENTE_SINTETICO, grupos: [], motor: [], agente: null, versao: 'cliente', cruzamentos: cruzamentosDoCliente({ cliente: CLIENTE_SINTETICO, fontes: {
    dctfs: [{ cnpj: CNPJ_SINTETICO, competencia: '2026-03', debitos: [{ codigo: '6912-01', valor: 1000 }] }],
    darfs: [{ cnpj: CNPJ_SINTETICO, codigoReceita: '6912', principal: 1000, periodo: { ano: 2026, mes: 3 } }]
  } }) });
  assert.equal(semFonte.subarray(0, 5).toString(), '%PDF-');
  assert.equal(comFonte.subarray(0, 5).toString(), '%PDF-');
  assert.ok(contarPaginas(semFonte) > contarPaginas(base), 'a seção acrescenta páginas');
  assert.equal(contarPaginas(comFonte), contarPaginas(semFonte), 'mesma estrutura com ou sem fontes');
});
