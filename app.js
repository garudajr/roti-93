'use strict';
const KEY='roti93.vault',$=s=>document.querySelector(s),enc=new TextEncoder();
const rp=n=>'Rp'+Number(n).toLocaleString('id-ID');
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const b64=u=>{let s='';new Uint8Array(u).forEach(b=>s+=String.fromCharCode(b));return btoa(s)};
const un=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
let db,key,admin,cart={},tab='kasir',edit=null,chr=null,last=Date.now(),timer,busy=false,queue=Promise.resolve();
const toast=m=>{$('#toast').textContent=m;clearTimeout(timer);timer=setTimeout(()=>$('#toast').textContent='',4000)};
const vault=()=>JSON.parse(localStorage.getItem(KEY));
const put=v=>localStorage.setItem(KEY,JSON.stringify(v));
const fresh=()=>({shop:{name:'Roti 93',address:'',wa:'',logo:'',idle:5},must:true,seq:{},trx:[],
 products:[['Roti Cokelat',8000],['Roti Keju',9000],['Roti Sosis',10000],['Roti Tawar',15000]].map(([name,price],i)=>({id:'p'+i,name,price,cat:i<3?'Roti manis':'Roti tawar'}))});

async function derive(pin,salt){
 const m=await crypto.subtle.importKey('raw',enc.encode(pin),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},m,512);
 return{hash:b64(bits.slice(32)),key:await crypto.subtle.importKey('raw',bits.slice(0,32),'AES-GCM',false,['encrypt','decrypt'])};
}
async function seal(k,data){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 return{iv:b64(iv),data:b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,enc.encode(JSON.stringify(data))))};
}
function save(){return queue=queue.catch(()=>{}).then(async()=>{
 try{const s=await seal(key,db);put({...vault(),...s})}catch(e){toast('Gagal menyimpan. Penyimpanan mungkin penuh.');throw e}})}
async function newPin(pin){
 const salt=crypto.getRandomValues(new Uint8Array(16)),d=await derive(pin,salt),s=await seal(d.key,db);
 key=d.key;put({salt:b64(salt),hash:d.hash,fails:0,until:0,...s});
}

$('#login').onsubmit=async e=>{
 e.preventDefault();if(busy)return;busy=true;
 const msg=$('#msg'),pin=$('#pin').value;$('#pin').value='';
 try{
  if(!window.isSecureContext||!crypto.subtle)throw Error('Browser tidak mendukung enkripsi. Buka lewat HTTPS.');
  let v=vault();
  if(!v){if(pin!=='123456')throw Error('PIN salah. PIN awal: 123456');db=fresh();await newPin(pin);v=vault()}
  if(Date.now()<v.until)throw Error(`Tunggu ${Math.ceil((v.until-Date.now())/1000)} detik.`);
  const d=await derive(pin,un(v.salt));
  if(d.hash!==v.hash){v.fails++;if(v.fails>=5)v.until=Date.now()+30000*2**Math.min(v.fails-5,6);put(v);throw Error('PIN salah.')}
  db=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un(v.iv)},d.key,un(v.data))));
  key=d.key;v.fails=0;v.until=0;put(v);admin=$('#who').value;last=Date.now();msg.textContent='';
  $('#lock').hidden=true;$('#app').hidden=false;render();
 }catch(err){msg.textContent=err.message||'Data rusak dan tidak bisa dibuka.'}
 busy=false;
};
const lock=async()=>{$('#app').hidden=true;$('#app').textContent='';await queue.catch(()=>{});chr?.service.device.gatt.disconnect();location.reload()};
const idle=()=>{if(key&&Date.now()-last>db.shop.idle*60000)lock()};
['pointerdown','keydown','input'].forEach(n=>addEventListener(n,()=>{idle();last=Date.now()},true));
setInterval(idle,5000);document.addEventListener('visibilitychange',idle);

const items=()=>Object.entries(cart).map(([id,q])=>({...db.products.find(p=>p.id===id),q}));
const total=()=>items().reduce((a,i)=>a+i.price*i.q,0);
const btn=(a,t,id='',c='alt')=>`<button type="button" class="${c}" data-a="${a}" data-id="${esc(id)}">${t}</button>`;
const field=(n,l,v='',x='')=>`<label>${l}<input name="${n}" value="${esc(v)}" ${x}></label>`;
const pinForm=()=>`<form class="box" data-f="pin"><h2>Ubah PIN</h2>${field('old','PIN lama','','type="password" inputmode="numeric" required')}${field('a','PIN baru (6-12 angka)','','type="password" inputmode="numeric" pattern="[0-9]{6,12}" required')}${field('b','Ulangi PIN baru','','type="password" inputmode="numeric" required')}<button>Simpan PIN</button></form>`;

