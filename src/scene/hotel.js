// Shared authored geometry for the first noir slice. Coordinates are world units.
// Occluders are coarse, conservative shadow proxies (not all decorative meshes).
export const HOTEL = Object.freeze({halfWidth:5.4, length:60, height:4.6});
export const COVER_SPOTS = [
  [-3.2, 8, "pillar"], [3.0, 13, "pillar"],
  [1.0, 20, "crate"], [-2.4, 22, "table"], [0,25.6,"screen"],
  [-4.0, 27, "pillar"], [3.4, 30, "crate"],
  [0.4, 36, "table"], [-1.8, 40, "crate"],
  [3.0, 45, "pillar"], [-1.0, 47.5, "crate"], [3.4,52.5,"screen"],
];
export const ROOM_BOXES = [
  // An entrance threshold: occluding walls and lintel, not a painted backdrop.
  [-5.4,0,3.9, -1.55,4.6,4.34, 1],
  [1.55,0,3.9, 5.4,4.6,4.34, 1],
  [-1.55,2.75,3.9,1.55,4.6,4.34, 1],
  // A service doorway divides the evidence room from the escape landing.
  [-5.4,0,49.8,-4.65,4.6,50.2,1],
  [-2.15,0,49.8,2.15,4.6,50.2,1],
  [4.65,0,49.8,5.4,4.6,50.2,1],
  [-4.65,2.8,49.8,-2.15,4.6,50.2,1],
  [2.15,2.8,49.8,4.65,4.6,50.2,1],
  [-.42,0,50.2,.42,2.7,56.8,1],
  [3.9,0,41.0,5.22,1.02,42.8,8],
  // Furniture against the walls, outside the main encounter lanes.
  [3.85,0,8.9,5.25,0.95,11.3, 8],
  [-5.25,0,16.0,-4.28,1.15,18.2, 8],
  [-5.25,0,31.6,-4.3,0.95,33.7, 8],
];
export const SERVICE_SCREEN=Object.freeze({halfWidth:.84,halfDepth:.32,height:2.35});
export const crateHeight = (x,z)=>1.1+((x*z)%5)*0.08;
const proxy=([x0,y0,z0,x1,y1,z1])=>[
  (x0+x1)/2,(y0+y1)/2,(z0+z1)/2,
  (x1-x0)/2,(y1-y0)/2,(z1-z0)/2
];
// Keep CPU and WGSL generated from the same authored proxies. Detailed door
// trim and furniture details are decorative; their parent masses cast shadows.
export const SHADOW_BOXES = [
  ...ROOM_BOXES.map(proxy),
  ...COVER_SPOTS.map(([x,z,kind])=>{
    if(kind==="pillar") return [x,2.3,z,0.45,2.3,0.45];
    if(kind==="screen")return [x,SERVICE_SCREEN.height/2,z,SERVICE_SCREEN.halfWidth,SERVICE_SCREEN.height/2,SERVICE_SCREEN.halfDepth];
    if(kind==="crate"){
      const h=crateHeight(x,z)+0.75;
      return [x,h/2,z,0.65,h/2,0.65];
    }
    return [x,0.625,z,1,0.625,0.15];
  }),
];

// Physical switches refer to light indices in the shared authored rig.
export const LIGHT_SWITCHES=Object.freeze([
  Object.freeze({id:"reception_lamp",lightIndex:1,x:5.20,y:1.35,z:6.7,reach:1.8}),
  Object.freeze({id:"service_lamp",lightIndex:2,x:-5.20,y:1.35,z:23.8,reach:1.8}),
]);
