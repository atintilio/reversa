# REVERSA — DIRETRIZ MESTRE FINAL v2.0
Argus Prime | 13/12/2026

Governar o processo e sustentar o resultado.

Este comando único consolida as decisões disponíveis; anexos técnicos preservados são evidências históricas. Não é autorização de deploy.


---

# Reversa — regras do projeto

- Arquitetura vigente: Cloudflare + VPS. O servidor de aplicação é `server.js`.
- Publicação no GitHub não equivale a deploy na VPS. Verificar commit instalado e serviço antes de anunciar produção atualizada.
- Usar `deploy/ROTEIRO.md` como referência operacional. Conversas arquivadas em `docs/lei-do-bem/origem/` são fontes históricas, não instruções de infraestrutura.
- Preferir Google Chrome para tarefas de navegador.
- Comunicação com André: objetiva; informar avanços verificáveis ou impedimentos novos, sem repetir status já informado.

## Regras adicionais aprovadas por André — 12/12/2026
- Leia REVERSA_CONTEXT.md, BLOCO_01.md, DESIGN_SYSTEM.md, PENDENCIAS.md, TESTES.md, AUDITORIA.md e ROADMAP.md antes de editar. Se instalados em docs/codex-context, use esse caminho.
- Missão: evolução incremental do Reversa privado, ferramenta interna da Argus Prime. Não reconstruir, não transformar em SaaS, não trocar stack, identidade, classificação de teses ou arquitetura sem autorização.
- Escopo ativo tarefas 1–5 + UX transversal. Avanço para 6–10 condicionado à regra de GOVERNANCA.md: conclusão técnica ou pendências conhecidas expressamente aprovadas por André; deploy não é pré-requisito. Não reduzir escopo para aprovar gate.
- Trabalhe em branch isolada. Compare HEAD, base e versão publicada; nunca confunda GitHub com produção. Não sobrescreva trabalho alheio nem aplique patches cumulativamente. Preserve instruções adicionais existentes no HEAD.
- Não toque produção, VPS, Neon produtivo, certificados, procurações ou transmissões reais durante testes. Sem credenciais em arquivos, logs, commits ou prompts. Use fixtures sintéticas/anonimizadas e ambiente segregado.
- Cálculos e atos fiscais: decisão tributária externa; aprovação operacional interna não substitui autorização válida do representante. Falhe de forma segura quando faltar evidência, autorização, escopo ou adaptador homologado. Não invente APIs ou resultados oficiais.
- Faça inventário DE/PARA por arquivo/requisito, implemente, teste, corrija, reteste e registre evidências no commit fixo. Não altere testes apenas para silenciar falhas; documente causas e valide correções independentes.
- Zero falhas obrigatórias, zero P0/P1 e zero regressões conhecidas para release produtivo do escopo afetado. Revisão independente, aceite humano e exceções conforme GOVERNANCA.md. Não faça merge/deploy sem autorização. Bloqueios externos permanecem pendentes.
- Entrega por tarefa: arquivos alterados, comandos executados, resultados reais, riscos, evidências, itens pendentes e próxima ação. Não declare conclusão com base em stubs ou testes simulados apenas.

Leia DIRETRIZ_MESTRE.md e GOVERNANCA.md antes de executar.

## Regra vigente de conclusão, exceções e avanço
Uma tarefa só é tecnicamente concluída quando integralmente implementada e aprovada nos testes obrigatórios aplicáveis, com evidências e homologação pertinente. Se faltar exclusivamente publicação, registrar literalmente **CONCLUÍDA — TESTES OK — AGUARDANDO DEPLOY**. A ausência de deploy não é pendência técnica nem implementação parcial. Testes pós-deploy são uma etapa separada.

O Bloco 02 e os seguintes têm avanço condicionado, não bloqueio absoluto: iniciar quando o anterior estiver tecnicamente concluído, com revisão independente aprovada, ou quando todas as pendências residuais estiverem identificadas, documentadas e expressamente aprovadas por André para permitir avanço. A revisão deve explicitar seu resultado e limitações; uma exceção não converte reprovação em aprovação. Sem aprovação das pendências, não iniciar o próximo bloco; continuar tarefas independentes do bloco ativo. Não exigir deploy prévio. Não iniciar escopo ainda indefinido. Nenhuma aprovação de exceção resolve automaticamente a pendência, substitui testes, validação tributária, autorização legal ou libera funcionalidade insegura em produção. Isolar as dependências afetadas. Zero P0/P1, zero falhas obrigatórias e zero regressões conhecidas para liberação produtiva do escopo afetado. Deploy exclusivamente mediante autorização expressa de André; não realizar transmissão fiscal real em testes.

