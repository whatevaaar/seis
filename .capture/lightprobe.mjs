import { chromium } from 'playwright';
const URL = 'file:///C:/Users/emili/C%C3%B3digo/seis/index.html';
const OUT = 'C:/Users/emili/Código/seis/shots';
const browser = await chromium.launch({ channel: 'msedge', headless: false, args: ['--enable-unsafe-webgpu','--enable-features=Vulkan'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errs = new Set();
page.on('console', m => { const t=m.text(); if(/parsing WGSL|Invalid ShaderModule|must only be called/.test(t)) errs.add(t.split('\n')[0]); });
await page.goto(URL, { waitUntil: 'load' });
await page.waitForTimeout(1200);
await page.mouse.click(800, 450);
await page.waitForTimeout(500);
async function frames(n=3){ for(let i=0;i<n;i++) await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))); }
async function pose(px,py,pz,yaw,pitch,tx,tz){
  await page.evaluate(({px,py,pz,yaw,pitch,tx,tz})=>{ if(window.__probe) window.__probe(px,py,pz,yaw,pitch,tx,tz); },{px,py,pz,yaw,pitch,tx,tz});
}
async function shoot(name){ await frames(4); await page.screenshot({ path: `${OUT}/${name}` }); }

// P1: spawn area, look DOWN the alley level — long floor shadows from cover/pillars.
await pose(0,1.68,2, Math.PI, -0.08, -2.0, 14);
await shoot('P1-downalley.png');
// P2: El Traje mid-alley a few units ahead, floor shows his cast shadow.
await pose(0.5,1.68,9, Math.PI, 0.02, -1.4, 15);
await shoot('P2-trajeshadow.png');
// P3: look down at floor near cover to see pooled shadow behind cover.
await pose(2,1.68,16, Math.PI, -0.30, 1.0, 22);
await shoot('P3-poolfloor.png');
// P4: figure INSIDE a deep shadow pool — ironclad check (white rim must survive).
await pose(-1.0,1.68,28, Math.PI, 0.02, -2.6, 33);
await shoot('P4-figureinblack.png');
// P5: El Traje close + down the alley, camera looking slightly down so his LONG
// floor cast shadow is unmistakable. Then splatter blood to verify red survives.
await pose(1.5,1.68,18, Math.PI, -0.12, -0.5, 24);
await page.evaluate(()=>{ if(window.__noir_dbg) window.__noir_dbg.bloodOnTraje(); });
await shoot('P5-trajecast-blood.png');
console.log('PIPELINE_ERRORS:', JSON.stringify([...errs]));
await browser.close();
console.log('PROBE DONE');
