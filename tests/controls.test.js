import { test } from "node:test";
import assert from "node:assert/strict";
import { T } from "../src/config/constants.js";
import { createGun, fireRound, startReload, cancelReload, updateReload, reloadInput } from "../src/game/reload.js";
import { DEFAULT_RELOAD_MODE, applyLookDelta, movementSpeed, shouldClearMovementOnReload } from "../src/game/controls.js";

test("arrow reload is default and locks aim and speed from opening through closing",()=>{
  const gun=createGun(),player={yaw:1,pitch:.1};
  fireRound(gun);
  assert.equal(DEFAULT_RELOAD_MODE,"mobile");
  assert.equal(startReload(gun),true);
  const check=()=>{
    assert.equal(applyLookDelta(player,gun,400,-200,1),false);
    assert.deepEqual(player,{yaw:1,pitch:.1});
    assert.equal(movementSpeed(gun,"mobile",true),T.RL_MOBILE_SPEED);
    assert.equal(movementSpeed(gun,"plant",true),0);
    assert.equal(fireRound(gun),"busy");
  };
  check();updateReload(gun,T.RL_OPEN_TIME);check();
  for(const direction of ["right","down","up"]){
    reloadInput(gun,direction);updateReload(gun,T.RL_STEP_TIME);check();
  }
  updateReload(gun,T.RL_SEAT_TIME);check();
  assert.equal(gun.rlPhase,"full");
  cancelReload(gun);check();
  updateReload(gun,T.RL_CLOSE_TIME);
  assert.equal(gun.rlPhase,"idle");
  assert.equal(applyLookDelta(player,gun,10,0,1),true);
  assert.equal(player.yaw,1-10*T.MOUSE_SENS);
  assert.equal(movementSpeed(gun,"mobile",true),T.SPRINT_MAX);
});
test("mobile reload preserves WASD across transitions; alternative clears contextual input",()=>{
  for(const event of ["started","closing","ready"]){
    assert.equal(shouldClearMovementOnReload("mobile",event),false);
    assert.equal(shouldClearMovementOnReload("plant",event),true);
  }
  assert.equal(shouldClearMovementOnReload("plant","stepAccepted"),false);
});
