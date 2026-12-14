// Leitor de NF-e (nfe-xml.js) e cruzamento com C100 da EFD (cruz-nfe-efd.js). XMLs sintéticos, nenhuma nota real.
const test = require('node:test');
const assert = require('node:assert/strict');
const { lerNfeXml } = require('../lib/domain/nfe-xml.js');
const { cruzarNfeComEfd } = require('../lib/domain/cruz-nfe-efd.js');

const CHAVE_A = '35240112345678000195550010000001001000001234'; // 44 dígitos sintéticos
const CHAVE_B = '35240198765432000110550010000002002000002345';
const CHAVE_C = '35240155555555000155650010000003003000003456'; // modelo 65 (NFC-e)
const CNPJ_EMIT = '12345678000195';
const CNPJ_DEST = '98765432000110';

// Monta um nfeProc sintético. Campos ausentes passam como null.
function nfeXml(o) {
  const v = Object.assign({ vNF: '1000.00', vICMS: '170.00', vIPI: '0.00', vPIS: '16.50', vCOFINS: '76.00' }, o.valores || {});
  const campos = Object.keys(v).filter(function (k) { return v[k] !== null; }).map(function (k) { return '<' + k + '>' + v[k] + '</' + k + '>'; }).join('');
  const id = o.chave === undefined ? CHAVE_A : o.chave;
  const idAttr = id === null ? '' : ' Id="NFe' + id + '"';
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">' +
    '<NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe versao="4.00"' + idAttr + '>' +
    '<ide><cUF>35</cUF><nNF>' + (o.numero || '1001') + '</nNF><serie>' + (o.serie || '1') + '</serie>' +
    '<dhEmi>' + (o.data || '2024-01-05T10:00:00-03:00') + '</dhEmi></ide>' +
    '<emit><CNPJ>' + (o.emit || CNPJ_EMIT) + '</CNPJ><xNome>EMITENTE SINTETICO</xNome></emit>' +
    (o.dest === null ? '<dest/>' : '<dest><CNPJ>' + (o.dest || CNPJ_DEST) + '</CNPJ></dest>') +
    '<det nItem="1"><prod><xProd>ITEM</xProd><vProd>1000.00</vProd></prod>' +
    '<imposto><ICMS><ICMS00><vICMS>170.00</vICMS></ICMS00></ICMS><PIS><PISAliq><vPIS>999.99</vPIS></PISAliq></PIS></imposto></det>' +
    '<total><ICMSTot>' + campos + '</ICMSTot></total>' +
    '</infNFe></NFe></nfeProc>';
}

// Registro C100 da EFD-ICMS/IPI no formato de lerEfdIcms().notas
function notaIcms(o) {
  return Object.assign({ linha: 10, indOper: '0', indEmit: '1', codPart: 'F001', codMod: '55', codSit: '00', ser: '1', numDoc: '1001',
    chave: CHAVE_A, vlDoc: 1000, vlIcms: 170, vlIpi: 0, vlBcIcms: 0, vlIcmsSt: 0, itens: [], analitico: [], ajustes: [] }, o);
}
// Itens C170 no formato de lerEfdContribuicoes().entradas
function itemContrib(o) {
  return Object.assign({ linhaDoc: 20, estab: '00000001', doc: '1001', serie: '1', chave: CHAVE_A, vlPis: 8.25, vlCofins: 38 }, o);
}

test('NFE-001 lê os campos do leiaute padrão de nfeProc/NFe/infNFe', () => {
  const r = lerNfeXml(nfeXml({}));
  assert.equal(r.avisos.length, 0);
  assert.equal(r.notas.length, 1);
  const n = r.notas[0];
  assert.equal(n.chave, CHAVE_A);
  assert.equal(n.numero, '1001');
  assert.equal(n.serie, '1');
  assert.equal(n.dataEmissao, '2024-01-05');
  assert.equal(n.emitenteCnpj, CNPJ_EMIT);
  assert.equal(n.destinatarioCnpj, CNPJ_DEST);
  assert.deepEqual(n.valores, { vNF: 1000, vICMS: 170, vIPI: 0, vPIS: 16.5, vCOFINS: 76 });
});

test('NFE-002 vPIS e vICMS dos itens não substituem os totais do ICMSTot', () => {
  const n = lerNfeXml(nfeXml({ valores: { vPIS: '16.50' } })).notas[0];
  assert.equal(n.valores.vPIS, 16.5);
  assert.notEqual(n.valores.vPIS, 999.99);
});

test('NFE-003 lote com duas NF-e e destinatário CPF', () => {
  const lote = '<enviNFe>' + nfeXml({}).replace(/<\?xml[^>]*\?>/, '') + nfeXml({ chave: CHAVE_B, dest: null, numero: '2002' }).replace(/<\?xml[^>]*\?>/, '') + '</enviNFe>';
  const r = lerNfeXml(lote);
  assert.equal(r.notas.length, 2);
  assert.equal(r.notas[1].chave, CHAVE_B);
  assert.equal(r.notas[1].destinatarioCnpj, null);
});

