// The windup is a promise, not an inevitable hit. A lost LOS or a closed
// peek cancels it; the caller must supply live eligibility every simulation tick.
export function createAttackCue(){return {active:false,elapsed:0};}
export function cancelAttackCue(cue){cue.active=false;cue.elapsed=0;}
export function advanceAttackCue(cue,dt,eligible,duration){
  if(!eligible){cancelAttackCue(cue);return "idle";}
  if(!cue.active){cue.active=true;cue.elapsed=0;return "windup";}
  cue.elapsed+=dt;
  if(cue.elapsed<duration)return "windup";
  cancelAttackCue(cue);return "fire";
}
const REACTIONS=Object.freeze({
  head:{push:.19,drop:.04},torso:{push:.25,drop:.07},low:{push:.12,drop:.19},
});
export function hitReaction(height,top,dx,dz){
  const fraction=Math.max(0,Math.min(1,height/Math.max(.01,top)));
  let kind="torso";
  if(fraction>.78)kind="head";
  else if(fraction<.38)kind="low";
  const {push,drop}=REACTIONS[kind],length=Math.hypot(dx,dz)||1;
  return {kind,x:dx/length*push,z:dz/length*push,drop};
}
// Short nonlinear impulse and settle for cosmetic viewmodel translation;
// the actual ballistic recoil remains unchanged.
export function weaponImpulse(age){
  if(age<0||age>=.32)return 0;
  if(age<.035)return age/.035;
  const t=(age-.035)/.285;
  return (1-t)*(1-t);
}
// Single translated pose shared by mesh, collider, shadow and attached decals.
export function actorPose(x,z,crouch,reaction,strength,walkable){
  const dx=reaction.x*strength,dz=reaction.z*strength;
  const canShift=strength<=0||walkable(x+dx,z+dz);
  return {x:canShift?x+dx:x,z:canShift?z+dz:z,
    drop:crouch*.42+reaction.drop*strength};
}
export const EMPTY_REACTION=Object.freeze({kind:"none",x:0,z:0,drop:0});

// A slow, predictable breathing cycle with exertion-dependent amplitude.
// Radians: the actual ray and reticle use the offset, not just the viewmodel.
export function breathingSway(phase,exertion=0,injury=0){
  const amplitude=1+1.5*Math.max(0,Math.min(1,exertion))+.55*Math.max(0,Math.min(1,injury));
  return {yaw:Math.sin(phase*.5)*.0065*amplitude,pitch:Math.sin(phase)*.012*amplitude};
}
