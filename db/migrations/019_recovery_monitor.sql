-- 019 — Monitoramento pós-diagnóstico: operações, eventos e razão de saldo.
-- Valores monetários são inteiros em centavos para evitar arredondamento silencioso.
create table if not exists recovery_operations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  tax_case_id uuid not null references tax_cases(id),
  taxpayer_id uuid not null references taxpayers(id),
  thesis_id varchar(120),
  competence varchar(7),
  modality varchar(30) not null check (modality in ('compensacao', 'restituicao')),
  state varchar(40) not null default 'credito_identificado',
  original_cents bigint not null default 0 check (original_cents >= 0),
  updated_cents bigint not null default 0 check (updated_cents >= 0),
  authorized_cents bigint not null default 0 check (authorized_cents >= 0),
  rejected_cents bigint not null default 0 check (rejected_cents >= 0),
  refunded_cents bigint not null default 0 check (refunded_cents >= 0),
  source_refs jsonb not null default '[]'::jsonb,
  protocol varchar(180),
  deadline_at timestamptz,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (competence is null or competence ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  unique (organization_id, protocol)
);

create index if not exists recovery_operations_case_idx on recovery_operations (organization_id, tax_case_id, updated_at desc);
create index if not exists recovery_operations_state_idx on recovery_operations (organization_id, state, deadline_at);

create table if not exists recovery_operation_entries (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null references recovery_operations(id),
  entry_key varchar(180) not null,
  entry_type varchar(20) not null check (entry_type in ('credito', 'utilizacao', 'reserva', 'restituicao', 'reversao')),
  amount_cents bigint not null check (amount_cents >= 0),
  source_ref varchar(240),
  note text,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (operation_id, entry_key)
);

create index if not exists recovery_operation_entries_operation_idx on recovery_operation_entries (operation_id, created_at, id);

create table if not exists recovery_operation_events (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null references recovery_operations(id),
  state_from varchar(40),
  state_to varchar(40) not null,
  kind varchar(40) not null,
  note text,
  official_response jsonb not null default '{}'::jsonb,
  protocol varchar(180),
  actor_user_id uuid references users(id),
  actor_label varchar(240),
  created_at timestamptz not null default now()
);

create index if not exists recovery_operation_events_operation_idx on recovery_operation_events (operation_id, created_at, id);
