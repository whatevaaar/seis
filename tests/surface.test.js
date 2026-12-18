import test from "node:test";
import assert from "node:assert/strict";
import { intersectMesh,createWounds,addWound,resetWounds,MAX_WOUNDS } from "../src/game/surface.js";
import { buildTrajeModel } from "../src/scene/trajeModel.js";
import { breathingSway } from "../src/game/feel.js";
import { LEVELS,requiredFlags,nextMission } from "../src/scene/levels.js";
import { depotObjective } from "../src/scene/depot.js";
import { createStory,dispatchStory } from "../src/game/story.js";

test("a real suit surface intercepts the bullet; gaps, limits and near misses do not",()=>{
  const {vertices}=buildTrajeModel();
  const ray=(x,y,limit=10)=>intersectMesh([x,y,-5],[0,0,1],vertices,vertices,limit);
  const hit=ray(0,1.34);assert.ok(hit);
  assert.ok(hit.point[2]<-.1&&hit.normal[2]<0);
  assert.ok(ray(0,2.1));
  assert.equal(ray(0,.4),null); // between the actual legs
  assert.equal(ray(.42,1.25),null);
  assert.equal(ray(0,1.34,2),null); // earlier wall
  assert.ok(Math.abs(hit.barycentric.reduce((a,b)=>a+b,0)-1)<1e-7);
});
test("rest-space impact follows translation and rotation of the same triangles",()=>{
  const {vertices}=buildTrajeModel();
  const hit=intersectMesh([.08,1.34,-5],[0,0,1],vertices);
  const rotated=vertices.slice();
  for(let i=0;i<rotated.length;i+=7){
    rotated[i]=5+vertices[i+2];rotated[i+2]=8-vertices[i];
  }
  const moved=intersectMesh([0,1.34,7.92],[1,0,0],rotated,vertices);
  assert.ok(moved);
  for(let i=0;i<3;i++)assert.ok(Math.abs(hit.rest[i]-moved.rest[i])<1e-5);
  const w=createWounds();
  for(let i=0;i<MAX_WOUNDS+3;i++)addWound(w,hit,.2,i);
  assert.equal(w.count,MAX_WOUNDS);assert.equal(w.next,3);
  assert.equal(w.data[0],MAX_WOUNDS);
  resetWounds(w);assert.equal(w.count,0);assert.ok(w.data.every(q=>q===0));
});
test("breathing has a predictable center crossing and more sway with fatigue",()=>{
  assert.deepEqual(breathingSway(0),{yaw:0,pitch:0});
  const calm=breathingSway(Math.PI/2);
  const exerted=breathingSway(Math.PI/2,1,1);
  assert.ok(exerted.pitch>2*calm.pitch);
  assert.ok(exerted.yaw>2*calm.yaw);
  assert.ok(breathingSway(Math.PI*1.5).pitch<0);
});
test("depot objectives are independent, both required, guard optional",()=>{
  const story=createStory(LEVELS[1].chapter);
  const interact=target=>dispatchStory(story,{type:"interacted",target});
  assert.equal(interact("exit"),false);
  interact("east");assert.match(depotObjective(story.flags),/1\/2/);
  assert.equal(interact("exit"),false);
  assert.equal(requiredFlags(["west","east"],story.flags),false);
  interact("west");assert.equal(requiredFlags(["west","east"],story.flags),true);
  assert.equal(interact("east"),false);
  assert.equal(interact("exit"),true);assert.equal(story.completed,true);
  assert.equal(nextMission(0),1);assert.equal(nextMission(1),0);
});
