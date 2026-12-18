"use strict";
/* ============================================================================
   SEIS — Build #1 : GAME-FEEL CORE   (WebGPU, procedural, single file)
   Weight + recoil + the skill-based active reload.  No enemy AI (static dummy).

   MIGRATED ENTRY POINT. The single-file prototype was split into ES modules by
   concern (src/config, src/renderer, src/game, src/ui, shaders/). This file is
   the composition root: it imports the tuning constants, the math helpers, the
   WGSL shader template modules, and the extracted pure cores (reload FSM, rayBox)
   and keeps the tightly-coupled world/GPU/render loop. esbuild bundles it back
   into a single self-contained index.html so "just open index.html" still works.
   Behavior + visuals are byte-for-byte identical to the baseline prototype.
   ========================================================================= */

import { T, ART } from "./config/constants.js";
import { DEFAULT_RELOAD_MODE, applyLookDelta, movementSpeed, shouldClearMovementOnReload } from "./game/controls.js";
import { PARTICLE, impactProfile, particleGravity, particleFade } from "./game/impact.js";
import { createAttackCue, advanceAttackCue, cancelAttackCue, hitReaction, actorPose, EMPTY_REACTION, weaponImpulse } from "./game/feel.js";
import { V3, vcross, vnorm, vsub, m4id, m4mul, m4persp, m4ortho, m4look } from "./renderer/math.js";
import { rayBox } from "./game/rayBox.js";
import { sampleLight, createLightRig, isLightEnabled, setLightEnabled, enabledLightMask } from "./game/light.js";
import { createPerception, resetPerception, observe, hear, knowsReload } from "./game/perception.js";
import { PRESSURE, hitChance, combatIntent, pursuitCandidates } from "./game/pressure.js";
import { createInteraction, cancelInteraction, startInteraction, advanceInteraction } from "./game/interaction.js";
import { findRoute, clearSegment } from "./game/navigation.js";
import { createStory, dispatchStory, tickStory, resetStory, storyCheckpoint } from "./game/story.js";
import { CHAPTER } from "./scene/chapter01.js";
import { createMetrics, recordGunMetric, recordFrameMetric, metricsSnapshot } from "./game/metrics.js";
import { normalizePreferences, motionScale, flashScale } from "./game/preferences.js";
import { HOTEL, COVER_SPOTS, ROOM_BOXES, crateHeight, LIGHT_SWITCHES, SERVICE_SCREEN } from "./scene/hotel.js";
import {
  createGun, resetGun, addReserve, isWeaponReady, fireRound, RELOAD_STEPS, RELOAD_BINDINGS, reloadPose,
  startReload as rlStartReload, cancelReload as rlCancelReload,
  reloadInput as rlReloadInput, updateReload as rlUpdateReload,
} from "./game/reload.js";
import { createSound } from "./audio/sound.js";
import { worldWGSL } from "../shaders/world.js";
import { shadowWGSL } from "../shaders/shadow.js";
import { bloodWGSL } from "../shaders/blood.js";
import { sparkWGSL } from "../shaders/spark.js";
import { gunWGSL } from "../shaders/gun.js";
import { postWGSL } from "../shaders/post.js";

/* ---------------------------------------------------------------------------
   DOM refs
   ------------------------------------------------------------------------ */
const cvs=document.getElementById("c");
const startEl=document.getElementById("start");
const errEl=document.getElementById("err");
const cylEl=document.getElementById("cyl");
const xhEl=document.getElementById("xh");
const rlEl=document.getElementById("rl");
const rlKeys=Array.from(rlEl.querySelectorAll("kbd"));
const rlCaption=document.getElementById("rlcaption");
const lookLockedEl=document.getElementById("look-locked");
const reloadModeEl=document.getElementById("reload-mode");
const bindingLabel=document.querySelector(".binding");
const reloadHelpEl=document.getElementById("reload-help");
const soundEnabledEl=document.getElementById("sound-enabled");
const sound=createSound();
let preferences=normalizePreferences();
try{preferences=normalizePreferences(JSON.parse(localStorage.getItem("seis:preferences")??"{}")??{});}catch{ /* optional storage */ }
let metrics=createMetrics();
const attemptHistory=[];
const sensitivityEl=document.getElementById("sensitivity");
const volumeEl=document.getElementById("volume");
const motionEl=document.getElementById("low-motion");
const flashEl=document.getElementById("low-flash");
sensitivityEl.value=preferences.sensitivity;
volumeEl.value=preferences.volume;
motionEl.checked=preferences.lowMotion;
flashEl.checked=preferences.lowFlash;
sound.setVolume(preferences.volume);
function changePreferences(){
  preferences=normalizePreferences({sensitivity:Number(sensitivityEl.value),volume:Number(volumeEl.value),
    lowMotion:motionEl.checked,lowFlash:flashEl.checked});
  sound.setVolume(preferences.volume);
  try{localStorage.setItem("seis:preferences",JSON.stringify(preferences));}catch{ /* optional storage */ }
}
for(const option of [sensitivityEl,volumeEl,motionEl,flashEl])option.addEventListener("input",changePreferences);
const activeLights=createLightRig();
const interactEl=document.getElementById("interact");
const storyEl=document.getElementById("story");
const speakerEl=document.getElementById("speaker");
const beatEl=document.getElementById("beat");
const objectiveEl=document.getElementById("objective");
const endingEl=document.getElementById("ending");
const story=createStory(CHAPTER);
const interaction=createInteraction();
const reserveEl=document.getElementById("reserve");
const healthEl=document.getElementById("health");
const missionResultEl=document.getElementById("mission-result");
endingEl.querySelector("strong").textContent=CHAPTER.title.toUpperCase();
endingEl.querySelector("span").textContent=CHAPTER.endLabel;
let lastStoryBeat=null;
const hitEl=document.getElementById("hit");
const dmgDirEl=document.getElementById("dmgdir");
const msgEl=document.getElementById("msg");
const dbgEl=document.getElementById("dbg");
const stenEl=document.getElementById("sten");   // SHADOW=STEALTH edge vignette cue
const stlblEl=document.getElementById("stlbl"); // SHADOW=STEALTH state badge (OCULTO/EXPUESTO)

/* ---------------------------------------------------------------------------
   DEBUG OVERLAY state (toggle with the backtick key `). DOM/2D text so it is
   readable even when the 3D world renders black. ZERO per-frame allocation:
   we reuse one scratch Float32Array of live numbers + one preallocated string
   buffer array, and only touch the DOM while the overlay is visible.
   ------------------------------------------------------------------------ */
const dbg={
  on:false,
  frames:0,
  drawCalls:0,          // draw calls issued in the last frame
  worldVerts:0,         // vertex count of the main world draw
  bloodInst:0,
  sparkInst:0,
  mainPassRan:0,        // 1 if the main (world) render pass executed this frame
  cw:0, ch:0,           // canvas pixel size
};
// preallocated line array (reused every frame; .join avoids concatenation churn
// being visible, and we only run this when the overlay is ON)
const _dbgLines=new Array(21).fill("");
function f(n,d=2){return (n>=0?" ":"")+n.toFixed(d);}
function updateDebugOverlay(){
  if(!dbg.on)return;
  _dbgLines[0] ="SEIS DEBUG  (` to hide)";
  _dbgLines[1] ="cam pos   "+f(player.pos[0])+" "+f(player.pos[1])+" "+f(player.pos[2]);
  _dbgLines[2] ="yaw/pitch "+f(player.yaw,3)+" / "+f(player.pitch,3)+" rad";
  _dbgLines[3] ="fwd dir   "+f(cam.fwd[0])+" "+f(cam.fwd[1])+" "+f(cam.fwd[2]);
  _dbgLines[4] ="sun dir   "+f(lightDir[0])+" "+f(lightDir[1])+" "+f(lightDir[2]);
  _dbgLines[5] ="draws     "+dbg.drawCalls+"   mainPass="+(dbg.mainPassRan?"YES":"NO");
  _dbgLines[6] ="world v   "+dbg.worldVerts+"  (tris "+Math.trunc(dbg.worldVerts / 3)+")";
  _dbgLines[7] ="blood/spk "+dbg.bloodInst+" / "+dbg.sparkInst+" inst";
  _dbgLines[8] ="canvas    "+dbg.cw+" x "+dbg.ch;
  _dbgLines[9] ="light     ambient="+ART.AMBIENT+"  reach="+f(playerLight[3],2);
  _dbgLines[10]="loaded    "+gun.loaded+"/6   rl="+gun.rlPhase;
  _dbgLines[11]="depthReady="+(depthReady?"1":"0")+"  booted="+(booted?"1":"0");
  // ---- EL TRAJE live AI state (reload aggression requires evidence) ----
  _dbgLines[12]="-- EL TRAJE ------------";
  _dbgLines[13]="player hp "+player.hp+"/"+T.PLAYER_HP+(player.dead?"  DEAD":"");
  _dbgLines[14]="traje     "+(traje.alive?("hp "+traje.hp+"/"+T.TRAJE_HP):"DOWN")
                +"  state="+traje.state;
  _dbgLines[15]="canSee="+(traje.canSee?"YES":"no ")+"   AGGRESSIVE="+(traje.aggressive?"*** YES ***":"no");
  _dbgLines[16]="peekT   "+f(traje.peekTimer,2)+"  lean="+f(traje.lean,2)+"  dir="+(traje.leanDir>0?"+":"-");
  _dbgLines[17]="cooldn  "+f(traje.cooldown,2)+"  fireT="+f(traje.fireTimer,2)+"  pos "+f(traje.x,1)+" "+f(traje.z,1);
  // ---- SHADOW = STEALTH live state (verify exposure drives detection/accuracy) ----
  _dbgLines[18]="-- STEALTH -------------";
  _dbgLines[19]="pl expo "+f(player.exposure,2)+"  hitChance "+f(hitChance(player.exposure,Math.hypot(traje.x-player.pos[0],traje.z-player.pos[2]),traje.aggressive),2)
                +"  confidence "+f(traje.perception.confidence,2);
  _dbgLines[20]="tj expo "+f(traje.exposure,2)+"  acquired="+(traje.acquired?"YES":"no ")+"  det="+traje.state;
  dbgEl.textContent=_dbgLines.join("\n");
}

function fail(m){errEl.style.display="flex";errEl.textContent=m;startEl.style.display="none";
  console.error(m);}

/* build the 6-chamber HUD once */
const chamberEls=[];
for(let i=0;i<6;i++){const d=document.createElement("div");d.className="ch";
  cylEl.appendChild(d);chamberEls.push(d);}

/* ===========================================================================
   WORLD GEOMETRY (procedural noir alley). Built ONCE into one big vertex buffer.
   Each vertex: pos(3) normal(3) matId(1) = 7 floats.
   matId: 0 ground, 1 wall, 2 cover/crate, 3 pillar, 4 dummy-body, 5 dummy-hat.
   Colliders: axis-aligned boxes for the player capsule + hitscan.
   =========================================================================== */
const verts=[];                 // temporary during build only
const colliders=[];             // {min:[x,y,z], max:[...], mat, blood:bool}
const dummies=[];               // {min,max, hp}
function pushQuad(a,b,c,d,nx,ny,nz,mat){
  // two triangles a,b,c  a,c,d
  const V=(p)=>verts.push(p[0],p[1],p[2],nx,ny,nz,mat);
  V(a);V(b);V(c);V(a);V(c);V(d);
}
function box(x0,y0,z0,x1,y1,z1,mat,collide=true,blood=true){
  // 6 faces, outward normals
  const A=[x0,y0,z0],B=[x1,y0,z0],C=[x1,y0,z1],D=[x0,y0,z1];
  const E=[x0,y1,z0],F=[x1,y1,z0],G=[x1,y1,z1],H=[x0,y1,z1];
  pushQuad(E,H,G,F,0,1,0,mat);          // top
  pushQuad(A,B,C,D,0,-1,0,mat);         // bottom
  pushQuad(A,E,F,B,0,0,-1,mat);         // -z
  pushQuad(D,C,G,H,0,0,1,mat);          // +z
  pushQuad(A,D,H,E,-1,0,0,mat);         // -x
  pushQuad(B,F,G,C,1,0,0,mat);          // +x
  if(collide)colliders.push({min:[x0,y0,z0],max:[x1,y1,z1],mat,blood});
}

/* ---- hotel: closed architecture, authored rooms and cover geometry ---- */
const AW=HOTEL.halfWidth, AL=HOTEL.length, HT=HOTEL.height;
// Close the hotel architecture: a real ceiling, warmer scale, no bright void.
box(-AW,-0.2,-4,AW,0,AL,0,true,true);
box(-AW-0.6,0,-4,-AW,HT,AL,1,true,true);
box(AW,0,-4,AW+0.6,HT,AL,1,true,true);
box(-AW-0.6,0,-4.6,AW+0.6,HT,-4,1,true,true);
box(-AW-0.6,0,AL,AW+0.6,HT,AL+0.6,1,true,true);
box(-AW,HT,-4,AW,HT+0.3,AL,1,true,true);
for(const b of ROOM_BOXES) box(...b,true,true);

// Cover geometry and authored shadow proxies share the same level data.
for(const [x,z,ty] of COVER_SPOTS){
  if(ty==="pillar"){
    box(x-.45,0,z-.45,x+.45,HT,z+.45,3,true,true);
    box(x-.60,HT-.28,z-.60,x+.60,HT,z+.60,8,false,true);
    box(x-.58,0,z-.58,x+.58,.24,z+.58,8,false,true);
  } else if(ty==="crate"){
    const h=crateHeight(x,z);
    box(x-.65,0,z-.65,x+.65,h,z+.65,2,true,true);
    box(x-.35,h,z-.10,x+.45,h+.75,z+.55,2,true,true);
    // broad wood straps, not a wireframe
    for(const dx of [-.48,.48])box(x+dx-.045,.07,z-.67,x+dx+.045,h-.05,z-.646,8,false,true);
  } else if(ty==="screen"){
    // Tall luggage cabinet breaks the long sightline; two open lanes flank it.
    const {halfWidth:w,halfDepth:d,height:h}=SERVICE_SCREEN;
    box(x-w,0,z-d,x+w,h,z+d,2,true,true);
    box(x-w-.045,h-.08,z-d-.045,x+w+.045,h+.04,z+d+.045,8,false,true);
    for(const face of [-1,1]){
      const p=z+face*d;
      const lo=Math.min(p,p+face*.025),hi=Math.max(p,p+face*.025);
      for(const dx of [-.55,0,.55])box(x+dx-.026,.12,lo,x+dx+.026,h-.14,hi,8,false,true);
      // Metal plates have real material-specific hitscan surfaces.
      box(x-.16,1.08,lo,x+.16,1.34,hi,9,true,true);
    }
  } else {
    box(x-1,0,z-.15,x+1,1.25,z+.15,8,true,true);
    box(x-.95,0,z-.12,x-.75,.5,z+.4,8,true,true);
    box(x+.75,0,z-.12,x+.95,.5,z+.4,8,true,true);
  }
}

// Wall-mounted pieces use sorted x bounds (the old left/right decoration used
// inverted boxes on one side). They sit against walls, outside the main lanes.
function wallPiece(side,depth,y0,y1,z0,z1,mat){
  const x=side*AW, x2=x-side*depth;
  box(Math.min(x,x2),y0,z0,Math.max(x,x2),y1,z1,mat,false,true);
}
for(const side of [-1,1]){
  wallPiece(side,.10,0,.24,-4,AL,8);
  wallPiece(side,.07,.96,1.04,-4,AL,8);
  wallPiece(side,.12,HT-.18,HT,-4,AL,8);
}
// Deliberately asymmetric rooms and guest doors. No UI-like repeating outlines.
for(const [side,z] of [[-1,1.2],[1,6.3],[-1,12.1],[1,19.1],[-1,29.0],[1,43.3],[-1,49.5]]){
  wallPiece(side,.12,.04,2.75,z-.73,z+.73,8);
  wallPiece(side,.16,.05,2.80,z-.84,z-.72,8);
  wallPiece(side,.16,.05,2.80,z+.72,z+.84,8);
  wallPiece(side,.16,2.72,2.85,z-.84,z+.84,8);
  wallPiece(side,.18,1.03,1.10,z+.45,z+.52,9);
  wallPiece(side,.18,1.85,1.98,z-.14,z+.14,9);
}
// Windows with shutters and narrow pale highlights; fixtures are sparse and
// motivated. Decorative blind bars are not precise SDF casters in this slice.
for(const [side,z] of [[-1,1.1],[1,10.2],[-1,23.8],[1,36.0]]){
  // mount the window offset from the nearest door
  const zz=z+2.0;
  wallPiece(side,.04,1.45,3.50,zz-.95,zz+.95,6);
  for(let y=1.51;y<3.5;y+=.22)wallPiece(side,.16,y,y+.13,zz-1.02,zz+1.02,8);
  wallPiece(side,.20,1.37,1.49,zz-1.09,zz+1.09,8);
  wallPiece(side,.20,3.50,3.63,zz-1.09,zz+1.09,8);
  // wall radiator with simple ribs
  for(let n=0;n<8;n++)wallPiece(side,.23,.19,.89,zz-.77+n*.19,zz-.66+n*.19,9);
  wallPiece(side,.28,.18,.27,zz-.85,zz+.76,9);
  wallPiece(side,.28,.79,.88,zz-.85,zz+.76,9);
}
// Entry trim: a deliberate dark threshold framing the second room.
for(const x of [-1.55,1.55])box(x-.09,0,3.82,x+.09,2.75,4.42,8,false,true);
box(-1.64,2.68,3.82,1.64,2.80,4.42,8,false,true);

// Small scene-specific details: reception ledger, desk drawers, telephone.
box(3.79,.94,8.83,5.28,1.04,11.36,8,false,true);
for(let y=.20;y<.9;y+=.23)box(3.81,y,9.03,3.87,y+.12,11.15,8,false,true);
box(4.02,1.04,9.42,4.42,1.13,10.00,9,false,true);
box(4.07,1.13,9.48,4.38,1.19,9.91,9,false,true);
box(4.65,1.04,10.1,5.0,1.075,10.55,1,false,true);

