// Selic mensal consultada diretamente na série acumulada oficial do Sicalc/Receita Federal.
// A diferença entre acumulados consecutivos corresponde à taxa mensal; o mês corrente é excluído.
const TIMEOUT_MS = 8000;
const CACHE_MS = 12 * 60 * 60 * 1000;
const SICALC = 'https://sicalc.receita.fazenda.gov.br/sicalc/api/selic/acumulada';
const INICIO = '2014-12-01';

function mes(iso) {
  const m = /^(\d{4})-(\d{2})-01/.exec(String(iso || ''));
  return m ? `${m[1]}-${m[2]}` : null;
}
function anterior(ym) {
  const [a, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 2, 1));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}
function taxa(valor) {
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

function normalizarSicalcAcumulada(dados, agora = new Date()) {
  if (!Array.isArray(dados) || dados.length < 2) throw new Error('Sicalc retornou série acumulada inválida.');
  const atual = new Date(agora), mesAtual = atual.getFullYear() + '-' + String(atual.getMonth() + 1).padStart(2, '0');
  const tabela = {};
  let anteriorItem = null;
  for (const item of dados) {
    const ym = mes(item && item.data), valor = taxa(item && item.valor);
    if (!ym || valor === null) throw new Error('Sicalc retornou ponto mensal inválido.');
    if (anteriorItem) {
      const esperado = (() => { const [a, m] = anteriorItem.ym.split('-').map(Number); const d = new Date(Date.UTC(a, m, 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); })();
      if (ym !== esperado) throw new Error('Sicalc retornou lacuna na série mensal.');
      if (anteriorItem.ym < mesAtual) tabela[anteriorItem.ym] = Math.round((anteriorItem.valor - valor + Number.EPSILON) * 100) / 100;
    }
    anteriorItem = { ym, valor };
  }
  const ultimaPublicada = anterior(mesAtual);
  if (!Object.prototype.hasOwnProperty.call(tabela, ultimaPublicada)) throw new Error('Sicalc ainda não publicou a última taxa mensal completa.');
  return tabela;
}

async function baixar(fetchImpl, url) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetchImpl(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}
function dataFim(agora) {
  const d = new Date(agora);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01';
}

const FONTE = 'Receita Federal — Sicalc (série acumulada mensal)';
const FONTES = [{ nome: FONTE }];
let cache = null;
function limparCache() { cache = null; }

async function buscarTodas(fetchImpl = globalThis.fetch, agora = Date.now()) {
  try {
    const url = `${SICALC}/${INICIO}/${dataFim(agora)}`;
    const tabela = normalizarSicalcAcumulada(await baixar(fetchImpl, url), new Date(agora));
    return [{ nome: FONTE, tabela, erro: null }];
  } catch (e) {
    return [{ nome: FONTE, tabela: {}, erro: e && e.name === 'AbortError' ? 'timeout' : String((e && e.message) || e) }];
  }
}

async function obter(fetchImpl = globalThis.fetch, agora = Date.now()) {
  if (cache && agora - cache.em < CACHE_MS) return cache.dados;
  const fontes = await buscarTodas(fetchImpl, agora), f = fontes[0];
  if (f.erro || !Object.keys(f.tabela).length) return { ok: false, fontes: [{ nome: f.nome, ok: false, erro: f.erro || 'sem dados' }] };
  const chaves = Object.keys(f.tabela).sort();
  const dados = { ok: true, tabela: f.tabela, fontes: [{ nome: f.nome, ok: true, meses: chaves.length }],
    divergencias: [], ultimaCompetencia: chaves[chaves.length - 1], atualizadoEm: new Date(agora).toISOString(), uso: 'preliminar',
    aviso: 'Taxas obtidas do Sicalc/Receita Federal. A data do pagamento e o valor compensável devem ser confirmados no DOCI; o PER/DCOMP calcula o valor oficial na transmissão.' };
  cache = { em: agora, dados };
  return dados;
}

module.exports = { buscarTodas, obter, limparCache, normalizarSicalcAcumulada, FONTES };
