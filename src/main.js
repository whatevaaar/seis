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
import { V3, vcross, vnorm, vsub, m4id, m4mul, m4persp, m4ortho, m4look } from "./renderer/math.js";
import { rayBox } from "./game/rayBox.js";
import {
  createGun, firstEmpty,
  startReload as rlStartReload, cancelReload as rlCancelReload,
  reloadInput as rlReloadInput, updateReload as rlUpdateReload,
} from "./game/reload.js";
import { worldWGSL } from "../shaders/world.js";
import { shadowWGSL } from "../shaders/shadow.js";
import { trajeOutlineWGSL } from "../shaders/trajeOutline.js";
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
const rlSweet=rlEl.querySelector(".sweet");
const rlMk=rlEl.querySelector(".mk");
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
  _dbgLines[6] ="world v   "+dbg.worldVerts+"  (tris "+((dbg.worldVerts/3)|0)+")";
  _dbgLines[7] ="blood/spk "+dbg.bloodInst+" / "+dbg.sparkInst+" inst";
  _dbgLines[8] ="canvas    "+dbg.cw+" x "+dbg.ch;
  _dbgLines[9] ="light     amb=0.17  shadowFloor=0.015  NdL=max(dot(N,L),0)";
  _dbgLines[10]="loaded    "+gun.loaded+"/6   rl="+gun.rlPhase;
  _dbgLines[11]="depthReady="+(depthReady?"1":"0")+"  booted="+(booted?"1":"0");
  // ---- EL TRAJE live AI state (watch `aggressive` flip when you press R) ----
  _dbgLines[12]="-- EL TRAJE ------------";
  _dbgLines[13]="player hp "+player.hp+"/"+T.PLAYER_HP+(player.dead?"  DEAD":"");
  _dbgLines[14]="traje     "+(traje.alive?("hp "+traje.hp+"/"+T.TRAJE_HP):"DOWN")
                +"  state="+traje.state;
  _dbgLines[15]="canSee="+(traje.canSee?"YES":"no ")+"   AGGRESSIVE="+(traje.aggressive?"*** YES ***":"no");
  _dbgLines[16]="peekT   "+f(traje.peekTimer,2)+"  lean="+f(traje.lean,2)+"  dir="+(traje.leanDir>0?"+":"-");
  _dbgLines[17]="cooldn  "+f(traje.cooldown,2)+"  fireT="+f(traje.fireTimer,2)+"  pos "+f(traje.x,1)+" "+f(traje.z,1);
  // ---- SHADOW = STEALTH live state (verify exposure drives detection/accuracy) ----
  _dbgLines[18]="-- STEALTH -------------";
  _dbgLines[19]="pl expo "+f(player.exposure,2)+"  -> accMult "+f(accuracyMultForExposure(player.exposure),2)
                +"  acqCh "+f(acquireChanceForExposure(player.exposure),2);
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

/* ---- the alley: a long corridor with walls, a floor, and cover geometry ---- */
const AW=7.0;         // half-width of alley
const AL=60.0;        // length (z from -4 .. AL)
// floor
box(-AW,-0.2,-4, AW,0, AL, 0, true, true);
// side walls (tall, hard shadow casters)
box(-AW-0.6,0,-4, -AW,9, AL, 1, true, true);
box( AW,0,-4,  AW+0.6,9, AL, 1, true, true);
// back wall + far wall (close the box)
box(-AW-0.6,0,-4.6, AW+0.6,9,-4, 1, true, true);
box(-AW-0.6,0,AL, AW+0.6,9,AL+0.6, 1, true, true);
// a few ceiling beams for dramatic hard shadow stripes (thin, high). SPARSE: every
// 12u so they read as clean rhythmic bars, not a busy comb across the ceiling.
for(let z=4;z<AL;z+=12){ box(-AW,8.2,z, AW,8.6,z+0.5, 1, false, true); }

// ---- COVER: columns / doorframes / crates / overturned tables ----
// pillars (break LOS down the corridor), alternating sides
const coverSpots=[
  // [x, z, type]
  [-3.2, 8, "pillar"], [ 3.0, 13, "pillar"],
  [ 1.0, 20, "crate"], [-2.4, 22, "table"],
  [-4.0, 27, "pillar"], [ 3.4, 30, "crate"],
  [ 0.4, 36, "table"], [-1.8, 40, "crate"],
  [ 3.0, 45, "pillar"], [-3.4, 48, "crate"],
];
for(const [x,z,ty] of coverSpots){
  if(ty==="pillar"){
    box(x-0.45,0,z-0.45, x+0.45,6.5,z+0.45, 3, true, true);         // column
    box(x-0.7,6.5,z-0.7, x+0.7,7.0,z+0.7, 3, true, true);          // capital
    box(x-0.7,0,z-0.7, x+0.7,0.35,z+0.7, 3, true, true);          // base
  } else if(ty==="crate"){
    const h=1.1+((x*z)%5)*0.08;
    box(x-0.65,0,z-0.65, x+0.65,h,z+0.65, 2, true, true);
    // a smaller stacked crate for silhouette interest
    box(x-0.35,h,z-0.1, x+0.45,h+0.75,z+0.55, 2, true, true);
  } else { // overturned table
    box(x-1.0,0,z-0.15, x+1.0,1.25,z+0.15, 2, true, true);          // table top on edge
    box(x-0.95,0,z-0.12, x-0.75,0.5,z+0.4, 2, true, true);          // leg
    box(x+0.75,0,z-0.12, x+0.95,0.5,z+0.4, 2, true, true);          // leg
  }
}

/* ---- NOIR SET-DRESSING (SIMPLIFIED for MOTION LEGIBILITY): the previous pass
   packed the midground with window frames, drainpipes, fire-escape rails, signs and
   moldings — in stills it read as "detail", but in motion it was clutter that buried
   the gun and the enemy. We now favour a FEW BOLD Sin-City masses + clean contours:
   one crisp baseboard + one crown line per wall (the long horizontal ink that gives
   the corridor depth), a sparse set of tall doorway-recesses as rhythm, and the hard
   white skylight band overhead. Everything else that competed is removed. All of this
   is DECORATION only (collide=false) — it never changes movement / LOS / feel.
   ------------------------------------------------------------------------ */
// ONE baseboard + ONE crown line per wall — the long horizontal ink lines that give
// the alley clean perspective depth without crowding the eye-level band.
for(const sx of [-1,1]){
  const wx = sx>0 ? AW : -AW;              // inner wall face
  box(wx-sx*0.12,0.0,-4,  wx, 0.30, AL, 1, false, true);   // baseboard (floor line)
  box(wx-sx*0.12,7.7,-4,  wx, 8.0, AL, 1, false, true);    // crown (ceiling line)
}
// sparse TALL DOORWAY RECESSES set into the walls — big simple dark rectangles that
// give the corridor rhythm & depth cues (where am I) without fine mullion clutter.
for(let z=10; z<AL-6; z+=16){
  for(const sx of [-1,1]){
    const wx = sx>0 ? AW : -AW;
    box(wx-sx*0.10, 0.0, z-0.9, wx, 4.4, z+0.9, 1, false, true);   // one bold door shape
  }
}
// HARD WHITE SKYLIGHT strip down the ceiling center — a bright paper light source &
// clean navigational "spine" overhead. Kept: it reads as a calm bright band, not clutter.
for(let z=0; z<AL; z+=5){ box(-1.4,8.55,z+0.4, 1.4,8.7,z+3.2, 3, false, true); }
// a FEW bold debris chunks near cover (one simple mass each — no fiddly slivers).
const debrisSpots=[[-3.0,25],[2.8,33],[-1.2,41]];
for(const [dx,dz] of debrisSpots){
  const h=0.45+((dx*7+dz)%3)*0.14;
  box(dx-0.45,0,dz-0.35, dx+0.4,h,dz+0.4, 2, false, true);          // one clean chunk
}

// ===========================================================================
// THE MOTIVATED KEY LIGHT — its VISIBLE SOURCE. matId 6 = pure blown-white
// emitter (the world shader forces it to paper-white, bypassing all shading, so
// the eye instantly reads WHERE the light comes from). This is the fixture whose
// POSITION the SDF shadow march obeys (ART.KEY_POS ~= (0, 2.4, 57.5), low & at the
// far end), so every pillar / cover / El Traje shadow radiates back toward the
// camera, AWAY from this one source. Placed LOW & down-alley => long raking
// shadows the design wants. All decoration (collide=false, blood=false): it never
// changes movement / LOS / feel. ONE shadow-casting key — the other ceiling lamps
// & skylight stay bright-but-passive (they do NOT drive the SDF march).
const KFZ = AL - 2.5;                 // far end of the corridor (z ~= 57.5)
// a BIG bright DOORWAY/WINDOW glare filling the far wall: the dominant source,
// unmistakable straight down the alley. Bottom near the floor, rising past
// mid-height — tall & wide so it reads as a blazing open doorway (and so it is NOT
// fully hidden behind down-alley cover / El Traje). It sits LOW enough (and the SDF
// KEY_POS lower still) to motivate the LONG raking shadows.
box(-3.2, 0.1, KFZ, 3.2, 5.6, KFZ+0.35, 6, false, false);
// a low-hung work-lamp box just in front of it, at the key's exact height, so the
// low point-source reads in 3D (a bright lamp hovering at chest/door height).
box(-1.0, 1.9, KFZ-0.7, 1.0, 3.0, KFZ-0.3, 6, false, false);

