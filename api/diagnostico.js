// GET /api/diagnostico/:id — retorna diagnóstico de teses por case id.
// Header User-Role: INTERNAL → payload completo; qualquer outro (ou ausente) → payload cliente.
'use strict';

const { getSql } = require('../lib/db');
const { diagnosticar } = require('../lib/diagnostico');
const { formatar } = require('../lib/report-formatter');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { Allow: 'GET' }); return res.end();
  }

  // Extrai :id do path (/api/diagnostico/<id>)
  const id = req.url.replace(/^\/api\/diagnostico\/?/, '').split('?')[0].trim();
  if (!id) { res.writeHead(400); return res.end(JSON.stringify({ error: 'ID_REQUIRED' })); }

  const sql = getSql();
  const rows = await sql`
    select tp.tax_regime, tp.metadata->'perfil' as perfil
    from tax_cases tc
    join taxpayers tp on tp.id = tc.taxpayer_id
    where tc.id = ${id}
    limit 1
  `;
  if (!rows.length) { res.writeHead(404); return res.end(JSON.stringify({ error: 'NOT_FOUND' })); }

  const { tax_regime, perfil } = rows[0];
  const cliente = {
    regime: tax_regime || null,
    perfil: (perfil && typeof perfil === 'object') ? perfil : (typeof perfil === 'string' ? JSON.parse(perfil) : {}),
  };

  const grupos = diagnosticar(cliente);
  const role = String(req.headers['user-role'] || '').toUpperCase();
  const payload = formatar(grupos, role);

  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ caseId: id, role: role === 'INTERNAL' ? 'INTERNAL' : 'CLIENT', grupos: payload }));
};
