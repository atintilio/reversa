# Identidade e experiência global
Diretriz aprovada: evolução funcional, continuidade visual. Reusar CSS, tokens, fontes Geist e Libre Baskerville (itálico serifado de destaque), tamanhos, pesos, logo original, modos claro/escuro. A paleta conceitual apresentada (#0E2239, #1E8F88, #C78054, #F5F7F9) é referência aproximada: código existente é autoridade. Não substituir fontes nem criar logo. Login e convites: “Governar o processo e sustentar o resultado.” — Argus Prime. Manter composição tipográfica existente; testar quebra de linha e contraste.

## Requisitos UX
1. Pesquisa global Cmd/Ctrl+K já existente: revisar, não duplicar; resultados autorizados.
2. Contexto persistente do contribuinte entre módulos, sem misturar organizações; limpar em logout/troca de organização.
3. Painéis laterais com detalhes, ações e retorno sem perder carteira.
4. KPIs clicáveis com registros subjacentes, memória de cálculo e filtros coerentes.
5. Central de notificações para coleta, falhas e pendências reais.
6. Filtros persistentes, preferencialmente URL quando seguro; nunca segredos na URL.
7. Tabelas fiscais configuráveis, seleção de colunas, paginação e filtros.
8. Processamento em segundo plano na infraestrutura do Reversa, sem bloquear UI; estados carregando/vazio/erro/progresso/retry.
9. Histórico transversal e retomada de operações com auditoria.
10. Responsividade Mac/iPhone/tablet, navegação teclado, foco, contraste e ações acessíveis.

## Layout e fluxos
Dashboard executivo com resumo, próximas ações e botão visível Central do Simples. Carteira em mesa de operações com painel lateral; execução em pipeline sem arrastar para pular controles fiscais. Ambiente unificado do cliente: resumo, documentos, diagnóstico, contrato, execução, financeiro, histórico, reaproveitando páginas existentes. Navegação principal consistente em CRM, clientes, documentos, diagnósticos, Simples, execução, recuperações, financeiro, Gov e configurações, conforme funcionalidades existentes. Principais ações em até dois cliques quando compatível com autorização e segurança. Não redesenhar telas sem necessidade nem implementar funcionalidades futuras de 6–10 sob pretexto de UX.

## Aceite
Capturas antes/depois em viewport desktop e mobile, ambos temas; nenhum overflow horizontal indevido, navegação/filtros/contexto funcionais, loading/erro/vazio, acessibilidade básica, nenhuma alteração injustificada na marca. Sem dados fictícios ou botões inertes em produção. Prototipagem anterior era ilustrativa, não especificação de pixels.

## Referências aprovadas — toda a solução
Linear: fluidez, navegação contextual e produtividade; Attio: carteira, tabelas, filtros e painéis laterais; Stripe: indicadores financeiros e detalhamento; private banking: sobriedade e elegância. O Reversa original prevalece sobre todas as referências. Não copiar marcas, não impor template genérico. Preservar integralmente a interface escura (Dark Mode) e a clara, fontes Geist e Libre Baskerville, pesos, itálico, paleta e logotipos. Validar contraste e consistência em todas as telas. Dashboard híbrido: executivo (A), pipeline operacional (B), mesa de operações com painel lateral (C).
