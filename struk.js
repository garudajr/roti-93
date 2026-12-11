'use strict';
const DEF_FOOT='Terima kasih! Jangan lupa untuk kembali menikmati roti kami ya.';
const ORDERS=['Take Away','Delivery','Pre-Order'];
const MONTHS=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const rp=n=>'Rp'+Number(n).toLocaleString('id-ID');
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const fmtTime=sec=>{const d=new Date(sec*1000),p=n=>String(n).padStart(2,'0');return`${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${p(d.getHours())}.${p(d.getMinutes())}`};
function decB64u(str){
 const pad=str.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((str.length+3)%4);
 return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(pad),c=>c.charCodeAt(0))));
}
const paper=document.getElementById('paper');
document.getElementById('btnPdf').onclick=()=>window.print();

try{
 const hash=location.hash.slice(1);
 if(!hash)throw Error('Data struk tidak ditemukan.');
 const[ver,name,addr,wa,ig,footRaw,no,atSec,admin,cust,ordIdx,payIdx,paid,items]=decB64u(hash);
 if(ver!==1||!Array.isArray(items))throw Error('Format struk tidak valid.');
 const total=items.reduce((a,[,q,p])=>a+q*p,0);
 const foot=footRaw===1?DEF_FOOT:(footRaw||'');
 const order=ORDERS[ordIdx]||'Take Away';
 const isNon=payIdx===1;
 const waClean=String(wa||'').replace(/[^0-9]/g,'').replace(/^0/,'62');
 const igUser=String(ig||'').replace(/^@/,'');
 document.title=`Struk ${no} - ${name}`;

 paper.innerHTML=`
  <img src="./logo-struk.png" alt="Logo" class="logo">
  <h1 class="shop">${esc(name)}</h1>
  ${addr?`<p class="addr">${esc(addr)}</p>`:''}
  <hr>
  <table class="kv">
   <tr><td>No. Struk</td><td>:</td><td>${esc(no)}</td></tr>
   ${cust?`<tr><td>Pelanggan</td><td>:</td><td>${esc(cust)}</td></tr>`:''}
   <tr><td>Transaksi</td><td>:</td><td>${esc(fmtTime(atSec))}</td></tr>
   <tr><td>Admin</td><td>:</td><td>${esc(admin)}</td></tr>
  </table>
  <hr>
  <p class="order">${esc(order)}</p>
  <hr>
  ${items.map(([nm,q,p])=>`<div class="item"><div class="item-name">${esc(nm)}</div><div class="item-row"><span>${q} x ${rp(p)}</span><span>${rp(q*p)}</span></div></div>`).join('')}
  <hr>
  <table class="sum bold">
   <tr><td>Total</td><td>:</td><td>${rp(total)}</td></tr>
  </table>
  <hr>
  <table class="sum">
   ${isNon?`<tr><td>Non Tunai</td><td>:</td><td>${rp(total)}</td></tr>`:`<tr><td>Tunai</td><td>:</td><td>${rp(paid)}</td></tr><tr><td>Kembalian</td><td>:</td><td>${rp(Math.max(0,paid-total))}</td></tr>`}
  </table>
  ${foot?`<hr><p class="foot">${esc(foot)}</p>`:''}
  ${wa||ig?`<hr><table class="kv">
   ${wa?`<tr><td>WhatsApp</td><td>:</td><td><a href="https://wa.me/${esc(waClean)}" target="_blank" rel="noopener">${esc(wa)}</a></td></tr>`:''}
   ${ig?`<tr><td>Instagram</td><td>:</td><td><a href="https://instagram.com/${esc(igUser)}" target="_blank" rel="noopener">${esc(ig)}</a></td></tr>`:''}
  </table>`:''}
 `;
}catch{
 paper.innerHTML='<p class="center">Data E-Struk tidak valid atau tautan terpotong.</p>';
}
