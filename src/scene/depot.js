// The depot has two ways around the central storage island, exposed loading
// bays and short, staggered sight lines. All collision boxes also cast shadows.
export const DEPOT=Object.freeze({halfWidth:8.5,length:38,height:5.2});
export const DEPOT_LIGHTS=[
  [-5,3.4,4.0,11], [5.2,3.6,11.0,13], [-5.3,3.5,20.5,13],
  [4.8,3.6,29,14], [0,3.1,36,12],
];
export const DEPOT_SWITCHES=[
  {id:"west_lamp",lightIndex:2,x:-8.26,y:1.35,z:17,reach:1.8},
  {id:"east_lamp",lightIndex:1,x:8.26,y:1.35,z:12,reach:1.8},
];
export const DEPOT_BOXES=[
  // Central stacks, open north/south ends and a transverse gap.
  [-2.3,0,6.5,2.3,3.45,14.0,2],
  [-2.3,0,18.5,2.3,3.4,26.0,2],
  // Opposite walls form two small loading pockets with more than one approach.
  [-8.5,0,12.5,-6.1,2.75,13.2,1],
  [6.1,0,24.8,8.5,2.75,25.5,1],
  [-7.9,0,6.3,-6.6,1.08,8.5,8],
  [6.6,0,27.2,7.9,1.08,29.6,8],
  [-6.8,0,29.5,-4.5,1.15,31.6,2],
  [4.8,0,15.8,6.1,1.2,17.5,2],
  [-5.2,0,18,-3.75,2.1,19.3,2],
  [3.2,0,32,4.8,2.2,33.3,2],
  [-7.8,0,1.9,-6.4,1.05,3.8,8],
];
export const DEPOT_COVER=[[-5,20],[4.5,17],[-5.1,30.6],[4,32.6],[0,10],[0,22]];
export const DEPOT_SHADOWS=DEPOT_BOXES.map(([x0,y0,z0,x1,y1,z1])=>[
  (x0+x1)/2,(y0+y1)/2,(z0+z1)/2,(x1-x0)/2,(y1-y0)/2,(z1-z0)/2,
]);
export const CHAPTER02=Object.freeze({
  id:"depot_manifest",title:"II — El depósito",endLabel:"ENTER · VOLVER AL HOTEL",checkpoint:"loading_bay",
  objective:"Recupera las dos hojas del registro en los mostradores de carga. (0/2)",
  zones:[],
  objects:[
    {id:"ammo",x:-7.08,y:1.12,z:2.85,reach:1.65,label:"RECOGER 6 CARTUCHOS",hideIf:"ammo_taken"},
    {id:"west",x:-7.24,y:1.13,z:7.4,reach:1.65,label:"HOJA OESTE",hideIf:"west"},
    {id:"east",x:7.22,y:1.13,z:28.3,reach:1.65,label:"HOJA ESTE",hideIf:"east"},
    {id:"exit",x:0,y:1.45,z:36.5,reach:1.75,label:"ABRIR PORTÓN",requires:["west","east"],hold:1.6},
  ],
  beats:{
    arrival:{speaker:"",text:"II — EL DEPÓSITO",duration:2.4},
    intro:{speaker:"VOZ INTERIOR",text:"Dos hojas. Las necesitaba antes de que cerraran el depósito.",duration:4},
    west:{speaker:"REGISTRO",text:"Primera hoja del registro de carga.",duration:2.5},
    east:{speaker:"REGISTRO",text:"Segunda hoja del registro de carga.",duration:2.5},
    end:{speaker:"VOZ INTERIOR",text:"Salí sin saber lo que me esperaba al otro lado.",duration:3},
  },
  triggers:[
    {id:"arrival",on:"entered",target:"depot",actions:[{type:"beat",id:"arrival"},{type:"beat",id:"intro"}]},
    {id:"ammo",on:"interacted",target:"ammo",actions:[{type:"flag",id:"ammo_taken"}]},
    {id:"west",on:"interacted",target:"west",actions:[{type:"flag",id:"west"},{type:"beat",id:"west",replace:true}]},
    {id:"east",on:"interacted",target:"east",actions:[{type:"flag",id:"east"},{type:"beat",id:"east",replace:true}]},
    {id:"exit",on:"interacted",target:"exit",requires:["west","east"],actions:[{type:"objective",text:""},{type:"beat",id:"end",replace:true},{type:"complete"}]},
  ],
});
export function depotObjective(flags){
  const recovered=Number(!!flags.west)+Number(!!flags.east);
  return recovered===2?"Abre el portón del fondo.":`Recupera las dos hojas del registro. (${recovered}/2)`;
}
