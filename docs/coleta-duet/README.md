# Reversa — integração de coleta documental gratuita
Argus Prime | 16/12/2026 | Especificação para Duet

Objetivo: alimentar a arquitetura existente, sem redesenhar o sistema, sem IA de navegação e sem contratar APIs pagas. Usar certificado digital e procurações válidas, preferencialmente na VPS Ubuntu. Os exemplos são pontos de partida, não conectores homologados. Nenhum teste autenticado foi realizado.

## Ordem de execução
1. ReceitanetBX-Serviço e eSocial Download.
2. EFD-Reinf SOAP e portal complementar.
3. e-CAC: DCTF, DCTFWeb, pagamentos, PER/DCOMP, situação fiscal e MIT.
4. Simples Nacional: PGDAS-D e DEFIS; distribuição DF-e quando aplicável.

## Aceite
Para cada conector: comprovar autenticação real, seleção de CNPJ autorizado, coleta por competência dos últimos cinco anos aplicáveis, download real, integridade, importação e registro de exceções. Não aceitar mocks como homologação. Não transmitir, retificar ou compensar. Preservar arquitetura, classificação de teses e motor existente.

Consultar `ESPECIFICACAO.md` para procedimentos, `FONTES.md` para referências e `exemplos/` para código inicial. Os exemplos pressupõem certificado A1; A3 exige tratamento distinto. Não incluir certificados, senhas ou documentos reais neste pacote.
