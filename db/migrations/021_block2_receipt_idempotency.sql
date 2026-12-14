-- 021 — idempotência de recebimentos do Bloco 2.
-- Um mesmo recebível não pode registrar duas vezes a mesma chave de recebimento, mesmo em requisições simultâneas.
-- Antes de aplicar em produção, confirme que não há pares duplicados (receivable_id, source_ref).
create unique index if not exists finance_receipt_events_idem_uq on finance_receipt_events (receivable_id, source_ref);
