# Controle de pendências — estado inicial do handoff
Nenhum item abaixo recebe aceite apenas por existir código. Atualizar por commit e evidência. Estados: PENDENTE, EM IMPLEMENTAÇÃO, IMPLEMENTADO NÃO HOMOLOGADO, BLOQUEADO EXTERNO, HOMOLOGADO.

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
