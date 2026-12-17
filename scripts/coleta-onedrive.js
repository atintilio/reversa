#!/usr/bin/env node
'use strict';
// Copia para o OneDrive da Argus os originais do dossiê que ainda não foram copiados.
// Uso na VPS: node scripts/coleta-onedrive.js --org <id da organização> [--cliente <id>]
// Pode rodar quantas vezes quiser: o que já foi copiado é pulado. Falha temporária do Microsoft
// fica para a próxima execução.
const onedriveLib = require('../lib/onedrive');

async function sincronizar({ organizacao, clienteId, sql, log = console.log }) {
  if (!onedriveLib.configurado()) throw new Error('OneDrive não configurado (MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET e ONEDRIVE_USER).');
  const store = require('../lib/document-store').createStore(process.env.REVERSA_DOCUMENT_ROOT);
  const onedrive = onedriveLib.criarCliente();
  const clientes = await sql`select id, legal_name, cnpj_normalized from taxpayers
    where organization_id = ${organizacao} and status <> 'archived' and (${clienteId || null}::uuid is null or id = ${clienteId || null}::uuid)`;
  const total = { clientes: 0, copiados: 0, jaExistiam: 0, liberados: 0, falhas: [] };
  for (const c of clientes) {
    const r = await onedriveLib.sincronizarCliente({ store, raizDocumentos: process.env.REVERSA_DOCUMENT_ROOT, organizacao, cliente: { id: c.id, nome: c.legal_name, cnpj: c.cnpj_normalized }, onedrive, raiz: process.env.ONEDRIVE_PASTA });
    total.clientes++; total.copiados += r.copiados; total.jaExistiam += r.jaExistiam; total.liberados += r.liberados || 0; total.falhas.push(...r.falhas);
  }
  log(JSON.stringify(total, null, 2));
  return total;
}

if (require.main === module) {
  const a = process.argv.slice(2);
  const arg = (n) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : undefined; };
  const organizacao = arg('org') || process.env.RECEITANETBX_ORG;
  if (!/^[0-9a-f-]{36}$/i.test(String(organizacao || ''))) { console.error('Informe --org <id da organização>.'); process.exit(2); }
  sincronizar({ organizacao, clienteId: arg('cliente'), sql: require('../lib/db').getSql() })
    .then((t) => { if (t.falhas.length) process.exitCode = 1; })
    .catch((e) => { console.error('Falha na cópia para o OneDrive:', e.message); process.exit(1); });
}

module.exports = { sincronizar };
