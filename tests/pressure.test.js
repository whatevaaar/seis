import test from "node:test";
import assert from "node:assert/strict";
import { combatIntent, hitChance, pursuitCandidates } from "../src/game/pressure.js";
import { createInteraction, startInteraction, advanceInteraction, cancelInteraction } from "../src/game/interaction.js";

test("patrol without evidence, hunt remembered position, aim only with contact; reload on empty",()=>{
  const state={hasLast:false,contact:false,distance:30,reloadingEvidence:false,ammo:6};
  assert.equal(combatIntent(state),"patrol");
  assert.equal(combatIntent({...state,hasLast:true}),"hunt");
  assert.equal(combatIntent({...state,hasLast:true,contact:true,distance:7}),"aim");
  assert.equal(combatIntent({...state,hasLast:true,contact:true,distance:7,reloadingEvidence:true}),"hunt");
  assert.equal(combatIntent({...state,hasLast:true,contact:true,distance:3,reloadingEvidence:true}),"aim");
  assert.equal(combatIntent({...state,ammo:0}),"reload");
});
test("darkness helps without making a nearby attacker harmless",()=>{
  assert.ok(hitChance(0,3,false)>.5);
  assert.ok(hitChance(0,10,false)<hitChance(1,10,false));
  assert.ok(hitChance(.3,5,true)>hitChance(.3,5,false));
  assert.ok(hitChance(1,0,true)<=1);
});
test("pursuit considers alternate approach angles around obstructions",()=>{
  const choices=pursuitCandidates(0,20,0,10,false,(x,z)=>Math.abs(x)<5&&z>0,
    (x,z)=>x>1);
  assert.ok(choices.length>0);
  assert.ok(choices[0].x>1);
  assert.ok(choices.every(c=>Math.abs(c.x)<5));
  const rush=pursuitCandidates(0,20,0,10,true,()=>true,()=>true)[0];
  assert.ok(Math.hypot(rush.x,rush.z-10)<=3.21);
});
test("exit hold requires uninterrupted E in reach and closed gun",()=>{
  const state=createInteraction(),exit={id:"exit",hold:1.25};
  assert.equal(startInteraction(state,exit),true);
  assert.equal(advanceInteraction(state,exit,true,true,1),false);
  assert.equal(advanceInteraction(state,null,true,true,.25),false);
  assert.equal(state.elapsed,0);
  startInteraction(state,exit);cancelInteraction(state);
  assert.equal(advanceInteraction(state,exit,true,true,2),false);
  startInteraction(state,exit);
  assert.equal(advanceInteraction(state,exit,true,true,1),false);
  assert.equal(advanceInteraction(state,exit,true,true,.25),true);
  assert.equal(state.id,null);
  startInteraction(state,exit);
  assert.equal(advanceInteraction(state,exit,true,false,2),false);
});
