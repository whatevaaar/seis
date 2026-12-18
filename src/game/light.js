// Shared CPU light evaluation. The WGSL generates its proxy arrays from the same
// level data and mirrors this attenuation / bounded sphere-march.
import { ART } from "../config/constants.js";
import { SHADOW_BOXES } from "../scene/hotel.js";

export function sdBox(px,py,pz,cx,cy,cz,hx,hy,hz){
  const qx=Math.abs(px-cx)-hx,qy=Math.abs(py-cy)-hy,qz=Math.abs(pz-cz)-hz;
  return Math.hypot(Math.max(qx,0),Math.max(qy,0),Math.max(qz,0))+
    Math.min(Math.max(qx,qy,qz),0);
}
export function lightFalloff(dist,range){
  if(dist>=range) return 0;
  const t=Math.max(0,Math.min(1,(dist-range*(1-ART.LIGHT_RANGE_SOFT))/(range*ART.LIGHT_RANGE_SOFT)));
  const u=dist/range;
  return (1-t*t*(3-2*t))/(1+2.2*u*u);
}
function sceneDistance(x,y,z,actor,boxes){
  let d=1e9;
  for(const b of boxes) d=Math.min(d,sdBox(x,y,z,...b));
  if(actor) d=Math.min(d,sdBox(x,y,z,...actor));
  return d;
}
export function traceLight(x,y,z,dx,dy,dz,distance,actor=null,boxes=SHADOW_BOXES){
  let vis=1,t=ART.SHADOW_BIAS;
  const lim=Math.min(distance,ART.SHADOW_MAXDIST);
  for(let i=0;i<ART.SHADOW_STEPS && t<lim;i++){
    const h=sceneDistance(x+dx*t,y+dy*t,z+dz*t,actor,boxes);
    if(h<ART.SHADOW_EPS) return 0;
    vis=Math.min(vis,ART.SHADOW_K*h/t);
    t+=Math.min(Math.max(h,0.06),1.2);
  }
  return Math.max(0,Math.min(1,vis));
}
// Optional out = [dx,dy,dz,reach] of strongest source for the viewmodel.
// Actor is omitted when evaluating the actor itself (no self-occlusion).
export function sampleLight(x,y,z,actor=null,out=null,lights=ART.LIGHTS,boxes=SHADOW_BOXES){
  let best=0;
  if(out){out[0]=0;out[1]=1;out[2]=0;out[3]=0;}
  for(const l of lights){
    const dx=l[0]-x,dy=l[1]-y,dz=l[2]-z;
    const dist=Math.hypot(dx,dy,dz), fall=lightFalloff(dist,l[3]);
    if(fall<=best) continue;
    const inv=1/Math.max(dist,1e-4);
    const reach=traceLight(x,y,z,dx*inv,dy*inv,dz*inv,dist,actor,boxes)*fall;
    if(reach>best){
      best=reach;
      if(out){out[0]=dx*inv;out[1]=dy*inv;out[2]=dz*inv;out[3]=best;}
    }
  }
  return best;
}

// Runtime lights share the authored data. Off is represented by zero reach,
// never by changing the color post-process or by maintaining a separate AI rig.
export function createLightRig(lights=ART.LIGHTS){return lights.map(light=>light.slice());}
export function setLightEnabled(rig,index,enabled,authored=ART.LIGHTS){
  if(!rig[index]||!authored[index])return false;
  rig[index][3]=enabled?authored[index][3]:0;
  return true;
}
export function isLightEnabled(rig,index){return (rig[index]?.[3]??0)>0;}

// Encoded as a small exact integer in a float uniform; WGSL uses the same bit
// positions as the CPU rig. Off lamps have zero radius in sampleLight().
export function enabledLightMask(rig){
  return rig.reduce((mask,light,index)=>mask+(light[3]>0?2**index:0),0);
}
