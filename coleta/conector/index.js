'use strict';
// Conector único da coleta: uma fila, um certificado (na VPS), várias fontes plugáveis.
// Cada fonte entra como um "adaptador" com { executar(pedido) }. Fonte sem adaptador homologado
// fica com seus pedidos parados na fila (nada é simulado como se tivesse sido coletado).
const plano = require('../reversa-coletor/plano');

// [VALIDAR] obrigações e periodicidades de eSocial, Reinf, e-CAC e Simples conforme teste real.
const FONTES = {
  receitanetbx: { nome: 'ReceitanetBX', obrigacoes: { efd_contribuicoes: 'mensal', efd_icms_ipi: 'mensal', ecd: 'anual', ecf: 'anual' } },
  esocial: {
    nome: 'eSocial', obrigacoes: { esocial_eventos: 'mensal' },
    // Notas do manual levantadas na conversa anterior [VALIDAR]: indisponível dias 1–7; até 10 acessos/dia por empregador.
    bloqueada: (agora) => diaSP(agora) <= 7,
    limiteDiario: 10,
  },
  reinf: { nome: 'EFD-Reinf', obrigacoes: { efd_reinf: 'mensal' } },
  ecac: { nome: 'e-CAC', obrigacoes: { dctf: 'mensal', dctfweb: 'mensal', pagamentos: 'mensal', perdcomp: 'atual', situacao_fiscal: 'atual' } },
  simples: { nome: 'Simples Nacional', obrigacoes: { pgdas_d: 'mensal', defis: 'anual' } },
};

const MAX_TENTATIVAS = 8;
const MIN = 60 * 1000;

function diaSP(agora) {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', day: 'numeric' }).format(agora));
}

// Espera progressiva: 15 min, 30, 1 h, 2 h ... até 24 h.
function espera(tentativas) {
  return Math.min(15 * MIN * 2 ** Math.max(0, tentativas - 1), 24 * 60 * MIN);
}

// Lista de pedidos para um cliente cobrir a janela de 5 anos em todas as fontes pedidas.
function planejar({ fontes = Object.keys(FONTES), agora = new Date() } = {}) {
  const j = plano.janela(agora);
  const pedidos = [];
  for (const fonte of fontes) {
    const f = FONTES[fonte]; if (!f) throw new Error(`FONTE_DESCONHECIDA ${fonte}`);
    for (const [obrigacao, per] of Object.entries(f.obrigacoes)) {
      const comps = per === 'mensal' ? j.meses : per === 'anual' ? j.anos.map(String) : ['atual'];
      for (const competencia of comps) pedidos.push({ fonte, obrigacao, competencia });
    }
  }
  return pedidos;
}

// Grava na fila sem duplicar (pode rodar todo mês: só entram as competências novas).
async function enfileirar(db, autorizacaoId, pedidos) {
  let novos = 0;
  for (const p of pedidos) {
    const r = await db.query(`insert into pedidos_coleta (autorizacao_id, fonte, obrigacao, competencia)
      values ($1,$2,$3,$4) on conflict (autorizacao_id, fonte, obrigacao, competencia) do nothing returning id`,
      [autorizacaoId, p.fonte, p.obrigacao, p.competencia]);
    novos += r.rows.length;
  }
  return novos;
}

// Traduz o erro do adaptador no desfecho que o painel mostra.
function classificar(e) {
  const c = e && e.code;
  if (c === 'INDISPONIVEL') return { estado: 'pendente', pausaFonte: true };
  if (c === 'PROCESSANDO') return { estado: 'pendente', aguardar: 60 * MIN };
  if (['PROCURACAO_INSUFICIENTE', 'CAPTCHA', '2FA', 'INTERVENCAO_HUMANA'].includes(c)) return { estado: 'aguardando_humano' };
  if (c === 'NAO_ENCONTRADO') return { estado: 'sem_documento' };
  return { estado: 'pendente', falhaTecnica: true };
}

