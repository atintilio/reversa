'use strict';

// Cruzamento PGDAS-D x receita escriturada na EFD-Contribuições, por CNPJ e competência.
//
// Entradas (saídas dos motores existentes, sem alterá-los):
//   pgdas: registros consolidados de MotorPgdas.consolidar(...) (ou lerPdfTexto)
//          receita: soma de atividades[].receita (em reais)
//   efd:   leituras de MotorCreditos.lerEfdContribuicoes(...)
//          receita: apuracaoM.pis.receitaBruta (soma dos M210.VL_REC_BRT, em centavos);
//          na falta do PIS, apuracaoM.cofins.receitaBruta (M610.VL_REC_BRT).
//
// Limitações conhecidas dos motores (ver relatório): motor-pgdas não expõe a receita
// total do PA de forma confiável (campo rpa) e só lê linhas "Revenda de mercadorias".

const TOLERANCIA_CENTAVOS = 1; // R$ 0,01

const STATUS = Object.freeze({
  CONFERE: 'confere',
  DIVERGENTE_A_MAIOR_PGDAS: 'divergente_a_maior_pgdas',
  DIVERGENTE_A_MAIOR_EFD: 'divergente_a_maior_efd',
  SEM_PGDAS: 'sem_pgdas',
  SEM_EFD: 'sem_efd'
});

