// EL TRAJE OUTLINE SHELL — an inverted-hull white silhouette drawn just BEFORE the
// figure body (front-face culled, pushed out along normals). It guarantees a clean
// PAPER-WHITE outline around the whole figure that survives the ink post pass, so
// the enemy NEVER merges into black cover/shadow. This is the privileged-readability
// term for the gameplay-critical figure: its outline does NOT depend on background.
export const trajeOutlineWGSL=`
struct Scene{
  viewProj: mat4x4<f32>, lightVP: mat4x4<f32>,
  lightDir: vec4<f32>, camPos: vec4<f32>, params: vec4<f32>,  // params.z = normal push
};
@group(0) @binding(0) var<uniform> S: Scene;
@vertex
fn vs(@location(0) p: vec3<f32>, @location(1) n: vec3<f32>, @location(2) m:f32)->@builtin(position) vec4<f32>{
  let pp = p + n*S.params.z;
  return S.viewProj * vec4<f32>(pp,1.0);
}
@fragment
fn fs()->@location(0) vec4<f32>{
  return vec4<f32>(0.99,0.99,0.99,1.0);   // pure paper white -> stays white after ink
}
`;
