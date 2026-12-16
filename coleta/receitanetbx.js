'use strict';
// Recebimento dos arquivos baixados pelo ReceitanetBX-Serviço (programa oficial da Receita, instalado na VPS).
// O serviço baixa os arquivos e grava logs JSON; este módulo lê esses logs, confere tamanho e hash
// e guarda cada original no dossiê do cliente (lib/document-store.js). Não conversa com a Receita.
//
// Manual do Usuário do Serviço ReceitanetBX v1.0 (nov/2020), seção 6.2: log de downloads em
// <pasta de gravação>/log/downloads, um arquivo por dia, um registro JSON por linha, com idpedido,
// idarquivo, ultimodownload, nome, tamanho, caminhodownload, hash e tipohash (ex.: "md5").
// "caminhodownload" é descrito como diretório, mas o exemplo do manual traz o caminho com o nome do
// arquivo e barras invertidas: o leitor aceita as duas formas.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { classify } = require('../lib/document-inventory');

const HASHES = { 'sha-256': 'sha256', sha256: 'sha256', 'sha-1': 'sha1', sha1: 'sha1', md5: 'md5', 'sha-512': 'sha512', sha512: 'sha512' };

function registros(texto) {
  const t = String(texto || '').trim();
  if (!t) return [];
  try {
    const v = JSON.parse(t);
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') {
      const lista = Object.values(v).find((x) => Array.isArray(x));
      return lista || [v];
    }
  } catch { /* uma linha por registro */ }
  return t.split(/\r?\n/).filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

function normaliza(r) {
  const low = Object.fromEntries(Object.entries(r || {}).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    idpedido: low.idpedido == null ? null : String(low.idpedido),
    idarquivo: low.idarquivo == null ? null : String(low.idarquivo),
    // O exemplo do manual usa barras invertidas; fora do Windows, viram "/".
    caminho: low.caminhodownload == null ? '' : (process.platform === 'win32' ? String(low.caminhodownload) : String(low.caminhodownload).replace(/\\/g, '/')),
    nome: low.nome == null ? '' : String(low.nome),
    tamanho: low.tamanho == null || low.tamanho === '' ? null : Number(low.tamanho),
    hash: low.hash == null ? '' : String(low.hash).trim().toLowerCase(),
    tipohash: low.tipohash == null ? '' : String(low.tipohash).trim().toLowerCase(),
    ultimodownload: low.ultimodownload == null ? null : String(low.ultimodownload)
  };
}

// O arquivo precisa estar dentro da pasta de downloads configurada (nada fora dela é lido).
async function localiza(reg, pastaDownloads) {
  const raiz = await fs.realpath(pastaDownloads);
  const candidatos = [];
  if (reg.caminho) {
    const base = path.isAbsolute(reg.caminho) ? reg.caminho : path.join(raiz, reg.caminho);
    candidatos.push(base);
    if (reg.nome) candidatos.push(path.join(base, reg.nome));
  } else if (reg.nome) candidatos.push(path.join(raiz, reg.nome));
  for (const c of candidatos) {
    let real;
    try { real = await fs.realpath(c); } catch { continue; }
    if (real !== raiz && !real.startsWith(raiz + path.sep)) continue;
    const st = await fs.stat(real);
    if (st.isFile()) return real;
  }
  return null;
}

