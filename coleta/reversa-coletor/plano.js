// Plano de coleta do Reversa: janela móvel dos últimos 60 meses completos e conferência
// do que já está no dossiê. Código único usado pelo plugin (navegador) e pelo servidor (Node).
// Sem acesso a rede, sem RPA: só calcula datas e compara listas.
(function (root) {
  'use strict';

  // Obrigações acompanhadas. "fonte" diz como o original chega ao Reversa:
  // receitanetbx = serviço oficial de download da Receita (conector no servidor);
  // manual = envio pelo usuário até existir conector oficial.
  const OBRIGACOES = {
    efd_contribuicoes: { nome: 'EFD-Contribuições', periodicidade: 'mensal', fonte: 'receitanetbx' },
    efd_icms_ipi: { nome: 'EFD ICMS/IPI', periodicidade: 'mensal', fonte: 'receitanetbx' },
    ecd: { nome: 'ECD', periodicidade: 'anual', fonte: 'receitanetbx' },
    ecf: { nome: 'ECF', periodicidade: 'anual', fonte: 'receitanetbx' },
    dctfweb_mit: { nome: 'DCTFWeb MIT', periodicidade: 'mensal', fonte: 'manual' },
    dctfweb_previdenciaria: { nome: 'DCTFWeb Previdenciária', periodicidade: 'mensal', fonte: 'manual' }
  };
  const MESES_JANELA = 60;
  const pad = (n) => String(n).padStart(2, '0');
  const chave = (ano, mes) => ano + '-' + pad(mes);

  // Ano e mês atuais no horário de São Paulo (a virada do mês segue o Brasil, não o UTC).
  function mesAtual(agora) {
    const d = agora instanceof Date ? agora : new Date(agora == null ? Date.now() : agora);
    if (Number.isNaN(d.getTime())) throw new Error('DATA_INVALIDA');
    const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: 'numeric' }).formatToParts(d);
    const v = (t) => Number(partes.find((p) => p.type === t).value);
    return { ano: v('year'), mes: v('month') };
  }

  function somaMeses(ano, mes, delta) {
    const total = ano * 12 + (mes - 1) + delta;
    return { ano: Math.floor(total / 12), mes: (total % 12) + 1 };
  }

  // Últimos 60 meses encerrados: em dez/2026 vai de dez/2021 a nov/2026.
  function janela(agora) {
    const atual = mesAtual(agora);
    const fim = somaMeses(atual.ano, atual.mes, -1);
    const meses = [];
    for (let i = MESES_JANELA - 1; i >= 0; i--) { const m = somaMeses(fim.ano, fim.mes, -i); meses.push(chave(m.ano, m.mes)); }
    // Obrigações anuais: anos já encerrados que tocam a janela.
    const anoInicio = Number(meses[0].slice(0, 4));
    const anos = [];
    for (let a = anoInicio; a < atual.ano; a++) anos.push(a);
    return { inicio: meses[0], fim: meses[meses.length - 1], meses, anos };
  }

  function normalizaObrigacoes(lista) {
    const pedidas = Array.isArray(lista) ? lista : String(lista || '').split(',');
    const validas = pedidas.map((s) => String(s).trim()).filter((s) => Object.prototype.hasOwnProperty.call(OBRIGACOES, s));
    return validas.length ? [...new Set(validas)] : Object.keys(OBRIGACOES).filter((k) => OBRIGACOES[k].fonte === 'receitanetbx');
  }

  // documentos: [{ tipo, competencia: 'AAAA-MM' | null, recibo, sha256, name, retificadora }]
  // Recibos não contam como a declaração. Mais de um arquivo no mesmo período = versões (original e retificadoras).
  function montar({ documentos = [], obrigacoes, agora } = {}) {
    const j = janela(agora);
    const docs = (Array.isArray(documentos) ? documentos : []).filter((d) => d && !d.recibo && typeof d.tipo === 'string');
    const tipos = normalizaObrigacoes(obrigacoes);
    const resultado = tipos.map((tipo) => {
      const ob = OBRIGACOES[tipo];
      const doTipo = docs.filter((d) => d.tipo === tipo && /^\d{4}-\d{2}$/.test(String(d.competencia || '')));
      const periodos = ob.periodicidade === 'anual'
        ? j.anos.map((ano) => ({ periodo: String(ano), docs: doTipo.filter((d) => d.competencia.slice(0, 4) === String(ano)) }))
        : j.meses.map((mes) => ({ periodo: mes, docs: doTipo.filter((d) => d.competencia === mes) }));
      const itens = periodos.map((p) => ({
        periodo: p.periodo,
        estado: p.docs.length ? 'presente' : 'ausente',
        versoes: p.docs.length,
        documentos: p.docs.map((d) => ({ sha256: d.sha256 || null, nome: d.name || d.nome || null, retificadora: d.retificadora === true }))
      }));
      const presentes = itens.filter((i) => i.estado === 'presente').length;
      return { tipo, nome: ob.nome, periodicidade: ob.periodicidade, fonte: ob.fonte, esperadas: itens.length, presentes, faltantes: itens.length - presentes, itens };
    });
    const esperadas = resultado.reduce((s, o) => s + o.esperadas, 0);
    const presentes = resultado.reduce((s, o) => s + o.presentes, 0);
    return {
      janela: { inicio: j.inicio, fim: j.fim, meses: MESES_JANELA },
      obrigacoes: resultado,
      resumo: { esperadas, presentes, faltantes: esperadas - presentes, percentual: esperadas ? Math.round((presentes / esperadas) * 100) : 0 }
    };
  }

  const api = { OBRIGACOES, MESES_JANELA, mesAtual, janela, montar, normalizaObrigacoes };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ReversaPlano = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