test('NFE-004 sem infNFe ou sem Id, e valor com formato inválido, geram aviso', () => {
  assert.equal(lerNfeXml('<outro><x>1</x></outro>').notas.length, 0);
  assert.match(lerNfeXml('<outro/>').avisos[0], /infNFe/);
  const semId = lerNfeXml(nfeXml({ chave: null }));
  assert.equal(semId.notas[0].chave, '');
  assert.match(semId.avisos.join(' '), /Id/);
  const virgula = lerNfeXml(nfeXml({ valores: { vNF: '1.000,00' } }));
  assert.equal(virgula.notas[0].valores.vNF, null);
  assert.match(virgula.avisos.join(' '), /vNF/);
});

test('NFE-005 cruzamento: confere quando ICMS, IPI, PIS e COFINS batem (chave)', () => {
  const nfe = lerNfeXml(nfeXml({})).notas;
  const efd = {
    icms: { notas: [notaIcms({})], participantes: [] },
    contribuicoes: { itens: [itemContrib({ vlPis: 10.5, vlCofins: 48 }), itemContrib({ item: '2', vlPis: 6, vlCofins: 28 })], entradas: [] }
  };
  const r = cruzarNfeComEfd({ nfes: nfe, efd });
  assert.equal(r.itens.length, 1);
  assert.equal(r.itens[0].status, 'confere');
  assert.equal(r.itens[0].criterio, 'chave');
  assert.equal(r.itens[0].efd.valores.vlPis, 16.5);
  assert.equal(r.resumo.confere, 1);
});

test('NFE-006 tolerância: diferença de R$ 0,01 confere e R$ 0,02 diverge', () => {
  const efdOk = { icms: { notas: [notaIcms({ vlDoc: 1000.01 })] } };
  const ok = cruzarNfeComEfd({ nfes: lerNfeXml(nfeXml({})).notas, efd: efdOk });
  assert.equal(ok.itens[0].status, 'confere');

  const efdDiv = { icms: { notas: [notaIcms({ vlDoc: 1000.02, vlIcms: 170 })] } };
  const div = cruzarNfeComEfd({ nfes: lerNfeXml(nfeXml({})).notas, efd: efdDiv });
  assert.equal(div.itens[0].status, 'divergente');
  assert.deepEqual(div.itens[0].diferencas.map((d) => d.campo), ['vNF']);
  assert.equal(div.itens[0].diferencas[0].diferenca, -0.02);
});

test('NFE-007 divergência em PIS (soma dos C170) e em ICMS é apontada pelo campo', () => {
  const efd = {
    icms: { notas: [notaIcms({ vlIcms: 150 })] },
    contribuicoes: { itens: [itemContrib({ vlPis: 10, vlCofins: 76 })], entradas: [] }
  };
  const r = cruzarNfeComEfd({ nfes: lerNfeXml(nfeXml({})).notas, efd });
  assert.equal(r.itens[0].status, 'divergente');
  assert.deepEqual(r.itens[0].diferencas.map((d) => d.campo).sort(), ['vICMS', 'vPIS'].sort());
});

test('NFE-008 nao_escriturada e nao_na_nfe', () => {
  const nfes = lerNfeXml(nfeXml({ chave: CHAVE_B, numero: '2002' })).notas;
  const efd = { icms: { notas: [notaIcms({ chave: CHAVE_A, numDoc: '1001' })] } };
  const r = cruzarNfeComEfd({ nfes, efd });
  const por = Object.fromEntries(r.itens.map((i) => [i.status, i]));
  assert.equal(r.resumo.nao_escriturada, 1);
  assert.equal(r.resumo.nao_na_nfe, 1);
  assert.equal(por.nao_escriturada.chave, CHAVE_B);
  assert.equal(por.nao_na_nfe.chave, CHAVE_A);
  assert.equal(por.nao_na_nfe.nfe, null);
});

test('NFE-009 registros de outro modelo e cancelados não entram como nao_na_nfe', () => {
  const efd = { icms: { notas: [
    notaIcms({ chave: CHAVE_C, codMod: '65', numDoc: '3003' }),
    notaIcms({ chave: CHAVE_B, codMod: '55', codSit: '02', vlDoc: 0, vlIcms: 0, vlIpi: 0, numDoc: '2002' })
  ] } };
  const r = cruzarNfeComEfd({ nfes: [], efd });
  assert.equal(r.resumo.nao_na_nfe, 0);
  assert.deepEqual(r.resumo.ignorados, { outroModelo: 1, cancelados: 1 });
});

test('NFE-010 nota escriturada como cancelada, mas existente na NF-e, diverge', () => {
  const efd = { icms: { notas: [notaIcms({ codSit: '02', vlDoc: 0, vlIcms: 0, vlIpi: 0 })] } };
  const r = cruzarNfeComEfd({ nfes: lerNfeXml(nfeXml({})).notas, efd });
  assert.equal(r.itens[0].status, 'divergente');
  assert.match(r.itens[0].motivo, /COD_SIT 02/);
});

