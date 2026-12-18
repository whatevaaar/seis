// Integration exercises the production composition root with the renderer/audio
// bootstrap removed by the test only. It advances the very same simulation
// function as RAF and dispatches actual installed input handlers.
import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
const src=fileURLToPath(new URL("../src/",import.meta.url));
const entry=readFileSync(src+"main.js","utf8");
const marker="void ensureBoot();\nsyncCylHUD();";
assert.ok(entry.includes(marker));
const code=buildSync({
  stdin:{contents:entry.replace(marker,`
    device={queue:{writeBuffer(){}}};
    resetTraje();syncCylHUD();
    pointerLocked=true;dispatchStory(story,{type:"entered",target:"hotel"});
    window.chooseMission=switchMission;
    window.sim=(frames)=>{for(let i=0;i<frames;i++)simulateFrame(1/60);};
  `),resolveDir:src,sourcefile:"main.js",loader:"js"},
  bundle:true,platform:"browser",format:"iife",write:false,
}).outputFiles[0].text;
function runtime(seed=2026){
  const listeners=new Map(),els=new Map();
  const el=()=>({style:{setProperty(){}},classList:{add(){},remove(){},toggle(){}},
    querySelector:()=>el(),querySelectorAll:()=>[el(),el(),el()],appendChild(){},addEventListener(){}});
  const document={
    getElementById(id){if(!els.has(id))els.set(id,el());return els.get(id);},
    querySelector:()=>el(),createElement:el,
    addEventListener(name,callback){listeners.set(name,callback);},
  };
  const window={addEventListener(){}};
  const math=Object.create(Math);
  math.random=()=>{seed=seed*48271%2147483647;return seed/2147483647;};
  vm.runInNewContext(code,{window,document,Math:math,console,setTimeout(){},localStorage:{getItem:()=>null,setItem(){}}});
  const event=(type,data)=>listeners.get(type)({...data,preventDefault(){}});
  const down=key=>event("keydown",{code:key,repeat:false});
  const up=key=>event("keyup",{code:key});
  const tap=key=>{down(key);up(key);};
  const state=()=>window.__peek();
  const sim=seconds=>window.sim(Math.ceil(seconds*60));
  const move=(x,z)=>{const s=state();window.__probe(x,1.68,z,Math.PI,0,s.trajeX,s.trajeZ);};
  const click=()=>event("mousedown",{button:0});
  const stop=()=>state().hp===0;
  return {window,state,sim,down,up,tap,move,click,stop};
}
test("live enemy actively approaches an unattended player and deals lethal damage",()=>{
  const game=runtime();
  game.down("KeyW");game.sim(1.5);game.up("KeyW");
  assert.ok(game.state().pz>5);
  const initial=game.state().trajeZ;
  let sawWindup=false,sawHunt=false,t=0;
  while(!game.stop()&&t<45){
    game.sim(.1);t+=.1;
    const s=game.state();sawWindup||=s.trajeWindup;sawHunt||=s.trajeState==="hunt";
  }
  const s=game.state();
  assert.ok(s.trajeZ<initial-8,JSON.stringify(s));
  assert.ok(sawHunt&&sawWindup,JSON.stringify(s));
  assert.ok(s.trajeShots>=3,JSON.stringify(s));
  assert.equal(s.hp,0,JSON.stringify(s));
  assert.equal(game.window.__metrics().current.damageTaken,3);
  console.log("AI unattended time",t.toFixed(1),"seconds, shots",s.trajeShots);
});
test("cover actually blocks fire; no shot during a broken windup",()=>{
  const game=runtime(914);
  game.move(0,15);
  let i=0;
  while(!game.state().trajeWindup&&i++<180)game.sim(.1);
  assert.ok(game.state().trajeWindup,JSON.stringify(game.state()));
  const before=game.state().trajeShots;
  // Behind the entrance masonry, distant from the enemy.
  game.move(-4.7,1);
  game.sim(.3);
  assert.equal(game.state().trajeShots,before);
});
test("mission uses input, real hitscan, one-shot resources, second enemy and extraction",()=>{
  const game=runtime(552);
  game.move(-3.85,17.05);game.tap("KeyE");assert.equal(game.state().reserve,12);
  game.tap("KeyE");assert.equal(game.state().reserve,12);
  game.move(3.45,41.85);game.tap("KeyE");assert.equal(game.state().storyFlags.evidence,undefined);
  for(let i=0;i<3;i++){
    game.window.__noir_dbg.poseOnTraje();game.click();game.sim(.7);
  }
  assert.equal(game.state().trajeAlive,false,JSON.stringify(game.state()));
  assert.equal(game.state().loaded,3);
  assert.equal(game.state().storyFlags.duel_resolved,true);
  game.move(3.45,41.85);game.tap("KeyE");game.sim(.05);
  assert.equal(game.state().trajeId,"hunter");
  assert.equal(game.state().corpseVisible,true);
  assert.equal(game.state().corpseWounds,3);assert.equal(game.state().wounds,0);
  assert.equal(game.state().storyFlags.evidence,true);
  assert.equal(game.state().trajeAlive,true);
  // Take the left doorway under the hero light; sprint around the other
  // side of the partition while the pursuer investigates the alarm.
  game.down("ShiftLeft");game.down("KeyD");
  let across=0;while(game.state().px> -2.95&&across++<100)game.sim(.025);
  assert.ok(game.state().px<=-2.95);
  game.up("KeyD");game.up("ShiftLeft");game.sim(.45);
  game.down("ShiftLeft");game.down("KeyW");
  let n=0;while(game.state().pz<57.35&&game.state().hp>0&&n++<200)game.sim(.05);
  game.up("KeyW");game.up("ShiftLeft");game.sim(.3);
  assert.ok(game.state().pz>57,JSON.stringify(game.state()));
  game.tap("KeyE");game.sim(.1);
  assert.equal(game.state().storyCompleted,false);
  game.down("KeyE");game.sim(1.4);game.up("KeyE");
  assert.equal(game.state().storyCompleted,true,JSON.stringify(game.state()));
  assert.equal(game.window.__metrics().current.escapedUnderThreat,true);
  game.tap("Enter");assert.equal(game.state().mission,"depot");assert.equal(game.state().trajeId,"el_traje");
  assert.equal(game.state().reserve,6);assert.equal(game.state().corpseVisible,false);
  assert.equal(Object.keys(game.state().storyFlags).length,0);
});

