'use strict';
const DATA_KEY='roti93.data',OLD_KEY='roti93.vault',$=s=>document.querySelector(s),enc=new TextEncoder();
const DEF_FOOT='Terima kasih! Jangan lupa untuk kembali menikmati roti kami ya.';
const DEF_LOGO='./logo-struk.png';
const ADMINS=['Anis','Didit','Crew 93'];
const ORDERS=['Take Away','Delivery','Pre-Order'];
const CASH_NOMS=[5000,10000,20000,50000,100000,200000];
const MONTHS=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const rp=n=>'Rp'+Number(n).toLocaleString('id-ID');
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const b64=u=>{let s='';new Uint8Array(u).forEach(b=>s+=String.fromCharCode(b));return btoa(s)};
const b64u=u=>b64(u).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const un=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const fmtTime=ms=>{const d=new Date(ms),p=n=>String(n).padStart(2,'0');return`${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${p(d.getHours())}.${p(d.getMinutes())}`};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const withTimeout=(p,ms,msg)=>{let id;return Promise.race([p,new Promise((_,rej)=>{id=setTimeout(()=>rej(Error(msg)),ms)})]).finally(()=>clearTimeout(id))};
const catKey=c=>(String(c||'Lainnya').trim()||'Lainnya').toLowerCase();
const catLabel=c=>{const t=String(c||'Lainnya').trim()||'Lainnya';return t===t.toLowerCase()?t.replace(/\b\w/g,m=>m.toUpperCase()):t};

let db,admin='Anis',cart={},tab='kasir',catFilter='all',trxMini=false,trxAll=false,edit=null,chr=null,btDev=null,timer,busy=false;
let draft={cust:'',custWa:'',order:'Take Away',pay:'Tunai',paid:''};
const toast=m=>{$('#toast').textContent=m;clearTimeout(timer);timer=setTimeout(()=>$('#toast').textContent='',4500)};

const fresh=()=>({
 shop:{name:'Roti 93',address:'',wa:'',ig:'',footer:DEF_FOOT,admin:'Anis',logo:'',logoVer:2,noLogo:false,logoW:368,logoT:150,logoMode:'sharp',printMode:'ble'},
 seq:{},trx:[],
 products:[['Roti Cokelat',8000],['Roti Keju',9000],['Roti Sosis',10000],['Roti Tawar',15000]].map(([name,price],i)=>({id:'p'+i,name,price,cat:'Roti'}))
});

function migrateShop(){
 const s=db.shop||(db.shop={});
 if(!s.name)s.name='Roti 93';
 if(s.address===undefined)s.address='';
 if(s.wa===undefined)s.wa='';
 if(s.ig===undefined)s.ig='';
 if(s.footer===undefined)s.footer=DEF_FOOT;
 if(!s.admin||!ADMINS.includes(s.admin))s.admin=ADMINS[0];
 if(!s.logoMode)s.logoMode='sharp';
 if(!s.printMode)s.printMode='ble';
 if(!s.logoVer){s.logo='';s.logoSrc='';s.noLogo=false;s.logoVer=2;if(!s.logoW)s.logoW=368}
 admin=s.admin;
 if(!Array.isArray(db.products))db.products=[];
 if(!db.seq||typeof db.seq!=='object')db.seq={};
 if(!Array.isArray(db.trx))db.trx=[];
}

function save(){
 try{localStorage.setItem(DATA_KEY,JSON.stringify(db))}
 catch(e){toast('Gagal menyimpan. Penyimpanan mungkin penuh.');throw e}
 return Promise.resolve();
}

function loadDB(){
 try{
  const raw=localStorage.getItem(DATA_KEY);
  if(raw){
   const parsed=JSON.parse(raw);
   if(parsed&&parsed.shop&&Array.isArray(parsed.products)){db=parsed;migrateShop();return}
  }
 }catch{}
 db=fresh();migrateShop();save();
}

async function importOldVault(){
 const raw=localStorage.getItem(OLD_KEY);
 if(!raw)return toast('Tidak ada data lama.');
 if(!window.isSecureContext||!crypto.subtle)return toast('Buka lewat HTTPS untuk membaca data lama.');
 const pin=prompt('Masukkan PIN lama untuk memindahkan produk & riwayat lama ke versi tanpa PIN:');
 if(!pin)return;
 const v=JSON.parse(raw);
 const m=await crypto.subtle.importKey('raw',enc.encode(pin),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:un(v.salt),iterations:600000},m,512);
 if(b64(bits.slice(32))!==v.hash)throw Error('PIN lama salah.');
 const k=await crypto.subtle.importKey('raw',bits.slice(0,32),'AES-GCM',false,['decrypt']);
 const oldDb=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un(v.iv)},k,un(v.data))));
 if(!valid(oldDb))throw Error('Format data lama tidak valid.');
 for(const[day,num]of Object.entries(db.seq))oldDb.seq[day]=Math.max(num,oldDb.seq[day]||0);
 db=oldDb;delete db.must;migrateShop();
 if(!db.shop.noLogo&&!db.shop.logo)await makeLogo().catch(()=>{});
 localStorage.removeItem(OLD_KEY);
 save();cart={};catFilter='all';render();
 toast('Data lama berhasil dipindahkan. Kini aplikasi bebas PIN.');
}

function groupByCat(list){
 const map=new Map();
 for(const p of list){
  const k=catKey(p.cat);
  if(!map.has(k))map.set(k,{key:k,label:catLabel(p.cat),items:[]});
  map.get(k).items.push(p);
 }
 return[...map.values()];
}

const items=()=>Object.entries(cart).map(([id,q])=>{const p=db.products.find(x=>x.id===id);return p?{...p,q}:null}).filter(Boolean);
const total=()=>items().reduce((a,i)=>a+i.price*i.q,0);
const btn=(a,t,id='',c='alt')=>`<button type="button" class="${c}" data-a="${a}" data-id="${esc(id)}">${t}</button>`;
const field=(n,l,v='',x='')=>`<label>${l}<input name="${n}" value="${esc(v)}" ${x}></label>`;

