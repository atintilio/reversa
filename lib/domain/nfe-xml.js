'use strict';
// Leitor do XML de NF-e (modelo 55) no layout padrão: nfeProc > NFe > infNFe.
// Lê somente campos do leiaute padrão:
//   infNFe@Id ("NFe" + 44 dígitos) = chave de acesso
//   ide/nNF, ide/serie, ide/dhEmi (ou dEmi) = número, série e data de emissão
//   emit/CNPJ, dest/CNPJ (dest/CPF quando não há CNPJ)
//   total/ICMSTot/vNF, vICMS, vIPI, vPIS, vCOFINS
// Não lê itens nem outros campos: o cruzamento usa só os totais.

const NS = '(?:[\\w.-]+:)?';
const RE_DECIMAL = /^-?\d+(\.\d+)?$/;

function escapar(nome) { return nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// Todas as ocorrências de um elemento (com ou sem prefixo de namespace).
function elementos(xml, nome) {
  const re = new RegExp('<' + NS + escapar(nome) + '(\\s[^>]*)?(?:/>|>([\\s\\S]*?)</' + NS + escapar(nome) + '>)', 'g');
  const out = [];
  let m;
  while ((m = re.exec(xml))) out.push({ attrs: m[1] || '', inner: m[2] === undefined ? '' : m[2] });
  return out;
}

// Conteúdo da primeira ocorrência do elemento, ou null se ausente.
function elemento(xml, nome) {
  const e = elementos(xml, nome)[0];
  return e ? e.inner : null;
}

function texto(xml, nome) {
  const t = elemento(xml || '', nome);
  return t === null ? null : t.trim();
}

function digitos(s) { return String(s == null ? '' : s).replace(/\D+/g, ''); }

// Valor monetário do leiaute (ponto decimal). Ausente ou vazio: null. Formato inválido: null com aviso.
function valor(bloco, nome, avisos) {
  const t = texto(bloco, nome);
  if (t === null || t === '') return null;
  if (!RE_DECIMAL.test(t)) {
    avisos.push(nome + ' com formato inválido no XML ("' + t + '"); valor não utilizado.');
    return null;
  }
  return Number(t);
}

// Lê um XML de NF-e (ou lote com várias NF-e). Retorna { notas: [...], avisos: [...] }.
function lerNfeXml(xml) {
  const avisos = [];
  const s = String(xml == null ? '' : xml).replace(/^﻿/, '').replace(/<\?xml[\s\S]*?\?>/, '');
  const infs = elementos(s, 'infNFe');
  if (!infs.length) {
    avisos.push('XML sem bloco infNFe: não está no layout padrão de NF-e.');
    return { notas: [], avisos };
  }
  const notas = infs.map(function (inf) {
    const b = inf.inner;
    const idMatch = /(?:^|\s)Id\s*=\s*"([^"]*)"/.exec(inf.attrs);
    const idm = idMatch ? /^NFe(\d{44})$/.exec(idMatch[1]) : null;
    if (!idm) avisos.push('infNFe sem Id "NFe" + 44 dígitos: chave de acesso ausente.');
    const ide = elemento(b, 'ide') || '';
    const dh = texto(ide, 'dhEmi') || texto(ide, 'dEmi') || '';
    const emit = elemento(b, 'emit') || '';
    const dest = elemento(b, 'dest') || '';
    const icmsTot = elemento(elemento(b, 'total') || '', 'ICMSTot') || '';
    return {
      chave: idm ? idm[1] : '',
      numero: texto(ide, 'nNF') || '',
      serie: texto(ide, 'serie') || '',
      dataEmissao: dh ? dh.slice(0, 10) : null,
      emitenteCnpj: digitos(texto(emit, 'CNPJ')) || null,
      destinatarioCnpj: digitos(texto(dest, 'CNPJ')) || null,
      destinatarioCpf: digitos(texto(dest, 'CPF')) || null,
      valores: {
        vNF: valor(icmsTot, 'vNF', avisos),
        vICMS: valor(icmsTot, 'vICMS', avisos),
        vIPI: valor(icmsTot, 'vIPI', avisos),
        vPIS: valor(icmsTot, 'vPIS', avisos),
        vCOFINS: valor(icmsTot, 'vCOFINS', avisos)
      }
    };
  });
  return { notas, avisos };
}

module.exports = { lerNfeXml };
