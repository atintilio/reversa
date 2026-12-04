(function (root) {
'use strict';

function month(value) { return String(value || '').slice(0, 7); }
function monthsBetween(values) {
  const valid = values.map(month).filter((x) => /^\d{4}-(0[1-9]|1[0-2])$/.test(x)).sort();
  if (valid.length < 2) return [];
  const [sy, sm] = valid[0].split('-').map(Number), [ey, em] = valid.at(-1).split('-').map(Number);
  const out = [];
  for (let y = sy, m = sm; y < ey || (y === ey && m <= em); m++) {
    if (m > 12) { y++; m = 1; }
    out.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return out;
}
function periodosPendencias({ efd = [], pgdas = [], confronto = [], prevPeriodos = [], dctfweb = [], comprovantes = [] } = {}) {
  const out = [];
  const add = (periodo, documento, motivo, cnpj = '') => out.push({ cnpj: String(cnpj || ''), periodo: month(periodo) || 'Período não identificado', documento, motivo });
  function lacunasMensais(rows, period, taxpayer, kind, reason) {
    const entities = new Map();
    rows.forEach((d) => {
      const p = period(d), id = taxpayer(d);
      if (!p || !id) return;
      if (!entities.has(id)) entities.set(id, new Set());
      entities.get(id).add(month(p));
    });
    entities.forEach((periods, id) => monthsBetween([...periods]).filter((p) => !periods.has(p)).forEach((p) => add(p, kind, reason, id)));
  }
  lacunasMensais(efd, (d) => d.meta && d.meta.competencia, (d) => d.meta && d.meta.cnpj, 'EFD-Contribuições', 'Não localizado no conjunto processado; verificar a entrega no e-CAC');
  lacunasMensais(pgdas, (d) => d.competencia, (d) => d.cnpj, 'PGDAS-D e recibo', 'Não localizado no conjunto processado; verificar se houve declaração no período');
  pgdas.forEach((p) => {
    const c = confronto.find((x) => x.competencia === p.competencia && (!p.cnpj || !x.cnpj || String(x.cnpj).replace(/\D/g, '').slice(0, 8) === String(p.cnpj).replace(/\D/g, '').slice(0, 8)));
    if (!c || !c.dasPago) add(p.competencia, 'Comprovante de pagamento do DAS', 'Não localizado no conjunto analisado', p.cnpj);
  });
  const prev = new Map();
  prevPeriodos.forEach((x) => { const periodo = month(typeof x === 'string' ? x : x.competencia || x.periodo); if (periodo) prev.set(`${periodo}|${typeof x === 'string' ? '' : x.cnpj || ''}`, periodo); });
  prev.forEach((periodo, key) => {
    const cnpj = key.split('|')[1], raiz = String(cnpj).replace(/\D/g, '').slice(0, 8);
    const same = (d) => !raiz || String(d.cnpj || '').replace(/\D/g, '').slice(0, 8) === raiz;
    if (!dctfweb.some((d) => month(d.competencia) === periodo && same(d) && !d.erros?.length)) add(periodo, 'DCTFWeb e recibo', 'Não localizado para a competência', cnpj);
    if (!comprovantes.some((d) => /^(DARF|GPS)$/i.test(d.tipo || '') && month(d.competencia || d.periodo) === periodo && same(d) && !d.erros?.length && d.dataPagamento)) add(periodo, 'DARF/GPS pago ou comprovante de retenção', 'Não localizado para a competência', cnpj);
  });
  return out.sort((a, b) => a.periodo.localeCompare(b.periodo) || a.cnpj.localeCompare(b.cnpj) || a.documento.localeCompare(b.documento));
}

function valorDeclaracao(tipo, d) {
  if (tipo === 'EFD-Contribuições') {
    const a = d.apuracaoM || {};
    return { PIS: Number(a.pis?.devido || 0), COFINS: Number(a.cofins?.devido || 0), 'Créditos PIS descontados': Number(a.pis?.creditosDescontados || 0), 'Créditos COFINS descontados': Number(a.cofins?.creditosDescontados || 0) };
  }
  if (tipo === 'PGDAS-D') return { 'Total DAS declarado': Math.round(Number(d.totalDas || 0) * 100), PIS: Math.round((d.atividades || []).reduce((s, a) => s + Number(a.pis || 0), 0) * 100), COFINS: Math.round((d.atividades || []).reduce((s, a) => s + Number(a.cofins || 0), 0) * 100) };
  return { 'Débitos declarados': Math.round(Number(d.totalDebito || 0) * 100), 'Saldo a pagar': Math.round(Number(d.totalSaldo || 0) * 100) };
}

function retificacoes({ efd = [], pgdas = [], dctfweb = [] } = {}) {
  const grupos = [
    ['EFD-Contribuições', efd, (d) => d.meta && d.meta.cnpj, (d) => d.meta && d.meta.competencia, (d) => !!(d.meta && d.meta.retificadora), (d) => d.meta && d.meta.recAnterior],
    ['PGDAS-D', pgdas, (d) => d.cnpj, (d) => d.competencia, (d) => !!d.retificadora, (d) => d.reciboRetificado || d.recAnterior],
    ['DCTFWeb', dctfweb, (d) => d.cnpj, (d) => d.competencia, (d) => !!d.retificadora, (d) => d.reciboRetificado || d.recAnterior]
  ];
  const rows = [];
  grupos.forEach(([tipo, docs, cnpj, competencia, retificadora, reciboAnterior]) => {
    const gruposPeriodo = new Map();
    docs.filter((d) => d && !d.erros?.length && cnpj(d) && competencia(d)).forEach((d) => {
      const key = `${cnpj(d)}|${competencia(d)}`;
      if (!gruposPeriodo.has(key)) gruposPeriodo.set(key, []);
      gruposPeriodo.get(key).push(d);
    });
    gruposPeriodo.forEach((versoes) => {
      const retifs = versoes.filter(retificadora);
      if (!retifs.length) return;
      const originais = versoes.filter((d) => !retificadora(d));
      const original = originais.at(-1) || null;
      const retif = retifs.at(-1);
      const origValor = original ? valorDeclaracao(tipo, original) : {};
      const novoValor = valorDeclaracao(tipo, retif);
      const campos = [...new Set([...Object.keys(origValor), ...Object.keys(novoValor)])];
      const transmissao = retif.transmissao || '';
      campos.forEach((campo) => rows.push({
        tipo, cnpj: cnpj(retif), competencia: competencia(retif), campo,
        valorOriginal: original ? Number(origValor[campo] || 0) : null,
        valorRetificador: Number(novoValor[campo] || 0),
        diferenca: original ? Number(novoValor[campo] || 0) - Number(origValor[campo] || 0) : null,
        reciboRetificado: reciboAnterior(retif) || '', reciboRetificador: retif.recibo || '', transmissao,
        razao: retif.motivoRetificacao || retif.justificativa || 'Não informada nos documentos analisados',
        arquivoOriginal: original && (original.arquivo || original.nome || original.name) || 'Original não localizado',
        arquivoRetificador: retif.arquivo || retif.nome || retif.name || ''
      }));
    });
  });
  return rows;
}

const api = { periodosPendencias, retificacoes };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.DociGovernanca = api;
})(typeof window !== 'undefined' ? window : globalThis);
