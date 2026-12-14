# Matriz de rastreabilidade — IN RFB 1.234/2012 (lado do recebedor)

**Status: PROPOSTA — aguardando aprovação do usuário. Nenhum código foi escrito (fase F0).**

- **Fonte:** texto consolidado "visão multivigente" da IN RFB 1.234/2012, enviado pelo usuário (impresso do portal normas.receita.fazenda.gov.br em 14/12/2026; alterações até a IN RFB 2335/2026 de 13/07/2026). O próprio portal informa que o texto não substitui o publicado no DOU. A coluna "Pág." refere-se às páginas desse PDF (1 a 31). O PDF não foi copiado para o repositório.
- **Ponto de vista:** o Reversa Tax recupera crédito de quem **sofreu** a retenção (PJ fornecedora/prestadora). Obrigações exclusivas da fonte pagadora (recolher, declarar, emitir comprovante) ficam como "lado do retentor".
- **Tratamentos:** `IMPLEMENTAR` (entra no motor) · `RETENTOR` (obrigação do pagador; só referência) · `ADIADO` (decisão do usuário: entidades com CEBAS/imunes ficam para modelo específico) · `FORA` (decisão do usuário: não entra) · `BLOQUEADO` (falta fonte/arquivo) · `INFO` (contexto, sem regra).
- **Fase:** F1 = dados de referência, F2 = retenção esperada, F3 = retenção sofrida, F4 = retenção aproveitada/saldo, F5 = integração.

