// Viewmodel is rendered after world post, in its own depth pass. The strongest
// nearby source and its unoccluded reach are sampled from the same CPU light rig
// as player exposure and transformed to camera space.
export const gunWGSL=`
struct Gun{
  mvp:mat4x4<f32>,model:mat4x4<f32>,lightDir:vec4<f32>,params:vec4<f32>
};
@group(0) @binding(0) var<uniform> G:Gun;
struct VsOut{
 @builtin(position) pos:vec4<f32>,@location(0) nrm:vec3<f32>,
 @location(1) mat:f32,@location(2) wp:vec3<f32>
};
@vertex fn vs(@location(0) p:vec3<f32>,@location(1) n:vec3<f32>,@location(2) m:f32)->VsOut{
  var o:VsOut;o.pos=G.mvp*vec4<f32>(p,1.0);
  o.nrm=(G.model*vec4<f32>(n,0.0)).xyz;o.mat=m;o.wp=p;return o;
}
@fragment fn fs(i:VsOut)->@location(0) vec4<f32>{
  let N=normalize(i.nrm);let L=normalize(G.lightDir.xyz);
  let V=vec3<f32>(0.0,0.0,1.0);
  let reach=clamp(G.lightDir.w,0.0,1.0);let m=i.mat;
  if(m>15.5 && m<16.5){return vec4<f32>(.95,.95,.95,1.0);}
  let diffuse=max(dot(N,L),0.0);
  let halfDir=L+V;let H=halfDir/max(length(halfDir),.001);
  let spec=pow(max(dot(N,H),0.0),18.0);
  let flash=G.params.w*.38;
  let rim=pow(1.0-max(dot(N,V),0.0),5.0);
  var alb=.22;var gloss=.52;var c=.025;
  if(m>10.5 && m<11.5){alb=.17;gloss=.58;}
  else if(m>11.5 && m<12.5){alb=.64;gloss=.27;}
  else if(m>12.5 && m<13.5){alb=.022;gloss=.015;}
  else if(m>13.5 && m<14.5){alb=.12;gloss=.06;}
  else if(m>14.5 && m<15.5){alb=.32;gloss=.8;}
  else if(m>16.5 && m<17.5){alb=.57;gloss=.10;}
  else if(m>17.5 && m<18.5){alb=.115;gloss=.025;}
  else if(m>18.5){alb=.73;gloss=.07;}
  c=c+alb*(.20+reach*(1.35*diffuse+.20)+flash)+spec*gloss*reach;
  // Only a small lit glint, not an emissive outline around the entire asset.
  c=c+.10*rim*reach;
  let bands=.028+.10*smoothstep(.05,.12,c)+.22*smoothstep(.17,.27,c)
    +.29*smoothstep(.38,.52,c)+.29*smoothstep(.68,.83,c);
  c=clamp(mix(c,bands,.38),.025,.96);
  return vec4<f32>(vec3<f32>(c),1.0);
}
`;