function render(){
 let h='';const s=db.shop;
 if(db.must)h=`<main><p>Ganti PIN awal 123456 sebelum memakai kasir. PIN yang terlupa tidak bisa dipulihkan.</p>${pinForm()}</main>`;
 else{
  h=`<nav>${[['kasir','Cetak struk'],['produk','Produk'],['profil','Profil']].map(([k,t])=>btn('tab',t,k,tab===k?'on':'')).join('')}</nav><main class="${tab==='profil'?'':'two'}">`;
  if(tab==='kasir')h+=`<div class="box"><h2>Pilih roti</h2><div class="grid">${db.products.map(p=>btn('add',`${esc(p.name)}<br><b>${rp(p.price)}</b>`,p.id,'')).join('')||'Tambahkan produk dulu.'}</div></div>
  <div class="box"><h2>Keranjang</h2>${items().map(i=>`<div class="row"><span>${esc(i.name)}<br>${rp(i.price*i.q)}</span>${btn('dec','−',i.id)}<b>${i.q}</b>${btn('add','+',i.id)}</div>`).join('')||'<p>Ketuk produk untuk menambahkan.</p>'}
  <p class="total">${rp(total())}</p><label>Uang bayar<input id="paid" type="number" min="0" inputmode="numeric"></label><p id="change">Kembalian: -</p>
  <div class="wrap">${btn('bt',chr?'Printer terhubung':'Hubungkan Printer Bluetooth')}${btn('pay','Cetak Struk','','')}</div></div>
  <div class="box"><h2>Riwayat terakhir</h2>${db.trx.slice(-20).reverse().map(t=>`<div class="row"><span>${esc(t.no)}<br>${rp(t.total)}, ${esc(t.admin)}</span>${btn('re','Cetak ulang',t.no)}</div>`).join('')||'Belum ada transaksi.'}</div>`;
  if(tab==='produk'){const p=db.products.find(p=>p.id===edit)||{};h+=`<form class="box" data-f="prod"><h2>${p.id?'Edit':'Tambah'} produk</h2>${field('name','Nama produk',p.name,'required maxlength="40"')}${field('price','Harga',p.price,'type="number" min="1" max="100000000" step="1" required')}${field('cat','Kategori',p.cat,'required maxlength="30"')}<button>Simpan produk</button></form>
  <div class="box">${db.products.map(p=>`<div class="row"><span>${esc(p.name)}<br>${esc(p.cat)}, ${rp(p.price)}</span>${btn('edit','Edit',p.id)}${btn('del','Hapus',p.id)}</div>`).join('')}</div>`}
  if(tab==='profil')h+=`<form class="box" data-f="shop"><h2>Toko</h2>${field('name','Nama toko',s.name,'required maxlength="32"')}${field('address','Alamat',s.address,'maxlength="120"')}${field('wa','Nomor WhatsApp',s.wa,'type="tel" pattern="[0-9+ \\-]{0,20}"')}
  <label>Admin bertugas<select name="admin">${['Anis','Didit'].map(a=>`<option ${a===admin?'selected':''}>${a}</option>`).join('')}</select></label>${field('idle','Kunci otomatis (menit)',s.idle,'type="number" min="1" max="60" required')}<button>Simpan profil</button></form>
  <div class="box"><h2>Logo struk</h2>${s.logo?`<img src="${esc(s.logo)}" alt="Logo toko" id="preview" style="max-width:100%;border:1px dashed #999"><br>${btn('nologo','Hapus logo')}`:''}${s.logo&&!s.logoSrc?'<p>Unggah ulang logo lama agar bisa dipotong dan diperbesar.</p>':''}${[['logoW','Ukuran Lebar Logo',200,384,8,s.logoW||368,'px'],['logoT','Kontras hitam-putih (geser kanan: lebih tebal)',60,220,5,s.logoT||150,'']].map(([n,l,a,b,st,v,u])=>`<label>${l}: <output id="${n}Out">${v}${u}</output><input type="range" id="${n}" min="${a}" max="${b}" step="${st}" value="${v}" data-u="${u}"></label>`).join('')}<label>Unggah gambar<input type="file" id="logo" accept="image/png,image/jpeg,image/webp"></label></div>
  ${pinForm()}<div class="box"><h2>Printer dan data</h2>${navigator.bluetooth?'':'<p>Browser ini tidak mendukung Web Bluetooth. Gunakan Chrome di Android atau laptop.</p>'}<div class="wrap">${btn('bt',chr?'Printer terhubung':'Hubungkan printer')}${btn('test','Test Print')}${btn('export','Backup Data (Export JSON)')}</div><label>Restore Data (Import JSON)<input type="file" id="restore" accept=".json,application/json"></label></div>`;
  h+='</main>';
 }
 $('#app').innerHTML=`<header><b>${esc(s.name)}</b><span>${esc(admin)}</span>${btn('lock','Kunci Aplikasi')}</header>${h}`;
}

