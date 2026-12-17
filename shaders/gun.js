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
  // View dir toward the camera in the gun's view-space (camera looks down -z, so the
  // eye is at +z). N is the model-space normal (gun model is already a view placement).
  let V=vec3<f32>(0.0,0.0,1.0);
  let graze=1.0-max(dot(N,V),0.0);
  // NARROW silhouette rim: only TRUE grazing edges (dot~0) go white, so flat top/side
  // faces stay BOLD BLACK INK instead of washing to white. This keeps the revolver a
  // solid Sin-City mass (the earlier bug: every perpendicular face read as silhouette).
  let whiteRim=smoothstep(0.86,0.985,graze);
  // WHITE RAKING HIGHLIGHT down the top of the barrel (instant metal + weight).
  if(m>14.5 && m<15.5){ return vec4<f32>(0.99,0.99,0.99,1.0); }
  // WHITE MUZZLE-FLASH STAR on fire (hard-edged white action mark).
  if(m>15.5){ return vec4<f32>(0.99,0.99,0.99,1.0); }
  if(m>11.5 && m<12.5){                       // LOADED chamber -> filled bright dot
    return vec4<f32>(0.97,0.97,0.97,1.0);
  }
  if(m>12.5 && m<13.5){                        // EMPTY chamber -> open ring (ink hole)
    // open chamber: a dark center => reads as an empty hole, so the drum doubles as
    // the in-world reload readout (loaded dot vs empty hole).
    return vec4<f32>(0.04,0.04,0.04,1.0);
  }
  // Bold black-ink body with a faint lit top-plane so big planes read as bold masses;
  // only the narrow silhouette rim lifts to white. The DRUM (cylinder) side facets get
  // a touch more lift so its ROUND shape reads as the hero detail.
  // the drum facets get only a whisper of lift at their grazing edges so the ROUND
  // shape still reads, while the mass stays bold black ink (no muddy mid-gray slab).
  let drumLift = select(0.0, 0.10, m>10.5 && m<11.5);
  var body = 0.05 + ndl*0.06 + drumLift*smoothstep(0.55,0.95,graze);
  var c = mix(body, 0.96, whiteRim);
  c = clamp(c,0.0,1.0);
  return vec4<f32>(c,c,c,1.0);
}
`;
