// Vedações à compensação de DÉBITOS (Receita Federal, "Créditos e débitos que não podem ser informados em declaração de compensação", v21/07/2025, itens 2.3, 2.8 e 2.9).
// Só marca o que o documento oficial veda. O que depende de dado que o sistema não tem (ex.: parcelamento rescindido) fica como pendência, não como bloqueio.
'use strict';

// Itens 2.9: débitos de estimativa mensal de IRPJ/CSLL, a partir de 30/05/2018.
const CODIGOS_ESTIMATIVA_IRPJ_CSLL = ['2362', '5993', '2319', '2484', '2469'];
const DATA_VEDACAO_ESTIMATIVA = '2018-05-30';

function vedacoesDoDebito(d) {
  const motivos = [];
  const codigo = String((d && d.codigoReceita) || '').trim();
  const competencia = String((d && d.competencia) || '');
  // 2.9 — estimativa mensal IRPJ/CSLL
  if (CODIGOS_ESTIMATIVA_IRPJ_CSLL.includes(codigo) && (!competencia || competencia >= DATA_VEDACAO_ESTIMATIVA.slice(0, 7))) {
    motivos.push({ item: '2.9', veda: true, texto: 'Débito de estimativa mensal de IRPJ/CSLL (código ' + codigo + '): vedada a compensação (Lei 9.430/1996, art. 74, § 3º, IX; IN RFB 2.055/2021, art. 76, XVI).' });
  }
  // 2.3 — débito inscrito em Dívida Ativa da União
  if (d && d.dividaAtiva === true) {
    motivos.push({ item: '2.3', veda: true, texto: 'Débito inscrito em Dívida Ativa da União: vedada a compensação (Lei 9.430/1996, art. 74, § 3º, III).' });
  }
  // 2.8 — débito já compensado, cuja compensação não foi homologada ou não foi declarada
  if (d && d.compensadoNaoHomologado === true) {
    motivos.push({ item: '2.8', veda: true, texto: 'Débito já compensado anteriormente sem homologação ou não declarado: vedada nova compensação (Lei 9.430/1996, art. 74, § 3º, V).' });
  }
  return motivos;
}

// Resultado: { permitido, motivos } para um débito informado.
function avaliarDebito(d) {
  const motivos = vedacoesDoDebito(d);
  return { permitido: !motivos.some((m) => m.veda), motivos };
}

module.exports = { avaliarDebito, vedacoesDoDebito, CODIGOS_ESTIMATIVA_IRPJ_CSLL };
