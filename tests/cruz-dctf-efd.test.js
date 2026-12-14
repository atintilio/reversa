// Cruzamento DCTFWeb x EFD-Contribuições (PIS 6912 e COFINS 5856) por CNPJ e competência.
// Dados fictícios: CNPJ 11.222.333/0001-81 e 44.555.666/0001-77.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/domain/cruz-dctf-efd');
const DCTF = require('../motor-dctfweb');
const CRED = require('../motor-creditos');

const CNPJ = '11222333000181';
const CNPJ2 = '44555666000177';

// Entrada já consolidada no formato de MotorDctfWeb.consolidar().
function dctf(o) {
  return Object.assign({ cnpj: CNPJ, nome: 'EMPRESA TESTE', competencia: '2025-10', debitos: [], fonte: 'XML', documentos: ['x.xml'], totalDebito: 0, totalSaldo: 0, totalRecibo: null, avisos: [] }, o);
}
// Entrada no formato de MotorCreditos.lerEfdContribuicoes() (só os campos usados pelo cruzamento).
// Valores do MotorCreditos ficam em centavos inteiros: o helper recebe reais e converte.
function efd(o) {
  const com = (reais) => { const v = Math.round(reais * 100); return { presente: true, consolidacao: { VL_TOT_CONT_REC: v }, detalhes: [], devido: v, contribuicaoPeriodo: 0, creditosDescontados: 0, receitaBruta: 0, baseCalculo: 0 }; };
  return Object.assign({
    arquivo: 'efd.txt', meta: { cnpj: CNPJ, competencia: '2025-10', retificadora: false },
    apuracaoM: { presente: true, pis: com(100), cofins: com(460) }
  }, o);
}
const semBlocoM = () => ({ presente: false, pis: { presente: false, consolidacao: null, devido: 0 }, cofins: { presente: false, consolidacao: null, devido: 0 } });

function achar(r, tributo, cnpj = CNPJ, comp = '2025-10') {
  return r.resultados.find((x) => x.tributo === tributo && x.cnpj === cnpj && x.competencia === comp);
}

test('confere: diferença de até R$ 0,01 é tolerada', () => {
  const r = C.cruzarDctfComEfd({
    dctfs: [dctf({ debitos: [{ codigo: '6912-01', valor: 100.01 }, { codigo: '5856-01', valor: 459.99 }] })],
    efd: [efd({})],
  });
  assert.equal(achar(r, 'PIS').situacao, 'confere');
  assert.equal(achar(r, 'PIS').diferenca, 0.01);
  assert.equal(achar(r, 'COFINS').situacao, 'confere');
  assert.equal(achar(r, 'COFINS').diferenca, -0.01);
  assert.deepEqual(r.resumo, { total: 2, confere: 2, dctf_maior: 0, efd_maior: 0, sem_dctf: 0, sem_efd: 0 });
});

test('dctf_maior e efd_maior acima da tolerância', () => {
  const r = C.cruzarDctfComEfd({
    dctfs: [dctf({ debitos: [{ codigo: '6912-01', valor: 100.02 }, { codigo: '5856-01', valor: 400 }] })],
    efd: [efd({})],
  });
  assert.equal(achar(r, 'PIS').situacao, 'dctf_maior');
  assert.equal(achar(r, 'PIS').diferenca, 0.02);
  assert.equal(achar(r, 'COFINS').situacao, 'efd_maior');
  assert.equal(achar(r, 'COFINS').diferenca, -60);
  assert.equal(r.resumo.dctf_maior, 1);
  assert.equal(r.resumo.efd_maior, 1);
});

test('sem_dctf: EFD com débito e nenhuma DCTFWeb do período', () => {
  const r = C.cruzarDctfComEfd({ dctfs: [], efd: [efd({})] });
  const p = achar(r, 'PIS');
  assert.equal(p.situacao, 'sem_dctf');
  assert.equal(p.efd, 100);
  assert.equal(p.dctf, null);
  assert.equal(p.diferenca, null);
  assert.match(p.faltando, /DCTFWeb não informada/);
  assert.equal(r.resumo.sem_dctf, 2);
});

