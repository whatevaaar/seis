// First-person gun: drawn as a separate pass with its own small view (overlay).
// Vertex: pos(3) normal(3) matId(1). matId: 10 steel, 11 cylinder, 12 chamber-loaded, 13 chamber-empty, 14 grip
export const gunWGSL=`
struct Gun{
  mvp: mat4x4<f32>,
  model: mat4x4<f32>,
  lightDir: vec4<f32>,
  params: vec4<f32>,   // x=time, y=outline(1=white shell / 0=body), z=outlinePush
};
@group(0) @binding(0) var<uniform> G: Gun;
struct VsOut{ @builtin(position) pos: vec4<f32>, @location(0) nrm: vec3<f32>, @location(1) mat:f32, @location(2) wp:vec3<f32> };
@vertex
fn vs(@location(0) p: vec3<f32>, @location(1) n: vec3<f32>, @location(2) m:f32)->VsOut{
  var o:VsOut;
  // OUTLINE pass: push each vertex OUT along its normal (inverted-hull), so the
  // back-face shell pokes out past the body as a clean white border on every side.
  let pp = p + n*(G.params.y*G.params.z);
  o.pos = G.mvp*vec4<f32>(pp,1.0);
  o.nrm = (G.model*vec4<f32>(n,0.0)).xyz;
  o.mat = m; o.wp=p;
  return o;
}
@fragment
fn fs(i:VsOut)->@location(0) vec4<f32>{
  let N=normalize(i.nrm);
  let L=normalize(-G.lightDir.xyz);
  let ndl=max(dot(N,L),0.0);
  // The revolver is the player's ANCHOR: it must ALWAYS read against BOTH white
  // paper and black ink. We render it as a BOLD BLACK-INK body (so it crushes to
  // solid ink under the post threshold) wrapped in a guaranteed CLEAN WHITE RIM
  // (view-grazing outline) that is driven to near-paper-white independent of the
  // key light — so the silhouette never merges into black cover/shadow. Chamber
  // faces stay bright (loaded) / black (empty) as the readable load count.
  // OUTLINE shell pass (params.y==1): the inverted hull — always pure paper white.
  if(G.params.y > 0.5){
    return vec4<f32>(0.99,0.99,0.99,1.0);
  }
  let m=i.mat;
  // BODY pass, drawn directly on the inked swapchain over the white shell. This IS
  // the final look (no threshold downstream). Bold black-ink body so the revolver
  // reads as a solid Sin-City mass sitting inside its clean white outline, against
  // BOTH white paper and black ink / cover. Chamber faces = readable load count.
  let V=vec3<f32>(0.0,0.0,1.0);
  let rim=pow(1.0-max(dot(N,V),0.0), 1.6);
  let whiteRim=smoothstep(0.35,0.70,rim);   // extra interior edge definition
  if(m>11.5 && m<12.5){                       // loaded chamber -> bright paper dot
    return vec4<f32>(0.98,0.98,0.98,1.0);
  }
  if(m>12.5 && m<13.5){                        // empty chamber -> solid ink hole
    return vec4<f32>(0.03,0.03,0.03,1.0);
  }
  // black ink body with a faint lit top-plane so big planes read as bold masses.
  var body = 0.06 + ndl*0.10;
  var c = mix(body, 0.95, whiteRim);
  c = clamp(c,0.0,1.0);
  return vec4<f32>(c,c,c,1.0);
}
`;