test("an observed reload makes the live enemy close distance instead of waiting",()=>{
  const game=runtime(552);
  game.window.__probe(0,1.68,11,Math.PI-.55,0,0,19);
  game.click();game.tap("KeyR");
  const initial=Math.hypot(game.state().trajeX-game.state().px,game.state().trajeZ-game.state().pz);
  let pursuit=false;
  for(let i=0;i<20;i++){game.sim(.1);pursuit||=game.state().trajeState==="hunt"&&game.state().trajeAggressive;}
  const s=game.state(),distance=Math.hypot(s.trajeX-s.px,s.trajeZ-s.pz);
  assert.ok(pursuit,JSON.stringify(s));
  assert.ok(distance<initial-2,JSON.stringify(s));
});

test("defeating both guards is a separate successful mission path",()=>{
  const game=runtime(121);
  const defeat=()=>{
    for(let i=0;i<3;i++){game.window.__noir_dbg.poseOnTraje();game.click();game.sim(.7);}
    assert.equal(game.state().trajeAlive,false);
  };
  defeat();game.move(3.45,41.85);game.tap("KeyE");assert.equal(game.state().trajeId,"hunter");
  defeat();assert.equal(game.state().storyFlags.hunter_resolved,true);
  assert.equal(game.state().loaded,0);
  game.move(-3.6,58.2);game.down("KeyE");game.sim(1.4);game.up("KeyE");
  assert.equal(game.state().storyCompleted,true);
  assert.equal(game.window.__metrics().current.enemiesDefeated,2);
  assert.equal(game.window.__metrics().current.escapedUnderThreat,false);
});

test("depot has a complete optional-combat objective loop and resets independently",()=>{
  const g=runtime(773);g.window.chooseMission(1);
  assert.equal(g.state().mission,"depot");
  g.move(-6.1,2.85);g.tap("KeyE");assert.equal(g.state().reserve,12);
  g.move(0,36.5);g.tap("KeyE");assert.ok(!g.state().interaction);
  g.move(6.14,28.3);g.tap("KeyE");assert.equal(g.state().storyFlags.east,true);
  assert.match(g.state().storyObjective,/1\/2/);
  g.move(-6.1,7.4);g.tap("KeyE");assert.equal(g.state().storyFlags.west,true);
  // The central stacks block the guard while the player opens the gate.
  g.window.__probe(0,1.68,36,Math.PI,0,0,5.5);g.down("KeyE");g.sim(1.7);g.up("KeyE");
  assert.equal(g.state().storyCompleted,true,JSON.stringify(g.state()));
  assert.equal(g.state().trajeAlive,true);
  g.tap("Enter");assert.equal(g.state().mission,"hotel");
  assert.equal(g.state().reserve,6);
});

test("a real shot destroys a lamp, spawns a persistent mark and reset restores the circuit",()=>{
  const g=runtime();
  g.window.__probe(3.7,2.65,7.5,Math.PI,0,0,34);
  g.click();
  const s=g.state();
  assert.equal(s.receptionLight,false,JSON.stringify(s));
  assert.equal(s.brokenLights[0],1);
  assert.ok(s.bloodCount>0);
  g.move(4.9,10.2);g.tap("KeyE");
  assert.equal(g.state().receptionLight,false);
  g.tap("Enter");assert.equal(g.state().receptionLight,true);
  assert.equal(g.state().brokenLights.length,0);
});

test("skin impact leaves a rest-space stain and blood eventually lands in the world",()=>{
  const g=runtime();
  g.window.__noir_dbg.poseOnTraje();g.click();
  assert.equal(g.state().wounds,1);
  g.sim(.9);
  assert.ok(g.state().bloodCount>0,JSON.stringify(g.state()));
  const probe=g.window.__bloodtest();
  assert.ok(Math.abs(probe.delta-5)<.001);
  for(let i=0;i<3;i++)assert.ok(Math.abs(probe.rest[i]-probe.restAfter[i])<1e-5);
});