async function connect(){
 if(!navigator.bluetooth)return toast('Web Bluetooth tidak didukung browser ini.');
 const u=x=>`0000${x}-0000-1000-8000-00805f9b34fb`;
 const services=[...['18f0','ff00','ff80','ffe0','ffe5','fff0','fee7','ae30','af30'].map(u),'49535343-fe7d-4ae5-8fa9-9fafd205e455','e7810a71-73ae-499d-8c15-faa9aef0c3f2','6e400001-b5a3-f393-e0a9-e50e24dcca9e'];
 const dev=await navigator.bluetooth.requestDevice({acceptAllDevices:true,optionalServices:services});
 chr=null;
 const g=await dev.gatt.connect();
 const found=[];
 for(const sv of await g.getPrimaryServices())for(const c of await sv.getCharacteristics())
  if(c.properties.write||c.properties.writeWithoutResponse)found.push(c);
 const pick=found.find(c=>c.properties.writeWithoutResponse)||found[0];
 if(!pick){g.disconnect();throw Error('Perangkat ini tidak bisa menerima data cetak.')}
 chr=pick;
 dev.ongattserverdisconnected=()=>{chr=null;document.querySelectorAll('[data-a="bt"]').forEach(b=>b.textContent='Hubungkan printer');toast('Printer terputus.')};
 toast('Printer terhubung.');
}
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,w,h);x.imageSmoothingQuality='high';return[c,x]};
const lum=(d,i)=>.299*d[i]+.587*d[i+1]+.114*d[i+2];
// Potong bingkai putih/transparan, simpan sumber abu-abu untuk diatur ulang lewat slider
async function trimLogo(file){
 const img=await createImageBitmap(file),k=Math.min(1,2000/Math.max(img.width,img.height));
 const[c,x]=canvas(Math.max(1,Math.round(img.width*k)),Math.max(1,Math.round(img.height*k)));
 x.drawImage(img,0,0,c.width,c.height);
 const d=x.getImageData(0,0,c.width,c.height).data;
 let l=c.width,t=c.height,r=-1,b=-1;
 for(let y=0;y<c.height;y++)for(let i=0;i<c.width;i++)if(lum(d,(y*c.width+i)*4)<235){l=Math.min(l,i);r=Math.max(r,i);t=Math.min(t,y);b=Math.max(b,y)}
 if(r<0)throw Error('kosong');
 const w=r-l+1,h=b-t+1,f=Math.min(1,600/Math.max(w,h));
 const[o,ox]=canvas(Math.max(1,Math.round(w*f)),Math.max(1,Math.round(h*f)));
 ox.drawImage(c,l,t,w,h,0,0,o.width,o.height);
 const p=ox.getImageData(0,0,o.width,o.height);
 for(let i=0;i<p.data.length;i+=4)p.data.fill(lum(p.data,i),i,i+3);
 ox.putImageData(p,0,0);return o.toDataURL('image/png');
}
// Skala ke lebar pilihan (kelipatan 8), rasio tetap, lalu jadikan 1-bit
async function makeLogo(){
 const s=db.shop;if(!s.logoSrc)return;
 const img=new Image();img.src=s.logoSrc;await img.decode();
 let w=s.logoW||368,h=Math.round(w*img.height/img.width);
 if(h>280){w=Math.max(8,Math.floor(280*img.width/img.height/8)*8);h=Math.round(w*img.height/img.width)}
 const[c,x]=canvas(w,Math.max(1,h));x.drawImage(img,0,0,c.width,c.height);
 const p=x.getImageData(0,0,c.width,c.height),limit=s.logoT||150;
 for(let i=0;i<p.data.length;i+=4)p.data.fill(lum(p.data,i)<limit?0:255,i,i+3);
 x.putImageData(p,0,0);s.logo=c.toDataURL('image/png');
}
async function raster(){
 const img=new Image();img.src=db.shop.logo;await img.decode();
 const[c,x]=canvas(384,img.height);x.drawImage(img,Math.floor((384-img.width)/2),0);
 const d=x.getImageData(0,0,384,c.height).data,out=new Uint8Array(48*c.height);
 for(let i=0;i<384*c.height;i++)if(d[i*4]<128)out[i>>3]|=128>>(i%8);
 return[27,97,1,29,118,48,0,48,0,c.height&255,c.height>>8,...out];
}
async function print(t){
 const out=[27,64,27,97,1],s=db.shop;
 const line=(x='')=>out.push(...enc.encode(String(x).normalize('NFKD').replace(/[^\x20-\x7e]/g,'')),10);
 const lr=(a,b)=>line(a.length+b.length<32?a+' '.repeat(32-a.length-b.length)+b:a+'\n'.repeat(0)+' '+b);
 if(s.logo){await makeLogo();for(const v of await raster())out.push(v);out.push(10)}
 out.push(27,69,1);line(s.name);out.push(27,69,0);if(s.address)line(s.address);
 out.push(27,97,0);line('-'.repeat(32));line(t.no);line(new Date(t.at).toLocaleString('id-ID'));line('Admin: '+t.admin);line('-'.repeat(32));
 for(const i of t.items){line(i.name);lr(`${i.q} x ${rp(i.price)}`,rp(i.q*i.price))}
 line('-'.repeat(32));lr('TOTAL',rp(t.total));lr('Tunai',rp(t.paid));lr('Kembali',rp(t.paid-t.total));
 out.push(27,97,1);line();if(s.wa)line('WA: '+s.wa);line('Terima kasih!');out.push(10,10,10);
 const b=new Uint8Array(out);
 for(let i=0;i<b.length;i+=20){
  const p=b.slice(i,i+20);
  if(!chr)throw Error('Koneksi printer terputus.');
  if(chr.properties.writeWithoutResponse)await chr.writeValueWithoutResponse(p);else await chr.writeValueWithResponse(p);
  await new Promise(r=>setTimeout(r,25));
 }
}
async function pay(){
 const paid=Number($('#paid').value),sum=total();
 if(!sum)return toast('Keranjang masih kosong.');
 if(!Number.isSafeInteger(paid)||paid<sum)return toast('Uang bayar kurang.');
 if(!chr&&!confirm('Printer belum terhubung. Simpan transaksi tanpa cetak?'))return;
 const now=new Date(),day=now.toLocaleDateString('sv').replaceAll('-','');
 db.seq[day]=(db.seq[day]||0)+1;
 const t={no:`R93-${day}-${String(db.seq[day]).padStart(3,'0')}`,at:now.getTime(),admin,items:items().map(({name,price,q})=>({name,price,q})),total:sum,paid};
 db.trx.push(t);await save();cart={};render();
 toast(`Tersimpan. Kembalian ${rp(paid-sum)}`);
 if(chr)await print(t);
}