function strukUrl(t){
 const s=db.shop,foot=(s.footer??DEF_FOOT).trim();
 const ord=Math.max(0,ORDERS.indexOf(t.order||'Take Away'));
 const pay=t.pay==='Non Tunai'?1:0;
 const payload=[
  1,s.name,s.address||'',s.wa||'',s.ig||'',foot===DEF_FOOT?1:foot,
  t.no,Math.floor(t.at/1000),t.admin,t.cust||'',ord,pay,t.paid,
  t.items.map(i=>[i.name,i.q,i.price])
 ];
 return new URL('./struk.html',location.href).href+'#'+b64u(enc.encode(JSON.stringify(payload)));
}

function normWa(num){
 const d=String(num||'').replace(/[^0-9]/g,'');
 if(!d)return'';
 if(d.startsWith('0'))return'62'+d.slice(1);
 if(d.startsWith('8'))return'62'+d;
 return d;
}

function waMessage(t){
 const s=db.shop,foot=(s.footer??DEF_FOOT).trim();
 const sapa=t.cust?`Halo Kak ${t.cust},`:'Halo Kak,';
 const lines=[
  sapa,
  `Berikut data pembelian Anda di *${s.name}*:`,
  '',
  `No. Struk : ${t.no}`,
  ...(t.cust?[`Pelanggan : ${t.cust}`]:[]),
  `Transaksi : ${fmtTime(t.at)}`,
  `Pesanan   : ${t.order||'Take Away'}`,
  `Admin     : ${t.admin}`,
  '',
  '*Rincian Pesanan:*',
  ...t.items.map(i=>`- ${i.name}\n  ${i.q} x ${rp(i.price)} = ${rp(i.q*i.price)}`),
  '',
  `*Total : ${rp(t.total)}*`,
  ...(t.pay==='Non Tunai'
   ?[`Pembayaran : Non Tunai (${rp(t.total)})`]
   :[`Tunai : ${rp(t.paid)}`,`Kembalian : ${rp(Math.max(0,t.paid-t.total))}`]),
  '',
  'E-Struk (PDF):',
  strukUrl(t)
 ];
 if(foot)lines.push('',foot);
 if(s.ig)lines.push(`Instagram: ${s.ig}`);
 return lines.join('\n');
}

async function sendWa(t){
 if(!t)return;
 let raw=t.custWa||'';
 if(!raw){
  const ans=prompt('Masukkan nomor WhatsApp pelanggan (contoh: 08123456789).\nKosongkan lalu OK untuk pilih kontak langsung di WhatsApp:','');
  if(ans===null)return;
  raw=ans.trim().slice(0,20);
  if(raw)t.custWa=raw;
 }
 const phone=normWa(raw);
 const url=`https://wa.me/${phone}?text=${encodeURIComponent(waMessage(t))}`;
 window.open(url,'_blank','noopener');
 if(raw){await save();render()}
}

