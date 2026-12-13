-- 020 — persistência operacional do Bloco 2.
create table if not exists finance_contracts (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id),
  tax_case_id uuid references tax_cases(id), version integer not null default 1,
  model varchar(20) not null check (model in ('fixo','percentual','hibrido')),
  fixed_cents bigint not null default 0 check (fixed_cents >= 0), rate numeric(9,6) not null default 0 check (rate >= 0),
  base varchar(30) not null default 'recuperado' check (base in ('potencial','autorizado','recuperado','recebido')),
  status varchar(20) not null default 'draft' check (status in ('draft','active','superseded','cancelled')),
  terms jsonb not null default '{}'::jsonb, created_by uuid references users(id), created_at timestamptz not null default now(),
  unique (organization_id, tax_case_id, version)
);
create table if not exists finance_receivables (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id), tax_case_id uuid references tax_cases(id),
  contract_id uuid not null references finance_contracts(id), state varchar(20) not null default 'projected' check (state in ('potential','projected','contracted','due','invoiced','received','overdue','cancelled','adjusted')),
  amount_cents bigint not null check (amount_cents >= 0), due_at timestamptz, received_cents bigint not null default 0 check (received_cents >= 0),
  idempotency_key varchar(180) not null, source_ref varchar(240), created_by uuid references users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (organization_id, idempotency_key)
);
create table if not exists finance_receipt_events (
  id uuid primary key default gen_random_uuid(), receivable_id uuid not null references finance_receivables(id), kind varchar(30) not null,
  amount_cents bigint not null check (amount_cents >= 0), source_ref varchar(240), created_by uuid references users(id), created_at timestamptz not null default now()
);
create table if not exists operational_projects (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id), taxpayer_id uuid references taxpayers(id), tax_case_id uuid references tax_cases(id),
  name varchar(240) not null, state varchar(30) not null default 'backlog' check (state in ('backlog','in_progress','blocked','review','done','cancelled')),
  priority varchar(20) not null default 'normal' check (priority in ('low','normal','high','urgent')), owner_user_id uuid references users(id), due_at timestamptz,
  created_by uuid references users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists operational_projects_org_idx on operational_projects (organization_id, state, due_at);
create table if not exists operational_tasks (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id), project_id uuid not null references operational_projects(id),
  title varchar(240) not null, state varchar(20) not null default 'todo' check (state in ('todo','doing','blocked','done','cancelled')), assignee_user_id uuid references users(id), due_at timestamptz,
  idempotency_key varchar(180), created_by uuid references users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (organization_id, idempotency_key)
);
create table if not exists operational_task_dependencies (
  task_id uuid not null references operational_tasks(id), depends_on_id uuid not null references operational_tasks(id), primary key (task_id, depends_on_id), check (task_id <> depends_on_id)
);
create table if not exists operational_notifications (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id), user_id uuid references users(id), kind varchar(40) not null,
  title varchar(240) not null, body text, target_path varchar(500), priority varchar(20) not null default 'normal', read_at timestamptz, idempotency_key varchar(180) not null,
  created_at timestamptz not null default now(), unique (organization_id, idempotency_key)
);
