const DIRECTIONS=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
export function clearSegment(ax,az,bx,bz,walkable,spacing=.24){
  const n=Math.max(1,Math.ceil(Math.hypot(bx-ax,bz-az)/spacing));
  for(let i=1;i<=n;i++){
    const t=i/n;
    if(!walkable(ax+(bx-ax)*t,az+(bz-az)*t))return false;
  }
  return true;
}
function gridFor(bounds){
  const step=bounds.step??.65;
  const width=Math.floor((bounds.maxX-bounds.minX)/step)+1;
  const height=Math.floor((bounds.maxZ-bounds.minZ)/step)+1;
  return {
    width,height,step,
    point:id=>[bounds.minX+(id%width)*step,bounds.minZ+Math.floor(id/width)*step],
    key:(x,z)=>z*width+x,
    valid:(x,z)=>x>=0&&z>=0&&x<width&&z<height,
    originX:bounds.minX,originZ:bounds.minZ,
  };
}
function nearest(grid,x,z,walkable){
  let best=-1,bestD=Infinity;
  const ix=Math.round((x-grid.originX)/grid.step),iz=Math.round((z-grid.originZ)/grid.step);
  for(let dz=-2;dz<=2;dz++){
    for(let dx=-2;dx<=2;dx++){
      const cx=ix+dx,cz=iz+dz;
      if(!grid.valid(cx,cz))continue;
      const id=grid.key(cx,cz),[px,pz]=grid.point(id);
      const distance=Math.hypot(x-px,z-pz);
      if(distance>=bestD||!walkable(px,pz)||!clearSegment(x,z,px,pz,walkable))continue;
      best=id;bestD=distance;
    }
  }
  return best;
}
function popBest(open,score){
  let best=0;
  for(let i=1;i<open.length;i++){
    if(score(open[i])<score(open[best]))best=i;
  }
  return open.splice(best,1)[0];
}
function visitNeighbors(current,grid,walkable,search){
  const [x,z]=grid.point(current),ix=current%grid.width,iz=Math.floor(current/grid.width);
  for(const [dx,dz] of DIRECTIONS){
    const nx=ix+dx,nz=iz+dz;
    if(!grid.valid(nx,nz))continue;
    const next=grid.key(nx,nz);
    if(search.closed[next])continue;
    const [px,pz]=grid.point(next);
    if(!clearSegment(x,z,px,pz,walkable))continue;
    const cost=search.costs[current]+Math.hypot(px-x,pz-z);
    if(cost>=search.costs[next])continue;
    search.costs[next]=cost;search.previous[next]=current;search.open.push(next);
  }
}
function searchGrid(start,goal,grid,walkable){
  const size=grid.width*grid.height;
  const search={
    costs:new Float64Array(size),previous:new Int32Array(size),
    closed:new Uint8Array(size),open:[start],
  };
  search.costs.fill(Infinity);search.previous.fill(-1);search.costs[start]=0;
  const [gx,gz]=grid.point(goal);
  const score=id=>{
    const [x,z]=grid.point(id);
    return search.costs[id]+Math.hypot(x-gx,z-gz);
  };
  while(search.open.length){
    const current=popBest(search.open,score);
    if(search.closed[current])continue;
    if(current===goal)return search.previous;
    search.closed[current]=1;
    visitNeighbors(current,grid,walkable,search);
  }
  return null;
}
function smoothRoute(raw,ax,az,walkable){
  const route=[];
  let px=ax,pz=az,idx=0;
  while(idx<raw.length){
    let far=idx;
    for(let j=idx+1;j<raw.length;j++){
      if(clearSegment(px,pz,raw[j][0],raw[j][1],walkable))far=j;
    }
    const next=raw[far];
    if(!clearSegment(px,pz,next[0],next[1],walkable))return [];
    route.push(next);[px,pz]=next;idx=far+1;
  }
  return route;
}
// Run A* only when selecting cover. Every path segment is collision-sampled.
export function findRoute(ax,az,bx,bz,walkable,bounds){
  if(!walkable(bx,bz))return [];
  if(clearSegment(ax,az,bx,bz,walkable))return [[bx,bz]];
  const grid=gridFor(bounds);
  const start=nearest(grid,ax,az,walkable),goal=nearest(grid,bx,bz,walkable);
  if(start<0||goal<0)return [];
  const previous=searchGrid(start,goal,grid,walkable);
  if(!previous)return [];
  const raw=[[bx,bz]];
  for(let id=goal;id>=0;id=previous[id]){
    raw.push(grid.point(id));if(id===start)break;
  }
  return smoothRoute(raw.reverse(),ax,az,walkable);
}
