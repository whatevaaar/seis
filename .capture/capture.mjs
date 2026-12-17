import { chromium } from 'playwright';
import fs from 'fs';

const URL = 'file:///C:/Users/emili/C%C3%B3digo/seis/index.html';
const OUT = 'C:/Users/emili/Código/seis/shots';
const launchArgs = ['--enable-unsafe-webgpu', '--enable-features=Vulkan'];

const browser = await chromium.launch({ channel: 'msedge', headless: false, args: launchArgs });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const pipelineErrs = new Set();
page.on('console', m => {
  const t = m.text();
  if (/parsing WGSL|Invalid ShaderModule|must only be called/.test(t)) pipelineErrs.add(t.split('\n')[0]);
});

await page.goto(URL, { waitUntil: 'load' });
await page.waitForTimeout(1500);

const hasGpu = await page.evaluate(() => !!navigator.gpu);
console.log('navigator.gpu =', hasGpu);

// Real click on the start button to acquire pointer lock (needed so the game
// loop runs updateMovement/updateTraje). Click the canvas area center.
await page.mouse.click(800, 450);
await page.waitForTimeout(600);

const locked = await page.evaluate(() => document.pointerLockElement === document.getElementById('c'));
console.log('pointerLocked =', locked);

async function look(dx, dy) {
  await page.evaluate(({ dx, dy }) => {
    const e = new MouseEvent('mousemove', { bubbles: true });
    Object.defineProperty(e, 'movementX', { value: dx });
    Object.defineProperty(e, 'movementY', { value: dy });
    document.dispatchEvent(e);
  }, { dx, dy });
}
async function key(code, down) {
  await page.evaluate(({ code, down }) => {
    const e = new KeyboardEvent(down ? 'keydown' : 'keyup', { bubbles: true });
    Object.defineProperty(e, 'code', { value: code });
    document.dispatchEvent(e);
  }, { code, down });
}
async function click(button = 'left') {
  await page.evaluate(({ button }) => {
    const btn = button === 'right' ? 2 : 0;
    const d = new MouseEvent('mousedown', { bubbles: true, button: btn });
    Object.defineProperty(d, 'button', { value: btn });
    document.dispatchEvent(d);
    const u = new MouseEvent('mouseup', { bubbles: true, button: btn });
    Object.defineProperty(u, 'button', { value: btn });
    document.dispatchEvent(u);
  }, { button });
}
async function frames(n = 3) {
  for (let i = 0; i < n; i++) {
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  }
}
async function hold(code, ms) {
  await key(code, true);
  await page.waitForTimeout(ms);
  await key(code, false);
  await frames(2);
}
async function shoot(name) {
  const path = `${OUT}/${name}`;
  await frames(3);
  const buf = await page.screenshot({ path });
  return buf.length;
}
// read genuine live state (NOT staged) so we can report where things actually are
async function state() {
  return await page.evaluate(() => {
    const w = window;
    return w.__peek ? w.__peek() : null;
  });
}

console.log('locked for driving =', locked);

// =====================================================================
// GENUINE GAMEPLAY FRAMING — no staged poses. We drive the real player.
// =====================================================================

// ---- POSE A: the actual spawn view (player's real starting camera) ----
await frames(4);
const sA = await shoot('A-spawn.png');
console.log('A-spawn bytes', sA, 'state', JSON.stringify(await state()));

// ---- POSE B: walk forward down the alley a few meters (real player pos) ----
await hold('KeyW', 1500);
await frames(3);
const sB = await shoot('B-walk.png');
console.log('B-walk bytes', sB, 'state', JSON.stringify(await state()));

// ---- POSE C: an actual combat moment. Keep walking in so El Traje engages, keep
//      a LEVEL head-on gameplay frame (no staged teleport), and wait for a REAL
//      peek so we judge the enemy's genuine exposed silhouette. ----
await hold('KeyW', 2600);          // close distance down the alley to engagement range
await frames(3);
// wait (polling) for El Traje to actually lean out of cover with LOS — a genuine
// peek we can see. Keep nudging forward so we reach real combat distance.
let sawPeek = false;
for (let i = 0; i < 60; i++) {
  const st = await state();
  if (st && st.trajeLean > 0.5 && st.trajeCanSee) { sawPeek = true; break; }
  if (i % 8 === 7) await hold('KeyW', 220);   // press in toward the enemy
  await page.waitForTimeout(70);
  await frames(1);
}
const sC = await shoot('C-combat.png');
console.log('C-combat sawPeek', sawPeek, 'bytes', sC, 'state', JSON.stringify(await state()));

// ---- POSE D: fire at it during the engagement, catch another peek ----
await click('left');
await page.waitForTimeout(200);
for (let i = 0; i < 40; i++) {
  const st = await state();
  if (st && st.trajeCanSee && st.trajeLean > 0.5) break;
  await page.waitForTimeout(80);
  await frames(1);
}
const sD = await shoot('D-combat2.png');
console.log('D-combat2 bytes', sD, 'state', JSON.stringify(await state()));

// ---- POSE E: look slightly down so the gun fills more of the lower frame ----
await look(0, 120);
await frames(3);
const sE = await shoot('E-gun.png');
console.log('E-gun bytes', sE, 'state', JSON.stringify(await state()));

console.log('PIPELINE_ERRORS:', JSON.stringify([...pipelineErrs]));
await browser.close();
console.log('DONE');
