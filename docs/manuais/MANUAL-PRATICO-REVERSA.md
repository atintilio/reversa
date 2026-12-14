# Manual prático de operação do Reversa Tax

**Para:** equipe que usa o sistema no dia a dia.
**Versão de interface:** indicada no canto inferior direito da tela (texto pequeno, ex.: `Reversa 2026.12.14-vedacoes`).

## 1. Antes de começar

1. Entre com seu e-mail e senha. Não compartilhe senha, certificado ou token.
2. Confira a organização e o seu perfil. Somente dono ou administrador aprova e envia.
3. Confira a versão no canto da tela. Ela deve bater com a versão combinada para o trabalho do dia.

## 2. Passo a passo

### Passo 1 — Cadastrar ou abrir o cliente
- Menu **Clientes**: pesquise por razão social ou CNPJ.
- Confira regime, estabelecimentos e período antes de enviar arquivos.

### Passo 2 — Enviar os documentos
- Envie EFD-Contribuições, EFD ICMS/IPI, ECD, ECF, PGDAS-D, DCTFWeb, eSocial, EFD-Reinf e comprovantes.
- **Não envie duplicatas.** Se houver original e retificadora, mantenha a versão correta.
- Aguarde o reconhecimento e leia os avisos: CNPJ, competência e tipo do documento.
- Documento que não existe continua como **pendência**. Não invente valor no lugar dele.

### Passo 3 — Gerar o DTI (diagnóstico)
1. Clique em **Gerar novo DTI**.
2. Escolha documentos e competências.
3. Confira, por tese: tributo, competência, base, memória de cálculo e fonte.
4. O IRRF aparece como **estimativa**, com coluna própria. Não trate como valor comprovado.
5. Exporte em PDF pelo botão **Gerar DTI em PDF**.

> O DTI é diagnóstico. Ele não autoriza pedido de restituição, retificação ou compensação.
> No rodapé do PDF, uma nota indica que as vedações de compensação e os valores serão comprovados na fase de dossiê.

### Passo 4 — Revisar cada oportunidade
- Confira fundamento, valor e documento de origem.
- Se o valor não tiver documento, marque como pendente. Não aprove sem prova.

### Passo 5 — Comprovar (dossiê)
- Para aprovar uma oportunidade, anexe os documentos originais no dossiê do cliente.
- Informe: arquivos (hash), fundamento, memória de cálculo e conciliação.
- O sistema recusa a aprovação sem essas informações ou se o original não estiver no dossiê.

### Passo 6 — Autorizar e enviar (somente dono ou administrador)
1. Quem prepara o pedido **não** pode autorizá-lo.
2. Ao autorizar, o conteúdo fica travado. Se algo mudar, é preciso autorizar de novo.
3. O envio exige canal oficial habilitado. Se não houver canal, o sistema recusa e nada é enviado.
4. Em envio assistido (PER/DCOMP Web), envie pelo portal e registre o número do protocolo no sistema.

### Passo 7 — Acompanhar
- Registre protocolo, resposta da Receita e utilização do crédito.
- Não some valores de estados diferentes (potencial, aprovado, recebido).

## 3. Cuidados importantes

- **Estimativas** (ex.: IRRF) precisam de comprovante antes de virar crédito.
- **Limite mensal** de crédito judicial: ainda sem definição. Não aplique percentual por conta própria.
- **Crédito judicial**: consulte o responsável antes de compensar. O guia da Receita exige trânsito em julgado.
- **Débitos vedados** (ex.: estimativa de IRPJ/CSLL, Dívida Ativa, débito já compensado sem homologação) não podem ser compensados.
- **Previdenciário × não previdenciário**: a compensação cruzada depende da data de obrigatoriedade da DCTF Web de cada empresa.

## 4. O que o Reversa ainda não faz

- Não lê XML de nota fiscal para calcular crédito (só guarda e confere).
- Não cruza automaticamente EFD, XML e ECD.
- Não associa sozinho documentos a teses.
- Não envia nada à Receita sem canal oficial habilitado.

## 5. Quando algo der errado

| Mensagem | O que fazer |
|---|---|
| `DOSSIER_EVIDENCE_REQUIRED` | Complete fundamento, memória, conciliação e documentos. |
| `DOSSIER_DOCUMENT_NOT_FOUND` | Envie o original ao dossiê do mesmo cliente. |
| `CANAL_NAO_HABILITADO` | Nada foi enviado. Use o canal assistido ou aguarde habilitação. |
| `RESULTADO_INCERTO` | Confira no portal oficial antes de tentar de novo. |
| `CONTEUDO_ALTERADO` | Autorize o pedido novamente. |
| `AUTORIZACAO_EXPIRADA` | Autorize de novo. |
| 503 `DOCUMENT_STORAGE_UNAVAILABLE` | Avise o administrador: o armazenamento de documentos não está configurado. |

## 6. Checklist de encerramento

- [ ] Documentos reconhecidos, sem duplicidade relevante.
- [ ] Regime e competências conferidos.
- [ ] DTI exportado em PDF, com a nota de diagnóstico preliminar.
- [ ] Cada oportunidade aprovada tem prova no dossiê.
- [ ] Pedidos autorizados por quem não os preparou.
- [ ] Protocolos registrados.
- [ ] Próxima ação registrada.
