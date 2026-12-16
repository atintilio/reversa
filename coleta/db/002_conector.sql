-- Conector único: uma fila para todas as fontes (ReceitanetBX, eSocial, EFD-Reinf, e-CAC, Simples).
-- Cada pedido = um cliente (autorização) + uma fonte + uma obrigação + uma competência.
-- Só metadados. Nunca conteúdo de documento, senha, certificado ou sessão.

create table if not exists pedidos_coleta (
  id uuid primary key default gen_random_uuid(),
  autorizacao_id uuid not null references autorizacoes(id),
  fonte text not null check (fonte in ('receitanetbx','esocial','reinf','ecac','simples')),
  obrigacao text not null,
  competencia text not null,                      -- AAAA-MM, AAAA ou 'atual'
  estado text not null default 'pendente' check (estado in (
    'pendente',            -- na fila (inclui retentativas agendadas)
    'em_execucao',
    'aguardando_humano',   -- procuração insuficiente, captcha ou confirmação do gov.br: nunca contornados
    'concluido',           -- arquivo baixado, conferido e importado
    'sem_documento',       -- a fonte respondeu que não há documento (não significa ausência de movimento)
    'falhou',              -- esgotou as retentativas por falha técnica
    'cancelado'
  )),
  desfecho text,                                  -- último motivo: INDISPONIVEL, PROCESSANDO, PROCURACAO_INSUFICIENTE...
  tentativas int not null default 0,
  proxima_tentativa timestamptz not null default now(),
  arquivos int not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint pedidos_unicos unique (autorizacao_id, fonte, obrigacao, competencia)
);
create index if not exists pedidos_fila_idx on pedidos_coleta (estado, proxima_tentativa);
create unique index if not exists pedidos_um_em_execucao_uq
  on pedidos_coleta (autorizacao_id, fonte) where estado = 'em_execucao';

-- Pausa por fonte: quando o gov.br/e-CAC/eSocial cai, a fonte inteira espera, sem martelar o governo.
create table if not exists pausas_fonte (
  fonte text primary key,
  ate timestamptz not null,
  motivo text not null,
  falhas_seguidas int not null default 1
);
