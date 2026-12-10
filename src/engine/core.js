// Terrain-gain engine (pure functions, no DOM): runs in the Web Worker, on the main
// thread (point detail) and in Node (regression tests).
// Ported verbatim from the legacy "core" script; only `export` was added.
// Grid object G: {W,H,elev:Float32Array,sea:Uint8Array,dsea:Float32Array,mx,my}
// where mx/my are the ground size of a cell in metres (east-west / north-south).
// Outside the grid the ray sees open sea at 0 m (see docs/edge-audit.md).

export const D2R=Math.PI/180, RE43=6371000*4/3;
export const STEPS=(()=>{const a=[];let d=0;for(const [e,s] of [[1000,20],[4000,50],[12000,150],[25000,400]]){while(d+s<=e+1e-6){d+=s;a.push(d);}}return Float32Array.from(a);})();
export const NS=STEPS.length;
export function getProf(G,ix,iy,az,Hh,Ss){
 const sa=Math.sin(az*D2R)/G.mx, ca=-Math.cos(az*D2R)/G.my, W=G.W, Hn=G.H, E=G.elev, S=G.sea;
 for(let k=0;k<NS;k++){const d=STEPS[k];const x=Math.round(ix+sa*d),y=Math.round(iy+ca*d);let h=0,s=1;
  if(x>=0&&y>=0&&x<W&&y<Hn){const i=y*W+x;s=S[i];h=s?0:E[i];}
  Hh[k]=h-d*d/(2*RE43);Ss[k]=s;}
}
export function horizonDeg(Hh,A){let m=-1e9;for(let k=0;k<NS;k++){const a=(Hh[k]-A)/STEPS[k];if(a>m)m=a;}return Math.atan(m)/D2R;}
export function fresnel(pol,psi,er,sig,lam){
 const s=Math.sin(psi*D2R),c=Math.cos(psi*D2R),ei=-60*sig*lam;
 const zr=er-c*c,zi=ei,m=Math.hypot(zr,zi);const sr=Math.sqrt((m+zr)/2),si=(zi<0?-1:1)*Math.sqrt(Math.max(0,(m-zr)/2));
 let nr,ni,dr,di;
 if(pol==='H'){nr=s-sr;ni=-si;dr=s+sr;di=si;}else{nr=er*s-sr;ni=ei*s-si;dr=er*s+sr;di=ei*s+si;}
 const dd=dr*dr+di*di;return [(nr*dr+ni*di)/dd,(ni*dr-nr*di)/dd];
}
export function elemGain(t,pol){return pol==='H'?2.15:2.15+20*Math.log10(Math.max(1e-3,Math.cos(Math.PI/2*Math.sin(t))/Math.cos(t)));}
export function afDb(gr,gi,w,He,t,lam){const dl=4*Math.PI*He*Math.sin(t)/lam,c=Math.cos(dl),s=Math.sin(dl);const re=1+w*(gr*c+gi*s),im=w*(gi*c-gr*s);return 20*Math.log10(Math.max(1e-3,Math.hypot(re,im)));}
export function radialLoss(ds,lam){const r=Math.max(0,ds-10)/lam;if(r<0.25)return 0.3;if(r<1)return 0.3+(r-0.25)/0.75*1.7;return 2.0;}
export const LAND_AVG={er:13,sg:0.005};
export function refGain(th,f,pol,h,land=LAND_AVG){const lam=300/f,t=th*D2R;const He=Math.max(0.3,h)+(pol==='V'?lam*0.125:0);const g=fresnel(pol,th,land.er,land.sg,lam);return elemGain(t,pol)+afDb(g[0],g[1],0.7,He,t,lam)-(pol==='V'?2.0:0);}
export function siteGain(Hh,Ss,A,th,f,pol,hz,ds,land=LAND_AVG){
 const lam=300/f,t=th*D2R,tn=Math.tan(t);
 let hit=-1;for(let k=0;k<NS;k++){if(A-STEPS[k]*tn<=Hh[k]){hit=k;break;}}
 let He,sea,sl=0;
 if(hit<0){He=A;sea=1;}else{He=Math.max(0.3,A-Hh[hit]);sea=Ss[hit];
  if(!sea){const k0=Math.max(0,hit-1),k1=Math.min(NS-1,hit+1);sl=Math.atan((Hh[k1]-Hh[k0])/(STEPS[k1]-STEPS[k0]))/D2R;}}
 if(pol==='V')He+=lam*0.125;
 const psi=Math.min(89,Math.max(0.3,th+sl));
 const g=sea?fresnel(pol,psi,80,5,lam):fresnel(pol,psi,land.er,land.sg,lam);
 const w=(sea?0.95:0.7)/(1+Math.pow(2*sl/(th+3),2));
 let G=elemGain(t,pol)+afDb(g[0],g[1],w,He,t,lam);
 if(th<hz)G-=Math.min(30,6+10*(hz-th));
 if(pol==='V')G-=radialLoss(ds,lam);
 return G;
}
export function cellAdv(G,ix,iy,job,Hh,Ss){
 const i=iy*G.W+ix,h0=G.sea[i]?0:G.elev[i],A=h0+(job.pol==='H'?job.hant:job.base),ds=G.dsea[i];
 let tot=0;
 for(const g of job.groups){let s=0,ws=0;
  for(const a of g.az){getProf(G,ix,iy,a.az,Hh,Ss);const hz=horizonDeg(Hh,A);
   for(let j=0;j<g.angles.length;j++){let d=siteGain(Hh,Ss,A,g.angles[j],job.f,job.pol,hz,ds,job.land)-g.ref[j];if(d<-20)d=-20;if(d>12)d=12;s+=d*a.w;ws+=a.w;}}
  tot+=s/ws;}
 return tot/job.groups.length;
}