test('sem_efd: DCTFWeb sem arquivo EFD da competência', () => {
  const r = C.cruzarDctfComEfd({
    dctfs: [dctf({ debitos: [{ codigo: '6912-01', valor: 100 }, { codigo: '5856-01', valor: 460 }] })],
    efd: [],
  });
  const p = achar(r, 'COFINS');
  assert.equal(p.situacao, 'sem_efd');
  assert.equal(p.dctf, 460);
  assert.equal(p.efd, null);
  assert.match(p.faltando, /EFD-Contribuições não informada/);
});

test('sem_efd com a causa: arquivo EFD sem registro M200/M600 não tem débito utilizável', () => {
  const sem = efd({ arquivo: 'sem-m.txt', apuracaoM: semBlocoM() });
  const r = C.cruzarDctfComEfd({
    dctfs: [dctf({ debitos: [{ codigo: '6912-01', valor: 100 }, { codigo: '5856-01', valor: 460 }] })],
    efd: [sem],
  });
  const p = achar(r, 'PIS');
  assert.equal(p.situacao, 'sem_efd');
  assert.match(p.faltando, /sem débito utilizável de PIS: falta o registro M200/);
  assert.match(achar(r, 'COFINS').faltando, /falta o registro M600/);
});

test('código ausente na DCTFWeb do período conta como zero, com observação', () => {
  const r = C.cruzarDctfComEfd({
    dctfs: [dctf({ debitos: [{ codigo: '5856-01', valor: 460 }] })],
    efd: [efd({ apuracaoM: { presente: true, pis: { presente: true, consolidacao: { VL_TOT_CONT_REC: 0 }, devido: 0 }, cofins: efd({}).apuracaoM.cofins } })],
  });
  const p = achar(r, 'PIS');
  assert.equal(p.dctf, 0);
  assert.equal(p.efd, 0);
  assert.equal(p.situacao, 'confere');
  assert.match(p.observacoes.join(' '), /Código 6912 não consta na DCTFWeb/);
});

test('recibo sem detalhe por código não serve de DCTFWeb (fonte null)', () => {
  const r = C.cruzarDctfComEfd({
    dctfs: [dctf({ fonte: null, debitos: [], totalRecibo: 560, avisos: ['Só o recibo foi enviado.'] })],
    efd: [efd({})],
  });
  const p = achar(r, 'PIS');
  assert.equal(p.situacao, 'sem_dctf');
  assert.match(p.faltando, /Só o recibo da DCTFWeb/);
  assert.ok(p.observacoes.includes('Só o recibo foi enviado.'));
});

test('dois arquivos EFD para a mesma competência: vale a retificadora', () => {
  const orig = efd({ arquivo: 'orig.txt', apuracaoM: { presente: true, pis: { presente: true, consolidacao: { VL_TOT_CONT_REC: 9000 }, devido: 9000 }, cofins: efd({}).apuracaoM.cofins } });
  const retif = efd({ arquivo: 'retif.txt', meta: { cnpj: CNPJ, competencia: '2025-10', retificadora: true } });
  const r = C.cruzarDctfComEfd({ dctfs: [dctf({ debitos: [{ codigo: '6912-01', valor: 100 }] })], efd: [orig, retif] });
  assert.equal(achar(r, 'PIS').efd, 100);
  assert.equal(achar(r, 'PIS').arquivoEfd, 'retif.txt');
  assert.match(r.avisos.join(' '), /Dois arquivos EFD/);
});

test('ordem, vários CNPJs e entradas inválidas', () => {
  const r = C.cruzarDctfComEfd({
    dctfs: [
      dctf({ cnpj: CNPJ2, competencia: '2025-11', debitos: [{ codigo: '6912-01', valor: 1 }, { codigo: '5856-01', valor: 2 }] }),
      dctf({ cnpj: CNPJ, competencia: '2025-10', debitos: [{ codigo: '6912-01', valor: 100 }, { codigo: '5856-01', valor: 460 }] }),
      dctf({ cnpj: '', competencia: '2025-10' }),
      null,
    ],
    efd: [efd({ meta: { cnpj: CNPJ, competencia: '2025-10', retificadora: false } }), { arquivo: 'icms.txt', meta: null }],
  });
  assert.deepEqual(r.resultados.map((x) => [x.cnpj, x.competencia, x.tributo]), [
    [CNPJ, '2025-10', 'PIS'], [CNPJ, '2025-10', 'COFINS'], [CNPJ2, '2025-11', 'PIS'], [CNPJ2, '2025-11', 'COFINS'],
  ]);
  assert.ok(r.avisos.some((a) => /sem CNPJ ou competência/.test(a)));
  assert.ok(r.avisos.some((a) => /sem cabeçalho 0000/.test(a)));
  assert.equal(r.resumo.total, 4);
});

