# Tarefa: Atualizar CRM Reversa — Personal Design Peças Automotivas

## Objetivo
Gravar o diagnóstico tributário consolidado da Personal Design (CNPJ 05.875.580/0001-84)
no banco PostgreSQL do CRM Reversa, rodando na VPS.

## Valores a gravar

| Tese | Valor Selic | Valor Nominal | Descrição |
|------|-------------|---------------|-----------|
| T001 | R$ 340.559,14 | R$ 276.489,03 | Exclusão ICMS base PIS/COFINS (LP jan/2025–set/2026) |
| T003 SN | R$ 15.035,72 | R$ 11.823,55 | PGDAS-D 2021-01 a 2024-12 — Simples Nacional |
| T003 LP | R$ 2.276,10 | R$ 1.861,99 | Lei 10.485/2002 LP 01/2025–09/2026 |
| **TOTAL** | **R$ 357.870,96** | **R$ 290.174,57** | |

- ICMS base T001: R$ 7.575.042 · 22 competências · fonte: EFD-Contribuições C170
- Período Simples: 2021-01 a 2024-12
- Período Lucro Presumido: 2025-01 a 2026-09

## Tabelas afetadas

```sql
-- 1. Atualizar estimated_value
UPDATE tax_cases
SET estimated_value = 357870.96,
    metadata = metadata || '{"diagnostico": {...}}'::jsonb,
    updated_at = now()
WHERE taxpayer_id = (SELECT id FROM taxpayers WHERE cnpj_normalized = '05875580000184')
ORDER BY created_at DESC
LIMIT 1;

-- 2. Criar nota de atividade
INSERT INTO crm_activities (organization_id, taxpayer_id, type, subject, body, done_at)
VALUES (..., 'note', 'Diagnóstico tributário consolidado — Personal Design 2026-11-25', '...', now());
```

## Script pronto: gravar-crm.js

O script `/private/tmp/claude-501/-Users-apple-reversa/4dadea1f-546e-4cff-b166-f2b4d8b2f23f/scratchpad/gravar-crm.js`
já existe no Mac local com todos os valores corretos. Ele:
1. Carrega `.env` de `$REVERSA_BASE` (default `/opt/reversa`)
2. Usa `lib/db.getSql()` — postgres via `postgres` npm package
3. Busca taxpayer por CNPJ normalizado `05875580000184`
4. Atualiza `tax_cases.estimated_value = 357870.96`
5. Insere nota em `crm_activities`

## Situação da VPS

- **Host:** reversa.argusprime.com.br (atrás do Cloudflare — não usar para SSH)
- **IP real:** `2a0c:b641:1a0:800::256` (IPv6 apenas — sem IPv4)
- **SSH user:** `reversa` · **chave:** `~/.ssh/reversa_vps` (ED25519)
- **Problema:** Mac sem rota IPv6 → SSH falha com "No route to host"
- **App:** provavelmente Docker (verificar com `docker ps` como root)

## Como executar (como root na VPS)

### Passo 1 — verificar container

```bash
docker ps --format "{{.Names}}: {{.Status}}"
ls /opt/reversa/.env 2>&1
```

### Passo 2a — se app roda em Docker

```bash
# Copiar script para o container (ajustar nome do container)
CONTAINER=$(docker ps --format "{{.Names}}" | grep -i "app\|reversa" | head -1)
docker cp /tmp/gravar-crm.js $CONTAINER:/tmp/gravar-crm.js
docker exec $CONTAINER node /tmp/gravar-crm.js
```

### Passo 2b — se app roda direto no host

```bash
cd /opt/reversa
node /tmp/gravar-crm.js
```

### Passo 3 — verificar resultado esperado

```
Taxpayer: <uuid> Personal Design Pecas Automotivas Ltda
Tax case: <uuid> stage: <stage>
Tax case atualizado! estimated_value: 357870.96
Atividade criada. Pronto!
```

## Módulos necessários no REVERSA_BASE

| Arquivo | Função |
|---------|--------|
| `lib/db.js` | `getSql()` → cliente postgres |
| `teses-regras.js` | `TESES`, `avaliar(tese, contexto)` |
| `teses-diagnostico.js` | `de(id)` → metadados da tese |
| `.env` ou `.env.local` | DATABASE_URL e demais vars |

## Perfil do cliente

```js
// Simples Nacional (2021–2024)
{ setor: 'autopeças', cnaePrincipal: '4530703',
  tributacao: { simples: true }, estado: 'SP',
  comercio: true, industria: false, servicos: false,
  monoFasico: true, autoplacas: true }

// Lucro Presumido (2025–2026)
{ setor: 'autopeças', cnaePrincipal: '4530703',
  tributacao: { simples: false, lucroPresumido: true }, estado: 'SP',
  comercio: true, industria: false, servicos: false,
  monoFasico: true, autoplacas: true }
```

## Arquivos de referência (Mac local)

| Arquivo | Conteúdo |
|---------|----------|
| `/Users/apple/Documents/clientes Reversa/Personal Design/Diagnostico-Consolidado-Personal-2026-11-25.pdf` | PDF diagnóstico entregue ao cliente (135 KB) |
| `scratchpad/teses-calculadas.json` | JSON com todos os valores calculados |
| `scratchpad/gravar-crm.js` | Script completo pronto para rodar |
| `/Users/apple/reversa/lib/relatorio.js` | Gerador PDF Reversa (referência) |

## Restrições importantes

- **NÃO** buscar Selic do BCB diretamente — usar `lib/selic-fontes.js`
- **NÃO** inventar cálculos — usar os valores já calculados e gravados em `teses-calculadas.json`
- **NÃO** gerar HTML — saída sempre PDF via `lib/relatorio.js`
- Selic já aplicada nos valores acima — não recalcular
