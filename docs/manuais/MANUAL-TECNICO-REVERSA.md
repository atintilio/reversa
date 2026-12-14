# Manual técnico do Reversa Tax

**Versão do documento:** 2026.12.14 (acompanha a versão de interface `2026.12.14-vedacoes`)
**Escopo:** arquitetura, módulos, fluxo de dados, regras implementadas e lacunas conhecidas.

## 1. O que o sistema faz

O Reversa lê os arquivos fiscais e documentos de um cliente, calcula oportunidades tributárias por tese, leva cada oportunidade por uma revisão humana, exige comprovação documental antes de qualquer execução oficial e controla o envio autorizado de pedidos (PER/DCOMP).

Não há envio automático à Receita. Toda transmissão exige autorização de um usuário com papel de dono ou administrador, com segregação (quem prepara não autoriza) e canal oficial habilitado.

## 2. Arquitetura

| Camada | Onde está | Função |
|---|---|---|
| Interface | `index.html` | Tela de clientes, DTI, DOCI, documentos, execução. Geração do PDF do DTI (`GeradorMemoria`). |
| API | `api/v1/[...route].js` | Rotas REST: `taxpayers`, `analyses`, `dashboard`, `transmissoes` e demais. |
| Domínio | `lib/domain/` | Regras de negócio: `tax.js` (análises e revisão), `transmissao.js` (autorização e envio), `client-authorizations.js`, `crm.js`, `execucao.js`. |
| Motores | `motor-*.js` (raiz) | Leitura e cálculo por fonte: EFD-Contribuições e ICMS/IPI, ECD, ECF, eSocial, PGDAS-D, DCTFWeb, DARF, comprovantes, PER/DCOMP. |
| Leiautes | `lib/sped/leiautes/` | Catálogos de posição de campos gerados por `scripts/gera-leiautes-motor.js`. |
| Documentos | `lib/document-store.js`, `lib/document-inventory.js` | Armazenamento por organização, cliente e SHA-256; inventário e classificação. |
| Dossiê | `lib/dossier.js` | Vínculo de evidências às linhas de oportunidade. |
| Banco | `lib/db.js`, `migrations` | PostgreSQL em produção; PGlite nos testes. Migrations aplicadas não são alteradas. |

Variável obrigatória para documentos: `REVERSA_DOCUMENT_ROOT` (caminho absoluto, fora do repositório). Sem ela o armazenamento responde 503 `DOCUMENT_STORAGE_UNAVAILABLE`.

## 3. Motores de cálculo

### 3.1 PIS/COFINS — `motor-creditos.js`
- Fonte primária: **EFD-Contribuições**. Registros lidos com o leiaute oficial (catálogo JSON) e, para os registros ausentes do catálogo, uma tabela de reserva (`LEIAUTE_LEGADO`) usada apenas como fallback.
- Teses com dados atuais: exclusão do ICMS da base (tema 69), monofásicos, insumos, tema 118 (exclusão do ISS, calculado por documento a partir de A100 e A170), retenções (A100, campos 19 e 20), serviços essenciais (A170 com CST 50 a 66), IRRF estimado (ver 3.4).
- Pendente: registros F500, F510, F550 e F560 existem só na tabela de reserva e não foram conferidos contra o guia oficial vigente.

### 3.2 ECD, ECF, ICMS/IPI, eSocial, PGDAS-D, DCTFWeb
- **ECD** (`motor-ecd.js`): saldo federal e cruzamento de inventário; não cruza ainda com créditos de PIS/COFINS.
- **ECF** (`motor-ecf.js`): IRPJ/CSLL; aparece no grupo interno, não no DTI do cliente.
- **EFD ICMS/IPI** (`motor-efd-icms.js`): CIAP e apuração; fonte para o cruzamento por CFOP.
- **eSocial** (`motor-esocial.js`): previdenciário, com leitor XML próprio.
- **PGDAS-D**, **DCTFWeb**, **DARF**: motores próprios.

### 3.3 XML de nota fiscal (NF-e/NFS-e)
- Os XML são armazenados e inventariados, mas **ainda não são lidos para calcular crédito**. Essa é a principal lacuna de cruzamento.

### 3.4 IRRF retido na fonte — estimativa
- `retencaoIrAdm` em `motor-creditos.js`: base = VL_DOC das notas tomadas (A100, IND_OPER 0), alíquota **1,5%**.
- **Premissa não verificada** na legislação vigente. Marcada como estimativa no próprio cálculo e na interface.

## 4. Regras de compensação (novas, ainda não commitadas)

