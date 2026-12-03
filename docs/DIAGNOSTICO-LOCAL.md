# Diagnóstico local do Reversa

Quando a VPS ou o domínio estiverem indisponíveis, o motor de diagnóstico pode rodar no computador do operador, sem login, sem sincronização e sem enviar documentos ao Reversa.

No clone local atualizado do repositório:

```bash
cd /Users/apple/reversa
npm run diagnostico-local
```

Abra o endereço exibido: `http://127.0.0.1:4173/?local=1`.

Neste modo, a ingestão e o cálculo acontecem no navegador. O botão de salvar na pasta do cliente e todo acesso à API ficam desativados; o resultado pode ser exportado em PDF e depois reenviado ao Reversa quando o serviço voltar.

O servidor aceita conexões somente de `127.0.0.1`. Para encerrar, use `Ctrl+C` no terminal.
