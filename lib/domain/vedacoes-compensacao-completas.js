// Checagem sistemática das vedações à compensação, conforme "Créditos e débitos que não podem ser informados em declaração de compensação" (Receita Federal, v21/07/2025).
// 18 vedações de crédito (1.1 a 1.18) e 14 de débito (2.1 a 2.14). Cada item retorna: 'veda' | 'nao_veda' | 'verificar' (falta dado para decidir).
// Uso: somente no dossiê (fase de comprovação). O DTI não aplica estas regras; mostra só a nota de diagnóstico preliminar.
// Limite mensal (art. 74-A da Lei 9.430/1996 e Portaria MF 14/2024): o percentual NÃO consta do guia lido; é um parâmetro que o chamador informa.
'use strict';

const NOTA_DTI = 'Diagnóstico preliminar: as vedações de compensação e a aplicabilidade de cada valor serão comprovadas na fase de dossiê.';

function resultado(id, status, texto, base) { return { id, status, texto, base }; }
const sim = (v) => v === true;
const nao = (v) => v === false;

// Vedações de crédito (18). ctx: flags do crédito; quando o dado não existe, o status é 'verificar'.
function vedacoesCredito(ctx) {
  const c = ctx || {};
  const R = [];
  const add = (id, veda, texto, base) => R.push(resultado(id, veda === null ? 'verificar' : (veda ? 'veda' : 'nao_veda'), texto, base));
  add('1.1', c.tributoRFB === undefined ? null : !nao(c.tributoRFB), 'Crédito de tributo não administrado pela RFB (inclusive verbas da Justiça do Trabalho) não pode ser compensado.', 'Lei 9.430/1996, art. 74, caput; IN RFB 2.055/2021, art. 75, V');
  add('1.2', c.simples === undefined ? null : sim(c.simples), 'Crédito do Simples Nacional: compensação só pelo Portal do Simples, entre créditos e débitos do próprio Simples.', 'LC 123/2006, art. 21, § 10; IN RFB 2.055/2021, art. 76, XI');
  add('1.3', c.dividaAtiva === undefined ? null : sim(c.dividaAtiva), 'Crédito de pagamento indevido inscrito em Dívida Ativa da União: não compensa; restituição por processo administrativo.', 'Lei 9.430/1996, art. 74, caput; IN RFB 2.055/2021, art. 76, XII');
  add('1.4', c.afrmmOuTum === undefined ? null : sim(c.afrmmOuTum), 'Crédito de AFRMM ou TUM: restituição por formulário específico, não compensação.', 'Lei 10.893/2004, art. 52-B; IN RFB 2.055/2021, art. 76, XIII');
  add('1.5', c.simplesDomestico === undefined ? null : sim(c.simplesDomestico), 'Crédito do empregador doméstico (Simples Doméstico): restituição pelo eSocial Simplificado.', 'Lei 11.457/2007, art. 26-A, III; IN RFB 2.055/2021, art. 76, XVIII');
  add('1.6', c.apuradoPorTerceiros === undefined ? null : sim(c.apuradoPorTerceiros), 'Crédito apurado por terceiros (cedido): só compensa quem o apurou, salvo evento de incorporação, fusão ou cisão.', 'Lei 9.430/1996, art. 74, § 12, II, a; IN RFB 2.055/2021, art. 75, I');
  add('1.7', c.creditoPremioIPI === undefined ? null : sim(c.creditoPremioIPI), 'Crédito-prêmio do IPI (DL 491/1969): deixou de vigorar em 5/10/1990.', 'Lei 9.430/1996, art. 74, § 12, II, b; IN RFB 2.055/2021, art. 75, II');
  add('1.8', c.tituloPublico === undefined ? null : sim(c.tituloPublico), 'Crédito de título público: todos foram resgatados nos vencimentos; não há título vencido compensável.', 'Lei 9.430/1996, art. 74, § 12, II, c; IN RFB 2.055/2021, art. 75, III');
  // 1.9 e 1.10: decisão judicial não transitada em julgado veda; exceções do 1.10 liberam
  if (c.judicial === undefined) R.push(resultado('1.9', 'verificar', 'Crédito de decisão judicial: depende do trânsito em julgado.', 'CTN, art. 170-A; Lei 9.430/1996, art. 74, § 12, II, d'));
  else R.push(resultado('1.9', c.judicial && !c.transitadoEmJulgado && !c.excecaoInconstitucionalidade ? 'veda' : 'nao_veda', 'Crédito de decisão judicial só compensa após o trânsito em julgado (art. 170-A do CTN), salvo exceções do item 1.10.', 'CTN, art. 170-A; Lei 9.430/1996, art. 74, § 12, II, d; IN RFB 2.055/2021, art. 75, IV'));
  add('1.10', c.inconstitucionalidade === undefined ? null : sim(c.inconstitucionalidade) && !(c.stfDeclarou || c.senadoSuspendeu || c.sumulaVinculante), 'Crédito fundado em inconstitucionalidade: exceção quando há declaração do STF, suspensão pelo Senado ou súmula vinculante.', 'Lei 9.430/1996, art. 74, § 12, II, f; IN RFB 2.055/2021, art. 75, VI');
  add('1.11', c.irpfRestituicao === undefined ? null : sim(c.irpfRestituicao), 'IRPF a restituir: depósito em conta do declarante ou compensação de ofício, não compensação pelo contribuinte.', 'Lei 9.430/1996, art. 74, § 3º, I; IN RFB 2.055/2021, art. 76, VI');
  add('1.12', c.restituivel === undefined ? null : nao(c.restituivel), 'Crédito não passível de restituição ou ressarcimento não pode ser compensado (salvo previsão legal específica).', 'Lei 9.430/1996, art. 74, caput; IN RFB 2.055/2021, art. 76, VII');
  add('1.13', c.refisPaesPaex === undefined ? null : sim(c.refisPaesPaex), 'Pagamento a maior em Refis, Paes ou Paex: o excedente pode ser pedido em restituição, não compensado.', 'Resolução CG/Refis 34/2004, art. 7º; Lei 11.051/2004, art. 16, § 2º; IN RFB 2.055/2021, art. 76, VIII');
  add('1.14', c.naoReconhecidoPelaRFB === undefined ? null : sim(c.naoReconhecidoPelaRFB), 'Crédito já não reconhecido pela RFB: não pode ser usado em nova declaração de compensação (cabe manifestação de inconformidade).', 'Lei 9.430/1996, art. 74, § 3º, VI; IN RFB 2.055/2021, art. 76, IX e X');
  add('1.15', c.emFiscalizacao === undefined ? null : sim(c.emFiscalizacao), 'Crédito sob procedimento de fiscalização após o Termo de Início: não compensa até o encerramento (restituição continua possível).', 'Lei 9.430/1996, art. 74, § 3º, VII; IN RFB 2.055/2021, art. 76, XIV');
  add('1.16', c.salarioFamiliaMaternidade === undefined ? null : sim(c.salarioFamiliaMaternidade), 'Quotas de salário-família e salário-maternidade: reembolso pelo PER/DCOMP Web ou Programa PER/DCOMP.', 'Lei 9.430/1996, art. 74, § 3º, VIII; IN RFB 2.055/2021, art. 76, XV');
  // 1.17: limite mensal (parâmetro informado pelo chamador; percentual não consta do guia lido)
  if (c.judicialAcimaDoLimite === undefined) R.push(resultado('1.17', 'verificar', 'Crédito judicial acima do limite mensal: o percentual deve vir da Portaria MF 14/2024 (não consta do guia lido).', 'Lei 9.430/1996, art. 74-A; Portaria MF 14/2024'));
  else R.push(resultado('1.17', c.judicialAcimaDoLimite ? 'veda' : 'nao_veda', 'Valor do crédito judicial acima do limite mensal não pode ser compensado.', 'Lei 9.430/1996, art. 74-A; Portaria MF 14/2024'));
  add('1.18', c.presumido12838 === undefined ? null : sim(c.presumido12838), 'Crédito presumido da Lei 12.838/2013 (diferenças temporárias de provisão para devedores duvidosos): não compensável.', 'Lei 12.838/2013, art. 4º, § 2º; IN RFB 1.457/2014, art. 8º');
  return R;
}

