import { ART } from "../src/config/constants.js";

// World shader: B&W Sin-City lighting. Hard directional light + hard shadow map.
// Blood (mat<0 encoded via instance) handled separately. Here matId drives albedo.
export const worldWGSL=`
struct Scene{
  viewProj: mat4x4<f32>,
  lightVP:  mat4x4<f32>,
  lightDir: vec4<f32>,
  camPos:   vec4<f32>,
  params:   vec4<f32>,   // x=time
};
@group(0) @binding(0) var<uniform> S: Scene;
@group(0) @binding(1) var shadowMap: texture_depth_2d;
@group(0) @binding(2) var shadowSmp: sampler_comparison;

struct VsOut{
  @builtin(position) pos: vec4<f32>,
  @location(0) wpos: vec3<f32>,
  @location(1) nrm:  vec3<f32>,
  @location(2) mat:  f32,
  @location(3) lpos: vec4<f32>,
};

@vertex
fn vs(@location(0) p: vec3<f32>, @location(1) n: vec3<f32>, @location(2) m: f32)->VsOut{
  var o: VsOut;
  o.pos = S.viewProj * vec4<f32>(p,1.0);
  o.wpos = p; o.nrm = n; o.mat = m;
  o.lpos = S.lightVP * vec4<f32>(p,1.0);
  return o;
}

// hash noise for procedural grime / grain (keeps surfaces from looking flat/CG)
fn hash(p: vec2<f32>)->f32{
  return fract(sin(dot(p,vec2<f32>(127.1,311.7)))*43758.5453);
}
fn vnoise(p: vec2<f32>)->f32{
  let i=floor(p); let f=fract(p);
  let a=hash(i); let b=hash(i+vec2<f32>(1.,0.));
  let c=hash(i+vec2<f32>(0.,1.)); let d=hash(i+vec2<f32>(1.,1.));
  let u=f*f*(3.0-2.0*f);
  return mix(mix(a,b,u.x),mix(c,d,u.x),u.y);
}

fn shadow(lp: vec4<f32>, ndl: f32)->f32{
  var p = lp.xyz/lp.w;
  let uv = vec2<f32>(p.x*0.5+0.5, 0.5-p.y*0.5);
  if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.||p.z>1.0){return 1.0;}
  let bias = clamp(0.0016*tan(acos(clamp(ndl,0.0,1.0))),0.0005,0.004);
  // 3x3 PCF but HARD edges dominate -> keep tight for Sin City contrast
  var s=0.0; let tx=1.0/2048.0;
  for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
    let o=vec2<f32>(f32(x),f32(y))*tx;
    s += textureSampleCompareLevel(shadowMap,shadowSmp,uv+o,p.z-bias);
  }}
  return s/9.0;
}

@fragment
fn fs(i: VsOut)->@location(0) vec4<f32>{
  let N = normalize(i.nrm);
  let L = normalize(-S.lightDir.xyz);
  let ndl = max(dot(N,L),0.0);
  let sh = shadow(i.lpos, ndl);

  // base albedo per material. WHITE-PAPER register: surfaces default toward paper
  // white; only the ink materials (the figure, hat) are near-black. The post pass
  // makes the final black/white decision, so here we just need a clean luminance
  // field: bright paper, dark figure, mid structure that the threshold can split.
  var alb = 0.5;
  let m = i.mat;
  if(m<0.5){ // ground: bright paper floor, very faint large-scale tone only
    let g = vnoise(i.wpos.xz*0.35);
    alb = 0.86 - g*0.06;
  } else if(m<1.5){ // walls: clean bright plaster paper; grime only as very low, large streaks
    let streak = vnoise(vec2<f32>(i.wpos.x*0.8+i.wpos.z*0.8, i.wpos.y*0.25));
    alb = 0.96 - streak*0.08;
  } else if(m<2.5){ // crates/tables: light card stock, plank lines kept subtle
    let pl = step(0.5, fract(i.wpos.y*2.0 + i.wpos.x*0.2))*0.06;
    alb = 0.74 + pl;
  } else if(m<3.5){ // pillars: pale stone, soft flute shading
    let flute = abs(sin((i.wpos.x+i.wpos.z)*4.0))*0.12;
    alb = 0.90 - flute;
  } else if(m<4.5){ // El Traje body: solid black INK silhouette (coat)
    alb = 0.045;
  } else { // El Traje hat: dead black ink, crispest silhouette
    alb = 0.02;
  }

  let isFigure = select(0.0, 1.0, m>3.5);          // mats 4/5 = El Traje ink figure

  // ===================================================================
  // TWO LIGHT MODELS, by privilege:
  //   ENVIRONMENT (mats 0-3): WHITE-PAPER register. Form is carried by the
  //     sobel ink-contour pass + perspective, NOT by big solid-black fills.
  //     So the directional term only DARKENS env surfaces down to a LIGHT-GRAY
  //     floor (never near-black): a shaded wall is light gray paper with a
  //     black ink edge, not a black mass. This is the whole fix — the env no
  //     longer competes with the figure for "the black".
  //   FIGURE (mats 4/5): the privileged solid-black ink mass. Stays near-black
  //     regardless of lighting; its white rim shell keeps the silhouette clean.
  // ===================================================================
  let amb = ${ART.AMBIENT.toFixed(3)};
  let hardShadow = smoothstep(0.30,0.60, sh);      // crush the penumbra (near-binary)

  let viewDir = normalize(S.camPos.xyz - i.wpos);
  let rim = pow(1.0-max(dot(N,viewDir),0.0), ${ART.RIM_POWER.toFixed(3)});

  var c: f32;
  if(isFigure > 0.5){
    // FIGURE: solid black ink, strong white silhouette rim so it never merges.
    var lit = amb + ndl*hardShadow*1.25;
    let rimWhite = rim*${ART.RIM_STRENGTH.toFixed(3)}*1.29;
    c = alb*lit + rimWhite;
    c = clamp(c,0.0,1.0);
    c = smoothstep(${ART.BLACK_POINT.toFixed(3)}, ${ART.WHITE_POINT.toFixed(3)}, c);
    c = smoothstep(0.18, 0.82, c);
  } else {
    // ENVIRONMENT: stay on white paper. The lighting modulates brightness only
    // within a LIGHT band [ENV_FLOOR .. 1.0]; it is never allowed near the ink
    // zone. Lit faces -> pure paper white; shaded/away faces -> light gray that
    // the post pass keeps WHITE (black appears only on sobel contour edges).
    let envFloor = ${ART.ENV_FLOOR.toFixed(3)};
    // directional shading, remapped into [envFloor..1]
    let shade = envFloor + (1.0 - envFloor)*(0.5 + 0.5*ndl*hardShadow);
    // keep the albedo variation as a faint tonal wash on top of the light floor
    c = clamp(alb, envFloor, 1.0) * shade;
    // a subtle rim keeps crisp wall/pillar corners catching paper white
    c = c + rim*0.10;
    c = clamp(c, envFloor, 1.0);
  }

  // guards: keep a sliver of ink and a sliver of paper so the frame can never go
  // 100% white OR 100% black.
  c = clamp(c, ${ART.INK_GUARD.toFixed(3)}, ${ART.PAPER_GUARD.toFixed(3)});
  // ALPHA = privileged-black mask: 1.0 for the figure (post may ink it solid),
  // 0.0 for environment (post biases it to white paper + contour-only black).
  return vec4<f32>(c,c,c,isFigure);
}
`;