// A shuttered far opening motivates the long backlight. Dark frame around the
// luminous panel, actual housing around each desk/sconce source.
const KFZ=ART.LIGHTS[ART.HERO_LIGHT_IDX][2];
box(-2.1,.10,KFZ,2.1,3.65,KFZ+.12,6,false,false);
box(-2.2,3.6,KFZ-.1,2.2,3.8,KFZ+.2,8,false,true);
for(let y=.55;y<3.5;y+=.46)box(-2.1,y,KFZ-.07,2.1,y+.12,KFZ+.015,8,false,true);
// Visible mission objects: ammunition on the supply cabinet; dossier on the
// service counter. These models are small props, not navigation obstacles.
const ammoStart=verts.length/7;
for(let i=0;i<6;i++){
  const x=-4.93+i*.09;
  box(x,1.15,16.93,x+.055,1.205,17.20,9,false,false);
}
const ammoEnd=verts.length/7;
const dossierStart=ammoEnd;
box(4.15,1.02,41.54,4.81,1.085,42.04,1,false,false);
box(4.20,1.085,41.58,4.77,1.11,41.99,8,false,false);
box(4.31,1.11,41.74,4.62,1.125,41.89,6,false,false);
const dossierEnd=verts.length/7;
// Service door trim makes the new threshold readable.
for(const center of [-3.4,3.4]){
  for(const x of [center-1.25,center+1.25])box(x-.08,0,49.72,x+.08,2.85,50.28,8,false,false);
  box(center-1.33,2.72,49.72,center+1.33,2.85,50.28,8,false,false);
}
// Back exit next to the shutter, visible as an inset door rather than a waypoint.
box(-4.43,0,AL-.13,-2.77,2.85,AL-.04,8,false,false);
box(-4.31,.05,AL-.18,-2.89,2.72,AL-.13,1,false,false);
box(-3.13,1.08,AL-.26,-2.99,1.14,AL-.18,9,false,false);
box(-4.02,2.98,AL-.19,-3.18,3.09,AL-.10,6,false,false);
for(let li=0;li<ART.LIGHTS.length;li++){
  if(li===ART.HERO_LIGHT_IDX)continue;
  const [lx,ly,lz]=ART.LIGHTS[li];
  box(lx-.36,ly+.045,lz-.32,lx+.36,ly+.17,lz+.32,9,false,false);
  box(lx-.25,ly-.04,lz-.22,lx+.25,ly+.05,lz+.22,LIGHT_SWITCHES.some(sw=>sw.lightIndex===li)?20+li:6,false,false);
  box(lx-.035,ly+.17,lz-.035,lx+.035,HT,lz+.035,9,false,false);
}
// Each switch's visible face is driven by its corresponding circuit bit.
for(const sw of LIGHT_SWITCHES){
  const wallX=Math.sign(sw.x)*AW,faceX=sw.x-Math.sign(sw.x)*.025;
  box(Math.min(sw.x,wallX),sw.y-.14,sw.z-.09,Math.max(sw.x,wallX),sw.y+.14,sw.z+.09,8,false,false);
  box(Math.min(faceX,sw.x),sw.y-.04,sw.z-.025,Math.max(faceX,sw.x),sw.y+.04,sw.z+.025,20+sw.lightIndex,false,false);
}
/* ---- the DUMMY: hatted noir silhouette placeholder for "El Traje" ---- */
function makeDummy(x,z){
  const y0=0;
  const b0=[x-0.30,y0,z-0.18], b1=[x+0.30,1.05,z+0.18];      // legs block
  box(b0[0],b0[1],b0[2], b1[0],b1[1],b1[2], 4, false, true); // legs
  box(x-0.38,1.05,z-0.22, x+0.38,2.00,z+0.22, 4, false, true);// torso (coat)
  box(x-0.33,2.00,z-0.33, x+0.33,2.00,z+0.33, 4, false, true);// shoulders (flat-ish)
  box(x-0.16,2.02,z-0.16, x+0.16,2.42,z+0.16, 4, false, true);// head/neck
  // hat: brim + crown (the instantly-readable signature)
  box(x-0.40,2.42,z-0.40, x+0.40,2.50,z+0.40, 5, false, true);// brim
  box(x-0.22,2.50,z-0.22, x+0.22,2.78,z+0.22, 5, false, true);// crown
  // one big collider box covering the whole dummy for hitscan + player block
  const d={min:[x-0.42,0,z-0.42],max:[x+0.42,2.78,z+0.42],mat:4,blood:true,hp:240};
  colliders.push(d);dummies.push(d);
}
// NOTE: static dummies removed in Build #2 — replaced by the one DYNAMIC "El Traje"
// enemy below (its silhouette mesh lives in its own moving vertex buffer so it can
// lean out of cover and reposition). makeDummy() is kept for reference / future use.
void makeDummy;

const worldVerts=new Float32Array(verts);
const worldVertCount=worldVerts.length/7;
function drawWorldGeometry(pass){
  // Props disappear when taken, not just their HUD prompt. The authored
  // environment stays in one vertex buffer; no GPU allocations mid-attempt.
  if(!story.flags.ammo_taken&&!story.flags.evidence){pass.draw(worldVertCount);dbg.drawCalls++;return;}
  pass.draw(ammoStart);dbg.drawCalls++;
  if(!story.flags.ammo_taken){pass.draw(ammoEnd-ammoStart,1,ammoStart);dbg.drawCalls++;}
  if(!story.flags.evidence){pass.draw(dossierEnd-dossierStart,1,dossierStart);dbg.drawCalls++;}
  pass.draw(worldVertCount-dossierEnd,1,dossierEnd);dbg.drawCalls++;
}

/* ===========================================================================
   EL TRAJE — the one mirror enemy. Its hatted silhouette mesh is built ONCE in
   LOCAL space (centered on x/z origin, feet at y=0). Each frame we bake its
   current world translation into a preallocated dynamic vertex buffer (same
   7-float layout + materials 4/5 as the static dummies) so it can lean out of
   cover and reposition. Zero per-frame allocation: all scratch is preallocated.
   =========================================================================== */
const trajeLocal=[];   // flat [x,y,z,nx,ny,nz,mat, ...] local-space verts (built once)
function tPushQuad(a,b,c,d,nx,ny,nz,mat){
  const V=(p)=>trajeLocal.push(p[0],p[1],p[2],nx,ny,nz,mat);
  V(a);V(b);V(c);V(a);V(c);V(d);
}
function tBox(x0,y0,z0,x1,y1,z1,mat){
  const A=[x0,y0,z0],B=[x1,y0,z0],C=[x1,y0,z1],D=[x0,y0,z1];
  const E=[x0,y1,z0],F=[x1,y1,z0],G=[x1,y1,z1],H=[x0,y1,z1];
  tPushQuad(E,H,G,F,0,1,0,mat); tPushQuad(A,B,C,D,0,-1,0,mat);
  tPushQuad(A,E,F,B,0,0,-1,mat);tPushQuad(D,C,G,H,0,0,1,mat);
  tPushQuad(A,D,H,E,-1,0,0,mat);tPushQuad(B,F,G,C,1,0,0,mat);
}
// NOIR FIGURE silhouette (not a stack of cubes). Built from many thin tapered
// slabs so, as a black-ink figure against white paper, it reads instantly as a
// man in a long coat and a brimmed hat: narrow tapered legs, a coat that FLARES
// out below the waist, a tapered torso, BROAD shoulders, a thin neck, and a REAL
// fedora (tapered crown + a saddle brim that dips front/back and breaks the head
// silhouette asymmetrically). Fine vertical slabs chamfer the box feel.
// A thin tapered helper: stacks short slabs whose half-width lerps top->bottom,
// giving a chamfered / tapered silhouette instead of one hard orthogonal box.
function tTaper(x,z,y0,y1,w0,w1,d0,d1,mat,steps){
  for(let s=0;s<steps;s++){
    const t0=s/steps, t1=(s+1)/steps;
    const yy0=y0+(y1-y0)*t0, yy1=y0+(y1-y0)*t1;
    const ww=w0+(w1-w0)*((t0+t1)*0.5), dd=d0+(d1-d0)*((t0+t1)*0.5);
    tBox(x-ww,yy0,z-dd, x+ww,yy1,z+dd, mat);
  }
}
// A free quad from 4 corners + a normal (for the saddle brim that can't be a box).
function tQuadN(a,b,c,d,nx,ny,nz,mat){ tPushQuad(a,b,c,d,nx,ny,nz,mat); }
// --- legs: two narrow tapered columns (reads as stance, not a block) ---
tTaper(-0.14,0, 0   ,1.00, 0.11,0.14, 0.12,0.15, 4, 4);   // left leg
tTaper( 0.14,0, 0   ,1.00, 0.11,0.14, 0.12,0.15, 4, 4);   // right leg
// --- the COAT: flares WIDE at the hem (0.50) and tapers to a narrower waist ---
tTaper(0,0, 0.72,1.32, 0.50,0.30, 0.28,0.20, 4, 9);        // coat skirt (long flaring hem, smooth)
// --- torso: narrow waist widening up toward the chest/shoulders (the V) ---
tTaper(0,0, 1.32,1.92, 0.28,0.34, 0.19,0.20, 4, 8);        // coat body (waist->chest, smooth)
// --- shoulders: the BROADEST point (the menace), a wide flat slab, slightly back ---
tBox(-0.46,1.90,-0.21, 0.46,2.04, 0.21, 4);                 // shoulder line (broad)
tTaper(0,0, 2.04,2.14, 0.40,0.22, 0.19,0.13, 4, 2);        // shoulder slope -> neck
// --- thin neck + head ---
tBox(-0.085,2.10,-0.085, 0.085,2.24, 0.085, 4);            // neck
tTaper(0,0, 2.24,2.46, 0.155,0.15, 0.15,0.145, 4, 2);     // head (under the brim)
// --- REAL FEDORA ---------------------------------------------------------------
// Tapered crown: a trapezoid pinched at the top (wider at the band, narrower up top),
// set slightly BACK so the brim tips forward over the face — the fedora read.
tTaper(0,-0.02, 2.46,2.52, 0.20,0.21, 0.19,0.20, 5, 1);    // hat band (flares slightly over the head)
tTaper(0,-0.02, 2.52,2.84, 0.21,0.145,0.20,0.145,5, 4);    // crown (pinched trapezoid)
// Saddle brim: a thin ring that DIPS at the front (-z) and back (+z) and is pulled
// ASYMMETRIC (wider / lower on the +x key-lit side) so the silhouette is lopsided —
// a fedora reads from its tilted brim, never a flat UFO disc. Built as 4 trapezoid
// wedges around the crown, each outer edge dropped below the inner (the dip).
{
  const yB=2.49;                        // brim plane at the hat band
  const iw=0.21, id=0.20;               // inner radius (meets the crown)
  const oF=0.40, oB=0.44, oLx=0.34, oRx=0.52;  // outer reach: deeper front/back, wide on +x
  const dipF=-0.10, dipB=-0.085, dipS=-0.05;   // how far each outer edge dips below the band
  const m=5;
  // FRONT wedge (toward -z): outer edge dips down over the face.
  tQuadN([-iw,yB,-id],[iw,yB,-id],[ iw,yB+dipF,-oF],[-iw,yB+dipF,-oF], 0,0.4,-0.9, m);
  tQuadN([-iw,yB,-id],[-iw,yB+dipF,-oF],[ iw,yB+dipF,-oF],[iw,yB,-id], 0,-0.4,0.9, m); // underside
  // BACK wedge (toward +z): dips down behind.
  tQuadN([-iw,yB, id],[-iw,yB+dipB, oB],[ iw,yB+dipB, oB],[iw,yB, id], 0,0.4,0.9, m);
  tQuadN([-iw,yB, id],[ iw,yB, id],[ iw,yB+dipB, oB],[-iw,yB+dipB, oB], 0,-0.4,-0.9, m); // underside
  // LEFT wedge (-x): shorter reach.
  tQuadN([-iw,yB,-id],[-iw,yB+dipS,-oLx],[-iw,yB+dipS, oLx],[-iw,yB, id], -0.9,0.3,0, m);
  tQuadN([-iw,yB,-id],[-iw,yB, id],[-iw,yB+dipS, oLx],[-iw,yB+dipS,-oLx], 0.9,-0.3,0, m);
  // RIGHT wedge (+x, the KEY-LIT side): WIDER reach -> asymmetric silhouette.
  tQuadN([ iw,yB,-id],[ iw,yB, id],[ iw,yB+dipS, oRx],[ iw,yB+dipS,-oRx], 0.9,0.3,0, m);
  tQuadN([ iw,yB,-id],[ iw,yB+dipS,-oRx],[ iw,yB+dipS, oRx],[ iw,yB, id], -0.9,-0.3,0, m);
}
const FIG_END=trajeLocal.length;   // end of the static figure verts (arm/flash follow)

// --- GUN ARM + REVOLVER (shown only when he PEEKS/FIRES; a crouch/peek pose tell).
//     Built in local space on the +x key-lit side at chest height, pointing -z
//     (toward the player/alley). writeTrajeArr lerps it out from the body by `armT`.
const ARM_START=trajeLocal.length;
{
  const m=4, ay=1.70;                   // chest height
  tBox( 0.30,ay-0.06,-0.16, 0.56,ay+0.06,-0.02, m);   // upper arm (out to the side)
  tBox( 0.44,ay-0.05,-0.42, 0.58,ay+0.05,-0.14, m);   // forearm (toward -z)
  tBox( 0.47,ay-0.035,-0.60, 0.55,ay+0.035,-0.40, m); // the revolver (barrel bar)
  tBox( 0.465,ay-0.08,-0.44, 0.555,ay-0.02,-0.36, m); // grip stub
}
const ARM_END=trajeLocal.length;
// local muzzle tip (world-baked each frame for the figure muzzle flash star). Pushed
// a little forward (-z) and up off the barrel so the white star clears the gun arm.
const FIG_MUZZLE=[0.51, 1.72, -0.74];

// --- WHITE MUZZLE-FLASH STAR (mat 7: a privileged white action-mark). A hard-edged
//     spiked star at the gun tip, scaled 0->1 by `flashT` for 1-2 frames on fire.
const FLASH_START=trajeLocal.length;
{
  const m=7, cx=FIG_MUZZLE[0], cy=FIG_MUZZLE[1], cz=FIG_MUZZLE[2]-0.04;
  // billboard-ish star in the x/y plane facing -z: alternating long/short spikes.
  const spikes=6;
  for(let s=0;s<spikes;s++){
    const a0=(s/spikes)*Math.PI*2, a1=((s+0.5)/spikes)*Math.PI*2, a2=((s+1)/spikes)*Math.PI*2;
    const R=0.30, r=0.10;               // long spike / inner notch (unit; scaled per-frame)
    const p0=[cx+Math.cos(a0)*R, cy+Math.sin(a0)*R, cz];
    const p1=[cx+Math.cos(a1)*r, cy+Math.sin(a1)*r, cz];
    const p2=[cx+Math.cos(a2)*R, cy+Math.sin(a2)*R, cz];
    tPushQuad(p0,p1,[cx,cy,cz],[cx,cy,cz], 0,0,-1, m);  // degenerate-safe tri as quad
    tPushQuad(p1,p2,[cx,cy,cz],[cx,cy,cz], 0,0,-1, m);
  }
}
const FLASH_END=trajeLocal.length;

const TRAJE_V=trajeLocal.length/7;
const trajeArr=new Float32Array(trajeLocal.length);
const corpseArr=new Float32Array(trajeLocal.length);
let corpseVisible=false;   // dynamic VB mirror
// local AABB half-extents (for building the world collider each frame). Matched to the
// VISIBLE silhouette so hits are PRECISE: X covers the broad shoulders / coat (0.48),
// Z is TIGHT to the figure's shallow depth (0.24) so you can't tag the air in front of
// or behind him, and the top rides the hat crown (2.86), dropping with the crouch. This
// is the hitbox fix — the old 0.46/0.46 box overhung the thin figure in Z (the floating
// blood the user saw) and under-covered the new broad shoulders in X.
const TRAJE_HALF_X=0.48, TRAJE_HALF_Z=0.24, TRAJE_TOP=2.86;
// per-frame visual pose state (visual ONLY — never touches FSM/peek/aggro TIMING):
//   crouch 0..1 (ducked behind cover), armT 0..1 (gun arm extended), flashT 0..1 (muzzle star)
const trajePose={yaw:0,fall:0,crouch:0, armT:0, flashT:0,x:0,z:0,drop:0,hitDrop:0,fireKick:0};
function trajeDrop(){return trajePose.crouch*.42+trajePose.hitDrop;}
// bake local verts + current world offset (tx,tz) into trajeArr (no alloc). Applies
// the visual pose: a crouch lowers the whole figure; the arm verts swing out by armT;
// the flash-star verts collapse to a point unless flashT>0.
function writeTrajeArr(tx,tz){
  const crouchDrop=trajeDrop();
  trajePose.x=tx;trajePose.z=tz;trajePose.drop=crouchDrop;
  const c=Math.cos(trajePose.yaw),sn=Math.sin(trajePose.yaw);
  const cf=Math.cos(trajePose.fall),sf=Math.sin(trajePose.fall);
  const armT=trajePose.armT, flashT=trajePose.flashT*flashScale(preferences);
  for(let i=0;i<TRAJE_V;i++){
    const o=i*7, s=trajeLocal;
    const vend=o;                            // this vert's float offset
    let lx=s[o], ly=s[o+1], lz=s[o+2];
    // ARM: tuck in toward the body (-x, +z) when not extended (armT->0 hides it inside).
    if(vend>=ARM_START && vend<ARM_END){
      lx = lx - (1.0-armT)*0.30;             // slides back into the torso when tucked
      lz = lz + (1.0-armT)*0.22+trajePose.fireKick*.12;
      ly += trajePose.fireKick*.06-(1-armT)*.10;
    }
    // FLASH star: collapse toward its center (invisible) unless firing this frame.
    if(vend>=FLASH_START && vend<FLASH_END){
      const cx=FIG_MUZZLE[0], cy=FIG_MUZZLE[1], cz=FIG_MUZZLE[2]-0.04;
      lx = cx + (lx-cx)*flashT;
      ly = cy + (ly-cy)*flashT;
      lz = cz + (lz-cz)*flashT;
    }
    const y=ly-crouchDrop, z=y*sf+lz*cf, nz=s[o+4]*sf+s[o+5]*cf;
    trajeArr[o]  =lx*c+z*sn+tx;
    trajeArr[o+1]=y*cf-lz*sf+.34*sf;
    trajeArr[o+2]=-lx*sn+z*c+tz;
    trajeArr[o+3]=s[o+3]*c+nz*sn;trajeArr[o+4]=s[o+4]*cf-s[o+5]*sf;trajeArr[o+5]=-s[o+3]*sn+nz*c;trajeArr[o+6]=s[o+6];
  }
}
void FIG_END; void tQuadN;

// El Traje runtime state + its hit collider (reused every frame; registered in
// `colliders` so the existing hitscan/rayBox logic sees it like any other box).
const traje={
  id:"el_traje",patrolIndex:0,replan:0,lastPlanX:0,lastPlanZ:0,burst:0,shots:0,
  hp:T.TRAJE_HP,
  alive:true,
  x:T.TRAJE_START_Z*0, z:T.TRAJE_START_Z, // world position (y feet=0)
  leanDir:0,             // -1 / +1 : which side it leans toward to expose
  lean:0,                // 0 hidden .. 1 fully exposed (drives the visible tell)
  state:"patrol",        // patrol | hunt | aim | cover | recover | reload
  stateT:0,              // timer within state
  fireTimer:0,           // its own fire cooldown
  canSee:false,          // LOS to player this frame
  aggressive:false,      // reload-punish trigger active
  peekTimer:0,           // remaining expose time this peek
  cooldown:0,            // remaining hide time before next peek
  deathT:0,              // death animation timer (silhouette drops)
  flinch:0,              // 0..1 hit-flinch amount (staggers the silhouette back; decays)
  exposure:1,            // SHADOW=STEALTH: litLevel at HIS chest (0=he's hidden in shadow, 1=lit/readable)
  acquired:false,
  perception:createPerception(), ammo:T.AI_MAGAZINE,
  attackCue:createAttackCue(), reaction:EMPTY_REACTION,
  route:[], routeIdx:0, stepDistance:0, sightT:0, reloadChime:0,
  muzzle:0,              // >0 for 1-2 frames after HE fires -> drives the white flash star (visual)
};
// its hit box (mutated in place every frame; never reallocated)
const trajeCol={min:[0,0,0],max:[0,0,0],mat:4,blood:true,isTraje:true};
colliders.push(trajeCol);
// cover anchor points El Traje uses (taken from the alley cover geometry). It
// hides just behind each and leans out to one side. Precomputed once.
const trajeCover=COVER_SPOTS.map(([x,z])=>({x,z}));

