// Bounded monochrome impact particles: sparks, chips, dust. Additive
// compositing is subdued for dust; no color enters the noir world.
export const sparkWGSL=`
struct Scene{ viewProj: mat4x4<f32>, lightVP: mat4x4<f32>,
  lightDir: vec4<f32>, camPos: vec4<f32>, params: vec4<f32> };
@group(0) @binding(0) var<uniform> S: Scene;
struct VsOut{ @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32>,
  @location(1) life:f32, @location(2) kind:f32 };
const CO = array<vec2<f32>,6>(
  vec2<f32>(-1.,-1.),vec2<f32>(1.,-1.),vec2<f32>(1.,1.),
  vec2<f32>(-1.,-1.),vec2<f32>(1.,1.),vec2<f32>(-1.,1.));
@vertex
fn vs(@builtin(vertex_index) vi:u32,
      @location(0) center: vec3<f32>, @location(1) size:f32,
      @location(2) life:f32, @location(3) kind:f32)->VsOut{
  let co=CO[vi%6u];
  var o:VsOut;
  let cp = S.viewProj*vec4<f32>(center,1.0);
  let aspect = S.params.y;
  let growth=select(1.0,1.0+(1.0-life)*2.0,kind>1.5&&kind<2.5);
  let stretch=select(vec2<f32>(.42,1.0),vec2<f32>(1.0),kind>1.5&&kind<2.5);
  o.pos = vec4<f32>(cp.x + co.x*size*growth*stretch.x*cp.w/aspect,
       cp.y + co.y*size*growth*stretch.y*cp.w, cp.z, cp.w);
  o.uv=co; o.life=life; o.kind=kind;
  return o;
}
@fragment
fn fs(i:VsOut)->@location(0) vec4<f32>{
  let r=length(i.uv);
  var mask=1.0-smoothstep(.08,1.0,r);
  var value=.8;
  var alpha=i.life*.65;
  if(i.kind>.5 && i.kind<1.5){
    mask=1.0-smoothstep(.65,.94,abs(i.uv.x)+abs(i.uv.y)*.5);
    value=.43;alpha=i.life*.7;
  } else if(i.kind>1.5){
    value=.24;alpha=i.life*.32;
  }
  if(i.kind>2.5){
    let a=(1.0-smoothstep(.35,.90,r))*i.life;
    if(a<.02){discard;}
    return vec4<f32>(.72,.025,.018,a);
  }
  let m=mask*alpha;
  if(m<.012){discard;}
  return vec4<f32>(vec3<f32>(value),m);
}
`;
