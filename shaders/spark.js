// Sparks / muzzle impact particles (monochrome bright, additive)
export const sparkWGSL=`
struct Scene{ viewProj: mat4x4<f32>, lightVP: mat4x4<f32>,
  lightDir: vec4<f32>, camPos: vec4<f32>, params: vec4<f32> };
@group(0) @binding(0) var<uniform> S: Scene;
struct VsOut{ @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32>, @location(1) life:f32 };
const CO = array<vec2<f32>,6>(
  vec2<f32>(-1.,-1.),vec2<f32>(1.,-1.),vec2<f32>(1.,1.),
  vec2<f32>(-1.,-1.),vec2<f32>(1.,1.),vec2<f32>(-1.,1.));
@vertex
fn vs(@builtin(vertex_index) vi:u32,
      @location(0) center: vec3<f32>, @location(1) size:f32, @location(2) life:f32)->VsOut{
  let co=CO[vi%6u];
  var o:VsOut;
  // project center, then expand as an aspect-corrected screen-space billboard
  var cp = S.viewProj*vec4<f32>(center,1.0);
  let aspect = S.params.y;                 // width/height
  o.pos = vec4<f32>(cp.x + co.x*size*cp.w/aspect, cp.y + co.y*size*cp.w, cp.z, cp.w);
  o.uv=co; o.life=life;
  return o;
}
@fragment
fn fs(i:VsOut)->@location(0) vec4<f32>{
  let r=length(i.uv);
  let m=smoothstep(1.0,0.0,r)*i.life;
  if(m<0.02){discard;}
  let v = 0.9*m;
  return vec4<f32>(v,v,v,m);
}
`;
