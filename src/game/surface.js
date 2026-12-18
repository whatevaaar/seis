// Surface intersection: exact rendered mesh (7 floats per vertex), double
// sided triangles, bounded by the caller's nearest wall hit. Rest coordinates
// are interpolated with the very same barycentric weights as the hit.
export function intersectMesh(origin,dir,mesh,rest=mesh,limit=Infinity){
  let best=null,tBest=limit;
  for(let i=0;i<mesh.length;i+=21){
    const mat=mesh[i+6];
    if(mat===7||mat===14)continue; // no muzzle flash or gun as flesh
    const ax=mesh[i],ay=mesh[i+1],az=mesh[i+2];
    const ex=mesh[i+7]-ax,ey=mesh[i+8]-ay,ez=mesh[i+9]-az;
    const fx=mesh[i+14]-ax,fy=mesh[i+15]-ay,fz=mesh[i+16]-az;
    const px=dir[1]*fz-dir[2]*fy,py=dir[2]*fx-dir[0]*fz,pz=dir[0]*fy-dir[1]*fx;
    const det=ex*px+ey*py+ez*pz;
    if(Math.abs(det)<1e-9)continue;
    const inv=1/det,tx=origin[0]-ax,ty=origin[1]-ay,tz=origin[2]-az;
    const u=(tx*px+ty*py+tz*pz)*inv;
    if(u<0||u>1)continue;
    const qx=ty*ez-tz*ey,qy=tz*ex-tx*ez,qz=tx*ey-ty*ex;
    const v=(dir[0]*qx+dir[1]*qy+dir[2]*qz)*inv;
    if(v<0||u+v>1)continue;
    const t=(fx*qx+fy*qy+fz*qz)*inv;
    if(t<.05||t>=tBest)continue;
    tBest=t;
    const sign=det>0?1:-1,nx=(ey*fz-ez*fy)*sign,ny=(ez*fx-ex*fz)*sign,nz=(ex*fy-ey*fx)*sign,n=Math.hypot(nx,ny,nz)||1;
    const w=1-u-v;
    best={t,point:origin.map((a,j)=>a+dir[j]*t),normal:[nx/n,ny/n,nz/n],
      rest:[0,1,2].map(j=>w*rest[i+j]+u*rest[i+7+j]+v*rest[i+14+j]),
      restNormal:[3,4,5].map(j=>(w*rest[i+j]+u*rest[i+7+j]+v*rest[i+14+j])*sign),triangle:i/21,barycentric:[w,u,v]};
  }
  return best;
}
// Four vec4s worth of values per two wounds. Fixed slots; oldest replaced.
export const MAX_WOUNDS=12;
export function createWounds(){return {count:0,next:0,data:new Float32Array(4+MAX_WOUNDS*8)};}
export function addWound(wounds,hit,radius,seed){
  const off=4+wounds.next*8;
  wounds.data.set([...hit.rest,radius,...hit.restNormal,seed],off);
  wounds.next=(wounds.next+1)%MAX_WOUNDS;wounds.count=Math.min(MAX_WOUNDS,wounds.count+1);
  wounds.data[0]=wounds.count;
}
export function resetWounds(w){w.count=0;w.next=0;w.data.fill(0);}
