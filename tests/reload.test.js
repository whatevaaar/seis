import test from "node:test";
import assert from "node:assert/strict";
import { T } from "../src/config/constants.js";
import {
  createGun, resetGun, addReserve, firstEmpty, emptyChambersCount, startReload, cancelReload,
  reloadInput, updateReload, fireRound, isWeaponReady, reloadPose, RELOAD_STEPS,
  RELOAD_BINDINGS,
} from "../src/game/reload.js";

const tick=(g,dt)=>updateReload(g,dt+0.001);
const make=(spent=1)=>{
  const g=createGun();
  for(let n=0;n<spent;n++){assert.equal(fireRound(g),"fired");tick(g,T.FIRE_COOLDOWN);}
  return g;
};
const open=(g)=>{
  assert.equal(startReload(g),true);
  tick(g,T.RL_OPEN_TIME);
  assert.equal(g.rlPhase,"operate");
};
const step=(g,direction)=>{
  assert.equal(reloadInput(g,direction),"accepted");
  tick(g,T.RL_STEP_TIME);
};
const round=(g)=>{
  for(const {direction} of RELOAD_STEPS)step(g,direction);
  tick(g,T.RL_SEAT_TIME);
};
const close=(g)=>{
  assert.equal(cancelReload(g),true);
  tick(g,T.RL_CLOSE_TIME);
  assert.equal(g.rlPhase,"idle");
};
const invariant=g=>{
  assert.equal(g.loaded,6-emptyChambersCount(g));
  assert.ok(g.loaded>=0&&g.loaded<=6);
  assert.ok(g.rlStep>=0&&g.rlStep<=RELOAD_STEPS.length);
  assert.ok(g.cylOpen>=0&&g.cylOpen<=1);
  assert.equal(g.reloading,["open","operate","seat","full"].includes(g.rlPhase));
};

