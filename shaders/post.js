import { ART } from "../src/config/constants.js";

// ---------------------------------------------------------------------------
// POST-PROCESS — the graphic-novel ink pass. Reads the offscreen scene color,
// outputs to the swapchain. Hard luminance threshold (white paper vs black ink)
// with a narrow HALFTONE-dithered transition band around the threshold, plus a
// low-amplitude print grain. CRITICAL: blood red is detected by chroma and routed
// AROUND the threshold so it stays red and pops on the white paper.
// Fullscreen triangle (no vertex buffer). Deterministic: grain is driven by a
// frame counter uniform + a uv hash (no Math.random / Date in the shader).
// ---------------------------------------------------------------------------
export const postWGSL=`
struct Post{
  params: vec4<f32>,   // x=frame, y=invW, z=invH, w=time
};
@group(0) @binding(0) var<uniform> P: Post;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var srcSmp: sampler;

struct VsOut{ @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex
fn vs(@builtin(vertex_index) vi:u32)->VsOut{
  // fullscreen triangle
  var p = array<vec2<f32>,3>(
    vec2<f32>(-1.0,-3.0), vec2<f32>(-1.0, 1.0), vec2<f32>( 3.0, 1.0));
  var o:VsOut;
  let xy = p[vi];
  o.pos = vec4<f32>(xy,0.0,1.0);
  o.uv = vec2<f32>(xy.x*0.5+0.5, 0.5 - xy.y*0.5);
  return o;
}

fn hash21(p:vec2<f32>)->f32{
  return fract(sin(dot(p,vec2<f32>(127.1,311.7)))*43758.5453);
}

// tunable art constants (baked from JS so one knob lives in one place)
const INK_T    : f32 = ${ART.INK_THRESHOLD.toFixed(4)};
const INK_BAND : f32 = ${ART.INK_BAND_WIDTH.toFixed(4)};
const HALF_SCL : f32 = ${ART.HALFTONE_SCALE.toFixed(2)};
const GRAIN_A  : f32 = ${ART.GRAIN_AMOUNT.toFixed(4)};
const CHROMA_G : f32 = ${ART.CHROMA_GATE.toFixed(4)};
const BLOOD_FL : f32 = ${ART.BLOOD_FLOOR.toFixed(4)};
const INK_GUARD: f32 = ${ART.INK_GUARD.toFixed(4)};
const PAPER_G  : f32 = ${ART.PAPER_GUARD.toFixed(4)};
const EDGE_STR : f32 = ${ART.EDGE_STRENGTH.toFixed(4)};
const EDGE_TH  : f32 = ${ART.EDGE_THRESH.toFixed(4)};
const EDGE_SFT : f32 = ${ART.EDGE_SOFT.toFixed(4)};
const POOL_DIL : f32 = ${ART.POOL_DILATE.toFixed(2)};
const SHAFT_I  : f32 = ${ART.SHAFT_INTENSITY.toFixed(4)};
const SHAFT_W  : f32 = ${ART.SHAFT_WIDTH.toFixed(4)};
const POOL_FL  : f32 = ${ART.POOL_FLOOR.toFixed(4)};

// read just the alpha mask (privileged-black channel) at a uv.
fn maskAt(uv:vec2<f32>)->f32{ return textureSample(srcTex, srcSmp, uv).a; }
// env authored-black-pool strength at a uv (figure pixels excluded).
fn poolSample(uv:vec2<f32>)->f32{
  let a = textureSample(srcTex, srcSmp, uv).a;
  return select(a / 0.49, 0.0, a >= 0.5);
}

fn lumAt(uv:vec2<f32>)->f32{
  let c = textureSample(srcTex, srcSmp, uv).rgb;
  return dot(c, vec3<f32>(0.299,0.587,0.114));
}

@fragment
fn fs(i:VsOut)->@location(0) vec4<f32>{
  let res = vec2<f32>(1.0/P.params.y, 1.0/P.params.z);
  let texel = vec2<f32>(P.params.y, P.params.z);   // 1/res, i.e. one-pixel uv step
  let srcFull = textureSample(srcTex, srcSmp, i.uv);
  let src = srcFull.rgb;
  // PRIVILEGED-BLACK MASK: alpha written by the world shader. 1.0 => El Traje /
  // figure (post may ink it SOLID BLACK); 0.0 => environment (post biases to
  // white paper, black only on sobel contour). We also sample the figure mask
  // in a tiny neighborhood so the figure's inked silhouette is never eroded by
  // the env-whitening at its border.
  // The alpha mask now encodes TWO signals (see world.js):
  //   a >= 0.5  => FIGURE (privileged solid black, post inks it as before).
  //   0 < a < 0.5 => ENVIRONMENT AUTHORED BLACK POOL (strength = a/0.49), which
  //                  lets this env pixel dip below the paper floor into the ink band.
  let aC = srcFull.a;
  // --- FIGURE mask: 1px dilation so the inked silhouette is never eroded ---
  var figMask = select(0.0, 1.0, aC >= 0.5);
  figMask = max(figMask, select(0.0,1.0, maskAt(i.uv+vec2<f32>( texel.x,0.0))>=0.5));
  figMask = max(figMask, select(0.0,1.0, maskAt(i.uv+vec2<f32>(-texel.x,0.0))>=0.5));
  figMask = max(figMask, select(0.0,1.0, maskAt(i.uv+vec2<f32>(0.0, texel.y))>=0.5));
  figMask = max(figMask, select(0.0,1.0, maskAt(i.uv+vec2<f32>(0.0,-texel.y))>=0.5));

  // --- SHADOW-POOL mask: DILATE by POOL_DIL px (a cross of taps) so the authored
  //     black forms LARGE CONNECTED MASSES, never high-frequency speckle. We only
  //     count env pools (a<0.5); figure pixels (a>=0.5) are excluded from pooling. ---
  let dstep = texel * POOL_DIL;
  var pool = poolSample(i.uv);
  pool = max(pool, poolSample(i.uv+vec2<f32>( dstep.x, 0.0)));
  pool = max(pool, poolSample(i.uv+vec2<f32>(-dstep.x, 0.0)));
  pool = max(pool, poolSample(i.uv+vec2<f32>(0.0,  dstep.y)));
  pool = max(pool, poolSample(i.uv+vec2<f32>(0.0, -dstep.y)));
  pool = max(pool, poolSample(i.uv+vec2<f32>( dstep.x*0.7,  dstep.y*0.7)));
  pool = max(pool, poolSample(i.uv+vec2<f32>(-dstep.x*0.7,  dstep.y*0.7)));
  pool = max(pool, poolSample(i.uv+vec2<f32>( dstep.x*0.7, -dstep.y*0.7)));
  pool = max(pool, poolSample(i.uv+vec2<f32>(-dstep.x*0.7, -dstep.y*0.7)));

  // ---- BLOOD DETECTION: red chroma routes AROUND the black/white threshold ----
  // chroma = how much the red channel exceeds the brighter of green/blue.
  let chroma = src.r - max(src.g, src.b);
  let isBlood = smoothstep(CHROMA_G, CHROMA_G*2.0, chroma);  // 0 = ink/paper, 1 = blood

  // ---- SMOOTHED luminance feeding the hard threshold ----
  // A small 3x3-ish tap average tames the aliasing/high-frequency noise that a hard
  // threshold would otherwise shatter into zebra streaks. Flat planes stay flat.
  let o = texel;
  var lum = lumAt(i.uv) * 4.0;
  lum += lumAt(i.uv+vec2<f32>( o.x,0.0))*2.0 + lumAt(i.uv+vec2<f32>(-o.x,0.0))*2.0;
  lum += lumAt(i.uv+vec2<f32>(0.0, o.y))*2.0 + lumAt(i.uv+vec2<f32>(0.0,-o.y))*2.0;
  lum += lumAt(i.uv+vec2<f32>( o.x, o.y)) + lumAt(i.uv+vec2<f32>(-o.x, o.y));
  lum += lumAt(i.uv+vec2<f32>( o.x,-o.y)) + lumAt(i.uv+vec2<f32>(-o.x,-o.y));
  lum = lum / 16.0;

  // ---- HALFTONE dot field in screen space (print dots) ----
  let px = i.uv * res;
  let ca = 0.70710678; let sa = 0.70710678;
  let rp = vec2<f32>(px.x*ca - px.y*sa, px.x*sa + px.y*ca);
  let dotuv = fract(rp / (res.y / HALF_SCL)) - 0.5;
  let dotd = length(dotuv);

  // ---- hard threshold with a NARROW halftone-dithered transition band ----
  // Outside the band: flat solid white paper or flat solid black ink (the dominant
  // read). Only genuine mid-luminance gradients inside ±INK_BAND get stippled.
  let lo = INK_T - INK_BAND;
  let hi = INK_T + INK_BAND;
  let tnorm = clamp((lum - lo) / max(hi - lo, 1e-4), 0.0, 1.0);
  let dotR = sqrt(clamp(tnorm,0.0,1.0)) * 0.5;
  let inkDot = step(dotd, dotR);
  var ink = 1.0;
  if(lum >= hi){ ink = 0.0; }
  else if(lum <= lo){ ink = 1.0; }
  else { ink = 1.0 - inkDot; }
  // FIGURE register: the privileged solid-black ink mass. We do NOT dither the
  // figure (the halftone band speckles the coat); a clean hard split so El Traje
  // reads as ONE bold solid-black silhouette. Its bright white rim/shell (lum high)
  // stays paper white; its coat/hat (lum low) crushes fully solid.
  var bwFig = smoothstep(INK_T-0.03, INK_T+0.03, lum);

  // ENVIRONMENT register: paper-white dominant. The env luminance already lives in
  // a LIGHT band (world shader ENV_FLOOR), so it never crosses the ink threshold —
  // here we simply pin it to white paper. Form is drawn ENTIRELY by the sobel
  // contour pass below. (A very dark env pixel, e.g. deep focal shadow, may still
  // dip via the same threshold for a sparse accent.)
  var bwEnv = smoothstep(0.30, 0.52, lum);   // light-gray env -> paper white; only genuinely dark dips
  // AUTHORED BLACK POOLS: where the dilated shadow-pool mask says so, drive the env
  // toward solid ink — as a LARGE CONNECTED MASS (dilation already killed speckle).
  // This is the deliberate focal darkness at depth / behind cover. The figure is
  // excluded from the pool mask, so pool-black never originates from the figure.
  bwEnv = min(bwEnv, 1.0 - smoothstep(0.30, 0.6, pool));

  // choose register by the privileged-black mask
  var bw = mix(bwEnv, bwFig, figMask);

  // ---- INK CONTOUR (sobel on smoothed luminance) ----
  // Clean solid-black outlines at luminance discontinuities (wall edges, cover, the
  // figure). On the now-white environment THIS is what draws the alley: wall/floor
  // seams, pillar corners, cover edges, beams. The single technique carries legibility.
  let s = texel * 1.25;
  let l00=lumAt(i.uv+vec2<f32>(-s.x,-s.y)); let l10=lumAt(i.uv+vec2<f32>(0.0,-s.y)); let l20=lumAt(i.uv+vec2<f32>(s.x,-s.y));
  let l01=lumAt(i.uv+vec2<f32>(-s.x, 0.0));                                          let l21=lumAt(i.uv+vec2<f32>(s.x, 0.0));
  let l02=lumAt(i.uv+vec2<f32>(-s.x, s.y)); let l12=lumAt(i.uv+vec2<f32>(0.0, s.y)); let l22=lumAt(i.uv+vec2<f32>(s.x, s.y));
  let gx = (l20+2.0*l21+l22) - (l00+2.0*l01+l02);
  let gy = (l02+2.0*l12+l22) - (l00+2.0*l10+l20);
  let edge = sqrt(gx*gx + gy*gy);
  let contour = smoothstep(EDGE_TH, EDGE_TH+EDGE_SFT, edge) * EDGE_STR;
  bw = mix(bw, 0.0, contour);   // paint solid black ink on strong edges

  // ---- print grain (very low amplitude, deterministic) ----
  let gseed = i.uv * res + vec2<f32>(P.params.x*1.7, P.params.x*2.3);
  let grain = (hash21(floor(gseed)) - 0.5) * GRAIN_A;
  bw = clamp(bw + grain, 0.0, 1.0);

  bw = clamp(bw, INK_GUARD, PAPER_G);

  // ---- WHITE LIGHT-SHAFT: a radial glow emanating from the MOTIVATED KEY SOURCE.
  //      The visible fixture sits down-alley at the vanishing point (roughly screen
  //      center), so the shaft now RADIATES from that point instead of a detached
  //      upper-left diagonal — reinforcing the causality "the light is THERE". It is
  //      ADDITIVE and only lifts non-ink pixels, so it reads as glare blooming off
  //      the source without washing the ink lines, pools or figure. ----
  // The source projects near screen center (centered far-end fixture). Glare falls
  // off radially from it; strongest at the source, fading outward.
  let src2 = vec2<f32>(0.5, 0.46);                    // on-screen position of the key fixture
  let dShaft = distance(i.uv, src2);
  let band = 1.0 - smoothstep(0.0, SHAFT_W*2.2, dShaft);
  let shaft = band * SHAFT_I;
  // only lift pixels that are already paper-ish (don't wash ink lines / pools / figure)
  bw = clamp(bw + shaft * smoothstep(0.45, 0.9, bw) * (1.0 - figMask), 0.0, 1.0);

  // ---- compose: paper/ink in grayscale, then re-inject BLOOD RED on top ----
  var outc = vec3<f32>(bw, bw, bw);
  let bloodCol = vec3<f32>(max(src.r, BLOOD_FL), src.g*0.12, src.b*0.10);
  outc = mix(outc, bloodCol, isBlood);
  return vec4<f32>(outc, 1.0);
}
`;
