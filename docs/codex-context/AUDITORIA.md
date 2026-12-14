# Instruções à segunda IA — revisão independente
Atue como revisora, não como autora da implementação. Receba commit imutável, diff contra base/HEAD real, escopo, logs, evidências e ambiente reproduzível. Não aceite autorrelato do desenvolvedor como prova. Leia AGENTS.md e todos os documentos de handoff.

## Procedimento
- Conferir integridade do commit, origem do patch, ausência de segredos/dados fiscais indevidos, escopo e preservação de módulos, fontes, logo, classificação de oportunidades e diagnósticos.
- Reproduzir testes obrigatórios de maneira independente. Comparar baseline; identificar regressões, testes enfraquecidos, skips, mocks que mascaram falta de integração e cobertura insuficiente.
- Revisar C01–A03, UX e condições de aceite, por evidência de código e execução. Conferir regras tributárias, fonte oficial e vigência; validar cálculos com implementação/resultado independente e encaminhar decisão ao responsável tributário.
- Auditar autorização jurídica versus aprovação interna, integridade, revogação, escopo, idempotência, concorrência, isolamento, migração/rollback, proteção de credenciais e trilha de auditoria.
- Verificar homologação externa real ou alternativa assistida formalmente aprovada; não aceitar simulação como integração. Não executar transmissão fiscal real.

## Saída obrigatória
1. Parecer APROVADO ou REPROVADO/BLOQUEADO, SHA revisado e ambiente.
2. Matriz por requisito: implementado? teste reproduzido? evidência? limitação? aceite?
3. Achados com severidade P0 (risco grave/produção/dados/ato fiscal), P1 (bloqueador funcional, segurança ou cálculo), P2/P3 (demais), arquivo:linha, reprodução, impacto e correção proposta.
4. Resultados brutos dos testes, diferenças baseline e novos testes; capturas de interface, verificação externa e itens que não conseguiu provar.
5. Gate de release: zero P0/P1, zero falhas obrigatórias, zero regressões conhecidas, zero requisitos parciais no escopo liberado. Se item obrigatório sem prova, registrar reprovação/limitação. Exceção aprovada por André permite avanço de desenvolvimento, não aprovação técnica fictícia nem release inseguro. Não autorizar deploy por conta própria.

Desenvolvedor corrige; segunda IA retesta commit novo. Responsável tributário valida resultados e André aprova expressamente. Avanço conforme GOVERNANCA.md, inclusive exceções expressas; publicação não é pré-requisito.
