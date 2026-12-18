const clamp=(value,min,max,fallback)=>Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;
export function normalizePreferences(value={}){
  return {
    sensitivity:clamp(value.sensitivity,.45,2,1),
    volume:clamp(value.volume,0,1,.8),
    lowMotion:value.lowMotion===true,
    lowFlash:value.lowFlash===true,
  };
}
export function motionScale(preferences){return preferences.lowMotion ? .20 : 1;}
export function flashScale(preferences){return preferences.lowFlash ? .28 : 1;}