async function processaRegistro(reg, { pastaDownloads, store, organizacao, clientePorCnpj, simular }) {
  const ref = { idpedido: reg.idpedido, idarquivo: reg.idarquivo, nome: reg.nome };
  if (!reg.nome && !reg.caminho) return { ...ref, estado: 'falha', motivo: 'REGISTRO_SEM_ARQUIVO' };
  const arquivo = await localiza(reg, pastaDownloads);
  if (!arquivo) return { ...ref, estado: 'falha', motivo: 'ARQUIVO_NAO_ENCONTRADO_NA_PASTA' };
  const buffer = await fs.readFile(arquivo);
  if (reg.tamanho != null && Number.isFinite(reg.tamanho) && reg.tamanho !== buffer.length) return { ...ref, estado: 'falha', motivo: 'TAMANHO_DIVERGENTE' };
  if (reg.hash) {
    const algoritmo = HASHES[reg.tipohash] || (reg.tipohash ? null : ({ 32: 'md5', 40: 'sha1', 64: 'sha256', 128: 'sha512' })[reg.hash.length]);
    if (!algoritmo) return { ...ref, estado: 'falha', motivo: 'TIPO_DE_HASH_DESCONHECIDO' };
    if (crypto.createHash(algoritmo).update(buffer).digest('hex') !== reg.hash) return { ...ref, estado: 'falha', motivo: 'HASH_DIVERGENTE' };
  }
  const nome = path.basename(reg.nome || arquivo);
  const ident = classify({ name: nome, buffer: buffer.subarray(0, 65536) });
  if (!ident.cnpj) return { ...ref, estado: 'pendente', motivo: 'CNPJ_NAO_IDENTIFICADO_NO_ARQUIVO', tipo: ident.tipo };
  const cliente = await clientePorCnpj(ident.cnpj);
  if (!cliente) return { ...ref, estado: 'pendente', motivo: 'CLIENTE_NAO_CADASTRADO', cnpj: ident.cnpj, tipo: ident.tipo };
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const base = { ...ref, cliente, cnpj: ident.cnpj, tipo: ident.tipo, competencia: ident.competencia, sha256 };
  if (simular) return { ...base, estado: 'simulado' };
  const { CHUNK } = require('../lib/document-store');
  let ultimo;
  for (let offset = 0; offset < buffer.length; offset += CHUNK) {
    ultimo = await store.upload(organizacao, cliente, { name: nome, sha256, size: buffer.length, offset, data: buffer.subarray(offset, offset + CHUNK).toString('base64') });
    if (ultimo.duplicate) break;
  }
  return { ...base, estado: ultimo && ultimo.duplicate ? 'ja_existia' : 'importado' };
}

// Registro do que já foi processado, para não reler o mesmo pedido a cada execução.
async function lerControle(arquivo) {
  try { return new Set(JSON.parse(await fs.readFile(arquivo, 'utf8'))); } catch (e) { if (e.code === 'ENOENT') return new Set(); throw e; }
}
async function gravarControle(arquivo, conjunto) {
  const temp = arquivo + '.' + crypto.randomUUID() + '.tmp';
  await fs.writeFile(temp, JSON.stringify([...conjunto]), { mode: 0o600 });
  await fs.rename(temp, arquivo);
}

async function importar({ pastaLogs, pastaDownloads, store, organizacao, clientePorCnpj, arquivoControle, simular = false }) {
  if (!pastaLogs || !pastaDownloads || !store || !organizacao || typeof clientePorCnpj !== 'function') throw new Error('CONFIGURACAO_RECEITANETBX_INCOMPLETA');
  const controle = arquivoControle ? await lerControle(arquivoControle) : new Set();
  // Aceita a pasta log/downloads ou a pasta log (usa a subpasta downloads, conforme o manual).
  try { if ((await fs.stat(path.join(pastaLogs, 'downloads'))).isDirectory()) pastaLogs = path.join(pastaLogs, 'downloads'); } catch { /* já é a pasta de downloads */ }
  const nomes = (await fs.readdir(pastaLogs)).filter((n) => !n.startsWith('.')).sort();
  const resultados = [];
  for (const n of nomes) {
    for (const bruto of registros(await fs.readFile(path.join(pastaLogs, n), 'utf8'))) {
      const reg = normaliza(bruto);
      const chave = [reg.idpedido, reg.idarquivo, reg.hash || reg.nome].join('|');
      if (controle.has(chave)) continue;
      let r;
      try { r = await processaRegistro(reg, { pastaDownloads, store, organizacao, clientePorCnpj, simular }); }
      catch (e) { r = { idpedido: reg.idpedido, idarquivo: reg.idarquivo, nome: reg.nome, estado: 'falha', motivo: e.code || 'ERRO_AO_IMPORTAR' }; }
      resultados.push({ ...r, log: n });
      if (!simular && (r.estado === 'importado' || r.estado === 'ja_existia')) controle.add(chave);
    }
  }
  if (arquivoControle && !simular) await gravarControle(arquivoControle, controle);
  const conta = (e) => resultados.filter((r) => r.estado === e).length;
  return {
    resumo: { lidos: resultados.length, importados: conta('importado'), jaExistiam: conta('ja_existia'), simulados: conta('simulado'), pendentes: conta('pendente'), falhas: conta('falha') },
    resultados
  };
}

module.exports = { importar, registros, normaliza };
