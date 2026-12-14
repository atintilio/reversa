# Reversa Codex Master Context
Pacote privado para iniciar o Codex no repositório Reversa. Não é uma versão pronta para produção.

## Como usar
1. Abra Codex e selecione o repositório privado. Crie branch de trabalho, não main.
2. Disponibilize os Markdown na raiz ou em docs/codex-context; AGENTS.md deve ficar na raiz (mesclar com AGENTS existente, não apagar regras novas). Anexos em evidencias/ são referências, não código para copiar cegamente.
3. Leia PROMPT_INICIAL.md e envie seu conteúdo como tarefa. Se não puder anexar ZIP ao Codex, extraia os arquivos e adicione ao repositório privado em branch, após revisão de segredos. Não suba os logs se contiverem informação sensível.
4. Compare HEAD com base identificada. O ZIP incremental contém 18 arquivos de entrega + 4 relatórios; não é repositório completo. Aplique apenas alterações ausentes, após revisão. Os patches preparatório e revisão são históricos/alternativos e se sobrepõem. Use git apply --check antes de aplicar o patch de revisão, nunca ambos cegamente; não aplique diretamente à VPS.
5. Exija evidências e gate de ROADMAP.md. Nenhum deploy sem autorização, nenhuma transmissão fiscal real em testes. Avanço condicionado conforme GOVERNANCA.md, sem exigir deploy prévio.

## Conteúdo
Documentos centrais, DIRETRIZ_MESTRE.md (comando único), GOVERNANCA.md, BLOCO_02.md, prompt inicial, evidências de código e testes, manifesto SHA-256. Versão 2.0 — 13/12/2026. O ZIP original completo não é duplicado: usar o GitHub privado ou a exportação original já fornecida. Não inclui credenciais. Relatórios originais são preservados como recebidos; revisar conteúdo antes de compartilhar fora do ambiente autorizado. Nenhum teste novo foi executado nesta compilação. Histórico completo de todas as mensagens e requisitos antigos não é reproduzido; decisões relevantes ao Bloco 01 são consolidadas.

## Começar aqui
Leia DIRETRIZ_MESTRE.md (comando consolidado único) e GOVERNANCA.md (regras vigentes). Os anexos em evidencias/ são históricos e não foram alterados. Não houve testes novos, acesso à VPS ou deploy nesta atualização. A especificação 8–10 permanece a consolidar.
