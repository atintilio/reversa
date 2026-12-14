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
