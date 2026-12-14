// Cruzamentos entre documentos oficiais por CNPJ e competência.
// Cada cruzamento só compara números já lidos pelos motores; não interpreta a legislação.
'use strict';

const CODIGOS_MENSAIS = { '6912': 'PIS', '5856': 'COFINS' };
const TOLERANCIA = 0.01;

const r2 = (n) => Math.round(n * 100) / 100;
const digitos = (s) => String(s || '').replace(/\D/g, '');
// DCTFWeb grava "6912-01"; DARF grava "6912" ou "6912/01". Compara pelos 4 primeiros dígitos.
const codigoBase = (c) => digitos(c).slice(0, 4);

// dctfs: saída de motor-dctfweb.consolidar(). darfs: lista de motor-darf.lerDarfTexto() (com periodo.mes e periodo.ano).
// Saída: uma linha por CNPJ, competência e tributo mensal (PIS/COFINS).
function cruzarDctfComDarf({ dctfs = [], darfs = [] } = {}) {
  const linhas = new Map();
  const chave = (cnpj, ano, mes, tributo) => `${cnpj}|${ano}-${String(mes).padStart(2, '0')}|${tributo}`;

  for (const d of dctfs) {
    const cnpj = digitos(d.cnpj);
    const m = /^(\d{4})-(\d{2})$/.exec(d.competencia || '');
    if (!cnpj || !m) continue;
    for (const deb of d.debitos || []) {
      const tributo = CODIGOS_MENSAIS[codigoBase(deb.codigo)];
      if (!tributo) continue;
      const k = chave(cnpj, m[1], m[2], tributo);
      const l = linhas.get(k) || { cnpj, competencia: `${m[2]}/${m[1]}`, tributo, declarado: 0, pago: 0, darfs: 0, avisos: [] };
      l.declarado = r2(l.declarado + (deb.valor || 0));
      linhas.set(k, l);
    }
  }

  for (const f of darfs) {
    const tributo = CODIGOS_MENSAIS[codigoBase(f.codigoReceita)];
    const cnpj = digitos(f.cnpj);
    if (!tributo) continue;
    if (!f.periodo || !f.periodo.mes || !f.periodo.ano) continue;
    const mes = String(f.periodo.mes).padStart(2, '0');
    const k = chave(cnpj, f.periodo.ano, mes, tributo);
    const l = linhas.get(k) || { cnpj, competencia: `${mes}/${f.periodo.ano}`, tributo, declarado: 0, pago: 0, darfs: 0, avisos: [] };
    l.pago = r2(l.pago + (f.principal || 0));
    l.darfs += 1;
    linhas.set(k, l);
  }

  return [...linhas.values()].map((l) => {
    const diferenca = r2(l.declarado - l.pago);
    let situacao;
    if (l.declarado === 0 && l.darfs === 0) situacao = 'sem_dados';
    else if (l.darfs === 0) situacao = 'sem_darf';
    else if (l.declarado === 0) situacao = 'darf_sem_dctf';
    else if (Math.abs(diferenca) <= TOLERANCIA) situacao = 'confere';
    else situacao = diferenca > 0 ? 'pago_a_menos' : 'pago_a_mais';
    const avisos = [];
    if (situacao === 'sem_darf') avisos.push('DCTFWeb declara débito sem DARF pago no período informado.');
    if (situacao === 'darf_sem_dctf') avisos.push('DARF pago sem débito na DCTFWeb da mesma competência.');
    if (situacao === 'pago_a_menos') avisos.push('Valor declarado maior que o principal pago: conferir pagamentos faltantes, parcelamento ou compensação.');
    if (situacao === 'pago_a_mais') avisos.push('Principal pago maior que o declarado: conferir DARF duplicado ou retificação.');
    return { ...l, diferenca, situacao, avisos };
  }).sort((a, b) => (a.cnpj + a.competencia + a.tributo).localeCompare(b.cnpj + b.competencia + b.tributo));
}

module.exports = { cruzarDctfComDarf, CODIGOS_MENSAIS, TOLERANCIA };
