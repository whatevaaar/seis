// Original, authored short mission. Progress persists within the attempt; the
// second encounter and ammunition pickup are effects consumed by the runtime.
export const CHAPTER=Object.freeze({
  id:"hotel_last_call", title:"I — La última llamada", endLabel:"ENTER · VOLVER A INTENTAR", checkpoint:"entrance",
  objective:"Atraviesa recepción. Encuentra al hombre del sombrero.",
  zones:[{id:"reception",minX:-5.4,maxX:5.4,minZ:4.5,maxZ:13}],
  objects:[
    {id:"ledger",x:4.65,y:1.08,z:10.3,reach:1.5,label:"LEER REGISTRO",hideIf:"read_ledger"},
    {id:"ammo",x:-4.6,y:1.2,z:17.05,reach:1.6,label:"RECOGER 6 CARTUCHOS",hideIf:"ammo_taken"},
    {id:"case",x:4.5,y:1.12,z:41.85,reach:1.6,label:"RECOGER EXPEDIENTE",requires:"duel_resolved",hideIf:"evidence"},
    {id:"exit",x:-3.6,y:1.5,z:58.2,reach:1.85,label:"ABRIR LA SALIDA",requires:"evidence",hold:1.25},
  ],
  beats:{
    arrival:{speaker:"",text:"I — LA ÚLTIMA LLAMADA",duration:2.4},
    intro:{speaker:"VOZ INTERIOR",text:"La llamada decía que buscara el expediente de la habitación seis. Vine con doce balas.",duration:5},
    corridor:{speaker:"VOZ INTERIOR",text:"Hay alguien aquí. Ya viene.",duration:3},
    ledger:{speaker:"REGISTRO · HABITACIÓN 6",text:"23:41. Archivo retenido en el mostrador de servicio, al fondo.",duration:4},
    duel:{speaker:"VOZ INTERIOR",text:"El primer hombre cayó. El expediente debe estar aquí cerca.",duration:4},
    evidence:{speaker:"VOZ INTERIOR",text:"Mi nombre estaba en la lista. Sonó la alarma del mostrador.",duration:4},
    hunter:{speaker:"VOZ INTERIOR",text:"Otro hombre. Ya no necesito quedarme. Necesito salir.",duration:4},
    end:{speaker:"VOZ INTERIOR",text:"Afuera seguía lloviendo. Ahora sabía quién me quería muerto.",duration:5},
  },
  triggers:[
    {id:"arrival",on:"entered",target:"hotel",actions:[{type:"beat",id:"arrival"},{type:"beat",id:"intro"}]},
    {id:"reception",on:"zone_entered",target:"reception",actions:[{type:"beat",id:"corridor"}]},
    {id:"ledger",on:"interacted",target:"ledger",actions:[{type:"flag",id:"read_ledger"},{type:"beat",id:"ledger"}]},
    {id:"ammo",on:"interacted",target:"ammo",actions:[{type:"flag",id:"ammo_taken"}]},
    {id:"duel",on:"actor_defeated",target:"el_traje",actions:[
      {type:"flag",id:"duel_resolved"},{type:"objective",text:"Busca el expediente en el mostrador del fondo, a la derecha."},{type:"beat",id:"duel",replace:true}
    ]},
    {id:"evidence",on:"interacted",target:"case",requires:["duel_resolved"],actions:[
      {type:"flag",id:"evidence"},{type:"objective",text:"Escapa por la puerta al fondo, a la izquierda. No tienes que matar al otro hombre."},{type:"beat",id:"evidence",replace:true},{type:"beat",id:"hunter"}
    ]},
    {id:"hunter",on:"actor_defeated",target:"hunter",requires:["evidence"],actions:[
      {type:"flag",id:"hunter_resolved"},{type:"objective",text:"Abre la salida al fondo, a la izquierda."}
    ]},
    {id:"exit",on:"interacted",target:"exit",requires:["evidence"],actions:[
      {type:"beat",id:"end",replace:true},{type:"objective",text:""},{type:"complete"}
    ]},
  ],
});
