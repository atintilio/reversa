# Testes e critérios de homologação
Relatórios históricos anexos, não reexecutados na preparação deste handoff.

| Suíte | Total | Pass | Fail | Skip |
|---|---:|---:|---:|---:|
| Seleção inicial | 50 | 49 | 1 | 0 |
| Seleção corrigida | 50 | 50 | 0 | 0 |
| Seleção incremental | 34 | 34 | 0 | 0 |
| Completa original | 359 | 312 | 40 | 7 |
| Completa incremental | 365 | 319 | 39 | 7 |

UI: ERR_BLOCKED_BY_ADMINISTRATOR ao abrir dashboard local. Não comprova falha visual nem aprovação.

## Inventário literal das 39 entradas reprovadas do log incremental
- not ok 1 - tests/alertas.test.js
- not ok 2 - tests/apollo.test.js
- not ok 3 - tests/auth.test.js
- not ok 9 - tests/client-authorizations.test.js
- not ok 11 - tests/coleta-controle.test.js
- not ok 12 - tests/crm.test.js
- not ok 24 - usePg: Neon mantém o driver serverless; outro host usa Postgres comum; DB_DRIVER força
- not ok 25 - driver pg grava JSON como objeto (sem codificar em dobro) e faz merge com ||
- not ok 29 - meses sem oportunidade contam na média e valor ocultado não aparece no PDF
- not ok 16 - tests/diagnosticos-projecao.test.js
- not ok 17 - tests/diagnosticos.test.js
- not ok 49 - rota documental exige sessão, papel e cliente da organização
- not ok 23 - tests/document-store.test.js
- not ok 55 - comprovante sem avisos aparece na fila sem bloquear o diagnóstico
- not ok 56 - fila aguarda PDF, isola parser defeituoso e deduplica conteúdo
- not ok 26 - tests/domain.test.js
- not ok 66 - DTI mostra somente oportunidades calculadas e integra PGDAS-D sem teses pendentes de dimensionamento
- not ok 32 - tests/enriquecimento.test.js
- not ok 33 - tests/ente-publico.test.js
- not ok 35 - tests/execucao.test.js
- not ok 36 - tests/gov-casos.test.js
- not ok 37 - tests/gov-integracao.test.js
- not ok 41 - tests/historico.test.js
- not ok 44 - tests/isolamento.test.js
- not ok 45 - tests/leidobem-api.test.js
- not ok 47 - tests/master.test.js
- not ok 48 - tests/migrate.test.js
- not ok 201 - le o 0000 no leiaute oficial: CNPJ no campo 04 e o periodo nos campos 10 e 11
- not ok 295 - EFD-Contribuições: todo campo usado pelo motor está na mesma posição no catálogo oficial
- not ok 296 - EFD-Contribuições: o nome oficial do campo está na posição que o motor usa
- not ok 300 - EFD ICMS/IPI: nome e posição de cada campo são os do catálogo oficial
- not ok 72 - tests/pgfn.test.js
- not ok 73 - tests/relatorio-apuracao-documental.test.js
- not ok 74 - tests/relatorio-semanal.test.js
- not ok 79 - tests/security.test.js
- not ok 81 - tests/selic-rota.test.js
- not ok 83 - tests/server.test.js
- not ok 85 - tests/tax-id.test.js
- not ok 86 - tests/teses.test.js

