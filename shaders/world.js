import { ART } from "../src/config/constants.js";
import { LEVELS } from "../src/scene/levels.js";
import { MAX_WOUNDS } from "../src/game/surface.js";
const shadows=boxes=>boxes.map(b=>`  d=min(d,sdBox(p,vec3<f32>(${b.slice(0,3).map(v=>v.toFixed(5)).join(",")}),vec3<f32>(${b.slice(3).map(v=>v.toFixed(5)).join(",")})));`).join("\n");
const lights=rig=>`array<vec4<f32>,${rig.length}>(${rig.map(l=>`vec4<f32>(${l.map(v=>v.toFixed(4)).join(",")})`).join(",")})`;

export const worldWGSL=`
struct Scene{
  viewProj:mat4x4<f32>, lightVP:mat4x4<f32>, lightDir:vec4<f32>,
  camPos:vec4<f32>, params:vec4<f32>, traje:vec4<f32>, level:vec4<f32>
};
@group(0) @binding(0) var<uniform> S:Scene;
@group(0) @binding(1) var shadowMap:texture_depth_2d;
@group(0) @binding(2) var shadowSmp:sampler_comparison;
struct Wounds{header:vec4<f32>,spots:array<vec4<f32>,${MAX_WOUNDS*2}>};
@group(0) @binding(3) var<uniform> wounds:Wounds;
struct VsOut{
  @builtin(position) pos:vec4<f32>, @location(0) wpos:vec3<f32>,
  @location(1) nrm:vec3<f32>, @location(2) mat:f32,
  @location(3) restPos:vec3<f32>, @location(4) restNormal:vec3<f32>, @location(5) actor:f32
};
@vertex fn vs(@location(0) p:vec3<f32>, @location(1) n:vec3<f32>, @location(2) m:f32)->VsOut{
  var o:VsOut; o.pos=S.viewProj*vec4<f32>(p,1.0);o.wpos=p;o.nrm=n;o.mat=m;o.restPos=p;o.restNormal=n;o.actor=0.0;return o;
}
@vertex fn vsActor(@location(0) p:vec3<f32>, @location(1) n:vec3<f32>, @location(2) m:f32,
    @location(3) rp:vec3<f32>,@location(4) rn:vec3<f32>)->VsOut{
  var o:VsOut;o.pos=S.viewProj*vec4<f32>(p,1.0);o.wpos=p;o.nrm=n;o.mat=m;
  o.restPos=rp;o.restNormal=rn;o.actor=1.0;return o;
}
fn hash(p:vec2<f32>)->f32{return fract(sin(dot(p,vec2<f32>(127.1,311.7)))*43758.5453);}
fn noise(p:vec2<f32>)->f32{
  let k=floor(p);let f=fract(p);let u=f*f*(3.0-2.0*f);
  return mix(mix(hash(k),hash(k+vec2<f32>(1.0,0.0)),u.x),
    mix(hash(k+vec2<f32>(0.0,1.0)),hash(k+vec2<f32>(1.0,1.0)),u.x),u.y);
}
fn sdBox(p:vec3<f32>,c:vec3<f32>,h:vec3<f32>)->f32{
  let q=abs(p-c)-h;return length(max(q,vec3<f32>(0.0)))+min(max(q.x,max(q.y,q.z)),0.0);
}
fn mapScene(p:vec3<f32>,includeActor:bool)->f32{
  var d=1e9;
  if(S.level.x<.5){
${shadows(LEVELS[0].shadows)}
  }else{
${shadows(LEVELS[1].shadows)}
  }
  if(includeActor && S.traje.w>.5){
    let h=S.traje.z*.5;d=min(d,sdBox(p,vec3<f32>(S.traje.x,h,S.traje.y),vec3<f32>(.34,h,.34)));
  }
  return d;
}
fn keyShadow(ro:vec3<f32>,rd:vec3<f32>,maxT:f32,includeActor:bool)->f32{
  var vis=1.0;var t=${ART.SHADOW_BIAS.toFixed(3)};let lim=min(maxT,${ART.SHADOW_MAXDIST.toFixed(2)});
  for(var i=0;i<${ART.SHADOW_STEPS};i=i+1){
    if(t>=lim){break;}
    let h=mapScene(ro+rd*t,includeActor);
    if(h<${ART.SHADOW_EPS.toFixed(3)}){return 0.0;}
    vis=min(vis,${ART.SHADOW_K.toFixed(2)}*h/t);t=t+clamp(h,.06,1.2);
  }
  return clamp(vis,0.0,1.0);
}
const LIGHTS0=${lights(LEVELS[0].lights)};
const LIGHTS1=${lights(LEVELS[1].lights)};
fn circuitOn(index:u32)->bool{
  return (u32(S.params.w)&(1u<<index))!=0u;
}
fn rig(wp:vec3<f32>,N:vec3<f32>,V:vec3<f32>,incActor:bool)->vec3<f32>{
  var diffuse=0.0;var reach=0.0;var spec=0.0;
  for(var i=0;i<${ART.LIGHTS.length};i=i+1){
    if(!circuitOn(u32(i))){continue;}
    let l=select(LIGHTS0[i],LIGHTS1[i],S.level.x>.5);let delta=l.xyz-wp;let dist=length(delta);
    if(dist>=l.w){continue;}
    let u=dist/l.w;let L=delta/max(dist,1e-4);
    let fall=(1.0-smoothstep(l.w*(1.0-${ART.LIGHT_RANGE_SOFT.toFixed(3)}),l.w,dist))/(1.0+2.2*u*u);
    let nd=max(dot(N,L),0.0);
    // Offset along the visible surface normal; do not self-shadow a face.
    let vis=keyShadow(wp+N*.075,L,dist,incActor)*fall;
    reach=max(reach,vis);diffuse=max(diffuse,nd*vis);
    let sum=L+V;
    let H=sum/max(length(sum),.001);
    spec=max(spec,pow(max(dot(N,H),0.0),24.0)*vis*nd);
  }
  return vec3<f32>(diffuse,reach,spec);
}
@fragment fn fs(i:VsOut)->@location(0) vec4<f32>{
  let p=i.wpos;let N=normalize(i.nrm);let V=normalize(S.camPos.xyz-p);let m=i.mat;
  if(m>19.5){let shade=select(.045,.97,circuitOn(u32(round(m-20.0))));return vec4<f32>(vec3<f32>(shade),1.0);}
  if((m>5.5 && m<6.5)||(m>6.5 && m<7.5)){return vec4<f32>(.97,.97,.97,1.0);}
  let figure=i.actor>.5;
  let light=rig(p,N,V,!figure);
  let wallUV=vec2<f32>(select(p.x,p.z,abs(N.x)>.5),p.y);
  var albedo=.58;var gloss=.07;
  if(m<.5){
    // Dark stone tile; material marks are world-space and stable in motion.
    let tile=fract(p.xz*.86);
    let seam=smoothstep(.018,.038,min(min(tile.x,1.0-tile.x),min(tile.y,1.0-tile.y)));
    albedo=(.38+.16*noise(p.xz*2.0))*mix(.55,1.0,seam);gloss=.52;
  } else if(m<1.5){
    let wear=noise(wallUV*2.6);
    let peel=smoothstep(.57,.80,noise(wallUV*.85)*.75+wear*.25);
    albedo=mix(.56+wear*.17,.38,peel);
    albedo=albedo*(.92+.08*noise(wallUV*7.0));gloss=.04;
  } else if(m<2.5){
    let plank=fract(p.y*4.0);albedo=(.28+.14*noise(wallUV*vec2<f32>(1.0,8.0)))*mix(.61,1.0,smoothstep(.02,.055,plank));
    gloss=.07;
  } else if(m<3.5){
    albedo=.42+.08*noise(wallUV*2.0);gloss=.08;
  } else if(figure){
    // Woven wool, leather, skin and real tailoring rather than painted lapels.
    let fabric=noise(i.restPos.xy*vec2<f32>(80.0,115.0));
    albedo=.19+fabric*.04;
    gloss=.045;
    if(m>4.5&&m<5.5){albedo=.115+fabric*.026;}
    if(m>9.5&&m<10.5){albedo=.69;}
    if(m>10.5&&m<11.5){albedo=.43+fabric*.06;gloss=.10;}
    if(m>11.5&&m<12.5){albedo=.27+fabric*.035;}
    if(m>12.5&&m<14.0){albedo=.13;gloss=.29;}
    if(m>13.5&&m<14.5){albedo=.26;gloss=.55;}
  } else if(m<8.5){
    albedo=.22+.14*noise(wallUV*vec2<f32>(2.0,10.0));gloss=.12;
  } else {
    albedo=.23+.08*noise(wallUV*5.0);gloss=.49;
  }
  let flash=S.camPos.w*max(0.0,1.0-distance(p,S.camPos.xyz)/6.0)*.48
            +S.params.z*max(0.0,1.0-distance(p,vec3<f32>(S.traje.x,1.7,S.traje.y))/5.5)*.35;
  let rim=pow(1.0-max(dot(N,V),0.0),${ART.RIM_POWER.toFixed(2)});
  // Real attenuation on every face; a small floor retains navigational geometry.
  var c=.018+albedo*(${ART.AMBIENT.toFixed(3)}+1.75*light.x+.22*light.y+flash)
          +gloss*light.z;
  if(figure){
    c=c+rim*light.y*${ART.RIM_STRENGTH.toFixed(3)};
  }
  c=clamp(c,.018,.965);
  var stain=0.0;
  if(figure&&m<14.0){
    for(var j=0u;j<min(u32(wounds.header.x),${MAX_WOUNDS}u);j=j+1u){
      let spot=wounds.spots[j*2u];let orientation=wounds.spots[j*2u+1u];
      let n=normalize(orientation.xyz);let delta=i.restPos-spot.xyz;
      let plane=dot(delta,n);let radius=spot.w;
      if(abs(plane)>radius*.6||dot(normalize(i.restNormal),n)<-.28){continue;}
      let tangent=normalize(cross(select(vec3<f32>(0.,1.,0.),vec3<f32>(1.,0.,0.),abs(n.y)>.9),n));
      let uv=vec2<f32>(dot(delta,tangent),dot(delta,cross(n,tangent)))/radius;
      let r=length(uv);let a=atan2(uv.y,uv.x)+orientation.w*6.28;
      let edge=.45+.19*sin(a*7.0)+.09*cos(a*13.0);
      let core=1.0-smoothstep(edge-.025,edge+.025,r);
      let spokes=(1.0-smoothstep(.07,.19,abs(sin(a*6.0))))*(1.0-smoothstep(.58,.98,r));
      let q=uv*5.0;let cell=floor(q);let dots=select(0.0,1.0-smoothstep(.12,.26,length(fract(q)-.5)),hash(cell+orientation.w*21.0)>.76&&r<1.1);
      stain=max(stain,max(core,max(spokes,dots))*(1.0-smoothstep(radius*.28,radius*.60,abs(plane))));
    }
  }
  let blood=vec3<f32>(.30+.40*light.y,.018,.014);
  return vec4<f32>(mix(vec3<f32>(c),blood,stain*.97),0.0);
}
`;
