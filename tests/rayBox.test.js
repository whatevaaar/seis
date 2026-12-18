import test from "node:test";
import assert from "node:assert/strict";
import { rayBox } from "../src/game/rayBox.js";

// rayBox is the shared ray-vs-AABB slab test behind both the player's hitscan
// and El Traje's line-of-sight. These assert entry distance, face normal, and
// the hit/miss boundary conditions the gameplay relies on.

const box = { min: [-1, -1, -1], max: [1, 1, 1] };

test("ray straight down -z hits the +z face of a unit box ahead", () => {
  // origin at z=5 looking toward -z; box spans z in [-1,1]
  const o = [0, 0, 5];
  const d = [0, 0, -1];
  const r = rayBox(o, d, box.min, box.max);
  assert.equal(r.hit, true);
  assert.equal(r.t, 4);                       // 5 -> 1 is 4 units
  assert.deepEqual([r.px, r.py, r.pz], [0, 0, 1]);
  assert.deepEqual([r.nx, r.ny, r.nz], [0, 0, 1]);  // +z face normal
});

test("ray along +x hits the -x face with the correct normal", () => {
  const o = [-5, 0, 0];
  const d = [1, 0, 0];
  const r = rayBox(o, d, box.min, box.max);
  assert.equal(r.hit, true);
  assert.equal(r.t, 4);
  assert.deepEqual([r.nx, r.ny, r.nz], [-1, 0, 0]);
});

test("ray that misses the box to the side reports no hit", () => {
  const o = [5, 5, 5];           // offset far in +y so it clears the box
  const d = [0, 0, -1];
  const r = rayBox(o, d, box.min, box.max);
  assert.equal(r.hit, false);
});

test("origin inside the box: tmin<0 is treated as no (forward) hit", () => {
  const o = [0, 0, 0];           // inside
  const d = [0, 0, -1];
  const r = rayBox(o, d, box.min, box.max);
  assert.equal(r.hit, false);    // entry t is negative -> rejected
});

test("entry distance is the NEAR plane for an off-axis diagonal ray", () => {
  const o = [-5, 0, 0];
  // normalized diagonal mostly +x, slight +z
  const len = Math.hypot(1, 0, 0.1);
  const d = [1 / len, 0, 0.1 / len];
  const r = rayBox(o, d, box.min, box.max);
  assert.equal(r.hit, true);
  // crosses the -x plane (x=-1) first: t = (−1 − (−5)) / dx
  const expectedT = (-1 - -5) / d[0];
  assert.ok(Math.abs(r.t - expectedT) < 1e-9);
  assert.deepEqual([r.nx, r.ny, r.nz], [-1, 0, 0]);
});

test("a nearer box wins when scanning several (hitscan nearest-hit contract)", () => {
  const o = [0, 0, 10];
  const d = [0, 0, -1];
  const near = { min: [-1, -1, 2], max: [1, 1, 4] };
  const far = { min: [-1, -1, -4], max: [1, 1, -2] };
  // NOTE: rayBox reuses a single scratch result object (zero per-frame alloc),
  // so the caller must read .t immediately — snapshot each t before the next call.
  const rn = rayBox(o, d, near.min, near.max);
  assert.equal(rn.hit, true);
  const tNear = rn.t;
  const rf = rayBox(o, d, far.min, far.max);
  assert.equal(rf.hit, true);
  const tFar = rf.t;
  assert.ok(tNear < tFar);   // caller picks the smaller t
  assert.equal(tNear, 6);    // 10 -> 4
});

test("parallel rays on a slab boundary have a finite entry distance",()=>{
  const r=rayBox([1,0,5],[0,0,-1],box.min,box.max);
  assert.equal(r.hit,true);assert.equal(r.t,4);
  assert.equal(rayBox([1.01,0,5],[0,0,-1],box.min,box.max).hit,false);
  assert.equal(rayBox([0,0,0],[0,0,0],box.min,box.max).hit,false);
});