const navBounds={minX:-AW+.4,maxX:AW-.4,minZ:-3.5,maxZ:AL-.4};
function enemyWalkable(x,z){
  if(x<navBounds.minX||x>navBounds.maxX||z<navBounds.minZ||z>navBounds.maxZ)return false;
  const r=T.AI_BODY_RADIUS;
  return !colliders.some(c=>c!==trajeCol&&c.mat!==0&&c.min[1]<2.4&&c.max[1]>.05&&
    x+r>c.min[0]&&x-r<c.max[0]&&z+r>c.min[2]&&z-r<c.max[2]);
}
function trajeLeanOffset(){
  return traje.leanDir*T.AI_LEAN_DIST*traje.lean;
}

/* CPU mirror of the world-shader light rig. The live circuit, shared authored
   occluders and actor shadow proxy determine exposure and viewmodel lighting. */
// One shared sample function; the actor never shadows its own perception sample.
const actorShadowBox=new Float32Array(6);
const playerLight=new Float32Array(4);
function litLevel(wx,wy,wz,ignoreActor=false,out=null){
  let actor=null;
  if(traje.alive&&!ignoreActor){
    const h=(TRAJE_TOP-trajePose.drop)*.5;
    actorShadowBox[0]=trajePose.x;
    actorShadowBox[1]=h; actorShadowBox[2]=trajePose.z;
    actorShadowBox[3]=.34;actorShadowBox[4]=h;actorShadowBox[5]=.34;
    actor=actorShadowBox;
  }
  return sampleLight(wx,wy,wz,actor,out,activeLights);
}
// expose for the stealth follow-up pass + console probing / tests.
if(typeof window!=="undefined"){ window.litLevel=litLevel; }

/* ===========================================================================
   SHADOW = STEALTH — exposure helpers (built ON TOP of litLevel()).
   `exposure(x,y,z)` = how LIT/visible a point is, shaped by STEALTH_EXPOSE_GAMMA
   (gamma>1 means a toe in the shadow already helps; you must be well into the
   light to read as fully exposed). 0 = hidden in a black pool, 1 = fully lit.
   Zero per-frame allocation: pure math over the no-alloc litLevel().
   =========================================================================== */
function exposureAt(wx,wy,wz,ignoreActor=false,out=null){
  const lit=litLevel(wx,wy,wz,ignoreActor,out);               // 0..1 raw from the shared rig/SDF
  return Math.pow(lit, T.STEALTH_EXPOSE_GAMMA); // shaped exposure
}
// LOS uses the same colliders as hitscan. Planning rays target remembered
// positions only; actual player coordinates are reserved for sensory queries.
const _tLOSo=V3(), _tLOSd=V3();
const TRAJE_EYE_Y=1.55;
function trajeHasLOSAt(tx,ty,tz,leanOffX,eyeY,offsetZ=0){
  const ex=traje.x+leanOffX, ez=traje.z+offsetZ;
  const dx=tx-ex, dy=ty-eyeY, dz=tz-ez;
  const dist=Math.hypot(dx,dy,dz);
  if(dist<.001)return true;
  _tLOSo[0]=ex;_tLOSo[1]=eyeY;_tLOSo[2]=ez;
  _tLOSd[0]=dx/dist;_tLOSd[1]=dy/dist;_tLOSd[2]=dz/dist;
  for(const c of colliders){
    if(c===trajeCol||c.mat===0)continue;
    const r=rayBox(_tLOSo,_tLOSd,c.min,c.max);
    if(r.hit&&r.t>.05&&r.t<dist-.15)return false;
  }
  return true;
}
function reactionPose(leanOffX){
  const x=traje.x+leanOffX,z=traje.z;
  return actorPose(x,z,trajePose.crouch,traje.reaction,traje.flinch,
    (px,pz)=>clearSegment(x,z,px,pz,enemyWalkable));
}
function trajeHasLOS(leanOffX){
  const pose=reactionPose(leanOffX);
  return trajeHasLOSAt(...player.pos,pose.x-traje.x,TRAJE_EYE_Y-pose.drop,pose.z-traje.z);
}
function hearPlayer(type){
  if(!traje.alive||player.dead)return;
  hear(traje.perception,{type,x:player.pos[0],y:player.pos[1],z:player.pos[2]},
    traje.x,traje.z,!trajeHasLOS(trajeLeanOffset()));
}
function refreshPerception(dt){
  traje.canSee=trajeHasLOS(trajeLeanOffset());
  traje.acquired=observe(traje.perception,{
    los:traje.canSee,distance:Math.hypot(player.pos[0]-traje.x,player.pos[2]-traje.z),
    exposure:player.exposure,flash:gun.muzzle>0,reload:!isWeaponReady(gun),
    x:player.pos[0],y:player.pos[1],z:player.pos[2],
  },dt);
  traje.aggressive=knowsReload(traje.perception);
  traje.sightT=traje.acquired?traje.sightT+dt:0;
}
// Planning gets only actual observations recorded by perception. Every route
// passes through the same geometry used for collision and rays.
function setEnemyRoute(x,z,state){
  const route=findRoute(traje.x,traje.z,x,z,enemyWalkable,navBounds);
  if(!route.length)return false;
  traje.route=route;traje.routeIdx=0;traje.state=state;traje.stateT=0;
  traje.lean=0;cancelAttackCue(traje.attackCue);
  return true;
}
function planHunt(){
  const p=traje.perception;
  if(!p.hasLast)return false;
  const candidates=pursuitCandidates(traje.x,traje.z,p.lastX,p.lastZ,traje.aggressive,enemyWalkable,
    (x,z,tx,tz)=>trajeHasLOSAt(tx,p.lastY,tz,x-traje.x,TRAJE_EYE_Y,z-traje.z));
  for(const candidate of candidates){
    if(setEnemyRoute(candidate.x,candidate.z,"hunt")){
      traje.lastPlanX=p.lastX;traje.lastPlanZ=p.lastZ;traje.replan=PRESSURE.replan;
      return true;
    }
  }
  return false;
}
const PATROLS={
  el_traje:[[1.8,29],[-2.1,18],[1.8,9],[-1.9,16],[2.7,29]],
  hunter:[[3.4,51.6],[3.4,48.7],[-2.5,45.5],[2.0,34],[-2.0,27],[-3.4,51.6],[-3.6,56]],
};
function planPatrol(){
  const points=PATROLS[traje.id];
  for(let i=0;i<points.length;i++){
    const point=points[traje.patrolIndex++%points.length];
    if(Math.hypot(point[0]-traje.x,point[1]-traje.z)>.8&&setEnemyRoute(...point,"patrol"))return;
  }
  enterRecovery(.25);
}
function enterRecovery(time=PRESSURE.recovery){
  traje.state="recover";traje.stateT=0;traje.cooldown=time;
  traje.lean=0;cancelAttackCue(traje.attackCue);
}
// After a short firing burst, duck behind nearby geometry if possible. This
// selects actual cover rather than endlessly shuffling around a single anchor.
function seekCover(){
  const p=traje.perception;
  if(!p.hasLast)return false;
  const spots=[];
  for(const cv of trajeCover){
    const dz=cv.z>=p.lastZ?1:-1;
    for(const dx of [0,-1.35,1.35]){
      const x=cv.x+dx,z=cv.z+dz*1.25;
      const distance=Math.hypot(x-traje.x,z-traje.z);
      if(distance<.85||distance>6||!enemyWalkable(x,z))continue;
      if(trajeHasLOSAt(p.lastX,p.lastY,p.lastZ,x-traje.x,TRAJE_EYE_Y-.4,z-traje.z))continue;
      spots.push({x,z,distance});
    }
  }
  spots.sort((a,b)=>a.distance-b.distance);
  return spots.some(cv=>setEnemyRoute(cv.x,cv.z,"cover"));
}
function chooseIntent(){
  const p=traje.perception;
  const distance=p.hasLast?Math.hypot(p.lastX-traje.x,p.lastZ-traje.z):Infinity;
  return combatIntent({contact:traje.acquired&&traje.canSee,hasLast:p.hasLast,distance,
    reloadingEvidence:traje.aggressive,ammo:traje.ammo});
}
function beginAim(){
  traje.state="aim";traje.stateT=0;traje.burst=0;
  traje.lean=0;cancelAttackCue(traje.attackCue);
}
function beginEnemyReload(){
  traje.state="reload";traje.stateT=0;traje.reloadChime=0;
  cancelAttackCue(traje.attackCue);
}
function chooseNext(){
  const intent=chooseIntent();
  if(intent==="reload"){if(!seekCover())beginEnemyReload();return;}
  if(intent==="aim"){beginAim();return;}
  if(intent==="hunt"&&planHunt())return;
  planPatrol();
}
function enemyAudio(){
  const x=traje.x-player.pos[0],z=traje.z-player.pos[2];
  const distance=Math.hypot(x,z);
  return {distance,pan:(x*cam.right[0]+z*cam.right[2])/Math.max(1,distance)};
}
// fire one hitscan shot at the player; accuracy roll decides hit. On a hit, deal
// 1 HP, red flash + camera hit-react. Always spit a muzzle spark off the Traje.
function trajeFire(){
  if(!trajeHasLOS(trajeLeanOffset())||!traje.acquired||traje.ammo<=0)return false;
  // Shadows lower accuracy; distance and evidence of reload matter too.
  const acc=hitChance(player.exposure,Math.hypot(player.pos[0]-traje.x,player.pos[2]-traje.z),traje.aggressive);
  // muzzle spark at the leaned-out chest so the shot reads
  const pose=reactionPose(trajeLeanOffset());
  const mx=pose.x,my=TRAJE_EYE_Y-pose.drop,mz=pose.z;
  for(let i=0;i<4;i++){
    addSpark(mx,my,mz,(Math.random()*2-1)*2.5,Math.random()*2+1,(Math.random()*2-1)*2.5,0.12+Math.random()*0.1);
  }
  traje.ammo--;traje.shots++;traje.burst++;metrics.enemyShots++;
  trajePose.fireKick=1;
  traje.muzzle=T.MUZZLE_TIME;
  const sx=mx-player.pos[0],sz=mz-player.pos[2];
  const distance=Math.hypot(sx,sz);
  sound.shot((sx*cam.right[0]+sz*cam.right[2])/Math.max(1,distance),distance);
  if(Math.random()<=acc){ hitPlayer(); }
  else {
    enemyMissImpact(mx,my,mz);
  }
  return true;
}
function enemyMissImpact(mx,my,mz){
  const ox=player.pos[0]-mx,oz=player.pos[2]-mz,len=Math.hypot(ox,oz)||1;
  const side=(Math.random()<.5?-1:1)*(.7+Math.random()*.45);
  const dx=ox+oz/len*side,dz=oz-ox/len*side,dy=player.pos[1]-my-.18;
  const n=Math.hypot(dx,dy,dz)||1,o=[mx,my,mz],d=[dx/n,dy/n,dz/n];
  let nearest=null,mat=1;
  for(const c of colliders){
    if(c.isTraje)continue;
    const r=rayBox(o,d,c.min,c.max);
    if(r.hit&&r.t>.05&&(!nearest||r.t<nearest.t)){nearest=r;mat=c.mat;}
  }
  if(nearest)spawnEnvImpact(nearest.px,nearest.py,nearest.pz,nearest.nx,nearest.ny,nearest.nz,mat);
}
// FSM + motion. dt-driven. Called from the main loop while the match is live.
function updateTraje(dt){
  player.exposure=exposureAt(player.pos[0],player.pos[1]-T.EYE_HEIGHT+T.STEALTH_CHEST_Y,player.pos[2],false,playerLight);
  if(!traje.alive){
    // death: silhouette drops; keep it collider-less so shots pass through.
    traje.deathT+=dt;
    traje.lean=Math.max(0,traje.lean-dt*4);
    traje.muzzle=0; trajePose.flashT=0;
    trajePose.armT=Math.max(0,trajePose.armT-dt*4);
    trajePose.crouch=Math.min(1,trajePose.crouch+dt*3);   // crumples in place
    trajePose.hitDrop=Math.max(0,trajePose.hitDrop-dt*.4);
    trajePose.fireKick=0;
    trajePose.fall=Math.min(Math.PI/2,traje.deathT*3.8);
    writeTrajeArr(trajePose.x,trajePose.z);
    return;
  }
  if(player.dead){traje.muzzle=0;trajePose.flashT=0;writeTrajeArr(trajePose.x,trajePose.z);return;}
  if(traje.flinch>0)traje.flinch=Math.max(0,traje.flinch-dt/T.TRAJE_FLINCH_TIME);
  traje.exposure=exposureAt(traje.x+trajeLeanOffset(),TRAJE_EYE_Y-trajePose.crouch*.42,traje.z,true);
  traje.fireTimer=Math.max(0,traje.fireTimer-dt);
  traje.stateT+=dt;
  refreshPerception(dt);
  traje.replan=Math.max(0,traje.replan-dt);
  if(traje.state==="aim"||traje.state==="peek")updateAim(dt);
  else if(traje.state==="hunt"||traje.state==="patrol"||traje.state==="cover")updateEnemyMove(dt);
  else if(traje.state==="reload")updateEnemyReload();
  else if(traje.state==="recover"||traje.state==="stalk"){
    if(traje.stateT>=traje.cooldown)chooseNext();
  }
  // Face remembered evidence, or the actual route while moving without it.
  const p=traje.perception;
  const facing=p.hasLast?[p.lastX,p.lastZ]:traje.route[traje.routeIdx];
  if(facing&&Math.hypot(facing[0]-traje.x,facing[1]-traje.z)>.05){
    const target=Math.atan2(traje.x-facing[0],traje.z-facing[1]);
    const delta=Math.atan2(Math.sin(target-trajePose.yaw),Math.cos(target-trajePose.yaw));
    trajePose.yaw+=delta*Math.min(1,dt*12);
  }
  updateTrajePose(dt);
}
function updateTrajePose(dt){
  // Pose is presentation only, driven by cover/reload, aim and windup.
  if(traje.muzzle>0)traje.muzzle=Math.max(0,traje.muzzle-dt);
  // Crouch in cover, stand to aim; smooth the transitions.
  let crouchTarget;
  if(traje.state==="aim"||traje.state==="peek")crouchTarget=0;
  else if(traje.state==="cover"||traje.state==="reload")crouchTarget=.95;
  else crouchTarget=.26;
  trajePose.crouch += (crouchTarget - trajePose.crouch)*Math.min(1, dt*9);
  // Raise the arm before a shot; the cue can still cancel.
  if(traje.state!=="aim"&&traje.state!=="peek")cancelAttackCue(traje.attackCue);
  const cue=traje.attackCue;
  let armTarget=traje.state==="aim"?.45:traje.state==="reload"?0:.22;
  if(cue.active)armTarget=.72+.28*Math.min(1,cue.elapsed/T.AI_WINDUP_TIME);
  if(traje.muzzle>0)armTarget=1;
  trajePose.fireKick=Math.max(0,trajePose.fireKick-dt*5);
  trajePose.armT += (armTarget - trajePose.armT)*Math.min(1, dt*14);
  // flash star: hard on for the muzzle window, else off (no smoothing -> 1-2 frames).
  trajePose.flashT = traje.muzzle>0 ? 1 : 0;

  // A shared bounded presentation pose avoids the old mismatch where a
  // flinching enemy's blood and collider remained in his unleaned position.
  const pose=reactionPose(trajeLeanOffset());
  trajePose.hitDrop=pose.drop-trajePose.crouch*.42;
  writeTrajeArr(pose.x,pose.z);
  updateTrajeCollider();
}
function updateAim(dt){
  const react=traje.aggressive?T.AI_REACTION*.75:T.AI_REACTION;
  const eligible=traje.ammo>0&&traje.canSee&&traje.acquired&&traje.sightT>=react&&
    traje.stateT>=react&&traje.fireTimer<=0&&traje.flinch<.7;
  if(!traje.canSee||!traje.acquired){
    cancelAttackCue(traje.attackCue);chooseNext();return;
  }
  if(!traje.attackCue.active&&chooseIntent()==="hunt"&&planHunt())return;
  if(advanceAttackCue(traje.attackCue,dt,eligible,T.AI_WINDUP_TIME)==="fire"&&trajeFire()){
    traje.fireTimer=T.AI_FIRE_COOLDOWN;
    if(traje.ammo===0){if(!seekCover())beginEnemyReload();return;}
    if(traje.burst>=PRESSURE.burst){
      if(traje.aggressive){if(!planHunt())enterRecovery(.25);}
      else if(!seekCover())enterRecovery();
    }
  }
}
function updateEnemyReload(){
  const chime=Math.floor(traje.stateT/.55);
  if(chime!==traje.reloadChime){
    traje.reloadChime=chime;
    const {pan,distance}=enemyAudio();
    if(distance<18)sound.cue("index",null,pan,distance);
  }
  if(traje.stateT>=T.AI_RELOAD_TIME){traje.ammo=T.AI_MAGAZINE;chooseNext();}
}
function updateEnemyMove(dt){
  const intent=chooseIntent();
  const covering=traje.state==="cover";
  if(!covering&&intent==="aim"){beginAim();return;}
  if(covering&&traje.ammo>0&&traje.aggressive&&traje.acquired&&traje.canSee){
    if(intent==="aim"){beginAim();return;}
    if(planHunt())return;
  }
  if(!covering&&intent==="reload"){if(!seekCover())beginEnemyReload();return;}
  const p=traje.perception;
  const moved=Math.hypot(p.lastX-traje.lastPlanX,p.lastZ-traje.lastPlanZ);
  if(!covering&&intent==="hunt"&&traje.replan<=0&&(traje.state==="patrol"||moved>1.6)){
    if(!planHunt())traje.replan=PRESSURE.replan;
  }
  const waypoint=traje.route[traje.routeIdx];
  if(!waypoint){if(covering&&traje.ammo===0)beginEnemyReload();else chooseNext();return;}
  const dx=waypoint[0]-traje.x,dz=waypoint[1]-traje.z,d=Math.hypot(dx,dz);
  const speed=traje.aggressive?PRESSURE.rushSpeed:traje.state==="patrol"?PRESSURE.patrolSpeed:PRESSURE.approachSpeed;
  const step=Math.min(d,speed*dt);
  if(d>.001){
    const nx=traje.x+dx/d*step,nz=traje.z+dz/d*step;
    // No body phasing through the player, but no privileged planning on their
    // hidden position either. Avoid only an actual imminent physical overlap.
    if(Math.hypot(nx-player.pos[0],nz-player.pos[2])<.83){
      if(traje.acquired&&traje.canSee)beginAim();else enterRecovery(.25);
      return;
    }
    traje.x=nx;traje.z=nz;traje.stepDistance+=step;
    if(traje.stepDistance>=1.05){
      traje.stepDistance-=1.05;
      const {pan,distance}=enemyAudio();
      if(distance<25)sound.footstep(pan,.23/(1+distance*.10));
    }
  }
  if(d<=step+.001)traje.routeIdx++;
  if(traje.routeIdx>=traje.route.length){
    if(covering&&traje.ammo===0)beginEnemyReload();
    else if(covering)enterRecovery(.3);
    else if(intent==="patrol")planPatrol();
    else if(traje.acquired&&traje.canSee)beginAim();
    else {
      // Sweep the last-known location from another angle, not the live player.
      if(!planHunt())planPatrol();
    }
  }
}
// mutate the shared hit box in place (no alloc) around the Traje's leaned pos. The
// collider tracks the VISIBLE pose: the crouch lowers the mesh, so the hittable top
// drops by the same crouchDrop writeTrajeArr applies — a shot at his ducked
// silhouette registers, and you can't tag the air above a crouched figure.
function updateTrajeCollider(){
  const cx=trajePose.x,cz=trajePose.z;
  const crouchDrop=trajePose.drop;
  const sn=Math.abs(Math.sin(trajePose.yaw)),co=Math.abs(Math.cos(trajePose.yaw));
  const hx=co*TRAJE_HALF_X+sn*TRAJE_HALF_Z,hz=sn*TRAJE_HALF_X+co*TRAJE_HALF_Z;
  trajeCol.min[0]=cx-hx; trajeCol.min[1]=0;                   trajeCol.min[2]=cz-hz;
  trajeCol.max[0]=cx+hx; trajeCol.max[1]=TRAJE_TOP-crouchDrop; trajeCol.max[2]=cz+hz;
}
// put El Traje back at the start of the encounter (reused by resetEncounter).
function resetTraje(id="el_traje"){
  traje.id=id;traje.patrolIndex=0;traje.replan=0;traje.burst=0;traje.shots=0;
  traje.hp=T.TRAJE_HP; traje.alive=true;
  traje.x=id==="hunter"?3.4:0; traje.z=id==="hunter"?54.3:T.TRAJE_START_Z;
  traje.leanDir=0; traje.lean=0;
  traje.fireTimer=0; traje.canSee=false; traje.aggressive=false;
  traje.peekTimer=0; traje.cooldown=PRESSURE.recovery; traje.deathT=0;
  resetPerception(traje.perception);
  traje.ammo=T.AI_MAGAZINE;traje.acquired=false;traje.sightT=0;
  traje.flinch=0;traje.stepDistance=0;traje.reloadChime=0;
  traje.reaction=EMPTY_REACTION;cancelAttackCue(traje.attackCue);
  traje.route=[];traje.routeIdx=0;
  planPatrol();
  traje.muzzle=0;
  trajePose.yaw=0;trajePose.fall=0;trajePose.crouch=.26; trajePose.armT=0; trajePose.flashT=0; trajePose.hitDrop=0;trajePose.fireKick=0;
  writeTrajeArr(traje.x, traje.z);
  updateTrajeCollider();
}