function render(){
 const s=db.shop,isRaw=s.printMode==='rawbt',groups=groupByCat(db.products);
 if(catFilter!=='all'&&!groups.some(g=>g.key===catFilter))catFilter='all';
 let h=`<nav>${[['kasir','Cetak struk'],['produk','Produk'],['profil','Profil']].map(([k,t])=>btn('tab',t,k,tab===k?'on':'')).join('')}</nav><main class="${tab==='profil'?'':'two'}">`;

 if(tab==='kasir'){
  const isCash=draft.pay!=='Non Tunai',sum=total(),paidNum=Number(draft.paid);
  const shown=catFilter==='all'?groups:groups.filter(g=>g.key===catFilter);
  const catColor=k=>groups.findIndex(g=>g.key===k)%5;
  const prodHtml=!groups.length
   ?'<p>Belum ada produk. Tambahkan dulu di tab <b>Produk</b>.</p>'
   :`${groups.length>1?`<div class="cat-bar">${btn('cat',`Semua (${db.products.length})`,'all',catFilter==='all'?'on':'alt')}${groups.map(g=>btn('cat',`${esc(g.label)} (${g.items.length})`,g.key,catFilter===g.key?'on':'alt')).join('')}</div>`:''}
   ${shown.map(g=>`<section class="cat-sec cat-${catColor(g.key)}"><div class="cat-hd"><h3>Pilih ${esc(g.label)}</h3><span class="cat-cnt">${g.items.length} menu</span></div><div class="grid">${g.items.map(p=>btn('add',`${esc(p.name)}<br><b>${rp(p.price)}</b>`,p.id,'')).join('')}</div></section>`).join('')}`;
  const cashBtns=`<div class="cash-quick">
   ${btn('payexact',sum?`Uang Pas (${rp(sum)})`:'Uang Pas','',sum&&paidNum===sum?'on exact-btn':'alt exact-btn')}
   <div class="nom-grid">${CASH_NOMS.map(n=>btn('paynom',rp(n),String(n),paidNum===n?'on':'alt')).join('')}</div>
  </div>`;
  const trxHtml=(()=>{
   const rev=db.trx.slice().reverse(),cnt=rev.length,trxSum=rev.reduce((a,t)=>a+t.total,0);
   const shownTrx=trxAll?rev:rev.slice(0,3);
   const body=trxMini
    ?(cnt?`<p class="hint">Ringkasan: <b>${cnt} transaksi</b> • Total <b>${rp(trxSum)}</b></p>`:'<p class="hint">Belum ada transaksi.</p>')
    :(cnt
     ?shownTrx.map(t=>`<div class="trx"><div class="trx-info"><b>${esc(t.no)}</b>${t.cust?` • ${esc(t.cust)}`:''}<br>${rp(t.total)} (${esc(t.pay||'Tunai')}) • ${esc(t.order||'Take Away')}${t.custWa?`<br><small>WA: ${esc(t.custWa)}</small>`:''}</div><div class="trx-acts">${btn('wa','Kirim WA',t.no,'wa')}${btn('pdf','E-Struk',t.no)}${btn('re','Cetak Offline',t.no)}${btn('deltrx','Hapus',t.no,'danger')}</div></div>`).join('')
      +(cnt>3?`<div class="trx-more">${btn('trxall',trxAll?'Ringkaskan (3 terbaru)':`Tampilkan semua (${cnt} transaksi)`)}</div>`:'')
     :'<p class="hint">Belum ada transaksi.</p>');
   return`<div class="box full"><div class="trx-hd"><h2>Riwayat order <span class="cat-cnt">${cnt}</span></h2><div class="trx-hd-acts">${!trxMini&&cnt>3?btn('trxall',trxAll?'Ringkaskan':'Semua'):''}${btn('trxmini',trxMini?'Buka':'Kecilkan')}${!trxMini&&cnt?btn('cleartrx','Hapus semua','','danger'):''}</div></div>${body}</div>`;
  })();

  h+=`<div class="box">${prodHtml}</div>
  <div class="box"><h2>Keranjang</h2>${items().map(i=>`<div class="row"><span>${esc(i.name)}<br>${rp(i.price*i.q)}</span>${btn('dec','−',i.id)}<b>${i.q}</b>${btn('add','+',i.id)}</div>`).join('')||'<p>Ketuk produk untuk menambahkan.</p>'}
  <p class="total">Total: ${rp(sum)}</p>
  <label>Nama pelanggan (opsional)<input id="cust" maxlength="32" placeholder="Kosongkan jika tidak perlu" value="${esc(draft.cust)}"></label>
  <label>No. WhatsApp pelanggan (opsional)<input id="custWa" type="tel" maxlength="20" placeholder="08xxxxxxxxxx (untuk kirim WA otomatis)" value="${esc(draft.custWa)}"></label>
  <label>Jenis pesanan</label><div class="seg">${ORDERS.map(o=>btn('order',o,o,draft.order===o?'on':'alt')).join('')}</div>
  <label>Metode pembayaran</label><div class="seg">${['Tunai','Non Tunai'].map(m=>btn('paymode',m,m,draft.pay===m?'on':'alt')).join('')}</div>
  ${isCash?`<label>Uang bayar<input id="paid" type="number" min="0" inputmode="numeric" placeholder="Ketik nominal atau pilih di bawah" value="${esc(draft.paid)}"></label>${cashBtns}<p id="change">Kembalian: -</p>`:'<p class="hint">Pembayaran <b>Non Tunai</b> langsung tercatat lunas.</p>'}
  ${isRaw?'':`<div class="bt-row">${btn('bt',chr?'Printer terhubung (Putuskan)':'Hubungkan Printer Bluetooth')}</div>`}
  <div class="pay-acts">${btn('pay',isRaw?'Cetak Struk Offline (RawBT)':'Cetak Struk Offline','','')}${btn('paye','Cetak E-Struk','','sec')}</div></div>
  ${trxHtml}`;
 }

 if(tab==='produk'){
  const p=db.products.find(x=>x.id===edit)||{};
  const listHtml=!groups.length
   ?'<p>Belum ada produk.</p>'
   :groups.map(g=>`<section class="cat-sec"><div class="cat-hd"><h3>${esc(g.label)}</h3><span class="cat-cnt">${g.items.length}</span></div>${g.items.map(x=>`<div class="row"><span><b>${esc(x.name)}</b><br>${rp(x.price)}</span>${btn('edit','Edit',x.id)}${btn('del','Hapus',x.id)}</div>`).join('')}</section>`).join('');
  h+=`<form class="box" data-f="prod"><h2>${p.id?'Edit':'Tambah'} produk</h2>
  ${field('name','Nama produk',p.name,'required maxlength="40" placeholder="Contoh: Es Teh / Roti Cokelat"')}
  ${field('price','Harga',p.price,'type="number" min="1" max="100000000" step="1" required placeholder="Contoh: 5000"')}
  <label>Kategori (ketik bebas atau pilih yang ada)<input id="prodCat" name="cat" list="catList" value="${esc(p.cat||'')}" required maxlength="30" placeholder="Contoh: Roti, Minuman, Kue"></label>
  <datalist id="catList">${groups.map(g=>`<option value="${esc(g.label)}"></option>`).join('')}</datalist>
  ${groups.length?`<div class="cat-chips">${groups.map(g=>btn('pickcat',esc(g.label),g.label)).join('')}</div>`:''}
  <div class="wrap"><button>Simpan produk</button>${p.id?btn('canceledit','Batal'):''}</div></form>
  <div class="box"><h2>Daftar produk per kategori</h2>${listHtml}</div>`;
 }

 if(tab==='profil'){
  const hasOld=!!localStorage.getItem(OLD_KEY);
  h+=`<form class="box" data-f="shop"><h2>Toko & Struk</h2>${field('name','Nama toko',s.name,'required maxlength="32"')}${field('address','Alamat',s.address,'maxlength="120"')}${field('wa','WhatsApp',s.wa,'type="tel" pattern="[0-9+ \\-]{0,20}" placeholder="08xxxxxxxxxx"')}${field('ig','Instagram',s.ig||'','maxlength="40" placeholder="@namatoko"')}
  <label>Pesan penutup struk<textarea name="footer" maxlength="160">${esc(s.footer??DEF_FOOT)}</textarea></label>
  <label>Admin bertugas<select name="admin">${ADMINS.map(a=>`<option ${a===admin?'selected':''}>${a}</option>`).join('')}</select></label>
  <button>Simpan profil</button></form>
  <div class="box"><h2>Logo struk</h2>${!s.noLogo&&s.logo?`<img src="${esc(s.logo)}" alt="Logo toko" id="preview" class="logo-prev"><div class="wrap">${btn('nologo','Hapus logo')}${s.logoSrc?btn('deflogo','Pakai logo bawaan'):''}</div>`:`<div class="wrap">${btn('deflogo','Pakai logo bawaan (Roti 93)')}</div>`}
  <label>Mode kualitas logo<select id="logoMode"><option value="sharp" ${s.logoMode!=='dither'?'selected':''}>Tegas (Logo/Teks - paling tajam)</option><option value="dither" ${s.logoMode==='dither'?'selected':''}>Halus / Dithering (Gambar/Gradasi)</option></select></label>
  ${[['logoW','Ukuran Lebar Logo',200,384,8,s.logoW||368,'px'],['logoT','Ketebalan hitam (geser kanan: lebih tebal)',60,220,5,s.logoT||150,'']].map(([n,l,a,b,st,v,u])=>`<label>${l}: <output id="${n}Out">${v}${u}</output><input type="range" id="${n}" min="${a}" max="${b}" step="${st}" value="${v}" data-u="${u}"></label>`).join('')}
  <label>Unggah gambar (disarankan background putih/transparan)<input type="file" id="logo" accept="image/png,image/jpeg,image/webp"></label></div>
  <div class="box"><h2>Printer dan data</h2>
  <label>Metode cetak<select id="printMode"><option value="ble" ${!isRaw?'selected':''}>Web Bluetooth (Printer BLE)</option><option value="rawbt" ${isRaw?'selected':''}>Aplikasi RawBT (Printer Bluetooth Classic - Android)</option></select></label>
  ${isRaw?'<p class="hint">Install aplikasi <b>RawBT</b> di Play Store lalu pilih printer di sana. Setelah itu tinggal klik Test Print / Cetak Struk.</p>':navigator.bluetooth?'<p class="hint">Jika lampu printer menyala biru tapi tidak merespons, matikan lalu nyalakan ulang printer dan klik Hubungkan lagi.</p>':'<p class="hint">Browser ini tidak mendukung Web Bluetooth. Gunakan Chrome di Android/laptop atau pilih mode RawBT.</p>'}
  <div class="wrap">${isRaw?'':btn('bt',chr?'Printer terhubung (Putuskan)':'Hubungkan printer')}${btn('test','Test Print')}${btn('export','Backup Data (Export JSON)')}${hasOld?btn('oldvault','Ambil Data Lama (ber-PIN)'):''}</div>
  <label>Restore Data (Import JSON)<input type="file" id="restore" accept=".json,application/json"></label></div>`;
 }

 h+='</main>';
 $('#app').innerHTML=`<header><div class="brand"><img src="./logo-struk.png" alt=""><b>${esc(s.name)}</b></div><label class="adm-pick"><span>Admin</span><select id="hdrAdmin">${ADMINS.map(a=>`<option ${a===admin?'selected':''}>${a}</option>`).join('')}</select></label></header>${h}`;
 if(tab==='kasir'&&$('#paid'))changeText();
}

