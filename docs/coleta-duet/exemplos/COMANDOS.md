# Preparação em ambiente de teste

```bash
python -m venv .venv
source .venv/bin/activate
pip install playwright zeep requests-pkcs12 lxml
playwright install --with-deps chromium
playwright codegen https://cav.receita.fazenda.gov.br/autenticacao
```
Codegen exige sessão gráfica; adaptar para certificado A1. Configurar CERT_PATH, CERT_PASSWORD e CERT_AUTH_ORIGIN via mecanismo seguro, sem salvar credenciais no repositório. Executar exemplos somente em ambiente autorizado. Para capturar download, após mapear seletor real:

```python
with page.expect_download() as download_info:
    botao_download.click()
download = download_info.value
# destino deve ser isolado por cliente; validar nome e conteúdo
from pathlib import Path
download.save_as(destino / Path(download.suggested_filename).name)
```
