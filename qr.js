'use strict';
(()=>{
const EC_L=[null,
 [7,1,19,0,0],[10,1,34,0,0],[15,1,55,0,0],[20,1,80,0,0],[26,1,108,0,0],
 [18,2,68,0,0],[20,2,78,0,0],[24,2,97,0,0],[30,2,116,0,0],[18,2,68,2,69],
 [20,4,81,0,0],[24,2,92,2,93],[26,4,107,0,0],[30,3,115,1,116],[22,5,87,1,88],
 [24,5,98,1,99],[28,1,107,5,108],[30,5,120,1,121],[28,3,113,4,114],[28,3,107,5,108]
];
const ALIGN=[
 [],[],[6,18],[6,22],[6,26],[6,30],[6,34],
 [6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],
 [6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90]
];
const EXP=new Uint8Array(512),LOG=new Uint8Array(256);
for(let i=0,x=1;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&256)x^=0x11d}
for(let i=255;i<512;i++)EXP[i]=EXP[i-255];
const mul=(a,b)=>a&&b?EXP[LOG[a]+LOG[b]]:0;
function rsEc(data,len){
 let g=[1];
 for(let i=0;i<len;i++){
  const n=new Array(g.length+1).fill(0);
  for(let j=0;j<g.length;j++){n[j]^=g[j];n[j+1]^=mul(g[j],EXP[i])}
  g=n;
 }
 const r=[...data,...new Array(len).fill(0)];
 for(let i=0;i<data.length;i++){
  const c=r[i];
  if(c)for(let j=1;j<g.length;j++)r[i+j]^=mul(g[j],c);
 }
 return r.slice(data.length);
}
function bchFmt(m){
 const data=(1<<3)|m;let d=data<<10;
 for(let i=4;i>=0;i--)if(d&(1<<(i+10)))d^=0x537<<i;
 return((data<<10)|d)^0x5412;
}
function bchVer(v){
 let d=v<<12;
 for(let i=5;i>=0;i--)if(d&(1<<(i+12)))d^=0x1f25<<i;
 return(v<<12)|d;
}
function penalty(g,n){
 let p=0;
 for(let r=0;r<n;r++){
  let run=1;
  for(let c=1;c<n;c++){if(g[r][c]===g[r][c-1]){run++;if(run===5)p+=3;else if(run>5)p++}else run=1}
 }
 for(let c=0;c<n;c++){
  let run=1;
  for(let r=1;r<n;r++){if(g[r][c]===g[r-1][c]){run++;if(run===5)p+=3;else if(run>5)p++}else run=1}
 }
 for(let r=0;r<n-1;r++)for(let c=0;c<n-1;c++){
  const s=g[r][c]+g[r][c+1]+g[r+1][c]+g[r+1][c+1];
  if(s===0||s===4)p+=3;
 }
 const p1='10111010000',p2='00001011101';
 for(let r=0;r<n;r++){
  const s=g[r].join('');
  for(let c=0;c<=n-11;c++){const k=s.slice(c,c+11);if(k===p1||k===p2)p+=40}
 }
 for(let c=0;c<n;c++){
  let s='';for(let r=0;r<n;r++)s+=g[r][c];
  for(let r=0;r<=n-11;r++){const k=s.slice(r,r+11);if(k===p1||k===p2)p+=40}
 }
 let dark=0;for(let r=0;r<n;r++)for(let c=0;c<n;c++)dark+=g[r][c];
 p+=Math.floor(Math.abs(dark*20-n*n*10)/(n*n))*10;
 return p;
}
const MASKS=[
 (r,c)=>(r+c)%2===0,(r,c)=>r%2===0,(r,c)=>c%3===0,(r,c)=>(r+c)%3===0,
 (r,c)=>((r>>1)+Math.floor(c/3))%2===0,(r,c)=>((r*c)%2+(r*c)%3)===0,
 (r,c)=>(((r*c)%2+(r*c)%3)%2)===0,(r,c)=>(((r+c)%2+(r*c)%3)%2)===0
];

window.makeQR=function(text){
 const raw=new TextEncoder().encode(text);
 let ver=0;
 for(let v=1;v<=20;v++){
  const[,b1,d1,b2,d2]=EC_L[v],tot=b1*d1+b2*d2,cc=v<10?8:16;
  if(raw.length<=Math.floor((tot*8-4-cc)/8)){ver=v;break}
 }
 if(!ver)return null;
 const[ecLen,b1,d1,b2,d2]=EC_L[ver],tot=b1*d1+b2*d2,cc=ver<10?8:16;
 const bits=[],push=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>i)&1)};
 push(4,4);push(raw.length,cc);
 for(const b of raw)push(b,8);
 push(0,Math.min(4,tot*8-bits.length));
 while(bits.length%8)bits.push(0);
 const cw=[];
 for(let i=0;i<bits.length;i+=8){let v=0;for(let j=0;j<8;j++)v=(v<<1)|bits[i+j];cw.push(v)}
 for(let pi=0;cw.length<tot;pi++)cw.push(pi&1?0x11:0xec);
 const blocks=[],ecs=[];let idx=0;
 for(let i=0;i<b1;i++){const b=cw.slice(idx,idx+d1);idx+=d1;blocks.push(b);ecs.push(rsEc(b,ecLen))}
 for(let i=0;i<b2;i++){const b=cw.slice(idx,idx+d2);idx+=d2;blocks.push(b);ecs.push(rsEc(b,ecLen))}
 const fcw=[];
 for(let i=0;i<Math.max(d1,d2);i++)for(const b of blocks)if(i<b.length)fcw.push(b[i]);
 for(let i=0;i<ecLen;i++)for(const e of ecs)fcw.push(e[i]);
 const size=ver*4+17,mat=Array.from({length:size},()=>new Uint8Array(size)),fn=Array.from({length:size},()=>new Uint8Array(size));
 const setFn=(r,c,v)=>{mat[r][c]=v?1:0;fn[r][c]=1};
 for(const[fr,fc]of[[0,0],[0,size-7],[size-7,0]])
  for(let dr=-1;dr<=7;dr++)for(let dc=-1;dc<=7;dc++){
   const r=fr+dr,c=fc+dc;
   if(r>=0&&r<size&&c>=0&&c<size){
    const inside=dr>=0&&dr<=6&&dc>=0&&dc<=6;
    setFn(r,c,inside&&(dr===0||dr===6||dc===0||dc===6||(dr>=2&&dr<=4&&dc>=2&&dc<=4)));
   }
  }
 for(let i=8;i<size-8;i++){setFn(6,i,i%2===0);setFn(i,6,i%2===0)}
 const pos=ALIGN[ver];
 for(let ri=0;ri<pos.length;ri++)for(let ci=0;ci<pos.length;ci++){
  if((ri===0&&ci===0)||(ri===0&&ci===pos.length-1)||(ri===pos.length-1&&ci===0))continue;
  for(let dr=-2;dr<=2;dr++)for(let dc=-2;dc<=2;dc++)setFn(pos[ri]+dr,pos[ci]+dc,Math.max(Math.abs(dr),Math.abs(dc))!==1);
 }
 setFn(size-8,8,1);
 for(let i=0;i<9;i++)if(i!==6){fn[8][i]=1;fn[i][8]=1}
 for(let i=0;i<8;i++){fn[8][size-1-i]=1;fn[size-1-i][8]=1}
 if(ver>=7){
  const vb=bchVer(ver);
  for(let i=0;i<18;i++){const bit=(vb>>i)&1,r=Math.floor(i/3),c=size-11+(i%3);setFn(r,c,bit);setFn(c,r,bit)}
 }
 const ab=[];for(const c of fcw)for(let i=7;i>=0;i--)ab.push((c>>i)&1);
 let bi=0,col=size-1,up=true;
 while(col>0){
  if(col===6)col--;
  for(let i=0;i<size;i++){
   const r=up?size-1-i:i;
   for(let dc=0;dc>=-1;dc--){const c=col+dc;if(!fn[r][c]){mat[r][c]=bi<ab.length?ab[bi]:0;bi++}}
  }
  up=!up;col-=2;
 }
 const c1=[[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
 const c2=[[size-1,8],[size-2,8],[size-3,8],[size-4,8],[size-5,8],[size-6,8],[size-7,8],[8,size-8],[8,size-7],[8,size-6],[8,size-5],[8,size-4],[8,size-3],[8,size-2],[8,size-1]];
 let best=null,bestP=1e9;
 for(let m=0;m<8;m++){
  const g=mat.map(r=>new Uint8Array(r)),mf=MASKS[m];
  for(let r=0;r<size;r++)for(let c=0;c<size;c++)if(!fn[r][c]&&mf(r,c))g[r][c]^=1;
  const fb=bchFmt(m);
  for(let i=0;i<15;i++){
   const bit=(fb>>i)&1,[r1,k1]=c1[14-i],[r2,k2]=c2[14-i];
   g[r1][k1]=bit;g[r2][k2]=bit;
  }
  const sc=penalty(g,size);
  if(sc<bestP){bestP=sc;best=g}
 }
 return{size,mat:best};
};
})();
