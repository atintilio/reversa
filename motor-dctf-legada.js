/* Leitura das compensações declaradas em DCTF PGD (.dec), registro R12. */
(function (root) {
  'use strict';
  var crypto = typeof require === 'function' ? require('node:crypto') : null;

  function versao(nome) {
    var m = /DCTFM\d+-(\d{6})-(ORIGI|RETIF)\.dec$/i.exec(String(nome || ''));
    if (!m) return null;
    var mes = Number(m[1].slice(4, 6));
    if (mes < 1 || mes > 12) return null;
    return { competencia: m[1].slice(0, 4) + '-' + m[1].slice(4, 6), retificadora: m[2].toUpperCase() === 'RETIF' };
  }

  function linhaR12(linha, arquivo, competenciaArquivo) {
    var s = String(linha || '').replace(/[\r\n]+$/, '');
    if (!s.startsWith('R12')) return null;
    if (s.length !== 119 || !/^\d{14}$/.test(s.slice(3, 17)) || !/^\d{6}$/.test(s.slice(17, 23)))
      return { erro: 'Registro R12 fora do leiaute observado (119 posições ou CNPJ/PA inválido).', arquivo: arquivo };
    var grupo = s.slice(32, 34), codigo = s.slice(34, 40), periodicidade = s[40], referencia = s.slice(41, 47), valor = s.slice(71, 85);
    if (!/^\d{2}$/.test(grupo) || Number(grupo) < 1 || Number(grupo) > 12 || !/^\d{6}$/.test(codigo) || !/^[A-Z]$/.test(periodicidade) || !/^\d{6}$/.test(referencia) || !/^\d{14}$/.test(valor))
      return { erro: 'Campos do registro R12 não conferem com o leiaute observado.', arquivo: arquivo };
    if (s.slice(17, 23) !== competenciaArquivo.replace('-', ''))
      return { erro: 'Competência do registro R12 diferente da competência do arquivo.', arquivo: arquivo };
    var centavos = Number(valor);
    if (!centavos) return null;
    return { cnpj: s.slice(3, 17), grupoTributo: grupo, codigoReceita: codigo, periodicidade: periodicidade,
      competencia: competenciaArquivo, periodoApuracao: referencia, valorCompensadoCentavos: centavos,
      arquivo: arquivo, status: 'compensacao_declarada_em_DCTF' };
  }

  function consolidar(documentos) {
    var avisos = [], porHash = {}, porComp = {}, tiposRegistro = {};
    (documentos || []).forEach(function (d) {
      if (!d || typeof d.nome !== 'string' || typeof d.texto !== 'string') {
        avisos.push('Documento ignorado: informe nome e texto.'); return;
      }
      var v = versao(d.nome);
      if (!v) { avisos.push('Nome de DCTF .dec sem competência/tipo reconhecível: ' + d.nome); return; }
      var hash = crypto ? crypto.createHash('sha256').update(d.texto, 'utf8').digest('hex') : d.texto;
      var item = porHash[hash], novo = !item;
      if (!item) item = porHash[hash] = { texto: d.texto, nome: d.nome, versao: v, nomes: [d.nome] };
      else {
        item.nomes.push(d.nome);
        if (v.retificadora && !item.versao.retificadora) { item.nome = d.nome; item.versao = v; }
      }
      if (novo) d.texto.split(/\r?\n/).forEach(function (l) { var m = /^([A-Z]\d{2})/.exec(l); if (m) tiposRegistro[m[1]] = (tiposRegistro[m[1]] || 0) + 1; });
    });
    Object.keys(porHash).forEach(function (h) {
      var f = porHash[h], a = porComp[f.versao.competencia] = porComp[f.versao.competencia] || [];
      a.push(f);
    });
    var lancamentos = [];
    Object.keys(porComp).sort().forEach(function (comp) {
      var arquivos = porComp[comp], retifs = arquivos.filter(function (f) { return f.versao.retificadora; });
      var elegiveis = retifs.length ? retifs : arquivos;
      if (elegiveis.length !== 1) {
        avisos.push(comp + ': mais de uma declaração distinta (' + elegiveis.map(function (f) { return f.nome; }).join(', ') + '); R12 não consolidado.');
        return;
      }
      var doc = elegiveis[0], linhas = doc.texto.split(/\r?\n/);
      linhas.forEach(function (l, i) {
        if (!l.startsWith('R12')) return;
        var r = linhaR12(l, doc.nome, comp);
        if (!r) return;
        if (r.erro) avisos.push(doc.nome + ', linha ' + (i + 1) + ': ' + r.erro);
        else lancamentos.push(r);
      });
    });
    return { lancamentos: lancamentos, avisos: avisos, tiposRegistro: tiposRegistro };
  }

  var api = { consolidar: consolidar, versao: versao };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MotorDctfLegada = api;
})(this);