async function openGatt(dev){
 const u=x=>`0000${x}-0000-1000-8000-00805f9b34fb`;
 const direct=[
  [u('18f0'),u('2af1')],
  ['49535343-fe7d-4ae5-8fa9-9fafd205e455','49535343-8841-43f4-a8d4-ecbe34729bb3'],
  ['e7810a71-73ae-499d-8c15-faa9aef0c3f2','bef8d6c9-9c21-4c9e-b632-bd58c1009f9f'],
  [u('ff00'),u('ff02')],
  [u('ffe0'),u('ffe1')],
  [u('fff0'),u('fff2')],
  ['6e400001-b5a3-f393-e0a9-e50e24dcca9e','6e400002-b5a3-f393-e0a9-e50e24dcca9e']
 ];
 const g=await withTimeout(dev.gatt.connect(),12000,'Waktu koneksi habis. Matikan/nyalakan Bluetooth HP & printer.');
 let pick=null;
 for(const[su,cu]of direct){
  try{
   const sv=await withTimeout(g.getPrimaryService(su),8000,'timeout');
   try{
    const c=await withTimeout(sv.getCharacteristic(cu),4000,'timeout');
    if(c&&(c.properties.write||c.properties.writeWithoutResponse)){pick=c;break}
   }catch{}
   const cs=await withTimeout(sv.getCharacteristics(),4000,'timeout');
   const w=cs.filter(c=>c.properties.write||c.properties.writeWithoutResponse);
   if(w.length){pick=w.find(c=>c.properties.write)||w[0];break}
  }catch{}
 }
 if(!pick){
  const svList=await withTimeout(g.getPrimaryServices(),15000,'Layanan BLE tidak terbaca. Unpair printer di pengaturan Bluetooth HP lalu matikan/nyalakan Bluetooth HP, atau pakai mode RawBT.');
  for(const sv of svList){
   try{
    const cs=await withTimeout(sv.getCharacteristics(),5000,'timeout');
    const w=cs.filter(c=>c.properties.write||c.properties.writeWithoutResponse);
    if(w.length){pick=w.find(c=>c.properties.write)||w[0];break}
   }catch{}
  }
 }
 if(!pick){try{g.disconnect()}catch{}throw Error('Printer tidak membuka jalur cetak BLE. Gunakan mode RawBT di menu Profil.')}
 chr=pick;btDev=dev;
 dev.ongattserverdisconnected=()=>{chr=null;document.querySelectorAll('[data-a="bt"]').forEach(b=>b.textContent='Hubungkan printer');toast('Printer terputus.')};
 return chr;
}

