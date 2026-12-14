// Cruzamento de NFS-e (nfse-xml.js) com registros A100 da EFD-Contribuições (cruz-nfse-efd.js). XMLs e registros sintéticos.
const test = require('node:test');
const assert = require('node:assert/strict');
const { lerNfseXml } = require('../lib/domain/nfse-xml.js');
const { cruzarNfseComEfd } = require('../lib/domain/cruz-nfse-efd.js');

const CNPJ_PREST = '12345678000195';
const CNPJ_TOM = '98765432000110';

// NFS-e ABRASF sintética (ISS retido, PIS 6,50 e COFINS 30,00 retidos, valor 1000,00).
function nfseXml(o) {
  const v = Object.assign({ ValorServicos: '1000.00', ValorIss: '50.00', ValorPis: '6.50', ValorCofins: '30.00' }, o.valores || {});
  const campos = Object.keys(v).filter(function (k) { return v[k] !== null; }).map(function (k) { return '<' + k + '>' + v[k] + '</' + k + '>'; }).join('');
  const tomador = o.tomador === null ? '' : '<TomadorServico><IdentificacaoTomador><CpfCnpj><Cnpj>' + (o.tomador || CNPJ_TOM) + '</Cnpj></CpfCnpj></IdentificacaoTomador></TomadorServico>';
  return '<CompNfse><Nfse><InfNfse>' +
    '<Numero>' + (o.numero || '501') + '</Numero><DataEmissao>2024-03-10T09:00:00</DataEmissao>' +
    '<PrestadorServico><IdentificacaoPrestador><CpfCnpj><Cnpj>' + (o.prestador || CNPJ_PREST) + '</Cnpj></CpfCnpj></IdentificacaoPrestador></PrestadorServico>' +
    tomador +
    '<Servico><Valores>' + campos + '</Valores><IssRetido>' + (o.issRetido || '1') + '</IssRetido><ItemListaServico>1.07</ItemListaServico></Servico>' +
    '</InfNfse></Nfse></CompNfse>';
}

// Registro A100 normalizado (contrato de efd.servicos). Campos padrão batem com nfseXml().
function a100(o) {
  return Object.assign({ linha: 30, chave: '', numero: '501', serie: '1', cnpjPart: CNPJ_PREST, codSit: '00',
    vlDoc: 1000, vlIss: 50, vlPisRet: 6.5, vlCofinsRet: 30 }, o);
}

const nfses = (xml) => lerNfseXml(xml).notas;

test('NFSE-C001 confere: ISS retido e retenções de PIS/COFINS batem com o A100', () => {
  const r = cruzarNfseComEfd({ nfses: nfses(nfseXml({})), efd: { servicos: [a100({})] } });
  assert.equal(r.itens.length, 1);
  const it = r.itens[0];
  assert.equal(it.status, 'confere');
  assert.equal(it.criterio, 'numero_cnpj');
  assert.deepEqual(it.naoComparados, []);
  assert.equal(it.efd.valores.vlPisRet, 6.5);
  assert.equal(r.resumo.confere, 1);
  assert.deepEqual(r.lacunas, []);
});

test('NFSE-C002 sem retenções: PIS/COFINS retidos ausentes no XML ficam não comparados, sem divergência', () => {
  const xml = nfseXml({ issRetido: '2', valores: { ValorPis: null, ValorCofins: null } });
  const efd = a100({ vlPisRet: 0, vlCofinsRet: 0 });
  const r = cruzarNfseComEfd({ nfses: nfses(xml), efd: { servicos: [efd] } });
  const it = r.itens[0];
  assert.equal(it.status, 'confere');
  assert.deepEqual(it.naoComparados.map((n) => n.campo).sort(), ['vCofinsRet', 'vPisRet']);
});

test('NFSE-C003 tolerância: diferença de R$ 0,01 confere e R$ 0,02 diverge', () => {
  const ok = cruzarNfseComEfd({ nfses: nfses(nfseXml({})), efd: { servicos: [a100({ vlDoc: 1000.01 })] } });
  assert.equal(ok.itens[0].status, 'confere');

  const div = cruzarNfseComEfd({ nfses: nfses(nfseXml({})), efd: { servicos: [a100({ vlDoc: 1000.02 })] } });
  assert.equal(div.itens[0].status, 'divergente');
  assert.deepEqual(div.itens[0].diferencas.map((d) => d.campo), ['vServicos']);
  assert.equal(div.itens[0].diferencas[0].diferenca, -0.02);
});

test('NFSE-C004 divergência de valor: vServicos diferente do VL_DOC do A100 é apontada', () => {
  const r = cruzarNfseComEfd({ nfses: nfses(nfseXml({ valores: { ValorServicos: '1500.00' } })), efd: { servicos: [a100({})] } });
  const it = r.itens[0];
  assert.equal(it.status, 'divergente');
  assert.deepEqual(it.diferencas.map((d) => d.campo), ['vServicos']);
  assert.equal(it.diferencas[0].nfse, 1500);
  assert.equal(it.diferencas[0].efd, 1000);
  assert.match(it.motivo, /vServicos/);
});

test('NFSE-C005 retenção de PIS divergente é apontada pelo campo vPisRet', () => {
  const r = cruzarNfseComEfd({ nfses: nfses(nfseXml({})), efd: { servicos: [a100({ vlPisRet: 0 })] } });
  assert.equal(r.itens[0].status, 'divergente');
  assert.deepEqual(r.itens[0].diferencas.map((d) => d.campo), ['vPisRet']);
});

