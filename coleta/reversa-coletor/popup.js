// Popup do Reversa Coletor: escolhe o cliente, confere os últimos 60 meses no dossiê e baixa os originais.
// Usa a sessão do Reversa já aberta no Chrome. Não acessa o e-CAC e não guarda senha nem certificado.
'use strict';
const P = globalThis.ReversaPlano;
const PADRAO = 'https://reversa.argusprime.com.br';
const $ = (id) => document.getElementById(id);
const st = { base: PADRAO, demo: false, cliente: null, plano: null };

function el(tag, props = {}, ...filhos) {
  const n = document.createElement(tag);
  Object.entries(props).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k in n) n[k] = v; else n.setAttribute(k, v); });
  filhos.flat().forEach((f) => n.append(f instanceof Node ? f : document.createTextNode(String(f))));
  return n;
}
const cnpjFmt = (c) => String(c || '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesFmt = (p) => /^\d{4}-\d{2}$/.test(p) ? MESES[Number(p.slice(5)) - 1] + '/' + p.slice(0, 4) : p;
const seguro = (s) => String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '_').trim().slice(0, 120) || 'sem-nome';

function aviso(texto, erro = false) { const c = $('conexao'); c.textContent = texto; c.classList.toggle('erro', erro); }

async function api(caminho) {
  const r = await fetch(st.base + '/api/v1/' + caminho, { credentials: 'include', headers: { Accept: 'application/json' } });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error((dados.error && dados.error.message) || 'Falha ao consultar o Reversa.'); e.status = r.status; throw e; }
  return dados;
}

// ---------- dados fictícios ----------
const DEMO_CLIENTES = [
  { id: 'demo-1', legalName: 'Indústria Exemplo Ltda', cnpj: '11222333000181' },
  { id: 'demo-2', legalName: 'Comércio Exemplo S.A.', cnpj: '44555666000110' }
];
function demoDocumentos() {
  const j = P.janela();
  const docs = [];
  j.meses.forEach((m, i) => {
    if (i % 7 !== 3) docs.push({ tipo: 'efd_contribuicoes', competencia: m, sha256: 'demo' + i, name: 'PISCOFINS_' + m.replace('-', '') + '.txt' });
    if (i % 5 !== 0) docs.push({ tipo: 'efd_icms_ipi', competencia: m, sha256: 'demoi' + i, name: 'SPED_' + m.replace('-', '') + '.txt' });
  });
  j.anos.slice(0, -1).forEach((a) => { docs.push({ tipo: 'ecd', competencia: a + '-01', sha256: 'ecd' + a, name: 'ECD_' + a + '.txt' }); docs.push({ tipo: 'ecf', competencia: a + '-01', sha256: 'ecf' + a, name: 'ECF_' + a + '.txt' }); });
  return docs;
}

// ---------- conexão ----------
async function verificar() {
  if (st.demo) return aviso('Modo demonstração: dados fictícios, nada é enviado ao Reversa.');
  try {
    const me = await api('me');
    aviso('Conectado ao Reversa como ' + me.user.name + ' · ' + me.organization.name);
    $('busca').disabled = false;
  } catch (e) {
    aviso(e.status === 401 ? 'Entre no Reversa neste Chrome e abra o coletor de novo.' : 'Não foi possível falar com o Reversa (' + e.message + ').', true);
    if (e.status === 401) {
      const b = el('button', { class: 'link', onclick: () => chrome.tabs.create({ url: st.base + '/login.html' }) }, 'Abrir o login do Reversa');
      $('conexao').append(' ', b);
    }
  }
}

// ---------- cliente ----------
let atraso;
function buscar() {
  clearTimeout(atraso);
  atraso = setTimeout(async () => {
    const q = $('busca').value.trim();
    const ul = $('resultados');
    ul.replaceChildren();
    if (q.length < 2) { ul.hidden = true; return; }
    try {
      const lista = st.demo
        ? DEMO_CLIENTES.filter((c) => (c.legalName + c.cnpj).toLowerCase().includes(q.toLowerCase().replace(/\D/g, '') || q.toLowerCase()))
        : (await api('taxpayers?q=' + encodeURIComponent(q))).taxpayers;
      lista.slice(0, 30).forEach((c) => ul.append(el('li', { onclick: () => escolher(c) }, c.legalName, el('small', {}, cnpjFmt(c.cnpj) || 'sem CNPJ'))));
      if (!lista.length) ul.append(el('li', {}, 'Nenhum cliente encontrado.'));
      ul.hidden = false;
    } catch (e) { aviso(e.message, true); }
  }, 300);
}

