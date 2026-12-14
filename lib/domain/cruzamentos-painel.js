// Painel de cruzamentos do cliente: chama cada motor de cruzamento com as fontes que o CRM já tem.
// Não inventa dados: se uma fonte exigida faltar, o cruzamento sai como 'sem_fonte' com o motivo.
// Fontes (chaves de `fontes`, todas opcionais; saídas dos motores existentes, sem alterá-los):
//   dctfs              consolidado da DCTFWeb (motor-dctfweb.consolidar)
//   darfs              DARFs lidas (motor-darf.lerDarfTexto)
//   ecf                ECFs lidas (motor-ecf.lerEcf), uma por arquivo
//   ecd                ECD lida (motor-ecd.lerEcd), um arquivo
//   efdIcms            EFD-ICMS/IPI lida (motor-efd-icms.lerEfdIcms), um arquivo
//   efdContribuicoes   EFD-Contribuições lida (motor-creditos.lerEfdContribuicoes), uma por arquivo
//   pgdas              PGDAS-D consolidado (motor-pgdas.consolidar)
//   esocial            apuração do eSocial (motor-esocial.apurar), um objeto
//   nfes               NF-e lidas (nfe-xml.lerNfeXml().notas)
//   reinf              retenções do EFD-Reinf, estrutura normalizada (ainda não há leitor no repositório)
'use strict';

const { cruzarDctfComDarf } = require('./cruzamentos');
const { cruzarDarfComEcf } = require('./cruz-darf-ecf');
const { cruzarDctfComEfd } = require('./cruz-dctf-efd');
const { cruzarEsocialComDctf } = require('./cruz-esocial-dctf');
const { cruzarPgdasComEfd } = require('./cruz-pgdas-efd');
const { cruzarReinfComDctf } = require('./cruz-reinf-dctf');
const { codigosRetencaoLei9711 } = require('./codigos-dctf');
const { cruzarNfeComEfd } = require('./cruz-nfe-efd');
const { cruzarEcdComEcf } = require('./cruz-ecd-ecf');

const vazio = (v) => v == null || (Array.isArray(v) ? v.length === 0 : typeof v === 'object' && Object.keys(v).length === 0);

// Um arquivo por vez: lista vazia é fonte ausente; mais de um arquivo não é escolhido pelo painel.
function unico(v) {
  if (!Array.isArray(v)) return v;
  return v.length === 1 ? v[0] : null;
}
const maisDeUm = (v) => Array.isArray(v) && v.length > 1;

const item = (referencia, situacao, diferenca = null, avisos = []) => ({ referencia, situacao, diferenca, avisos });

const DEFINICOES = [
  {
    id: 'dctf_darf',
    nome: 'DCTFWeb x DARF (PIS/COFINS, mensal)',
    fontes: { dctfs: 'DCTFWeb consolidada', darfs: 'DARFs pagas' },
    executar: (f) => ({
      itens: cruzarDctfComDarf({ dctfs: f.dctfs, darfs: f.darfs })
        .map((r) => item(`${r.cnpj} ${r.competencia} ${r.tributo}`, r.situacao, r.diferenca, r.avisos)),
      avisos: []
    })
  },
  {
    id: 'darf_ecf',
    nome: 'DARF x ECF (IRPJ/CSLL, trimestral)',
    fontes: { darfs: 'DARFs pagas', ecf: 'ECF' },
    executar: (f) => {
      const r = cruzarDarfComEcf({ darfs: f.darfs, ecf: f.ecf });
      return {
        itens: r.linhas.map((l) => item(`${l.cnpj} ${l.ano} T${l.trimestre}`, l.situacao, l.diferenca, l.avisos)),
        avisos: r.avisos
      };
    }
  },
  {
    id: 'dctf_efd',
    nome: 'DCTFWeb x EFD-Contribuições (débito de PIS/COFINS)',
    fontes: { dctfs: 'DCTFWeb consolidada', efdContribuicoes: 'EFD-Contribuições' },
    executar: (f) => {
      const r = cruzarDctfComEfd({ dctfs: f.dctfs, efd: f.efdContribuicoes });
      return {
        itens: r.resultados.map((l) => item(`${l.cnpj} ${l.competencia} ${l.tributo}`, l.situacao, l.diferenca, l.observacoes)),
        avisos: r.avisos
      };
    }
  },
  {
    id: 'esocial_dctf',
    nome: 'eSocial x DCTFWeb (contribuição previdenciária)',
    fontes: { esocial: 'apuração do eSocial', dctfs: 'DCTFWeb consolidada' },
    executar: (f) => {
      const r = cruzarEsocialComDctf({ esocial: f.esocial, dctfs: f.dctfs });
      return {
        itens: r.linhas.map((l) => item(`${l.cnpjRaiz} ${l.competencia}`, l.situacao, l.diferenca)),
        avisos: r.avisos
      };
    }
  },
  {
    id: 'pgdas_efd',
    nome: 'PGDAS-D x EFD-Contribuições (receita bruta)',
    fontes: { pgdas: 'PGDAS-D', efdContribuicoes: 'EFD-Contribuições' },
    executar: (f) => ({
      itens: cruzarPgdasComEfd({ pgdas: f.pgdas, efd: f.efdContribuicoes })
        .map((l) => item(`${l.cnpj} ${l.competencia}`, l.status, l.diferenca, l.avisos)),
      avisos: []
    })
  },
  {
    id: 'reinf_dctf',
    nome: 'EFD-Reinf x DCTFWeb (retenções)',
    fontes: { reinf: 'retenções do EFD-Reinf', dctfs: 'DCTFWeb consolidada' },
    executar: (f) => {
      // Painel: compara só os códigos de retenção da Lei 9.711/98 na DCTFWeb (1141-06, 1162-01).
      const r = cruzarReinfComDctf({ reinf: f.reinf, dctfs: f.dctfs, opcoes: { codigosRetencaoDctf: codigosRetencaoLei9711() } });
      return {
        itens: r.resultados.map((l) => item(`${l.cnpj} ${l.competencia}`, l.classificacao, l.diferenca)),
        avisos: r.ignorados.map((g) => `Registro ignorado (${g.origem}, item ${g.indice + 1}): ${g.motivo}.`)
      };
    }
  },
  {
    id: 'nfe_efd',
    nome: 'NF-e x EFD (notas de entrada)',
    fontes: { nfes: 'NF-e lidas', efdIcms: 'EFD-ICMS/IPI', efdContribuicoes: 'EFD-Contribuições' },
    exigeUm: [{ chaves: ['efdIcms', 'efdContribuicoes'], rotulo: 'EFD-ICMS/IPI ou EFD-Contribuições' }],
    verificar: (f) => (maisDeUm(f.efdContribuicoes) ? 'Mais de uma EFD-Contribuições informada; o cruzamento aceita um arquivo por vez.' : null),
    executar: (f) => {
      const r = cruzarNfeComEfd({ nfes: f.nfes, efd: { icms: unico(f.efdIcms) || undefined, contribuicoes: unico(f.efdContribuicoes) || undefined } });
      return {
        itens: r.itens.map((i) => item(i.chave || i.nfe?.numero || '(sem chave)', i.status, null, i.motivo ? [i.motivo] : [])),
        avisos: [...r.lacunas, ...r.avisos]
      };
    }
  },
  {
    id: 'ecd_ecf',
    nome: 'ECD x ECF (identificação e período)',
    fontes: { ecd: 'ECD', ecf: 'ECF' },
    verificar: (f) => (maisDeUm(f.ecf) ? 'Mais de uma ECF informada; o cruzamento aceita um arquivo por vez.' : null),
    executar: (f) => {
      const r = cruzarEcdComEcf({ ecd: f.ecd, ecf: unico(f.ecf) });
      const itens = r.divergencias.length
        ? r.divergencias.map((d) => item(d.campo, 'divergente', null, [d.motivo]))
        : [item('ECD x ECF', r.classificacao, null, [])];
      return { itens, avisos: [...r.avisos, ...r.naoComparados.map((c) => `Não comparado: ${c}.`)] };
    }
  }
];