async function connect(){
 if(!navigator.bluetooth)return toast('Web Bluetooth tidak didukung browser ini.');
 if(chr&&btDev?.gatt?.connected){
  if(confirm('Printer sudah terhubung. Putuskan koneksi printer?')){
   try{btDev.gatt.disconnect()}catch{}
   chr=null;btDev=null;toast('Koneksi printer diputus.');
  }
  return;
 }
 if(btDev?.gatt?.connected){try{btDev.gatt.disconnect()}catch{}}
 chr=null;
 const u=x=>`0000${x}-0000-1000-8000-00805f9b34fb`;
 const services=[
  ...['18f0','ff00','ff80','ffe0','ffe5','fff0','fee7','ae30','af30'].map(u),
  '49535343-fe7d-4ae5-8fa9-9fafd205e455','e7810a71-73ae-499d-8c15-faa9aef0c3f2','6e400001-b5a3-f393-e0a9-e50e24dcca9e'
 ];
 const dev=await navigator.bluetooth.requestDevice({acceptAllDevices:true,optionalServices:services});
 toast(`Menghubungkan ke ${dev.name||'printer'}...`);
 try{
  await openGatt(dev);
  toast(`Terhubung ke ${dev.name||'printer'}.`);
 }catch(e){
  try{if(dev.gatt?.connected)dev.gatt.disconnect()}catch{}
  chr=null;
  throw e;
 }
}

const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,w,h);x.imageSmoothingQuality='high';return[c,x]};
const lum=(d,i)=>.299*d[i]+.587*d[i+1]+.114*d[i+2];

async function trimLogo(file){
 const img=await createImageBitmap(file),k=Math.min(1,2000/Math.max(img.width,img.height));
 const[c,x]=canvas(Math.max(1,Math.round(img.width*k)),Math.max(1,Math.round(img.height*k)));
 x.drawImage(img,0,0,c.width,c.height);
 const d=x.getImageData(0,0,c.width,c.height).data;
 let l=c.width,t=c.height,r=-1,b=-1;
 for(let y=0;y<c.height;y++)for(let i=0;i<c.width;i++)if(lum(d,(y*c.width+i)*4)<235){l=Math.min(l,i);r=Math.max(r,i);t=Math.min(t,y);b=Math.max(b,y)}
 if(r<0)throw Error('kosong');
 const w=r-l+1,h=b-t+1,f=Math.min(1,768/Math.max(w,h));
 const[o,ox]=canvas(Math.max(1,Math.round(w*f)),Math.max(1,Math.round(h*f)));
 ox.drawImage(c,l,t,w,h,0,0,o.width,o.height);
 const p=ox.getImageData(0,0,o.width,o.height);
 for(let i=0;i<p.data.length;i+=4)p.data.fill(lum(p.data,i),i,i+3);
 ox.putImageData(p,0,0);return o.toDataURL('image/png');
}

async function makeLogo(){
 const s=db.shop;
 if(s.noLogo){s.logo='';return}
 const img=new Image();img.src=s.logoSrc||DEF_LOGO;await img.decode();
 let w=s.logoW||368,h=Math.round(w*img.height/img.width);
 if(h>440){w=Math.max(8,Math.floor(440*img.width/img.height/8)*8);h=Math.round(w*img.height/img.width)}
 const[c,x]=canvas(w,Math.max(1,h));x.drawImage(img,0,0,c.width,c.height);
 const p=x.getImageData(0,0,c.width,c.height),d=p.data,W=c.width,H=c.height;
 const g=new Float32Array(W*H);
 for(let i=0;i<W*H;i++)g[i]=lum(d,i*4);
 const sh=new Float32Array(g);
 for(let y=1;y<H-1;y++)for(let j=1;j<W-1;j++){
  const k=y*W+j,blur=(g[k-W]+g[k+W]+g[k-1]+g[k+1]+g[k]*4)/8;
  sh[k]=Math.max(0,Math.min(255,g[k]+(g[k]-blur)*1.2));
 }
 const limit=s.logoT||150;
 if(s.logoMode==='dither'){
  const bias=128-limit;
  for(let y=0;y<H;y++)for(let j=0;j<W;j++){
   const k=y*W+j;
   if(g[k]>=245){sh[k]=255;continue}
   const old=Math.max(0,Math.min(255,sh[k]+bias)),nv=old<128?0:255,err=(old-nv)/8;
   sh[k]=nv;
   if(j+1<W)sh[k+1]+=err;
   if(j+2<W)sh[k+2]+=err;
   if(y+1<H){if(j>0)sh[k+W-1]+=err;sh[k+W]+=err;if(j+1<W)sh[k+W+1]+=err}
   if(y+2<H)sh[k+W*2]+=err;
  }
  for(let i=0;i<W*H;i++)d.fill(sh[i]<128?0:255,i*4,i*4+3);
 }else{
  for(let i=0;i<W*H;i++)d.fill(sh[i]<limit?0:255,i*4,i*4+3);
 }
 x.putImageData(p,0,0);s.logo=c.toDataURL('image/png');
}

function imgToStrips(data,hTotal){
 const strips=[];
 for(let y0=0;y0<hTotal;y0+=24){
  const h=Math.min(24,hTotal-y0),buf=new Uint8Array(48*h);
  for(let y=0;y<h;y++)for(let j=0;j<384;j++)
   if(data[((y0+y)*384+j)*4]<128)buf[y*48+(j>>3)]|=128>>(j%8);
  strips.push(new Uint8Array([29,118,48,0,48,0,h&255,h>>8,...buf]));
 }
 return strips;
}

async function rasterStrips(){
 const img=new Image();img.src=db.shop.logo;await img.decode();
 const[c,x]=canvas(384,img.height);
 x.imageSmoothingEnabled=false;
 x.drawImage(img,Math.floor((384-img.width)/2),0);
 return imgToStrips(x.getImageData(0,0,384,c.height).data,c.height);
}