function escolher(c) {
  st.cliente = { id: c.id, nome: c.legalName, cnpj: c.cnpj };
  st.plano = null;
  $('resultados').hidden = true;
  $('busca').value = '';
  const box = $('cliente');
  box.replaceChildren(el('b', {}, c.legalName), el('small', {}, cnpjFmt(c.cnpj) || 'sem CNPJ'));
  box.hidden = false;
  $('resultado').replaceChildren();
  if (!st.demo) chrome.storage.local.set({ ultimoCliente: st.cliente });
  atualizarBotoes();
}

// ---------- obrigações ----------
function obrigacoesMarcadas() { return [...document.querySelectorAll('#obrigacoes input:checked')].map((i) => i.value); }
function montarObrigacoes(marcadas) {
  const box = $('obrigacoes');
  Object.entries(P.OBRIGACOES).forEach(([tipo, ob]) => {
    const cb = el('input', { type: 'checkbox', value: tipo, checked: marcadas ? marcadas.includes(tipo) : ob.fonte === 'receitanetbx', onchange: () => { chrome.storage.local.set({ obrigacoes: obrigacoesMarcadas() }); atualizarBotoes(); } });
    box.append(el('label', {}, cb, ob.nome));
  });
  const j = P.janela();
  $('janela').textContent = 'Janela móvel: ' + mesFmt(j.inicio) + ' a ' + mesFmt(j.fim) + ' (60 meses encerrados). Anuais: ' + j.anos[0] + ' a ' + j.anos[j.anos.length - 1] + '.';
}

function atualizarBotoes() {
  const pronto = Boolean(st.cliente) && obrigacoesMarcadas().length > 0;
  $('conferir').disabled = !pronto;
  const temDocs = st.plano && st.plano.obrigacoes.some((o) => o.presentes > 0);
  $('baixar').disabled = !temDocs || st.demo;
  $('exportar').disabled = !st.plano;
}

// ---------- plano ----------
async function conferir() {
  $('conferir').disabled = true;
  try {
    const obrigacoes = obrigacoesMarcadas();
    st.plano = st.demo
      ? P.montar({ documentos: demoDocumentos(), obrigacoes })
      : (await api('taxpayers/' + encodeURIComponent(st.cliente.id) + '/coleta?obrigacoes=' + encodeURIComponent(obrigacoes.join(',')))).plano;
    desenhar(st.plano);
  } catch (e) {
    $('resultado').replaceChildren(el('p', { class: 'nota' }, e.message));
  } finally { atualizarBotoes(); }
}

function desenhar(plano) {
  const r = plano.resumo;
  const blocos = plano.obrigacoes.map((o) => {
    const faltam = o.itens.filter((i) => i.estado === 'ausente').map((i) => mesFmt(i.periodo));
    const pct = o.esperadas ? Math.round((o.presentes / o.esperadas) * 100) : 0;
    const det = faltam.length
      ? el('details', {}, el('summary', {}, faltam.length + ' período(s) faltando'), el('div', { class: 'periodos' }, faltam.map((f) => el('span', {}, f))))
      : el('p', { class: 'nota' }, 'Completo na janela.');
    const fonte = o.fonte === 'receitanetbx' ? 'Chega pelo ReceitanetBX-Serviço' : 'Envio manual (sem conector oficial ainda)';
    return el('div', { class: 'ob' },
      el('div', { class: 'topo' }, el('span', {}, o.nome), el('span', {}, o.presentes + '/' + o.esperadas)),
      el('div', { class: 'barra' }, el('i', { style: 'width:' + pct + '%' })),
      el('p', { class: 'nota' }, fonte), det);
  });
  $('resultado').replaceChildren(el('p', { class: 'resumo' }, r.presentes + ' de ' + r.esperadas + ' períodos no dossiê (' + r.percentual + '%)'), ...blocos);
}

// ---------- downloads ----------
function itensParaBaixar() {
  const pasta = 'Reversa/' + seguro(st.cliente.cnpj + ' - ' + st.cliente.nome);
  const vistos = new Set();
  const itens = [];
  st.plano.obrigacoes.forEach((o) => o.itens.forEach((i) => i.documentos.forEach((d) => {
    if (!d.sha256 || vistos.has(d.sha256)) return;
    vistos.add(d.sha256);
    itens.push({
      url: st.base + '/api/v1/taxpayers/' + encodeURIComponent(st.cliente.id) + '/documents?download=1&sha256=' + encodeURIComponent(d.sha256),
      filename: pasta + '/' + seguro(o.nome) + '/' + seguro(i.periodo) + '/' + seguro(d.nome || d.sha256.slice(0, 12))
    });
  })));
  return itens;
}

