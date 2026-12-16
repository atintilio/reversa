"""Descoberta WSDL; disponibilidade e permissões ainda não testadas."""
import os
from requests import Session
from requests_pkcs12 import Pkcs12Adapter
from zeep import Client
from zeep.transports import Transport

endpoint = 'https://reinf.receita.fazenda.gov.br/WsReinfConsultas/ConsultasReinf.svc'
session = Session()
session.mount('https://reinf.receita.fazenda.gov.br/', Pkcs12Adapter(
    pkcs12_filename=os.environ['CERT_PATH'],
    pkcs12_password=os.environ['CERT_PASSWORD']))
client = Client(wsdl=endpoint+'?wsdl', transport=Transport(session=session, timeout=30, operation_timeout=60))
client.wsdl.dump()
