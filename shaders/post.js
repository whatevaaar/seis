import { ART } from "../src/config/constants.js";

// Preserve material values. Soft tonal steps evoke an inked print without
// flattening every room to paper or painting black around every edge.
export const postWGSL=`
struct Post{ params: vec4<f32> };
@group(0) @binding(0) var<uniform> P: Post;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var srcSmp: sampler;
struct VsOut{ @builtin(position) pos: vec4<f32>, @location(0) uv:vec2<f32> };
@vertex fn vs(@builtin(vertex_index) vi:u32)->VsOut{
  var p=array<vec2<f32>,3>(vec2<f32>(-1.0,-3.0),vec2<f32>(-1.0,1.0),vec2<f32>(3.0,1.0));
  var o:VsOut; let xy=p[vi]; o.pos=vec4<f32>(xy,0.0,1.0);
  o.uv=vec2<f32>(xy.x*.5+.5,.5-xy.y*.5); return o;
}
fn lumAt(uv:vec2<f32>)->f32{return textureSample(srcTex,srcSmp,uv).r;}
fn hash21(p:vec2<f32>)->f32{return fract(sin(dot(p,vec2<f32>(127.1,311.7)))*43758.5453);}
@fragment fn fs(i:VsOut)->@location(0) vec4<f32>{
  let src=textureSample(srcTex,srcSmp,i.uv).rgb;
  let l=clamp(dot(src,vec3<f32>(.299,.587,.114)),0.0,1.0);
  // Five broad, connected tonal registers (mostly charcoal at low light).
  let bands=.025+.105*smoothstep(.045,.12,l)+.22*smoothstep(.17,.29,l)
              +.30*smoothstep(.38,.54,l)+.29*smoothstep(.68,.84,l);
  var bw=mix(l,bands,.66);
  let t=P.params.yz;
  let dx=abs(lumAt(i.uv+vec2<f32>(t.x,0.0))-lumAt(i.uv-vec2<f32>(t.x,0.0)));
  let dy=abs(lumAt(i.uv+vec2<f32>(0.0,t.y))-lumAt(i.uv-vec2<f32>(0.0,t.y)));
  let contour=smoothstep(${ART.EDGE_THRESH.toFixed(3)},${(ART.EDGE_THRESH+ART.EDGE_SOFT).toFixed(3)},dx+dy);
  bw=bw*(1.0-contour*${ART.EDGE_STRENGTH.toFixed(3)}*smoothstep(.25,.55,l));
  // Grain is restrained and screen-static rather than flickering every frame.
  let grain=(hash21(floor(i.uv/t))-.5)*${ART.GRAIN_AMOUNT.toFixed(3)};
  bw=clamp(bw+grain,${ART.INK_GUARD.toFixed(3)},${ART.PAPER_GUARD.toFixed(3)});
  // Blood/impact chroma is the only color channel. Its existing brightness is
  // preserved (never turns into a luminous red UI marker).
  let blood=smoothstep(${ART.CHROMA_GATE.toFixed(3)},.16,src.r-max(src.g,src.b));
  return vec4<f32>(mix(vec3<f32>(bw),src,blood),1.0);
}
`;
