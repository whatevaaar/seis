import { T } from "../config/constants.js";

/* ---------------------------------------------------------------------------
   REVOLVER + RELOAD STATE MACHINE  (pure core — importable & unit-tested).

   The transitions live here as functions over a `gun` state object plus an
   injected `hud` side-effect bag (DOM + message flashes). Extracting the FSM
   this way keeps every transition byte-identical to the single-file original
   while letting tests drive the state machine with a no-op hud and assert the
   phase/chamber bookkeeping (open -> sweep -> seat/jam -> close -> idle).

   `hud` must provide:
     flashMsg(text, hold, color)   — HUD message flash
     syncCylHUD()                  — mirror chambers to the 6 HUD dots
     showReloadBar(center, halfW)  — reveal + position the timing bar
     hideReloadBar()               — hide the timing bar
   A no-op implementation makes the FSM headless for tests.
   ------------------------------------------------------------------------ */

// Default gun state factory (matches the single-file original exactly).
export function createGun(){
  return {
    chambers:[true,true,true,true,true,true],  // true=loaded round present
    loaded:6,
    fireTimer:0,            // cooldown countdown
    // reload state
    reloading:false,
    rlPhase:"idle",         // "open" | "sweep" | "seat" | "jam" | "close" | "idle"
    rlPhaseT:0,             // timer within current phase
    rlIndex:0,              // which chamber we're currently loading (0..5)
    sweepT:0,               // 0..1 progress of current chamber sweep
    cylOpen:0,              // 0 closed .. 1 fully swung out (visual)
    cylSpin:0,              // continuous spin of cylinder for feedback
    lastSeatPerfect:false,
  };
}

export function emptyChambersCount(gun){let n=0;for(let i=0;i<6;i++)if(!gun.chambers[i])n++;return n;}
export function firstEmpty(gun){for(let i=0;i<6;i++)if(!gun.chambers[i])return i;return -1;}

// A headless hud: all side effects become no-ops (used by tests).
export const noopHud={
  flashMsg(){}, syncCylHUD(){}, showReloadBar(){}, hideReloadBar(){},
};

/* ---- RELOAD control ---- */
export function startReload(gun,hud){
  if(gun.reloading)return;
  if(gun.loaded>=6){ hud.flashMsg("LLENO",0.3,"#888"); return; }
  gun.reloading=true;
  gun.rlPhase="open";
  gun.rlPhaseT=0;
  gun.rlIndex=firstEmpty(gun);
  gun.sweepT=0;
  // position the sweet-spot indicator on the HUD bar once
  hud.showReloadBar(T.RL_SWEET_CENTER, T.RL_SWEET_WIDTH);
}
export function cancelReload(gun,hud){
  gun.reloading=false;
  gun.rlPhase="close";
  gun.rlPhaseT=0;
  hud.hideReloadBar();
}
// the timing input during reload (left-click OR a dedicated key both route here)
export function reloadInput(gun,hud){
  if(!gun.reloading)return false;
  if(gun.rlPhase!=="sweep")return false;        // can only seat during the sweep
  const t=gun.sweepT;
  const d=Math.abs(t-T.RL_SWEET_CENTER);
  if(d<=T.RL_SWEET_WIDTH){
    // PERFECT — seat instantly, chain to next
    seatRound(gun,true);
    return true;
  } else if(d<=T.RL_TOLERANCE){
    // within tolerance — seat with delay
    seatRound(gun,false);
    return true;
  } else {
    // MISS — jam, penalty, retry this chamber
    gun.rlPhase="jam";
    gun.rlPhaseT=0;
    hud.flashMsg("SE TRABÓ",0.3,"#d4111a");
    return true;
  }
}
export function seatRound(gun,perfect){
  gun.lastSeatPerfect=perfect;
  gun.rlPhase="seat";
  gun.rlPhaseT=0;
  gun.cylSpin+=Math.PI/3;
  // actual load happens when seat finishes (delay differs perfect vs tolerance)
}
export function finishSeat(gun,hud){
  gun.chambers[gun.rlIndex]=true;
  gun.loaded++;
  hud.syncCylHUD();
  // find next empty
  const nxt=firstEmpty(gun);
  if(nxt<0 || gun.loaded>=6){
    // done — close cylinder
    gun.reloading=false;
    gun.rlPhase="close";
    gun.rlPhaseT=0;
    hud.hideReloadBar();
    hud.flashMsg("CARGADO",0.35,"#ddd");
  } else {
    gun.rlIndex=nxt;
    gun.sweepT=0;
    gun.rlPhase="sweep";
    gun.rlPhaseT=0;
  }
}

/* ---- reload state update (per frame) ---- */
export function updateReload(gun,dt,hud){
  // continuous cylinder spin damping (visual)
  gun.cylSpin*=Math.pow(0.0001,dt);

  if(gun.rlPhase==="close"){
    gun.rlPhaseT+=dt;
    gun.cylOpen=Math.max(0,1-gun.rlPhaseT/T.RL_CLOSE_TIME);
    if(gun.rlPhaseT>=T.RL_CLOSE_TIME){gun.cylOpen=0;gun.rlPhase="idle";}
    return;
  }
  if(!gun.reloading){gun.cylOpen=Math.max(0,gun.cylOpen-dt*5);return;}

  if(gun.rlPhase==="open"){
    gun.rlPhaseT+=dt;
    gun.cylOpen=Math.min(1,gun.rlPhaseT/T.RL_OPEN_TIME);
    if(gun.rlPhaseT>=T.RL_OPEN_TIME){
      gun.cylOpen=1;gun.rlPhase="sweep";gun.sweepT=0;gun.rlPhaseT=0;
    }
  } else if(gun.rlPhase==="sweep"){
    gun.cylOpen=1;
    gun.sweepT+=dt/T.RL_SWEEP_TIME;
    if(gun.sweepT>=1){
      // let it wrap — a passing sweep without input just loops (keeps tension,
      // but auto-miss penalty if it loops too long to discourage ignoring it)
      gun.sweepT=0;
      // soft penalty: a wasted loop costs a tiny jam so skilled > lazy
      gun.rlPhase="jam"; gun.rlPhaseT=0; hud.flashMsg("...",0.2,"#777");
    }
  } else if(gun.rlPhase==="seat"){
    gun.rlPhaseT+=dt;
    const delay=gun.lastSeatPerfect?T.RL_PERFECT_CHAIN:T.RL_SEAT_DELAY;
    if(gun.rlPhaseT>=delay)finishSeat(gun,hud);
  } else if(gun.rlPhase==="jam"){
    gun.rlPhaseT+=dt;
    if(gun.rlPhaseT>=T.RL_JAM_PENALTY){
      gun.sweepT=0;gun.rlPhase="sweep";gun.rlPhaseT=0;
    }
  }
}