async function writeBLE(bytes){
 let i=0,step=100,useResp=!!chr?.properties?.write;
 while(i<bytes.length){
  if(!chr||!chr.service?.device?.gatt?.connected){chr=null;btDev=null;throw Error('Koneksi printer terputus.')}
  const p=bytes.slice(i,i+step);
  try{
   if(useResp){
    await withTimeout(chr.writeValueWithResponse(p),5000,'Printer tidak merespons saat mencetak.');
   }else{
    await withTimeout(chr.writeValueWithoutResponse(p),5000,'Printer tidak merespons saat mencetak.');
    await sleep(step>20?30:18);
   }
   i+=p.length;
  }catch(e){
   if(step>20){step=20;continue}
   if(useResp&&chr.properties.writeWithoutResponse){useResp=false;continue}
   throw e;
  }
 }
}

function wrapText(str,w){
 const clean=String(str).normalize('NFKD').replace(/[^\x20-\x7e\n]/g,'').trim();
 if(!clean)return[];
 const out=[];
 for(const para of clean.split('\n')){
  let cur='';
  for(const word of para.trim().split(/\s+/)){
   if(!word)continue;
   if(word.length>w){
    if(cur){out.push(cur);cur=''}
    for(let i=0;i<word.length;i+=w)out.push(word.slice(i,i+w));
   }else if(!cur)cur=word;
   else if(cur.length+1+word.length<=w)cur+=' '+word;
   else{out.push(cur);cur=word}
  }
  if(cur)out.push(cur);
 }
 return out;
}

async function print(t){
 const s=db.shop,chunks=[new Uint8Array([27,64,27,97,1])];
 if(!s.noLogo){
  await makeLogo().catch(()=>{});
  if(s.logo){
   chunks.push(new Uint8Array([27,51,0]));
   for(const st of await rasterStrips())chunks.push(st);
   chunks.push(new Uint8Array([27,50,10]));
  }
 }
 const text=[];
 const clean=x=>String(x).normalize('NFKD').replace(/[^\x20-\x7e]/g,'');
 const line=(x='')=>text.push(...enc.encode(clean(x)),10);
 const sep=()=>line('-'.repeat(32));
 const lr=(a,b)=>{
  const A=clean(a),B=clean(b);
  line(A.length+B.length<32?A+' '.repeat(32-A.length-B.length)+B:A+' '+B);
 };
 const kv=(k,v)=>{
  const pref=k.padEnd(9,' ')+' : ',lines=wrapText(v,20);
  if(!lines.length)return;
  line(pref+lines[0]);
  for(let i=1;i<lines.length;i++)line(' '.repeat(12)+lines[i]);
 };
 const sumRow=(k,v)=>{
  const L=k.padStart(11,' ')+' : ',R=clean(v);
  line(L+R.padStart(Math.max(1,32-L.length),' '));
 };

 // Header: Nama toko & Alamat rata tengah
 text.push(27,97,1,27,69,1);
 for(const l of wrapText(s.name,32))line(l);
 text.push(27,69,0);
 if(s.address)for(const l of wrapText(s.address,32))line(l);

 // Blok Info Transaksi di bawah garis pemisah (titik dua sejajar)
 text.push(27,97,0);sep();
 kv('No. Struk',t.no);
 if(t.cust)kv('Pelanggan',t.cust);
 kv('Transaksi',fmtTime(t.at));
 kv('Admin',t.admin);
 sep();

 // Jenis Pesanan di tengah antara 2 garis
 text.push(27,97,1,27,69,1);
 line(t.order||'Take Away');
 text.push(27,69,0,27,97,0);
 sep();

 // Daftar Item (nama produk bold, harga menjorok tanpa tanda pajak *)
 for(const i of t.items){
  text.push(27,69,1);
  for(const l of wrapText(i.name,32))line(l);
  text.push(27,69,0);
  lr(` ${i.q} x ${rp(i.price)}`,rp(i.q*i.price));
 }
 sep();

 // Total (tanpa pajak & tanpa diskon)
 text.push(27,69,1);
 sumRow('Total',rp(t.total));
 text.push(27,69,0);
 sep();

 // Metode Pembayaran
 if(t.pay==='Non Tunai'){
  sumRow('Non Tunai',rp(t.total));
 }else{
  sumRow('Tunai',rp(t.paid));
  sumRow('Kembalian',rp(Math.max(0,t.paid-t.total)));
 }
 sep();

 // Pesan Penutup Custom
 const foot=(s.footer??DEF_FOOT).trim();
 if(foot){
  text.push(27,97,1);
  for(const l of wrapText(foot,32))line(l);
  text.push(27,97,0);
 }

 // Kontak Bawah (WhatsApp & Instagram saja, titik dua sejajar)
 if(s.wa||s.ig){
  if(foot)sep();
  if(s.wa)kv('WhatsApp',s.wa);
  if(s.ig)kv('Instagram',s.ig);
 }

 chunks.push(new Uint8Array(text),new Uint8Array([10,10,10]));

 if(s.printMode==='rawbt'){
  const len=chunks.reduce((a,b)=>a+b.length,0),all=new Uint8Array(len);
  let off=0;for(const c of chunks){all.set(c,off);off+=c.length}
  location.href='rawbt:base64,'+b64(all);
  return;
 }
 if(!chr&&btDev){toast('Menyambung ulang printer...');await openGatt(btDev)}
 toast('Mengirim data ke printer...');
 for(const c of chunks){
  await writeBLE(c);
  if(c.length>200)await sleep(40);
 }
 toast('Struk berhasil dicetak.');
}

