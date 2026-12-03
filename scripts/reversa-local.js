#!/usr/bin/env node
'use strict';

// Servidor local para rodar o diagnóstico sem a VPS. Não expõe API nem aceita conexões externas.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const TIPOS = { '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

function arquivoRaiz(raiz, caminho) {
  const url = new URL(caminho, 'http://127.0.0.1');
  if (url.pathname.startsWith('/api/')) return null;
  const relativo = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const arquivo = path.resolve(raiz, relativo);
  return arquivo.startsWith(`${raiz}${path.sep}`) || arquivo === raiz ? arquivo : null;
}

function criarServidor(raiz = path.resolve(__dirname, '..')) {
  const base = path.resolve(raiz);
  return http.createServer((req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); return res.end(); }
    let arquivo;
    try { arquivo = arquivoRaiz(base, req.url || '/'); } catch { res.writeHead(400); return res.end(); }
    if (!arquivo || !fs.statSync(arquivo, { throwIfNoEntry: false })?.isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TIPOS[path.extname(arquivo).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(arquivo).on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); }).pipe(res);
  });
}

if (require.main === module) {
  const porta = Number(process.env.PORT || 4173);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new Error('PORT deve estar entre 1 e 65535.');
  criarServidor().listen(porta, '127.0.0.1', () => console.log(`Reversa local: http://127.0.0.1:${porta}/?local=1`));
}

module.exports = { criarServidor };
