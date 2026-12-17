import { ART } from "../src/config/constants.js";

// World shader: B&W Sin-City lighting + SDF RAY-MARCHED HARD RAKING KEY LIGHT.
//
// On top of the existing shadow-map directional term, each shaded ENVIRONMENT
// point marches a ray toward a single hard, LOW-ANGLE key light through an SDF of
// the alley (floor/walls/ceiling planes + a handful of cover boxes + El Traje as a
// DYNAMIC box fed via uniforms). A blocked ray => the point sits in a LONG crisp
// cast shadow. Shadowed + deep/occluded points are allowed to dip env luminance
// below ENV_FLOOR into AUTHORED BLACK pools (focal darkness at depth / behind
// cover) — but the figure (mats 4/5) stays the privileged solid-black ink mass
// ringed by its white outline shell, so figure-black and shadow-black never touch
// without a white line between them.
export const worldWGSL=`
struct Scene{
  viewProj: mat4x4<f32>,
  lightVP:  mat4x4<f32>,
  lightDir: vec4<f32>,
  camPos:   vec4<f32>,
  params:   vec4<f32>,   // x=time
  traje:    vec4<f32>,   // x,z = El Traje world pos (feet y=0); z-comp .z=top height; .w=alive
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
  var s=0.0; let tx=1.0/2048.0;
  for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
    let o=vec2<f32>(f32(x),f32(y))*tx;
    s += textureSampleCompareLevel(shadowMap,shadowSmp,uv+o,p.z-bias);
  }}
  return s/9.0;
}

// =========================================================================
// SDF OF THE ALLEY — planes + a small set of boxes for the cover geometry,
// plus El Traje as a DYNAMIC box fed via the uniform. Kept cheap: a handful of
// boxes, a bounded march. This mirrors the dominant shadow-casting masses of the
// real level (the cover spots + the figure), which is all the chiaroscuro needs.
// =========================================================================
fn sdBox(p: vec3<f32>, c: vec3<f32>, h: vec3<f32>)->f32{
  let q = abs(p-c) - h;
  return length(max(q, vec3<f32>(0.0))) + min(max(q.x,max(q.y,q.z)),0.0);
}
// scene distance. We DELIBERATELY do NOT include the floor/ceiling/walls here for
// the shadow march: a raking key skimming the floor would otherwise self-occlude
// the whole floor. Occluders are the UPRIGHT masses (cover + figure) that throw
// the long readable shadows. Returns the nearest occluder distance.
fn mapScene(p: vec3<f32>)->f32{
  var d = 1e9;
  // --- cover spots (bounding box per spot; matches src/main.js coverSpots) ---
  // pillars (tall), crates (stacked), tables (upright slab). Half-extents are the
  // outer bounds of each cluster so the cast shadow reads as one solid mass.
  d = min(d, sdBox(p, vec3<f32>(-3.2, 3.25,  8.0), vec3<f32>(0.70, 3.50, 0.70))); // pillar
  d = min(d, sdBox(p, vec3<f32>( 3.0, 3.25, 13.0), vec3<f32>(0.70, 3.50, 0.70))); // pillar
  d = min(d, sdBox(p, vec3<f32>( 1.0, 0.95, 20.0), vec3<f32>(0.65, 1.00, 0.65))); // crate
  d = min(d, sdBox(p, vec3<f32>(-2.4, 0.70, 22.0), vec3<f32>(1.00, 0.70, 0.30))); // table
  d = min(d, sdBox(p, vec3<f32>(-4.0, 3.25, 27.0), vec3<f32>(0.70, 3.50, 0.70))); // pillar
  d = min(d, sdBox(p, vec3<f32>( 3.4, 0.95, 30.0), vec3<f32>(0.65, 1.00, 0.65))); // crate
  d = min(d, sdBox(p, vec3<f32>( 0.4, 0.70, 36.0), vec3<f32>(1.00, 0.70, 0.30))); // table
  d = min(d, sdBox(p, vec3<f32>(-1.8, 0.95, 40.0), vec3<f32>(0.65, 1.00, 0.65))); // crate
  d = min(d, sdBox(p, vec3<f32>( 3.0, 3.25, 45.0), vec3<f32>(0.70, 3.50, 0.70))); // pillar
  d = min(d, sdBox(p, vec3<f32>(-3.4, 0.95, 48.0), vec3<f32>(0.65, 1.00, 0.65))); // crate
  // --- El Traje as a DYNAMIC occluder: a tall thin box at his current pos. His
  //     long cast shadow across the white floor IS the Sin-City menace + tell. ---
  if(S.traje.w > 0.5){
    let th = S.traje.z * 0.5;                              // half-height (.z holds top)
    d = min(d, sdBox(p, vec3<f32>(S.traje.x, th, S.traje.y),
                        vec3<f32>(0.34, max(th,0.1), 0.34)));
  }
  return d;
}

// soft hard-shadow ray-march (Inigo Quilez style) toward the key light POSITION.
// Returns 1.0 = fully lit, 0.0 = fully shadowed. We march from the surface toward
// the key and STOP AT THE LIGHT (maxT = distance to the source): an occluder only
// shadows the point if it sits BETWEEN the point and the light, so every shadow
// radiates AWAY from the one visible source. SHADOW_K is high => a tight ~1px
// penumbra (crisp comic edge). Bounded steps => cheap.
fn keyShadow(ro: vec3<f32>, rd: vec3<f32>, maxT: f32)->f32{
  var res = 1.0;
  var t = ${ART.SHADOW_BIAS.toFixed(3)};
  let lim = min(maxT, ${ART.SHADOW_MAXDIST.toFixed(1)});
  for(var i=0; i<${ART.SHADOW_STEPS|0}; i=i+1){
    if(t > lim){ break; }                      // reached the light un-occluded => lit
    let h = mapScene(ro + rd*t);
    if(h < ${ART.SHADOW_EPS.toFixed(3)}){ return 0.0; }
    res = min(res, ${ART.SHADOW_K.toFixed(2)} * h / t);
    t = t + clamp(h, 0.06, 1.2);
  }
  return clamp(res, 0.0, 1.0);
}

@fragment
fn fs(i: VsOut)->@location(0) vec4<f32>{
  let N = normalize(i.nrm);
  let L = normalize(-S.lightDir.xyz);
  let ndl = max(dot(N,L),0.0);
  let sh = shadow(i.lpos, ndl);

  // --- base albedo per material (white-paper register; figure near-black) ---
  var alb = 0.5;
  let m = i.mat;
  if(m<0.5){ // ground
    let g = vnoise(i.wpos.xz*0.35);
    alb = 0.86 - g*0.06;
  } else if(m<1.5){ // walls
    let streak = vnoise(vec2<f32>(i.wpos.x*0.8+i.wpos.z*0.8, i.wpos.y*0.25));
    alb = 0.96 - streak*0.08;
  } else if(m<2.5){ // crates/tables
    let pl = step(0.5, fract(i.wpos.y*2.0 + i.wpos.x*0.2))*0.06;
    alb = 0.74 + pl;
  } else if(m<3.5){ // pillars
    let flute = abs(sin((i.wpos.x+i.wpos.z)*4.0))*0.12;
    alb = 0.90 - flute;
  } else if(m<4.5){ // El Traje body
    alb = 0.045;
  } else if(m<5.5){ // El Traje hat
    alb = 0.02;
  } else { // matId 6 — the KEY LIGHT FIXTURE (blown-white emitter)
    alb = 1.0;
  }

  // the emitter reads as the SOURCE: force it to pure blown paper-white, bypassing
  // all shading/shadowing so the eye locks onto WHERE the light comes from.
  let isEmitter = select(0.0, 1.0, m>5.5);
  let isFigure = select(0.0, 1.0, m>3.5 && m<5.5);

  // =====================================================================
  // THE RAKING KEY LIGHT (SDF ray-march). One hard, low directional key. We
  // march from the surface toward the key; a blocked ray = cast shadow. This is
  // the chiaroscuro that was missing: long crisp shadows + El Traje's cast shadow.
  // =====================================================================
  // The key is a POSITIONED source at the far end of the corridor (visible fixture).
  let KEY_POS = vec3<f32>(${ART.KEY_POS_X.toFixed(3)}, ${ART.KEY_POS_Y.toFixed(3)}, ${ART.KEY_POS_Z.toFixed(3)});
  let toKey = KEY_POS - i.wpos;                // vector FROM surface TO the key
  let keyDist = length(toKey);
  let Lk = toKey / max(keyDist, 1e-4);         // per-point direction TO the key
  let ndk = max(dot(N, Lk), 0.0);             // key diffuse term
  // only env surfaces march (the figure is handled by its own register + shell;
  // the emitter is pure source and never shadows itself).
  var keyLit = 1.0;
  if(isFigure < 0.5 && isEmitter < 0.5){
    keyLit = keyShadow(i.wpos, Lk, keyDist);   // march toward the ACTUAL light position
  }

  let amb = ${ART.AMBIENT.toFixed(3)};
  let hardShadow = smoothstep(0.30,0.60, sh);

  let viewDir = normalize(S.camPos.xyz - i.wpos);
  let rim = pow(1.0-max(dot(N,viewDir),0.0), ${ART.RIM_POWER.toFixed(3)});

  var c: f32;
  var allowBlack = 0.0;   // >0 => this ENV pixel may dip below ENV_FLOOR (authored pool)
  if(isFigure > 0.5){
    // FIGURE: unchanged privileged solid-black ink + white rim.
    var lit = amb + ndl*hardShadow*1.25;
    let rimWhite = rim*${ART.RIM_STRENGTH.toFixed(3)}*1.29;
    c = alb*lit + rimWhite;
    c = clamp(c,0.0,1.0);
    c = smoothstep(${ART.BLACK_POINT.toFixed(3)}, ${ART.WHITE_POINT.toFixed(3)}, c);
    c = smoothstep(0.18, 0.82, c);
  } else {
    // ENVIRONMENT: white-paper register, now MODULATED BY THE RAKING KEY.
    let envFloor = ${ART.ENV_FLOOR.toFixed(3)};
    // the surface is "in key" when it faces the key AND the march reached the key.
    let keyTerm = ndk * keyLit;                 // 0 (shadowed/away) .. 1 (full key)
    // base light band [envFloor..1], brightened by the shadow-map term as before
    let shade = envFloor + (1.0 - envFloor)*(0.5 + 0.5*ndl*hardShadow);
    c = clamp(alb, envFloor, 1.0) * shade;
    c = c + rim*0.10;
    c = clamp(c, envFloor, 1.0);

    // BLOWN HIGHLIGHTS: where the key hits a surface near head-on, clip to pure
    // paper white (no line) — the white counterpart to the black pools.
    let blown = smoothstep(${ART.BLOWN_NDL.toFixed(3)}, 1.0, keyTerm);
    c = mix(c, ${ART.PAPER_GUARD.toFixed(3)}, blown);

    // AUTHORED BLACK POOLS: keep the lit env on CLEAN PAPER WHITE (no muddy gray).
    // A surface that the raking key CANNOT reach (ray blocked) is flagged as an
    // authored black pool via the alpha mask; the post pass commits the dilated mask
    // to SOLID BLACK as a connected mass. This keeps the frame BIMODAL (white paper
    // vs black pool) instead of a CAD-gray wash. We DON'T dip luminance here (that
    // made grays); the mask does the work downstream.
    let inShadow = smoothstep(0.30, 0.65, 1.0 - keyLit);   // 1 where the key is blocked (crisp edge)
    // The dramatic long shadows the design loves live on the FLOOR (the cast
    // shadows raking back toward the camera from the far source). We pool strongly
    // on up-facing surfaces (the floor) and let the WALLS stay paper-white with
    // contour, so the frame stays BIMODAL (bright paper + bold floor shadows)
    // instead of crushing whole walls to muddy black. upFace ~ 1 on the floor.
    let upFace = smoothstep(0.55, 0.95, N.y);
    // keep the IMMEDIATE spawn area (very near camera / low z) navigable white, but
    // let a cast shadow pool as soon as it is genuinely occluded past the first
    // cover. No "far = black" depth bias anymore (the area by the source is BRIGHT).
    let nearGate = smoothstep(3.0, 9.0, i.wpos.z);
    let poolAmt = inShadow * upFace * nearGate;
    // gently bias luminance toward the floor so the masked area already reads dark
    // (so the sobel seams inside the pool don't fight it), but let the MASK commit it.
    c = mix(c, ${ART.POOL_FLOOR.toFixed(3)}, poolAmt * ${ART.SHADOW_DARK.toFixed(3)});
    // export the authored-black-pool strength (for post dilation -> solid masses).
    allowBlack = poolAmt;
  }

  // THE VISIBLE SOURCE: the key fixture blows out to pure paper-white so the eye
  // reads it as the emitter the shadows obey. Overrides all shading above.
  if(isEmitter > 0.5){ c = 1.0; }

  c = clamp(c, ${ART.INK_GUARD.toFixed(3)}, ${ART.PAPER_GUARD.toFixed(3)});
  // ALPHA channel is the privileged-black mask: positive => figure (post inks it
  // solid). We ENCODE the authored-shadow-pool strength as a SMALL NEGATIVE-free
  // sub-range: figure=1.0; env pool strength lives in (0 .. 0.49] so post can tell
  // "this env pixel is an authored black pool" (dilate it) from a plain figure.
  var maskOut = isFigure;                       // 1.0 for the figure
  if(isFigure < 0.5){
    maskOut = allowBlack * 0.49;                // env pools: [0 .. 0.49]
  }
  return vec4<f32>(c,c,c, maskOut);
}
`;