/* ===========================================================================
   WEBGPU BOOT
   =========================================================================== */
let device,ctx,fmt,depthTex,shadowTex,shadowView;
// offscreen scene color target (the whole scene renders here first; the post pass
// reads it and writes the inked result to the swapchain). rgba16float keeps the
// light values and blood chroma intact before the tonal post-processing.
let sceneTex,sceneView;
const SCENE_FMT="rgba16float";
const SHADOW_SZ=2048;

async function boot(){
  if(!navigator.gpu){fail("WebGPU no disponible. Usa un Chrome/Edge reciente (chrome://flags → WebGPU).");return false;}
  let adapter;
  try{adapter=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});}catch(e){}
  if(!adapter){fail("Sin adaptador WebGPU. Activa la aceleración por hardware / actualiza los drivers de la GPU.");return false;}
  device=await adapter.requestDevice();
  device.addEventListener("uncapturederror", e=>console.error("WEBGPU:", e.error.message));
  device.lost.then(info=>{if(info.reason!=="destroyed")fail("Dispositivo GPU perdido: "+info.message);});
  ctx=cvs.getContext("webgpu");
  fmt=navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({device,format:fmt,alphaMode:"opaque"});
  buildPipelines();
  resize();
  return true;
}

/* ---- shared uniform buffers (allocated once, written per-frame) ---- */
let uboScene,uboShadow,worldVB,bloodVB,attachVB,sparkVB,gunVB,quadVB,trajeVB,corpseVB,postUBO;
const postData=new Float32Array(4);   // frame, invW, invH, time
const SCENE_FLOATS=  // viewProj(16)+lightVP(16)+lightDir(4)+camPos(4)+params(4)+traje(4)
  16+16+4+4+4+4;
const sceneData=new Float32Array(SCENE_FLOATS);
const shadowData=new Float32Array(16);

/* ---------------------------------------------------------------------------
   PIPELINES
   ------------------------------------------------------------------------ */
let worldPipe,shadowPipe,bloodPipe,sparkPipe,gunPipe,postPipe;
let worldBG,shadowBG,gunBG,sampComp;
let postBG,postBGL,sampLin;
let gunUBO;