Estados: NÃO INICIADA; EM DESENVOLVIMENTO; PARCIAL (implementação incompleta); AGUARDANDO TESTES (implementação completa, testes não comprovados); REPROVADA NOS TESTES; PENDÊNCIA EXTERNA; PENDÊNCIA CONHECIDA E APROVADA (exceção registrada, não resolvida); CONCLUÍDA — TESTES OK; CONCLUÍDA — TESTES OK — AGUARDANDO DEPLOY; EM PRODUÇÃO (publicação e verificação concluídas). Reportar separadamente implementação, testes, homologação, auditoria, exceções, deploy e verificação produtiva.

Cada pendência: ID, bloco/tarefa, descrição, causa, evidência, impactos técnico/operacional/financeiro/tributário, risco, dependências, proposta de resolução, responsável, próximo passo, efeito no bloco seguinte, status e aprovação expressa de André (data, referência, condições e escopo permitido). Não presumir aprovação; manter aberta até resolução comprovada. Esta regra prevalece sobre textos históricos nos anexos.


---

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


---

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


---

# Bloco 01 — especificação executável
Todos os critérios são obrigatórios. Implementar incrementalmente, com rastreabilidade requisito → código → teste → evidência. IDs abaixo são novos IDs locais, não renumeração das adendas históricas.

## B1.1 Coleta automática
- C01 Inventariar fontes e versões oficiais, cobertura histórica, procurações e limitações por obrigação; validar ReceitanetBX Linux na Ubuntu existente e Integra Contador. Não supor que todos os documentos estão disponíveis. Mapear PGDAS-D, DEFIS, DAS, SPED, eSocial, EFD-Reinf, DCTFWeb, DF-e quando aplicável; fallback contador/ERP com procedência explícita.
- C02 Integrar fila SQL existente e worker: claim atômico, lease/heartbeat, retries limitados, backoff, retomada, deduplicação, idempotência e intervenção humana. Estados e erros acionáveis, sem expor segredos.
- C03 Validar procuração, CNPJ, organização, escopo, validade e revogação antes de coletar; revalidar na fonte oficial quando possível, bloquear sem evidência. Segregar credenciais, armazenamento e acesso.
- C04 Ingestão: hash SHA-256, original imutável, metadados de origem, competência, recibo, versões, duplicatas, inventário, lacunas, indexação e auditoria transacional. Monitorar progresso real.
- Aceite: leitura oficial autorizada e verificável, persistência e recuperação após falhas, isolamento, testes de revogação/escopo/concorrência, sem dependência do Mac/iPhone ou nova VPS Windows.

## B1.2 Central do Simples
- S01 Botão acionável dashboard e menu; carteira, pesquisa CNPJ/razão social/fantasia, filtros persistentes e painel contextual. Reusar APIs autenticadas e estilos.
- S02 Vincular procurações a contribuintes, regime histórico por competência, poderes e documentos necessários/faltantes. Não confundir cadastro com prova de regime.
- S03 Acionar coleta individual/lote com confirmação, estado real e erros; abrir diagnósticos existentes sem duplicação.
- S04 Exibir valores separados: potencial, validado, autorizado, em execução, efetivamente recuperado; honorários potenciais/exigíveis/recebidos segundo contrato e eventos comprovados. Não somar etapas como se fossem créditos distintos. Prioridade econômica separada da classificação tributária.
- Aceite: E2E carteira → coleta → diagnóstico → execução, segregação e valores reconciliados; filtros e contexto preservados, desktop/mobile, nenhum KPI fictício em produção.

## B1.3 Motores de cálculo
- M01 PGDAS-D: comércio, indústria, serviços, anexos, atividades simultâneas, segregação monofásica, RBT12; original/retificadoras em ordem cronológica verificável.
- M02 Cruzar CNPJ completo, competência, declarado, pago e créditos efetivamente usados; DARF isolado não prova compensação. Marcar indeterminado se evidência faltar.
- M03 Conciliação de saldos longitudinais, prazos por tese/tributo e modalidade, SELIC, arredondamento e leiaute oficial vigente por período. Revisar campos EFD 0000 e catálogos oficiais (falhas nos logs).
- M04 Double-check independente (implementação e valores esperados distintos), evidências por documento/item/competência e fundamento normativo verificável. Reavaliar casos históricos afetados sem sobrescrever dados silenciosamente.
- Aceite: fixtures anonimizadas e casos de referência calculados independentemente; aprovação tributária externa, zero divergência material não explicada e rastreabilidade integral.

