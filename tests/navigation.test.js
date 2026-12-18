import { test } from "node:test";
import assert from "node:assert/strict";
import { findRoute, clearSegment } from "../src/game/navigation.js";

const bounds={minX:-5,maxX:5,minZ:0,maxZ:10,step:.5};
const within=(x,z)=>x>=-5&&x<=5&&z>=0&&z<=10;
test("clear route has only a destination waypoint",()=>{
  assert.deepEqual(findRoute(0,1,0,9,within,bounds),[[0,9]]);
});
test("route around a solid obstacle preserves clearance at every segment",()=>{
  const walkable=(x,z)=>within(x,z)&&!(Math.abs(x)<1.4&&z>3&&z<7);
  assert.equal(clearSegment(0,1,0,9,walkable),false);
  const route=findRoute(0,1,0,9,walkable,bounds);
  assert.ok(route.length>1);
  assert.deepEqual(route.at(-1),[0,9]);
  let prev=[0,1];
  for(const next of route){
    assert.ok(clearSegment(...prev,...next,walkable,.05));
    prev=next;
  }
});
test("blocked goal and disconnected destination fail safely",()=>{
  const wall=(x,z)=>within(x,z)&&!(z>4&&z<6);
  assert.deepEqual(findRoute(0,1,0,5,wall,bounds),[]);
  assert.deepEqual(findRoute(0,1,0,9,wall,bounds),[]);
});
