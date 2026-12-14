'use strict';
// Leitor de XML de NFS-e (nota fiscal de serviço eletrônica) para cruzamento com a EFD-Contribuições.
//
// PREMISSA A VALIDAR COM AMOSTRAS REAIS. Não há layout NFS-e nacional nem de município no repositório.
// A leitura segue as tags mais comuns do padrão ABRASF 2.x:
//   CompNfse > Nfse > InfNfse
//     Numero, CodigoVerificacao, DataEmissao
//     PrestadorServico (ou Prestador) > ... > CpfCnpj > Cnpj
//     TomadorServico (ou Tomador)     > ... > CpfCnpj > Cnpj | Cpf
//     Servico > Valores > ValorServicos, ValorIss, ValorPis, ValorCofins, ValorIr, ValorCsll, ValorInss
//     Servico > IssRetido (1 = retido, 2 = não retido), ItemListaServico, CodigoTributacaoMunicipio
//     ValorIssRetido (variação usada por algumas prefeituras; quando ausente, deriva de IssRetido)
// NÃO há garantia de cobertura para todos os municípios: cada prefeitura pode usar tags, nomes ou
// layouts diferentes (ex.: NFS-e nacional com infNFSe, tags próprias). Tag ausente vira null ou aviso;
// nenhum valor é inventado.
//
// Tolerante a namespace: aceita prefixos (nfse:InfNfse) e nomes de tag sem diferença de maiúsculas.
// Valores monetários usam ponto decimal (padrão do leiaute). Vírgula decimal gera aviso e valor null.

const NS = '(?:[\\w.-]+:)?';
const RE_DECIMAL = /^-?\d+(\.\d+)?$/;

function escapar(nome) { return nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// Todas as ocorrências de um elemento (com ou sem prefixo de namespace).
function elementos(xml, nome) {
  const re = new RegExp('<' + NS + escapar(nome) + '(\\s[^>]*)?(?:/>|>([\\s\\S]*?)</' + NS + escapar(nome) + '>)', 'gi');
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

// Valor monetário (ponto decimal). Ausente ou vazio: null. Formato inválido: null com aviso.
function valor(bloco, nome, avisos) {
  const t = texto(bloco, nome);
  if (t === null || t === '') return null;
  if (!RE_DECIMAL.test(t)) {
    avisos.push(nome + ' com formato inválido no XML ("' + t + '"); valor não utilizado.');
    return null;
  }
  return Number(t);
}

// CNPJ (ou CPF) de um bloco de identificação: procura Cnpj / Cpf dentro dele.
function cnpjDo(bloco) { return digitos(texto(bloco || '', 'Cnpj')) || null; }
function cpfDo(bloco) { return digitos(texto(bloco || '', 'Cpf')) || null; }

// Lê um XML de NFS-e (ou lote com várias InfNfse). Retorna { notas: [...], avisos: [...] }.
function lerNfseXml(xmlTexto) {
  const avisos = [];
  const s = String(xmlTexto == null ? '' : xmlTexto).replace(/^\uFEFF/, '').replace(/<\?xml[\s\S]*?\?>/, '');
  const infs = elementos(s, 'InfNfse');
  if (!infs.length) {
    avisos.push('XML sem bloco InfNfse: não está no layout ABRASF 2.x de NFS-e (premissa a validar com amostras reais).');
    return { notas: [], avisos };
  }
  const notas = infs.map(function (inf) {
    const b = inf.inner;
    const numero = texto(b, 'Numero') || '';
    const dataTxt = texto(b, 'DataEmissao') || '';
    const prest = elemento(b, 'PrestadorServico') || elemento(b, 'Prestador') || '';
    const tom = elemento(b, 'TomadorServico') || elemento(b, 'Tomador') || '';
    const prestadorCnpj = cnpjDo(prest);
    const tomadorCnpj = cnpjDo(tom);
    const tomadorCpf = cpfDo(tom);

    if (!numero) avisos.push('InfNfse sem Numero: nota não conferível por número.');
    if (!tomadorCnpj && !tomadorCpf) {
      avisos.push('NFS-e ' + (numero || '(sem número)') + ' sem CNPJ do tomador (TomadorServico/.../CpfCnpj/Cnpj ausente): conferência por tomador fica prejudicada.');
    }

    const issRetTxt = texto(b, 'IssRetido');
    const issRetido = issRetTxt === '1' || /^true$/i.test(issRetTxt || '') ? true
      : (issRetTxt === '2' || /^false$/i.test(issRetTxt || '') ? false : null);
    const vIss = valor(b, 'ValorIss', avisos);
    let vIssRetido = valor(b, 'ValorIssRetido', avisos);
    if (vIssRetido === null) {
      if (issRetido === true) vIssRetido = vIss;
      else if (issRetido === false) vIssRetido = 0;
    }

    return {
      numero: numero,
      codigoVerificacao: texto(b, 'CodigoVerificacao') || '',
      dataEmissao: dataTxt ? dataTxt.slice(0, 10) : null,
      prestadorCnpj: prestadorCnpj,
      tomadorCnpj: tomadorCnpj,
      tomadorCpf: tomadorCpf,
      codigoServico: texto(b, 'ItemListaServico') || '',
      codigoTributacaoMunicipio: texto(b, 'CodigoTributacaoMunicipio') || '',
      issRetido: issRetido,
      valores: {
        vServicos: valor(b, 'ValorServicos', avisos),
        vIss: vIss,
        vIssRetido: vIssRetido,
        vPisRet: valor(b, 'ValorPis', avisos),
        vCofinsRet: valor(b, 'ValorCofins', avisos),
        vIrRet: valor(b, 'ValorIr', avisos),
        vCsllRet: valor(b, 'ValorCsll', avisos),
        vInssRet: valor(b, 'ValorInss', avisos)
      }
    };
  });
  return { notas, avisos };
}

module.exports = { lerNfseXml };