test('NFSE-C006 nao_escriturada e nao_na_nfe', () => {
  const xml = nfseXml({ numero: '777' });
  const r = cruzarNfseComEfd({ nfses: nfses(xml), efd: { servicos: [a100({ numero: '501' })] } });
  const por = Object.fromEntries(r.itens.map((i) => [i.status, i]));
  assert.equal(r.resumo.nao_escriturada, 1);
  assert.equal(r.resumo.nao_na_nfe, 1);
  assert.equal(por.nao_escriturada.numero, '777');
  assert.equal(por.nao_escriturada.efd, null);
  assert.equal(por.nao_na_nfe.numero, '501');
  assert.equal(por.nao_na_nfe.nfse, null);
});

test('NFSE-C007 A100 com COD_SIT 02 (cancelado) e NFS-e existente diverge pelo COD_SIT', () => {
  const r = cruzarNfseComEfd({ nfses: nfses(nfseXml({})), efd: { servicos: [a100({ codSit: '02', vlDoc: 0, vlIss: 0, vlPisRet: 0, vlCofinsRet: 0 })] } });
  assert.equal(r.itens[0].status, 'divergente');
  assert.match(r.itens[0].motivo, /COD_SIT 02/);
});

test('NFSE-C008 A100 cancelado sem NFS-e não entra como nao_na_nfe', () => {
  const r = cruzarNfseComEfd({ nfses: [], efd: { servicos: [a100({ codSit: '02' })] } });
  assert.equal(r.resumo.nao_na_nfe, 0);
  assert.equal(r.resumo.ignorados.cancelados, 1);
});

test('NFSE-C009 nota sem CNPJ do tomador casa pelo CNPJ do prestador e gera lacuna se ambos faltarem', () => {
  const xml = nfseXml({ tomador: null });
  const r = cruzarNfseComEfd({ nfses: nfses(xml), efd: { servicos: [a100({})] } });
  assert.equal(r.itens[0].status, 'confere');
  assert.equal(r.itens[0].criterio, 'numero_cnpj');

  const semNada = lerNfseXml(nfseXml({ tomador: null, prestador: '' })).notas;
  semNada[0].prestadorCnpj = null;
  const r2 = cruzarNfseComEfd({ nfses: semNada, efd: { servicos: [] } });
  assert.equal(r2.itens[0].status, 'nao_escriturada');
  assert.ok(r2.lacunas.some((l) => /sem CNPJ de prestador nem de tomador/.test(l)));
});

test('NFSE-C010 EFD sem VL_PIS_RET/VL_COFINS_RET: retenções não comparadas e lacuna explícita', () => {
  const efd = a100({ vlPisRet: null, vlCofinsRet: null });
  const r = cruzarNfseComEfd({ nfses: nfses(nfseXml({})), efd: { servicos: [efd] } });
  const it = r.itens[0];
  assert.equal(it.status, 'confere');
  assert.deepEqual(it.naoComparados.map((n) => n.campo).sort(), ['vCofinsRet', 'vPisRet']);
  assert.ok(r.lacunas.some((l) => /retenções de PIS\/COFINS não conferidas/.test(l)));
});

test('NFSE-C011 sem EFD-Contribuições informada: toda NFS-e é não escriturada com lacuna', () => {
  const r = cruzarNfseComEfd({ nfses: nfses(nfseXml({})), efd: {} });
  assert.equal(r.resumo.nao_escriturada, 1);
  assert.ok(r.lacunas.some((l) => /EFD-Contribuições \(A100\) não informada/.test(l)));
});

test('NFSE-C012 cada registro A100 casa com no máximo uma NFS-e', () => {
  const dup = nfses(nfseXml({})).concat(nfses(nfseXml({})));
  const r = cruzarNfseComEfd({ nfses: dup, efd: { servicos: [a100({})] } });
  assert.equal(r.resumo.confere, 1);
  assert.equal(r.resumo.nao_escriturada, 1);
});

// Adaptador do motor-creditos (A100 + 0150) para o contrato de efd.servicos. Dados sintéticos.
test('servicosDeMotorEfd converte COD_PART em CNPJ pelo 0150 e preserva retenção ausente como null', () => {
  const { servicosDeMotorEfd } = require('../lib/domain/cruz-nfse-efd.js');
  const res = {
    participantes0150: { 'P001': '11222333000181' },
    a100: [
      { linha: 7, chave: '', codPart: 'P001', codSit: '00', ser: '1', numDoc: '123', vlDoc: 1000, vlIss: 50, vlPisRet: 6.5, vlCofinsRet: null },
      { linha: 9, chave: '', codPart: 'XX99', codSit: '00', ser: '', numDoc: '5', vlDoc: 10, vlIss: 0, vlPisRet: null, vlCofinsRet: null },
    ],
  };
  const out = servicosDeMotorEfd(res);
  assert.equal(out[0].cnpjPart, '11222333000181');
  assert.equal(out[0].numero, '123');
  assert.equal(out[0].vlPisRet, 6.5);
  assert.equal(out[0].vlCofinsRet, null);
  assert.equal(out[1].cnpjPart, null, 'participante sem 0150 fica sem CNPJ, não inventado');
});
