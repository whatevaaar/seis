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
async function frames(n=4){ for(let i=0;i<n;i++) await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))); }
async function shoot(name){ await frames(5); await page.screenshot({ path: `${OUT}/${name}` }); }

// H1: portrait of El Traje standing (judge fedora + interior white marks + rim)
await page.evaluate(()=>{ if(window.__noir_dbg) window.__noir_dbg.poseOnTraje(3.4); });
await shoot('H1-traje-portrait.png');

// H2: El Traje FIRING — gun arm raised + white muzzle-flash star (stand/peek)
await page.evaluate(()=>{ if(window.__noir_dbg){ window.__noir_dbg.poseOnTraje(3.4); window.__noir_dbg.poseFiring(true); } });
await shoot('H2-traje-firing.png');

// H3: El Traje DUCKED (crouched/tucked behind cover stalk pose)
await page.evaluate(()=>{ if(window.__noir_dbg){ window.__noir_dbg.poseOnTraje(3.4); window.__noir_dbg.poseFiring(false); } });
await shoot('H3-traje-ducked.png');

// H4: blood ATTACHED to the figure
await page.evaluate(()=>{ if(window.__noir_dbg){ window.__noir_dbg.poseOnTraje(3.4); window.__noir_dbg.bloodOnTraje(); } });
await shoot('H4-traje-blood.png');

// H5: the revolver, looking DOWN so it fills the lower frame (judge cylinder/6 dots)
await page.evaluate(()=>{ if(window.__probe) window.__probe(0,1.68,2, Math.PI, -0.42, -2.0, 30); });
await shoot('H5-gun.png');

// H6: El Traje FIRING, seen FRONT-ON (the white muzzle flash faces the camera).
// Reset the encounter first so no leftover attached blood clutters the read.
await page.evaluate(()=>{ if(window.__noir_dbg){ window.__noir_dbg.poseOnTraje(3.4); window.__noir_dbg.poseFiringFront(); } });
await shoot('H6-traje-firing-front.png');

// H7: the revolver FIRING — white muzzle-flash star off the barrel. Look down the
// alley then fire (left click) and grab the frame. Muzzle window is ~2 frames.
await page.evaluate(()=>{ if(window.__probe) window.__probe(0,1.68,2, Math.PI, -0.16, -2.0, 30); });
await frames(2);
await page.evaluate(()=>{ const d=new MouseEvent('mousedown',{bubbles:true,button:0}); Object.defineProperty(d,'button',{value:0}); document.dispatchEvent(d); });
await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));
await page.screenshot({ path: `${OUT}/H7-gun-firing.png` });

// H8: the revolver mid-RELOAD, cylinder swung out -> 6-chamber readout (loaded/empty)
await page.evaluate(()=>{ if(window.__probe) window.__probe(0,1.68,2, Math.PI, -0.40, -2.0, 30); if(window.__noir_dbg) window.__noir_dbg.poseReload(); });
await shoot('H8-gun-reload.png');

console.log('PIPELINE_ERRORS:', JSON.stringify([...errs]));
await browser.close();
console.log('HERO DONE');
