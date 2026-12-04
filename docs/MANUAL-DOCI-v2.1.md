# Manual técnico do DOCI v2.1

## Regra de fonte por competência

O regime do período é identificado antes de exigir fonte. Uma fonte que não era legalmente devida não produz lacuna nem bloqueia elegibilidade.

| Esfera e período | Fontes de conciliação |
|---|---|
| Simples Nacional | PGDAS-D, DAS e NF-e pertinente à tese |
| Lucro Presumido até 12/2024 | EFD-Contribuições, DCTF PGD, DARF e NF-e pertinente |
| Lucro Presumido desde 01/2025 | EFD-Contribuições, DCTFWeb/MIT, DARF e NF-e pertinente |
| Previdenciário | eSocial, DCTFWeb previdenciária e guia de recolhimento |

A NF-e é orientada pela tese: monofásico requer a nota de saída; crédito de insumo requer a nota de entrada. EFD ICMS/IPI serve à segregação, NCM e operações; nunca compõe total federal. IPI só é elegível com E520 e lastro próprio.

## Classificação

Uma linha sem regime identificado ou sem qualquer fonte legalmente devida é `potencial_em_validacao`. A classificação `elegivel_para_execucao` exige todas as fontes da matriz, memória reproduzível, conciliação de pagamento/uso e documentos preservados. Documento não localizado deve aparecer como pendência curta, vinculada ao período observado; a ausência não bloqueia a geração do relatório e pode ser suprida por evidência alternativa apresentada pelo cliente.

## Lacunas por período e anexo de retificações

O DOCI lista documentos não localizados por CNPJ e competência. Lacunas de EFD-Contribuições e PGDAS-D são apontadas apenas entre a primeira e a última competência presente no conjunto processado; isso não equivale a uma consulta ao e-CAC. Para o previdenciário, a verificação usa competências identificadas no eSocial e compara DCTFWeb e guias/comprovantes processados.

A planilha Excel de declarações retificadas é um anexo separado do DOCI. Ela compara valores extraídos da original e da última retificadora localizada para a competência, identifica arquivos e recibos disponíveis e informa a diferença. A razão da alteração só é preenchida se estiver expressamente nos documentos; caso contrário, a planilha registra que não foi informada no material analisado.

## Separação de esferas

O DOCI Não Previdenciário e o DOCI Previdenciário têm cálculos e evidências próprios. O sumário apresenta os totais lado a lado, sem somá-los.