// Vedações de débito (14). 2.6 e 2.7 são exceções: o guia afirma que a vedação NÃO alcança esses casos.
function vedacoesDebito(ctx) {
  const d = ctx || {};
  const R = [];
  const add = (id, veda, texto, base) => R.push(resultado(id, veda === null ? 'verificar' : (veda ? 'veda' : 'nao_veda'), texto, base));
  add('2.1', d.tributoRFB === undefined ? null : !nao(d.tributoRFB), 'Débito de tributo não administrado pela RFB (inclusive verbas da Justiça do Trabalho): não compensa.', 'Lei 9.430/1996, art. 74, caput; IN RFB 2.055/2021, art. 76, V');
  add('2.2', d.simples === undefined ? null : sim(d.simples), 'Débito do Simples Nacional: compensação só pelo Portal do Simples, entre créditos e débitos do próprio Simples.', 'LC 123/2006, art. 21, § 9º; IN RFB 2.055/2021, art. 76, XI');
  add('2.3', d.dividaAtiva === undefined ? null : sim(d.dividaAtiva), 'Débito encaminhado para inscrição em Dívida Ativa da União: vedado.', 'Lei 9.430/1996, art. 74, § 3º, III; IN RFB 2.055/2021, art. 76, II');
  add('2.4', d.afrmmOuTum === undefined ? null : sim(d.afrmmOuTum), 'Débito de AFRMM ou TUM: vedado.', 'Lei 10.893/2004, art. 52-B; IN RFB 2.055/2021, art. 76, XIII');
  add('2.5', d.simplesDomestico === undefined ? null : sim(d.simplesDomestico), 'Débito do empregador doméstico (Simples Doméstico): vedado.', 'Lei 11.457/2007, art. 26-A, III; IN RFB 2.055/2021, art. 76, XVIII');
  R.push(resultado('2.6', 'nao_veda', 'Débito de importação de serviços (códigos 5434 e 5442): a vedação não alcança.', 'Lei 9.430/1996, art. 74, § 3º, II; IN RFB 2.055/2021, art. 76, I'));
  R.push(resultado('2.7', 'nao_veda', 'Débito parcelado: a vedação não alcança o débito cujo parcelamento foi cancelado ou rescindido.', 'Lei 9.430/1996, art. 74, § 3º, IV; IN RFB 2.055/2021, art. 76, III'));
  add('2.8', d.compensadoNaoHomologado === undefined ? null : sim(d.compensadoNaoHomologado), 'Débito já compensado anteriormente, com compensação não homologada ou não declarada: vedado.', 'Lei 9.430/1996, art. 74, § 3º, V; IN RFB 2.055/2021, art. 76, IV');
  add('2.9', d.estimativaIrpjCsll === undefined ? null : sim(d.estimativaIrpjCsll), 'Débito de estimativa mensal de IRPJ/CSLL (códigos 2362, 5993, 2319, 2484 e 2469), a partir de 30/05/2018: vedado.', 'Lei 9.430/1996, art. 74, § 3º, IX; IN RFB 2.055/2021, art. 76, XVI; Solução de Consulta Cosit 279/2019');
  add('2.10', d.previdenciarioAntesEsocial === undefined ? null : sim(d.previdenciarioAntesEsocial), 'Contribuição previdenciária apurada antes do eSocial: compensação em GFIP, exceto CPRB (PER/DCOMP).', 'Lei 11.457/2007, art. 26-A, § 1º, I, a; IN RFB 2.055/2021, art. 76, XIX, a');
  add('2.11', d.previdenciarioAposEsocial === undefined ? null : sim(d.previdenciarioAposEsocial), 'Contribuição previdenciária apurada após o eSocial: regra de compensação cruzada (ver tabela de compatibilidade).', 'Lei 11.457/2007, art. 26-A, § 1º, I, b; IN RFB 2.055/2021, art. 76, XIX, b');
  add('2.12', d.naoPrevAntesEsocialDeCredPrev === undefined ? null : sim(d.naoPrevAntesEsocialDeCredPrev), 'Débito não previdenciário apurado antes do eSocial, com crédito previdenciário: regra de compensação cruzada.', 'Lei 11.457/2007, art. 26-A, § 1º, II, a; IN RFB 2.055/2021, art. 76, XX, a');
  add('2.13', d.naoPrevAposEsocialDeCredPrev === undefined ? null : sim(d.naoPrevAposEsocialDeCredPrev), 'Débito não previdenciário apurado após o eSocial, com crédito previdenciário de período anterior: regra de compensação cruzada.', 'Lei 11.457/2007, art. 26-A, § 1º, II, b; IN RFB 2.055/2021, art. 76, XX, b');
  if (d.judicialAcimaDoLimite === undefined) R.push(resultado('2.14', 'verificar', 'Débito com crédito judicial acima do limite mensal: o percentual deve vir da Portaria MF 14/2024.', 'Lei 9.430/1996, art. 74-A; Portaria MF 14/2024'));
  else R.push(resultado('2.14', d.judicialAcimaDoLimite ? 'veda' : 'nao_veda', 'Compensação com crédito judicial acima do limite mensal: vedada.', 'Lei 9.430/1996, art. 74-A; Portaria MF 14/2024'));
  return R;
}

// Resumo para o dossiê: quantidade de cada status e a lista dos itens vedados ou a verificar.
function resumoDossie(creditos, debitos) {
  const todos = [...vedacoesCredito(creditos), ...vedacoesDebito(debitos)];
  return {
    vedados: todos.filter((x) => x.status === 'veda'),
    verificar: todos.filter((x) => x.status === 'verificar'),
    totalItens: todos.length,
    nota: NOTA_DTI
  };
}

module.exports = { vedacoesCredito, vedacoesDebito, resumoDossie, NOTA_DTI };