async function baixar() {
  const itens = itensParaBaixar();
  const r = await chrome.runtime.sendMessage({ tipo: 'fila:iniciar', itens, cliente: st.cliente.nome });
  if (r && r.erro) return aviso(r.erro, true);
  acompanhar();
}

let relogio;
async function acompanhar() {
  clearInterval(relogio);
  const pintar = async () => {
    const f = await chrome.runtime.sendMessage({ tipo: 'fila:estado' });
    const box = $('fila');
    if (!f || (!f.ativo && !f.terminouEm)) { box.hidden = true; return; }
    box.hidden = false;
    const linhas = [el('b', {}, (f.ativo ? 'Baixando ' : 'Fila concluída: ') + f.feitos + ' de ' + f.total + (f.cliente ? ' · ' + f.cliente : ''))];
    if (f.atual) linhas.push(el('small', {}, f.atual));
    if (f.falhas.length) linhas.push(el('p', { class: 'nota' }, f.falhas.length + ' arquivo(s) com falha. Confira se a sessão do Reversa continua aberta.'));
    if (f.cancelado) linhas.push(el('p', { class: 'nota' }, 'Fila cancelada.'));
    if (f.ativo) linhas.push(el('button', { class: 'link', onclick: () => chrome.runtime.sendMessage({ tipo: 'fila:cancelar' }) }, 'Cancelar'));
    box.replaceChildren(...linhas);
    if (!f.ativo) clearInterval(relogio);
  };
  await pintar();
  relogio = setInterval(pintar, 1000);
}

// ---------- exportação ----------
function exportar() {
  const linhas = [['cliente', 'cnpj', 'obrigacao', 'periodo', 'situacao', 'versoes']];
  st.plano.obrigacoes.forEach((o) => o.itens.forEach((i) => linhas.push([st.cliente.nome, st.cliente.cnpj, o.nome, i.periodo, i.estado === 'presente' ? 'no dossiê' : 'faltando', i.versoes])));
  const csv = '﻿' + linhas.map((l) => l.map((c) => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const nome = 'Reversa/' + seguro(st.cliente.cnpj + ' - ' + st.cliente.nome) + '/pendencias-' + st.plano.janela.fim + '.csv';
  chrome.downloads.download({ url, filename: nome, conflictAction: 'uniquify' }, () => setTimeout(() => URL.revokeObjectURL(url), 10000));
}

// ---------- configuração ----------
async function salvarServidor() {
  const v = $('servidor').value.trim().replace(/\/+$/, '');
  let u; try { u = new URL(v); } catch { return aviso('Endereço inválido.', true); }
  const local = (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1'));
  if (!(u.protocol === 'https:' && u.hostname === 'reversa.argusprime.com.br') && !local) return aviso('Use o endereço oficial do Reversa ou um servidor local de teste.', true);
  if (local && !(await chrome.permissions.request({ origins: [u.protocol + '//' + u.hostname + '/*'] }))) return aviso('Permissão para o servidor local negada.', true);
  st.base = u.origin;
  await chrome.storage.local.set({ servidor: st.base });
  verificar();
}

async function iniciar() {
  const salvo = await chrome.storage.local.get(['servidor', 'obrigacoes', 'ultimoCliente']);
  st.base = salvo.servidor || PADRAO;
  $('servidor').value = st.base;
  montarObrigacoes(salvo.obrigacoes);
  $('busca').addEventListener('input', buscar);
  $('conferir').addEventListener('click', conferir);
  $('baixar').addEventListener('click', baixar);
  $('exportar').addEventListener('click', exportar);
  $('salvarServidor').addEventListener('click', salvarServidor);
  $('demo').addEventListener('click', () => {
    st.demo = !st.demo; st.cliente = null; st.plano = null;
    $('cliente').hidden = true; $('resultado').replaceChildren();
    $('demo').textContent = st.demo ? 'Sair da demonstração' : 'Simular com dados fictícios';
    verificar(); atualizarBotoes();
  });
  if (salvo.ultimoCliente) escolher({ id: salvo.ultimoCliente.id, legalName: salvo.ultimoCliente.nome, cnpj: salvo.ultimoCliente.cnpj });
  await verificar();
  acompanhar();
}

iniciar();