function buildPipelines(){
  uboScene=device.createBuffer({size:SCENE_FLOATS*4,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  uboShadow=device.createBuffer({size:16*4,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  // aligned uniform slice for the viewmodel transform and sampled light.
  gunUBO=device.createBuffer({size:256,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  postUBO=device.createBuffer({size:4*4,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});

  worldVB=device.createBuffer({size:worldVerts.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  device.queue.writeBuffer(worldVB,0,worldVerts);
  // El Traje dynamic mesh (same 7-float layout as the world) — rewritten each frame
  corpseVB=device.createBuffer({size:corpseArr.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  trajeVB=device.createBuffer({size:trajeArr.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});

  // blood VB: BLOOD_MAX quads * 6 verts? No — we instance by drawing 6 verts per point
  // using per-instance data. Simpler: store point attribs, draw 6*count verts via instancing.
  bloodVB=device.createBuffer({size:T.BLOOD_MAX*BLOOD_STRIDE*4,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  // ATTACHED blood: decals that stick to El Traje (stored figure-local, re-baked to
  // world each frame so they MOVE WITH HIM). Shares the blood shader; own small VB.
  attachVB=device.createBuffer({size:ATTACH_MAX*BLOOD_STRIDE*4,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  sparkVB=device.createBuffer({size:T.SPARK_MAX*SPARK_STRIDE*4,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  gunVB=device.createBuffer({size:GUN_MAX_FLOATS*4,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});

  sampComp=device.createSampler({compare:"less"});
  sampLin=device.createSampler({magFilter:"linear",minFilter:"linear"});

  // shadow texture
  shadowTex=device.createTexture({size:[SHADOW_SZ,SHADOW_SZ,1],format:"depth32float",
    usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
  shadowView=shadowTex.createView();

  const worldMod=device.createShaderModule({code:worldWGSL});
  const shadowMod=device.createShaderModule({code:shadowWGSL});
  const bloodMod=device.createShaderModule({code:bloodWGSL});
  const sparkMod=device.createShaderModule({code:sparkWGSL});
  const gunMod=device.createShaderModule({code:gunWGSL});
  const postMod=device.createShaderModule({code:postWGSL});

  // ---- world pipeline ----
  const worldBGL=device.createBindGroupLayout({entries:[
    {binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,buffer:{type:"uniform"}},
    {binding:1,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:"depth"}},
    {binding:2,visibility:GPUShaderStage.FRAGMENT,sampler:{type:"comparison"}},
  ]});
  worldPipe=device.createRenderPipeline({
    layout:device.createPipelineLayout({bindGroupLayouts:[worldBGL]}),
    vertex:{module:worldMod,entryPoint:"vs",buffers:[{arrayStride:7*4,attributes:[
      {shaderLocation:0,offset:0,format:"float32x3"},
      {shaderLocation:1,offset:12,format:"float32x3"},
      {shaderLocation:2,offset:24,format:"float32"},
    ]}]},
    fragment:{module:worldMod,entryPoint:"fs",targets:[{format:SCENE_FMT}]},
    primitive:{topology:"triangle-list",cullMode:"back"},
    depthStencil:{format:"depth24plus",depthWriteEnabled:true,depthCompare:"less"},
  });

  // ---- shadow pipeline (depth only) ----
  const shadowBGL=device.createBindGroupLayout({entries:[
    {binding:0,visibility:GPUShaderStage.VERTEX,buffer:{type:"uniform"}}]});
  shadowPipe=device.createRenderPipeline({
    layout:device.createPipelineLayout({bindGroupLayouts:[shadowBGL]}),
    vertex:{module:shadowMod,entryPoint:"vs",buffers:[{arrayStride:7*4,attributes:[
      {shaderLocation:0,offset:0,format:"float32x3"}]}]},
    primitive:{topology:"triangle-list",cullMode:"none"},
    depthStencil:{format:"depth32float",depthWriteEnabled:true,depthCompare:"less"},
  });

  const blend={color:{srcFactor:"src-alpha",dstFactor:"one-minus-src-alpha",operation:"add"},
               alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha",operation:"add"}};
  const addBlend={color:{srcFactor:"src-alpha",dstFactor:"one",operation:"add"},
                  alpha:{srcFactor:"one",dstFactor:"one",operation:"add"}};

  // ---- blood pipeline (instanced quads, 6 verts) ----
  bloodPipe=device.createRenderPipeline({
    layout:device.createPipelineLayout({bindGroupLayouts:[worldBGL]}),
    vertex:{module:bloodMod,entryPoint:"vs",buffers:[{arrayStride:BLOOD_STRIDE*4,stepMode:"instance",attributes:[
      {shaderLocation:0,offset:0,format:"float32x3"},   // center
      {shaderLocation:1,offset:12,format:"float32"},    // size
      {shaderLocation:2,offset:16,format:"float32"},    // seed
      {shaderLocation:3,offset:20,format:"float32x3"},  // normal
    ]}]},
    fragment:{module:bloodMod,entryPoint:"fs",targets:[{format:SCENE_FMT,blend}]},
    primitive:{topology:"triangle-list",cullMode:"none"},
    depthStencil:{format:"depth24plus",depthWriteEnabled:false,depthCompare:"less-equal"},
  });

  // ---- spark pipeline ----
  sparkPipe=device.createRenderPipeline({
    layout:device.createPipelineLayout({bindGroupLayouts:[worldBGL]}),
    vertex:{module:sparkMod,entryPoint:"vs",buffers:[{arrayStride:SPARK_STRIDE*4,stepMode:"instance",attributes:[
      {shaderLocation:0,offset:0,format:"float32x3"},  // center
      {shaderLocation:1,offset:12,format:"float32"},   // size
      {shaderLocation:2,offset:16,format:"float32"},   // life
      {shaderLocation:3,offset:20,format:"float32"},   // particle material kind
    ]}]},
    fragment:{module:sparkMod,entryPoint:"fs",targets:[{format:SCENE_FMT,blend:addBlend}]},
    primitive:{topology:"triangle-list",cullMode:"none"},
    depthStencil:{format:"depth24plus",depthWriteEnabled:false,depthCompare:"less-equal"},
  });

  // ---- gun pipeline (own depth, drawn last, cleared depth) ----
  const gunBGL=device.createBindGroupLayout({entries:[
    {binding:0,visibility:GPUShaderStage.VERTEX|GPUShaderStage.FRAGMENT,
     buffer:{type:"uniform",hasDynamicOffset:true}}]});
  // Gun draws LAST, straight to the SWAPCHAIN (after the ink post pass), so the
  // viewmodel has an independent material response to sampled scene light.
  gunPipe=device.createRenderPipeline({
    layout:device.createPipelineLayout({bindGroupLayouts:[gunBGL]}),
    vertex:{module:gunMod,entryPoint:"vs",buffers:[{arrayStride:7*4,attributes:[
      {shaderLocation:0,offset:0,format:"float32x3"},
      {shaderLocation:1,offset:12,format:"float32x3"},
      {shaderLocation:2,offset:24,format:"float32"},
    ]}]},
    fragment:{module:gunMod,entryPoint:"fs",targets:[{format:fmt}]},
    primitive:{topology:"triangle-list",cullMode:"back"},
    depthStencil:{format:"depth24plus",depthWriteEnabled:true,depthCompare:"less"},
  });
  // ---- post-process pipeline (fullscreen ink pass -> swapchain) ----
  postBGL=device.createBindGroupLayout({entries:[
    {binding:0,visibility:GPUShaderStage.FRAGMENT,buffer:{type:"uniform"}},
    {binding:1,visibility:GPUShaderStage.FRAGMENT,texture:{sampleType:"float"}},
    {binding:2,visibility:GPUShaderStage.FRAGMENT,sampler:{type:"filtering"}},
  ]});
  postPipe=device.createRenderPipeline({
    layout:device.createPipelineLayout({bindGroupLayouts:[postBGL]}),
    vertex:{module:postMod,entryPoint:"vs"},
    fragment:{module:postMod,entryPoint:"fs",targets:[{format:fmt}]},
    primitive:{topology:"triangle-list"},
  });

  shadowBG=device.createBindGroup({layout:shadowBGL,entries:[{binding:0,resource:{buffer:uboShadow}}]});
  gunBG=device.createBindGroup({layout:gunBGL,entries:[
    {binding:0,resource:{buffer:gunUBO,offset:0,size:160}}]});
  rebuildWorldBG();
}
function rebuildWorldBG(){
  worldBG=device.createBindGroup({layout:worldPipe.getBindGroupLayout(0),entries:[
    {binding:0,resource:{buffer:uboScene}},
    {binding:1,resource:shadowView},
    {binding:2,resource:sampComp},
  ]});
}

/* ---------------------------------------------------------------------------
   PARTICLE / BLOOD POOLS (pre-allocated typed arrays — zero per-frame alloc)
   ------------------------------------------------------------------------ */
const BLOOD_STRIDE=8;   // center(3) size(1) seed(1) normal(3)
const bloodArr=new Float32Array(T.BLOOD_MAX*BLOOD_STRIDE);
let bloodCount=0, bloodHead=0;   // ring buffer
let bloodDirty=true;

function addBlood(x,y,z,nx,ny,nz,size,seed){
  const i=bloodHead*BLOOD_STRIDE;
  bloodArr[i]=x;bloodArr[i+1]=y;bloodArr[i+2]=z;
  bloodArr[i+3]=size;bloodArr[i+4]=seed;
  bloodArr[i+5]=nx;bloodArr[i+6]=ny;bloodArr[i+7]=nz;
  bloodHead=(bloodHead+1)%T.BLOOD_MAX;
  if(bloodCount<T.BLOOD_MAX)bloodCount++;
  bloodDirty=true;
}

/* --- BLOOD THAT STICKS TO EL TRAJE -----------------------------------------
   A ring of decals stored in FIGURE-LOCAL space (relative to his feet x/z origin).
   Every frame while he's alive they are re-baked to world coords at his CURRENT
   leaned/crouched position (bakeAttachedBlood) and drawn with the blood shader, so
   a splatter that lands on him MOVES WITH HIM instead of floating where he was.
   After death they follow the crumpling corpse; floor pool is separate.
   Zero per-frame allocation (preallocated typed arrays). */
const ATTACH_MAX=72;
const attachLocal=new Float32Array(ATTACH_MAX*BLOOD_STRIDE); // lx,ly,lz,size,seed,lnx,lny,lnz
const attachArr=new Float32Array(ATTACH_MAX*BLOOD_STRIDE);   // world-baked mirror (drawn)
let attachCount=0, attachHead=0;
// add a decal attached to the figure, given a WORLD hit point + normal. Stored as
// local by subtracting his current (un-crouched) world x/z so re-baking is exact.
function addAttachedBlood(wx,wy,wz,nx,ny,nz,size,seed){
  const i=attachHead*BLOOD_STRIDE;
  const c=Math.cos(trajePose.yaw),sn=Math.sin(trajePose.yaw),dx=wx-trajePose.x,dz=wz-trajePose.z;
  attachLocal[i]  =dx*c-dz*sn;           // local x (feet origin)
  attachLocal[i+1]=wy + trajePose.drop;  // undo the crouch drop so it re-applies on bake
  attachLocal[i+2]=dx*sn+dz*c;           // local z
  attachLocal[i+3]=size;attachLocal[i+4]=seed;
  attachLocal[i+5]=nx*c-nz*sn;attachLocal[i+6]=ny;attachLocal[i+7]=nx*sn+nz*c;
  attachHead=(attachHead+1)%ATTACH_MAX;
  if(attachCount<ATTACH_MAX)attachCount++;
}
// re-bake all attached decals to world at the figure's CURRENT pose. Called each
// frame before the draw. No allocation.
function bakeAttachedBlood(){
  const crouchDrop=trajePose.drop,c=Math.cos(trajePose.yaw),sn=Math.sin(trajePose.yaw);
  const cf=Math.cos(trajePose.fall),sf=Math.sin(trajePose.fall);
  for(let k=0;k<attachCount;k++){
    const i=k*BLOOD_STRIDE;
    const y=attachLocal[i+1]-crouchDrop,z=y*sf+attachLocal[i+2]*cf;
    const nz=attachLocal[i+6]*sf+attachLocal[i+7]*cf;
    attachArr[i]  =attachLocal[i]*c+z*sn+trajePose.x;
    attachArr[i+1]=y*cf-attachLocal[i+2]*sf+.34*sf;
    attachArr[i+2]=-attachLocal[i]*sn+z*c+trajePose.z;
    attachArr[i+3]=attachLocal[i+3];attachArr[i+4]=attachLocal[i+4];
    attachArr[i+5]=attachLocal[i+5]*c+nz*sn;attachArr[i+6]=attachLocal[i+6]*cf-attachLocal[i+7]*sf;attachArr[i+7]=-attachLocal[i+5]*sn+nz*c;
  }
}
// FLESH blood that attaches to the figure (used by the hitscan + capture hook).
function spawnFleshBloodAttached(x,y,z,nx,ny,nz,size,seed){
  addAttachedBlood(x,y,z,nx,ny,nz,size,seed);
}
// The corpse retains its attached decals until reset. Floor stains are
// persistent world geometry, so neither the collapse nor lean produces floating blood.

const SPARK_STRIDE=6;   // center(3) size(1) fade(1) kind(1)  + (velocity stored in parallel arrays)
const sparkArr=new Float32Array(T.SPARK_MAX*SPARK_STRIDE);
const sparkVel=new Float32Array(T.SPARK_MAX*3);
const sparkLife=new Float32Array(T.SPARK_MAX);
const sparkDuration=new Float32Array(T.SPARK_MAX);
let sparkActive=0;

function addSpark(x,y,z,vx,vy,vz,life,kind=PARTICLE.spark,size=.025){
  if(sparkActive>=T.SPARK_MAX)return;
  const k=sparkActive++;
  const i=k*SPARK_STRIDE;
  sparkArr[i]=x;sparkArr[i+1]=y;sparkArr[i+2]=z;
  sparkArr[i+3]=size*(.75+Math.random()*.5);sparkArr[i+4]=1;
  sparkArr[i+5]=kind;
  sparkVel[k*3]=vx;sparkVel[k*3+1]=vy;sparkVel[k*3+2]=vz;
  sparkLife[k]=life;sparkDuration[k]=life;
}
function updateSparks(dt){
  let w=0;
  for(let k=0;k<sparkActive;k++){
    let L=sparkLife[k]-dt;
    if(L<=0)continue;
    sparkLife[k]=L;
    const si=k*3;
    const i=k*SPARK_STRIDE;
    const kind=sparkArr[i+5];
    sparkVel[si+1]-=particleGravity(kind)*dt;
    sparkArr[i]+=sparkVel[si]*dt;
    sparkArr[i+1]+=sparkVel[si+1]*dt;
    sparkArr[i+2]+=sparkVel[si+2]*dt;
    sparkArr[i+4]=particleFade(L,sparkDuration[k])*flashScale(preferences);
    if(w!==k){ // compact
      sparkArr.copyWithin(w*SPARK_STRIDE, i, i+SPARK_STRIDE);
      sparkVel.copyWithin(w*3, si, si+3);
      sparkLife[w]=L;sparkDuration[w]=sparkDuration[k];
    }
    w++;
  }
  sparkActive=w;
}

/* ---------------------------------------------------------------------------
   GUN MESH (procedural revolver, built once; cylinder + chambers animate via
   per-frame rebuild of only the dynamic transform — mesh verts are static,
   we transform the whole thing via the model matrix, and recolor chambers by
   rewriting matIds for loaded/empty each frame).
   ------------------------------------------------------------------------ */
// We build gun geometry in LOCAL space; chamber faces get a flag so we can flip
// their matId (loaded vs empty) each frame cheaply. matIds:
//   10 steel, 11 cylinder/drum, 12 loaded chamber, 13 empty chamber, 14 grip,
//   15 BARREL TOP HIGHLIGHT (white raking line), 16 MUZZLE FLASH STAR (white).
const gunBase=[];     // {verts:[...7], chamber:-1 or index}
function gpush(a,b,c,d,nx,ny,nz,mat,chamber=-1){
  const push=(p)=>{gunBase.push({p:[p[0],p[1],p[2]],n:[nx,ny,nz],m:mat,ch:chamber});};
  push(a);push(b);push(c);push(a);push(c);push(d);
}
function gquad(a,b,c,d,nx,ny,nz,mat,ch=-1){ gpush(a,b,c,d,nx,ny,nz,mat,ch); }
function gbox(x0,y0,z0,x1,y1,z1,mat,ch=-1){
  const A=[x0,y0,z0],B=[x1,y0,z0],C=[x1,y0,z1],D=[x0,y0,z1];
  const E=[x0,y1,z0],F=[x1,y1,z0],G=[x1,y1,z1],H=[x0,y1,z1];
  gpush(E,H,G,F,0,1,0,mat);gpush(A,B,C,D,0,-1,0,mat);
  gpush(A,E,F,B,0,0,-1,mat,ch);gpush(D,C,G,H,0,0,1,mat,ch);
  gpush(A,D,H,E,-1,0,0,mat);gpush(B,F,G,C,1,0,0,mat);
}
// A FACETED CYLINDER (n-gon prism) spanning z0..z1, centered at (cx,cy), radius rad.
// Side faces get outward normals so the raking-light rim reads around the drum. The
// `markSides` flag returns the per-facet vertex ranges so chamber dots can be flipped.
function gcyl(cx,cy,z0,z1,rad,n,mat,capMat){
  const ring=[];
  for(let i=0;i<n;i++){ const a=(i/n)*Math.PI*2; ring.push([cx+Math.cos(a)*rad, cy+Math.sin(a)*rad]); }
  // side quads
  for(let i=0;i<n;i++){
    const p=ring[i], q=ring[(i+1)%n];
    const nx=(p[0]-cx+q[0]-cx)*0.5, ny=(p[1]-cy+q[1]-cy)*0.5;
    const nl=Math.hypot(nx,ny)||1;
    gpush([p[0],p[1],z0],[q[0],q[1],z0],[q[0],q[1],z1],[p[0],p[1],z1], nx/nl,ny/nl,0, mat);
  }
  // end caps (front -z, back +z) as triangle fans
  for(let i=0;i<n;i++){
    const p=ring[i], q=ring[(i+1)%n];
    gpush([cx,cy,z0],[q[0],q[1],z0],[p[0],p[1],z0],[cx,cy,z0], 0,0,-1, capMat);
    gpush([cx,cy,z1],[p[0],p[1],z1],[q[0],q[1],z1],[cx,cy,z1], 0,0, 1, capMat);
  }
}

// Tapered low-poly segment helper for the grip, sleeves and articulated fingers.
function gSegment(a,b,r0,r1,n,mat){
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],len=Math.hypot(dx,dy,dz);
  const w=[dx/len,dy/len,dz/len],ref=Math.abs(w[1])>.9?[1,0,0]:[0,1,0];
  const u=[ref[1]*w[2]-ref[2]*w[1],ref[2]*w[0]-ref[0]*w[2],ref[0]*w[1]-ref[1]*w[0]];
  const ul=Math.hypot(...u);for(let k=0;k<3;k++)u[k]/=ul;
  const v=[w[1]*u[2]-w[2]*u[1],w[2]*u[0]-w[0]*u[2],w[0]*u[1]-w[1]*u[0]];
  const ring=(c,r,t)=>c.map((x,k)=>x+r*(u[k]*Math.cos(t)+v[k]*Math.sin(t)));
  for(let j=0;j<n;j++){
    const t=j*2*Math.PI/n,t2=(j+1)*2*Math.PI/n,mid=(t+t2)*.5;
    const normal=u.map((x,k)=>x*Math.cos(mid)+v[k]*Math.sin(mid));
    const A=ring(a,r0,t),B=ring(a,r0,t2),C=ring(b,r1,t2),D=ring(b,r1,t);
    gpush(A,B,C,D,...normal,mat);
    gpush(a,B,A,a,-w[0],-w[1],-w[2],mat);gpush(b,D,C,b,...w,mat);
  }
}
// Sculpted dark-steel revolver. Broad readable outline from geometry and light,
// not a white shell. Cylinder actually changes position during the reload pose.
gcyl(0,.025,-1.0,-.34,.057,10,10,10);
gbox(-.039,.063,-.97,.039,.091,-.33,10);
gquad([-.012,.092,-.96],[.012,.092,-.96],[.012,.092,-.36],[-.012,.092,-.36],0,1,0,15);
gbox(-.014,.092,-.98,.014,.122,-.93,10);
const DRUM_CX=0,DRUM_CY=0,DRUM_R=.14;
const drumStart=gunBase.length;
gcyl(0,0,-.34,-.04,DRUM_R,16,11,11);
const chamberFaceIdx=[];
for(let i=0;i<6;i++){
  const a=i*Math.PI/3+Math.PI/6,cx=Math.cos(a)*.080,cy=Math.sin(a)*.080;
  gcyl(cx,cy,-.039,-.034,.034,8,10,10);
  const before=gunBase.length;
  for(let j=0;j<8;j++){
    const t=j*Math.PI/4,t2=(j+1)*Math.PI/4,r=.025,z=-.031;
    gquad([cx,cy,z],[cx+Math.cos(t)*r,cy+Math.sin(t)*r,z],
      [cx+Math.cos(t2)*r,cy+Math.sin(t2)*r,z],[cx,cy,z],0,0,1,12,i);
  }
  chamberFaceIdx.push([before,gunBase.length]);
}
const drumEnd=gunBase.length;
const drumHome=gunBase.slice(drumStart,drumEnd).map(g=>({p:g.p.slice(),n:g.n.slice()}));
// Beveled frame and a slim guard silhouette.
gbox(-.047,-.10,-.065,.047,.082,.12,10);
gSegment([0,-.10,-.04],[0,-.20,.025],.026,.025,6,10);
gSegment([0,-.20,.025],[0,-.19,.145],.023,.023,6,10);
gSegment([0,-.19,.145],[0,-.08,.17],.022,.025,6,10);
gSegment([0,-.08,.035],[0,-.153,.018],.014,.011,5,10);
gSegment([0,-.10,.12],[0,-.46,.32],.072,.060,8,14);
gSegment([0,.06,.105],[0,.16,.165],.028,.021,6,10);
// Right hand: palm, four wrapped fingers, thumb and dark cuff. Intentionally
// chunky low-poly silhouette with individual form, rather than a mitten cube.
gSegment([.054,-.22,.22],[.065,-.43,.34],.095,.10,7,17);
for(let k=0;k<4;k++){
  const y=-.18-k*.067,z=.112+k*.045;
  gSegment([.065,y,z+.08],[.055,y,z],.032,.031,6,17);
  gSegment([.055,y,z],[-.027,y-.011,z-.012],.031,.027,6,17);
  gSegment([-.027,y-.011,z-.012],[-.055,y-.023,z+.043],.026,.019,5,17);
}
gSegment([.09,-.27,.21],[.093,-.12,.11],.04,.032,6,17);
gSegment([.093,-.12,.11],[.037,-.115,.071],.031,.022,6,17);
gSegment([.07,-.43,.34],[.12,-.55,.40],.105,.11,8,19);
gSegment([.12,-.54,.40],[.25,-.95,.55],.12,.16,8,18);
// The off-hand performs separate gestures for each state in the reload FSM.
const supportStart=gunBase.length;
gSegment([-.32,-.19,.10],[-.46,-.35,.24],.083,.098,7,17);
for(let k=0;k<4;k++){
  const z=.025+k*.045;
  gSegment([-.36,-.15,z],[-.26,-.08,z],.027,.023,6,17);
  gSegment([-.26,-.08,z],[-.22,-.02,z-.02],.023,.017,5,17);
}
gSegment([-.39,-.18,.175],[-.27,-.105,.19],.035,.025,6,17);
gSegment([-.46,-.35,.24],[-.53,-.43,.30],.099,.105,8,19);
gSegment([-.53,-.43,.30],[-.69,-.89,.53],.12,.155,8,18);
const supportEnd=gunBase.length;
const supportHome=gunBase.slice(supportStart,supportEnd).map(g=>g.p.slice());
const looseRoundStart=gunBase.length;
gcyl(-.235,.067,.012,.135,.019,8,12,12);
const looseRoundEnd=gunBase.length;
const looseRoundHome=gunBase.slice(looseRoundStart,looseRoundEnd).map(g=>g.p.slice());

// (6) WHITE MUZZLE-FLASH STAR at the barrel tip (z=-1.02), scaled 0->1 on fire.
const GUN_MUZZLE=[0.0, 0.03, -1.03];
const gunFlashIdx=[];
{
  const spikes=6, cx=GUN_MUZZLE[0], cy=GUN_MUZZLE[1], cz=GUN_MUZZLE[2];
  for(let s=0;s<spikes;s++){
    const a0=(s/spikes)*Math.PI*2, a1=((s+0.5)/spikes)*Math.PI*2, a2=((s+1)/spikes)*Math.PI*2;
    const R=0.34, r=0.12;
    const before=gunBase.length;
    gpush([cx+Math.cos(a0)*R,cy+Math.sin(a0)*R,cz],[cx+Math.cos(a1)*r,cy+Math.sin(a1)*r,cz],[cx,cy,cz],[cx,cy,cz], 0,0,-1, 16);
    gpush([cx+Math.cos(a1)*r,cy+Math.sin(a1)*r,cz],[cx+Math.cos(a2)*R,cy+Math.sin(a2)*R,cz],[cx,cy,cz],[cx,cy,cz], 0,0,-1, 16);
    gunFlashIdx.push([before,gunBase.length]);
  }
}
// base (flash-collapsed) local positions so we can scale the star per-frame with no alloc.
const gunFlashBase=[];
for(const [a,b] of gunFlashIdx){ for(let v=a;v<b;v++){ const g=gunBase[v]; gunFlashBase.push(g.p[0],g.p[1],g.p[2]); } }

// flatten to typed array (static positions/normals; matId we may rewrite per frame)
const GUN_V=gunBase.length;
const GUN_MAX_FLOATS=GUN_V*7;
const gunArr=new Float32Array(GUN_MAX_FLOATS);
function writeGunArr(){
  for(let i=0;i<GUN_V;i++){
    const g=gunBase[i];const o=i*7;
    gunArr[o]=g.p[0];gunArr[o+1]=g.p[1];gunArr[o+2]=g.p[2];
    gunArr[o+3]=g.n[0];gunArr[o+4]=g.n[1];gunArr[o+5]=g.n[2];
    gunArr[o+6]=g.m;
  }
}

/* ---------------------------------------------------------------------------
   PLAYER / CAMERA STATE
   ------------------------------------------------------------------------ */
const player={
  pos:V3(0,T.EYE_HEIGHT,0),
  vel:V3(0,0,0),
  onGround:true,
  yaw:Math.PI, pitch:0,   // face DOWN THE ALLEY (+z) at spawn, not the back wall
  bobPhase:0, bobBlend:0,
  recoilPitch:0, recoilYaw:0,  // additive camera kick that recovers
  weaponRise:0,                // gun model vertical offset that settles
  weaponSwayX:0, weaponSwayY:0, shotAge:Infinity, runBlend:0,
  landDip:0,
  hp:T.PLAYER_HP,
  dead:false,
  hitReact:0,     // camera hit-react kick (decays), set when the Traje tags you
  stepDistance:0,
  exposure:1,     // SHADOW=STEALTH: litLevel at chest (0=hidden in shadow, 1=fully lit/exposed)
};
const cam={
  eye:V3(), fwd:V3(0,0,-1), right:V3(1,0,0), up:V3(0,1,0),
};

/* ---------------------------------------------------------------------------
   REVOLVER + RELOAD STATE MACHINE — pure mechanics with domain events for
   sound, control lock and HUD updates. Rendering never changes ammunition.
   ------------------------------------------------------------------------ */
const gun=createGun();
let reloadMode=DEFAULT_RELOAD_MODE;
let reloadHelp=false;
let lastReloadCue="";
function onGunEvent(event,detail){
  sound.cue(event,detail);
  recordGunMetric(metrics,event,gun.loaded);
  if(event==="fired")hearPlayer("shot");
  if(event==="dry")hearPlayer("dry");
  if(event==="started"||event==="stepAccepted"||event==="closing")hearPlayer("reload");
  if(shouldClearMovementOnReload(reloadMode,event))clearKeys();
  if(event==="roundLoaded"||event==="started"||event==="closing"||event==="ready")syncCylHUD();
}
function toggleReload(){
  cancelInteraction(interaction);
  if(gun.rlPhase==="close")return;
  if(gun.reloading){rlCancelReload(gun,onGunEvent);return;}
  if(!rlStartReload(gun,onGunEvent))flashMsg(gun.loaded===6?"LLENO":"SIN RESERVA",.65,"#ddd");
}
function cancelReload(){rlCancelReload(gun,onGunEvent);}
function updateReload(dt){rlUpdateReload(gun,dt,onGunEvent);}

/* ---- FIRE ---- */
function tryFire(){
  if(interaction.id)return;
  const result=fireRound(gun,onGunEvent);
  if(result==="dry"){flashMsg("CLIC",0.25,"#888");return;}
  if(result!=="fired")return;
  // Sample current aim before the new shot's visual recoil, not the prior RAF.
  updateCamera(0);
  doHitscan();
  sound.shot();
  player.recoilPitch+=T.RECOIL_PITCH;
  player.recoilYaw+=(Math.random()*2-1)*T.RECOIL_YAW;
  player.weaponRise+=T.WEAPON_RISE;
  player.shotAge=0;
  xhEl.classList.add("recoil");
  setTimeout(()=>xhEl.classList.remove("recoil"),90);
  syncCylHUD();
}

/* ---- HUD sync ---- */
function syncCylHUD(){
  for(let i=0;i<6;i++){
    const el=chamberEls[i];
    el.className="ch "+(gun.chambers[i]?"l":"e");
    if(gun.reloading&&i===gun.rlIndex)el.classList.add("active");
  }
}
const RELOAD_GLYPHS={plant:["D","S","W"],mobile:["→","↓","↑"]};
function updateReloadHUD(){
  const active=pointerLocked&&!player.dead&&!isWeaponReady(gun);
  lookLockedEl.hidden=!active;
  rlEl.hidden=!active;
  xhEl.style.visibility=active?"hidden":"visible";
  if(!active){lastReloadCue="";return;}
  const rejected=gun.rlAction==="reject"&&gun.rlLock>0;
  const steps=gun.rlPhase==="operate"||gun.rlPhase==="seat";
  const cue=gun.rlPhase+":"+gun.rlStep+":"+rejected+":"+reloadMode;
  if(cue!==lastReloadCue){
    lastReloadCue=cue;
    for(let i=0;i<rlKeys.length;i++){
      const el=rlKeys[i];
      el.textContent=RELOAD_GLYPHS[reloadMode][i];
      el.hidden=!steps;
      el.className=i<gun.rlStep?"done":i===gun.rlStep?"next":"";
    }
    if(rejected)rlCaption.textContent="CORRIGE EL PASO";
    else if(gun.rlPhase==="operate")rlCaption.textContent=RELOAD_STEPS[gun.rlStep].label+" · R CERRAR";
    else if(gun.rlPhase==="full")rlCaption.textContent=(gun.loaded===6?"LISTO":"SIN RESERVA")+" · R CERRAR";
    else if(gun.rlPhase==="seat")rlCaption.textContent="CARGANDO";
    else if(gun.rlPhase==="open")rlCaption.textContent="ABRIENDO";
    else rlCaption.textContent="CERRANDO";
    syncCylHUD();
  }
  // The exact command never changes with light. Only the visual hint and the
  // model lose contrast; accessibility mode leaves the cue fully legible.
  const reach=playerLight[3];
  const clarity=reloadHelp?1:Math.max(.28,Math.min(1,reach*1.7+.12));
  rlEl.style.setProperty("--hint-opacity",clarity.toFixed(2));
}
/* ---------------------------------------------------------------------------
   HITSCAN — ray from camera through colliders (slab test), nearest hit.
   ------------------------------------------------------------------------ */
const _ro=V3(),_rd=V3();
function doHitscan(){
  _ro[0]=player.pos[0];_ro[1]=player.pos[1];_ro[2]=player.pos[2];
  // direction = camera forward (with current recoil already folded into cam.fwd)
  _rd[0]=cam.fwd[0];_rd[1]=cam.fwd[1];_rd[2]=cam.fwd[2];
  let bestT=T.BULLET_RANGE, hit=null, hx=0,hy=0,hz=0, hnx=0,hny=0,hnz=0;
  for(const c of colliders){
    const r=rayBox(_ro,_rd,c.min,c.max);
    if(r.hit && r.t<bestT && r.t>0.05){
      bestT=r.t;hit=c;hx=r.px;hy=r.py;hz=r.pz;hnx=r.nx;hny=r.ny;hnz=r.nz;
    }
  }
  if(!hit)return;
  // El Traje is the one living target: its collider carries isTraje.
  if(hit.isTraje){
    if(!traje.alive)return;              // shots pass through the corpse
    // FLESH HIT -> red blood only, ATTACHED to the figure so it moves with him (it
    // no longer floats in the air where he was — the old bug that also exposed the
    // imprecise hitbox). Heavy red burst off the silhouette + core splat, all local.
    spawnFleshImpactAttached(hx,hy,hz,hnx,hny,hnz);
    for(let i=0;i<T.BLOOD_PER_HIT_TRAJE;i++){
      const a=Math.random()*Math.PI*2, r=Math.random()*0.5;
      spawnFleshBloodAttached(hx+Math.cos(a)*r, hy+Math.sin(a)*r*0.6, hz, hnx,hny,hnz,
               0.10+Math.random()*0.14, Math.random());
    }
    // VISIBLE FEEDBACK: flinch/stagger so the player KNOWS the hit landed.
    traje.reaction=hitReaction(hy,TRAJE_TOP-trajePose.drop,_rd[0],_rd[2]);
    traje.flinch=1;
    metrics.hits++;
    traje.hp-=1;
    if(traje.hp<=0)trajeDeath(hx,hy,hz);
    return;
  }
  // ENVIRONMENT HIT (walls / cover / floor) -> MONOCHROME marks only (chroma≈0).
  // No red: the ink post-process preserves red-chroma pixels as blood, so world
  // impacts MUST be grayscale or they'd wrongly read as earned color.
  spawnEnvImpact(hx,hy,hz,hnx,hny,hnz,hit.mat);
}

/* ---------------------------------------------------------------------------
   COMBAT RESOLUTION — player getting hit, player death, Traje death.
   ------------------------------------------------------------------------ */
// El Traje tags the player: drop 1 HP, red flash + camera hit-react. Death on 0.
function hitPlayer(){
  if(player.dead || !traje.alive)return;
  cancelInteraction(interaction);
  metrics.damageTaken+=T.TRAJE_DMG;
  player.hp-=T.TRAJE_DMG;
  flashHit();                       // strong red vignette (the only color)
  player.hitReact=1;                // camera kick (decays in updateCamera)
  // a backward/upward camera jolt so the hit is FELT, not just seen
  player.recoilPitch+=0.05;
  player.recoilYaw+=(Math.random()*2-1)*0.04;
  // DIRECTIONAL DAMAGE INDICATOR: aim a red arc at the shooter (El Traje). We take
  // the world vector from the player to the Traje, then express its bearing RELATIVE
  // to where the player is looking (yaw) so the arc points to the real screen side.
  const sx=traje.x+trajeLeanOffset(), sz=traje.z;
  const dx=sx-player.pos[0], dz=sz-player.pos[2];
  // bearing of the shooter in world space (atan2 with +z forward, +x right)
  const worldAng=Math.atan2(dx,dz);
  // player's look bearing: yaw=PI faces +z, so forward bearing = PI - yaw
  const lookAng=Math.PI-player.yaw;
  // relative angle (0 = dead ahead, +=right). Degrees for the CSS rotate.
  dmgDirAngle=(worldAng-lookAng)*180/Math.PI;
  dmgDirFade=1;
  if(player.hp<=0){ player.hp=0; playerDeath(); }
}
let dmgDirFade=0, dmgDirAngle=0;
let deathT=0;                       // >0 while the death screen holds before reset
function playerDeath(){
  if(player.dead)return;
  player.dead=true; deathT=0;clearKeys();
  metrics.outcome="dead";
  metrics.deathDuring=Math.hypot(player.vel[0],player.vel[2])>.5?"moving":"aiming";
  if(gun.reloading)metrics.deathDuring="reload";
  flashMsg("ESTÁS MUERTO — ENTER",1e9,"#d4111a");
}
// player killed El Traje: satisfying drop + a pool of blood, encounter won.
function archiveCorpse(){
  trajePose.fall=Math.PI/2;trajePose.crouch=1;trajePose.hitDrop=0;trajePose.flashT=0;trajePose.armT=0;
  writeTrajeArr(trajePose.x,trajePose.z);
  corpseArr.set(trajeArr);corpseVisible=true;
  device.queue.writeBuffer(corpseVB,0,corpseArr);
  bakeAttachedBlood();
  for(let n=0;n<attachCount;n++){const i=n*BLOOD_STRIDE;
    addBlood(attachArr[i],attachArr[i+1],attachArr[i+2],attachArr[i+5],attachArr[i+6],attachArr[i+7],attachArr[i+3],attachArr[i+4]);
  }
  attachCount=0;attachHead=0;
}
function trajeDeath(hx,hy,hz){
  traje.alive=false; traje.deathT=0;
  cancelAttackCue(traje.attackCue);
  // Persistent decals stay attached to the corpse; pool stays on the floor.
  for(let i=0;i<30;i++){
    const a=Math.random()*Math.PI*2, r=Math.random()*1.3;
    addBlood(trajePose.x+Math.cos(a)*r, 0.01, trajePose.z+Math.sin(a)*r,
             0,1,0, 0.22+Math.random()*0.3, Math.random());   // floor pool
  }
  for(let i=0;i<14;i++){
    addSpark(hx,hy,hz,(Math.random()*2-1)*3,Math.random()*4,(Math.random()*2-1)*3,0.2+Math.random()*0.2);
  }
  // shrink the collider to nothing so it stops occluding / blocking shots
  trajeCol.min[0]=trajeCol.min[1]=trajeCol.min[2]=0;
  trajeCol.max[0]=trajeCol.max[1]=trajeCol.max[2]=0;
  flashMsg("EL TRAJE CAYÓ",1.2,"#ddd");
  dispatchStory(story,{type:"actor_defeated",target:traje.id});
  metrics.enemiesDefeated++;
}

// Scatter decals across the impact's surface plane. `red` picks the decal MATERIAL:
//   red=true  -> FLESH: arterial-red blood (seed in [0,1), the only color).
//   red=false -> ENVIRONMENT: monochrome ink chip (seed negated -> gray in shader).
// Design rule: red blood is EARNED and only comes from flesh; world impacts are
// grayscale (chroma 0) so the ink post-process never colors them.
function spawnDecals(x,y,z,nx,ny,nz,count,spread,baseSize,sizeJit,red){
  // tangent basis for in-plane scatter (reused math; no per-frame alloc of arrays)
  let ux=0,uy=1,uz=0;
  if(Math.abs(ny)>0.9){ux=1;uy=0;uz=0;}
  let tx=uy*nz-uz*ny, ty=uz*nx-ux*nz, tz=ux*ny-uy*nx;
  const tl=Math.hypot(tx,ty,tz)||1;tx/=tl;ty/=tl;tz/=tl;
  let bx=ny*tz-nz*ty, by=nz*tx-nx*tz, bz=nx*ty-ny*tx;
  for(let i=0;i<count;i++){
    const r=Math.random()*spread;
    const a=Math.random()*Math.PI*2;
    const ca=Math.cos(a)*r, sa=Math.sin(a)*r;
    const px=x+tx*ca+bx*sa, py=y+ty*ca+by*sa, pz=z+tz*ca+bz*sa;
    const size=baseSize+Math.random()*sizeJit;
    // seed sign is the material flag: negative => grayscale env chip in the shader.
    const seed=red?Math.random():-(0.001+Math.random());
    // _attachRoute: when set, flesh decals STICK to the figure (stored local) instead
    // of being pinned to world space where he was standing.
    if(_attachRoute) addAttachedBlood(px,py,pz,nx,ny,nz,size,seed);
    else             addBlood(px,py,pz,nx,ny,nz,size,seed);
  }
}
let _attachRoute=false;   // routes spawnDecals blood to the figure-attached ring
// FLESH impact: red blood splatter + core splat + a debris puff of (mono) sparks.
function spawnFleshImpact(x,y,z,nx,ny,nz){
  spawnDecals(x,y,z,nx,ny,nz,T.BLOOD_PER_HIT_DUMMY,0.55,0.10,0.14,true);
  addBlood(x,y,z,nx,ny,nz,0.22+Math.random()*0.08,Math.random());   // core red splat
  for(let i=0;i<10;i++){
    const sp=2+Math.random()*4;
    addSpark(x,y,z, nx*sp+(Math.random()*2-1)*2, ny*sp+Math.random()*3+1, nz*sp+(Math.random()*2-1)*2, 0.18+Math.random()*0.15);
  }
}
// FLESH impact that STICKS to the figure: same scatter as spawnFleshImpact but the
// persistent decals are added to the attached ring (local to El Traje). Sparks stay
// world-transient (they're gone in a frame). Reuses the spawnDecals tangent-scatter
// math by temporarily routing addBlood -> addAttachedBlood via a flag.
function spawnFleshImpactAttached(x,y,z,nx,ny,nz){
  _attachRoute=true;
  spawnDecals(x,y,z,nx,ny,nz,T.BLOOD_PER_HIT_DUMMY,0.55,0.10,0.14,true);
  _attachRoute=false;
  spawnFleshBloodAttached(x,y,z,nx,ny,nz,0.22+Math.random()*0.08,Math.random());  // core red splat (attached)
  for(let i=0;i<10;i++){
    const sp=2+Math.random()*4;
    addSpark(x,y,z, nx*sp+(Math.random()*2-1)*2, ny*sp+Math.random()*3+1, nz*sp+(Math.random()*2-1)*2, 0.18+Math.random()*0.15);
  }
}
// ENVIRONMENT impact: NO red. Grayscale ink chips (persistent) + a monochrome
// dust/chip puff of sparks. Chroma==0, so the ink post-process keeps it gray.
function spawnEnvImpact(x,y,z,nx,ny,nz,mat){
  spawnDecals(x,y,z,nx,ny,nz,T.BLOOD_PER_HIT_WALL,0.35,0.05,0.06,false);
  addBlood(x,y,z,nx,ny,nz,0.09+Math.random()*0.06,-(0.001+Math.random()));
  for(const recipe of impactProfile(mat)){
    for(let i=0;i<recipe.count;i++){
      const sp=recipe.speed*(.5+Math.random()*.9);
      const scatter=recipe.speed*.55;
      addSpark(x+nx*.035,y+ny*.035,z+nz*.035,
        nx*sp+(Math.random()*2-1)*scatter,
        ny*sp+Math.random()*scatter+.3,
        nz*sp+(Math.random()*2-1)*scatter,
        recipe.life*(.8+Math.random()*.3),recipe.kind,recipe.size);
    }
  }
}

/* ---------------------------------------------------------------------------
   INPUT
   ------------------------------------------------------------------------ */
const keys=Object.create(null);
let pointerLocked=false;

function clearKeys(){for(const key of Object.keys(keys))keys[key]=false;}
startEl.querySelector(".go").addEventListener("click",async()=>{
  void sound.resume();
  const ok=await ensureBoot();
  if(!ok)return;
  try{await cvs.requestPointerLock();}catch(e){}
});
reloadModeEl.addEventListener("change",()=>{
  if(isWeaponReady(gun))reloadMode=reloadModeEl.value;
  else reloadModeEl.value=reloadMode;
  bindingLabel.textContent=RELOAD_GLYPHS[reloadMode].join(" ");
  document.getElementById("reload-move-hint").textContent=reloadMode==="mobile"?"caminar lento":"permanecer inmóvil";
});
reloadHelpEl.addEventListener("change",()=>{reloadHelp=reloadHelpEl.checked;});
soundEnabledEl.addEventListener("change",()=>sound.setEnabled(soundEnabledEl.checked));
document.addEventListener("pointerlockchange",()=>{
  pointerLocked=(document.pointerLockElement===cvs);
  clearKeys();
  startEl.style.display=pointerLocked?"none":"flex";
  reloadModeEl.disabled=!isWeaponReady(gun);
  if(pointerLocked)dispatchStory(story,{type:"entered",target:"hotel"});
  sound.setAmbience(pointerLocked);
});
window.addEventListener("blur",clearKeys);
document.addEventListener("mousemove",(e)=>{
  if(!pointerLocked||player.dead||story.completed)return;
  applyLookDelta(player,gun,e.movementX,e.movementY,preferences.sensitivity);
});
document.addEventListener("mousedown",(e)=>{
  if(!pointerLocked||player.dead||story.completed)return;
  if(e.button===0)tryFire();
  else if(e.button===2)cancelReload();
});
window.addEventListener("contextmenu",(e)=>{if(pointerLocked)e.preventDefault();});
document.addEventListener("keydown",(e)=>{
  const k=e.code;
  if(pointerLocked&&(k.startsWith("Arrow")||k==="Space"))e.preventDefault();
  if(e.repeat||keys[k])return;
  keys[k]=true;
  if(k==="Backquote"){
    dbg.on=!dbg.on;dbgEl.style.display=dbg.on?"block":"none";
    if(!dbg.on)dbgEl.textContent="";
    e.preventDefault();return;
  }
  if(!pointerLocked)return;
  if(k==="Enter"){resetEncounter();return;}
  if(player.dead||story.completed)return;
  if(k==="KeyR"){toggleReload();return;}
  if(!isWeaponReady(gun)){
    const direction=RELOAD_BINDINGS[reloadMode][k];
    if(direction)rlReloadInput(gun,direction,onGunEvent);
    return;
  }
  if(k==="KeyE"){interact();return;}
  if(k==="Space"&&player.onGround){player.vel[1]=T.JUMP_VEL;player.onGround=false;}
});
document.addEventListener("keyup",(e)=>{keys[e.code]=false;});

function nearbySwitch(){
  return LIGHT_SWITCHES.find(sw=>
    Math.hypot(player.pos[0]-sw.x,player.pos[1]-sw.y,player.pos[2]-sw.z)<=sw.reach);
}
function toggleLight(sw){
  setLightEnabled(activeLights,sw.lightIndex,!isLightEnabled(activeLights,sw.lightIndex));
  sound.cue("index");
  dispatchStory(story,{type:"light_changed",target:sw.id});
}
function nearbyStoryObject(){
  return CHAPTER.objects.find(object=>
    (!object.requires||story.flags[object.requires])&&
    !(object.hideIf&&story.flags[object.hideIf])&&
    Math.hypot(player.pos[0]-object.x,player.pos[1]-object.y,player.pos[2]-object.z)<=object.reach);
}
function interact(){
  const sw=nearbySwitch();
  if(sw){toggleLight(sw);return;}
  const object=nearbyStoryObject();
  if(!object)return;
  if(startInteraction(interaction,object))return;
  finishInteraction(object);
}
function finishInteraction(object){
  if(!dispatchStory(story,{type:"interacted",target:object.id}))return;
  sound.cue("index");
  if(object.id==="ammo"){
    addReserve(gun,6);flashMsg("+6 CARTUCHOS",.7,"#ddd");
  }
  if(object.id==="case"){
    archiveCorpse();resetTraje("hunter");
    hear(traje.perception,{type:"alarm",x:object.x,y:object.y,z:object.z},traje.x,traje.z,true);
    flashMsg("VIENE OTRO",.9,"#ddd");
  }
  if(story.completed){
    clearKeys();
    metrics.outcome="completed";
    metrics.escapedUnderThreat=traje.alive;
    try{localStorage.setItem("seis:last-completed",JSON.stringify(storyCheckpoint(story)));}catch{ /* storage is optional */ }
  }
}
function updateInteraction(dt){
  const object=nearbyStoryObject();
  if(advanceInteraction(interaction,object,keys.KeyE,isWeaponReady(gun),dt))finishInteraction(object);
}
function updateStory(dt){
  if(!story.completed){
    for(const zone of CHAPTER.zones){
      if(player.pos[0]>=zone.minX&&player.pos[0]<=zone.maxX&&player.pos[2]>=zone.minZ&&player.pos[2]<=zone.maxZ){
        dispatchStory(story,{type:"zone_entered",target:zone.id});
      }
    }
  }
  tickStory(story,dt);
}
function resetEncounter(){
  attemptHistory.push(metricsSnapshot(metrics));
  if(attemptHistory.length>10)attemptHistory.shift();
  metrics=createMetrics(metrics.attempt+1);
  player.pos[0]=0;player.pos[1]=T.EYE_HEIGHT;player.pos[2]=0;
  player.vel[0]=player.vel[1]=player.vel[2]=0;
  // SPAWN FACES DOWN THE ALLEY (+z). yaw=PI makes camera-forward +z so the
  // playable corridor (and El Traje at +z) is visible immediately, not the
  // back wall at z=-4 behind the player.
  player.yaw=Math.PI;player.pitch=0;
  player.hp=T.PLAYER_HP;player.dead=false;player.hitReact=0;deathT=0;
  hitFade=0;dmgDirFade=0;hitEl.style.opacity=0;dmgDirEl.style.opacity=0;
  resetGun(gun);
  resetStory(story);
  cancelInteraction(interaction);corpseVisible=false;
  dispatchStory(story,{type:"entered",target:"hotel"});
  lastStoryBeat=null;endingEl.hidden=true;
  for(const sw of LIGHT_SWITCHES)setLightEnabled(activeLights,sw.lightIndex,true);
  player.stepDistance=0;
  clearKeys();player.onGround=true;
  player.recoilPitch=0;player.recoilYaw=0;player.weaponRise=0;
  player.weaponSwayX=0;player.weaponSwayY=0;player.landDip=0;player.shotAge=Infinity;player.runBlend=0;
  player.bobBlend=0;player.bobPhase=0;
  lastReloadCue="";
  bloodCount=0;bloodHead=0;bloodDirty=true;sparkActive=0;
  attachCount=0;attachHead=0;              // clear blood stuck to the (now reset) figure
  for(const d of dummies)d.hp=240;
  resetTraje();
  rlEl.hidden=true;
  syncCylHUD();
  msgHold=0;msgFade=0;
}

/* ---------------------------------------------------------------------------
   PLAYER MOVEMENT with WEIGHT  (accel/inertia, gravity, AABB ground+wall collide)
   ------------------------------------------------------------------------ */
const PLAYER_R=0.35;   // capsule radius for wall collision
function updateMovement(dt){
  // desired horizontal move dir in world space from yaw
  const sinY=Math.sin(player.yaw), cosY=Math.cos(player.yaw);
  // forward (−z when yaw 0) and right
  const fx=-sinY, fz=-cosY;      // forward
  const rx= cosY, rz=-sinY;      // right
  let ix=0,iz=0;
  const manipulating=!isWeaponReady(gun);
  if(!manipulating||reloadMode==="mobile"){
    if(keys.KeyW){ix+=fx;iz+=fz;}
    if(keys.KeyS){ix-=fx;iz-=fz;}
    if(keys.KeyD){ix+=rx;iz+=rz;}
    if(keys.KeyA){ix-=rx;iz-=rz;}
  }
  const il=Math.hypot(ix,iz);
  const sprint=!manipulating&&(keys.ShiftLeft||keys.ShiftRight);
  const maxV=movementSpeed(gun,reloadMode,sprint);
  if(il>0){ix/=il;iz/=il;}

  const accel=player.onGround?T.MOVE_ACCEL:T.AIR_ACCEL;
  // accelerate toward desired velocity (inertia)
  if(il>0){
    player.vel[0]+=ix*accel*dt;
    player.vel[2]+=iz*accel*dt;
  } else if(player.onGround){
    // friction decel (heavy but not instant)
    const hs=Math.hypot(player.vel[0],player.vel[2]);
    if(hs>0){
      const drop=Math.min(hs,T.GROUND_FRICTION*dt*(manipulating?3:1));
      const s=(hs-drop)/hs;
      player.vel[0]*=s;player.vel[2]*=s;
    }
  }
  // Always clamp, even after releasing sprint or beginning a reload in air.
  const hs=Math.hypot(player.vel[0],player.vel[2]);
  if(hs>maxV){const scale=maxV/hs;player.vel[0]*=scale;player.vel[2]*=scale;}
  // gravity
  player.vel[1]-=T.GRAVITY*dt;

  // integrate with simple swept-axis AABB collision vs colliders
  const oldX=player.pos[0],oldZ=player.pos[2];
  moveAxis(0,player.vel[0]*dt);
  moveAxis(2,player.vel[2]*dt);
  const wasAir=!player.onGround;
  moveAxisY(player.vel[1]*dt, wasAir);
  if(player.onGround){
    player.stepDistance+=Math.hypot(player.pos[0]-oldX,player.pos[2]-oldZ);
    if(player.stepDistance>=1.4){
      player.stepDistance-=1.4;
      sound.footstep(0,sprint ? .16 : .09);
      hearPlayer(sprint?"sprint":"step");
    }
  }
}
const FLOOR_Y=0.0;     // top of the ground slab (vertical rest handled explicitly)
function collidesAt(px,py,pz){
  // player as a vertical capsule approximated by an AABB.
  // feet sit a touch ABOVE the floor so the ground slab never catches us as a wall.
  const feet=py-T.EYE_HEIGHT;           // world-space foot height
  const minY=feet+0.08, maxY=py-0.02;
  for(const c of colliders){
    if(c.isTraje&&!traje.alive)continue; // corpses do not obstruct the player
    if(c.mat===0)continue; // ground slab: vertical rest is handled by the floor height check
    if(px+PLAYER_R> c.min[0] && px-PLAYER_R< c.max[0] &&
       pz+PLAYER_R> c.min[2] && pz-PLAYER_R< c.max[2] &&
       maxY> c.min[1] && minY< c.max[1]) return true;
  }
  return false;
}
function moveAxis(axis,amt){
  const p=[player.pos[0],player.pos[1],player.pos[2]];
  p[axis]+=amt;
  if(!collidesAt(p[0],p[1],p[2])){player.pos[axis]+=amt;}
  else{ // stop that axis
    if(axis===0)player.vel[0]=0; else player.vel[2]=0;
  }
}
function moveAxisY(amt,wasAir){
  let ny=player.pos[1]+amt;
  const floorEye=FLOOR_Y+T.EYE_HEIGHT;   // eye height when standing on the ground
  // step/ledge collision vs cover geometry (crates etc. the player can't pass through)
  if(collidesAt(player.pos[0],ny,player.pos[2]) && amt>0){
    // bumped head on something above -> stop upward
    ny=player.pos[1]; player.vel[1]=0;
  }
  // ground: the player never sinks below the floor eye-height
  if(ny<=floorEye){
    if(wasAir){ player.landDip=T.LAND_KICK*Math.min(1,Math.abs(player.vel[1])/8); }
    ny=floorEye; player.vel[1]=0; player.onGround=true;
  } else {
    player.onGround=false;
  }
  player.pos[1]=ny;
}

/* ---------------------------------------------------------------------------
   CAMERA assembly (recoil recovery, bob, sway, land dip)
   ------------------------------------------------------------------------ */
function updateCamera(dt){
  // recoil recovers toward 0 (heavy settle)
  player.recoilPitch-=player.recoilPitch*Math.min(1,T.RECOIL_RECOVER*dt);
  player.recoilYaw  -=player.recoilYaw  *Math.min(1,T.RECOIL_RECOVER*dt);
  player.weaponRise -=player.weaponRise *Math.min(1,T.WEAPON_SETTLE*dt);
  player.landDip    -=player.landDip    *Math.min(1,10*dt);
  player.hitReact   -=player.hitReact   *Math.min(1,9*dt);   // getting-tagged camera jolt decays

  // HEAVY weight-sway driven by horizontal speed. Low frequency, high inertia.
  // The vertical component is kept tiny and runs at the SAME (low) frequency as the
  // lateral sway — no doubled "pogo" bounce. Motion reads as shifting bodyweight
  // foot-to-foot, not as a Minecraft bob. bobBlend eases it in/out smoothly.
  const hs=Math.hypot(player.vel[0],player.vel[2]);
  player.shotAge+=dt;
  const runTarget=isWeaponReady(gun)?Math.max(0,Math.min(1,(hs-T.MOVE_MAX)/(T.SPRINT_MAX-T.MOVE_MAX))):0;
  player.runBlend+=(runTarget-player.runBlend)*Math.min(1,dt*10);
  const moveAmt=Math.min(1,hs/T.MOVE_MAX);
  player.bobBlend+=(moveAmt-player.bobBlend)*Math.min(1,5*dt);   // slower ease = heavier
  if(player.onGround)player.bobPhase+=dt*T.BOB_FREQ*Math.PI*2*(0.7+moveAmt*0.5);
  // vertical: tiny, single-frequency, |sin| so weight settles each step (no bounce up)
  const motion=motionScale(preferences);
  const bobV=-Math.abs(Math.sin(player.bobPhase))*T.BOB_AMP_V*player.bobBlend*motion;
  const bobH=Math.sin(player.bobPhase)*T.BOB_AMP_H*player.bobBlend*motion;

  // weapon sway lags the look (inertia)
  player.weaponSwayX+=((-player.recoilYaw*4)-player.weaponSwayX)*Math.min(1,6*dt);
  player.weaponSwayY+=((player.recoilPitch*2)-player.weaponSwayY)*Math.min(1,6*dt);

  // final camera basis — hit-react adds a sharp downward/sideways jolt on top
  const hitJolt=player.hitReact;
  const pitch=player.pitch+player.recoilPitch - player.landDip - hitJolt*0.10;
  const yaw=player.yaw+player.recoilYaw + Math.sin(hitJolt*34)*hitJolt*0.03;
  const cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
  cam.fwd[0]=-sy*cp; cam.fwd[1]=sp; cam.fwd[2]=-cy*cp;
  // right & up
  cam.right[0]=cy;cam.right[1]=0;cam.right[2]=-sy;
  vcross(cam.up,cam.fwd,cam.right); // note order gives up-ish; normalize
  // eye position with bob offset (bob applied along right/up)
  cam.eye[0]=player.pos[0]+cam.right[0]*bobH;
  cam.eye[1]=player.pos[1]+bobV - player.landDip*0.3*motion;
  cam.eye[2]=player.pos[2]+cam.right[2]*bobH;
}

/* ---------------------------------------------------------------------------
   RENDER
   ------------------------------------------------------------------------ */
const viewProj=new Float32Array(16);
const view=new Float32Array(16);
const proj=new Float32Array(16);
const lightVP=new Float32Array(16);
const lView=new Float32Array(16);
const lProj=new Float32Array(16);
const ctr=V3();
// Shadow-map key DIRECTION — now DERIVED from the motivated far-end key so the
// shadow map AGREES with the positioned SDF key (no fighting). Points FROM the
// far-end fixture back down the corridor toward spawn (ART.KEY_DIR_*), low &
// raking, so the (secondary) shadow-map term rakes the same way the SDF shadows do.
const lightDir=V3(); vnorm(lightDir,V3(ART.KEY_DIR_X,ART.KEY_DIR_Y,ART.KEY_DIR_Z));
const lEye=V3(), lCtr=V3(18,0,28), lUp=V3(0,1,0);

let depthReady=false;
function resize(){
  const dpr=Math.min(window.devicePixelRatio||1,1.5);
  const w=Math.max(2,Math.floor(cvs.clientWidth*dpr));
  const h=Math.max(2,Math.floor(cvs.clientHeight*dpr));
  if(cvs.width===w&&cvs.height===h&&depthTex)return;
  cvs.width=w;cvs.height=h;
  if(depthTex)depthTex.destroy();
  depthTex=device.createTexture({size:[w,h,1],format:"depth24plus",
    usage:GPUTextureUsage.RENDER_ATTACHMENT});
  // offscreen scene color target (rendered to, then read by the post pass)
  if(sceneTex)sceneTex.destroy();
  sceneTex=device.createTexture({size:[w,h,1],format:SCENE_FMT,
    usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
  sceneView=sceneTex.createView();
  // post bind group references the (new) scene view — rebuild it on resize
  if(postPipe){
    postBG=device.createBindGroup({layout:postBGL,entries:[
      {binding:0,resource:{buffer:postUBO}},
      {binding:1,resource:sceneView},
      {binding:2,resource:sampLin},
    ]});
  }
  depthReady=true;
}
window.addEventListener("resize",()=>{if(device)resize();});

let timeAcc=0;
function render(dt){
  timeAcc+=dt;
  // ---- matrices ----
  const asp=cvs.width/cvs.height;
  m4persp(proj,1.15,asp,0.05,200);
  ctr[0]=cam.eye[0]+cam.fwd[0];ctr[1]=cam.eye[1]+cam.fwd[1];ctr[2]=cam.eye[2]+cam.fwd[2];
  m4look(view,cam.eye,ctr,lUp);
  m4mul(viewProj,proj,view);

  // ---- light / shadow matrices (ortho covering the alley) ----
  // position the light far along -dir from alley center
  const cx=0,cy=0,cz=28;
  lEye[0]=cx-lightDir[0]*40;lEye[1]=cy-lightDir[1]*40;lEye[2]=cz-lightDir[2]*40;
  lCtr[0]=cx;lCtr[1]=cy;lCtr[2]=cz;
  m4look(lView,lEye,lCtr,lUp);
  m4ortho(lProj,-14,14,-16,16,0.1,90);
  m4mul(lightVP,lProj,lView);

  // ---- upload scene uniforms ----
  sceneData.set(viewProj,0);
  sceneData.set(lightVP,16);
  sceneData[32]=lightDir[0];sceneData[33]=lightDir[1];sceneData[34]=lightDir[2];sceneData[35]=0;
  sceneData[36]=cam.eye[0];sceneData[37]=cam.eye[1];sceneData[38]=cam.eye[2];sceneData[39]=gun.muzzle>0?flashScale(preferences):0;
  // params.z = El Traje outline-shell normal push (world units). The world shader
  // ignores params.z for the body, so it only affects the figure's inverted-hull outline.
  // params.w = bit mask of enabled lamps (CPU and WGSL share the exact rig).
  sceneData[40]=timeAcc;sceneData[41]=asp;sceneData[42]=traje.muzzle>0?flashScale(preferences):0;
  sceneData[43]=enabledLightMask(activeLights);
  // traje dynamic SDF: current leaned world x/z (feet y=0), top height, alive flag.
  // Lets the world-shader ray-march produce El Traje's REAL cast shadow on the floor.
  sceneData[44]=trajePose.x;
  sceneData[45]=trajePose.z;
  sceneData[46]=traje.alive?TRAJE_TOP-trajePose.drop:0.0;
  sceneData[47]=traje.alive?1.0:0.0;
  device.queue.writeBuffer(uboScene,0,sceneData);
  shadowData.set(lightVP,0);
  device.queue.writeBuffer(uboShadow,0,shadowData);

  // ---- upload El Traje dynamic mesh (baked at its current leaned world pos) ----
  device.queue.writeBuffer(trajeVB,0,trajeArr);

  // ---- upload dynamic buffers ----
  if(bloodDirty){
    device.queue.writeBuffer(bloodVB,0,bloodArr,0,bloodCount*BLOOD_STRIDE);
    bloodDirty=false;
  }
  // re-bake + upload the blood STUCK TO EL TRAJE at his current pose (moves with him)
  if(attachCount>0){
    bakeAttachedBlood();
    device.queue.writeBuffer(attachVB,0,attachArr,0,attachCount*BLOOD_STRIDE);
  }
  if(sparkActive>0)
    device.queue.writeBuffer(sparkVB,0,sparkArr,0,sparkActive*SPARK_STRIDE);

  // ---- gun model matrix + chamber colors ----
  updateGun();

  // ---- per-frame debug counters (reset; no allocation) ----
  dbg.drawCalls=0; dbg.mainPassRan=0;
  dbg.worldVerts=worldVertCount; dbg.bloodInst=bloodCount; dbg.sparkInst=sparkActive;
  dbg.cw=cvs.width; dbg.ch=cvs.height; dbg.frames++;

  const enc=device.createCommandEncoder();

  // 1) SHADOW PASS
  {
    const pass=enc.beginRenderPass({colorAttachments:[],
      depthStencilAttachment:{view:shadowView,depthClearValue:1,
        depthLoadOp:"clear",depthStoreOp:"store"}});
    pass.setPipeline(shadowPipe);
    pass.setBindGroup(0,shadowBG);
    pass.setVertexBuffer(0,worldVB);
    drawWorldGeometry(pass);
    // El Traje casts a shadow too (same depth-only pipeline, dynamic VB)
    pass.setVertexBuffer(0,trajeVB);
    pass.draw(TRAJE_V); dbg.drawCalls++;
    if(corpseVisible){pass.setVertexBuffer(0,corpseVB);pass.draw(TRAJE_V);dbg.drawCalls++;}
    pass.end();
  }

  // 2) MAIN PASS (world + blood + sparks) -> OFFSCREEN scene color target.
  // Clear gaps to deep charcoal; the room itself carries the light.
  const texView=ctx.getCurrentTexture().createView();
  const depthView=depthTex.createView();
  {
    const pass=enc.beginRenderPass({
      colorAttachments:[{view:sceneView,clearValue:{r:0.025,g:0.025,b:0.025,a:0},
        loadOp:"clear",storeOp:"store"}],
      depthStencilAttachment:{view:depthView,depthClearValue:1,
        depthLoadOp:"clear",depthStoreOp:"store"}});
    // world
    pass.setPipeline(worldPipe);
    pass.setBindGroup(0,worldBG);
    pass.setVertexBuffer(0,worldVB);
    drawWorldGeometry(pass); dbg.mainPassRan=1;
    // The figure is carved by the same positional illumination as the room;
    // no emissive outline revealing a hidden silhouette.
    pass.setVertexBuffer(0,trajeVB);
    pass.setPipeline(worldPipe);
    pass.setBindGroup(0,worldBG);
    pass.draw(TRAJE_V); dbg.drawCalls++;
    if(corpseVisible){pass.setVertexBuffer(0,corpseVB);pass.draw(TRAJE_V);dbg.drawCalls++;}
    // blood decals (the only color)
    if(bloodCount>0){
      pass.setPipeline(bloodPipe);
      pass.setBindGroup(0,worldBG);
      pass.setVertexBuffer(0,bloodVB);
      pass.draw(6,bloodCount); dbg.drawCalls++;
    }
    // blood STUCK TO EL TRAJE (re-baked to his current pose each frame — moves with him)
    if(attachCount>0){
      pass.setPipeline(bloodPipe);
      pass.setBindGroup(0,worldBG);
      pass.setVertexBuffer(0,attachVB);
      pass.draw(6,attachCount); dbg.drawCalls++;
    }
    // sparks
    if(sparkActive>0){
      pass.setPipeline(sparkPipe);
      pass.setBindGroup(0,worldBG);
      pass.setVertexBuffer(0,sparkVB);
      pass.draw(6,sparkActive); dbg.drawCalls++;
    }
    pass.end();
  }

  // 3) POST PASS — the graphic-novel ink pass. Reads the offscreen scene color,
  //    maps luminance into soft ink tones, adds restrained static grain and
  //    preserves blood chroma before writing to the swapchain.
  postData[0]=dbg.frames%4096;
  postData[1]=1.0/cvs.width;
  postData[2]=1.0/cvs.height;
  postData[3]=timeAcc;
  device.queue.writeBuffer(postUBO,0,postData);
  {
    const pass=enc.beginRenderPass({
      colorAttachments:[{view:texView,clearValue:{r:0,g:0,b:0,a:1},
        loadOp:"clear",storeOp:"store"}]});
    pass.setPipeline(postPipe);
    pass.setBindGroup(0,postBG);
    pass.draw(3); dbg.drawCalls++;
    pass.end();
  }

  // 4) GUN PASS — drawn LAST, straight onto the inked swapchain, so the revolver
  //    has its own material response under the same local light sample.
  //    Its own fresh depth guarantees it composites on top of the world.
  {
    const pass=enc.beginRenderPass({
      colorAttachments:[{view:texView,loadOp:"load",storeOp:"store"}],
      depthStencilAttachment:{view:depthView,depthClearValue:1,
        depthLoadOp:"clear",depthStoreOp:"store"}});
    pass.setVertexBuffer(0,gunVB);
    pass.setPipeline(gunPipe);
    pass.setBindGroup(0,gunBG,[0]);
    pass.draw(GUN_V); dbg.drawCalls++;
    pass.end();
  }

  device.queue.submit([enc.finish()]);

  // refresh the debug overlay (only does DOM work when the overlay is ON)
  updateDebugOverlay();
}

/* gun: build model matrix in VIEW space so it hangs in front of camera.
   We render the gun with its own MVP = proj * gunView, where gunView places it
   relative to the camera (identity view, offset model). */
const gunModel=new Float32Array(16);
const gunMVP=new Float32Array(16);
const gunProj=new Float32Array(16);
const gunData=new Float32Array(16+16+4+4);
const gunPose={open:0,handX:0,handY:0,handZ:0,stumble:0,roundVisible:false};
function updateGun(){
  reloadPose(gun,gunPose);
  for(let i=0;i<6;i++){
    const [a,b]=chamberFaceIdx[i];
    const mat=gun.chambers[i]?12:13;
    for(let v=a;v<b;v++)gunBase[v].m=mat;
  }
  const open=gunPose.open;
  const c=Math.cos(gun.cylAngle),s=Math.sin(gun.cylAngle);
  for(let i=drumStart;i<drumEnd;i++){
    const home=drumHome[i-drumStart],g=gunBase[i],p=home.p,n=home.n;
    g.p[0]=p[0]*c-p[1]*s-.235*open;g.p[1]=p[0]*s+p[1]*c-.015*open;g.p[2]=p[2];
    g.n[0]=n[0]*c-n[1]*s;g.n[1]=n[0]*s+n[1]*c;g.n[2]=n[2];
  }
  for(let i=supportStart;i<supportEnd;i++){
    const p=supportHome[i-supportStart],g=gunBase[i].p;
    g[0]=p[0]-.32*(1-open)-gunPose.handX+gunPose.stumble;
    g[1]=p[1]-1.8*(1-open)-gunPose.handY;
    g[2]=p[2]+gunPose.handZ;
  }
  for(let i=looseRoundStart;i<looseRoundEnd;i++){
    const p=looseRoundHome[i-looseRoundStart],g=gunBase[i].p;
    const visible=gunPose.roundVisible?open:0;
    g[0]=p[0]*visible-gunPose.handX;
    g[1]=p[1]*visible-gunPose.handY-1.5*(1-visible);
    g[2]=p[2]*visible+gunPose.handZ;
  }
  // scale the WHITE MUZZLE-FLASH STAR: full on the fire frame(s), collapsed to a point
  // (invisible) otherwise. Hard on/off => a 1-2 frame action mark. No allocation.
  {
    const fs=(gun.muzzle>0)?flashScale(preferences):0;
    const cx=GUN_MUZZLE[0], cy=GUN_MUZZLE[1], cz=GUN_MUZZLE[2];
    let bi=0;
    for(const [a,b] of gunFlashIdx){
      for(let v=a;v<b;v++){
        const g=gunBase[v];
        g.p[0]=cx+(gunFlashBase[bi]  -cx)*fs;
        g.p[1]=cy+(gunFlashBase[bi+1]-cy)*fs;
        g.p[2]=cz+(gunFlashBase[bi+2]-cz)*fs;
        bi+=3;
      }
    }
  }
  writeGunArr();
  device.queue.writeBuffer(gunVB,0,gunArr);

  // model transform: base position in front of camera, plus recoil rise, sway,
  // bob, and cylinder swing-out during reload. The real-revolver mesh is bigger than
  // the old block, so a uniform scale (GS) frames it heavy in the lower-right without
  // filling the screen. A base yaw cant angles the barrel across the frame (classic
  // FPS ready pose) so recoil (barrel rises) reads against the frame.
  m4id(gunModel);
  const GS=0.44;                               // overall gun scale (mesh is ~1.6u long)
  // place: x right, y down, z forward (negative). Sits low-right, barrel down-alley.
  // py raised so the fat cylinder/drum (the hero detail) clears the bottom of frame.
  const kick=weaponImpulse(player.shotAge)*motionScale(preferences);
  const run=player.runBlend;
  const px= 0.18-open*.08+run*.035 + player.weaponSwayX*0.5*motionScale(preferences);
  const py= -0.16+open*.10-run*.07 - player.weaponRise + Math.sin(player.bobPhase)*0.004*player.bobBlend
            - player.weaponSwayY*0.4*motionScale(preferences);
  const pz= -0.49-open*.14 + player.weaponRise*0.3+kick*.055;
  // apply a little pitch from recoil to tilt the muzzle up
  const tilt=player.recoilPitch*1.4 + player.weaponSwayY*0.3*motionScale(preferences)-open*.24+kick*.08+run*.10;
  const ct=Math.cos(-tilt),st=Math.sin(-tilt);
  // base yaw cant (barrel angled slightly left-across-frame) + reload swing-out.
  const openYaw=open*0.68 + 0.12+run*.15;        // 0.12 = canted ready pose
  const cy=Math.cos(openYaw), sy=Math.sin(openYaw);
  // compose scale * yaw(Y) * pitch(X) by hand into the 3x3 (column-major), no alloc.
  // pitch rows: Ry(tilt) about X. Then yaw about Y. Fold GS onto every axis.
  gunModel[0]=GS*cy;        gunModel[1]=0;        gunModel[2]=GS*(-sy);
  gunModel[4]=GS*(sy*st);   gunModel[5]=GS*ct;    gunModel[6]=GS*(cy*st);
  gunModel[8]=GS*(sy*ct);   gunModel[9]=GS*(-st); gunModel[10]=GS*(cy*ct);
  gunModel[12]=px;gunModel[13]=py;gunModel[14]=pz;

  // projection for the gun (narrower FOV so it reads big & heavy)
  m4persp(gunProj,0.9,cvs.width/cvs.height,0.01,10);
  m4mul(gunMVP,gunProj,gunModel);

  gunData.set(gunMVP,0);
  gunData.set(gunModel,16);
  // Sample at the player's actual height, use the same strongest light as stealth.
  litLevel(player.pos[0],player.pos[1],player.pos[2],false,playerLight);
  const lx=playerLight[0],ly=playerLight[1],lz=playerLight[2];
  gunData[32]=lx*cam.right[0]+ly*cam.right[1]+lz*cam.right[2];
  gunData[33]=lx*cam.up[0]+ly*cam.up[1]+lz*cam.up[2];
  gunData[34] = (lx*cam.fwd[0]+ly*cam.fwd[1]+lz*cam.fwd[2]) * -1;
  gunData[35]=playerLight[3];
  gunData[36]=timeAcc;gunData[37]=0;gunData[38]=0;
  gunData[39]=gun.muzzle>0?flashScale(preferences):0;
  device.queue.writeBuffer(gunUBO,0,gunData);
}

/* ---------------------------------------------------------------------------
   HUD helpers
   ------------------------------------------------------------------------ */
let hitFade=0, msgFade=0, msgHold=0;
function flashHit(){hitFade=1;}
function flashMsg(text,hold,color){
  msgEl.textContent=text;msgEl.style.color=color||"#ddd";
  msgFade=1;msgHold=hold;
}
function updateHUD(dt){
  if(hitFade>0){hitFade=Math.max(0,hitFade-dt*2.4);   // lingers a touch longer = brutal
    hitEl.style.opacity=hitFade*flashScale(preferences);
    // strong red vignette: dark red edges driving well inward on a hard hit
    const a=hitFade*0.85;
    hitEl.style.background="radial-gradient(ellipse at center,rgba(150,0,0,0.0) 28%,rgba(190,0,0,"+(a*0.55)+") 62%,rgba(210,0,0,"+a+") 100%)";}
  // directional damage indicator fades with the flash; angle set in hitPlayer()
  if(dmgDirFade>0){dmgDirFade=Math.max(0,dmgDirFade-dt*1.6);
    dmgDirEl.style.opacity=dmgDirFade*flashScale(preferences);
    dmgDirEl.style.transform="translate(-50%,-50%) rotate("+dmgDirAngle+"deg)";}
  if(msgHold>0){msgHold-=dt;}
  else if(msgFade>0){msgFade=Math.max(0,msgFade-dt*2);}
  msgEl.style.opacity=msgFade;
  updateStealthCue(dt);
  updateReloadHUD();
  updateContextHUD();
  updateStoryHUD();
}

function updateContextHUD(){
  const ready=pointerLocked&&!player.dead&&!story.completed&&isWeaponReady(gun);
  reserveEl.hidden=!pointerLocked||player.dead||story.completed;
  reserveEl.textContent="RESERVA "+gun.reserve;
  healthEl.hidden=!pointerLocked||player.dead||story.completed||player.hp===T.PLAYER_HP;
  healthEl.textContent=player.hp===1?"CRÍTICO":"HERIDO";
  let label="";
  if(ready){
    const sw=nearbySwitch();
    if(sw)label=isLightEnabled(activeLights,sw.lightIndex)?"APAGAR LÁMPARA":"ENCENDER LÁMPARA";
    else {
      const object=nearbyStoryObject();
      if(object){label=object.hold?"MANTÉN E · "+object.label:object.label;
        if(interaction.id===object.id)label="ABRIENDO · "+Math.min(100,Math.floor(interaction.elapsed/object.hold*100))+"%";
      }
    }
  }
  interactEl.hidden=!label;
  if(label)interactEl.textContent=label.startsWith("MANTÉN")||label.startsWith("ABRIENDO")?label:"E · "+label;
}
function updateStoryHUD(){
  const visible=pointerLocked&&!player.dead;
  storyEl.hidden=!visible||!story.beat;
  objectiveEl.hidden=!visible||!story.objective;
  if(!objectiveEl.hidden&&objectiveEl.textContent!==story.objective)objectiveEl.textContent=story.objective;
  if(story.beat&&lastStoryBeat!==story.beat){
    speakerEl.textContent=story.beat.speaker;
    beatEl.textContent=story.beat.text;
    storyEl.classList.toggle("chapter",!story.beat.speaker);
    lastStoryBeat=story.beat;
  }
  endingEl.hidden=!visible||!story.completed||!!story.beat||story.queue.length>0;
  if(!endingEl.hidden)missionResultEl.textContent=(traje.alive?"ESCAPASTE CON EL EXPEDIENTE":"EXPEDIENTE RECUPERADO · ZONA LIBRE")+" · "+(T.PLAYER_HP-player.hp)+" HERIDAS · "+metrics.shots+" DISPAROS";
}
/* ---------------------------------------------------------------------------
   SHADOW = STEALTH — the player's OWN exposure feedback (the user's complaint
   was "my visibility is the same in or out of shadow"). We read player.exposure
   (0=hidden, 1=exposed) and give a noir cue: a darkening edge vignette + a small
   Spanish badge that reads OCULTO (hidden) / EN SOMBRA (partial) / EXPUESTO (lit).
   Smoothed so it doesn't flicker on tiny exposure jitter. DOM writes only (cheap).
   ------------------------------------------------------------------------ */
let _stenSmooth=1;              // smoothed exposure for the cue (eases, no flicker)
function updateStealthCue(dt){
  // hide the cue entirely on the menu / death screen (no gameplay stealth then)
  if(!pointerLocked || player.dead){ stenEl.style.opacity=0; stlblEl.style.opacity=0; return; }
  const exp=player.exposure;                       // 0 hidden .. 1 exposed (already shaped)
  _stenSmooth+=(exp-_stenSmooth)*Math.min(1,8*dt); // ease toward current exposure
  const hidden=1-_stenSmooth;                      // 0 exposed .. 1 hidden
  // EDGE VIGNETTE: darkens the frame as you tuck into shadow (feel of being unseen).
  stenEl.style.opacity=(hidden*0.22).toFixed(3);
  // STATE BADGE: these describe exposure, never promise invisibility. Color stays restrained (no garish green).
  if(_stenSmooth<0.33){ stlblEl.textContent="EN SOMBRA";    stlblEl.style.color="#d0d0d0"; }
  else if(_stenSmooth<0.70){ stlblEl.textContent="EN PENUMBRA"; stlblEl.style.color="#b9b9b9"; }
  else { stlblEl.textContent="EXPUESTO"; stlblEl.style.color="#ececec"; }   // exposed = bright neutral
  // badge is faintest when fully exposed-and-safe-looking; a touch brighter in shadow
  // or when the danger (EXPUESTO) state is active, so the player clocks the change.
  const danger=_stenSmooth>0.70?0.9:0.0;
  stlblEl.style.opacity=Math.max(hidden*0.85, danger).toFixed(3);
}

/* ---------------------------------------------------------------------------
   MAIN LOOP
   ------------------------------------------------------------------------ */
let last=0, started=false;
function frame(now){
  requestAnimationFrame(frame);
  if(!device)return;
  let dt=(now-last)/1000; last=now;
  if(!(dt>0))dt=0.016;
  const rawDt=dt;
  if(dt>0.05)dt=0.05;   // clamp big hitches

  simulateFrame(dt,rawDt);
  resize();
  render(dt);
}

// Simulation boundary: run independently of the graphics submission in tests.
function simulateFrame(dt,rawDt=dt){
  if(pointerLocked && !player.dead && !story.completed){
    updateMovement(dt);
    updateReload(dt);
    updateTraje(dt);
    recordFrameMetric(metrics,dt,rawDt,{exposure:player.exposure,reloading:gun.reloading,
      contact:traje.acquired,aiState:traje.state});
    if(!player.dead)updateInteraction(dt);
    updateStory(dt);
  } else if(pointerLocked && story.completed){
    updateStory(dt);
  } else if(pointerLocked && player.dead){
    // frozen on death: let the corpse/blood settle visually, wait for ENTER.
    deathT+=dt;
    updateTraje(dt);     // keeps the Traje mesh baked (idle) — cheap, no fire while player.dead
  }
  updateCamera(dt);
  updateSparks(dt);
  updateHUD(dt);
}

/* ---------------------------------------------------------------------------
   VERIFICATION HOOK (art-director capture only — NOT gameplay).
   Lets the Playwright harness pose the camera on El Traje and guarantee a red
   blood splatter in frame so we can judge figure form, rim, and blood-red. This
   touches no FSM / movement / weapon state; it only reads positions and writes a
   decal + camera transform for the screenshot.
   ------------------------------------------------------------------------ */
// READ-ONLY live state probe for the capture harness (no gameplay mutation).
window.__metrics=()=>({current:metricsSnapshot(metrics),previous:attemptHistory.map(attempt=>({...attempt}))});
window.__peek = function(){
  return {
    px:+player.pos[0].toFixed(2), py:+player.pos[1].toFixed(2), pz:+player.pos[2].toFixed(2),
    yaw:+player.yaw.toFixed(2), pitch:+player.pitch.toFixed(2),
    loaded:gun.loaded, reserve:gun.reserve, hp:player.hp, reloadPhase:gun.rlPhase, reloadStep:gun.rlStep,
    chambers:gun.chambers.slice(), reloadMode, reloadLock:gun.rlLock,
    trajeX:+traje.x.toFixed(2), trajeZ:+traje.z.toFixed(2),
    trajeAlive:traje.alive, trajeState:traje.state,trajeId:traje.id,trajeShots:traje.shots,corpseVisible,interaction:interaction.id,
    trajeLean:+traje.lean.toFixed(2), trajeCanSee:traje.canSee,
    // SHADOW=STEALTH live values (for console/test verification of the mechanic)
    playerExposure:+player.exposure.toFixed(3), trajeExposure:+traje.exposure.toFixed(3),
    trajeAcquired:traje.acquired,trajeAmmo:traje.ammo,trajeWindup:traje.attackCue.active,
    trajeReaction:traje.reaction.kind,trajePoseX:trajePose.x,trajePoseZ:trajePose.z,
    trajeConfidence:traje.perception.confidence,trajeAggressive:traje.aggressive,
    trajeHasLast:traje.perception.hasLast,trajeLastX:traje.perception.lastX,trajeLastZ:traje.perception.lastZ,
    receptionLight:isLightEnabled(activeLights,1),serviceLight:isLightEnabled(activeLights,2),
    lightMask:enabledLightMask(activeLights),
    storyObjective:story.objective,storyBeat:story.beat?.text??null,storyCompleted:story.completed,
    storyFlags:{...story.flags},
  };
};
window.__noir_dbg = {
  trajePos(){ return { x: traje.x, z: traje.z, alive: traje.alive }; },
  // Put El Traje in a clean, cover-free spot standing fully exposed and lit, then
  // pose the camera a few units in front at eye level — a portrait pose to judge
  // the hatted silhouette + white rim. (Verification only; no FSM/gameplay change.)
  poseOnTraje(dist=2.6){
    const tx=-2.0, tz=8.0;              // near the LIT (+x-facing) wall so the dark
    attachCount=0; attachHead=0;        // clear any staged attached blood for a clean read
    trajePose.yaw=0;trajePose.fall=0;traje.x=tx; traje.z=tz; traje.lean=0; traje.flinch=0; traje.state="idle"; traje.stateT=0;
    trajePose.crouch=0; trajePose.armT=0; trajePose.flashT=0; traje.muzzle=0;trajePose.hitDrop=0;
    writeTrajeArr(tx, tz);              // re-bake the mesh at the clean pose
    updateTrajeCollider();
    // stand in FRONT of him (-z) slightly to his +x key side and look at his FACE so
    // the front-face marks (under-brim line, eye glints, lapel) read; close framing.
    player.pos[0]=tx+0.55; player.pos[1]=1.45; player.pos[2]=tz-dist;
    player.yaw=Math.PI-0.12;            // face toward the figure, slight angle
    player.pitch=0.12;
    player.recoilPitch=0; player.recoilYaw=0;
    updateCamera(0.016);
  },
  // stage the revolver mid-RELOAD with the cylinder swung out + a mix of loaded/empty
  // chambers, so a still can judge the in-world 6-chamber readout. (Visual pose only;
  // does not run the reload FSM — purely sets cylOpen + chamber flags for the shot.)
  poseReload(){
    gun.cylOpen=1.0;
    gun.chambers=[true,false,true,false,false,true]; gun.loaded=3;
    gun.rlPhase="operate";gun.rlIndex=1;gun.rlStep=1;gun.reloading=true;
  },
  // splatter red flesh blood across El Traje's chest/coat facing the camera (-z).
  // Routes through the hitscan flesh path so the blood ATTACHES to the figure.
  bloodOnTraje(){
    const cx=traje.x, cz=traje.z;
    for(let i=0;i<12;i++){
      const a=i*0.618;
      const ox=Math.cos(a*6.28)*0.30, oy=1.05+Math.sin(a*6.28)*0.60;
      spawnFleshBloodAttached(cx+ox, oy, cz-0.48, 0,0,-1, 0.26+((i*7)%5)*0.03, 0.12+i*0.07);
    }
  },
  // VISUAL-POSE probe: freeze El Traje mid-peek with the gun arm raised and the
  // white muzzle flash lit, so a still can judge the duck/fire/flash read. Touches
  // ONLY the visual pose + muzzle (no FSM/HP/timing). crouch<1 = risen, armT=1,
  // flash on. Pass fire=false for a ducked (fully crouched, tucked) stalk pose.
  poseFiring(fire=true){
    traje.leanDir=1;
    traje.state=fire?"peek":"stalk"; traje.lean=fire?0.9:0.0;
    traje.muzzle=fire?0.09:0;
    trajePose.crouch=fire?0.10:1.0;trajePose.hitDrop=0;
    trajePose.armT=fire?1.0:0.0;
    trajePose.flashT=fire?1:0;
    const leanOff=trajeLeanOffset();
    writeTrajeArr(traje.x+leanOff, traje.z);
    updateTrajeCollider();
    // frame the figure close & slightly to his key side so the gun arm + muzzle star read
    player.pos[0]=traje.x+leanOff+1.3; player.pos[1]=1.72; player.pos[2]=traje.z-2.6;
    player.yaw=Math.PI-0.30; player.pitch=-0.02;
    player.recoilPitch=0; player.recoilYaw=0;
    updateCamera(0.016);
  },
  // FRONT-ON firing view: stand dead in front (-z) of the firing figure so the white
  // muzzle-flash star faces the camera (how the player actually sees it down-alley).
  poseFiringFront(){
    this.poseFiring(true);
    const leanOff=trajeLeanOffset();
    player.pos[0]=traje.x+leanOff+0.5; player.pos[1]=1.72; player.pos[2]=traje.z-3.0;
    player.yaw=Math.PI-0.06; player.pitch=0.0;
    player.recoilPitch=0; player.recoilYaw=0;
    updateCamera(0.016);
  },
};

// VERIFICATION-ONLY: proves attached blood MOVES WITH the figure. Adds a decal on
// him, bakes its world x, shifts El Traje, re-bakes, and returns both world-x values
// so a test can assert the blood tracked (delta ≈ the figure's shift).
window.__bloodtest = function(){
  attachCount=0; attachHead=0;
  trajePose.yaw=0;trajePose.fall=0;traje.x=0; traje.z=10; traje.alive=true; trajePose.crouch=0;trajePose.hitDrop=0;
  writeTrajeArr(0,10);updateTrajeCollider();
  addAttachedBlood(0.2, 1.3, 9.6, 0,0,-1, 0.2, 0.3);   // decal on his chest
  bakeAttachedBlood();
  const x0=attachArr[0];                 // baked world x at pos 0
  traje.x=5.0;                           // move him +5 in x
  writeTrajeArr(5,10);updateTrajeCollider();
  bakeAttachedBlood();
  const x1=attachArr[0];                 // baked world x after the move
  attachCount=0; attachHead=0;
  return { x0:+x0.toFixed(3), x1:+x1.toFixed(3), delta:+(x1-x0).toFixed(3) };
};

// VERIFICATION-ONLY: hitbox precision. Poses El Traje, aims a ray from the player at
// his visible CHEST and his HAT, and at empty air just beside/above him, returning
// whether each ray registers an isTraje hit — so a test can assert the collider
// matches the visible silhouette (hits land, near-misses don't).
window.__hitboxtest = function(){
  attachCount=0; attachHead=0;
  trajePose.yaw=0;trajePose.fall=0;traje.x=0; traje.z=10; traje.alive=true; trajePose.crouch=0;trajePose.hitDrop=0; traje.lean=0; traje.leanDir=0;
  writeTrajeArr(0,10); updateTrajeCollider();
  const px=0, py=1.4, pz=2;               // player eye in front of him
  function rayHitsTraje(tx,ty,tz){
    const o=[px,py,pz];
    let dx=tx-px,dy=ty-py,dz=tz-pz; const L=Math.hypot(dx,dy,dz); dx/=L;dy/=L;dz/=L;
    const d=[dx,dy,dz];
    let best=1e9, hitTraje=false;
    for(const c of colliders){
      const r=rayBox(o,d,c.min,c.max);
      if(r.hit && r.t<best && r.t>0.05){ best=r.t; hitTraje=!!c.isTraje; }
    }
    return hitTraje;
  }
  return {
    chest: rayHitsTraje(0, 1.5, 10),      // dead-center chest -> MUST hit
    hat:   rayHitsTraje(0, 2.6, 10),      // the fedora crown -> MUST hit
    shoulder: rayHitsTraje(0.40, 2.0,10), // broad shoulder edge -> should hit
    missSide: rayHitsTraje(1.2, 1.5, 10), // well beside him -> must MISS
    missHigh: rayHitsTraje(0, 3.4, 10),   // above the hat -> must MISS
  };
};

// VERIFICATION-ONLY camera/figure probe for the lighting-capture harness. Writes
// camera + El Traje world position directly so a shot can be posed looking down the
// alley to judge cast shadows / pools. Touches NO FSM / weapon / HP / timing state.
window.__probe = function(px,py,pz,yaw,pitch,tx,tz){
  player.pos[0]=px; player.pos[1]=py; player.pos[2]=pz;
  player.yaw=yaw; player.pitch=pitch;
  player.recoilPitch=0; player.recoilYaw=0;
  trajePose.yaw=0;trajePose.fall=0;traje.x=tx; traje.z=tz; traje.lean=0; traje.flinch=0;trajePose.hitDrop=0;
  writeTrajeArr(tx,tz); updateTrajeCollider();
  updateCamera(0.016);
};

let booted=false;
let bootPromise=null;
function ensureBoot(){
  if(!bootPromise)bootPromise=initializeOnce().catch(error=>{fail("Error WebGPU: "+error.message);return false;});
  return bootPromise;
}
async function initializeOnce(){
  const ok=await boot();
  if(!ok)return false;
  booted=true;
  writeGunArr();
  device.queue.writeBuffer(gunVB,0,gunArr);
  resetTraje();                 // bake El Traje mesh + collider before first frame
  syncCylHUD();
  if(!started){started=true;requestAnimationFrame(frame);}
  return true;
}
// try to boot immediately so the first click is instant (pointer-lock still needs the click)
void ensureBoot();
syncCylHUD();
