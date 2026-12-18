import { test } from "node:test";
import assert from "node:assert/strict";
import { PARTICLE, impactProfile, particleGravity, particleFade } from "../src/game/impact.js";

test("stone produces dust, wood chips, metal sparks; profiles stay bounded",()=>{
  assert.equal(impactProfile(1)[0].kind,PARTICLE.dust);
  assert.equal(impactProfile(2)[0].kind,PARTICLE.chip);
  assert.equal(impactProfile(9)[0].kind,PARTICLE.spark);
  for(const mat of [0,1,2,3,8,9,20]){
    assert.ok(impactProfile(mat).reduce((sum,p)=>sum+p.count,0)<=18);
  }
  assert.ok(particleGravity(PARTICLE.dust)<particleGravity(PARTICLE.chip));
});
test("particle lifetime fades to zero and never leaves the normalized range",()=>{
  assert.equal(particleFade(.5,1),.5);
  assert.equal(particleFade(-1,1),0);
  assert.equal(particleFade(2,1),1);
});
