import { test } from "node:test";
import assert from "node:assert/strict";
import { sdBox, lightFalloff, traceLight, sampleLight, createLightRig, setLightEnabled, isLightEnabled, enabledLightMask } from "../src/game/light.js";
import { ROOM_BOXES, SHADOW_BOXES, LIGHT_SWITCHES, SERVICE_SCREEN, COVER_SPOTS } from "../src/scene/hotel.js";
test("signed box distance is negative inside and positive outside", () => {
  assert.equal(sdBox(0,0,0,0,0,0,1,1,1), -1);
  assert.equal(sdBox(3,0,0,0,0,0,1,1,1), 2);
});
test("point light range tapers to zero and is monotonic", () => {
  assert.equal(lightFalloff(0,10), 1);
  assert.ok(lightFalloff(2,10)>lightFalloff(5,10));
  assert.ok(lightFalloff(8,10)>lightFalloff(9,10));
  assert.equal(lightFalloff(10,10), 0);
  assert.equal(lightFalloff(11,10), 0);
});
test("solid cover blocks a ray while an open lane stays lit", () => {
  const box = [[0,1,3,1,1,.5]];
  assert.equal(traceLight(0,1,0,0,0,1,7,null,box), 0);
  assert.equal(traceLight(4,1,0,0,0,1,7,null,box), 1);
});
test("the strongest visible light wins and supplies a direction", () => {
  const lamps = [[0,1,2,10],[4,1,0,10]], out = [];
  const bright = sampleLight(0,1,0,null,out,lamps,[]);
  assert.equal(bright, lightFalloff(2,10));
  assert.deepEqual(out, [0,0,1,bright]);
  const shaded = sampleLight(0,1,0,null,out,lamps,[[0,1,1,.3,.5,.2]]);
  assert.ok(shaded<bright);
  assert.deepEqual(out,[1,0,0,shaded]);
});
test("actor proxy only casts shadows when provided", () => {
  const lamps=[[0,1,5,10]], actor=[0,1,2,.4,1,.4];
  assert.ok(sampleLight(0,1,0,null,null,lamps,[])>0);
  assert.equal(sampleLight(0,1,0,actor,null,lamps,[]),0);
});
test("authored room threshold blocks the walls but leaves an open doorway", () => {
  assert.ok(ROOM_BOXES.length>0 && SHADOW_BOXES.length>=ROOM_BOXES.length);
  assert.equal(traceLight(3,1.6,2,0,0,1,4),0);
  assert.ok(traceLight(0,1.6,2,0,0,1,4)>.9);
});

test("runtime light toggle removes exposure and restores authored intensity",()=>{
  const source=[[0,1,2,10]],rig=createLightRig(source);
  const initial=sampleLight(0,1,0,null,null,rig,[]);
  assert.ok(initial>0);
  assert.equal(setLightEnabled(rig,0,false,source),true);
  assert.equal(isLightEnabled(rig,0),false);
  assert.equal(sampleLight(0,1,0,null,null,rig,[]),0);
  assert.equal(source[0][3],10);
  assert.equal(setLightEnabled(rig,0,true,source),true);
  assert.equal(isLightEnabled(rig,0),true);
  assert.equal(sampleLight(0,1,0,null,null,rig,[]),initial);
});

test("two authored switches preserve independent bits and original lighting",()=>{
  const rig=createLightRig();
  const initial=enabledLightMask(rig);
  const [a,b]=LIGHT_SWITCHES;
  assert.equal(initial,31);
  setLightEnabled(rig,a.lightIndex,false);
  assert.equal(enabledLightMask(rig),initial-2**a.lightIndex);
  assert.equal(isLightEnabled(rig,b.lightIndex),true);
  setLightEnabled(rig,b.lightIndex,false);
  assert.equal(enabledLightMask(rig),initial-2**a.lightIndex-2**b.lightIndex);
  setLightEnabled(rig,a.lightIndex,true);
  assert.equal(isLightEnabled(rig,b.lightIndex),false);
  setLightEnabled(rig,b.lightIndex,true);
  assert.equal(enabledLightMask(rig),initial);
});
test("service screen creates center shadow/cover with both flanks open",()=>{
  const [x,z]=COVER_SPOTS.find(spot=>spot[2]==="screen");
  assert.equal(traceLight(x,1.6,z-2,0,0,1,4),0);
  for(const side of [-1,1]){
    assert.ok(traceLight(x+side*(SERVICE_SCREEN.halfWidth+.8),1.6,z-2,0,0,1,4)>.9);
  }
});