test('entradas vazias ou não informadas', () => {
  const r = C.cruzarDctfComEfd();
  assert.deepEqual(r.resultados, []);
  assert.deepEqual(r.resumo, { total: 0, confere: 0, dctf_maior: 0, efd_maior: 0, sem_dctf: 0, sem_efd: 0 });
  assert.equal(r.tolerancia, 0.01);
});

test('integração: XML da DCTFWeb + consolidar + EFD lida pelo motor de créditos', () => {
  const xml = (cnpj, comp, debitos) => '<?xml version="1.0"?><ProcDctf><DctfXml><nomeContribuinte>EMPRESA TESTE</nomeContribuinte><inscContrib>' + cnpj + '</inscContrib><perApuracao>' + comp + '</perApuracao><numeroRecibo>50000000000009</numeroRecibo>' +
    debitos.map(([cod, v]) => '<CreditoTributarioApurado><codReceita>' + cod + '</codReceita><ctDescricaoTributo>TRIBUTO</ctDescricaoTributo><ctDescGrupo>GRUPO</ctDescGrupo><ctValor>' + v + '</ctValor><vlTotalCred>0</vlTotalCred><saldoaPagar>' + v + '</saldoaPagar></CreditoTributarioApurado>').join('') +
    '</DctfXml></ProcDctf>';
  const lidoXml = DCTF.lerXml(xml(CNPJ, '102025', [['691201', '100.00'], ['585601', '459.50']]), 'XMLSaida_1.xml');
  assert.deepEqual(lidoXml.erros, []);
  const consolidado = DCTF.consolidar([lidoXml]);

  const efdTexto = [
    '|0000|017|0|||01102025|31102025|EMPRESA TESTE|' + CNPJ + '|||SC|4205407|||A|1|',
    '|M200|' + ['0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '100,00'].join('|') + '|',
    '|M600|' + ['0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '0,00', '459,50'].join('|') + '|',
    '|9999|4|',
  ].join('\n');
  const lidoEfd = CRED.lerEfdContribuicoes(efdTexto, 'EFD.txt');
  assert.equal(lidoEfd.meta.competencia, '2025-10');
  assert.equal(lidoEfd.apuracaoM.pis.devido, 10000); // centavos

  const r = C.cruzarDctfComEfd({ dctfs: consolidado, efd: [lidoEfd] });
  assert.equal(achar(r, 'PIS').situacao, 'confere');
  assert.equal(achar(r, 'COFINS').situacao, 'confere');
  assert.deepEqual(r.resumo, { total: 2, confere: 2, dctf_maior: 0, efd_maior: 0, sem_dctf: 0, sem_efd: 0 });
});

test('integração: EFD sem M200 aparece como sem_efd com o que falta', () => {
  const lidoXml = DCTF.lerXml('<?xml version="1.0"?><ProcDctf><DctfXml><inscContrib>' + CNPJ + '</inscContrib><perApuracao>102025</perApuracao><CreditoTributarioApurado><codReceita>691201</codReceita><ctValor>100.00</ctValor></CreditoTributarioApurado></DctfXml></ProcDctf>', 'x.xml');
  const lidoEfd = CRED.lerEfdContribuicoes('|0000|017|0|||01102025|31102025|EMPRESA TESTE|' + CNPJ + '|||SC|4205407|||A|1|\n|9999|2|\n', 'sem-m.txt');
  const r = C.cruzarDctfComEfd({ dctfs: DCTF.consolidar([lidoXml]), efd: [lidoEfd] });
  const p = achar(r, 'PIS');
  assert.equal(p.situacao, 'sem_efd');
  assert.match(p.faltando, /falta o registro M200/);
});
