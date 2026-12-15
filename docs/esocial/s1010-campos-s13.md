# S-1010 (evtTabRubrica) — campos do leiaute S-1.3

Fonte: Senior, documentação do eSocial, S-1010 (declara versão S-1.3). Fonte de terceiros: conferir com o leiaute oficial do gov.br quando for possível.
URL: https://documentacao.senior.com.br/gestao-de-pessoas-hcm/esocial/leiautes/tabelas/s-1010.htm

## Campos (nº | nome | ocorrência | descrição resumida)

```
1 | eSocial | 1 | eSocial
2 | evtTabRubrica | 1 | Evento Tabela de Rubricas. Regras de validação : REGRA_ENVIO_PROC_FECHAMENTO REGRA_EXISTE_INFO_EMPREGADOR REGRA_TABGERAL_ALTERACAO_PERIODO_CONFLITANTE REGRA_TABGERAL_EXISTE_REGISTRO_ALTERADO REGRA_TAB
3 | Id | 1 | Identificação única do evento. Regra de validação : REGRA_VALIDA_ID_EVENTO
4 | ideEvento | 1 | Informações de Identificação do Evento.
5 | tpAmb | 1 | Identificação do ambiente. Valores válidos : 1 - Produção 2 - Produção restrita 7 - Validação (uso interno) 8 - Teste (uso interno) 9 - Desenvolvimento (uso interno) Dados gerados automaticamente pelo
6 | procEmi | 1 | Processo de emissão do evento. Valores válidos : 1 - Aplicativo do empregador 2 - Aplicativo governamental - Simplificado Pessoa Física 3 - Aplicativo governamental - Web Geral 4 - Aplicativo governam
7 | verProc | 1 | Versão do processo de emissão do evento. Informar a versão do aplicativo emissor do evento.
8 | ideEmpregador | 1 | Informações de identificação do empregador.
9 | tpInsc | 1 | Preencher com o código correspondente ao tipo de inscrição, conforme tabela 5. Valores válidos : 1 - CNPJ 2 - CPF Empresas > Filiais > Cadastro Tipo Inscrição Considera a filial Matriz, Empregador eSo
10 | nrInsc | 1 | Informar o número de inscrição do contribuinte de acordo com o tipo de inscrição indicado no campo {ideEmpregador/tpInsc} e conforme informado em S-1000. Número Inscrição
11 | infoRubrica | 1 | Identificação da operação (inclusão, alteração ou exclusão) e das informações da rubrica.
12 | inclusao | 0-1 | Inclusão de novas informações.
13 | ideRubrica | 1 | Identificação da rubrica e período de validade das informações.
14 | codRubr | 1 | Informar o código atribuído pelo empregador que identifica a rubrica em sua folha de pagamento. Validação : O código não pode conter a expressão "eSocial" nas 7 (sete) primeiras posições. Regra de val
15 | ideTabRubr | 1 | Preencher com o identificador da Tabela de Rubricas no âmbito do empregador. Validação : O identificador não pode conter a expressão "eSocial" nas 7 (sete) primeiras posições. Regra de validação : REG
16 | iniValid | 1 | Preencher com o mês e ano de início da validade das informações prestadas no evento, no formato AAAA-MM. Validação : Deve ser uma data válida, igual ou posterior à data de início de obrigatoriedade de
17 | fimValid | 0-1 | Preencher com o mês e ano de término da validade das informações, se houver. Validação : Se informado, deve estar no formato AAAA-MM e ser um período igual ou posterior a {iniValid} Gerado automaticam
18 | dadosRubrica | 1 | Detalhamento das informações da rubrica.
19 | dscRubr | 1 | Informar a descrição (nome) da rubrica no sistema de folha de pagamento da empresa. Tabelas > Eventos > Eventos > Cadastro, guia Eventos Descrição do Evento, ao lado do campo Evento ou Descrição Compl
20 | natRubr | 1 | Informar o código de classificação da rubrica. Validação : Deve ser um código válido e existente na Tabela 3 - Tabela de Natureza das Rubricas da Folha de Pagamento. Tabelas > Eventos > Eventos > Cada
21 | tpRubr | 1 | Tipo de rubrica. Valores válidos : 1 - Vencimento, provento ou pensão 2 - Desconto 3 - Informativa 4 - Informativa dedutora. Tabelas > Eventos > Eventos > Cadastro, guia Eventos Tipo Evento Se no camp
22 | codIncCP | 1 | Código de incidência tributária da rubrica para a Previdência Social. Valores válidos : 00 - Não é base de cálculo 01 - Não é base de cálculo em função de acordos internacionais de previdência social 
23 | codIncIRRF | 1 | Código de incidência tributária da rubrica para o IRRF. Validação : Deve ser um código válido e existente na Tabela 21. Para utilização de código [9X] ou [9XXX], é necessária a existência de grupo com
24 | codIncFGTS | 1 | Código de incidência da rubrica para o FGTS. Valores válidos : 00 - Não é base de cálculo do FGTS 11 - Base de cálculo do FGTS mensal 12 - Base de cálculo do FGTS 13° salário 21 - Base de cálculo do F
25 | codIncCPRP | 0-1 | Código de incidência da rubrica para as contribuições do Regime Próprio de Previdência Social - RPPS/regime militar. Valores válidos : 00 - Não é base de cálculo de contribuições devidas ao RPPS/regim
26 | codIncPisPasep | 0-1 | Código de incidência da rubrica para o PIS/PASEP sobre a folha de salários a ser utilizado quando {indTribFolhaPisPasep} = [S] em S-1000. Valores válidos : 00 - Não é base de cálculo do PIS/PASEP 11 -
27 | tetoRemun | 0-1 | Informar se a rubrica compõe o teto remuneratório específico (art. 37, XI, da CF/1988). Valores válidos : S - Sim N - Não Validação : Preenchimento obrigatório se a natureza jurídica do declarante for
28 | observacao | 0-1 | Observações relacionadas à rubrica ou à sua utilização.
29 | ideProcessoCP | 0-99 | Caso a empresa possua processo administrativo ou judicial com decisão/sentença favorável, determinando a não incidência de contribuição previdenciária relativa à rubrica identificada no evento, as inf
30 | tpProc | 1 | Preencher com o código correspondente ao tipo de processo. Valores válidos : 1 - Administrativo 2 - Judicial Empresas > Empresas, guia Liminar ou Empresas > Filiais > Cadastro, guia Liminar Processo E
31 | nrProc | 1 | Informar um número de processo cadastrado através do evento S-1070, cujo {indMatProc} seja igual a [1]. Validação : Deve ser um número de processo válido e existente na Tabela de Processos (S-1070), c
32 | extDecisao | 1 | Extensão da decisão/sentença. Valores válidos: 1 - Contribuição previdenciária patronal 2 - Contribuição previdenciária patronal + descontada dos segurados Ext. Decisão/Sentença
33 | codSusp | 1 | Código do indicativo da suspensão, atribuído pelo empregador em S-1070. Validação : A informação prestada deve estar de acordo com o que foi informado em S-1070. Código Suspensão
34 | ideProcessoIRRF | 0-99 | Caso a empresa possua processo judicial com decisão/sentença favorável, determinando a não incidência de imposto de renda relativo à rubrica identificada no evento, as informações deverão ser incluída
35 | nrProc | 1 | Informar o número do processo judicial cadastrado através do evento S-1070, cujo {indMatProc} seja igual a [1]. Validação : Deve ser um número de processo judicial válido e existente na Tabela de Proc
36 | codSusp | 1 | Código do indicativo da suspensão, atribuído pelo empregador em S-1070. Validação : A informação prestada deve estar de acordo com o que foi informado em S-1070.
37 | ideProcessoFGTS | 0-99 | Caso a empresa possua processo judicial com decisão/sentença favorável, determinando a não incidência de FGTS relativo a rubrica identificada no evento, as informações deverão ser incluídas neste grup
38 | nrProc | 1 | Informar um número de processo cadastrado através do evento S-1070, cujo {indMatProc} seja igual a [1, 7]. Validação : Deve ser um número de processo judicial válido e existente na Tabela de Processos
39 | ideProcessoPisPasep | 0-99 | Caso a empresa possua processo judicial com decisão/sentença favorável, determinando a não incidência de contribuição para o PIS/PASEP relativo à rubrica identificada no evento, as informações deverão
40 | nrProc | 1 | Informar um número de processo judicial cadastrado através do evento S-1070, cujo {indMatProc} seja igual a [1]. Validação : Deve ser um número de processo judicial válido e existente na Tabela de Pro
41 | codSusp | 1 | Código do indicativo da suspensão, atribuído pelo empregador em S-1070. Validação : A informação prestada deve estar de acordo com o que foi informado em S-1070. Código Suspensão
42 | alteracao | 0-1 | Alteração de informações.
43 | ideRubrica | 1 | Identificação da rubrica e período de validade das informações. ... Ver : inclusao > ideRubrica
44 | dadosRubrica | 1 | Detalhamento das informações da rubrica. ... Ver : inclusao > dadosRubrica
45 | novaValidade | 0-1 | Informação preenchida exclusivamente em caso de alteração do período de validade das informações, apresentando o novo período de validade.
46 | iniValid | 1 | Preencher com o mês e ano de início da validade das informações prestadas no evento, no formato AAAA-MM. Validação : Deve ser uma data válida, igual ou posterior à data de início de obrigatoriedade de
47 | fimValid | 0-1 | Preencher com o mês e ano de término da validade das informações, se houver. Validação : Se informado, deve estar no formato AAAA-MM e ser um período igual ou posterior a {iniValid}. Gerado automatica
48 | exclusao | 0-1 | Exclusão de informações.
49 | ideRubrica | 1 | Identificação da rubrica e período de validade das informações. ... Ver : inclusao > ideRubrica Este artigo ajudou você? Sim Não Gostaria de deixar uma sugestão para melhorar esta página? Este é um es
```

## codIncCP (incidência para a Previdência) — valores válidos no S-1.3 (Senior)

- Base de contribuições sociais (salário de contribuição): 00 não é base; 01 acordos internacionais; 11 mensal; 12 13º; 13 exclusiva do empregador mensal; 14 exclusiva do empregador 13º; 15 exclusiva do segurado mensal; 16 exclusiva do segurado 13º; 21 salário-maternidade mensal pago pela empresa; 22 salário-maternidade 13º pago pela empresa; 25 salário-maternidade mensal pago pelo INSS; 26 salário-maternidade 13º pago pelo INSS.
- Contribuição descontada do segurado: 31 mensal; 32 13º; 34 SEST; 35 SENAT; 51 salário-família.
- Suspensão por decisão judicial: 91 a 98 (exige grupo de processo).

## Conferência com o motor
- O motor usa 11, 12, 21, 22 (patronal) e 31 (segurado): todos existem na lista acima e com a descrição usada no código.
- A rubrica 1000 (salário base) do cliente grupo-mateus tem codIncCP 11: base mensal, patronal.
