"""Exemplo de autenticação inicial, não coletor completo. Configurar origem real do certificado."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(headless=False)
    context = browser.new_context(accept_downloads=True, client_certificates=[{
        'origin': os.environ['CERT_AUTH_ORIGIN'],
        'pfxPath': os.environ['CERT_PATH'],
        'passphrase': os.environ['CERT_PASSWORD'],
    }])
    page = context.new_page()
    page.goto('https://login.esocial.gov.br/')
    page.pause()  # mapear fluxo autorizado, sem contornar autenticação
    browser.close()
