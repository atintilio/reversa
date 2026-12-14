-- Transmissão com autorização registrada. Nada é enviado sem autorização válida para o conteúdo exato.
-- Não aplicar em produção sem backup e checagem prévia (ver deploy/ROTEIRO.md).
create table if not exists transmission_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  tipo varchar(20) not null,
  taxpayer_id uuid references taxpayers(id),
  payload jsonb not null,
  payload_hash varchar(64) not null,
  prepared_by uuid references users(id),
  created_at timestamptz not null default now(),
  constraint transmission_requests_tipo_ck check (tipo in ('PER', 'DCOMP'))
);

create table if not exists transmission_authorizations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  request_id uuid not null references transmission_requests(id),
  payload_hash varchar(64) not null,
  authorized_by uuid not null references users(id),
  authorized_role varchar(40) not null,
  authorized_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_by uuid references users(id)
);

create table if not exists transmission_attempts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id),
  authorization_id uuid not null references transmission_authorizations(id),
  status varchar(20) not null,
  reason varchar(120),
  protocolo varchar(120),
  attempted_by uuid references users(id),
  created_at timestamptz not null default now(),
  constraint transmission_attempts_status_ck check (status in ('enviado', 'recusado', 'incerto'))
);

-- Uma autorização só gera um envio bem-sucedido e não aceita novo envio enquanto houver resultado incerto.
create unique index if not exists transmission_attempts_one_sent_uq on transmission_attempts (authorization_id) where status = 'enviado';
create unique index if not exists transmission_attempts_one_uncertain_uq on transmission_attempts (authorization_id) where status = 'incerto';

-- Um protocolo de recibo só pode ser registrado uma vez por organização.
create unique index if not exists transmission_attempts_protocolo_uq on transmission_attempts (organization_id, protocolo) where status = 'enviado';
