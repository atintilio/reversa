# Controle de pendências — estado inicial do handoff
Nenhum item abaixo recebe aceite apenas por existir código. Atualizar por commit e evidência. Usar estados de GOVERNANCA.md; a tabela abaixo é o retrato histórico inicial, não uma nova homologação.

| Frente | Evidência entregue | Pendência | Estado |
|---|---|---|---|
| C01–C04 | worker runOnce, fila, validação local | adaptadores oficiais, leases, armazenamento, SQL real, poderes, auditoria, monitoramento e isolamento | parcial |
| S01–S04 | botão/menu, página/APIs, pesquisa/filtros, detalhes | regime histórico, procurações, lacunas, coleta lote, valores por etapa e E2E | parcial |
| M01–M04 | PGDAS cronologia, CNPJ, data, DARF não prova uso | cobertura, conciliação, regras oficiais, leiautes, double-check, revisão histórica | parcial |
| R01–R03 | validação de entrada, testes retificadores | editor completo, dependências, totalizadores, reversão, validadores oficiais | parcial |
| A01–A03 | manifesto SHA-256 isolado | persistência, autorização, integração ao fluxo, recibos, prevenção de duplicidade, canais oficiais | parcial |
| UX | login/convites, navegação inicial, Central | contexto transversal, notificações, tabelas, histórico, monitoramento, revisão visual e E2E | parcial |
| Testes | 34/34 seleção | 39 falhas e 7 ignorados na suíte anterior; UI bloqueada | pendente |
| Auditoria | não realizada | segunda IA independente + responsável tributário + André | pendente |

## Bloqueios externos (não solicitar antes de esgotar o trabalho interno)
- Confirmar commit publicado e acesso autorizado a staging Ubuntu; banco Neon de teste segregado, backup/rollback.
- Credenciais/certificados por cofre seguro, procuração válida de empresa autorizada para leitura oficial; nunca enviar segredos no chat.
- Amostras fiscais anonimizadas e resultados esperados validados pelo responsável tributário; validadores oficiais e acesso autorizado aos serviços.
- Se canal oficial indisponível, documentar limitação e homologar alternativa assistida aprovada; não marcar integração automática como concluída. Se alteração de escopo necessária, obter aceite de André.

## Registro de trabalho obrigatório
Para cada ID: estado, commit, arquivo/linhas, comando de teste, resultado, evidência, responsável, bloqueio, próximo passo. P0/P1 abertos impedem release. Não congelar pendências internas aguardando acesso externo.

## Regra vigente de conclusão, exceções e avanço
Uma tarefa só é tecnicamente concluída quando integralmente implementada e aprovada nos testes obrigatórios aplicáveis, com evidências e homologação pertinente. Se faltar exclusivamente publicação, registrar literalmente **CONCLUÍDA — TESTES OK — AGUARDANDO DEPLOY**. A ausência de deploy não é pendência técnica nem implementação parcial. Testes pós-deploy são uma etapa separada.

O Bloco 02 e os seguintes têm avanço condicionado, não bloqueio absoluto: iniciar quando o anterior estiver tecnicamente concluído, com revisão independente aprovada, ou quando todas as pendências residuais estiverem identificadas, documentadas e expressamente aprovadas por André para permitir avanço. A revisão deve explicitar seu resultado e limitações; uma exceção não converte reprovação em aprovação. Sem aprovação das pendências, não iniciar o próximo bloco; continuar tarefas independentes do bloco ativo. Não exigir deploy prévio. Não iniciar escopo ainda indefinido. Nenhuma aprovação de exceção resolve automaticamente a pendência, substitui testes, validação tributária, autorização legal ou libera funcionalidade insegura em produção. Isolar as dependências afetadas. Zero P0/P1, zero falhas obrigatórias e zero regressões conhecidas para liberação produtiva do escopo afetado. Deploy exclusivamente mediante autorização expressa de André; não realizar transmissão fiscal real em testes.

Estados: NÃO INICIADA; EM DESENVOLVIMENTO; PARCIAL (implementação incompleta); AGUARDANDO TESTES (implementação completa, testes não comprovados); REPROVADA NOS TESTES; PENDÊNCIA EXTERNA; PENDÊNCIA CONHECIDA E APROVADA (exceção registrada, não resolvida); CONCLUÍDA — TESTES OK; CONCLUÍDA — TESTES OK — AGUARDANDO DEPLOY; EM PRODUÇÃO (publicação e verificação concluídas). Reportar separadamente implementação, testes, homologação, auditoria, exceções, deploy e verificação produtiva.

Cada pendência: ID, bloco/tarefa, descrição, causa, evidência, impactos técnico/operacional/financeiro/tributário, risco, dependências, proposta de resolução, responsável, próximo passo, efeito no bloco seguinte, status e aprovação expressa de André (data, referência, condições e escopo permitido). Não presumir aprovação; manter aberta até resolução comprovada. Esta regra prevalece sobre textos históricos nos anexos.
