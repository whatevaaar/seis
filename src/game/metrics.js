// Local-only attempt counters. No logging/network, no data that identifies a
// player, and snapshots don't expose mutable simulation objects.
export function createMetrics(attempt=1){
  return {attempt,elapsed:0,shots:0,hits:0,dryFires:0,reloads:0,loadedRounds:0,
    fullReloads:0,partialReloads:0,abortedReloads:0,reloadErrors:0,reloadSeconds:0,darkSeconds:0,
    litSeconds:0,contactGains:0,contactLosses:0,coverTransitions:0,
    enemyShots:0,damageTaken:0,enemiesDefeated:0,escapedUnderThreat:false,
    frames:0,frameSeconds:0,worstFrame:0,outcome:"active",deathDuring:null,
    previousContact:false,previousAI:"reposition",startLoaded:0};
}
const EVENTS={fired:"shots",dry:"dryFires",started:"reloads",roundLoaded:"loadedRounds",
  full:"fullReloads",stepRejected:"reloadErrors"};
export function recordGunMetric(metrics,event,loaded){
  const key=EVENTS[event];
  if(key)metrics[key]++;
  if(event==="started")metrics.startLoaded=loaded;
  if(event==="closing"&&loaded<6){
    if(loaded>metrics.startLoaded)metrics.partialReloads++;
    else metrics.abortedReloads++;
  }
}
export function recordFrameMetric(metrics,dt,rawDt,{exposure,reloading,contact,aiState}){
  metrics.elapsed+=dt;
  if(reloading)metrics.reloadSeconds+=dt;
  if(exposure<.33)metrics.darkSeconds+=dt;
  if(exposure>.7)metrics.litSeconds+=dt;
  if(contact&&!metrics.previousContact)metrics.contactGains++;
  if(!contact&&metrics.previousContact)metrics.contactLosses++;
  if(["reposition","cover","hunt"].includes(aiState)&&metrics.previousAI!==aiState)metrics.coverTransitions++;
  metrics.previousContact=contact;metrics.previousAI=aiState;
  metrics.frames++;metrics.frameSeconds+=rawDt;metrics.worstFrame=Math.max(metrics.worstFrame,rawDt);
}
export function metricsSnapshot(metrics){
  const {previousContact,previousAI,startLoaded,...result}=metrics;
  return {...result,misses:Math.max(0,metrics.shots-metrics.hits),
    meanFps:metrics.frameSeconds>0?metrics.frames/metrics.frameSeconds:0};
}
