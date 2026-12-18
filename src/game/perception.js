import { T } from "../config/constants.js";

export const SOUND_RANGE=Object.freeze({shot:55,alarm:36,reload:9,step:6,sprint:12,dry:5});
export function createPerception(){
  return {confidence:0,contact:false,hasLast:false,lastX:0,lastY:1.4,lastZ:0,
    age:Infinity,reloadMemory:0};
}
export function resetPerception(state){Object.assign(state,createPerception());}
function remember(state,x,y,z){
  state.hasLast=true;state.lastX=x;state.lastY=y;state.lastZ=z;state.age=0;
}
// Only observations supplied by the caller can update knowledge. An occluded
// player's current position and internal firearm state are never remembered.
export function observe(state,sight,dt){
  state.age+=dt;
  state.reloadMemory=Math.max(0,state.reloadMemory-dt);
  const visible=sight.los&&sight.distance<=T.AI_SIGHT_RANGE;
  if(visible){
    const light=Math.max(sight.exposure,sight.flash ? .95 : 0);
    const proximity=1-Math.min(1,sight.distance/T.AI_SIGHT_RANGE);
    const rate=T.AI_SIGHT_MIN+(T.AI_SIGHT_MAX-T.AI_SIGHT_MIN)*light+proximity*.8;
    state.confidence=Math.min(1,state.confidence+rate*dt);
    state.contact=state.contact||state.confidence>=T.AI_ACQUIRE_CONFIDENCE;
    if(state.contact){
      remember(state,sight.x,sight.y,sight.z);
      if(sight.reload)state.reloadMemory=T.AI_RELOAD_MEMORY;
    }
  }else{
    state.contact=false;
    state.confidence=Math.max(0,state.confidence-dt*T.AI_SIGHT_DECAY);
  }
  if(state.age>T.AI_MEMORY_TIME)state.hasLast=false;
  return state.contact;
}
export function hear(state,event,listenerX,listenerZ,occluded){
  const range=SOUND_RANGE[event.type];
  if(!range)return false;
  const distance=Math.hypot(event.x-listenerX,event.z-listenerZ);
  const audible=occluded?range*T.AI_SOUND_OCCLUDED:range;
  if(distance>audible)return false;
  // A sound is evidence of a position, not visual contact or a guaranteed hit.
  remember(state,event.x,event.y,event.z);
  state.confidence=Math.max(state.confidence,event.type==="shot" ? .45 : .18);
  if(event.type==="reload"||event.type==="dry")state.reloadMemory=T.AI_RELOAD_MEMORY;
  return true;
}
export function knowsReload(state){return state.reloadMemory>0;}