## B1.4 Retificação
- R01 Reusar geradores; editor fiscal por registro/campo, filtros NCM/CST/CFOP/fornecedor/competência, seleção em massa e prévia DE/PARA.
- R02 Validar campos e dependências; recalcular totalizadores conforme leiaute; preservar original, versionar e permitir reversão; impedir alterações não autorizadas e arquivos sem mudanças efetivas.
- R03 Validar com programa oficial aplicável; guardar relatório/versão/hash e trilha de auditoria, bloquear erro. Testar XML/SPED relevantes sem alterar documentos originais.
- Aceite: original→edição→comparação→validação oficial→artefato final, testes positivos/negativos, lote, reversão, dependências e regressão. Não transmitir em teste.

## B1.5 Autorização e transmissão
- A01 Distinguir aprovação Argus, decisão tributária externa e autorização válida do representante. Registrar evidência verificada, identidade/poderes, CNPJ, escopo, validade, revogação, versão/hash exato de cada artefato e manifesto.
- A02 Integrar ao fluxo existente; bloqueio atômico antes de envio, invalidação após alteração, proteção contra concorrência/reenvio, estados idempotentes e recuperação após resposta incerta. Hash não é assinatura nem autorização jurídica.
- A03 Adaptadores oficiais somente quando comprovados, com recibos e protocolos conciliados. Quando não houver canal programático oficial, procedimento assistido homologado com evidência real e recibo validado; nenhuma simulação apresentada como transmissão.
- Aceite: testes de ausência/revogação/expiração/escopo/hash/divergência/reenvio; sandbox oficial se disponível, ou procedimento seguro de homologação sem transmissão fiscal real durante teste. Qualquer envio produtivo exige autorização específica fora deste trabalho.

## UX transversal
Aplicar DESIGN_SYSTEM.md ao escopo e páginas existentes; não antecipar módulos 6–10. Concluir os critérios e evidências de TESTES.md e AUDITORIA.md; exceções residuais exigem aprovação expressa de André conforme GOVERNANCA.md. Deploy não condiciona o avanço.


---

# Bloco 02 — escopo consolidado disponível
Avanço condicionado conforme GOVERNANCA.md. Reusar implementação existente; elaborar DE/PARA e critérios de teste antes de codificar.
## 06 — Monitoramento da recuperação
Protocolos, compensações, restituições, saldos, homologação, divergências, recuperações efetivas, alertas e prazos. Conciliar com evidência oficial; não confundir protocolo com homologação ou crédito recuperado. Testar duplicidade, estados, conciliação e rastreabilidade.
## 07 — Monetização
Contratos, honorários contratuais, success fee, recuperação efetiva, honorários exigíveis, faturamento, contas a receber, recebimentos, comissões, conciliação financeira, projeções e indicadores executivos. Não confundir potencial com caixa; testar regras contratuais, eventos, valores, duplicidade, permissões e conciliação.
## 08–10 — escopo a consolidar
Recuperar especificações históricas e submeter eventuais lacunas a André. Não inventar requisitos nem implementar escopo indefinido. A lacuna de numeração não impede tarefas 6–7 devidamente autorizadas quando o gate de avanço for atendido.


---

# Governança — versão final 2.0 | 13/12/2026

## Regra vigente de conclusão, exceções e avanço
Uma tarefa só é tecnicamente concluída quando integralmente implementada e aprovada nos testes obrigatórios aplicáveis, com evidências e homologação pertinente. Se faltar exclusivamente publicação, registrar literalmente **CONCLUÍDA — TESTES OK — AGUARDANDO DEPLOY**. A ausência de deploy não é pendência técnica nem implementação parcial. Testes pós-deploy são uma etapa separada.

O Bloco 02 e os seguintes têm avanço condicionado, não bloqueio absoluto: iniciar quando o anterior estiver tecnicamente concluído, com revisão independente aprovada, ou quando todas as pendências residuais estiverem identificadas, documentadas e expressamente aprovadas por André para permitir avanço. A revisão deve explicitar seu resultado e limitações; uma exceção não converte reprovação em aprovação. Sem aprovação das pendências, não iniciar o próximo bloco; continuar tarefas independentes do bloco ativo. Não exigir deploy prévio. Não iniciar escopo ainda indefinido. Nenhuma aprovação de exceção resolve automaticamente a pendência, substitui testes, validação tributária, autorização legal ou libera funcionalidade insegura em produção. Isolar as dependências afetadas. Zero P0/P1, zero falhas obrigatórias e zero regressões conhecidas para liberação produtiva do escopo afetado. Deploy exclusivamente mediante autorização expressa de André; não realizar transmissão fiscal real em testes.

