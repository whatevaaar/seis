// Shadow depth-only pass
export const shadowWGSL=`
struct S{ lightVP: mat4x4<f32> };
@group(0) @binding(0) var<uniform> U: S;
@vertex
fn vs(@location(0) p: vec3<f32>)->@builtin(position) vec4<f32>{
  return U.lightVP * vec4<f32>(p,1.0);
}
`;