// ---- THE FILL LIGHTS' VISIBLE FIXTURES (motivated multi-light rig) ----
// Each shorter-range fill light in ART.LIGHTS gets a small blown-white ceiling lamp
// (matId 6) at its position so the viewer reads WHERE each pool of visibility comes
// from. The hero doorway (last light) is the big glare above; these are the hung
// lamps that keep the navigable floor WHITE. Decoration only (no collide / no blood).
for(let li=0; li<ART.LIGHTS.length; li++){
  if(li===ART.HERO_LIGHT_IDX) continue;         // hero = the doorway glare already built
  const [lx,ly,lz] = ART.LIGHTS[li];
  // a small bright lamp housing hung at the light's position (a flat blown panel).
  box(lx-0.55, ly-0.12, lz-0.45, lx+0.55, ly+0.05, lz+0.45, 6, false, false);
  // a short stem up to the ceiling so it reads as a HUNG fixture, not a floating box.
  box(lx-0.06, ly+0.05, lz-0.06, lx+0.06, 8.2, lz+0.06, 6, false, false);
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
const trajeArr=new Float32Array(trajeLocal.length);   // dynamic VB mirror
// local AABB half-extents (for building the world collider each frame). Matched to the
// VISIBLE silhouette so hits are PRECISE: X covers the broad shoulders / coat (0.48),
// Z is TIGHT to the figure's shallow depth (0.24) so you can't tag the air in front of
// or behind him, and the top rides the hat crown (2.86), dropping with the crouch. This
// is the hitbox fix — the old 0.46/0.46 box overhung the thin figure in Z (the floating
// blood the user saw) and under-covered the new broad shoulders in X.
const TRAJE_HALF_X=0.48, TRAJE_HALF_Z=0.24, TRAJE_TOP=2.86;
// per-frame visual pose state (visual ONLY — never touches FSM/peek/aggro TIMING):
//   crouch 0..1 (ducked behind cover), armT 0..1 (gun arm extended), flashT 0..1 (muzzle star)
const trajePose={crouch:0, armT:0, flashT:0};
// bake local verts + current world offset (tx,tz) into trajeArr (no alloc). Applies
// the visual pose: a crouch lowers the whole figure; the arm verts swing out by armT;
// the flash-star verts collapse to a point unless flashT>0.
function writeTrajeArr(tx,tz){
  const crouchDrop=trajePose.crouch*0.42;   // how far the duck lowers the mesh (world units)
  const armT=trajePose.armT, flashT=trajePose.flashT;
  for(let i=0;i<TRAJE_V;i++){
    const o=i*7, s=trajeLocal;
    const vend=o;                            // this vert's float offset
    let lx=s[o], ly=s[o+1], lz=s[o+2];
    // ARM: tuck in toward the body (-x, +z) when not extended (armT->0 hides it inside).
    if(vend>=ARM_START && vend<ARM_END){
      lx = lx - (1.0-armT)*0.30;             // slides back into the torso when tucked
      lz = lz + (1.0-armT)*0.22;
    }
    // FLASH star: collapse toward its center (invisible) unless firing this frame.
    if(vend>=FLASH_START && vend<FLASH_END){
      const cx=FIG_MUZZLE[0], cy=FIG_MUZZLE[1], cz=FIG_MUZZLE[2]-0.04;
      lx = cx + (lx-cx)*flashT;
      ly = cy + (ly-cy)*flashT;
      lz = cz + (lz-cz)*flashT;
    }
    trajeArr[o]  =lx+tx;
    trajeArr[o+1]=ly - crouchDrop;
    trajeArr[o+2]=lz+tz;
    trajeArr[o+3]=s[o+3];trajeArr[o+4]=s[o+4];trajeArr[o+5]=s[o+5];trajeArr[o+6]=s[o+6];
  }
}
void FIG_END; void tQuadN;

// El Traje runtime state + its hit collider (reused every frame; registered in
// `colliders` so the existing hitscan/rayBox logic sees it like any other box).
const traje={
  hp:T.TRAJE_HP,
  alive:true,
  x:T.TRAJE_START_Z*0, z:T.TRAJE_START_Z, // world position (y feet=0)
  coverIdx:0,            // which cover slot it hides behind
  leanDir:0,             // -1 / +1 : which side it leans toward to expose
  lean:0,                // 0 hidden .. 1 fully exposed (drives the visible tell)
  state:"stalk",         // stalk | peek | reposition | dead
  stateT:0,              // timer within state
  fireTimer:0,           // its own fire cooldown
  canSee:false,          // LOS to player this frame
  aggressive:false,      // reload-punish trigger active
  peekTimer:0,           // remaining expose time this peek
  cooldown:0,            // remaining hide time before next peek
  dstX:0, dstZ:0,        // reposition target
  deathT:0,              // death animation timer (silhouette drops)
  flinch:0,              // 0..1 hit-flinch amount (staggers the silhouette back; decays)
  exposure:1,            // SHADOW=STEALTH: litLevel at HIS chest (0=he's hidden in shadow, 1=lit/readable)
  acquired:false,        // did his acquisition roll succeed vs the player's exposure this peek?
  muzzle:0,              // >0 for 1-2 frames after HE fires -> drives the white flash star (visual)
};
// its hit box (mutated in place every frame; never reallocated)
const trajeCol={min:[0,0,0],max:[0,0,0],mat:4,blood:true,isTraje:true};
colliders.push(trajeCol);
// cover anchor points El Traje uses (taken from the alley cover geometry). It
// hides just behind each and leans out to one side. Precomputed once.
const trajeCover=[
  {x: 1.0, z:20, w:0.75}, {x:-2.4, z:22, w:1.1},
  {x: 3.4, z:30, w:0.75}, {x: 0.4, z:36, w:1.1},
  {x:-1.8, z:40, w:0.75}, {x: 3.0, z:45, w:0.55},
  {x:-3.4, z:48, w:0.75},
];

/* ===========================================================================
   litLevel(wx,wy,wz) — CPU MIRROR of the world-shader multi-light rig.
   Given a WORLD position, returns how LIT that point is: 0 = full shadow (every
   in-range light is occluded), 1 = fully lit (some light reaches it unoccluded).
   It tests the SAME ART.LIGHTS array + the SAME SDF occluders (cover boxes + the
   DYNAMIC El Traje box) + the SAME hard-shadow sphere-march as world.js, so a
   gameplay/stealth query stays CONSISTENT with what the player SEES on screen.

   A FOLLOW-UP STEALTH PASS should call litLevel(x, y, z) at e.g. the player's
   chest/feet (y ~ 0.1..1.0) each frame: a LOW return (~0) => the player stands in
   an authored black pool (hidden); ~1 => lit (visible). It reads the live `traje`
   position, so El Traje's own cast shadow counts as cover too. Zero per-frame
   allocation: all scratch is module-level, reused on every call.
   =========================================================================== */
// --- SDF occluders, mirrored from world.js mapScene() (cover masses, NOT the
//     floor/walls — a raking light would otherwise self-occlude the whole floor).
//     Each: [cx, cy, cz, hx, hy, hz]. Keep in lock-step with shaders/world.js.
const LIT_BOXES = [
  [-3.2, 3.25,  8.0, 0.70, 3.50, 0.70], // pillar
  [ 3.0, 3.25, 13.0, 0.70, 3.50, 0.70], // pillar
  [ 1.0, 0.95, 20.0, 0.65, 1.00, 0.65], // crate
  [-2.4, 0.70, 22.0, 1.00, 0.70, 0.30], // table
  [-4.0, 3.25, 27.0, 0.70, 3.50, 0.70], // pillar
  [ 3.4, 0.95, 30.0, 0.65, 1.00, 0.65], // crate
  [ 0.4, 0.70, 36.0, 1.00, 0.70, 0.30], // table
  [-1.8, 0.95, 40.0, 0.65, 1.00, 0.65], // crate
  [ 3.0, 3.25, 45.0, 0.70, 3.50, 0.70], // pillar
  [-3.4, 0.95, 48.0, 0.65, 1.00, 0.65], // crate
];
const LIT_EPS    = ART.SHADOW_EPS;
const LIT_BIAS   = ART.SHADOW_BIAS;
const LIT_STEPS  = ART.SHADOW_STEPS|0;
const LIT_MAXD   = ART.SHADOW_MAXDIST;
const LIT_K      = ART.SHADOW_K;
const LIT_SOFT   = ART.LIGHT_RANGE_SOFT;
function _sdBox(px,py,pz, cx,cy,cz, hx,hy,hz){
  const qx=Math.abs(px-cx)-hx, qy=Math.abs(py-cy)-hy, qz=Math.abs(pz-cz)-hz;
  const mx=Math.max(qx,0), my=Math.max(qy,0), mz=Math.max(qz,0);
  const outside=Math.sqrt(mx*mx+my*my+mz*mz);
  const inside=Math.min(Math.max(qx,Math.max(qy,qz)),0);
  return outside+inside;
}
function _litMapScene(px,py,pz){
  let d=1e9;
  for(let i=0;i<LIT_BOXES.length;i++){
    const b=LIT_BOXES[i];
    const dd=_sdBox(px,py,pz, b[0],b[1],b[2], b[3],b[4],b[5]);
    if(dd<d) d=dd;
  }
  // DYNAMIC El Traje occluder (same as the shader's uniform-fed box)
  if(traje.alive){
    const th=TRAJE_TOP*0.5;
    const _leanOff=traje.leanDir*T.AI_LEAN_DIST*traje.lean;
    const dd=_sdBox(px,py,pz, traje.x+_leanOff, th, traje.z, 0.34, Math.max(th,0.1), 0.34);
    if(dd<d) d=dd;
  }
  return d;
}
// hard-shadow sphere-march toward one light; 1=lit, 0=blocked (mirrors keyShadow).
function _litMarch(ox,oy,oz, dx,dy,dz, maxT){
  let res=1.0;
  let t=LIT_BIAS;
  const lim=Math.min(maxT, LIT_MAXD);
  for(let i=0;i<LIT_STEPS;i++){
    if(t>lim) break;
    const h=_litMapScene(ox+dx*t, oy+dy*t, oz+dz*t);
    if(h<LIT_EPS) return 0.0;
    res=Math.min(res, LIT_K*h/t);
    t+=Math.min(Math.max(h,0.06),1.2);
  }
  return res<0?0:(res>1?1:res);
}
function litLevel(wx,wy,wz){
  let anyReach=0.0;
  const L=ART.LIGHTS;
  for(let i=0;i<L.length;i++){
    const lx=L[i][0], ly=L[i][1], lz=L[i][2], rng=L[i][3];
    let tx=lx-wx, ty=ly-wy, tz=lz-wz;
    const dist=Math.sqrt(tx*tx+ty*ty+tz*tz);
    if(dist>rng) continue;                 // out of range => skip (cheap)
    const inv=1.0/Math.max(dist,1e-4);
    tx*=inv; ty*=inv; tz*=inv;
    // soft range falloff (edge of the pool), identical to the shader
    const a=rng*(1.0-LIT_SOFT), b=rng;
    let s=(dist-a)/Math.max(b-a,1e-4); s=s<0?0:(s>1?1:s); s=s*s*(3-2*s);
    const fall=1.0-s;
    const vis=_litMarch(wx,wy,wz, tx,ty,tz, dist);
    const reach=vis*fall;
    if(reach>anyReach) anyReach=reach;
  }
  return anyReach;                          // 0 = full shadow, 1 = lit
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
function exposureAt(wx,wy,wz){
  const lit=litLevel(wx,wy,wz);               // 0..1 raw from the shared rig/SDF
  return Math.pow(lit, T.STEALTH_EXPOSE_GAMMA); // shaped exposure
}
// Map player exposure -> El Traje's ACCURACY multiplier: full in light = 1.0,
// full in shadow = STEALTH_ACCURACY_MIN (never 0 — shadow helps, not invincible).
function accuracyMultForExposure(exp){
  return T.STEALTH_ACCURACY_MIN + (1-T.STEALTH_ACCURACY_MIN)*exp;
}
// Map player exposure -> acquisition chance (chance El Traje LOCKS ON this peek):
// full in light = 1.0 (always acquires), full in shadow = STEALTH_DETECT_MIN.
function acquireChanceForExposure(exp){
  return T.STEALTH_DETECT_MIN + (1-T.STEALTH_DETECT_MIN)*exp;
}

/* ===========================================================================
   EL TRAJE — runtime AI (FSM + line-of-sight + hitscan fire at the player).

   FSM:  stalk (hidden, break LOS)  ->  peek (lean out, expose, then fire)
         ->  reposition (slide to a new cover slot)  -> back to stalk.

   The HEART: a single boolean `traje.aggressive` = (player reloading || loaded===0).
   When it flips true (you press R / run dry), El Traje shrinks its peek cooldown,
   sharpens reaction + accuracy, and exposes LONGER to press the attack — it goes
   for your worst moment. When false it plays cautious (respects cover, short peeks).

   All behavior reuses the EXISTING hitscan/rayBox against the EXISTING colliders
   for LOS, so cover geometry blocks the enemy exactly like it blocks the player.
   Zero per-frame allocation: all scratch (_tLOSo/_tLOSd) is preallocated.
   =========================================================================== */
// center of the Traje chest at its *current* world x/z (feet y=0). Reused scratch.
const _tLOSo=V3(), _tLOSd=V3();
const TRAJE_EYE_Y=1.55;        // chest/eye height the Traje fires from & is seen at
// Does the Traje (at its current world x/z, plus a lateral lean offset) have a
// clear line of sight to the player's eye? Rays the existing colliders; any box
// between them (except the Traje's own) that is hit closer than the player blocks.
function trajeHasLOS(leanOffX){
  const ex=traje.x+leanOffX, ey=TRAJE_EYE_Y, ez=traje.z;
  const dx=player.pos[0]-ex, dy=player.pos[1]-ey, dz=player.pos[2]-ez;
  const dist=Math.hypot(dx,dy,dz); if(dist<0.001)return true;
  _tLOSo[0]=ex;_tLOSo[1]=ey;_tLOSo[2]=ez;
  _tLOSd[0]=dx/dist;_tLOSd[1]=dy/dist;_tLOSd[2]=dz/dist;
  for(const c of colliders){
    if(c===trajeCol)continue;         // never block on itself
    if(c.mat===0)continue;            // ground slab doesn't occlude a chest-high ray
    const r=rayBox(_tLOSo,_tLOSd,c.min,c.max);
    if(r.hit && r.t>0.05 && r.t<dist-0.15)return false;  // something in the way
  }
  return true;
}
// pick the cover slot nearest the player but still down-alley of the Traje, so it
// keeps pressing forward through the corridor. Returns an index into trajeCover.
function pickCover(curIdx){
  let best=curIdx, bestScore=-1e9;
  for(let i=0;i<trajeCover.length;i++){
    if(i===curIdx)continue;
    const cv=trajeCover[i];
    // prefer cover roughly between its current pos and the player (advance),
    // and not absurdly far to cross. Score = closeness-to-player minus travel.
    const toPlayer=Math.hypot(cv.x-player.pos[0], cv.z-player.pos[2]);
    const travel  =Math.hypot(cv.x-traje.x,       cv.z-traje.z);
    const score=-toPlayer*1.0 - travel*0.5;
    if(score>bestScore){bestScore=score;best=i;}
  }
  return best;
}
// fire one hitscan shot at the player; accuracy roll decides hit. On a hit, deal
// 1 HP, red flash + camera hit-react. Always spit a muzzle spark off the Traje.
function trajeFire(){
  let acc=T.AI_ACCURACY + (traje.aggressive?T.AI_AGGRO_ACC_BONUS:0);
  // SHADOW=STEALTH: a player standing in a black pool is a harder target — scale
  // the base accuracy by the exposure multiplier (full light = x1, full shadow =
  // x STEALTH_ACCURACY_MIN, never 0). Stepping into light to shoot is a real risk.
  acc*=accuracyMultForExposure(player.exposure);
  // muzzle spark at the leaned-out chest so the shot reads
  const mx=traje.x+traje.leanDir*T.AI_LEAN_DIST*traje.lean, my=TRAJE_EYE_Y, mz=traje.z;
  for(let i=0;i<4;i++){
    addSpark(mx,my,mz,(Math.random()*2-1)*2.5,Math.random()*2+1,(Math.random()*2-1)*2.5,0.12+Math.random()*0.1);
  }
  traje.muzzle=0.09;   // light the white muzzle-flash star for ~1-2 frames (visual tell he SHOT)
  if(Math.random()<=acc){ hitPlayer(); }
}
// FSM + motion. dt-driven. Called from the main loop while the match is live.
function updateTraje(dt){
  if(!traje.alive){
    // death: silhouette drops; keep it collider-less so shots pass through.
    traje.deathT+=dt;
    traje.lean=Math.max(0,traje.lean-dt*4);
    traje.muzzle=0; trajePose.flashT=0;
    trajePose.armT=Math.max(0,trajePose.armT-dt*4);
    trajePose.crouch=Math.min(1,trajePose.crouch+dt*3);   // crumples down
    writeTrajeArr(traje.x, traje.z);
    return;
  }
  // hit-flinch decays (drives the visible stagger baked below)
  if(traje.flinch>0)traje.flinch=Math.max(0,traje.flinch-dt/T.TRAJE_FLINCH_TIME);
  // ---- SHADOW = STEALTH: per-frame exposure for BOTH sides (0=hidden,1=lit) ----
  // Player exposure (at chest) drives how well El Traje can acquire + hit you.
  player.exposure = exposureAt(player.pos[0], T.STEALTH_CHEST_Y, player.pos[2]);
  // El Traje's OWN exposure (at his leaned chest) drives his stealth tells (rim/
  // cast-shadow dimming) — computed from the SAME lit rig so it mirrors the screen.
  {
    const _lo=traje.leanDir*T.AI_LEAN_DIST*traje.lean;
    traje.exposure = exposureAt(traje.x+_lo, TRAJE_EYE_Y, traje.z);
  }
  // ---- the HEART: reload-punish trigger. One boolean. ----
  traje.aggressive = (gun.reloading || gun.loaded===0);

  // fire cooldown always ticks down
  if(traje.fireTimer>0)traje.fireTimer-=dt;
  traje.stateT+=dt;

  if(traje.state==="stalk"){
    // hidden behind cover, breaking LOS. Lean tucks back in.
    traje.lean=Math.max(0,traje.lean-dt*5);
    // cooldown before the next peek; AGGRESSIVE shrinks it hard (presses you).
    traje.cooldown-=dt;
    if(traje.cooldown<=0){
      // choose a lean direction that would actually expose LOS to the player.
      const dxp=player.pos[0]-traje.x;
      traje.leanDir = dxp>=0 ? 1 : -1;      // lean toward the player's side
      // if that side has no LOS, try the other side; if neither, reposition instead
      if(trajeHasLOS(traje.leanDir*T.AI_LEAN_DIST)){ /* good */ }
      else if(trajeHasLOS(-traje.leanDir*T.AI_LEAN_DIST)){ traje.leanDir=-traje.leanDir; }
      else { enterReposition(); return; }
      traje.state="peek"; traje.stateT=0;
      traje.peekTimer=T.AI_PEEK_TIME*(traje.aggressive?T.AI_AGGRO_PEEK_LONGER:1);
      // SHADOW=STEALTH acquisition roll (layered on top of the UNCHANGED peek
      // TIMING): a player in shadow is often NOT locked on this peek (so he can
      // reload in the dark safely); a lit player is reliably acquired. Aggressive
      // (you're reloading/empty) lifts the floor so he still presses your worst
      // moment — but stepping fully into light is always the clean acquire.
      let acq=acquireChanceForExposure(player.exposure);
      if(traje.aggressive) acq=Math.min(1, acq+0.25);   // presses harder, but shadow still helps
      traje.acquired = (Math.random() < acq);
    }
  } else if(traje.state==="peek"){
    // lean OUT over AI_PEEK_LEAN (the telegraph), hold exposed, then tuck back.
    const leanT=Math.min(1, traje.stateT/T.AI_PEEK_LEAN);
    traje.peekTimer-=dt;
    traje.lean = traje.peekTimer>0 ? leanT : Math.max(0,traje.lean-dt*6);
    // LOS this frame from the leaned-out position
    traje.canSee = trajeHasLOS(traje.leanDir*T.AI_LEAN_DIST*traje.lean);
    // reaction gate: must be exposed a beat before it can fire (readable tell).
    const react=T.AI_REACTION*(traje.aggressive?T.AI_AGGRO_REACT_MULT:1);
    const exposed=traje.lean>0.6;
    // SHADOW=STEALTH: he only fires if he ACQUIRED you this peek (shadow can make
    // him whiff the lock entirely). The react/peek TIMING is untouched — detection
    // is the only thing layered on top.
    if(exposed && traje.canSee && traje.acquired && traje.stateT>=T.AI_PEEK_LEAN+react && traje.fireTimer<=0){
      trajeFire();
      traje.fireTimer=T.AI_FIRE_COOLDOWN;
    }
    if(traje.peekTimer<=0 && traje.lean<=0.02){
      // done peeking -> either reposition (move cover) or stalk (short hide).
      // While aggressive it tends to reposition less and re-peek fast.
      if(!traje.aggressive && Math.random()<0.5){ enterReposition(); }
      else {
        traje.state="stalk"; traje.stateT=0;
        traje.cooldown=T.AI_PEEK_COOLDOWN*(traje.aggressive?T.AI_AGGRO_PEEK_MULT:1);
      }
    }
  } else if(traje.state==="reposition"){
    // slide toward the target cover slot; break LOS while moving.
    traje.lean=Math.max(0,traje.lean-dt*5);
    traje.canSee=false;
    const dx=traje.dstX-traje.x, dz=traje.dstZ-traje.z;
    const d=Math.hypot(dx,dz);
    const step=T.AI_MOVE_SPEED*dt;
    if(d<=step || d<0.05){
      traje.x=traje.dstX; traje.z=traje.dstZ;
      traje.state="stalk"; traje.stateT=0;
      traje.cooldown=T.AI_PEEK_COOLDOWN*(traje.aggressive?T.AI_AGGRO_PEEK_MULT:1);
    } else {
      traje.x+=dx/d*step; traje.z+=dz/d*step;
    }
  }

  // ---- VISUAL POSE (reads the FSM; NEVER changes timing). The figure DUCKS behind
  // cover when hidden/stalking/repositioning, RISES + raises the gun arm as he leans
  // out to peek, and the muzzle star flashes the frame he fires. crouch/armT are
  // driven by lean + state so you can SEE him duck and shoot. ----
  if(traje.muzzle>0)traje.muzzle=Math.max(0,traje.muzzle-dt);
  // crouch: fully ducked (1) when tucked in (lean~0 while stalking/reposition), rising
  // to standing (0) as he leans out to peek. Smoothed toward the target each frame.
  let crouchTarget;
  if(traje.state==="peek")      crouchTarget = 1.0 - Math.min(1, traje.lean*1.1);   // stands as he peeks out
  else if(traje.state==="stalk")crouchTarget = 1.0;                                 // ducked behind cover
  else                          crouchTarget = 0.85;                                // reposition: mostly low, moving
  trajePose.crouch += (crouchTarget - trajePose.crouch)*Math.min(1, dt*9);
  // the gun arm follows the lean (comes up as he exposes), snaps fuller while firing.
  const armTarget = Math.max(traje.lean, traje.muzzle>0?1:0);
  trajePose.armT += (armTarget - trajePose.armT)*Math.min(1, dt*14);
  // flash star: hard on for the muzzle window, else off (no smoothing -> 1-2 frames).
  trajePose.flashT = traje.muzzle>0 ? 1 : 0;

  // bake the Traje mesh at its current world pos + lateral lean, update collider.
  // A hit-flinch shoves the silhouette back (down-alley, away from the player) and
  // jitters it laterally so a landed shot reads instantly as a stagger.
  const leanOff=traje.leanDir*T.AI_LEAN_DIST*traje.lean;
  const fl=traje.flinch;
  const flinchZ=(traje.z>player.pos[2]?1:-1)*fl*0.28;
  const flinchX=Math.sin(fl*40)*fl*0.07;
  writeTrajeArr(traje.x+leanOff+flinchX, traje.z+flinchZ);
  updateTrajeCollider(leanOff);
}
function enterReposition(){
  traje.coverIdx=pickCover(traje.coverIdx);
  const cv=trajeCover[traje.coverIdx];
  // stand just behind the cover (slightly down-alley of it, away from player)
  traje.dstX=cv.x;
  traje.dstZ=cv.z + (cv.z>player.pos[2]?0.9:-0.9);
  traje.state="reposition"; traje.stateT=0; traje.lean=0;
}
// mutate the shared hit box in place (no alloc) around the Traje's leaned pos. The
// collider tracks the VISIBLE pose: the crouch lowers the mesh, so the hittable top
// drops by the same crouchDrop writeTrajeArr applies — a shot at his ducked
// silhouette registers, and you can't tag the air above a crouched figure.
function updateTrajeCollider(leanOff){
  const cx=traje.x+leanOff, cz=traje.z;
  const crouchDrop=trajePose.crouch*0.42;
  trajeCol.min[0]=cx-TRAJE_HALF_X; trajeCol.min[1]=0;                   trajeCol.min[2]=cz-TRAJE_HALF_Z;
  trajeCol.max[0]=cx+TRAJE_HALF_X; trajeCol.max[1]=TRAJE_TOP-crouchDrop; trajeCol.max[2]=cz+TRAJE_HALF_Z;
}
// put El Traje back at the start of the encounter (reused by resetEncounter).
function resetTraje(){
  traje.hp=T.TRAJE_HP; traje.alive=true;
  traje.x=0; traje.z=T.TRAJE_START_Z;
  traje.coverIdx=2; traje.leanDir=1; traje.lean=0;   // coverIdx 2 ~ (3.4,30), down-alley
  traje.fireTimer=0; traje.canSee=false; traje.aggressive=false;
  traje.peekTimer=0; traje.cooldown=T.AI_PEEK_COOLDOWN; traje.deathT=0;
  // start by sliding into cover so the first read is clean (not standing exposed).
  traje.dstX=trajeCover[2].x; traje.dstZ=trajeCover[2].z+0.9;
  traje.state="reposition"; traje.stateT=0;
  traje.muzzle=0;
  trajePose.crouch=0.85; trajePose.armT=0; trajePose.flashT=0;
  writeTrajeArr(traje.x, traje.z);
  updateTrajeCollider(0);
}

/* ===========================================================================
   WEBGPU BOOT
   =========================================================================== */
let device,ctx,fmt,depthTex,shadowTex,shadowView;
// offscreen scene color target (the whole scene renders here first; the post pass
// reads it and writes the inked result to the swapchain). rgba16float keeps the
// over-exposed paper highlights + blood chroma intact before thresholding.
let sceneTex,sceneView;
const SCENE_FMT="rgba16float";
const SHADOW_SZ=2048;

async function boot(){
  if(!navigator.gpu){fail("WebGPU no disponible. Usa un Chrome/Edge reciente (chrome://flags → WebGPU).");return false;}
  let adapter;
  try{adapter=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});}catch(e){}
  if(!adapter){fail("Sin adaptador WebGPU. Activa la aceleración por hardware / actualiza los drivers de la GPU.");return false;}
  device=await adapter.requestDevice();
  device.lost.then(info=>{if(info.reason!=="destroyed")fail("Dispositivo GPU perdido: "+info.message);});
  ctx=cvs.getContext("webgpu");
  fmt=navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({device,format:fmt,alphaMode:"opaque"});
  buildPipelines();
  resize();
  return true;
}

