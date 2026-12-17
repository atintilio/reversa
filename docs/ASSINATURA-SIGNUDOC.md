# Assinatura do contrato pelo SignuDoc (CRM)

Fluxo: card em **Apresentado** → botão "✎ Assinatura" → signatários e documentos → envio → card vai para **Aguardando autorização** → quando todos assinam, o webhook leva o card para **Contrato** e guarda o PDF assinado e o certificado.

## Regras do envio
- Cada signatário: nome, e-mail, CPF (com dígito conferido) e celular com DDD, todos obrigatórios. O CPF não é enviado ao SignuDoc; vai no Anexo I do contrato.
- Prova de poderes:
  - Representante legal que consta como administrador no quadro de sócios da Receita (enriquecimento do CNPJ): conferido automaticamente e registrado no Anexo I.
  - Representante legal fora do quadro: contrato social ou última alteração obrigatório (vira anexo).
  - Procurador: procuração obrigatória (vira anexo).
- RG/CNH opcional. Sem ele, motivo obrigatório e opção "será enviado depois" (fica como pendência e pode ser anexado depois na mesma janela).
- Arquivos: PDF, JPG ou PNG, até 3 MB cada.
- Posição do campo de assinatura: última página do contrato, `CAMPO` em `lib/domain/assinatura.js`. [VALIDAR] com o modelo final.

## Pasta do contrato
"Baixar pasta do contrato" gera um ZIP: resumo (signatários, prova de poderes, motivos, SHA-256), contrato enviado, contrato assinado, certificado e documentos de cada signatário.

## Configuração na VPS (`/etc/reversa.env`, valores nunca no repositório)
- `SIGNUDOC_URL` — endereço da instalação do SignuDoc.
- `SIGNUDOC_API_KEY` — chave `sdk_…` criada por um administrador no SignuDoc.
- `SIGNUDOC_WEBHOOK_SECRET` — segredo `whsec_…` do webhook.
- No SignuDoc, cadastrar o webhook: `https://<domínio do Reversa>/api/v1/signudoc-webhook`.

## Implantação
1. Backup do banco; aplicar `db/migrations/023_assinatura_signudoc.sql`.
2. `npm ci` (nova dependência `pdf-lib`).
3. Reiniciar `reversa.service` e conferir `/api/health`.
