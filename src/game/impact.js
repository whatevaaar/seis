// Monochrome material-specific particle recipes, independent of audio.
export const PARTICLE=Object.freeze({spark:0,chip:1,dust:2,blood:3});
const masonry=Object.freeze([
  {kind:PARTICLE.dust,count:10,size:.038,speed:1.45,life:.64},
  {kind:PARTICLE.chip,count:5,size:.014,speed:3.2,life:.34},
]);
const wood=Object.freeze([
  {kind:PARTICLE.chip,count:10,size:.019,speed:3.9,life:.40},
  {kind:PARTICLE.dust,count:4,size:.026,speed:1.1,life:.48},
]);
const metal=Object.freeze([
  {kind:PARTICLE.spark,count:12,size:.015,speed:5.1,life:.24},
  {kind:PARTICLE.chip,count:2,size:.010,speed:2.3,life:.23},
]);
export function impactProfile(mat){
  if(mat===2||mat===8)return wood;
  if(mat===9||mat>=20)return metal;
  return masonry;
}
export function particleGravity(kind){
  if(kind===PARTICLE.dust)return 1.8;
  if(kind===PARTICLE.blood)return 11;
  if(kind===PARTICLE.chip)return 16;
  return 28;
}
export function particleFade(remaining,duration){
  return Math.max(0,Math.min(1,remaining/Math.max(.001,duration)));
}
