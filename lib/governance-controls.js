'use strict';

const crypto = require('node:crypto');

const SENSITIVE_KEYS = /password|passwd|secret|token|authorization|certificate|private[_-]?key|cpf|cnpj|document|xml|darf|per[d-d]comp/i;

function correlationId(value) {
  const s = String(value || '').trim();
  return /^[A-Za-z0-9._:-]{8,120}$/.test(s) ? s : crypto.randomUUID();
}

function redact(value, depth = 0) {
  if (depth > 8 || value == null) return value == null ? value : '[redacted]';
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value !== 'object') return typeof value === 'string' && value.length > 300 ? `${value.slice(0, 300)}…` : value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SENSITIVE_KEYS.test(k) ? '[redacted]' : redact(v, depth + 1)]));
}

function tenantMatches(expected, actual) {
  return Boolean(expected && actual && String(expected) === String(actual));
}

function assertTenant(expected, actual) {
  if (!tenantMatches(expected, actual)) {
    const e = new Error('Tenant mismatch.');
    e.code = 'TENANT_MISMATCH';
    e.status = 403;
    throw e;
  }
  return true;
}

function sha256(input) { return crypto.createHash('sha256').update(input).digest('hex'); }

function manifest(entries = []) {
  return entries.map((entry) => ({
    key: String(entry.key || entry.name || ''),
    sha256: String(entry.sha256 || sha256(entry.content || '')),
    version: Number(entry.version || 1)
  })).sort((a, b) => a.key.localeCompare(b.key));
}

function verifyManifest(entries, expected) {
  const actual = manifest(entries);
  const want = manifest(expected);
  return { ok: JSON.stringify(actual) === JSON.stringify(want), actual, expected: want };
}

module.exports = { correlationId, redact, tenantMatches, assertTenant, sha256, manifest, verifyManifest };