| Dispositivo | Assunto | Pág. | Tratamento | Fase | Observação |
|---|---|---|---|---|---|
| Ementa / histórico | Redação e alterações (INs 1244/2012, 1540/2015, 1552/2015, 1636/2016, 1663/2016, 2108/2022, 2145/2023, 2239/2024, 2257/2025, 2335/2026) | 1 | INFO | F1 | Registrar a lista como metadado de versão. |
| Art. 1º | Abrangência: órgãos e entidades federais (União com maioria do capital, recursos do Tesouro, Siafi) | 2 | IMPLEMENTAR | F2 | Flag "pagador abrangido". |
| Art. 2º caput (incisos I–VI revogados pela IN 2145/2023) | Obrigação de reter IR, CSLL, Cofins e PIS/Pasep | 2 | IMPLEMENTAR | F2 | Base da retenção esperada. |
| Art. 2º §1º | A retenção dispensa outras retenções de IR | 2 | IMPLEMENTAR | F2 | Evitar dupla contagem de IR. |
| Art. 2º §2º | Retenção vale para qualquer forma de pagamento, inclusive antecipado | 2 | IMPLEMENTAR | F2 | |
| Art. 2º §§3º a 5º | Isenção/não incidência/alíquota zero: retém só o que não for alcançado; sem informar o enquadramento na nota, retém sobre o total | 3 | IMPLEMENTAR | F2 | Flag "enquadramento informado na nota". |
| Art. 2º §6º | Fornecedora informa na nota o valor a reter | 3 | IMPLEMENTAR | F3 | Campo da nota (NF-e/NFS-e) como fonte da retenção sofrida. |
| Art. 2º §7º, I e II | Conceito: serviços com emprego de materiais; empreitada total | 3 | IMPLEMENTAR | F2 | Materiais discriminados no contrato **e** na nota. |
| Art. 2º §§8º e 9º | Exceção hospitalares (arts. 30/31); o que não é material incorporado | 3 | IMPLEMENTAR | F2 | |
| Art. 2º §10 | Glosa: retenção incide sobre o valor original da nota | 3 | IMPLEMENTAR | F2 | |
| Art. 2º §11 | Juros e multa por atraso entram na base | 3 | IMPLEMENTAR | F2 | |
| Art. 2º-A e §§1º a 5º | Órgãos de estados, DF e municípios: retêm só IR; fundações autárquicas ou com mais da metade das receitas do poder público | 3–4 | IMPLEMENTAR | F2 | Só o IR; o IR pertence ao ente (CF 157/158). Lado do ente retentor (módulo Gov) não é tocado. |
| Art. 3º caput | Percentual da coluna 06 do Anexo I (soma das contribuições mais IR sobre base de 15%) | 4 | IMPLEMENTAR | F1/F2 | Corrige o slide, que citava a coluna 02. |
| Art. 3º §1º | Percentual conforme a espécie contratada | 4 | IMPLEMENTAR | F2 | |
| Art. 3º §2º | Contratos distintos com percentuais diferentes: aplicar cada um | 4 | IMPLEMENTAR | F2 | |
| Art. 3º §3º | CSLL 1% | 4 | IMPLEMENTAR | F1 | |
| Art. 3º §§4º e 5º | Cofins 3% e PIS/Pasep 0,65%, inclusive no regime não cumulativo | 4 | IMPLEMENTAR | F1 | |
| Art. 3º §6º | Dispensa de retenção abaixo de R$ 10,00 (exceto Darf eletrônico via Siafi) | 4 | IMPLEMENTAR | F2 | |
| Art. 3º §7º | Percentuais distintos: Darf distintos | 4 | RETENTOR | — | |
| Art. 3º-A e §§1º, 2º | Retenção do IR dos arts. 2º-A pela coluna 02 com base de 15% | 4 | IMPLEMENTAR | F1/F2 | |
| Art. 4º, I, II, V, VI, VII, VIII, IX, X, XII, XIII | Templos, partidos, sindicatos/federações, serviços sociais autônomos, conselhos, fundações, condomínios, OCB, distribuidoras de jornais, Itaipu | 5 | IMPLEMENTAR | F1/F2 | Retenção feita nesses casos é indevida (possível crédito). |
| Art. 4º, III e IV | Instituições de educação/assistência social sem fins lucrativos; filantrópicas, recreativas, culturais, científicas e associações civis | 5 | ADIADO | — | Decisão do usuário: entidades imunes/CEBAS ficam para modelo específico. |
| Art. 4º, XI | Optantes do Simples Nacional, **só em relação às suas receitas próprias** | 5 | IMPLEMENTAR | F1/F2 | Retenção sobre optante é indevida; momento do pagamento é o que conta. |
| Art. 4º, XIV | Empresas estrangeiras de transporte internacional | 5 | IMPLEMENTAR | F1/F2 | |
| Art. 4º, XV | Órgãos, autarquias e fundações da administração direta (União, estados, municípios) | 5 | IMPLEMENTAR | F1/F2 | Observar CF art. 150 §§2º e 3º. |
| Art. 4º, XVI a XVIII | Adiantamentos para despesas miúdas; bem financiado por instituição financeira; entidades fechadas de previdência complementar | 5 | IMPLEMENTAR | F1/F2 | |
| Art. 4º, XIX a XXII | Aquisição de combustíveis por pessoas jurídicas dos incisos IV a VI do art. 2º; seguro obrigatório; suprimento de fundos; contribuição de iluminação pública | 5–6 | IMPLEMENTAR | F1/F2 | |
| Art. 4º §§1º e 2º | Imunidade restrita aos serviços da finalidade; declarada nos Anexos II e III | 6 | ADIADO | — | Ligado aos incisos III e IV. |
| Art. 5º, I, alíneas a a k | Sem retenção de PIS/Pasep e Cofins (só IR e CSLL), código 8767: transporte internacional de cargas, estaleiros REB, produtos hortifrutícolas, livros, informática, aeronaves, veículos escolares, defesa, sementes, alimentos, bebidas, fármacos e outros listados | 6–9 | IMPLEMENTAR | F1/F2 | Lista longa de NCM: transcrever integralmente na F1. |
| Art. 5º, I (final) | Outros produtos/serviços com isenção, não incidência ou alíquota zero | 8–9 | IMPLEMENTAR | F2 | Depende do enquadramento legal na nota. |
| Art. 5º, II | Transporte internacional de passageiros por empresas nacionais, código 8850 | 9 | IMPLEMENTAR | F1/F2 | |
| Art. 5º parágrafo único | Para entes subnacionais, só se aplica a retenção do IR | 9 | IMPLEMENTAR | F2 | |
| Art. 5º-A e §§1º a 3º | Cooperativas de rádio-táxi, cultura e artes: sem Cofins/PIS; IR 1,5% sobre serviços pessoais, código 3280 | 9 | IMPLEMENTAR | F1/F2 | |
| Art. 6º caput, §§1º a 5º | Declarações dos Anexos II, III e IV na assinatura do contrato; vias; contratos contínuos; meio eletrônico; consulta ao Simples | 9–10 | IMPLEMENTAR | F2/F3 | Declaração/consulta do Simples vira evidência do enquadramento (Anexo IV); Anexos II e III adiados. |
| Art. 6º §§6º a 8º | CEBAS exigido de entidades beneficentes; sem CEBAS, retenção de 9,45% (código 6190) | 10 | ADIADO | — | Decisão do usuário. Registrar o 9,45% da IN consolidada para o modelo futuro. |
| Art. 7º e §§1º, 2º; Art. 7º-A | Prazo de recolhimento (dia 20 do mês seguinte ao pagamento); quem recolhe; recolhimento do ente federado | 10–11 | RETENTOR | F4 | Usar o prazo só para conferir se houve recolhimento. |
| Art. 8º | Penalidades subsidiárias | 11 | RETENTOR | — | |
| Art. 9º caput e incisos I a V; parágrafo único | Valor retido é antecipação: IR só no mês da retenção, saldo para meses seguintes; CSLL/Pis/Cofins só da mesma espécie e mês; excesso restituível/compensável a partir do mês seguinte; dedução pelo próprio contribuinte | 11–12 | IMPLEMENTAR | F4 | Núcleo do motor de saldo não aproveitado. |
| Art. 10 e parágrafo único | Pagamento por CPGF ou cartão: valor líquido; responsabilidade do órgão | 12 | IMPLEMENTAR | F2/F3 | Base é o valor bruto da nota. |
| Art. 11 e parágrafo único | Documento com código de barras traz bruto e retenções; paga-se o líquido | 12 | IMPLEMENTAR | F3 | |
| Arts. 12 a 15 | Agências de viagens; seguros (prêmio, sem corretagem); telefone; linhas telefônicas | 12–15 | IMPLEMENTAR | F2 | Código 6175 (tarifa de embarque 7,05%); seguro/ telefone conforme Anexo I. |
| Arts. 16 e 17 | Propaganda e publicidade; consórcio | 15–16 | IMPLEMENTAR | F2 | |
| Art. 18 e §§1º a 6º | Tíquetes, vales e créditos eletrônicos | 16–17 | IMPLEMENTAR | F2 | |
| Arts. 19 a 21 | Combustíveis, álcool e biodiesel (códigos 9060 e 8739) | 17 | IMPLEMENTAR | F1/F2 | |
| Art. 22 e §§1º a 3º | Farmacêuticos, perfumaria e higiene (6147; 8767 para distribuidores e varejistas) | 17–18 | IMPLEMENTAR | F1/F2 | |
| Art. 23 | Bens imóveis (venda, ativo não circulante, entidades abertas de previdência) | 18 | IMPLEMENTAR | F2 | |
| Arts. 24 e 25 | Cooperativas e associações: 4,65% (8863); cooperativas de consumo; cooperativas de produção | 18–19 | IMPLEMENTAR | F1/F2 | |
| Art. 26 e §§1º a 8º | Cooperativas de trabalho e associações profissionais (IR 1,5%, 3280; 5,85%/9,45%) | 19–21 | IMPLEMENTAR | F1/F2 | |
| Arts. 27 a 29 | Associações e cooperativas de médicos e odontólogos; planos de saúde | 21–25 | IMPLEMENTAR | F2 | |
| Arts. 30 e 31 | Serviços hospitalares e de apoio diagnóstico (5,85%, 6147) | 26–27 | IMPLEMENTAR | F1/F2 | |
| Arts. 32 e 33 | Planos privados de saúde e odontologia (9,45% 6190; seguro saúde 7,05% 6188) | 27–29 | IMPLEMENTAR | F1/F2 | |
| Art. 34 e §§1º a 3º | Aluguel de imóvel de PJ; entidades abertas de previdência sem fins lucrativos (6228, 6243, 6230); FII | 29 | IMPLEMENTAR | F2 | |
| Art. 35 e §§1º a 3º | PJ domiciliada no exterior: IR na fonte | 29 | FORA | — | Pagamento ao exterior não gera crédito ao recebedor brasileiro. Confirmar com o usuário. |
| Art. 36 e §§1º, 2º | Medida judicial/suspensão (CTN 151): retenção em códigos distintos (6256, 6228, 6243, 6230) | 29–30 | IMPLEMENTAR | F1/F2 | Caso especial de enquadramento. |
| Art. 37 e §§1º a 4º | Comprovante anual (Anexo V) até o último dia útil de fevereiro; DIRF; código 6256 para entes | 30 | IMPLEMENTAR | F3 | Comprovante e DIRF como fonte da retenção sofrida; entrega é obrigação do retentor. |
| Art. 38 | Alcance: só retenção do art. 64 da Lei 9.430/1996 e art. 34 da Lei 10.833/2003; presunção do art. 15 da Lei 9.249/1995 mantida | 30 | INFO | F1 | |
| Art. 39 | Dispensa do art. 4º não isenta as entidades de seus próprios tributos | 30 | ADIADO | — | Ligado a entidades imunes. |
| Arts. 40 e 41 | Vigência e revogações (INs SRF 480/2004, 539/2005, art. 2º da IN RFB 765/2007, arts. 1º e 2º da IN RFB 791/2007) | 30 | INFO | F1 | |
| Anexo I | Tabela de retenção: 6147, 9060, 8739, 8767, 6175, 8850, 8863, 6188, 6190 | 30–31 | IMPLEMENTAR | F1 | Fonte: tabela enviada pelo usuário; conferida com os slides e a IN. |
| Anexos II e III | Declarações de entidades imunes/isentas (incisos III e IV do art. 4º) | 31 | ADIADO | — | Decisão do usuário. |
| Anexo IV | Declaração de optante do Simples (inciso XI do art. 4º) | 31 | IMPLEMENTAR | F2/F3 | Como evidência do enquadramento. |
| Anexo V | Modelo do comprovante anual de retenção | 31 | IMPLEMENTAR | F3 | Layout de leitura do comprovante (a validar com arquivo real). |

## Itens fora da IN, ligados ao tema

| Item | Tratamento | Observação |
|---|---|---|
| Solução de Consulta Cosit 55/2013, item 17 (4,8% em locação de mão de obra com materiais) | FORA | Decisão do usuário. Não confirmada; texto oficial não acessível. Só entra com o texto oficial. |
| EFD-Reinf R-4020 (retenções informadas pelo pagador) | BLOQUEADO | Aguarda XML que o usuário vai buscar. |
| Códigos de natureza de rendimento 17xxx (R-4020) | BLOQUEADO | Citados na apresentação RFB, não na IN; conferir com tabela oficial da EFD-Reinf. |
| Leitor de F600 (EFD-Contribuições) | A VERIFICAR | Checar se `motor-creditos.js` já lê o registro. |
| Persistência por cliente | BLOQUEADO | Requer autorização do usuário (nova tabela em produção). |

## Perguntas para aprovação da matriz
1. Confirmar `FORA` para o art. 35 (pagamento ao exterior).
2. Confirmar que os dispositivos `ADIADO` (entidades com CEBAS/imunes) ficam registrados só aqui, sem código.
3. Aprovar a ordem F1 → F2 (arts. 12 a 36 entram na F2 como regras específicas) ou indicar outra prioridade.
