// Códigos de receita da DCTFWeb usados como retenção da EFD-Reinf.
// Fonte: Manual de Orientação da DCTFWeb, janeiro/2025, item 12.3.1 (p. 43): a EFD-Reinf gera na DCTFWeb
// da tomadora um ou dois débitos por prestador, para a retenção da Lei 9.711/98.
// Os demais códigos de retenção (IRRF, CSRF etc.) ainda não estão nesta fonte e precisam de lista oficial.
// Vigência: confirmada apenas pelo Manual de jan/2025 e pela NT EFD-Reinf 05/2026 (que cita 1162-01).
'use strict';

const RETENCAO_LEI_9711 = Object.freeze(['1141-06', '1162-01']);

// Cópia mutável para uso em opcoes.codigosRetencaoDctf (cruzarReinfComDctf).
function codigosRetencaoLei9711() {
  return RETENCAO_LEI_9711.slice();
}

module.exports = { RETENCAO_LEI_9711, codigosRetencaoLei9711 };
