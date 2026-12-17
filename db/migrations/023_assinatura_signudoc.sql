-- Assinatura eletrônica de contratos pelo SignuDoc, enviada de dentro do CRM.
-- Não aplicar em produção sem backup e checagem prévia (ver deploy/ROTEIRO.md).
create table if not exists contract_signatures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  tax_case_id uuid not null references tax_cases(id),
  envelope_id varchar(80) unique,
  status varchar(20) not null default 'enviando',
  title varchar(240) not null,
  signers jsonb not null default '[]'::jsonb,
  pdf_sha256 varchar(64) not null,
  origem varchar(20) not null default 'gerado',
  signed_pdf bytea,
  certificate_pdf bytea,
  last_event varchar(40),
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint contract_signatures_status_ck check (status in ('enviando', 'sent', 'completed', 'declined', 'voided', 'expired', 'falhou')),
  constraint contract_signatures_origem_ck check (origem in ('gerado', 'enviado'))
);
create index if not exists contract_signatures_case_idx on contract_signatures (tax_case_id, created_at desc);
create table if not exists signudoc_webhook_events (
  webhook_id varchar(120) primary key,
  received_at timestamptz not null default now()
);