document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-a]');if(!el||busy)return;
 const{a,id}=el.dataset;busy=true;
 const keep=$('#paid')?.value;
 try{
  if(a==='lock')await lock();
  if(a==='tab'){tab=id;edit=null;render()}
  if(a==='add'||a==='dec'){cart[id]=Math.min(999,(cart[id]||0)+(a==='add'?1:-1));if(cart[id]<1)delete cart[id];render();$('#paid').value=keep;changeText()}
  if(a==='edit'){edit=id;render();scrollTo(0,0)}
  if(a==='del'&&confirm('Hapus produk ini?')){db.products=db.products.filter(p=>p.id!==id);delete cart[id];await save();render()}
  if(a==='bt'){await connect();render();if($('#paid')){$('#paid').value=keep;changeText()}}
  if(a==='pay')await pay();
  if(a==='re'||a==='test'){
   if(!chr)toast('Hubungkan printer dulu.');
   else await print(a==='re'?db.trx.find(t=>t.no===id):{no:'TEST PRINT',at:Date.now(),admin,items:[{name:'Tes',q:1,price:1000}],total:1000,paid:1000});
  }
  if(a==='nologo'){db.shop.logo=db.shop.logoSrc='';await save();render()}
  if(a==='export'&&confirm('File backup TIDAK terenkripsi dan berisi data toko. Simpan secara pribadi. Lanjutkan?')){
   const l=document.createElement('a');l.href=URL.createObjectURL(new Blob([JSON.stringify({app:'roti93',db})],{type:'application/json'}));
   l.download=`backup-roti93-${new Date().toLocaleDateString('sv')}.json`;l.click();setTimeout(()=>URL.revokeObjectURL(l.href),1000);
  }
 }catch(err){toast(`${a==='bt'?'Koneksi gagal':['pay','re','test'].includes(a)?'Cetak gagal':'Gagal'}: ${err.message}${a==='pay'&&!total()?' (transaksi tersimpan, cetak ulang dari Riwayat)':''}`)}
 busy=false;
});
function changeText(){const p=Number($('#paid').value),c=p-total();$('#change').textContent=!p?'Kembalian: -':c<0?'Kurang '+rp(-c):'Kembalian: '+rp(c)}
document.addEventListener('input',async e=>{
 const el=e.target;if(el.id==='paid')changeText();
 if(el.type!=='range')return;
 db.shop[el.id]=Number(el.value);$('#'+el.id+'Out').textContent=el.value+el.dataset.u;
 await makeLogo();if($('#preview'))$('#preview').src=db.shop.logo;
});

