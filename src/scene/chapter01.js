// Original story for the first vertical slice. Stable target IDs map to authored
// geometry; no combat behavior or UI lives in content.
export const CHAPTER=Object.freeze({
  id:"hotel_last_call", title:"I — La última llamada", endLabel:"FIN DEL CAPÍTULO I · ENTER PARA VOLVER", checkpoint:"entrance",
  objective:"Encuentra al hombre del sombrero.",
  zones:[{id:"reception",minX:-5.4,maxX:5.4,minZ:4.5,maxZ:13}],
  objects:[
    {id:"ledger",x:4.65,y:1.08,z:10.3,reach:1.5,label:"LEER REGISTRO",hideIf:"read_ledger"},
    {id:"exit",x:-3.6,y:1.5,z:58.2,reach:2,label:"SALIR DEL HOTEL",requires:"duel_resolved"},
  ],
  beats:{
    arrival:{speaker:"",text:"I — LA ÚLTIMA LLAMADA",duration:2.4},
    intro:{speaker:"VOZ INTERIOR",text:"Me citaron en el hotel a medianoche. Nadie dejó un nombre. Solo el número de una habitación.",duration:7},
    corridor:{speaker:"VOZ INTERIOR",text:"El hombre del sombrero esperaba al fondo. Él sabía quién me había citado.",duration:5},
    ledger:{speaker:"REGISTRO · HABITACIÓN 6",text:"Entrada: 23:41. Nombre: tachado. Salida: en blanco.",duration:5},
    duel:{speaker:"VOZ INTERIOR",text:"El Traje cayó. Me había quedado sin respuestas. Ahora tenía que salir.",duration:6},
    end:{speaker:"VOZ INTERIOR",text:"Afuera seguía lloviendo. La deuda no terminaba aquí.",duration:5},
  },
  triggers:[
    {id:"arrival",on:"entered",target:"hotel",actions:[{type:"beat",id:"arrival"},{type:"beat",id:"intro"}]},
    {id:"reception",on:"zone_entered",target:"reception",actions:[
      {type:"beat",id:"corridor"}
    ]},
    {id:"ledger",on:"interacted",target:"ledger",actions:[
      {type:"flag",id:"read_ledger"},{type:"beat",id:"ledger"}
    ]},
    {id:"duel",on:"actor_defeated",target:"el_traje",actions:[
      {type:"flag",id:"duel_resolved"},{type:"objective",text:"Sal por el fondo del hotel."},{type:"beat",id:"duel"}
    ]},
    {id:"exit",on:"interacted",target:"exit",requires:["duel_resolved"],actions:[
      {type:"beat",id:"end",replace:true},{type:"objective",text:""},{type:"complete"}
    ]},
  ],
});
