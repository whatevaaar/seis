import { T } from "../config/constants.js";
import { isWeaponReady } from "./reload.js";

export const DEFAULT_RELOAD_MODE="mobile";

// All reload phases, including closing, own the right hand. Deltas received
// while manipulating are discarded, never accumulated for the next frame.
export function applyLookDelta(player,gun,dx,dy,sensitivity){
  if(!isWeaponReady(gun))return false;
  player.yaw-=dx*T.MOUSE_SENS*sensitivity;
  player.pitch-=dy*T.MOUSE_SENS*sensitivity;
  const limit=Math.PI/2-.05;
  player.pitch=Math.max(-limit,Math.min(limit,player.pitch));
  return true;
}
export function movementSpeed(gun,mode,sprintRequested){
  if(!isWeaponReady(gun))return mode==="mobile"?T.RL_MOBILE_SPEED:0;
  return sprintRequested?T.SPRINT_MAX:T.MOVE_MAX;
}
export function shouldClearMovementOnReload(mode,event){
  return mode==="plant"&&["started","closing","ready"].includes(event);
}
