#!/usr/bin/env node
'use strict';
// Importa para o Reversa os arquivos que o ReceitanetBX-Serviço baixou na VPS.
// Uso (na VPS, com o mesmo ambiente do servidor):
//   node scripts/coleta-receitanetbx.js --logs <pasta de logs> --downloads <pasta de downloads> --org <id da organização> [--simular]
// Também lê RECEITANETBX_LOGS, RECEITANETBX_DOWNLOADS e RECEITANETBX_ORG do ambiente.
// --simular confere tudo e mostra o que seria importado, sem gravar nada.
const path = require('node:path');
const { importar } = require('../coleta/receitanetbx');

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--simular') out.simular = true;
    else if (a.startsWith('--')) out[a.slice(2)] = argv[++i];
  }
  return out;
}

async function main() {
  const a = args(process.argv.slice(2));
  const pastaLogs = a.logs || process.env.RECEITANETBX_LOGS;
  const pastaDownloads = a.downloads || process.env.RECEITANETBX_DOWNLOADS;
  const organizacao = a.org || process.env.RECEITANETBX_ORG;
  if (!pastaLogs || !pastaDownloads || !/^[0-9a-f-]{36}$/i.test(String(organizacao || ''))) {
    console.error('Informe --logs, --downloads e --org (id da organização).');
    process.exit(2);
  }
  const { getSql } = require('../lib/db');
  const sql = getSql();
  const store = require('../lib/document-store').createStore(process.env.REVERSA_DOCUMENT_ROOT);
  const clientePorCnpj = async (cnpj) => {
    const r = await sql`select id from taxpayers where organization_id = ${organizacao} and cnpj_normalized = ${cnpj} and status <> 'archived' limit 1`;
    return r[0] ? r[0].id : null;
  };
  const resultado = await importar({
    pastaLogs, pastaDownloads, store, organizacao, clientePorCnpj, simular: Boolean(a.simular),
    arquivoControle: path.join(pastaLogs, '.reversa-importados.json')
  });
  if (!a.simular && (resultado.resumo.importados || resultado.resumo.jaExistiam)) {
    const { audit } = require('../lib/audit');
    await audit('document.receitanetbx_imported', { organizationId: organizacao, entityType: 'organization', entityId: organizacao, metadata: resultado.resumo });
  }
  console.log(JSON.stringify(resultado, null, 2));
  // Guarda no OneDrive da Argus, se configurado, os originais que acabaram de chegar.
  const clientes = [...new Set(resultado.resultados.filter((r) => r.estado === 'importado').map((r) => r.cliente))];
  if (!a.simular && clientes.length && require('../lib/onedrive').configurado()) {
    const { sincronizar } = require('./coleta-onedrive');
    for (const clienteId of clientes) {
      try { await sincronizar({ organizacao, clienteId, sql }); }
      catch (e) { console.error('OneDrive: cópia adiada para a próxima execução:', e.message); }
    }
  }
  if (resultado.resumo.falhas) process.exitCode = 1;
}

main().catch((e) => { console.error('Falha na importação:', e.message); process.exit(1); });
