/* ---------------------------------------------------------------------------
   RAY vs AABB (slab test). Pure geometry — returns entry t + face normal +
   point. Reuses a single scratch result object (_rr) so the per-frame hitscan
   and the AI line-of-sight loop allocate nothing.
   ------------------------------------------------------------------------ */
// ray vs AABB, returns entry t + face normal + point
export const _rr={hit:false,t:0,px:0,py:0,pz:0,nx:0,ny:0,nz:0};
export function rayBox(o,d,mn,mx){
  let tmin=-Infinity,tmax=Infinity,nx=0,ny=0,nz=0;
  // X
  for(let a=0;a<3;a++){
    const oo=o[a], mnA=mn[a], mxA=mx[a];
    if(Math.abs(d[a])<1e-10){
      if(oo<mnA||oo>mxA){_rr.hit=false;return _rr;}
      continue;
    }
    const inv=1/d[a];
    let t1=(mnA-oo)*inv, t2=(mxA-oo)*inv, sgn=-1;
    if(t1>t2){const tmp=t1;t1=t2;t2=tmp;sgn=1;}
    if(t1>tmin){tmin=t1;nx=a===0?sgn:0;ny=a===1?sgn:0;nz=a===2?sgn:0;}
    if(t2<tmax)tmax=t2;
    if(tmin>tmax){_rr.hit=false;return _rr;}
  }
  if(tmin<0||!Number.isFinite(tmin)){_rr.hit=false;return _rr;}
  _rr.hit=true;_rr.t=tmin;
  _rr.px=o[0]+d[0]*tmin;_rr.py=o[1]+d[1]*tmin;_rr.pz=o[2]+d[2]*tmin;
  _rr.nx=nx;_rr.ny=ny;_rr.nz=nz;
  return _rr;
}
