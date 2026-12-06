// Segregação DTI Interno vs Cliente — filtra o payload do diagnóstico pelo User-Role.
// Interno: payload completo + ressalvas + notas de rodapé.
// Cliente: apenas campos públicos (sem ressalvas, alertas, rodapé).
'use strict';

const CLASSIF = {
  provavel: (faltam) => faltam.length ? 'ELEGIVEL_COM_RESSALVAS' : 'ELEGIVEL',
  verificar: (faltam) => faltam.length ? 'DOC_AUSENTE' : 'ELEGIVEL_COM_RESSALVAS',
  nao: () => 'INAPLICAVEL_AO_REGIME',
};

function classificar(tese) {
  const fn = CLASSIF[tese.estado] || CLASSIF.nao;
  return fn(tese.faltam || []);
}

// Payload cliente: apenas campos permitidos, sem ressalvas/alertas/rodapé.
function formatarCliente(grupos) {
  return grupos.map((g) => ({
    grupo: g.id,
    teses: g.teses.map((t) => ({
      tese_id: t.id,
      nome: t.nome,
      classificacao_nominal: classificar(t),
      valor_calculado: t.valor_calculado || null,
    })),
  }));
}

// Payload interno: tudo, incluindo ressalvas, docs faltantes e notas.
function formatarInterno(grupos) {
  return grupos.map((g) => ({
    grupo: g.id,
    nome: g.nome,
    total: g.total,
    contadores: { provavel: g.provavel, verificar: g.verificar, verde: g.verde, amarelo: g.amarelo, vermelho: g.vermelho },
    teses: g.teses.map((t) => ({
      tese_id: t.id,
      nome: t.nome,
      tributo: t.tributo,
      estado: t.estado,
      classificacao_nominal: classificar(t),
      valor_calculado: t.valor_calculado || null,
      ressalvas_internas: t.faltam || [],
      seguranca: t.seguranca,
      maturidade: t.maturidade,
      maturidadeId: t.maturidadeId,
      ref: t.ref,
      validacao: t.validacao,
      base: t.base,
      precedente: t.precedente,
      origem: t.origem,
      docs: t.docs || [],
      rodape_interno: t.nota || null,
    })),
  }));
}

// role: 'INTERNAL' | qualquer outro valor → CLIENT
function formatar(grupos, role) {
  return role === 'INTERNAL' ? formatarInterno(grupos) : formatarCliente(grupos);
}

module.exports = { classificar, formatar };
