'use strict';
const crypto=require('node:crypto');
// Preparação para futura integração; NÃO valida assinatura digital ou procuração na fonte.
function manifestHash(artifacts){
 if(!Array.isArray(artifacts)||!artifacts.length)throw new Error('SEM_ARTEFATOS');
 const rows=artifacts.map(a=>{
  if(!a||!/^\d{14}$/.test(a.cnpj)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(a.competencia)||!(/^[a-f0-9]{64}$/).test(a.shaRetificada)||!a.tipo)throw new Error('ARTEFATO_INVALIDO');
  return JSON.stringify([a.cnpj,a.competencia,a.tipo,a.shaRetificada]);
 }).sort();
 if(new Set(rows).size!==rows.length)throw new Error('ARTEFATO_DUPLICADO');
 return crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}
function requireOfficialAdapter(){throw new Error('TRANSMISSAO_AUTOMATICA_NAO_HOMOLOGADA');}
module.exports={manifestHash,requireOfficialAdapter};
