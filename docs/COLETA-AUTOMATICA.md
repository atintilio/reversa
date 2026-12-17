# Coleta automática de documentos fiscais — Reversa

> Atualizado em 16/12/2026. Substitui o trabalho local do Codex, que não chegou ao repositório.
> Decisões de André que valem para tudo abaixo:
> - **Sem RPA.** Nada de simular cliques no e-CAC. A coleta usa serviços oficiais.
> - **Janela móvel de 5 anos**: sempre os últimos 60 meses encerrados, andando a cada mês (horário de São Paulo).
> - O certificado A1 da Argus e as senhas **não entram** no plugin nem no Reversa.

## 1. Como funciona

```text
 ReceitanetBX-Serviço (programa oficial da Receita, na VPS)
        │  baixa os arquivos e grava logs JSON
        ▼
 scripts/coleta-receitanetbx.js  ── confere tamanho e hash, lê o CNPJ do arquivo
        │
        ▼
 Dossiê do cliente no Reversa (lib/document-store.js, um arquivo por hash)
        │
        ▼
 Plugin "Reversa Coletor Fiscal" no Chrome
   • escolhe o cliente • mostra o que falta nos 60 meses • baixa os originais organizados
```

## 2. O que está pronto

| Peça | Arquivo | Situação |
|---|---|---|
| Janela móvel de 60 meses e conferência do dossiê | `coleta/reversa-coletor/plano.js` | Pronto e testado |
| Rota do plano: `GET /api/v1/taxpayers/:id/coleta?obrigacoes=` | `api/v1/[...route].js` | Pronto e testado (somente leitura) |
| Importador dos downloads do ReceitanetBX-Serviço | `coleta/receitanetbx.js`, `scripts/coleta-receitanetbx.js` | Pronto e testado com logs fictícios |
| Plugin do Chrome v0.3 | `coleta/reversa-coletor/` | Pronto; testado no Chromium no modo demonstração |
| Cópia para o OneDrive da Argus | `lib/onedrive.js`, `scripts/coleta-onedrive.js` | Pronto e testado com Microsoft simulado |
| Testes | `tests/coleta-plano.test.js`, `tests/coleta-receitanetbx.test.js`, `tests/onedrive.test.js` | 10 testes |

Obrigações acompanhadas: EFD-Contribuições, EFD ICMS/IPI (mensais), ECD e ECF (anuais, anos já encerrados
dentro da janela), e DCTFWeb MIT/Previdenciária (mensais, ainda por envio manual).

## 3. Plugin — instalação no Mac (modo desenvolvedor)

1. Baixe a pasta `coleta/reversa-coletor` (ou o ZIP enviado na conversa) e descompacte.
2. No Chrome: `chrome://extensions` → ligue **Modo do desenvolvedor** → **Carregar sem compactação** → escolha a pasta `reversa-coletor`.
3. Se já existir a versão antiga do Codex, remova-a antes (botão **Remover** no cartão dela).
4. Entre no Reversa nesse Chrome e abra o plugin.

O plugin usa a sessão do Reversa já aberta. Ele **não** acessa o e-CAC. "Baixar originais" salva em
`Downloads/Reversa/<CNPJ - Cliente>/<Obrigação>/<período>/`.

## 4. Importador na VPS

```bash
# conferir sem gravar
node scripts/coleta-receitanetbx.js --logs <pasta de logs> --downloads <pasta de downloads> --org <id da organização> --simular
# importar
node scripts/coleta-receitanetbx.js --logs <pasta de logs> --downloads <pasta de downloads> --org <id da organização>
```

- Usa o mesmo ambiente do servidor (`REVERSA_DOCUMENT_ROOT` e banco).
- Só lê arquivos **dentro** da pasta de downloads informada.
- Confere `tamanho` e `hash` (`tipohash`: SHA-256, SHA-1, MD5 ou SHA-512) antes de gravar.
- Identifica o cliente pelo CNPJ do registro `0000`. Cliente não cadastrado fica como **pendente** e
  reaparece na próxima execução, depois do cadastro.
- Guarda em `<pasta de logs>/.reversa-importados.json` o que já foi importado.

## 5. Guarda no OneDrive da Argus

Cada original que chega ao dossiê é copiado para o OneDrive da Argus, na mesma organização do plugin:
`Reversa/Clientes/<CNPJ - Cliente>/<Obrigação>/<ano>/<AAAA-MM>/<arquivo>`; anuais (ECD, ECF) ficam em `<Obrigação>/<ano>/`; recibos em `Recibos`.
O dossiê do Reversa continua sendo o principal; o OneDrive é a guarda para consulta (Mac e Windows).

- Automático: o importador do ReceitanetBX copia os arquivos que acabou de receber.
- Carga inicial ou reprocessamento: `node scripts/coleta-onedrive.js --org <id> [--cliente <id>]`.
- Não duplica: o controle fica em `onedrive.json` na pasta do cliente no dossiê.
- Limite ou instabilidade do Microsoft: espera e tenta de novo; o que falhar fica para a próxima execução.