test("fresh gun has six rounds, valid phase and ready latch",()=>{
  const g=createGun();invariant(g);
  assert.equal(g.loaded,6);assert.equal(firstEmpty(g),-1);assert.ok(isWeaponReady(g));
  assert.equal(startReload(g),false);
});
test("fire consumes exactly one chamber and cannot fire twice during cooldown",()=>{
  const g=createGun();
  assert.equal(fireRound(g),"fired");assert.equal(g.chambers[0],false);
  assert.equal(fireRound(g),"busy");assert.equal(g.loaded,5);
  tick(g,T.FIRE_COOLDOWN);assert.equal(fireRound(g),"fired");
  assert.equal(g.loaded,4);invariant(g);
});
test("empty gun clicks without negative ammunition",()=>{
  const g=make(6);assert.equal(fireRound(g),"dry");
  assert.equal(g.loaded,0);assert.equal(fireRound(g),"busy");invariant(g);
});
test("opening cannot accept commands or fire; it reaches open on time",()=>{
  const g=make();assert.ok(startReload(g));
  assert.equal(reloadInput(g,"right"),"busy");assert.equal(fireRound(g),"busy");
  tick(g,T.RL_OPEN_TIME);assert.equal(g.cylOpen,1);assert.equal(g.rlStep,0);
  invariant(g);
});
test("the fixed three-step pattern has consistent mappings",()=>{
  assert.deepEqual(RELOAD_STEPS.map(s=>s.direction),["right","down","up"]);
  assert.deepEqual(["KeyD","KeyS","KeyW"].map(k=>RELOAD_BINDINGS.plant[k]),RELOAD_STEPS.map(s=>s.direction));
  assert.deepEqual(["ArrowRight","ArrowDown","ArrowUp"].map(k=>RELOAD_BINDINGS.mobile[k]),RELOAD_STEPS.map(s=>s.direction));
});
test("waiting on a step never loses progress or loads automatically",()=>{
  const g=make(2);open(g);step(g,"right");step(g,"down");
  tick(g,10);assert.equal(g.rlStep,2);assert.equal(g.loaded,4);
  invariant(g);
});
test("a correct seat adds only one round and only after the animation",()=>{
  const g=make(2);open(g);step(g,"right");step(g,"down");
  assert.equal(reloadInput(g,"up"),"accepted");
  assert.equal(g.rlPhase,"seat");assert.equal(g.loaded,4);
  assert.equal(reloadInput(g,"up"),"busy");
  tick(g,T.RL_SEAT_TIME);assert.equal(g.loaded,5);
  assert.equal(g.rlIndex,1);assert.equal(g.rlStep,0);
  assert.equal(g.rlPhase,"operate");invariant(g);
});
test("repeated rapid key commands cannot skip a mechanical dwell",()=>{
  const g=make();open(g);assert.equal(reloadInput(g,"right"),"accepted");
  for(let i=0;i<20;i++)assert.equal(reloadInput(g,"down"),"busy");
  assert.equal(g.rlStep,1);assert.equal(g.loaded,5);invariant(g);
});
test("wrong command recovers at the same step without discarding rounds",()=>{
  const g=make(3);open(g);round(g);step(g,"right");
  assert.equal(reloadInput(g,"up"),"rejected");assert.equal(g.rlStep,1);
  assert.equal(g.loaded,4);assert.equal(reloadInput(g,"down"),"busy");
  tick(g,T.RL_ERROR_TIME);step(g,"down");step(g,"up");tick(g,T.RL_SEAT_TIME);
  assert.equal(g.loaded,5);invariant(g);
});
test("empty-to-full reload requires precisely six completed operations, explicit close",()=>{
  const g=make(6);open(g);
  for(let i=1;i<=6;i++){round(g);assert.equal(g.loaded,i);invariant(g);}
  assert.equal(g.rlPhase,"full");assert.equal(fireRound(g),"busy");
  assert.equal(reloadInput(g,"right"),"busy");close(g);assert.equal(g.loaded,6);
  assert.equal(fireRound(g),"fired");
});
test("partial reload preserves old and newly seated ammunition",()=>{
  const g=make(4);open(g);round(g);round(g);
  assert.equal(g.loaded,4);assert.deepEqual(g.chambers,[true,true,false,false,true,true]);
  close(g);assert.equal(g.loaded,4);
  tick(g,T.FIRE_COOLDOWN);assert.equal(fireRound(g),"fired");invariant(g);
});
test("cancel mid-seat drops only the incomplete operation",()=>{
  const g=make(3);open(g);round(g);step(g,"right");step(g,"down");
  assert.equal(reloadInput(g,"up"),"accepted");
  close(g);assert.equal(g.loaded,4);invariant(g);
  open(g);assert.equal(g.rlStep,0);round(g);assert.equal(g.loaded,5);
});
test("cancel during opening closes smoothly from the current fraction",()=>{
  const g=make();assert.ok(startReload(g));
  tick(g,T.RL_OPEN_TIME*.3);const before=g.cylOpen;
  assert.ok(cancelReload(g));assert.equal(g.cylOpen,before);
  tick(g,T.RL_CLOSE_TIME*.4);assert.ok(g.cylOpen<before&&g.cylOpen>0);
  assert.equal(fireRound(g),"busy");assert.equal(startReload(g),false);
  tick(g,T.RL_CLOSE_TIME);assert.ok(isWeaponReady(g));invariant(g);
});
test("reset during reload clears every timer, gesture, chamber and latch",()=>{
  const g=make(3);open(g);step(g,"right");step(g,"down");
  resetGun(g);assert.deepEqual(g,createGun());invariant(g);
});
test("events record successful steps, errors, completion and closing",()=>{
  const g=make(),events=[],emit=(name,detail)=>events.push([name,detail]);
  startReload(g,emit);updateReload(g,T.RL_OPEN_TIME,emit);
  reloadInput(g,"left",emit);updateReload(g,T.RL_ERROR_TIME,emit);
  for(const d of ["right","down","up"]){reloadInput(g,d,emit);updateReload(g,T.RL_STEP_TIME,emit);}
  updateReload(g,T.RL_SEAT_TIME,emit);cancelReload(g,emit);updateReload(g,T.RL_CLOSE_TIME,emit);
  assert.deepEqual(events.map(e=>e[0]),["started","opened","stepRejected","stepAccepted","stepAccepted","stepAccepted","roundLoaded","full","closing","ready"]);
});
test("visual pose reports a loose round only during the valid operation",()=>{
  const g=make();const out={};
  assert.equal(reloadPose(g,out).roundVisible,false);open(g);step(g,"right");step(g,"down");
  assert.equal(reloadPose(g,out).roundVisible,true);
  reloadInput(g,"up");assert.equal(reloadPose(g,out).roundVisible,true);
  tick(g,T.RL_SEAT_TIME);assert.equal(reloadPose(g,out).roundVisible,false);
});
test("invalid dt has no effect",()=>{
  const g=make();open(g);const snapshot=structuredClone(g);
  for(const dt of [-1,0,NaN,Infinity])updateReload(g,dt);
  assert.deepEqual(g,snapshot);
});
test("random interleavings of input, cancel, fire, reset and tick preserve invariants",()=>{
  // Seeded generator makes the regression reproducible.
  let seed=2026;
  const rng=()=>{seed=(seed*48271)%2147483647;return seed/2147483647;};
  const g=createGun();
  const operations=[
    ()=>fireRound(g),()=>startReload(g),()=>cancelReload(g),
    ()=>reloadInput(g,"left"),()=>reloadInput(g,"right"),()=>reloadInput(g,"down"),
    ()=>reloadInput(g,"up"),()=>updateReload(g,.02+rng()*.45),()=>resetGun(g),
  ];
  for(let i=0;i<3000;i++){operations[Math.floor(rng()*operations.length)]();invariant(g);}
});

test("finite reserve is spent only when a round is seated; stock can be recovered",()=>{
  const g=make(3);g.reserve=1;open(g);
  step(g,"right");step(g,"down");assert.equal(reloadInput(g,"up"),"accepted");
  assert.equal(g.reserve,1);close(g);assert.equal(g.reserve,1);
  open(g);round(g);
  assert.equal(g.reserve,0);assert.equal(g.loaded,4);assert.equal(g.rlPhase,"full");
  close(g);assert.equal(startReload(g),false);
  addReserve(g,6);assert.equal(g.reserve,6);open(g);round(g);assert.equal(g.reserve,5);
  resetGun(g);assert.equal(g.reserve,T.START_RESERVE);
});