/* ---- shared uniform buffers (allocated once, written per-frame) ---- */
let uboScene,uboShadow,worldVB,bloodVB,attachVB,sparkVB,gunVB,quadVB,trajeVB,postUBO;
const postData=new Float32Array(4);   // frame, invW, invH, time
const SCENE_FLOATS=  // viewProj(16)+lightVP(16)+lightDir(4)+camPos(4)+params(4)+traje(4)
  16+16+4+4+4+4;
const sceneData=new Float32Array(SCENE_FLOATS);
const shadowData=new Float32Array(16);

/* ---------------------------------------------------------------------------
   PIPELINES
   ------------------------------------------------------------------------ */
let worldPipe,trajeOutlinePipe,shadowPipe,bloodPipe,sparkPipe,gunPipe,gunOutlinePipe,postPipe;
let worldBG,shadowBG,gunBG,sampComp;
let postBG,postBGL,sampLin;
let gunUBO;

function buildPipelines(){
  uboScene=device.createBuffer({size:SCENE_FLOATS*4,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  uboShadow=device.createBuffer({size:16*4,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  // two 256-aligned slices: [0]=body params (outline=0), [256]=outline params (=1)
  gunUBO=device.createBuffer({size:512,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  postUBO=device.createBuffer({size:4*4,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});

  worldVB=device.createBuffer({size:worldVerts.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  device.queue.writeBuffer(worldVB,0,worldVerts);
  // El Traje dynamic mesh (same 7-float layout as the world) — rewritten each frame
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
  const trajeOutlineMod=device.createShaderModule({code:trajeOutlineWGSL});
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

  // ---- El Traje outline shell pipeline (front-face culled, pushed hull) ----
  trajeOutlinePipe=device.createRenderPipeline({
    layout:device.createPipelineLayout({bindGroupLayouts:[worldBGL]}),
    vertex:{module:trajeOutlineMod,entryPoint:"vs",buffers:[{arrayStride:7*4,attributes:[
      {shaderLocation:0,offset:0,format:"float32x3"},
      {shaderLocation:1,offset:12,format:"float32x3"},
      {shaderLocation:2,offset:24,format:"float32"},
    ]}]},
    fragment:{module:trajeOutlineMod,entryPoint:"fs",targets:[{format:SCENE_FMT}]},
    primitive:{topology:"triangle-list",cullMode:"front"},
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
  // player's anchor is a crisp black-ink revolver with a clean white rim that the
  // fullscreen threshold/blur can never wash away or merge into black cover.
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
  // OUTLINE shell: same mesh pushed out along normals, FRONT-face culled so only
  // the expanded back shell shows — a guaranteed clean white border on every side.
  gunOutlinePipe=device.createRenderPipeline({
    layout:device.createPipelineLayout({bindGroupLayouts:[gunBGL]}),
    vertex:{module:gunMod,entryPoint:"vs",buffers:[{arrayStride:7*4,attributes:[
      {shaderLocation:0,offset:0,format:"float32x3"},
      {shaderLocation:1,offset:12,format:"float32x3"},
      {shaderLocation:2,offset:24,format:"float32"},
    ]}]},
    fragment:{module:gunMod,entryPoint:"fs",targets:[{format:fmt}]},
    primitive:{topology:"triangle-list",cullMode:"front"},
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
   On death they are committed once into the static world ring so the kill pool
   stays on the ground. Zero per-frame allocation (preallocated typed arrays). */
const ATTACH_MAX=72;
const attachLocal=new Float32Array(ATTACH_MAX*BLOOD_STRIDE); // lx,ly,lz,size,seed,lnx,lny,lnz
const attachArr=new Float32Array(ATTACH_MAX*BLOOD_STRIDE);   // world-baked mirror (drawn)
let attachCount=0, attachHead=0;
// add a decal attached to the figure, given a WORLD hit point + normal. Stored as
// local by subtracting his current (un-crouched) world x/z so re-baking is exact.
function addAttachedBlood(wx,wy,wz,nx,ny,nz,size,seed){
  const i=attachHead*BLOOD_STRIDE;
  attachLocal[i]  =wx-traje.x;           // local x (feet origin)
  attachLocal[i+1]=wy + trajePose.crouch*0.42;  // undo the crouch drop so it re-applies on bake
  attachLocal[i+2]=wz-traje.z;           // local z
  attachLocal[i+3]=size;attachLocal[i+4]=seed;
  attachLocal[i+5]=nx;attachLocal[i+6]=ny;attachLocal[i+7]=nz;
  attachHead=(attachHead+1)%ATTACH_MAX;
  if(attachCount<ATTACH_MAX)attachCount++;
}
// re-bake all attached decals to world at the figure's CURRENT pose. Called each
// frame before the draw. No allocation.
function bakeAttachedBlood(){
  const crouchDrop=trajePose.crouch*0.42;
  for(let k=0;k<attachCount;k++){
    const i=k*BLOOD_STRIDE;
    attachArr[i]  =attachLocal[i]  +traje.x;
    attachArr[i+1]=attachLocal[i+1]-crouchDrop;
    attachArr[i+2]=attachLocal[i+2]+traje.z;
    attachArr[i+3]=attachLocal[i+3];attachArr[i+4]=attachLocal[i+4];
    attachArr[i+5]=attachLocal[i+5];attachArr[i+6]=attachLocal[i+6];attachArr[i+7]=attachLocal[i+7];
  }
}
// FLESH blood that attaches to the figure (used by the hitscan + capture hook).
function spawnFleshBloodAttached(x,y,z,nx,ny,nz,size,seed){
  addAttachedBlood(x,y,z,nx,ny,nz,size,seed);
}
// on death, freeze the attached decals into the static world ring so they persist.
function commitAttachedBloodToWorld(){
  const crouchDrop=trajePose.crouch*0.42;
  for(let k=0;k<attachCount;k++){
    const i=k*BLOOD_STRIDE;
    addBlood(attachLocal[i]+traje.x, attachLocal[i+1]-crouchDrop, attachLocal[i+2]+traje.z,
             attachLocal[i+5],attachLocal[i+6],attachLocal[i+7], attachLocal[i+3], attachLocal[i+4]);
  }
  attachCount=0; attachHead=0;
}

const SPARK_STRIDE=5;   // center(3) size(1) life(1)  + (velocity stored in parallel arrays)
const sparkArr=new Float32Array(T.SPARK_MAX*SPARK_STRIDE);
const sparkVel=new Float32Array(T.SPARK_MAX*3);
const sparkLife=new Float32Array(T.SPARK_MAX);
let sparkActive=0;

function addSpark(x,y,z,vx,vy,vz,life){
  if(sparkActive>=T.SPARK_MAX)return;
  const k=sparkActive++;
  const i=k*SPARK_STRIDE;
  sparkArr[i]=x;sparkArr[i+1]=y;sparkArr[i+2]=z;
  sparkArr[i+3]=0.05+Math.random()*0.04;sparkArr[i+4]=life;
  sparkVel[k*3]=vx;sparkVel[k*3+1]=vy;sparkVel[k*3+2]=vz;
  sparkLife[k]=life;
}
function updateSparks(dt){
  let w=0;
  for(let k=0;k<sparkActive;k++){
    let L=sparkLife[k]-dt;
    if(L<=0)continue;
    sparkLife[k]=L;
    const si=k*3;
    sparkVel[si+1]-=28*dt; // gravity on sparks
    const i=k*SPARK_STRIDE;
    sparkArr[i]+=sparkVel[si]*dt;
    sparkArr[i+1]+=sparkVel[si+1]*dt;
    sparkArr[i+2]+=sparkVel[si+2]*dt;
    sparkArr[i+4]=L;
    if(w!==k){ // compact
      sparkArr.copyWithin(w*SPARK_STRIDE, i, i+SPARK_STRIDE);
      sparkVel.copyWithin(w*3, si, si+3);
      sparkLife[w]=L;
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
    gpush([cx,cy,z0],[p[0],p[1],z0],[q[0],q[1],z0],[cx,cy,z0], 0,0,-1, capMat);
    gpush([cx,cy,z1],[q[0],q[1],z1],[p[0],p[1],z1],[cx,cy,z1], 0,0, 1, capMat);
  }
}

// ===== REAL REVOLVER (held low-right, canted; points -z into the scene) ==========
// (1) LONG BARREL BAR with a top strap — a confident long dark bar forward.
gbox(-0.045,-0.015,-1.00, 0.045,0.065,-0.34, 10);   // barrel (long)
gbox(-0.055, 0.045,-1.00, 0.055,0.085,-0.34, 10);   // top strap / rib
// (1b) WHITE RAKING HIGHLIGHT down the TOP of the barrel — one hard thin white stroke
//      = instant metal + weight. A NARROW bright quad inset on the top strap so the
//      black barrel edges still frame it (reads as a glint on dark metal, not a slab).
gquad([-0.012,0.087,-0.97],[0.012,0.087,-0.97],[0.012,0.087,-0.38],[-0.012,0.087,-0.38], 0,1,0, 15);
// front sight nub
gbox(-0.012,0.085,-1.00, 0.012,0.12,-0.95, 10);
// (2) THE FAT ROUND CYLINDER / DRUM (the game's core mechanic — must read). A
//     faceted prism, wider than the frame; 6 chamber dots sit around its front face.
const DRUM_CX=0.0, DRUM_CY=0.0, DRUM_R=0.135;
gcyl(DRUM_CX,DRUM_CY, -0.34,-0.04, DRUM_R, 12, 11, 11);
// six chamber dots arranged in a ring on the REAR face of the drum (z=-0.03), the
// face the player actually sees from behind the gun — so the 6-chamber loaded/empty
// readout reads IN-WORLD (loaded = filled dot, empty = dark hole). Mirrors the HUD.
const chamberFaceIdx=[];
for(let i=0;i<6;i++){
  const a=(i/6)*Math.PI*2 + Math.PI/6;
  const cxp=DRUM_CX+Math.cos(a)*0.078, cyp=DRUM_CY+Math.sin(a)*0.078;
  const before=gunBase.length;
  // a small round-ish dot (quad) on the rear face: loaded (filled) vs empty flips mat.
  const s=0.030;
  gquad([cxp-s,cyp-s,-0.028],[cxp+s,cyp-s,-0.028],[cxp+s,cyp+s,-0.028],[cxp-s,cyp+s,-0.028], 0,0,1, 12, i);
  chamberFaceIdx.push([before,gunBase.length]);
}
// (3) FRAME / top-strap block tying barrel to grip; (3b) TRIGGER GUARD loop.
gbox(-0.05,-0.10,-0.06, 0.05,0.09, 0.10, 10);        // frame body behind the drum
gbox(-0.045,-0.20,0.02, 0.045,-0.10,0.14, 10);       // trigger-guard front bar
gbox(-0.02,-0.17,0.00, 0.02,-0.08,0.04, 10);         // trigger
// (4) CURVED GRIP angling DOWN-BACK (a few stacked slabs sweeping back = the curve).
gbox(-0.055,-0.30,0.10, 0.055,-0.06,0.22, 14);       // grip upper
gbox(-0.05,-0.46,0.17, 0.05,-0.28,0.30, 14);         // grip mid (swept back)
gbox(-0.045,-0.58,0.24, 0.045,-0.44,0.36, 14);       // grip base (further back = curve)
// (5) HAMMER SPUR at the back, raised up (the cocked read).
gbox(-0.022,0.07,0.08, 0.022,0.20,0.15, 10);         // hammer body
gquad([-0.022,0.20,0.10],[0.022,0.20,0.10],[0.022,0.15,0.18],[-0.022,0.15,0.18], 0,0.6,0.8, 10); // spur tip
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
  weaponSwayX:0, weaponSwayY:0,
  landDip:0,
  hp:T.PLAYER_HP,
  dead:false,
  hitReact:0,     // camera hit-react kick (decays), set when the Traje tags you
  exposure:1,     // SHADOW=STEALTH: litLevel at chest (0=hidden in shadow, 1=fully lit/exposed)
};
const cam={
  eye:V3(), fwd:V3(0,0,-1), right:V3(1,0,0), up:V3(0,1,0),
};

/* ---------------------------------------------------------------------------
   REVOLVER + RELOAD STATE MACHINE (state lives in `gun`; the FSM transitions
   are the pure, unit-tested core imported from ./game/reload.js. The DOM/HUD
   side effects it needs are injected via `rlHud`, so behavior is byte-identical
   to the original inline functions while the transitions stay testable.)
   ------------------------------------------------------------------------ */
const gun=createGun();
// side-effect bag the reload FSM calls into (DOM message flashes + HUD mirror +
// the timing bar's show/position/hide). These are the exact side effects the
// original inline reload functions performed.
const rlHud={
  flashMsg(text,hold,color){ flashMsg(text,hold,color); },
  syncCylHUD(){ syncCylHUD(); },
  showReloadBar(center,halfW){
    rlEl.style.display="block";
    const w=halfW*2*100;                      // percent width
    rlSweet.style.left=((center-halfW)*100)+"%";
    rlSweet.style.width=w+"%";
  },
  hideReloadBar(){ rlEl.style.display="none"; },
};
// thin wrappers so call sites stay identical to the single-file original.
function startReload(){ rlStartReload(gun,rlHud); }
function cancelReload(){ rlCancelReload(gun,rlHud); }
function reloadInput(){ return rlReloadInput(gun,rlHud); }
function updateReload(dt){ rlUpdateReload(gun,dt,rlHud); }

/* ---- FIRE ---- */
let fireQueued=false;
function tryFire(){
  if(gun.fireTimer>0)return;
  // If reloading: firing CANCELS the reload, snaps cylinder shut, fires what's loaded.
  if(gun.reloading){
    cancelReload();
    // fall through to fire this same click if a round is chambered
  }
  if(gun.loaded<=0){ flashMsg("CLIC",0.25,"#888"); gun.fireTimer=0.18; return; }
  // consume a loaded chamber (first loaded one)
  for(let i=0;i<6;i++){ if(gun.chambers[i]){ gun.chambers[i]=false; break; } }
  gun.loaded--;
  gun.fireTimer=T.FIRE_COOLDOWN;
  // recoil kick
  player.recoilPitch+=T.RECOIL_PITCH;
  player.recoilYaw+=(Math.random()*2-1)*T.RECOIL_YAW;
  player.weaponRise+=T.WEAPON_RISE;
  gun.cylSpin+=Math.PI/3;  // advance cylinder a notch
  gun.muzzle=0.08;         // light the white muzzle-flash star for ~1-2 frames (visual)
  // crosshair flash
  xhEl.classList.add("recoil");
  setTimeout(()=>xhEl.classList.remove("recoil"),90);
  // hitscan
  doHitscan();
  syncCylHUD();
}

/* ---- HUD sync ---- */
function syncCylHUD(){
  for(let i=0;i<6;i++){
    const e=chamberEls[i];
    e.className="ch "+(gun.chambers[i]?"l":"e");
    if(gun.reloading && i===gun.rlIndex && (gun.rlPhase==="sweep"||gun.rlPhase==="jam"))
      e.classList.add("active");
  }
}
function updateReloadHUD(){
  if(gun.reloading && gun.rlPhase==="sweep"){
    rlMk.style.left=(gun.sweepT*100)+"%";
    rlMk.style.opacity="1";
  } else if(gun.rlPhase==="jam"){
    rlMk.style.opacity="0.3";
  }
  syncCylHUD();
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
    traje.flinch=1;
    traje.hp-=1;
    if(traje.hp<=0)trajeDeath(hx,hy,hz);
    return;
  }
  // ENVIRONMENT HIT (walls / cover / floor) -> MONOCHROME marks only (chroma≈0).
  // No red: the ink post-process preserves red-chroma pixels as blood, so world
  // impacts MUST be grayscale or they'd wrongly read as earned color.
  spawnEnvImpact(hx,hy,hz,hnx,hny,hnz);
}

/* ---------------------------------------------------------------------------
   COMBAT RESOLUTION — player getting hit, player death, Traje death.
   ------------------------------------------------------------------------ */
// El Traje tags the player: drop 1 HP, red flash + camera hit-react. Death on 0.
function hitPlayer(){
  if(player.dead || !traje.alive)return;
  player.hp-=T.TRAJE_DMG;
  flashHit();                       // strong red vignette (the only color)
  player.hitReact=1;                // camera kick (decays in updateCamera)
  // a backward/upward camera jolt so the hit is FELT, not just seen
  player.recoilPitch+=0.05;
  player.recoilYaw+=(Math.random()*2-1)*0.04;
  // DIRECTIONAL DAMAGE INDICATOR: aim a red arc at the shooter (El Traje). We take
  // the world vector from the player to the Traje, then express its bearing RELATIVE
  // to where the player is looking (yaw) so the arc points to the real screen side.
  const sx=traje.x+traje.leanDir*T.AI_LEAN_DIST*traje.lean, sz=traje.z;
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
  player.dead=true; deathT=0;
  flashMsg("ESTÁS MUERTO — ENTER",1e9,"#d4111a");
}
// player killed El Traje: satisfying drop + a pool of blood, encounter won.
function trajeDeath(hx,hy,hz){
  traje.alive=false; traje.deathT=0;
  // freeze the blood stuck to him into the world so the kill stain persists on the floor
  commitAttachedBloodToWorld();
  // a burst of blood at the kill + a spreading pool at the feet
  for(let i=0;i<40;i++){
    const a=Math.random()*Math.PI*2, r=Math.random()*0.9;
    addBlood(hx+Math.cos(a)*r, hy-Math.random()*1.2, hz+Math.sin(a)*r*0.4,
             0,0,1, 0.12+Math.random()*0.2, Math.random());
  }
  for(let i=0;i<30;i++){
    const a=Math.random()*Math.PI*2, r=Math.random()*1.3;
    addBlood(traje.x+Math.cos(a)*r, 0.01, traje.z+Math.sin(a)*r,
             0,1,0, 0.22+Math.random()*0.3, Math.random());   // floor pool
  }
  for(let i=0;i<14;i++){
    addSpark(hx,hy,hz,(Math.random()*2-1)*3,Math.random()*4,(Math.random()*2-1)*3,0.2+Math.random()*0.2);
  }
  // shrink the collider to nothing so it stops occluding / blocking shots
  trajeCol.min[0]=trajeCol.min[1]=trajeCol.min[2]=0;
  trajeCol.max[0]=trajeCol.max[1]=trajeCol.max[2]=0;
  flashMsg("EL TRAJE CAYÓ — ENTER",1e9,"#d4111a");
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
function spawnEnvImpact(x,y,z,nx,ny,nz){
  spawnDecals(x,y,z,nx,ny,nz,T.BLOOD_PER_HIT_WALL,0.35,0.05,0.06,false);
  // a small core scuff (gray), seed negative => monochrome in the shader
  addBlood(x,y,z,nx,ny,nz,0.09+Math.random()*0.06,-(0.001+Math.random()));
  for(let i=0;i<6;i++){
    const sp=2+Math.random()*4;
    addSpark(x,y,z, nx*sp+(Math.random()*2-1)*2, ny*sp+Math.random()*3+1, nz*sp+(Math.random()*2-1)*2, 0.18+Math.random()*0.15);
  }
}

/* ---------------------------------------------------------------------------
   INPUT
   ------------------------------------------------------------------------ */
const keys=Object.create(null);
let pointerLocked=false;

startEl.addEventListener("click",async()=>{
  const ok=await ensureBoot();
  if(!ok)return;
  try{await cvs.requestPointerLock();}catch(e){}
});
document.addEventListener("pointerlockchange",()=>{
  pointerLocked=(document.pointerLockElement===cvs);
  startEl.style.display=pointerLocked?"none":"flex";
});
document.addEventListener("mousemove",(e)=>{
  if(!pointerLocked)return;
  player.yaw   -= e.movementX*T.MOUSE_SENS;
  player.pitch -= e.movementY*T.MOUSE_SENS;
  const lim=Math.PI/2-0.05;
  if(player.pitch>lim)player.pitch=lim;
  if(player.pitch<-lim)player.pitch=-lim;
});
document.addEventListener("mousedown",(e)=>{
  if(!pointerLocked)return;
  if(player.dead)return;         // no firing/reload input while dead; ENTER to restart
  if(e.button===0){
    // LEFT-CLICK is contextual:
    //  - mid-reload sweep -> it's the SEAT (rhythm) input for the current chamber.
    //  - otherwise         -> fire.
    if(gun.reloading){
      reloadInput();           // seat / jam judging (ignored unless in sweep phase)
    } else {
      tryFire();
    }
  } else if(e.button===2){
    // RIGHT-CLICK = commit-to-fire: snaps the cylinder shut and shoots whatever
    // is loaded (e.g. 3 of 6). This is the cancelable-reload "bail out" action.
    tryFire();
  }
});
// no browser context menu during play (right-click is a game input)
window.addEventListener("contextmenu",(e)=>{ if(pointerLocked)e.preventDefault(); });
document.addEventListener("keydown",(e)=>{
  const k=e.code;
  keys[k]=true;
  // DEBUG overlay toggle — works whether or not the mouse is locked, so you can
  // read numbers off the screen even if the 3D is black or you're at the menu.
  if(k==="Backquote"){ dbg.on=!dbg.on; dbgEl.style.display=dbg.on?"block":"none";
    if(!dbg.on)dbgEl.textContent=""; e.preventDefault(); return; }
  if(!pointerLocked)return;
  if(k==="Enter"){resetEncounter();return;}   // works even while dead (restart)
  if(player.dead)return;                        // other game inputs frozen on death
  if(k==="KeyR")startReload();
  if(k==="Space" && player.onGround){ player.vel[1]=T.JUMP_VEL; player.onGround=false; }
  // allow a dedicated reload-timing key too (F) for players who prefer it
  if(k==="KeyF" && gun.reloading && gun.rlPhase==="sweep")reloadInput();
});
document.addEventListener("keyup",(e)=>{keys[e.code]=false;});

function resetEncounter(){
  player.pos[0]=0;player.pos[1]=T.EYE_HEIGHT;player.pos[2]=0;
  player.vel[0]=player.vel[1]=player.vel[2]=0;
  // SPAWN FACES DOWN THE ALLEY (+z). yaw=PI makes camera-forward +z so the
  // playable corridor (and El Traje at +z) is visible immediately, not the
  // back wall at z=-4 behind the player.
  player.yaw=Math.PI;player.pitch=0;
  player.hp=T.PLAYER_HP;player.dead=false;player.hitReact=0;deathT=0;
  hitFade=0;dmgDirFade=0;hitEl.style.opacity=0;dmgDirEl.style.opacity=0;
  gun.chambers=[true,true,true,true,true,true];gun.loaded=6;
  gun.reloading=false;gun.rlPhase="idle";gun.cylOpen=0;
  bloodCount=0;bloodHead=0;bloodDirty=true;sparkActive=0;
  attachCount=0;attachHead=0;              // clear blood stuck to the (now reset) figure
  for(const d of dummies)d.hp=240;
  resetTraje();
  rlEl.style.display="none";
  syncCylHUD();
  flashMsg("RECARGA EL CALLEJÓN",0.6,"#d4111a");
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
  if(keys["KeyW"]){ix+=fx;iz+=fz;}
  if(keys["KeyS"]){ix-=fx;iz-=fz;}
  if(keys["KeyD"]){ix+=rx;iz+=rz;}
  if(keys["KeyA"]){ix-=rx;iz-=rz;}
  const il=Math.hypot(ix,iz);
  const sprint=keys["ShiftLeft"]||keys["ShiftRight"];
  const maxV=sprint?T.SPRINT_MAX:T.MOVE_MAX;
  if(il>0){ix/=il;iz/=il;}

  const accel=player.onGround?T.MOVE_ACCEL:T.AIR_ACCEL;
  // accelerate toward desired velocity (inertia)
  if(il>0){
    player.vel[0]+=ix*accel*dt;
    player.vel[2]+=iz*accel*dt;
    // clamp horizontal speed
    const hs=Math.hypot(player.vel[0],player.vel[2]);
    if(hs>maxV){const s=maxV/hs;player.vel[0]*=s;player.vel[2]*=s;}
  } else if(player.onGround){
    // friction decel (heavy but not instant)
    const hs=Math.hypot(player.vel[0],player.vel[2]);
    if(hs>0){
      const drop=Math.min(hs,T.GROUND_FRICTION*dt);
      const s=(hs-drop)/hs;
      player.vel[0]*=s;player.vel[2]*=s;
    }
  }
  // gravity
  player.vel[1]-=T.GRAVITY*dt;

  // integrate with simple swept-axis AABB collision vs colliders
  moveAxis(0,player.vel[0]*dt);
  moveAxis(2,player.vel[2]*dt);
  const wasAir=!player.onGround;
  moveAxisY(player.vel[1]*dt, wasAir);
}
const FLOOR_Y=0.0;     // top of the ground slab (vertical rest handled explicitly)
function collidesAt(px,py,pz){
  // player as a vertical capsule approximated by an AABB.
  // feet sit a touch ABOVE the floor so the ground slab never catches us as a wall.
  const feet=py-T.EYE_HEIGHT;           // world-space foot height
  const minY=feet+0.08, maxY=py-0.02;
  for(const c of colliders){
    if(c.mat===4)continue; // allow brushing the dummy (feel) — hitscan handles damage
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
  const moveAmt=Math.min(1,hs/T.MOVE_MAX);
  player.bobBlend+=(moveAmt-player.bobBlend)*Math.min(1,5*dt);   // slower ease = heavier
  if(player.onGround)player.bobPhase+=dt*T.BOB_FREQ*Math.PI*2*(0.7+moveAmt*0.5);
  // vertical: tiny, single-frequency, |sin| so weight settles each step (no bounce up)
  const bobV=-Math.abs(Math.sin(player.bobPhase))*T.BOB_AMP_V*player.bobBlend;
  const bobH=Math.sin(player.bobPhase)*T.BOB_AMP_H*player.bobBlend;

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
  cam.eye[1]=player.pos[1]+bobV - player.landDip*0.3;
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
  sceneData[36]=cam.eye[0];sceneData[37]=cam.eye[1];sceneData[38]=cam.eye[2];sceneData[39]=0;
  // params.z = El Traje outline-shell normal push (world units). The world shader
  // ignores params.z for the body, so it only affects the figure's inverted-hull outline.
  // params.w = El Traje EXPOSURE (SHADOW=STEALTH): 0 he's in shadow (dim his rim/
  // cast-shadow tell, floored so the enemy is NEVER lost), 1 fully lit/readable.
  sceneData[40]=timeAcc;sceneData[41]=asp;sceneData[42]=0.045;
  sceneData[43]=traje.alive?traje.exposure:1.0;
  // traje dynamic SDF: current leaned world x/z (feet y=0), top height, alive flag.
  // Lets the world-shader ray-march produce El Traje's REAL cast shadow on the floor.
  const _leanOff=traje.leanDir*T.AI_LEAN_DIST*traje.lean;
  sceneData[44]=traje.x+_leanOff;
  sceneData[45]=traje.z;
  sceneData[46]=traje.alive?TRAJE_TOP:0.0;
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
  if(attachCount>0 && traje.alive){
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
    pass.draw(worldVertCount); dbg.drawCalls++;
    // El Traje casts a shadow too (same depth-only pipeline, dynamic VB)
    pass.setVertexBuffer(0,trajeVB);
    pass.draw(TRAJE_V); dbg.drawCalls++;
    pass.end();
  }

  // 2) MAIN PASS (world + blood + sparks) -> OFFSCREEN scene color target.
  // Clear to PAPER WHITE: anything the geometry doesn't cover reads as bright
  // paper, not a dark void. (The post pass will keep it white.)
  const texView=ctx.getCurrentTexture().createView();
  const depthView=depthTex.createView();
  {
    const pass=enc.beginRenderPass({
      colorAttachments:[{view:sceneView,clearValue:{r:0.95,g:0.95,b:0.95,a:1},
        loadOp:"clear",storeOp:"store"}],
      depthStencilAttachment:{view:depthView,depthClearValue:1,
        depthLoadOp:"clear",depthStoreOp:"store"}});
    // world
    pass.setPipeline(worldPipe);
    pass.setBindGroup(0,worldBG);
    pass.setVertexBuffer(0,worldVB);
    pass.draw(worldVertCount); dbg.drawCalls++; dbg.mainPassRan=1;
    // El Traje: WHITE OUTLINE SHELL first (front-culled pushed hull) so the figure
    // always carries a clean paper-white silhouette that pops from black cover...
    pass.setVertexBuffer(0,trajeVB);
    if(traje.alive){
      pass.setPipeline(trajeOutlinePipe);
      pass.setBindGroup(0,worldBG);
      pass.draw(TRAJE_V); dbg.drawCalls++;
    }
    // ...then the black-ink figure body on top (same world shader, mats 4/5).
    pass.setPipeline(worldPipe);
    pass.setBindGroup(0,worldBG);
    pass.draw(TRAJE_V); dbg.drawCalls++;
    // blood decals (the only color)
    if(bloodCount>0){
      pass.setPipeline(bloodPipe);
      pass.setBindGroup(0,worldBG);
      pass.setVertexBuffer(0,bloodVB);
      pass.draw(6,bloodCount); dbg.drawCalls++;
    }
    // blood STUCK TO EL TRAJE (re-baked to his current pose each frame — moves with him)
    if(attachCount>0 && traje.alive){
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
  //    thresholds luminance to white paper / black ink with a halftone transition
  //    band + print grain, preserves blood red, writes to the SWAPCHAIN.
  // frame counter (integer) drives deterministic grain; wrapped to stay precise.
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
  //    is a crisp always-readable anchor (black ink body + clean white rim) that
  //    the fullscreen ink threshold/blur can never wash away or merge into black.
  //    Its own fresh depth guarantees it composites on top of the world.
  {
    const pass=enc.beginRenderPass({
      colorAttachments:[{view:texView,loadOp:"load",storeOp:"store"}],
      depthStencilAttachment:{view:depthView,depthClearValue:1,
        depthLoadOp:"clear",depthStoreOp:"store"}});
    pass.setVertexBuffer(0,gunVB);
    // 4a) WHITE OUTLINE SHELL (uniform slice @256, outline=1, front-face culled)
    pass.setPipeline(gunOutlinePipe);
    pass.setBindGroup(0,gunBG,[256]);
    pass.draw(GUN_V); dbg.drawCalls++;
    // 4b) BLACK-INK BODY on top (uniform slice @0, outline=0, back-face culled)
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
function updateGun(){
  // rewrite chamber matIds: loaded chambers filled bright dot, empty chambers open hole
  for(let i=0;i<6;i++){
    const [a,b]=chamberFaceIdx[i];
    const mat=gun.chambers[i]?12:13;
    for(let v=a;v<b;v++)gunBase[v].m=mat;
  }
  // scale the WHITE MUZZLE-FLASH STAR: full on the fire frame(s), collapsed to a point
  // (invisible) otherwise. Hard on/off => a 1-2 frame action mark. No allocation.
  {
    const fs=(gun.muzzle>0)?1.0:0.0;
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
  const GS=0.55;                               // overall gun scale (mesh is ~1.6u long)
  // place: x right, y down, z forward (negative). Sits low-right, barrel down-alley.
  // py raised so the fat cylinder/drum (the hero detail) clears the bottom of frame.
  const px= 0.17 + player.weaponSwayX*0.5;
  const py= -0.15 - player.weaponRise + Math.sin(player.bobPhase)*0.004*player.bobBlend
            - player.weaponSwayY*0.4;
  const pz= -0.42 + player.weaponRise*0.3;
  // apply a little pitch from recoil to tilt the muzzle up
  const tilt=player.recoilPitch*1.4 + player.weaponSwayY*0.3;
  const ct=Math.cos(-tilt),st=Math.sin(-tilt);
  // base yaw cant (barrel angled slightly left-across-frame) + reload swing-out.
  const openYaw=gun.cylOpen*0.5 + 0.12;        // 0.12 = canted ready pose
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
  gunData[32]=lightDir[0];gunData[33]=lightDir[1];gunData[34]=lightDir[2];gunData[35]=0;
  gunData[36]=timeAcc;
  // BODY slice @0: outline=0
  gunData[37]=0.0; gunData[38]=0.0;
  device.queue.writeBuffer(gunUBO,0,gunData);
  // OUTLINE slice @256: outline=1, push amount (local units) for the white shell
  gunData[37]=1.0; gunData[38]=0.012;
  device.queue.writeBuffer(gunUBO,256,gunData);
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
    hitEl.style.opacity=hitFade;
    // strong red vignette: dark red edges driving well inward on a hard hit
    const a=hitFade*0.85;
    hitEl.style.background="radial-gradient(ellipse at center,rgba(150,0,0,0.0) 28%,rgba(190,0,0,"+(a*0.55)+") 62%,rgba(210,0,0,"+a+") 100%)";}
  // directional damage indicator fades with the flash; angle set in hitPlayer()
  if(dmgDirFade>0){dmgDirFade=Math.max(0,dmgDirFade-dt*1.6);
    dmgDirEl.style.opacity=dmgDirFade;
    dmgDirEl.style.transform="translate(-50%,-50%) rotate("+dmgDirAngle+"deg)";}
  if(msgHold>0){msgHold-=dt;}
  else if(msgFade>0){msgFade=Math.max(0,msgFade-dt*2);}
  msgEl.style.opacity=msgFade;
  updateStealthCue(dt);
  updateReloadHUD();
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
  stenEl.style.opacity=(hidden*0.9).toFixed(3);
  // STATE BADGE: three readable noir states. Color stays restrained (no garish green).
  if(_stenSmooth<0.33){ stlblEl.textContent="OCULTO";    stlblEl.style.color="#8fb0c8"; }
  else if(_stenSmooth<0.70){ stlblEl.textContent="EN SOMBRA"; stlblEl.style.color="#b9b9b9"; }
  else { stlblEl.textContent="EXPUESTO"; stlblEl.style.color="#d4111a"; }   // exposed = danger red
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
  if(dt>0.05)dt=0.05;   // clamp big hitches

  if(pointerLocked && !player.dead){
    if(gun.fireTimer>0)gun.fireTimer-=dt;
    if(gun.muzzle>0)gun.muzzle-=dt;    // decay the white muzzle-flash window (visual)
    updateMovement(dt);
    updateReload(dt);
    updateTraje(dt);
  } else if(pointerLocked && player.dead){
    // frozen on death: let the corpse/blood settle visually, wait for ENTER.
    deathT+=dt;
    updateTraje(dt);     // keeps the Traje mesh baked (idle) — cheap, no fire while player.dead
  }
  updateCamera(dt);
  updateSparks(dt);
  updateHUD(dt);
  resize();
  render(dt);
}

/* ---------------------------------------------------------------------------
   VERIFICATION HOOK (art-director capture only — NOT gameplay).
   Lets the Playwright harness pose the camera on El Traje and guarantee a red
   blood splatter in frame so we can judge figure form, rim, and blood-red. This
   touches no FSM / movement / weapon state; it only reads positions and writes a
   decal + camera transform for the screenshot.
   ------------------------------------------------------------------------ */
// READ-ONLY live state probe for the capture harness (no gameplay mutation).
window.__peek = function(){
  return {
    px:+player.pos[0].toFixed(2), py:+player.pos[1].toFixed(2), pz:+player.pos[2].toFixed(2),
    yaw:+player.yaw.toFixed(2), pitch:+player.pitch.toFixed(2),
    loaded:gun.loaded, hp:player.hp,
    trajeX:+traje.x.toFixed(2), trajeZ:+traje.z.toFixed(2),
    trajeAlive:traje.alive, trajeState:traje.state,
    trajeLean:+traje.lean.toFixed(2), trajeCanSee:traje.canSee,
    // SHADOW=STEALTH live values (for console/test verification of the mechanic)
    playerExposure:+player.exposure.toFixed(3), trajeExposure:+traje.exposure.toFixed(3),
    trajeAcquired:traje.acquired,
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
    traje.x=tx; traje.z=tz; traje.lean=0; traje.flinch=0; traje.state="idle"; traje.stateT=0;
    trajePose.crouch=0; trajePose.armT=0; trajePose.flashT=0; traje.muzzle=0;
    writeTrajeArr(tx, tz);              // re-bake the mesh at the clean pose
    updateTrajeCollider(0);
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
    trajePose.crouch=fire?0.10:1.0;
    trajePose.armT=fire?1.0:0.0;
    trajePose.flashT=fire?1:0;
    const leanOff=traje.leanDir*T.AI_LEAN_DIST*traje.lean;
    writeTrajeArr(traje.x+leanOff, traje.z);
    updateTrajeCollider(leanOff);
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
    const leanOff=traje.leanDir*T.AI_LEAN_DIST*traje.lean;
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
  traje.x=0; traje.z=10; traje.alive=true; trajePose.crouch=0;
  addAttachedBlood(0.2, 1.3, 9.6, 0,0,-1, 0.2, 0.3);   // decal on his chest
  bakeAttachedBlood();
  const x0=attachArr[0];                 // baked world x at pos 0
  traje.x=5.0;                           // move him +5 in x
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
  traje.x=0; traje.z=10; traje.alive=true; trajePose.crouch=0; traje.lean=0; traje.leanDir=0;
  writeTrajeArr(0,10); updateTrajeCollider(0);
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
  traje.x=tx; traje.z=tz; traje.lean=0; traje.flinch=0;
  writeTrajeArr(tx,tz); updateTrajeCollider(0);
  updateCamera(0.016);
};

let booted=false;
async function ensureBoot(){
  if(booted)return true;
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
ensureBoot();
syncCylHUD();
