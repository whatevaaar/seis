// Original procedural figure, with continuous curved cross-sections, layered
// clothing and five articulated parts. Coordinates are relative to the feet.
export const BONES=Object.freeze({body:0,leftLeg:1,rightLeg:2,leftArm:3,rightArm:4});
export const PIVOTS=[[0,0,0],[-.145,.92,0],[.145,.92,0],[-.31,1.52,.015],[.31,1.52,.015]];
export const ACTOR_TOP=2.19;
export function buildTrajeModel(){
  const vertices=[],bones=[];
  let bone=0;
  function triangle(a,b,c,mat,smooth){
    const u=b.map((v,i)=>v-a[i]),v=c.map((w,i)=>w-a[i]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const l=Math.hypot(...n)||1;
    for(const [i,point] of [a,b,c].entries()){vertices.push(...point,...(smooth?smooth[i]:n.map(q=>q/l)),mat);bones.push(bone);}
  }
  function quad(a,b,c,d,mat){triangle(a,b,c,mat);triangle(a,c,d,mat);}
  // Elliptical / rounded-square loft; no stacked cuboids or disconnected slabs.
  function loft(rings,mat,n=14,power=1){
    const point=(r,i)=>{
      const angle=2*Math.PI*i/n,cos=Math.cos(angle),sin=Math.sin(angle);
      const [x,y,z,rx,rz,dip=0]=r;
      return [x+Math.sign(cos)*Math.abs(cos)**power*rx,y+dip*Math.cos(2*angle),z+Math.sign(sin)*Math.abs(sin)**power*rz];
    };
    const ringPoints=rings.map(r=>Array.from({length:n},(_,i)=>point(r,i)));
    const normal=(k,i)=>{
      const lower=ringPoints[Math.max(0,k-1)][i],upper=ringPoints[Math.min(rings.length-1,k+1)][i];
      const left=ringPoints[k][(i+n-1)%n],right=ringPoints[k][(i+1)%n];
      const a=upper.map((v,j)=>v-lower[j]),b=right.map((v,j)=>v-left[j]);
      const c=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
      const len=Math.hypot(...c)||1;return c.map(v=>v/len);
    };
    const normals=rings.map((_,k)=>Array.from({length:n},(_,i)=>normal(k,i)));
    for(let k=0;k<rings.length-1;k++)for(let i=0;i<n;i++){
      const j=(i+1)%n,a=ringPoints[k][i],b=ringPoints[k+1][i],c=ringPoints[k+1][j],d=ringPoints[k][j];
      const na=normals[k][i],nb=normals[k+1][i],nc=normals[k+1][j],nd=normals[k][j];
      triangle(a,b,c,mat,[na,nb,nc]);triangle(a,c,d,mat,[na,nc,nd]);
    }
    for(let i=0;i<n;i++){
      const low=rings[0],high=rings.at(-1);
      triangle([low[0],low[1],low[2]],point(low,i),point(low,i+1),mat);
      triangle([high[0],high[1],high[2]],point(high,i+1),point(high,i),mat);
    }
  }
  for(const [x,b] of [[-.145,1],[.145,2]]){
    bone=b;
    // Bent-toe leather shoes and continuous trouser silhouette.
    loft([[x,.025,-.055,.107,.194],[x,.095,-.055,.112,.198],[x,.155,.007,.083,.112]],13,12,.72);
    loft([[x,.12,.01,.079,.10],[x,.34,.005,.087,.107],[x,.52,-.018,.097,.113],[x,.71,.012,.106,.126],[x,.96,0,.116,.137]],4,12,.78);
  }
  bone=0;
  // Long tailored coat: weighted hem, waist, ribcage and curved shoulders.
  loft([[0,.57,.015,.36,.202],[0,.72,.005,.335,.215],[0,.92,.015,.278,.181],
    [0,1.13,.006,.222,.153],[0,1.31,.006,.248,.164],[0,1.48,.015,.312,.191],
    [0,1.59,.025,.29,.164],[0,1.67,.025,.153,.118]],4,18,.68);
  // Shirt, folded lapels and tie are actual front surfaces above the cloth.
  triangle([-.118,1.62,-.139],[.115,1.62,-.139],[0,1.26,-.17],10);
  triangle([-.163,1.61,-.15],[-.038,1.54,-.195],[-.105,1.20,-.164],12);
  triangle([.163,1.61,-.15],[.105,1.20,-.164],[.038,1.54,-.195],12);
  quad([-.025,1.52,-.192],[.025,1.52,-.192],[.018,1.27,-.176],[-.018,1.27,-.176],5);
  // Button line and inset pocket welts interrupt the coat with textile detail.
  for(const [y,z] of [[.96,-.171],[1.1,-.158],[1.23,-.157]]){
    loft([[.022,y-.014,z,.016,.012],[.022,y+.012,z,.017,.012]],5,8);
  }
  for(const side of [-1,1]){
    const x=side*.16;quad([x-.058,.96,-.143],[x+.058,.96,-.143],
      [x+.058,.99,-.148],[x-.058,.99,-.148],12);
  }
  // Neck; jaw, cheekbones, nose and recessed eyes, no block head or LEDs.
  loft([[0,1.63,.008,.078,.071],[0,1.77,.004,.082,.078]],11,12);
  loft([[0,1.72,-.008,.077,.083],[0,1.79,-.005,.113,.103],[0,1.88,.003,.124,.114],
    [0,1.96,.005,.119,.109],[0,2.01,.008,.092,.09]],11,16);
  loft([[0,1.825,-.114,.024,.025],[0,1.86,-.13,.025,.039],[0,1.924,-.105,.016,.014]],11,8);
  // Fine cast-shadow bands beneath brim (only on front).
  for(const x of [-.052,.052])quad([x-.025,1.914,-.107],[x+.025,1.914,-.107],[x+.022,1.903,-.114],[x-.022,1.903,-.114],5);
  // Hat band, oval snapped brim with curved front/back and pinched crown.
  loft([[0,1.956,.015,.239,.262,-.026],[0,1.975,.015,.247,.27,-.026],
    [0,2.003,.015,.144,.145]],5,24);
  loft([[0,1.98,.017,.149,.146],[0,2.025,.017,.150,.146]],12,18);
  loft([[0,2.025,.017,.149,.146],[0,2.11,.025,.141,.136],
    [0,2.18,.024,.115,.109],[0,2.19,.024,.064,.085]],5,18);
  for(const [x,b] of [[-.31,3],[.31,4]]){
    bone=b;
    loft([[x,.995,-.015,.064,.073],[x,1.10,-.008,.071,.079],[x,1.24,.015,.078,.087],
      [x,1.39,.018,.092,.103],[x,1.52,.015,.109,.113],[x*.9,1.59,.015,.092,.10]],4,12,.78);
    loft([[x,.91,-.024,.043,.053],[x,.955,-.024,.061,.068],[x,1.025,-.018,.063,.068]],11,12);
  }
  // Revolver oriented downward in the right hand. Right-arm rotation raises it.
  bone=4;
  loft([[.31,.76,-.024,.034,.037],[.31,.905,-.024,.034,.037],[.31,.94,-.024,.043,.051]],14,10);
  loft([[.31,.895,.011,.062,.066],[.31,.965,.011,.062,.066]],14,10);
  return {vertices:new Float32Array(vertices),bones:new Int8Array(bones)};
}
