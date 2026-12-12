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
A pesquisa global existente já possui Ctrl/Cmd+K; não duplicar. Falta concluir contexto persistente transversal, central de notificações, tabelas configuráveis, monitor de coleta real, ações financeiras, histórico transversal, e revisão visual de todas as páginas. Manter módulos 6–10 congelados; não confundir protótipo com funcionalidade homologada.
