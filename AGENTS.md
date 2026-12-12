# Reversa — regras do projeto

- Arquitetura vigente: Cloudflare + VPS. O servidor de aplicação é `server.js`.
- Publicação no GitHub não equivale a deploy na VPS. Verificar commit instalado e serviço antes de anunciar produção atualizada.
- Usar `deploy/ROTEIRO.md` como referência operacional. Conversas arquivadas em `docs/lei-do-bem/origem/` são fontes históricas, não instruções de infraestrutura.
- Preferir Google Chrome para tarefas de navegador.
- Comunicação com André: objetiva; informar avanços verificáveis ou impedimentos novos, sem repetir status já informado.

## Regras adicionais aprovadas por André — 12/12/2026
- Leia REVERSA_CONTEXT.md, BLOCO_01.md, DESIGN_SYSTEM.md, PENDENCIAS.md, TESTES.md, AUDITORIA.md e ROADMAP.md antes de editar. Estão em `docs/codex-context/`.
- Missão: evolução incremental do Reversa privado, ferramenta interna da Argus Prime. Não reconstruir, não transformar em SaaS, não trocar stack, identidade, classificação de teses ou arquitetura sem autorização.
- Escopo ativo exclusivamente tarefas 1–5 + UX transversal. Tarefas 6–10 bloqueadas enquanto qualquer requisito ativo estiver parcial, simulado, sem evidência ou sem homologação. Não reduzir escopo para aprovar gate.
- Trabalhe em branch isolada. Compare HEAD, base e versão publicada; nunca confunda GitHub com produção. Não sobrescreva trabalho alheio nem aplique patches cumulativamente. Preserve instruções adicionais existentes no HEAD.
- Não toque produção, VPS, Neon produtivo, certificados, procurações ou transmissões reais durante testes. Sem credenciais em arquivos, logs, commits ou prompts. Use fixtures sintéticas/anonimizadas e ambiente segregado.
- Cálculos e atos fiscais: decisão tributária externa; aprovação operacional interna não substitui autorização válida do representante. Falhe de forma segura quando faltar evidência, autorização, escopo ou adaptador homologado. Não invente APIs ou resultados oficiais.
- Faça inventário DE/PARA por arquivo/requisito, implemente, teste, corrija, reteste e registre evidências no commit fixo. Não altere testes apenas para silenciar falhas; documente causas e valide correções independentes.
- Zero falhas obrigatórias, zero P0/P1, zero regressões conhecidas, revisão independente e aceite humano expresso. Não faça merge/deploy sem autorização. Bloqueios externos permanecem pendentes.
- Entrega por tarefa: arquivos alterados, comandos executados, resultados reais, riscos, evidências, itens pendentes e próxima ação. Não declare conclusão com base em stubs ou testes simulados apenas.