## Plano de execução
1. Confirmar HEAD e base, branch isolada, Node >=20, instalar npm ci (verificar lockfile), rodar npm test no baseline e incremental em mesmas condições. Registrar ambiente, comando, saída, duração, commit. Não usar DB produtivo; bloquear acesso externo acidental.
2. Classificar cada falha: dependência/ambiente, defeito prévio, regressão ou teste incorreto. Corrigir causa e preservar expectativa; validar leiautes oficiais e autenticação/isolamento prioritariamente. Revisar 7 skips; testes obrigatórios não podem ficar ignorados.
3. Unitários: matriz C/S/M/R/A de BLOCO_01; datas determinísticas, limites, valores esperados independentes, erro e concorrência. Integração: fila SQL, transações, armazenamento, migrações idempotentes, backup/restauração e rollback em staging.
4. Segurança: auth, RBAC, organização, CNPJ, acesso documental, CSRF/XSS/injeção conforme arquitetura, logs sem segredos, hash/autorizações, revogação/reenvio e concorrência. Testar negativas e isolamento.
5. E2E com navegador (preferir Chrome conforme AGENTS original): login, dashboard, CRM, clientes, Central, documentos, diagnóstico, retificação, aprovação, execução, modo claro/escuro, desktop e mobile, filtros, retorno, acessibilidade; capturas antes/depois.
6. Homologação externa: coleta somente leitura com autorização, prova de integridade e recibo/documento; amostras fiscais com validação tributária e validadores oficiais. Sem transmissão real em teste. Sandbox oficial quando existente; limitações documentadas e alternativa assistida aprovada.
7. Executar npm run build e npm run check quando aplicáveis; conferir output, não presumir sucesso. Reexecutar suíte total e testes novos; anexar logs, matriz requisito/teste/resultado e SHA do commit. Zero falhas obrigatórias, zero P0/P1, zero regressões conhecidas. Aprovação independente e humana obrigatória.

## Distinção entre teste, avanço e publicação
## Regra vigente de conclusão, exceções e avanço
Uma tarefa só é tecnicamente concluída quando integralmente implementada e aprovada nos testes obrigatórios aplicáveis, com evidências e homologação pertinente. Se faltar exclusivamente publicação, registrar literalmente **CONCLUÍDA — TESTES OK — AGUARDANDO DEPLOY**. A ausência de deploy não é pendência técnica nem implementação parcial. Testes pós-deploy são uma etapa separada.

O Bloco 02 e os seguintes têm avanço condicionado, não bloqueio absoluto: iniciar quando o anterior estiver tecnicamente concluído, com revisão independente aprovada, ou quando todas as pendências residuais estiverem identificadas, documentadas e expressamente aprovadas por André para permitir avanço. A revisão deve explicitar seu resultado e limitações; uma exceção não converte reprovação em aprovação. Sem aprovação das pendências, não iniciar o próximo bloco; continuar tarefas independentes do bloco ativo. Não exigir deploy prévio. Não iniciar escopo ainda indefinido. Nenhuma aprovação de exceção resolve automaticamente a pendência, substitui testes, validação tributária, autorização legal ou libera funcionalidade insegura em produção. Isolar as dependências afetadas. Zero P0/P1, zero falhas obrigatórias e zero regressões conhecidas para liberação produtiva do escopo afetado. Deploy exclusivamente mediante autorização expressa de André; não realizar transmissão fiscal real em testes.

Estados: NÃO INICIADA; EM DESENVOLVIMENTO; PARCIAL (implementação incompleta); AGUARDANDO TESTES (implementação completa, testes não comprovados); REPROVADA NOS TESTES; PENDÊNCIA EXTERNA; PENDÊNCIA CONHECIDA E APROVADA (exceção registrada, não resolvida); CONCLUÍDA — TESTES OK; CONCLUÍDA — TESTES OK — AGUARDANDO DEPLOY; EM PRODUÇÃO (publicação e verificação concluídas). Reportar separadamente implementação, testes, homologação, auditoria, exceções, deploy e verificação produtiva.

Cada pendência: ID, bloco/tarefa, descrição, causa, evidência, impactos técnico/operacional/financeiro/tributário, risco, dependências, proposta de resolução, responsável, próximo passo, efeito no bloco seguinte, status e aprovação expressa de André (data, referência, condições e escopo permitido). Não presumir aprovação; manter aberta até resolução comprovada. Esta regra prevalece sobre textos históricos nos anexos.
