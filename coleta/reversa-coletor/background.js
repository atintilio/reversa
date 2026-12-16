// Fila de downloads do Reversa Coletor. Fica no service worker para continuar mesmo com o popup fechado.
// Baixa somente arquivos que já estão no dossiê do Reversa (sessão do próprio usuário no Chrome).
'use strict';

const VAZIO = { ativo: false, total: 0, feitos: 0, falhas: [], atual: null, cancelado: false, cliente: null, terminouEm: null };
let cancelar = false;

async function estado() { return (await chrome.storage.session.get('fila')).fila || { ...VAZIO }; }
async function salvar(e) { await chrome.storage.session.set({ fila: e }); return e; }

function aguardaDownload(id) {
  return new Promise((resolve) => {
    const ouvir = (delta) => {
      if (delta.id !== id || !delta.state) return;
      if (delta.state.current === 'complete' || delta.state.current === 'interrupted') {
        chrome.downloads.onChanged.removeListener(ouvir);
        resolve(delta.state.current === 'complete' ? null : (delta.error && delta.error.current) || 'INTERROMPIDO');
      }
    };
    chrome.downloads.onChanged.addListener(ouvir);
  });
}

async function processar(itens, cliente) {
  cancelar = false;
  let e = await salvar({ ...VAZIO, ativo: true, total: itens.length, cliente });
  for (const item of itens) {
    if (cancelar) { e.cancelado = true; break; }
    e.atual = item.filename; await salvar(e);
    try {
      const id = await chrome.downloads.download({ url: item.url, filename: item.filename, conflictAction: 'uniquify', saveAs: false });
      const erro = await aguardaDownload(id);
      if (erro) e.falhas.push({ arquivo: item.filename, motivo: erro });
    } catch (err) {
      e.falhas.push({ arquivo: item.filename, motivo: String(err && err.message || err) });
    }
    e.feitos += 1; await salvar(e);
  }
  e.ativo = false; e.atual = null; e.terminouEm = new Date().toISOString();
  await salvar(e);
}

chrome.runtime.onMessage.addListener((msg, _sender, responder) => {
  (async () => {
    if (msg && msg.tipo === 'fila:estado') return responder(await estado());
    if (msg && msg.tipo === 'fila:cancelar') { cancelar = true; return responder(await estado()); }
    if (msg && msg.tipo === 'fila:iniciar') {
      const atual = await estado();
      if (atual.ativo) return responder({ erro: 'Já existe uma fila em andamento.' });
      const itens = (Array.isArray(msg.itens) ? msg.itens : []).filter((i) => i && typeof i.url === 'string' && typeof i.filename === 'string');
      if (!itens.length) return responder({ erro: 'Nenhum arquivo para baixar.' });
      processar(itens, msg.cliente || null);
      return responder({ ok: true, total: itens.length });
    }
    responder({ erro: 'Mensagem desconhecida.' });
  })();
  return true;
});