Derivadas do guia oficial da Receita "Créditos e débitos que não podem ser informados em declaração de compensação" (v21/07/2025):

- `lib/domain/vedacoes-compensacao-completas.js`: 18 vedações de crédito (1.1 a 1.18) e 14 de débito (2.1 a 2.14). Cada item retorna `veda`, `nao_veda` ou `verificar`. Sem dado suficiente, o status é `verificar`; nunca se presume vedação.
- `lib/domain/compensacao-cruzada.js`: tabela de compatibilidade previdenciário × não previdenciário (16 combinações, seção 3 do guia), com a regra do CPRB.
- `lib/domain/vedacoes-compensacao.js`: versão reduzida, mantida para os testes da seção de débitos.

**Uso:** somente no dossiê. O DTI não aplica essas regras e exibe uma nota de diagnóstico preliminar.

**Pendente:** o limite mensal (itens 1.17 e 2.14, art. 74-A da Lei 9.430/1996, Portaria MF 14/2024). O percentual não consta do guia lido e não foi presumido. A definição está agendada para revisão em 10 dias.

**Divergência a resolver:** a premissa de crédito judicial compensável antes do trânsito em julgado não é compatível com o item 1.9 do guia (art. 170-A do CTN). Não foi implementada.

## 5. Fluxo de revisão e aprovação — `lib/domain/tax.js`

1. Análise salva com estado: `recoverable_pending_approval`, `potential_to_validate`, `risk_to_regularize`, `not_applicable`.
2. Aprovação (`POST /api/v1/analyses/:id/review`):
   - somente administrador aprova;
   - exige `prova` com `arquivos` (SHA-256 existentes no dossiê do mesmo cliente), `fundamento`, `memoria` e `conciliacao`;
   - sem prova: `400 DOSSIER_EVIDENCE_REQUIRED`;
   - documento inexistente: `400 DOSSIER_DOCUMENT_NOT_FOUND`.
3. Cada aprovação grava evento em `tax_review_events`.

**Lacuna:** o sistema não associa automaticamente documentos a teses. Não há mapa tese → documentos obrigatórios.

## 6. Transmissão — `lib/domain/transmissao.js`

Sequência obrigatória:

1. `preparar` (cria pedido com hash do conteúdo, por qualquer usuário autenticado).
2. `autorizar` (somente dono ou administrador; quem preparou não pode autorizar, com `TRANSMISSAO_SEGREGACAO=1`; o hash autorizado deve ser igual ao atual).
3. `enviar` (exige autorização válida, não revogada e não expirada; conteúdo inalterado; canal oficial habilitado).

Estados de falha e proteção:
- `CANAL_NAO_HABILITADO`: nada é enviado.
- `RESULTADO_INCERTO`: nova tentativa bloqueada até conferência no canal oficial.
- `JA_ENVIADA`: impede envio duplicado.
- Canal **assistido** (PER/DCOMP Web): o sistema não envia; o aprovador envia pelo portal e registra o protocolo (`PROTOCOLO_DUPLICADO` impede reuso).

**Estado atual:** nenhum canal automático está habilitado em produção.

## 7. Testes

- Suíte: `node --test tests/*.test.js` (≈ 555 testes; 7 ignorados).
- Ponta a ponta com dados sintéticos: `tests/fluxo-ponta-a-ponta.test.js` (EFD sintético → motor → análise → aprovação com prova → gates de transmissão). **Não cobre** a tela do DTI no navegador nem a retificação.
- Nenhum teste usa dado real de cliente.

## 8. Lacunas conhecidas

| Item | Situação |
|---|---|
| Leitura de XML de NF-e/NFS-e para cálculo | Não implementada |
| Cruzamento EFD × XML × ECD por chave e competência | Não implementado |
| Mapa tese → documentos obrigatórios | Não implementado |
| Vedações no fluxo de dossiê | Módulos prontos; ligação em `tax.js` pendente |
| Limite mensal (1.17, 2.14) | Percentual não definido |
| F500/F510/F550/F560 | Não conferidos com guia oficial vigente |
| XLSX de resumo | Lista teses só por PIS/COFINS |
| Retificação | Sem teste de integração |
| Publicação na VPS | Pendente de implantação e confirmação do commit instalado |

## 9. Procedimento antes de produção

1. Suíte completa verde.
2. Migrations aplicadas sem alteração de migrations antigas.
3. Commit instalado confirmado no servidor e serviço reiniciado.
4. `/api/health` respondendo.
5. Reprocessamento dos diagnósticos somente após 1 a 4.

Referência: `deploy/ROTEIRO.md`. Publicar no GitHub não equivale a implantar na VPS.