test('NFE-011 sem chave: casa por emitente, número e série', () => {
  const nfes = lerNfeXml(nfeXml({ chave: null, emit: CNPJ_DEST, dest: CNPJ_EMIT, numero: '1001' })).notas;
  const efd = { icms: {
    notas: [notaIcms({ chave: '', numDoc: '1001', ser: '1', codPart: 'F9' })],
    participantes: [{ codPart: 'F9', cnpj: CNPJ_DEST }]
  } };
  const r = cruzarNfeComEfd({ nfes, efd });
  assert.equal(r.itens[0].status, 'confere');
  assert.equal(r.itens[0].criterio, 'numero_serie');
});

test('NFE-012 sem chave e sem CNPJ do participante: não casa e registra lacuna', () => {
  const nfes = lerNfeXml(nfeXml({ chave: null, numero: '1001' })).notas;
  const efd = { icms: { notas: [notaIcms({ chave: '', numDoc: '1001', codPart: 'XX' })], participantes: [] } };
  const r = cruzarNfeComEfd({ nfes, efd });
  assert.equal(r.resumo.nao_escriturada, 1);
  assert.equal(r.resumo.nao_na_nfe, 1);
  assert.ok(r.lacunas.some((l) => /sem CNPJ do participante/.test(l)));
});

test('NFE-013 sem EFD-Contribuições: PIS e COFINS ficam como não comparados, não como confere', () => {
  const r = cruzarNfeComEfd({ nfes: lerNfeXml(nfeXml({})).notas, efd: { icms: { notas: [notaIcms({})] } } });
  const it = r.itens[0];
  assert.equal(it.status, 'confere');
  assert.deepEqual(it.naoComparados.map((n) => n.campo), ['vPIS', 'vCOFINS']);
  assert.ok(r.lacunas.some((l) => /EFD-Contribuições não informada/.test(l)));
});

test('NFE-014 sem EFD-ICMS/IPI: vNF sem comparação resulta em divergente com motivo explícito', () => {
  const efd = { contribuicoes: { itens: [itemContrib({ vlPis: 16.5, vlCofins: 76 })], entradas: [] } };
  const r = cruzarNfeComEfd({ nfes: lerNfeXml(nfeXml({})).notas, efd });
  assert.equal(r.itens[0].status, 'divergente');
  assert.match(r.itens[0].motivo, /vNF sem valor escriturado/);
  assert.equal(r.itens[0].efd.fontes.contrib, true);
});

test('NFE-016 integração: saída real de lerEfdIcms (motor-efd-icms.js) casa por chave e por CNPJ', () => {
  const M = require('../motor-efd-icms.js');
  const L = (...c) => '|' + c.join('|') + '|';
  const sped = [
    L('0000', '019', '0', '01012024', '31012024', 'EMPRESA TESTE LTDA', '12345678000190', '', 'SC', '255000000', '4205407', '', '', 'A', '0'),
    L('0150', 'F001', 'FORNECEDOR SA', '01058', '98765432000110', '', '111222333', '4205407', '', 'RUA A', '10', '', 'CENTRO'),
    L('C100', '0', '1', 'F001', '55', '00', '1', '1001', CHAVE_A, '05012024', '05012024', '1000,00', '0', '0,00', '0,00', '1000,00', '9', '0,00', '0,00', '0,00', '1000,00', '170,00', '0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '0,00'),
    '|9999|'
  ].join('\n');
  const efdIcms = M.lerEfdIcms(sped, 'sintetico.txt');
  const nfes = lerNfeXml(nfeXml({ emit: '98765432000110', dest: CNPJ_EMIT })).notas;
  const r = cruzarNfeComEfd({ nfes, efd: { icms: efdIcms } });
  assert.equal(r.itens[0].status, 'confere');
  assert.equal(r.itens[0].efd.codMod, '55');
  assert.equal(r.itens[0].efd.cnpjPart, '98765432000110');

  const semChave = cruzarNfeComEfd({ nfes: lerNfeXml(nfeXml({ chave: null, emit: '98765432000110', dest: CNPJ_EMIT })).notas, efd: { icms: M.lerEfdIcms(sped.replace(CHAVE_A, ''), 'x.txt') } });
  assert.equal(semChave.itens[0].status, 'confere');
  assert.equal(semChave.itens[0].criterio, 'numero_serie');
});

test('NFE-015 cada registro escriturado casa com no máximo uma NF-e', () => {
  const nfes = lerNfeXml(nfeXml({})).notas.concat(lerNfeXml(nfeXml({})).notas);
  const r = cruzarNfeComEfd({ nfes, efd: { icms: { notas: [notaIcms({})] } } });
  assert.equal(r.resumo.confere, 1);
  assert.equal(r.resumo.nao_escriturada, 1);
});