async function pay(mode='offline'){
 const sum=total(),isRaw=db.shop.printMode==='rawbt',isCash=draft.pay!=='Non Tunai';
 const paid=isCash?Number(draft.paid):sum;
 if(!sum)return toast('Keranjang masih kosong.');
 if(isCash&&(!Number.isSafeInteger(paid)||paid<sum))return toast('Uang bayar kurang.');
 if(mode==='offline'&&!isRaw&&!chr&&!btDev&&!confirm('Printer belum terhubung. Simpan transaksi tanpa cetak?'))return;
 const now=new Date(),day=now.toLocaleDateString('sv').replaceAll('-','');
 db.seq[day]=(db.seq[day]||0)+1;
 const t={
  no:`R93-${day}-${String(db.seq[day]).padStart(3,'0')}`,at:now.getTime(),admin,
  cust:draft.cust.trim(),custWa:draft.custWa.trim(),order:draft.order||'Take Away',pay:draft.pay||'Tunai',
  items:items().map(({name,price,q})=>({name,price,q})),total:sum,paid
 };
 if(mode==='estruk')window.open(strukUrl(t),'_blank','noopener');
 db.trx.push(t);await save();
 cart={};draft={cust:'',custWa:'',order:'Take Away',pay:'Tunai',paid:''};render();
 toast(mode==='estruk'
  ?(isCash?`E-Struk dibuka. Kembalian ${rp(paid-sum)}`:'E-Struk dibuka (Non Tunai).')
  :(isCash?`Tersimpan. Kembalian ${rp(paid-sum)}`:'Tersimpan (Non Tunai).'));
 if(mode==='offline'&&(isRaw||chr||btDev))await print(t);
}

document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-a]');if(!el||busy)return;
 const{a,id}=el.dataset;busy=true;
 try{
  if(a==='tab'){tab=id;edit=null;render()}
  if(a==='cat'){catFilter=id;render()}
  if(a==='pickcat'){const inp=$('#prodCat');if(inp){inp.value=id;inp.focus()}}
  if(a==='canceledit'){edit=null;render()}
  if(a==='add'||a==='dec'){cart[id]=Math.min(999,(cart[id]||0)+(a==='add'?1:-1));if(cart[id]<1)delete cart[id];render()}
  if(a==='order'){draft.order=id;render()}
  if(a==='paymode'){draft.pay=id;render()}
  if(a==='payexact'){const sum=total();if(!sum)toast('Keranjang masih kosong.');else{draft.paid=String(sum);render()}}
  if(a==='paynom'){draft.paid=id;render()}
  if(a==='edit'){edit=id;render();scrollTo(0,0)}
  if(a==='del'&&confirm('Hapus produk ini?')){db.products=db.products.filter(p=>p.id!==id);delete cart[id];await save();render()}
  if(a==='trxmini'){trxMini=!trxMini;render()}
  if(a==='trxall'){trxAll=!trxAll;render()}
  if(a==='deltrx'&&confirm(`Hapus riwayat transaksi ${id}?`)){db.trx=db.trx.filter(t=>t.no!==id);if(db.trx.length<=3)trxAll=false;await save();render();toast('Riwayat transaksi dihapus.')}
  if(a==='cleartrx'&&confirm(`Hapus SEMUA riwayat pembelian (${db.trx.length} transaksi)?`)){db.trx=[];trxAll=false;await save();render();toast('Semua riwayat pembelian dihapus.')}
  if(a==='bt'){await connect();render()}
  if(a==='pay')await pay('offline');
  if(a==='paye')await pay('estruk');
  if(a==='wa')await sendWa(db.trx.find(x=>x.no===id));
  if(a==='pdf'){
   const t=db.trx.find(x=>x.no===id);
   if(t)window.open(strukUrl(t),'_blank','noopener');
  }
  if(a==='re'||a==='test'){
   if(db.shop.printMode!=='rawbt'&&!chr&&!btDev)toast('Hubungkan printer dulu.');
   else await print(a==='re'?db.trx.find(t=>t.no===id):{no:'R93-TEST-001',at:Date.now(),admin,cust:'Pelanggan Tes',order:'Take Away',pay:'Tunai',items:[{name:'Roti Cokelat',q:2,price:8000},{name:'Roti Keju',q:1,price:9000}],total:25000,paid:50000});
  }
  if(a==='nologo'){db.shop.noLogo=true;db.shop.logo=db.shop.logoSrc='';await save();render()}
  if(a==='deflogo'){db.shop.noLogo=false;db.shop.logoSrc='';await makeLogo();await save();render()}
  if(a==='oldvault')await importOldVault();
  if(a==='export'&&confirm('File backup berisi data toko dan transaksi. Lanjutkan export?')){
   const l=document.createElement('a');l.href=URL.createObjectURL(new Blob([JSON.stringify({app:'roti93',db})],{type:'application/json'}));
   l.download=`backup-roti93-${new Date().toLocaleDateString('sv')}.json`;l.click();setTimeout(()=>URL.revokeObjectURL(l.href),1000);
  }
 }catch(err){toast(`${a==='bt'?'Koneksi gagal':['pay','paye','re','test'].includes(a)?'Cetak gagal':'Gagal'}: ${err.message}${(a==='pay'||a==='paye')&&!total()?' (transaksi tersimpan, cetak ulang dari Riwayat)':''}`)}
 finally{busy=false}
});

function changeText(){
 const el=$('#paid'),ch=$('#change');if(!el||!ch)return;
 const sum=total(),p=Number(el.value),c=p-sum;
 ch.textContent=!p?'Kembalian: -':c<0?'Kurang '+rp(-c):c===0&&sum?'Kembalian: Rp0 (Uang pas)':'Kembalian: '+rp(c);
 const ex=$('[data-a="payexact"]');
 if(ex){ex.classList.toggle('on',!!sum&&p===sum);ex.classList.toggle('alt',!(sum&&p===sum))}
 document.querySelectorAll('[data-a="paynom"]').forEach(b=>{const on=p>0&&Number(b.dataset.id)===p;b.classList.toggle('on',on);b.classList.toggle('alt',!on)});
}
document.addEventListener('input',async e=>{
 const el=e.target;
 if(el.id==='paid'){draft.paid=el.value;changeText();return}
 if(el.id==='cust'){draft.cust=el.value;return}
 if(el.id==='custWa'){draft.custWa=el.value;return}
 if(el.type!=='range')return;
 db.shop[el.id]=Number(el.value);$('#'+el.id+'Out').textContent=el.value+el.dataset.u;
 await makeLogo();if($('#preview'))$('#preview').src=db.shop.logo;
});

