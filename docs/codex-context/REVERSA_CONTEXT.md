# Reversa — contexto mestre
Data: 12/12/2026. Base exportada: main, `4ffb8fe81f3261e854e5c832f91ec336d1778e3b`. Versão declarada 0.3.0. Repositório informado: atintilio/reversa. Confirmar HEAD e commit da VPS; não foram verificados nesta remessa.

## Negócio e propósito
Argus Prime Negócios utiliza Reversa internamente para recuperação administrativa de créditos tributários e previdenciários. André dirige comercial; Moisés atua em growth/dados. Objetivo: converter procurações e documentação em diagnóstico, validação, autorização, retificação, compensação/restituição efetiva, honorários contratuais e caixa. Não comercializar a plataforma. Prioridade operacional: carteira Simples Nacional, sem abandonar demais regimes. Análise retrospectiva de até cinco anos conforme regra aplicável, não prazo universal. Sem judicialização neste escopo.

## Arquitetura existente
Node.js >=20, JavaScript, server.js, Cloudflare + VPS Ubuntu, Neon/PostgreSQL (lib/db.js). package.json declara bcryptjs, pdfkit, postgres, driver Neon, PGlite de testes. Scripts: npm ci, npm test, npm run build, npm run check; migrações apenas em banco segregado. Preservar módulos Gov, Lei do Bem, reforma, CRM, contratos, parceiros, comissões e diagnósticos.

## Pontos de leitura do repositório
- AGENTS.md original; deploy/ROTEIRO.md; docs/HANDOFF-CODEX.md; docs/ESPECIFICACAO-FUNCIONAL-TECNICA-REVERSA-v1.1-INTEGRADA.md.
- dashboard.html, shell.js, index.html, clientes.html, login.html, lib/mailer.js; simples.html/js no incremental.
- teses-regras.js, teses-diagnostico.js: catálogo declarado de 70 teses; preservar critérios provavel/verificar/nao e classificação de segurança atual. Não importar classificação LaraTax.
- motor-pgdas.js, motor-comprovantes.js, dti-oportunidades.js, doci-governanca.js; catálogo/motores SPED e previdenciário, retificadores existentes.
- coleta/db/001_controle.sql, coleta/worker.js incremental, scripts/ingest-documents.js, lib/document-store.js, lib/document-inventory.js, lib/document-workspace.js, lib/storage/drive-source.js.
- lib/domain/execucao.js, lib/domain/transmission-evidence.js incremental, docs/DECISAO-PER-DCOMP.md. A decisão anterior afirma que Reversa não transmite; evolução requer autorização formal, revisão da decisão e canal oficial comprovado. Até lá manter bloqueio/fluxo assistido.

## Benchmark e decisões
LaraTax: referência operacional por screenshots, não prova de implementação. Aproveitar edição fiscal, DE/PARA, filtros, conciliação, rateio, transporte de saldos, gestão de execução; manter classificação e visual próprios. Linear, Attio e Stripe inspiram fluidez, carteira e indicadores acionáveis, não copiar marca. Requisitos históricos extensos (690 + adendas com numeração sobreposta) não estão integralmente disponíveis neste pacote: não inventar lista completa; consolidar contra código e decisões aprovadas. Escopo deste handoff é Bloco 01.

## Estado documentado da última entrega
# Reversa — Bloco 01 / entrega incremental para revisão
Base: ZIP main, 4ffb8fe81f3261e854e5c832f91ec336d1778e3b. Não aplicar diretamente em produção.

## Entregue nesta revisão
- Login e convite: frase institucional, sem alteração de fontes, CSS ou logotipos do login.
- Dashboard: acesso acionável ao Simples, CRM, clientes e diagnóstico; menu compartilhado com Central. A Central usa as APIs autenticadas existentes, filtra regime cadastrado e exibe detalhes e contagem de documentos/diagnósticos. Não é prova de regime histórico ou de procuração. Pesquisa e filtro preservados na URL; retorno à Central pela pasta do cliente. Layout adaptável via CSS, sem alteração da classificação das oportunidades.
- Coleta: núcleo runOnce com dependências injetadas, consulta/claim da fila de controle, validação de escopo/validade local e exigência de revalidação externa antes da leitura. Sem adaptador oficial, retorna bloqueio; sem integração de armazenamento comprovada. Não executar em produção. Necessários recuperação de leases, auditoria transacional, proteção de credenciais, isolamento multiempresa, monitoramento, adaptador de armazenamento, homologação SQL e serviço oficial.
- Cálculo: prioridade cronológica das retificadoras PGDAS; DARF não prova utilização de crédito; líquido recuperável permanece indeterminado; cruzamento de pagamento pelo CNPJ completo; data de referência controlada. Não altera valores históricos salvos. Reavaliar casos existentes afetados antes de execução. Cobertura serviços/indústria, conciliação oficial e revisão normativa continuam pendentes.
- Retificação: validação explícita de erros na entrada de novos artefatos; testes dos retificadores existentes. Ainda falta editor em massa, validação oficial e análise de arquivos reais autorizados.
- Transmissão: função isolada para hash do manifesto de artefatos e bloqueio explícito de adaptador não homologado. Não conectada ao fluxo de aprovação existente; não comprova autorização jurídica nem assinatura digital. O registro manual de recibos existente permanece intacto. Próxima etapa: persistência de autorização externa verificada, validade, escopo, hash, revogação e autorização atômica antes de qualquer transmissão.

## Homologação obrigatória
Executar npm ci e npm test em ambiente isolado com banco de testes e sem credenciais produtivas. Comparar baseline e diferenças, corrigir falhas; executar e2e desktop/mobile, modo claro/escuro, isolamento por organização e demo. O navegador deste ambiente bloqueou a navegação (ERR_BLOCKED_BY_ADMINISTRATOR). A suíte completa local contém falhas preexistentes e dependências ausentes; não liberar deploy. Não foram executadas migrações, transmissões, chamadas oficiais, nem acesso à VPS/Neon. Revisão por segunda IA independente e aprovação humana ainda pendentes.

## UX restante
A pesquisa global existente já possui Ctrl/Cmd+K; não duplicar. Falta concluir contexto persistente transversal, central de notificações, tabelas configuráveis, monitor de coleta real, ações financeiras, histórico transversal, e revisão visual de todas as páginas. Avançar nos módulos 6–10 apenas conforme GOVERNANCA.md; não confundir protótipo com funcionalidade homologada.

## Limites da evidência
Esta compilação lê os artefatos originais e incrementais e os relatórios disponíveis; não executa novos testes, não acessa GitHub/VPS/Neon, não verifica normas ou APIs atuais. Evidência anterior não equivale a homologação.