function digitos(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
function reais(centavos) { return Math.round(centavos) / 100; }

// Receita bruta do PGDAS, em centavos. Usa apenas atividades (única fonte confiável do motor).
function receitaPgdas(p) {
  if (!Array.isArray(p.atividades) || !p.atividades.length) return null;
  const centavos = p.atividades.reduce((s, a) => s + Math.round((a.receita || 0) * 100), 0);
  return { centavos, fonte: 'atividades' };
}

// Receita bruta escriturada na EFD no período, em centavos.
function receitaEfd(e) {
  const am = e.apuracaoM;
  if (!am) return null;
  const usavel = (lado) => lado && lado.presente && Array.isArray(lado.detalhes) && lado.detalhes.length > 0;
  const pis = usavel(am.pis) ? am.pis : null;
  const cofins = usavel(am.cofins) ? am.cofins : null;
  const escolhido = pis || cofins;
  if (!escolhido) return null;
  return {
    centavos: escolhido.receitaBruta,
    fonte: pis ? 'M210' : 'M610',
    outroLado: pis && cofins ? cofins.receitaBruta : null
  };
}

// Um registro por chave. Se houver mais de um, prefere a retificadora (quando só há uma);
// caso contrário, usa o último na ordem de entrada e avisa.
function escolher(lista, ehRetificadora) {
  if (lista.length === 1) return { item: lista[0], avisos: [] };
  const rets = lista.filter(ehRetificadora);
  if (rets.length === 1) return { item: rets[0], avisos: ['Há ' + lista.length + ' declarações para a mesma competência: usada a retificadora. Conferir.'] };
  return { item: lista[lista.length - 1], avisos: ['Há ' + lista.length + ' declarações para a mesma competência sem retificadora única: usada a última lida. Conferir a versão válida.'] };
}

function agrupar(lista, chaveDe) {
  const m = new Map();
  for (const x of lista) {
    const k = chaveDe(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

function montarLinha(chave, grupoP, grupoE) {
  const [cnpj, competencia] = chave.split('|');
  const linha = {
    cnpj: cnpj || null, competencia: competencia || null, status: null, motivo: null,
    receitaPgdas: null, receitaEfd: null, diferenca: null,
    fontePgdas: null, fonteEfd: null, arquivoPgdas: null, arquivoEfd: null, avisos: []
  };

  // PGDAS
  let p = null;
  if (grupoP) {
    const validos = grupoP.filter((x) => !(x.erros && x.erros.length));
    if (!validos.length) {
      linha.motivo = 'PGDAS com erro de leitura';
    } else {
      const esc = escolher(validos, (x) => !!x.retificadora);
      p = esc.item;
      linha.avisos.push(...esc.avisos);
      linha.arquivoPgdas = p.arquivo || null;
      const rp = receitaPgdas(p);
      if (rp) {
        linha.receitaPgdas = reais(rp.centavos);
        linha.fontePgdas = rp.fonte;
        linha.avisos.push('Receita PGDAS somada das atividades lidas pelo motor (hoje só "Revenda de mercadorias"); se a declaração tiver outras atividades, o valor está incompleto.');
      } else {
        linha.motivo = 'PGDAS sem atividades com receita bruta';
      }
    }
  }

  // EFD
  let e = null;
  if (grupoE) {
    const validos = grupoE.filter((x) => !(x.erros && x.erros.length));
    if (!validos.length) {
      linha.motivo = 'EFD com erro de leitura';
    } else {
      const esc = escolher(validos, (x) => !!(x.meta && x.meta.retificadora));
      e = esc.item;
      linha.avisos.push(...esc.avisos);
      linha.arquivoEfd = e.arquivo || null;
      const re = receitaEfd(e);
      if (re) {
        linha.receitaEfd = reais(re.centavos);
        linha.fonteEfd = re.fonte;
        if (re.outroLado != null && Math.abs(re.outroLado - re.centavos) > TOLERANCIA_CENTAVOS) {
          linha.avisos.push('Receita da EFD difere entre PIS (M210) e COFINS (M610): ' + reais(re.centavos) + ' x ' + reais(re.outroLado) + '. Conferir.');
        }
      } else {
        linha.motivo = 'EFD sem registro M210/M610 com receita bruta utilizável';
      }
    }
  }

  // Classificação
  if (linha.receitaPgdas === null) {
    linha.status = STATUS.SEM_PGDAS;
    if (!linha.motivo) linha.motivo = 'Sem PGDAS para este CNPJ e competência';
  } else if (linha.receitaEfd === null) {
    linha.status = STATUS.SEM_EFD;
    if (!linha.motivo) linha.motivo = 'Sem EFD para este CNPJ e competência';
  } else {
    const diff = Math.round(linha.receitaPgdas * 100) - Math.round(linha.receitaEfd * 100);
    linha.diferenca = reais(diff);
    if (Math.abs(diff) <= TOLERANCIA_CENTAVOS) linha.status = STATUS.CONFERE;
    else if (diff > 0) linha.status = STATUS.DIVERGENTE_A_MAIOR_PGDAS;
    else linha.status = STATUS.DIVERGENTE_A_MAIOR_EFD;
  }
  return linha;
}

/**
 * Cruza receita declarada no PGDAS-D com receita escriturada na EFD-Contribuições.
 * @param {{pgdas?: Array, efd?: Array}} entrada
 * @returns {Array<{cnpj, competencia, status, motivo, receitaPgdas, receitaEfd, diferenca,
 *   fontePgdas, fonteEfd, arquivoPgdas, arquivoEfd, avisos}>} uma linha por CNPJ e competência,
 *   ordenada por CNPJ e competência. Valores em reais; diferenca = PGDAS - EFD.
 */
function cruzarPgdasComEfd({ pgdas = [], efd = [] } = {}) {
  const gP = agrupar((pgdas || []).filter(Boolean), (p) => digitos(p.cnpj) + '|' + (p.competencia || ''));
  const gE = agrupar((efd || []).filter(Boolean), (e) => digitos(e.meta && e.meta.cnpj) + '|' + ((e.meta && e.meta.competencia) || ''));
  const chaves = [...new Set([...gP.keys(), ...gE.keys()])].sort();
  return chaves.map((k) => montarLinha(k, gP.get(k), gE.get(k)));
}

module.exports = { cruzarPgdasComEfd, STATUS, TOLERANCIA_CENTAVOS };