document.addEventListener('submit',async e=>{
 const f=e.target.dataset.f;if(!f)return;e.preventDefault();if(busy)return;busy=true;
 const fd=new FormData(e.target),d=Object.fromEntries(fd);
 try{
  if(f==='prod'){
   const catClean=catLabel(d.cat);
   const p={id:edit||crypto.randomUUID(),name:d.name.trim(),price:Number(d.price),cat:catClean};
   if(!p.name||!Number.isInteger(p.price)||p.price<1||!p.cat)throw Error('Data produk tidak valid.');
   const i=db.products.findIndex(x=>x.id===p.id);i<0?db.products.push(p):db.products[i]=p;edit=null;await save();
  }
  if(f==='shop'){
   admin=d.admin;
   Object.assign(db.shop,{
    name:d.name.trim(),address:d.address.trim(),wa:d.wa.trim(),ig:(d.ig||'').trim(),
    footer:(d.footer||'').trim(),admin
   });
   await save();
  }
  render();toast('Tersimpan.');
 }catch(err){toast(err.message)}
 finally{busy=false}
});

function valid(x){
 const str=(v,n)=>typeof v==='string'&&v.length<=n,num=v=>Number.isSafeInteger(v)&&v>=0;
 const item=i=>i&&str(i.name,40)&&num(i.price);
 return x&&x.shop&&str(x.shop.name,32)&&str(x.shop.address,120)&&str(x.shop.wa,20)
 &&(x.shop.idle===undefined||num(x.shop.idle)&&x.shop.idle>=1&&x.shop.idle<=60)
 &&(x.shop.admin===undefined||str(x.shop.admin,20))
 &&(x.shop.ig===undefined||str(x.shop.ig,40))
 &&(x.shop.footer===undefined||str(x.shop.footer,160))
 &&(x.shop.qrPdf===undefined||typeof x.shop.qrPdf==='boolean')
 &&(x.shop.noLogo===undefined||typeof x.shop.noLogo==='boolean')
 &&(x.shop.logoVer===undefined||num(x.shop.logoVer))
 &&str(x.shop.logo,300000)&&(!x.shop.logo||x.shop.logo.startsWith('data:image/png;base64,'))
 &&(!x.shop.logoSrc||str(x.shop.logoSrc,1500000)&&x.shop.logoSrc.startsWith('data:image/png;base64,'))
 &&['logoW','logoT'].every(k=>x.shop[k]===undefined||num(x.shop[k])&&x.shop[k]<=384&&(k!=='logoW'||x.shop[k]>=200&&x.shop[k]%8===0))
 &&(!x.shop.logoMode||['sharp','dither'].includes(x.shop.logoMode))
 &&(!x.shop.printMode||['ble','rawbt'].includes(x.shop.printMode))
 &&Array.isArray(x.products)&&x.products.every(p=>item(p)&&str(p.id,40)&&str(p.cat,30))
 &&x.seq&&Object.values(x.seq).every(num)
 &&Array.isArray(x.trx)&&x.trx.every(t=>t&&str(t.no,30)&&str(t.admin,20)&&num(t.at)&&num(t.total)&&num(t.paid)&&(t.cust===undefined||str(t.cust,32))&&(t.custWa===undefined||str(t.custWa,20))&&(t.order===undefined||str(t.order,20))&&(t.pay===undefined||str(t.pay,20))&&Array.isArray(t.items)&&t.items.every(i=>item(i)&&num(i.q)));
}

document.addEventListener('change',async e=>{
 const el=e.target;
 if(el.id==='hdrAdmin'){admin=el.value;db.shop.admin=admin;await save();toast(`Admin bertugas: ${admin}`);return}
 if(el.type==='range'){await save();return}
 if(el.id==='logoMode'){db.shop.logoMode=el.value;await makeLogo();await save();render();return}
 if(el.id==='printMode'){db.shop.printMode=el.value;await save();render();return}
 const file=el.files?.[0];if(!file)return;
 try{
  if(el.id==='logo'){
   if(file.size>5e6)throw Error();
   db.shop.noLogo=false;db.shop.logoSrc=await trimLogo(file);await makeLogo();
  }else if(el.id==='restore'){
   if(file.size>5e6)throw Error();
   const j=JSON.parse(await file.text());
   if(j.app!=='roti93'||!valid(j.db))throw Error();
   if(!confirm('Ganti SEMUA data saat ini dengan isi backup?'))return;
   for(const[k,v]of Object.entries(db.seq))j.db.seq[k]=Math.max(v,j.db.seq[k]||0);
   db={...j.db};delete db.must;migrateShop();if(!db.shop.noLogo&&!db.shop.logo)await makeLogo().catch(()=>{});cart={};catFilter='all';
  }else return;
  await save();render();toast('Berhasil.');
 }catch{toast('File tidak valid atau terlalu besar.')}
});

// Mulai langsung ke dashboard + animasi splash logo-struk.png
async function init(){
 loadDB();
 render();
 if(!db.shop.noLogo&&!db.shop.logo){
  await makeLogo().catch(()=>{});
  if(db.shop.logo)save();
 }
 const sp=$('#splash');
 if(sp){
  const hide=()=>{if(sp.classList.contains('out'))return;sp.classList.add('out');setTimeout(()=>sp.remove(),480)};
  sp.addEventListener('click',hide,{once:true});
  setTimeout(hide,1350);
 }
}
init();
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js');
