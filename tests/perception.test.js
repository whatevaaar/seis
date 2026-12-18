import { test } from "node:test";
import assert from "node:assert/strict";
import { createPerception, resetPerception, observe, hear, knowsReload } from "../src/game/perception.js";
import { T } from "../src/config/constants.js";

const sight={los:true,distance:16,exposure:1,flash:false,reload:false,x:1,y:1.6,z:4};
test("light speeds acquisition; a split-second glimpse is not a target lock",()=>{
  const bright=createPerception(),dark=createPerception();
  assert.equal(observe(bright,sight,.05),false);
  assert.equal(observe(dark,{...sight,exposure:0},.05),false);
  for(let i=0;i<7;i++){
    observe(bright,sight,.05);
    observe(dark,{...sight,exposure:0},.05);
  }
  assert.equal(bright.contact,true);
  assert.equal(dark.contact,false);
  assert.equal(bright.lastZ,4);
  assert.equal(dark.hasLast,false);
});
test("cover breaks contact without leaking the hidden player's position or reload",()=>{
  const p=createPerception();
  observe(p,sight,1);
  observe(p,{...sight,los:false,x:7,z:30,reload:true},.1);
  assert.equal(p.contact,false);
  assert.equal(p.lastZ,4);
  assert.equal(knowsReload(p),false);
  observe(p,{...sight,los:false},T.AI_MEMORY_TIME+1);
  assert.equal(p.hasLast,false);
});
test("visible reload evidence expires, and range limits acquisition",()=>{
  const p=createPerception();
  observe(p,{...sight,distance:100,reload:true},1);
  assert.equal(p.contact,false);
  assert.equal(knowsReload(p),false);
  observe(p,{...sight,reload:true},1);
  assert.equal(knowsReload(p),true);
  observe(p,{...sight,reload:false,los:false},T.AI_RELOAD_MEMORY+.01);
  assert.equal(knowsReload(p),false);
});
test("audible reload establishes evidence, not visual contact; occlusion attenuates it",()=>{
  const p=createPerception();
  const event={type:"reload",x:0,y:1.6,z:7};
  assert.equal(hear(p,event,0,0,true),false);
  assert.equal(p.hasLast,false);
  assert.equal(hear(p,event,0,0,false),true);
  assert.equal(p.lastZ,7);
  assert.equal(p.contact,false);
  assert.equal(knowsReload(p),true);
  resetPerception(p);
  assert.deepEqual(p,createPerception());
});
test("gunfire is detectable in darkness, but a distant footstep is not",()=>{
  const p=createPerception();
  assert.equal(hear(p,{type:"step",x:0,y:1.6,z:15},0,0,false),false);
  assert.equal(hear(p,{type:"shot",x:0,y:1.6,z:15},0,0,true),true);
  assert.equal(p.contact,false);
  observe(p,{...sight,flash:true,exposure:0},.3);
  assert.equal(p.contact,true);
});
