import { test } from "node:test";
import assert from "node:assert/strict";
import { createMetrics, recordGunMetric, recordFrameMetric, metricsSnapshot } from "../src/game/metrics.js";
import { normalizePreferences, motionScale, flashScale } from "../src/game/preferences.js";

test("metrics count domain events without misclassifying blocked fire",()=>{
  const metrics=createMetrics(2);
  for(const event of ["fired","fired","started","stepRejected"])recordGunMetric(metrics,event,4);
  for(const event of ["roundLoaded","closing","dry"])recordGunMetric(metrics,event,5);
  recordGunMetric(metrics,"started",5);recordGunMetric(metrics,"closing",5);
  metrics.hits=1;
  const snapshot=metricsSnapshot(metrics);
  assert.equal(snapshot.attempt,2);
  assert.equal(snapshot.shots,2);
  assert.equal(snapshot.misses,1);
  assert.equal(snapshot.partialReloads,1);
  assert.equal(snapshot.reloadErrors,1);
  assert.equal(snapshot.abortedReloads,1);
  assert.equal(snapshot.dryFires,1);
  snapshot.shots=10;
  assert.equal(metrics.shots,2);
});
test("frame metrics distinguish simulation time from actual frame duration and transitions",()=>{
  const metrics=createMetrics();
  recordFrameMetric(metrics,.05,.2,{exposure:.2,reloading:true,contact:false,aiState:"stalk"});
  recordFrameMetric(metrics,.05,.1,{exposure:.8,reloading:false,contact:true,aiState:"peek"});
  recordFrameMetric(metrics,.05,.1,{exposure:.8,reloading:false,contact:false,aiState:"reposition"});
  assert.equal(metrics.darkSeconds,.05);
  assert.equal(metrics.litSeconds,.1);
  assert.equal(metrics.contactGains,1);
  assert.equal(metrics.contactLosses,1);
  assert.equal(metrics.coverTransitions,1);
  assert.equal(metricsSnapshot(metrics).meanFps,7.5);
});
test("preferences are bounded and only explicit booleans enable reduction",()=>{
  const prefs=normalizePreferences({sensitivity:8,volume:-1,lowMotion:true,lowFlash:true});
  assert.equal(prefs.sensitivity,2);assert.equal(prefs.volume,0);
  assert.ok(motionScale(prefs)<1);assert.ok(flashScale(prefs)<1);
  assert.deepEqual(normalizePreferences({sensitivity:NaN,lowMotion:"yes"}),normalizePreferences());
});
