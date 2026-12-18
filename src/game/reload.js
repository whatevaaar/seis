import { T } from "../config/constants.js";

// An abstract, fixed motor pattern: index, collect, seat. Inputs are commands,
// not literal firearms instructions. Geometry and audio consume these events.
export const RELOAD_STEPS = Object.freeze([
  {id:"index", direction:"right", label:"ALINEAR"},
  {id:"collect", direction:"down", label:"TOMAR"},
  {id:"seat", direction:"up", label:"CARGAR"},
]);
export const RELOAD_BINDINGS = Object.freeze({
  plant: Object.freeze({KeyD:"right", KeyS:"down", KeyW:"up", KeyA:"left"}),
  mobile: Object.freeze({ArrowRight:"right", ArrowDown:"down", ArrowUp:"up", ArrowLeft:"left"}),
});
const N=6;
export function createGun(){
  return {
    chambers:Array(N).fill(true), loaded:N, reserve:T.START_RESERVE, nextIndex:0,
    fireTimer:0, muzzle:0, reloading:false, rlPhase:"idle", rlPhaseT:0,
    rlIndex:-1, rlStep:0, rlLock:0, rlAction:"", rlActionT:0,
    closeFrom:0, cylOpen:0, cylAngle:0, cylTarget:0,
  };
}
export function resetGun(gun){ Object.assign(gun,createGun()); }
export function addReserve(gun,count){
  if(Number.isSafeInteger(count)&&count>0)gun.reserve+=count;
}
export function emptyChambersCount(gun){return gun.chambers.filter(c=>!c).length;}
export function firstEmpty(gun){return gun.chambers.findIndex(c=>!c);}
export function isWeaponReady(gun){return gun.rlPhase==="idle";}
const noop=()=>{};
function setPhase(gun,phase){gun.rlPhase=phase;gun.rlPhaseT=0;}
function action(gun,name){gun.rlAction=name;gun.rlActionT=0;}
// Rotate toward the target chamber over the shortest arc. The target and
// visual angle are separate so no frame can move the ammunition bookkeeping.
function align(gun,index){
  const target=Math.PI/3-index*Math.PI/3;
  const diff=target-gun.cylTarget;
  gun.cylTarget+=Math.atan2(Math.sin(diff),Math.cos(diff));
}
export function startReload(gun,emit=noop){
  if(!isWeaponReady(gun)||gun.loaded===N||gun.reserve===0)return false;
  gun.reloading=true;
  gun.rlIndex=firstEmpty(gun);
  gun.rlStep=0;gun.rlLock=0;
  setPhase(gun,"open");action(gun,"open");
  emit("started");
  return true;
}
export function cancelReload(gun,emit=noop){
  if(isWeaponReady(gun)||gun.rlPhase==="close")return false;
  // Only fully seated rounds count. Every previously completed round survives.
  gun.reloading=false;
  gun.closeFrom=gun.cylOpen;
  gun.rlStep=0;gun.rlIndex=-1;gun.rlLock=0;
  setPhase(gun,"close");action(gun,"close");
  emit("closing");
  return true;
}
export function reloadInput(gun,direction,emit=noop){
  if(gun.rlPhase!=="operate"||gun.rlLock>0)return "busy";
  const step=RELOAD_STEPS[gun.rlStep];
  if(direction!==step.direction){
    gun.rlLock=T.RL_ERROR_TIME;
    action(gun,"reject");emit("stepRejected",step.id);
    return "rejected";
  }
  action(gun,step.id);emit("stepAccepted",step.id);
  if(step.id==="index")align(gun,gun.rlIndex);
  gun.rlStep++;
  if(step.id==="seat")setPhase(gun,"seat");
  else gun.rlLock=T.RL_STEP_TIME;
  return "accepted";
}
function finishSeat(gun,emit){
  if(!gun.chambers[gun.rlIndex]&&gun.reserve>0){
    gun.reserve--;
    gun.chambers[gun.rlIndex]=true;
    gun.loaded=N-emptyChambersCount(gun);
    emit("roundLoaded",gun.rlIndex);
  }
  gun.rlIndex=firstEmpty(gun);gun.rlStep=0;gun.rlLock=0;
  if(gun.rlIndex<0||gun.reserve===0){
    // A deliberately explicit close, including after the sixth round.
    setPhase(gun,"full");
    action(gun,"full");
    if(gun.loaded===N)emit("full");
    else emit("reserveEmpty");
  }else{
    setPhase(gun,"operate");
  }
}
// The model never discharges until the close animation is complete. Dry fire
// has a separate cooldown; loaded rounds cannot disappear on a blocked input.
export function fireRound(gun,emit=noop){
  if(!isWeaponReady(gun)||gun.fireTimer>0)return "busy";
  if(gun.loaded<=0){
    gun.fireTimer=T.DRY_FIRE_COOLDOWN;emit("dry");return "dry";
  }
  for(let n=0;n<N;n++){
    const i=(gun.nextIndex+n)%N;
    if(!gun.chambers[i])continue;
    gun.chambers[i]=false;gun.nextIndex=(i+1)%N;
    gun.loaded=N-emptyChambersCount(gun);
    align(gun,gun.nextIndex);
    gun.fireTimer=T.FIRE_COOLDOWN;gun.muzzle=T.MUZZLE_TIME;
    emit("fired",i);return "fired";
  }
  return "dry";
}
export function updateReload(gun,dt,emit=noop){
  if(!Number.isFinite(dt)||dt<=0)return;
  gun.fireTimer=Math.max(0,gun.fireTimer-dt);
  gun.muzzle=Math.max(0,gun.muzzle-dt);
  gun.rlLock=Math.max(0,gun.rlLock-dt);
  gun.rlActionT+=dt;
  gun.cylAngle+=(gun.cylTarget-gun.cylAngle)*Math.min(1,dt*T.RL_DRUM_SPEED);
  // Only timed *mechanical* transitions, never a timing minigame.
  gun.rlPhaseT+=dt;
  switch(gun.rlPhase){
    case "open":
      gun.cylOpen=Math.min(1,gun.rlPhaseT/T.RL_OPEN_TIME);
      if(gun.rlPhaseT>=T.RL_OPEN_TIME){setPhase(gun,"operate");emit("opened");}
      break;
    case "seat":
      if(gun.rlPhaseT>=T.RL_SEAT_TIME)finishSeat(gun,emit);
      break;
    case "close":
      gun.cylOpen=gun.closeFrom*Math.max(0,1-gun.rlPhaseT/T.RL_CLOSE_TIME);
      if(gun.rlPhaseT>=T.RL_CLOSE_TIME){
        gun.cylOpen=0;setPhase(gun,"idle");action(gun,"");emit("ready");
      }
      break;
    default:
      break;
  }
}
// Stable recovery gestures for the viewmodel; independent from FPS and lights.
export function reloadPose(gun,out){
  const open=gun.cylOpen;
  const swing=open*open*(3-2*open);
  const pulse=Math.max(0,1-gun.rlActionT/T.RL_GESTURE_TIME);
  out.open=swing;
  out.handX=gun.rlAction==="collect"?pulse*.14:0;
  out.handY=gun.rlAction==="collect"?pulse*.22:0;
  out.handZ=gun.rlAction==="seat"?pulse*.13:0;
  out.stumble=gun.rlAction==="reject"?pulse*.035:0;
  out.roundVisible=(gun.rlPhase==="operate"&&gun.rlStep===2)||gun.rlPhase==="seat";
  return out;
}
