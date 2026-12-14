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
