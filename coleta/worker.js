'use strict';
// Executor de leitura, deliberadamente sem adaptador governamental padrão.
// A conexão de controle deve ser fornecida pelo processo autorizado, separada do banco principal.
async function runOnce({sql, adapters, now = () => new Date()}) {
  if (!sql || !adapters) throw new Error('CONFIGURACAO_COLETA_AUSENTE');
  const rows = await sql`select t.id, t.tipo, t.autorizacao_id, a.servicos, a.validade_ate, o.documento
    from tarefas_coleta t join autorizacoes a on a.id=t.autorizacao_id join outorgantes o on o.id=a.outorgante_id
    where t.estado='pendente' and a.status='ativa' and a.validade_ate >= (now() at time zone 'America/Sao_Paulo')::date
    and not exists (select 1 from tarefas_coleta x where x.autorizacao_id=a.id and x.estado='em_execucao')
    order by t.criada_em limit 1`;
  const task = rows[0]; if (!task) return {status:'idle'};
  const adapter = Object.hasOwn(adapters, task.tipo) ? adapters[task.tipo] : null;
  // Serviços devem estar explicitamente mapeados, nunca inferidos por similaridade textual.
  if (!adapter || typeof adapter.read !== 'function' || typeof adapter.service !== 'string' || !Array.isArray(task.servicos) || !task.servicos.includes(adapter.service)) return {status:'blocked', reason:'SERVICO_NAO_HOMOLOGADO_OU_NAO_AUTORIZADO'};
  let claimed;
  try { claimed = await sql`update tarefas_coleta t set estado='em_execucao', tentativas=tentativas+1,iniciada_em=now()
    where t.id=${task.id} and t.estado='pendente' and exists(select 1 from autorizacoes a where a.id=t.autorizacao_id and a.status='ativa' and a.validade_ate >= (now() at time zone 'America/Sao_Paulo')::date and a.servicos ? ${adapter.service}) returning t.id`; }
  catch(e){if(e.code==='23505')return {status:'busy'};throw e;}
  if(!claimed.length)return {status:'busy'};
  let status='falhou', reason='FALHA_COLETA', count=0;
  try {
    // O adaptador deve revalidar a procuração na fonte imediatamente antes da leitura.
    if(typeof adapter.verify !== 'function' || await adapter.verify(task)!==true){status='aguardando_humano';reason='AUTORIZACAO_NAO_VERIFICADA';}
    else {const result=await adapter.read(task); if(!result || !Number.isSafeInteger(result.storedCount)||result.storedCount<0)throw new Error('INVALID_RESULT');count=result.storedCount;status='concluida';reason=null;}
  } catch(e){if(e && ['2FA','CAPTCHA'].includes(e.code)){status='aguardando_humano';reason=e.code;}}
  const summary=JSON.stringify({storedCount:count});
  await sql`update tarefas_coleta set estado=${status},motivo_pausa=${reason},resultado_resumo=${summary}::jsonb,finalizada_em=${now().toISOString()} where id=${task.id} and estado='em_execucao'`;
  await sql`insert into auditoria (ator,acao,autorizacao_id,tarefa_id,detalhe) values ('worker',${status},${task.autorizacao_id},${task.id},${summary}::jsonb)`;
  return {status,storedCount:count};
}
module.exports={runOnce};