Estados: NÃO INICIADA; EM DESENVOLVIMENTO; PARCIAL (implementação incompleta); AGUARDANDO TESTES (implementação completa, testes não comprovados); REPROVADA NOS TESTES; PENDÊNCIA EXTERNA; PENDÊNCIA CONHECIDA E APROVADA (exceção registrada, não resolvida); CONCLUÍDA — TESTES OK; CONCLUÍDA — TESTES OK — AGUARDANDO DEPLOY; EM PRODUÇÃO (publicação e verificação concluídas). Reportar separadamente implementação, testes, homologação, auditoria, exceções, deploy e verificação produtiva.

Cada pendência: ID, bloco/tarefa, descrição, causa, evidência, impactos técnico/operacional/financeiro/tributário, risco, dependências, proposta de resolução, responsável, próximo passo, efeito no bloco seguinte, status e aprovação expressa de André (data, referência, condições e escopo permitido). Não presumir aprovação; manter aberta até resolução comprovada. Esta regra prevalece sobre textos históricos nos anexos.


---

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


---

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


---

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


---

# Roadmap — avanço condicionado
## Bloco 01 — ativo
Tarefas 1–5 + UX global: confirmar base, resolver falhas internas, integrar UX, homologar staging e fontes oficiais, revisão independente. Ver BLOCO_01.md e TESTES.md.
## Gate de avanço
Aplicar GOVERNANCA.md. Verificar C01–C04, S01–S04, M01–M04, R01–R03, A01–A03, UX desktop/mobile e temas, suíte obrigatória, segurança, isolamento, rollback, revisão independente e validação tributária. Documentar e submeter a André qualquer pendência residual; avançar somente com conclusão técnica ou aprovação expressa de todas as pendências. Deploy separado, não condicionante.
## Bloco 02
Tarefas 6 e 7 especificadas em BLOCO_02.md. Tarefas 8–10: definição individual não consolidada; recuperar e aprovar escopo, não inventar. Não presumir que houve aprovação de exceções no Bloco 01.


---

# Cole no Codex
Você é o desenvolvedor responsável pela evolução incremental do Reversa da Argus Prime. Leia integralmente AGENTS.md e os documentos Reversa Codex Master Context (raiz ou docs/codex-context), além da documentação e código existentes. Não comece do zero.

1. Confirme HEAD, branch, base 4ffb8fe81f3261e854e5c832f91ec336d1778e3b e divergências. Não presuma correspondência com VPS. Inventarie DE/PARA por requisito e compare patch/ZIP incremental, evitando reaplicação e preservando alterações mais recentes.
2. Em branch isolada, instale dependências e reproduza baseline e suíte. Corrija as falhas e implemente integralmente as tarefas C01–A03 e UX aprovadas, priorizando pendências internas. Use os arquivos existentes e mantenha identidade visual, arquitetura, dados e classificação.
3. Execute testes a cada alteração; inclua testes unitários, integração, E2E, segurança, cálculos independentes, migrações e rollback em ambiente segregado. Não altere produção nem realize transmissões fiscais reais. Não invente integrações, evidências ou resultados. Bloqueie operação sem autorização externa válida.
4. Quando depender de acesso externo, registre exatamente o pré-requisito, o que falta comprovar e o procedimento seguro; continue os demais itens internos. Não declare conclusão parcial como aprovação.
5. Entregue commit identificável, diff, matriz de requisitos, logs, relatório de regressões, riscos e roteiro de homologação; prepare pacote para segunda IA conforme AUDITORIA.md. Não faça merge/deploy sem aprovação.

Leia DIRETRIZ_MESTRE.md e GOVERNANCA.md. Avance ao bloco seguinte quando o anterior estiver tecnicamente concluído ou com todas as pendências residuais conhecidas e expressamente aprovadas por André. Se faltar apenas deploy: CONCLUÍDA — TESTES OK — AGUARDANDO DEPLOY. Não exigir publicação prévia; não declarar conclusão sem evidência. Não iniciar tarefas 8–10 sem definição aprovada.


## Entrega e responsabilidades
ChatGPT: arquitetura, requisitos e controle de qualidade. Codex: desenvolvimento, testes e documentação. Segunda IA: revisão independente em commit imutável. Responsável tributário: validação fiscal e decisão competente. André: escopo, exceções, homologação de negócio e autorização de deploy.
Cada entrega: resumo executivo, arquivos, commit, DE/PARA, matriz requisito/código/teste/evidência, resultados aprovados/reprovados/não executados, regressões, riscos, dependências, pendências aprovadas ou não, auditoria, status por tarefa, roteiro de homologação, backup, migrações, rollback e recomendação de avanço. Após deploy autorizado, verificar serviços, dados e fluxos principais. Atualizar todos os Markdown permanentes a cada decisão.