// Um ciclo: pega o próximo pedido elegível de cada fonte com adaptador e executa.
async function executarCiclo({ db, adaptadores = {}, agora = () => new Date() }) {
  const resultados = [];
  for (const fonte of Object.keys(FONTES)) {
    const ad = adaptadores[fonte];
    if (!ad || typeof ad.executar !== 'function') { resultados.push({ fonte, status: 'sem_adaptador' }); continue; }
    const f = FONTES[fonte]; const t = agora();
    if (f.bloqueada && f.bloqueada(t)) { resultados.push({ fonte, status: 'fora_da_janela' }); continue; }
    const pausa = (await db.query('select ate from pausas_fonte where fonte=$1 and ate > $2', [fonte, t])).rows[0];
    if (pausa) { resultados.push({ fonte, status: 'pausada' }); continue; }

    const limite = f.limiteDiario ? `and (select count(*) from pedidos_coleta x where x.autorizacao_id=p.autorizacao_id and x.fonte=p.fonte
      and x.atualizado_em >= date_trunc('day', $2::timestamptz at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
      and x.tentativas > 0) < ${Number(f.limiteDiario)}` : '';
    const cand = (await db.query(`select p.*, o.documento from pedidos_coleta p
      join autorizacoes a on a.id=p.autorizacao_id join outorgantes o on o.id=a.outorgante_id
      where p.fonte=$1 and p.estado='pendente' and p.proxima_tentativa <= $2
        and a.status='ativa' and a.validade_ate >= ($2::timestamptz at time zone 'America/Sao_Paulo')::date ${limite}
      order by p.proxima_tentativa, p.competencia limit 1`, [fonte, t])).rows[0];
    if (!cand) { resultados.push({ fonte, status: 'ocioso' }); continue; }

    let ok;
    try {
      ok = await db.query(`update pedidos_coleta set estado='em_execucao', tentativas=tentativas+1, atualizado_em=$2
        where id=$1 and estado='pendente' returning id`, [cand.id, t]);
    } catch (e) { if (e.code === '23505') { resultados.push({ fonte, status: 'ocupado' }); continue; } throw e; }
    if (!ok.rows.length) { resultados.push({ fonte, status: 'ocupado' }); continue; }

    const tentativas = cand.tentativas + 1;
    let estado, desfecho = null, arquivos = 0, proxima = t;
    try {
      const r = await ad.executar({ id: cand.id, cnpj: cand.documento, obrigacao: cand.obrigacao, competencia: cand.competencia });
      if (!r || !Number.isSafeInteger(r.arquivos) || r.arquivos < 1) throw Object.assign(new Error('RESULTADO_INVALIDO'), { code: 'RESULTADO_INVALIDO' });
      estado = 'concluido'; arquivos = r.arquivos;
      await db.query('delete from pausas_fonte where fonte=$1', [fonte]);
    } catch (e) {
      const c = classificar(e); estado = c.estado; desfecho = (e && e.code) || 'FALHA_TECNICA';
      if (c.pausaFonte) {
        const p = (await db.query(`insert into pausas_fonte (fonte, ate, motivo) values ($1, $2, $3)
          on conflict (fonte) do update set falhas_seguidas=pausas_fonte.falhas_seguidas+1, motivo=$3,
          ate=$2::timestamptz + make_interval(secs => least(86400, 900 * power(2, pausas_fonte.falhas_seguidas))) returning ate`,
          [fonte, new Date(t.getTime() + 15 * MIN), desfecho])).rows[0];
        proxima = new Date(p.ate); // indisponibilidade não gasta tentativa
        await db.query('update pedidos_coleta set tentativas=tentativas-1 where id=$1', [cand.id]);
      } else if (c.aguardar) proxima = new Date(t.getTime() + c.aguardar);
      else if (c.falhaTecnica) {
        if (tentativas >= MAX_TENTATIVAS) estado = 'falhou';
        else proxima = new Date(t.getTime() + espera(tentativas));
      }
    }
    await db.query(`update pedidos_coleta set estado=$2, desfecho=$3, arquivos=$4, proxima_tentativa=$5, atualizado_em=$6 where id=$1`,
      [cand.id, estado, desfecho, arquivos, proxima, t]);
    await db.query(`insert into auditoria (ator, acao, autorizacao_id, detalhe) values ('worker', $1, $2, $3::jsonb)`,
      [`coleta.${estado}`, cand.autorizacao_id, JSON.stringify({ fonte, obrigacao: cand.obrigacao, competencia: cand.competencia, desfecho, arquivos })]);
    resultados.push({ fonte, status: estado, desfecho, pedido: cand.id });
  }
  return resultados;
}

// Resumo por fonte/estado para o painel do plugin.
async function situacao(db, autorizacaoId) {
  const r = await db.query(`select fonte, estado, count(*)::int n from pedidos_coleta where autorizacao_id=$1 group by 1,2 order by 1,2`, [autorizacaoId]);
  return r.rows;
}

module.exports = { FONTES, MAX_TENTATIVAS, espera, planejar, enfileirar, classificar, executarCiclo, situacao };
