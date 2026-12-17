// EL TRAJE OUTLINE SHELL — an inverted-hull white silhouette drawn just BEFORE the
// figure body (front-face culled, pushed out along normals). It guarantees a clean
// PAPER-WHITE outline around the whole figure that survives the ink post pass, so
// the enemy NEVER merges into black cover/shadow. This is the privileged-readability
// term for the gameplay-critical figure: its outline does NOT depend on background.
import { ART } from "../src/config/constants.js";
export const trajeOutlineWGSL=`
struct Scene{
  viewProj: mat4x4<f32>, lightVP: mat4x4<f32>,
  lightDir: vec4<f32>, camPos: vec4<f32>, params: vec4<f32>,  // params.z=push, params.w=exposure
};
@group(0) @binding(0) var<uniform> S: Scene;
@vertex
fn vs(@location(0) p: vec3<f32>, @location(1) n: vec3<f32>, @location(2) m:f32)->@builtin(position) vec4<f32>{
  let pp = p + n*S.params.z;
  return S.viewProj * vec4<f32>(pp,1.0);
}
@fragment
fn fs()->@location(0) vec4<f32>{
  // SHADOW=STEALTH: El Traje's silhouette outline DIMS when he's in shadow (harder
  // to pre-spot) — but the brightness is floored WELL ABOVE the ink threshold
  // (INK_THRESHOLD=${ART.INK_THRESHOLD.toFixed(2)}), so it ALWAYS survives the post
  // pass as paper-white. The enemy is NEVER lost: this is the ironclad rule, so the
  // floor (${(0.80).toFixed(2)}) is non-negotiable and > threshold by a clear margin.
  let exp = clamp(S.params.w, 0.0, 1.0);
  let b = mix(0.80, 0.99, exp);            // in shadow 0.80, in light 0.99 (both > 0.50)
  return vec4<f32>(b,b,b,1.0);
}
`;