document.addEventListener('submit',async e=>{
 const f=e.target.dataset.f;if(!f)return;e.preventDefault();if(busy)return;busy=true;
 const d=Object.fromEntries(new FormData(e.target));
 try{
  if(f==='prod'){
   const p={id:edit||crypto.randomUUID(),name:d.name.trim(),price:Number(d.price),cat:d.cat.trim()};
   if(!p.name||!Number.isInteger(p.price)||p.price<1)throw Error('Data produk tidak valid.');
   const i=db.products.findIndex(x=>x.id===p.id);i<0?db.products.push(p):db.products[i]=p;edit=null;await save();
  }
  if(f==='shop'){admin=d.admin;Object.assign(db.shop,{name:d.name.trim(),address:d.address.trim(),wa:d.wa.trim(),idle:Number(d.idle)});await save()}
  if(f==='pin'){
   if((await derive(d.old,un(vault().salt))).hash!==vault().hash){await new Promise(r=>setTimeout(r,2000));throw Error('PIN lama salah.')}
   if(!/^\d{6,12}$/.test(d.a)||d.a!==d.b||d.a==='123456')throw Error('PIN baru harus 6-12 angka, sama, dan bukan 123456.');
   await queue;db.must=false;await newPin(d.a);
  }
  render();toast('Tersimpan.');
 }catch(err){toast(err.message)}
 busy=false;
});

function valid(x){
 const str=(v,n)=>typeof v==='string'&&v.length<=n,num=v=>Number.isSafeInteger(v)&&v>=0;
 const item=i=>i&&str(i.name,40)&&num(i.price);
 return x&&x.shop&&str(x.shop.name,32)&&str(x.shop.address,120)&&str(x.shop.wa,20)&&num(x.shop.idle)&&x.shop.idle>=1&&x.shop.idle<=60
 &&str(x.shop.logo,200000)&&(!x.shop.logo||x.shop.logo.startsWith('data:image/png;base64,'))
 &&(!x.shop.logoSrc||str(x.shop.logoSrc,1e6)&&x.shop.logoSrc.startsWith('data:image/png;base64,'))
 &&['logoW','logoT'].every(k=>x.shop[k]===undefined||num(x.shop[k])&&x.shop[k]<=384&&(k!=='logoW'||x.shop[k]>=200&&x.shop[k]%8===0))
 &&Array.isArray(x.products)&&x.products.every(p=>item(p)&&str(p.id,40)&&str(p.cat,30))
 &&x.seq&&Object.values(x.seq).every(num)
 &&Array.isArray(x.trx)&&x.trx.every(t=>t&&str(t.no,30)&&str(t.admin,10)&&num(t.at)&&num(t.total)&&num(t.paid)&&Array.isArray(t.items)&&t.items.every(i=>item(i)&&num(i.q)));
}
document.addEventListener('change',async e=>{
 const el=e.target;
 if(el.type==='range'){await save();return}
 const file=el.files?.[0];if(!file)return;
 try{
  if(el.id==='logo'){
   if(file.size>5e6)throw Error();
   db.shop.logoSrc=await trimLogo(file);await makeLogo();
  }else if(el.id==='restore'){
   if(file.size>5e6)throw Error();
   const j=JSON.parse(await file.text());
   if(j.app!=='roti93'||!valid(j.db))throw Error();
   if(!confirm('Ganti SEMUA data saat ini dengan isi backup?'))return;
   for(const[k,v]of Object.entries(db.seq))j.db.seq[k]=Math.max(v,j.db.seq[k]||0);
   db={...j.db,must:false};cart={};
  }else return;
  await save();render();toast('Berhasil.');
 }catch{toast('File tidak valid atau terlalu besar.')}
});
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js');
