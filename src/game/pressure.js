// Combat intent depends on confirmed observations, not hidden player state.
// The caller provides collision/LOS queries and routes to candidates.
export const PRESSURE=Object.freeze({
  range:11, pursuitRange:4.2, arrival:1.1, recovery:.52, burst:2,
  replan:.85, approachSpeed:4.15, rushSpeed:5.2, patrolSpeed:3.15,
});
export function hitChance(exposure,distance,punishing){
  const light=Math.max(0,Math.min(1,exposure));
  const close=Math.max(0,1-distance/17);
  // Darkness helps at range, but a pursuer at arm's length is still dangerous.
  return Math.min(.94,(.36+.44*light+.29*close)+(punishing?.12:0));
}
export function combatIntent({contact,hasLast,distance,reloadingEvidence,ammo}){
  if(ammo<=0)return "reload";
  if(contact&&distance<=(reloadingEvidence?PRESSURE.pursuitRange:PRESSURE.range))return "aim";
  if(hasLast)return "hunt";
  return "patrol";
}
// Find a firing/search position around the *remembered* location. Prefer
// a clear line to the memory, approaching from either side of an obstruction.
export function pursuitCandidates(x,z,targetX,targetZ,rushing,walkable,visible){
  const radius=rushing?3.2:7;
  const start=Math.atan2(x-targetX,z-targetZ);
  const out=[];
  for(const offset of [0,.65,-.65,1.3,-1.3,2.1,-2.1,Math.PI]){
    for(const r of [radius,radius*.55]){
      const px=targetX+Math.sin(start+offset)*r,pz=targetZ+Math.cos(start+offset)*r;
      if(!walkable(px,pz)||Math.hypot(px-x,pz-z)<.65)continue;
      const los=visible(px,pz,targetX,targetZ);
      out.push({x:px,z:pz,score:(los?5:0)-Math.hypot(px-x,pz-z)*.17-Math.abs(r-radius)*.25});
    }
  }
  if(walkable(targetX,targetZ)&&Math.hypot(x-targetX,z-targetZ)>.65)
    out.push({x:targetX,z:targetZ,score:-5});
  return out.sort((a,b)=>b.score-a.score);
}
