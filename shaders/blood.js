// Blood decals: world-space quads, the ONLY color. Instanced point->billboard.
// Each blood vertex: pos(3) size(1) seed(1) = 5 floats. Expanded in VS.
export const bloodWGSL=`
struct Scene{
  viewProj: mat4x4<f32>, lightVP: mat4x4<f32>,
  lightDir: vec4<f32>, camPos: vec4<f32>, params: vec4<f32>,
};
@group(0) @binding(0) var<uniform> S: Scene;

struct VsOut{
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) seed: f32,
};
// 6 verts per quad (two tris). corner offsets:
const CO = array<vec2<f32>,6>(
  vec2<f32>(-1.,-1.),vec2<f32>(1.,-1.),vec2<f32>(1.,1.),
  vec2<f32>(-1.,-1.),vec2<f32>(1.,1.),vec2<f32>(-1.,1.));

@vertex
fn vs(@builtin(vertex_index) vi:u32,
      @location(0) center: vec3<f32>,
      @location(1) size: f32,
      @location(2) seed: f32,
      @location(3) nrm: vec3<f32>)->VsOut{
  let co = CO[vi%6u];
  // build a tangent basis from the surface normal so the splat lies ON the wall
  var up = vec3<f32>(0.,1.,0.);
  if(abs(nrm.y)>0.9){ up = vec3<f32>(1.,0.,0.); }
  let t = normalize(cross(up,nrm));
  let b = normalize(cross(nrm,t));
  // rotate the splat a touch by seed for variety (sign of seed is a flag — use abs)
  let a = abs(seed)*6.2831;
  let ct=cos(a); let st=sin(a);
  let rx = co.x*ct - co.y*st;
  let ry = co.x*st + co.y*ct;
  let wp = center + (t*rx + b*ry)*size + nrm*0.01;
  var o:VsOut;
  o.pos = S.viewProj*vec4<f32>(wp,1.0);
  o.uv = co; o.seed = seed;
  return o;
}

fn h(p:vec2<f32>)->f32{return fract(sin(dot(p,vec2<f32>(12.9,78.2)))*43758.5);}

@fragment
fn fs(i:VsOut)->@location(0) vec4<f32>{
  // irregular splatter mask: core blob + random satellite droplets
  let r = length(i.uv);
  var m = smoothstep(0.95,0.55, r);           // soft-ish core
  // break the circle with angular noise for an organic edge
  let sd = abs(i.seed);
  let ang = atan2(i.uv.y,i.uv.x);
  let wob = 0.70 + 0.30*h(vec2<f32>(floor(ang*6.0),sd*31.0));
  m *= smoothstep(wob+0.08, wob-0.22, r);
  // satellite dots
  let cell = floor(i.uv*3.0);
  let dd = h(cell+sd*7.0);
  if(dd>0.82){ m = max(m, smoothstep(0.35,0.0, length(fract(i.uv*3.0)-0.5))*0.9); }
  if(m<0.03){ discard; }
  // seed SIGN is a material flag: >=0 => FLESH BLOOD (red, the only color);
  // <0 => ENVIRONMENT impact mark (monochrome ink chip, chroma==0 so the ink
  // post-process never mistakes it for earned blood).
  if(i.seed < 0.0){
    // gray bullet chip / scuff: equal RGB -> pure grayscale ink mark on the paper
    let g = mix(0.08, 0.30, m);   // dark ink scuff, slightly darker at the rim
    return vec4<f32>(g, g, g, m*0.9);
  }
  // blood color — deep arterial red, slightly darker at the edges (dried)
  let dark = mix(0.55,1.0, m);
  let col = vec3<f32>(0.62*dark, 0.03, 0.02);
  return vec4<f32>(col, m);
}
`;