Configuração na VPS (`/etc/reversa.env`, sem valores neste repositório):
`MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` (já existentes, do e-mail), `ONEDRIVE_USER`
(conta dona do OneDrive) e, opcional, `ONEDRIVE_PASTA` (padrão `Reversa/Clientes`).
No Azure, o aplicativo do Reversa precisa da permissão **Files.ReadWrite.All (aplicativo)** com
consentimento do administrador. [VALIDAR] Alternativa mais restrita: biblioteca do SharePoint com
`Sites.Selected` e `ONEDRIVE_DRIVE_ID`.

## 6. O que o manual oficial diz (Manual do Usuário do Serviço ReceitanetBX v1.0, nov/2020)

- O serviço roda no servidor (Linux 64 bits), com certificado ICP-Brasil **do CNPJ do usuário** (arquivo p12/pfx).
- A cada intervalo (10 a 1440 minutos) ele busca **sozinho** os pedidos destinados ao CNPJ do certificado e
  baixa os arquivos disponíveis. Pedido com situação `processando` é baixado quando ficar `disponivel`.
- Logs em `<pasta>/log/{pedidos,downloads,erros}`, um arquivo por dia, um JSON por linha. O importador do
  Reversa lê `log/downloads` (seção 6.2).
- **Criar pedidos** (Pesquisar Arquivos e Solicitar Arquivos) é feito pela API do serviço, descrita em outro
  documento: "Interface do web service do serviço de download do Receitanet BX". Ele não é público e não
  estava na conversa do Codex. É a peça que falta para pedir os arquivos sem intervenção.
- Uma extensão do Chrome não consegue rodar esse serviço nem usar o PFX: ele precisa ficar no servidor.
  O plugin comanda e acompanha; o servidor executa.

## 7. Pendências (em ordem)

1. **[VALIDAR] Formato real dos logs do ReceitanetBX-Serviço** (lista, objeto ou uma linha por registro;
   se `caminhodownload` é pasta ou caminho completo). O leitor aceita as variações, mas precisa de um log real.
2. **Instalação do ReceitanetBX-Serviço 1.10.0 (Linux 64 bits) na VPS** e habilitação da Argus como entidade
   conveniada. Sem isso não chegam arquivos novos. Seguir `deploy/ROTEIRO.md`.
3. **Especificação do web service** ("Interface do web service do serviço de download do Receitanet BX"),
   citada no manual, para automatizar também a *solicitação* dos pedidos a partir do Reversa.
4. **Teste real do plugin no Mac**: confirmar que o Chrome envia a sessão do Reversa nas chamadas do plugin.
5. Agendamento do importador na VPS (timer do systemd) depois do item 1.
6. Configurar o OneDrive na VPS (conta, permissão no Azure) e rodar a carga inicial.
8. Etapas seguintes planejadas com o Codex, ainda não refeitas: Central de Procurações, cadastro de clientes
   em lote (Excel/CSV), conector eSocial (download de eventos) e publicação na Chrome Web Store
   (exige página pública de privacidade — depende de autorização de André).

## 9. Conector único (`coleta/conector/`)

Uma fila só para todas as fontes (ReceitanetBX, eSocial, EFD-Reinf, e-CAC, Simples), um certificado na VPS.
- `planejar` gera os pedidos dos últimos 5 anos por cliente; `enfileirar` não duplica (rodar todo mês só acrescenta o mês novo).
- `executarCiclo` executa um pedido por fonte a cada volta. Desfechos: `concluido`, `sem_documento` (não significa ausência de movimento),
  `aguardando_humano` (procuração insuficiente, captcha, confirmação gov.br — nunca contornados), `falhou` (8 falhas técnicas).
- Governo fora do ar (`INDISPONIVEL`): a fonte inteira pausa (15 min, dobrando até 24 h), sem gastar tentativa, e volta sozinha.
- eSocial: não roda nos dias 1–7 e no máximo 10 acessos/dia por empregador [VALIDAR].
- Cada fonte só roda quando tiver adaptador homologado com teste real; sem adaptador, os pedidos esperam na fila.
- Banco de controle: `coleta/db/002_conector.sql`. Testes: `tests/coleta-conector.test.js`.

## 10. OneDrive como guarda principal (VPS só de passagem)

Ligar com `ONEDRIVE_GUARDA_PRINCIPAL=1` no ambiente do serviço. A cada sincronização, para cada documento:
1. envia ao OneDrive (se ainda não enviado);
2. baixa a cópia de volta e confere o SHA-256 com o original;
3. só então apaga o arquivo da VPS, mantendo o manifesto (CNPJ, tipo, período, hash) com o id do item no OneDrive.
Quando o Reversa precisar do arquivo (download no plugin, reprocessamento), busca no OneDrive e confere o hash antes de entregar.
Cópia divergente: nada é apagado; a falha aparece no resumo e é refeita na próxima volta.
Cuidado: o OneDrive passa a ser a única cópia. Restringir a edição da pasta e conferir retenção da lixeira/versões no Microsoft 365 [VALIDAR].
