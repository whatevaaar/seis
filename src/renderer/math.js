/* ---------------------------------------------------------------------------
   tiny math (all scratch-allocated ONCE; reused every frame — no GC churn)
   ------------------------------------------------------------------------ */
export const V3=(x=0,y=0,z=0)=>new Float32Array([x,y,z]);
export function vcross(o,a,b){const ax=a[0],ay=a[1],az=a[2],bx=b[0],by=b[1],bz=b[2];
  o[0]=ay*bz-az*by;o[1]=az*bx-ax*bz;o[2]=ax*by-ay*bx;return o;}
export function vnorm(o,a){let l=Math.hypot(a[0],a[1],a[2]);if(l<1e-8)l=1;const i=1/l;
  o[0]=a[0]*i;o[1]=a[1]*i;o[2]=a[2]*i;return o;}
export function vsub(o,a,b){o[0]=a[0]-b[0];o[1]=a[1]-b[1];o[2]=a[2]-b[2];return o;}
export function m4id(m){m.fill(0);m[0]=m[5]=m[10]=m[15]=1;return m;}
// COLUMN-MAJOR multiply: o = a*b, with a,b,o all stored column-major (WGSL layout).
// o[col*4+row] = sum_k a[k*4+row]*b[col*4+k].  (The previous version did a row-major
// product on column-major data, which silently computed b*a — i.e. view*proj instead
// of proj*view — collapsing every clip coordinate and producing an all-black frame.)
export function m4mul(o,a,b){
  for(let col=0;col<4;col++)for(let row=0;row<4;row++){let s=0;
    for(let k=0;k<4;k++)s+=a[k*4+row]*b[col*4+k];o[col*4+row]=s;}return o;}
export function m4persp(o,fov,asp,n,f){m4id(o);const t=1/Math.tan(fov/2);
  o[0]=t/asp;o[5]=t;o[10]=f/(n-f);o[11]=-1;o[14]=(n*f)/(n-f);o[15]=0;return o;}
export function m4ortho(o,l,r,b,t,n,f){m4id(o);
  o[0]=2/(r-l);o[5]=2/(t-b);o[10]=1/(n-f);
  o[12]=-(r+l)/(r-l);o[13]=-(t+b)/(t-b);o[14]=n/(n-f);return o;}
export function m4look(o,eye,ctr,up){
  const z=_z,x=_x,y=_y;vsub(z,eye,ctr);vnorm(z,z);
  vcross(x,up,z);vnorm(x,x);vcross(y,z,x);
  m4id(o);
  o[0]=x[0];o[4]=x[1];o[8]=x[2];
  o[1]=y[0];o[5]=y[1];o[9]=y[2];
  o[2]=z[0];o[6]=z[1];o[10]=z[2];
  o[12]=-(x[0]*eye[0]+x[1]*eye[1]+x[2]*eye[2]);
  o[13]=-(y[0]*eye[0]+y[1]*eye[1]+y[2]*eye[2]);
  o[14]=-(z[0]*eye[0]+z[1]*eye[1]+z[2]*eye[2]);
  return o;}
const _z=V3(),_x=V3(),_y=V3();
