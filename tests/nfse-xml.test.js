// Leitor de NFS-e (nfse-xml.js) em XML ABRASF 2.x sintético. Premissa: layout a validar com amostras reais.
const test = require('node:test');
const assert = require('node:assert/strict');
const { lerNfseXml } = require('../lib/domain/nfse-xml.js');

const CNPJ_PREST = '12345678000195';
const CNPJ_TOM = '98765432000110';

// Monta CompNfse sintético. Valores ausentes (null) não são escritos no XML.
function nfseXml(o) {
  const v = Object.assign({ ValorServicos: '1000.00', ValorIss: '50.00', ValorPis: '6.50', ValorCofins: '30.00', ValorIr: '15.00', ValorCsll: '10.00', ValorInss: null }, o.valores || {});
  const campos = Object.keys(v).filter(function (k) { return v[k] !== null; }).map(function (k) { return '<' + k + '>' + v[k] + '</' + k + '>'; }).join('');
  const p = o.ns ? o.ns + ':' : '';
  const tomador = o.tomador === null ? '' :
    '<' + p + 'TomadorServico><' + p + 'IdentificacaoTomador><' + p + 'CpfCnpj><' + p + 'Cnpj>' + (o.tomador || CNPJ_TOM) + '</' + p + 'Cnpj></' + p + 'CpfCnpj></' + p + 'IdentificacaoTomador><' + p + 'RazaoSocial>TOMADOR SINTETICO</' + p + 'RazaoSocial></' + p + 'TomadorServico>';
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<' + p + 'CompNfse xmlns:' + (o.ns || 'ns') + '="http://www.abrasf.org.br/nfse.xsd">' +
    '<' + p + 'Nfse><' + p + 'InfNfse>' +
    '<' + p + 'Numero>' + (o.numero || '501') + '</' + p + 'Numero>' +
    '<' + p + 'CodigoVerificacao>SINTETICO1</' + p + 'CodigoVerificacao>' +
    '<' + p + 'DataEmissao>' + (o.data || '2024-03-10T09:00:00') + '</' + p + 'DataEmissao>' +
    '<' + p + 'PrestadorServico><' + p + 'IdentificacaoPrestador><' + p + 'CpfCnpj><' + p + 'Cnpj>' + (o.prestador || CNPJ_PREST) + '</' + p + 'Cnpj></' + p + 'CpfCnpj></' + p + 'IdentificacaoPrestador><' + p + 'RazaoSocial>PRESTADOR SINTETICO</' + p + 'RazaoSocial></' + p + 'PrestadorServico>' +
    tomador +
    '<' + p + 'Servico><' + p + 'Valores>' + campos + '</' + p + 'Valores>' +
    (o.issRetido === null ? '' : '<' + p + 'IssRetido>' + (o.issRetido === undefined ? '1' : o.issRetido) + '</' + p + 'IssRetido>') +
    '<' + p + 'ItemListaServico>1.07</' + p + 'ItemListaServico><' + p + 'CodigoTributacaoMunicipio>107</' + p + 'CodigoTributacaoMunicipio>' +
    '</' + p + 'Servico></' + p + 'InfNfse></' + p + 'Nfse></' + p + 'CompNfse>';
}

test('NFSE-001 ABRASF com ISS retido: lê número, data, CNPJs, valores e retenções federais', () => {
  const r = lerNfseXml(nfseXml({}));
  assert.deepEqual(r.avisos, []);
  assert.equal(r.notas.length, 1);
  const n = r.notas[0];
  assert.equal(n.numero, '501');
  assert.equal(n.codigoVerificacao, 'SINTETICO1');
  assert.equal(n.dataEmissao, '2024-03-10');
  assert.equal(n.prestadorCnpj, CNPJ_PREST);
  assert.equal(n.tomadorCnpj, CNPJ_TOM);
  assert.equal(n.codigoServico, '1.07');
  assert.equal(n.codigoTributacaoMunicipio, '107');
  assert.equal(n.issRetido, true);
  assert.deepEqual(n.valores, { vServicos: 1000, vIss: 50, vIssRetido: 50, vPisRet: 6.5, vCofinsRet: 30, vIrRet: 15, vCsllRet: 10, vInssRet: null });
});

test('NFSE-002 nota sem retenções (IssRetido = 2 e sem PIS/COFINS/IR/CSLL/INSS): retenções ficam null, ISS retido zero', () => {
  const r = lerNfseXml(nfseXml({ issRetido: '2', valores: { ValorPis: null, ValorCofins: null, ValorIr: null, ValorCsll: null } }));
  assert.deepEqual(r.avisos, []);
  const n = r.notas[0];
  assert.equal(n.issRetido, false);
  assert.equal(n.valores.vIss, 50);
  assert.equal(n.valores.vIssRetido, 0);
  assert.equal(n.valores.vPisRet, null);
  assert.equal(n.valores.vCofinsRet, null);
  assert.equal(n.valores.vIrRet, null);
  assert.equal(n.valores.vCsllRet, null);
});

test('NFSE-003 tolerante a namespace com prefixo e a ValorIssRetido explícito', () => {
  const xml = nfseXml({ ns: 'nfse', valores: { ValorIssRetido: '48.75' } });
  const n = lerNfseXml(xml).notas[0];
  assert.equal(n.numero, '501');
  assert.equal(n.prestadorCnpj, CNPJ_PREST);
  assert.equal(n.valores.vServicos, 1000);
  assert.equal(n.valores.vIssRetido, 48.75);
});

test('NFSE-004 nota sem CNPJ do tomador: lê a nota e gera aviso', () => {
  const r = lerNfseXml(nfseXml({ tomador: null, numero: '777' }));
  assert.equal(r.notas.length, 1);
  assert.equal(r.notas[0].tomadorCnpj, null);
  assert.equal(r.notas[0].tomadorCpf, null);
  assert.equal(r.notas[0].prestadorCnpj, CNPJ_PREST);
  assert.equal(r.avisos.length, 1);
  assert.match(r.avisos[0], /NFS-e 777 sem CNPJ do tomador/);
});

test('NFSE-005 tomador pessoa física: lê o CPF e não gera aviso de CNPJ ausente', () => {
  const xml = nfseXml({}).replace('<Cnpj>' + CNPJ_TOM + '</Cnpj>', '<Cpf>12345678909</Cpf>');
  const r = lerNfseXml(xml);
  assert.equal(r.notas[0].tomadorCnpj, null);
  assert.equal(r.notas[0].tomadorCpf, '12345678909');
  assert.deepEqual(r.avisos, []);
});

test('NFSE-006 sem bloco InfNfse gera aviso e nenhuma nota', () => {
  const r = lerNfseXml('<outro><x>1</x></outro>');
  assert.equal(r.notas.length, 0);
  assert.match(r.avisos[0], /InfNfse/);
});

test('NFSE-007 valor com vírgula decimal gera aviso e fica null', () => {
  const r = lerNfseXml(nfseXml({ valores: { ValorServicos: '1.000,00' } }));
  assert.equal(r.notas[0].valores.vServicos, null);
  assert.match(r.avisos.join(' '), /ValorServicos/);
});

test('NFSE-008 lote com duas notas, cada uma com seu número', () => {
  const lote = '<ListaNfse>' + nfseXml({ numero: '1' }).replace(/<\?xml[^>]*\?>/, '') + nfseXml({ numero: '2', issRetido: '2' }).replace(/<\?xml[^>]*\?>/, '') + '</ListaNfse>';
  const r = lerNfseXml(lote);
  assert.deepEqual(r.notas.map((n) => n.numero), ['1', '2']);
  assert.equal(r.notas[1].issRetido, false);
});
