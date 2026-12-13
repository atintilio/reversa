# Manual de uso do Reversa Tax

## 1. Acesso

1. Acesse a URL oficial da plataforma.
2. Entre com seu usuário e senha.
3. Confirme que a organização e o perfil exibidos são os corretos.
4. Não compartilhe credenciais, certificados ou tokens.

## 2. Carteira e cliente

1. Abra **Clientes** para localizar ou cadastrar o contribuinte.
2. Pesquise por razão social ou CNPJ.
3. Abra a pasta do cliente para preservar o contexto entre documentos, diagnósticos, contratos e execução.
4. Confirme regime, estabelecimentos e período antes de processar arquivos.

## 3. Documentos

1. Envie os arquivos fiscais para a pasta do cliente.
2. Use os formatos compatíveis com o leitor correspondente: EFD-Contribuições, EFD ICMS/IPI, ECD, ECF, PGDAS-D, DCTFWeb, eSocial, EFD-Reinf e comprovantes.
3. Não envie duplicatas. Quando houver original e retificadora, mantenha a versão correta e registre a origem.
4. Aguarde o reconhecimento e confira avisos, CNPJ, competência e tipo documental.
5. Documento ausente deve permanecer como pendência; não substitua ausência por estimativa manual.

## 4. DTI — Diagnóstico Técnico Inicial

1. Selecione **Gerar novo DTI**.
2. Escolha os documentos e competências que serão processados.
3. O DTI apresenta potenciais calculados e sinais documentais; ele não substitui a comprovação do DOCI.
4. Verifique a tese, tributo, competência, base, memória de cálculo e fonte documental.
5. Separe valores federais, estaduais e previdenciários.
6. Exporte o DTI em PDF.

## 5. DOCI — comprovação

1. Abra o diagnóstico salvo e avance para a apuração documental.
2. Vincule notas, registros, declarações, pagamentos e demais evidências linha a linha.
3. Concilie competência, contribuinte, tributo e valor.
4. Registre divergências e documentos faltantes.
5. Só trate o valor como comprovado após a revisão documental e humana.

## 6. Contrato e execução

1. Registre o contrato aplicável ao caso.
2. O contrato pode usar honorário fixo, percentual ou modelo híbrido.
3. Não presuma percentual universal.
4. Avance a execução somente após autorização, validação e evidências exigidas.
5. Registre transmissão, protocolo, PER/DCOMP, respostas oficiais e utilização.

## 7. Recuperações e financeiro

1. Crie a operação de recuperação vinculada ao caso e à tese.
2. Atualize os estados conforme os eventos oficiais.
3. Registre créditos, utilizações, reservas, restituições e reversões com chave idempotente.
4. Para financeiro, registre contrato, recebível, vencimento, faturamento e recebimento.
5. Potencial, projetado, exigível, faturado e recebido são estados diferentes e não devem ser somados como se fossem dinheiro recebido.

## 8. Projetos, tarefas e notificações

1. Crie um projeto por operação ou conjunto de teses.
2. Atribua responsável, prazo e prioridade.
3. Registre dependências; uma tarefa bloqueada não deve ser concluída manualmente.
4. Use notificações para pendências, prazos, documentos e eventos financeiros.

## 9. Governança e segurança

- Acesso é validado no backend por organização e perfil.
- Documentos devem manter origem, versão e hash quando disponíveis.
- Ações sensíveis devem possuir histórico e responsável.
- Não altere migrations aplicadas; crie nova migration.
- Antes de produção, valide testes, migration, commit instalado, serviço e `/api/health`.

## 10. Checklist de encerramento

- [ ] Documentos reconhecidos e sem duplicidade relevante.
- [ ] Regime e competências conferidos.
- [ ] DTI exportado em PDF.
- [ ] DOCI conciliado e revisado.
- [ ] Contrato vinculado.
- [ ] Recuperação com protocolo e estado atualizado.
- [ ] Financeiro separado entre potencial e recebido.
- [ ] Próxima ação registrada.
