// Situação do CNPJ para o CRM e para a geração de documentos. Sem dependências.
function digitos(v) { return String(v == null ? '' : v).replace(/\D/g, ''); }

function digitoVerificador(d) {
  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const soma = (w) => w.reduce((a, x, i) => a + x * Number(d[i]), 0);
  let a = soma(w1) % 11; a = a < 2 ? 0 : 11 - a;
  let b = soma(w2) % 11; b = b < 2 ? 0 : 11 - b;
  return Number(d[12]) === a && Number(d[13]) === b;
}

// status: 'ok' | 'vazio' | 'incompleto' (menos de 14 dígitos) | 'invalido' (14 dígitos, dígito verificador não confere)
function situacao(valor) {
  const d = digitos(valor);
  if (!d) return { status: 'vazio', motivo: 'CNPJ não informado' };
  if (d.length < 14) return { status: 'incompleto', motivo: `CNPJ com ${d.length} de 14 dígitos` };
  if (d.length > 14 || /^(\d)\1+$/.test(d) || !digitoVerificador(d)) return { status: 'invalido', motivo: 'dígito verificador não confere' };
  return { status: 'ok', motivo: null };
}

module.exports = { digitos, situacao };
