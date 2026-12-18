import { test } from "node:test";
import assert from "node:assert/strict";
import { createAttackCue, advanceAttackCue, hitReaction, actorPose, weaponImpulse } from "../src/game/feel.js";

test("windup never fires immediately and loses progress when cover breaks LOS",()=>{
  const cue=createAttackCue();
  assert.equal(advanceAttackCue(cue,.2,true,.18),"windup");
  assert.equal(advanceAttackCue(cue,.10,true,.18),"windup");
  assert.equal(advanceAttackCue(cue,.1,false,.18),"idle");
  assert.equal(cue.active,false);
  assert.equal(advanceAttackCue(cue,.3,true,.18),"windup");
  assert.equal(advanceAttackCue(cue,.09,true,.18),"windup");
  assert.equal(advanceAttackCue(cue,.10,true,.18),"fire");
  assert.equal(cue.active,false);
});
test("three hit bands differ only in visual reaction and follow shot direction",()=>{
  const top=2.86;
  const head=hitReaction(2.6,top,1,0),body=hitReaction(1.4,top,0,1),low=hitReaction(.6,top,-1,0);
  assert.deepEqual([head.kind,body.kind,low.kind],["head","torso","low"]);
  assert.ok(head.x>0&&body.z>0&&low.x<0&&low.drop>body.drop);
  const pose=actorPose(1,2,.5,body,1,()=>true);
  assert.equal(pose.z,2+body.z);
  assert.equal(pose.drop,.21+body.drop);
  const blocked=actorPose(1,2,.5,body,1,()=>false);
  assert.equal(blocked.z,2);
});
test("weapon impulse peaks briefly then settles to zero",()=>{
  assert.equal(weaponImpulse(0),0);
  assert.equal(weaponImpulse(.035),1);
  assert.ok(weaponImpulse(.1)>weaponImpulse(.2));
  assert.equal(weaponImpulse(.32),0);
  assert.equal(weaponImpulse(Infinity),0);
});