function motivosSemFonte(def, fontes) {
  const faltando = Object.keys(def.fontes).filter((k) => vazio(fontes[k]));
  const motivos = faltando.map((k) => `${def.fontes[k]} não informada`);
  for (const g of def.exigeUm || []) {
    if (g.chaves.every((k) => vazio(fontes[k]))) motivos.push(`${g.rotulo} não informada`);
  }
  return motivos;
}

// Resultado de um cruzamento. situacao: sem_fonte | confere | com_diferencas | sem_dados.
function executarDefinicao(def, fontes) {
  const faltantes = motivosSemFonte(def, fontes);
  if (faltantes.length) {
    return { id: def.id, nome: def.nome, situacao: 'sem_fonte', motivo: faltantes.join('; '), conferidos: 0, diferencas: [], avisos: [] };
  }
  const erroEntrada = def.verificar ? def.verificar(fontes) : null;
  if (erroEntrada) {
    return { id: def.id, nome: def.nome, situacao: 'sem_fonte', motivo: erroEntrada, conferidos: 0, diferencas: [], avisos: [] };
  }
  const { itens, avisos } = def.executar(fontes);
  const diferencas = itens.filter((i) => i.situacao !== 'confere');
  const situacao = !itens.length ? 'sem_dados' : diferencas.length ? 'com_diferencas' : 'confere';
  return {
    id: def.id, nome: def.nome, situacao, motivo: situacao === 'sem_dados' ? 'Fontes lidas, mas nenhum item comparável.' : null,
    conferidos: itens.length - diferencas.length, diferencas, avisos
  };
}

// cliente: dados do CRM (crm.client(...).cliente). fontes: objeto com as chaves acima (opcional).
// Saída: { cliente: {id, legalName, cnpj}, cruzamentos: [...] }, uma entrada por cruzamento, na ordem fixa de DEFINICOES.
function cruzamentosDoCliente({ cliente = {}, fontes = {} } = {}) {
  const f = fontes || {};
  return {
    cliente: { id: cliente.id || null, legalName: cliente.legalName || null, cnpj: cliente.cnpj || null },
    cruzamentos: DEFINICOES.map((def) => executarDefinicao(def, f))
  };
}

// Chaves de fontes reconhecidas (todas as usadas por algum cruzamento). Chaves desconhecidas são ignoradas.
const FONTES_CONHECIDAS = [...new Set(DEFINICOES.flatMap((d) => Object.keys(d.fontes)))];

// Fontes efetivamente recebidas na requisição (não vazias e conhecidas), para a resposta dizer o que foi usado.
function fontesRecebidas(fontes) {
  const f = fontes || {};
  return FONTES_CONHECIDAS.filter((k) => !vazio(f[k]));
}

module.exports = {
  cruzamentosDoCliente,
  fontesRecebidas,
  FONTES_CONHECIDAS,
  DEFINICOES: DEFINICOES.map((d) => ({ id: d.id, nome: d.nome, fontes: Object.keys(d.fontes) }))
};
