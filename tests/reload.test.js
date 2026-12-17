import test from "node:test";
import assert from "node:assert/strict";
import { T } from "../src/config/constants.js";
import {
  createGun, firstEmpty, emptyChambersCount,
  startReload, cancelReload, reloadInput, seatRound, finishSeat, updateReload,
  noopHud,
} from "../src/game/reload.js";

// Drive the reload FSM headlessly (noopHud swallows the DOM/message side effects)
// and assert the phase transitions + chamber bookkeeping match the design.

test("createGun: fresh revolver is full and idle", () => {
  const g = createGun();
  assert.equal(g.loaded, 6);
  assert.deepEqual(g.chambers, [true, true, true, true, true, true]);
  assert.equal(g.reloading, false);
  assert.equal(g.rlPhase, "idle");
});

test("firstEmpty / emptyChambersCount reflect spent chambers", () => {
  const g = createGun();
  assert.equal(firstEmpty(g), -1);
  assert.equal(emptyChambersCount(g), 0);
  g.chambers = [true, false, true, false, true, true];
  g.loaded = 4;
  assert.equal(firstEmpty(g), 1);
  assert.equal(emptyChambersCount(g), 2);
});

test("startReload: no-op when full (stays idle, not reloading)", () => {
  const g = createGun();
  startReload(g, noopHud);
  assert.equal(g.reloading, false);
  assert.equal(g.rlPhase, "idle");
});

test("startReload: opens the cylinder targeting the first empty chamber", () => {
  const g = createGun();
  g.chambers = [false, false, true, true, true, true];
  g.loaded = 4;
  startReload(g, noopHud);
  assert.equal(g.reloading, true);
  assert.equal(g.rlPhase, "open");
  assert.equal(g.rlIndex, 0);           // first empty
  assert.equal(g.sweepT, 0);
});

test("open -> sweep after RL_OPEN_TIME elapses", () => {
  const g = createGun();
  g.chambers = [false, true, true, true, true, true];
  g.loaded = 5;
  startReload(g, noopHud);
  updateReload(g, T.RL_OPEN_TIME + 0.001, noopHud);
  assert.equal(g.rlPhase, "sweep");
  assert.equal(g.cylOpen, 1);
});

test("reloadInput only seats during the sweep phase", () => {
  const g = createGun();
  g.chambers = [false, true, true, true, true, true];
  g.loaded = 5;
  startReload(g, noopHud);
  // still in 'open' — input must be ignored
  assert.equal(reloadInput(g, noopHud), false);
  updateReload(g, T.RL_OPEN_TIME + 0.001, noopHud);   // now sweeping
  g.sweepT = T.RL_SWEET_CENTER;                         // perfect spot
  assert.equal(reloadInput(g, noopHud), true);
  assert.equal(g.rlPhase, "seat");
});

test("PERFECT seat: inside the sweet window chains fast and loads the chamber", () => {
  const g = createGun();
  g.chambers = [false, true, true, true, true, true];
  g.loaded = 5;
  startReload(g, noopHud);
  updateReload(g, T.RL_OPEN_TIME + 0.001, noopHud);
  g.sweepT = T.RL_SWEET_CENTER;             // dead-center = perfect
  reloadInput(g, noopHud);
  assert.equal(g.lastSeatPerfect, true);
  assert.equal(g.rlPhase, "seat");
  // seat completes after the (short) perfect-chain delay
  updateReload(g, T.RL_PERFECT_CHAIN + 0.001, noopHud);
  assert.equal(g.loaded, 6);
  assert.equal(g.chambers[0], true);
  // last chamber filled -> close
  assert.equal(g.rlPhase, "close");
  assert.equal(g.reloading, false);
});

test("TOLERANCE seat uses the slower seat delay", () => {
  const g = createGun();
  g.chambers = [false, true, true, true, true, true];
  g.loaded = 5;
  startReload(g, noopHud);
  updateReload(g, T.RL_OPEN_TIME + 0.001, noopHud);
  // just outside the sweet window but inside tolerance
  g.sweepT = T.RL_SWEET_CENTER + (T.RL_SWEET_WIDTH + T.RL_TOLERANCE) / 2;
  reloadInput(g, noopHud);
  assert.equal(g.lastSeatPerfect, false);
  assert.equal(g.rlPhase, "seat");
  // not seated after the (short) perfect delay...
  updateReload(g, T.RL_PERFECT_CHAIN + 0.001, noopHud);
  assert.equal(g.loaded, 5);
  // ...but seated after the full tolerance seat delay
  updateReload(g, T.RL_SEAT_DELAY, noopHud);
  assert.equal(g.loaded, 6);
});

test("MISS jams, then the jam penalty returns to sweep without loading", () => {
  const g = createGun();
  g.chambers = [false, true, true, true, true, true];
  g.loaded = 5;
  startReload(g, noopHud);
  updateReload(g, T.RL_OPEN_TIME + 0.001, noopHud);
  g.sweepT = T.RL_SWEET_CENTER + T.RL_TOLERANCE + 0.05;   // outside tolerance = miss
  reloadInput(g, noopHud);
  assert.equal(g.rlPhase, "jam");
  assert.equal(g.loaded, 5);                               // nothing loaded on a miss
  updateReload(g, T.RL_JAM_PENALTY + 0.001, noopHud);
  assert.equal(g.rlPhase, "sweep");
  assert.equal(g.sweepT, 0);
  assert.equal(g.loaded, 5);
});

test("sweep wrap without input self-penalizes with a jam", () => {
  const g = createGun();
  g.chambers = [false, true, true, true, true, true];
  g.loaded = 5;
  startReload(g, noopHud);
  updateReload(g, T.RL_OPEN_TIME + 0.001, noopHud);
  // advance past a full sweep with no seat input
  updateReload(g, T.RL_SWEEP_TIME + 0.001, noopHud);
  assert.equal(g.rlPhase, "jam");
});

test("multi-chamber reload: seats advance to the next empty, not done early", () => {
  const g = createGun();
  g.chambers = [false, false, true, true, true, true];
  g.loaded = 4;
  startReload(g, noopHud);
  updateReload(g, T.RL_OPEN_TIME + 0.001, noopHud);
  // seat chamber 0 (perfect)
  g.sweepT = T.RL_SWEET_CENTER;
  reloadInput(g, noopHud);
  updateReload(g, T.RL_PERFECT_CHAIN + 0.001, noopHud);
  assert.equal(g.loaded, 5);
  assert.equal(g.chambers[0], true);
  // NOT done — advanced to next empty (chamber 1), back to sweep
  assert.equal(g.reloading, true);
  assert.equal(g.rlPhase, "sweep");
  assert.equal(g.rlIndex, 1);
});

test("cancelReload bails to the close phase immediately", () => {
  const g = createGun();
  g.chambers = [false, false, true, true, true, true];
  g.loaded = 4;
  startReload(g, noopHud);
  cancelReload(g, noopHud);
  assert.equal(g.reloading, false);
  assert.equal(g.rlPhase, "close");
});

test("close phase settles back to idle after RL_CLOSE_TIME", () => {
  const g = createGun();
  g.chambers = [false, false, true, true, true, true];
  g.loaded = 4;
  startReload(g, noopHud);
  cancelReload(g, noopHud);
  updateReload(g, T.RL_CLOSE_TIME + 0.001, noopHud);
  assert.equal(g.rlPhase, "idle");
  assert.equal(g.cylOpen, 0);
});
