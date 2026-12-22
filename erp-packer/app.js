(function(){
"use strict";
var KEY="kodepacker-proto-v2";
var STATUS={baik:{t:"Baik",c:"b-ok",tl:"Pertahankan. Beri apresiasi."},perhatian:{t:"Perhatian",c:"b-warn",tl:"Ingatkan, pantau pekan berikutnya."},peringatan:{t:"Peringatan",c:"b-ora",tl:"Pembinaan dan surat peringatan."},evaluasi:{t:"Evaluasi",c:"b-bad",tl:"Evaluasi kerja dan penempatan."},data_kurang:{t:"Data kurang",c:"b-mut",tl:"Belum dinilai, paket terlalu sedikit."}};
var JENIS={salah:"Salah barang",kurang:"Kurang isi",rusak:"Rusak"};
var S,UI={tab:"atur",kode:"",picker:"",cur:null,flash:null,periode:null,filterKode:"",range:"hari",unsel:{},admin:"Nina",lastAtur:null,lastPrint:null,scanMsg:null},CH=null;

function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function $(id){return document.getElementById(id)}
function pad(n){return n<10?"0"+n:""+n}
function ymd(d){return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())}
function ym(iso){return iso.slice(0,7)}
function tsAgo(min){var d=new Date(Date.now()-min*60000);return ymd(d)+"T"+pad(d.getHours())+":"+pad(d.getMinutes())+":"+pad(d.getSeconds())}
function nowIso(){return tsAgo(0)}
function msOf(iso){return new Date(iso).getTime()}
function fmtPct(n){return n.toFixed(2).replace(".",",")+"%"}
function fmt1(n){return n.toFixed(1).replace(".",",")}
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}
function load(){try{var r=localStorage.getItem(KEY);if(r)return JSON.parse(r)}catch(e){}return null}
function toast(m){var t=$("toast");t.textContent=m;t.className="on";clearTimeout(toast.h);toast.h=setTimeout(function(){t.className=""},3200)}
function pcs(o){return o.items.reduce(function(s,i){return s+i.qty},0)}
function srcOf(o){return o.tipe==="satuan"?o.dusId:o.keranjang}
function jBadge(o){return'<span class="badge '+(o.tipe==="satuan"?"b-info":"b-ok")+'">'+(o.tipe==="satuan"?"Satuan":"Bundling")+'</span>'}
function pkName(k){var p=S.packers.find(function(x){return x.kode===k});return p?p.nama:k}
function aggItems(list){var m={},ord=[];list.forEach(function(o){o.items.forEach(function(i){if(!m[i.sku]){m[i.sku]={sku:i.sku,nama:i.nama,qty:0,resi:0};ord.push(i.sku)}m[i.sku].qty+=i.qty;m[i.sku].resi++})});return ord.map(function(k){return m[k]})}

/* ---------- data contoh ---------- */
function rng(seed){var s=seed;return function(){s=(s*1664525+1013904223)%4294967296;return s/4294967296}}
function seed(){
  var r=rng(7),today=new Date(),day=today.getDate(),nh=today.getHours(),nm=today.getMinutes();
  var packers=[{kode:"A",nama:"Rina",aktif:true,hadir:true,bobot:1},{kode:"B",nama:"Dedi",aktif:true,hadir:true,bobot:1},{kode:"C",nama:"Sari",aktif:true,hadir:true,bobot:1},{kode:"D",nama:"Agus",aktif:true,hadir:true,bobot:1}];
  var pickers=[{nama:"Budi",aktif:true},{nama:"Joko",aktif:true},{nama:"Eko",aktif:true}];
  var admins=["Nina","Tia"],vol={A:420,B:380,C:350,D:290},spd={A:.9,B:1,C:1.15,D:1.05},logs=[],id=1,agg={};
  packers.forEach(function(p){for(var i=0;i<vol[p.kode];i++){
    var dd=1+Math.floor(r()*day),hmax=dd===day?Math.max(8,Math.min(17,nh)):16,hh=8+Math.floor(r()*(hmax-8+1));
    var mm=Math.floor(r()*(dd===day&&hh===nh?nm+1:60)),tgl=ymd(new Date(today.getFullYear(),today.getMonth(),dd));
    logs.push({id:id++,resi:"JP"+(1000000000+Math.floor(r()*8999999999)),kode:p.kode,tipe:r()<.55?"satuan":"bundling",waktu:tgl+"T"+pad(hh)+":"+pad(mm)+":00",koreksi:r()<.06?1:0,detik:Math.round((45+r()*r()*140)*spd[p.kode]),picker:pickers[Math.floor(r()*3)].nama});
    var k=tgl+"|"+hh;agg[k]=(agg[k]||0)+1;
  }});
  var ev=[],tg=0;
  Object.keys(agg).sort().forEach(function(k){
    var pt=k.split("|"),tgl=pt[0],h=+pt[1],n=agg[k],a1=admins[tg%2],a2=admins[(tg+1)%2],h0=Math.max(7,h-1),rem=n;tg++;
    ev.push({t:tgl+"T"+pad(h0)+":10:00",role:"admin",who:a1,aksi:"atur",n:n,pcs:0,sec:0});
    ev.push({t:tgl+"T"+pad(h0)+":20:00",role:"admin",who:a2,aksi:"cetak",n:n,pcs:0,sec:0});
    pickers.forEach(function(p,i){var m=i<2?Math.round(n/3):rem;rem-=m;if(m>0)ev.push({t:tgl+"T"+pad(h)+":05:00",role:"picker",who:p.nama,aksi:"pick",n:m,pcs:Math.round(m*1.7),sec:Math.round(m*(150+r()*150))})});
    ev.push({t:tgl+"T"+pad(h)+":50:00",role:"admin",who:a1,aksi:"scan",n:n,pcs:0,sec:0});
  });
  var kom=[],plan={A:["kurang"],B:["salah","salah","kurang","rusak","salah"],C:["salah","kurang","kurang","salah","rusak","salah","kurang","salah","rusak"],D:["rusak","kurang"]},kid=1;
  Object.keys(plan).forEach(function(k){var mine=logs.filter(function(l){return l.kode===k});plan[k].forEach(function(j){
    var l=mine[Math.floor(r()*mine.length)];kom.push({id:kid++,tgl:l.waktu.slice(0,10),resi:l.resi,kode:k,jenis:j,catatan:"",bukti:""});
  })});
  var orders=[],no=1;
  function mk(tipe,items,ex){var o={resi:"JP55"+("00000000"+(no++)).slice(-8),tipe:tipe,items:items,status:"baru",packer:null,picker:null,batch:null,t:{}};for(var k in ex)o[k]=ex[k];orders.push(o)}
  var NAT={sku:"NAT-200-GR-5018",nama:"Naturanest 200 Gr"},DUZ={sku:"DUZ-PUR-2705",nama:"Duzi Pure"},EXF={sku:"EXF-TON-5147",nama:"Exfoliating Toner"};
  [1,2,2,1,1].forEach(function(q){mk("satuan",[{sku:NAT.sku,nama:NAT.nama,qty:q}],{dusId:"DUS-01"})});
  [1,1,1,1].forEach(function(q){mk("satuan",[{sku:DUZ.sku,nama:DUZ.nama,qty:q}],{dusId:"DUS-02"})});
  [1,1,2].forEach(function(q){mk("satuan",[{sku:EXF.sku,nama:EXF.nama,qty:q}],{dusId:"DUS-03"})});
  var TP=[
    [{sku:"NUT-ESS-TON-4678",nama:"Nutrition Essence Toner",qty:1},{sku:"EXF-TON-5147",nama:"Exfoliating Toner",qty:1},{sku:"BOX-ESX",nama:"Box Essense + Exfloliating",qty:1}],
    [{sku:"DUZ-SKI-SAB-7827",nama:"Duzi Skin (Sabun Batang)",qty:2},{sku:"BOX-DUZI",nama:"Box Duzi Skin",qty:1}],
    [{sku:"NAT-100-GR-1245",nama:"Naturanest 100 Gr",qty:2},{sku:"BOX-MD100",nama:"Box Madu 100gr",qty:1}],
    [{sku:"QAH-MAD-0922",nama:"Qahira Madu",qty:1},{sku:"SEN-KAY-3124",nama:"Sendok Kayu",qty:1},{sku:"BOX-MDSDK",nama:"Box Madu + Sendok",qty:1}]
  ];
  for(var i=0;i<24;i++)mk("bundling",JSON.parse(JSON.stringify(TP[i%4])),{keranjang:"KRJ-"+pad(i+1)});
  var dus=[{id:"DUS-01",sku:NAT.sku,nama:NAT.nama,qtyAwal:7,qtySisa:7,resiTotal:5,resiSelesai:0},{id:"DUS-02",sku:DUZ.sku,nama:DUZ.nama,qtyAwal:5,qtySisa:5,resiTotal:4,resiSelesai:0},{id:"DUS-03",sku:EXF.sku,nama:EXF.nama,qtyAwal:4,qtySisa:4,resiTotal:3,resiSelesai:0}];
  S={packers:packers,pickers:pickers,admins:admins,orders:orders,dus:dus,logs:logs,ev:ev,komplain:kom,tindak:[],nextLog:id,nextKom:kid,nextBatch:1,cfg:{ambang:[0.5,1,2],minPaket:50,hitung:{salah:true,kurang:true,rusak:true},alokasi:{metode:"resi",hanyaHadir:true}}};
  alokasi(orders.slice(0,28),"Nina",tsAgo(95));
  cetak(null,"Tia",tsAgo(80),orders.slice(0,20));
  var bs=[];orders.forEach(function(o){if(o.batch&&bs.indexOf(o.batch)<0)bs.push(o.batch)});
  pickSelesai(bs[0],tsAgo(52));pickSelesai(bs[1],tsAgo(47));
  var ready=orders.filter(function(o){return o.status==="picked"&&o.tipe==="bundling"}).slice(0,4);
  ready.forEach(function(o,i){packOrder(o,0,60+i*17,tsAgo(40-i*6))});
  keluar(ready[0],"Nina",tsAgo(20));keluar(ready[1],"Tia",tsAgo(18));
  return S;
}

/* ---------- logika alur ---------- */
var AKTIF=["dibagi","dicetak","picked"];
function beban(k){var m=S.cfg.alokasi.metode;return S.orders.filter(function(o){return o.packer===k&&AKTIF.indexOf(o.status)>=0}).reduce(function(s,o){return s+(m==="pcs"?pcs(o):1)},0)}
function kandidat(){return S.packers.filter(function(p){return p.aktif&&p.bobot>0&&(!S.cfg.alokasi.hanyaHadir||p.hadir)})}
function alokasi(list,admin,at){
  var cand=kandidat();if(!cand.length)return{err:"Tidak ada packer aktif yang hadir. Atur di Pengaturan Packer."};
  var tally={},n=0;
  list.forEach(function(o){var best=null,bv=1e12;cand.forEach(function(p){var v=beban(p.kode)/p.bobot;if(v<bv-1e-9){bv=v;best=p}});
    o.packer=best.kode;o.status="dibagi";o.t.dibagi=at;o.adminAtur=admin;tally[best.kode]=(tally[best.kode]||0)+1;n++});
  S.ev.push({t:at,role:"admin",who:admin,aksi:"atur",n:n,pcs:0,sec:0});
  return{n:n,tally:tally};
}
function simulate(list){
  var cand=kandidat(),loads={},add={},m=S.cfg.alokasi.metode;
  cand.forEach(function(p){loads[p.kode]=beban(p.kode);add[p.kode]=0});
  if(!cand.length)return{cand:cand,loads:loads,add:add};
  list.forEach(function(o){var best=null,bv=1e12;cand.forEach(function(p){var v=loads[p.kode]/p.bobot;if(v<bv-1e-9){bv=v;best=p}});var w=m==="pcs"?pcs(o):1;loads[best.kode]+=w;add[best.kode]+=1});
  return{cand:cand,loads:loads,add:add};
}
function leastPicker(){
  var ps=S.pickers.filter(function(p){return p.aktif});if(!ps.length)return"-";
  var best=null,bv=1e9;ps.forEach(function(p){var v=S.orders.filter(function(o){return o.picker===p.nama&&o.status==="dicetak"}).length;if(v<bv){bv=v;best=p}});return best.nama;
}
function newBatch(){var d=new Date();return"PL-"+pad(d.getMonth()+1)+pad(d.getDate())+"-"+pad(S.nextBatch++)}
function cetak(kode,admin,at,only){
  var list=S.orders.filter(function(o){return o.status==="dibagi"&&(!kode||o.packer===kode)&&(!only||only.indexOf(o)>=0)});
  var by={},keys=[];list.forEach(function(o){if(!by[o.packer]){by[o.packer]=[];keys.push(o.packer)}by[o.packer].push(o)});
  var out=[];
  keys.sort().forEach(function(k){var pk=leastPicker(),b=newBatch();by[k].forEach(function(o){o.status="dicetak";o.t.dicetak=at;o.adminCetak=admin;o.picker=pk;o.batch=b});out.push({kode:k,batch:b,picker:pk,list:by[k]})});
  if(list.length)S.ev.push({t:at,role:"admin",who:admin,aksi:"cetak",n:list.length,pcs:0,sec:0});
  return out;
}
function pickSelesai(batch,at){
  var list=S.orders.filter(function(o){return o.batch===batch&&o.status==="dicetak"});if(!list.length)return 0;
  var t0=Math.min.apply(null,list.map(function(o){return msOf(o.t.dicetak)}));
  list.forEach(function(o){o.status="picked";o.t.picked=at});
  S.ev.push({t:at,role:"picker",who:list[0].picker,aksi:"pick",n:list.length,pcs:list.reduce(function(s,o){return s+pcs(o)},0),sec:Math.max(30,Math.round((msOf(at)-t0)/1000))});
  return list.length;
}
function packOrder(o,koreksi,detik,at){
  o.status="packed";o.t.packed=at;
  S.logs.push({id:S.nextLog++,resi:o.resi,kode:o.packer,tipe:o.tipe,waktu:at,koreksi:koreksi>0?1:0,detik:detik,picker:o.picker});
  var msg="Paket siap scan keluar.";
  if(o.tipe==="satuan"){
    var d=S.dus.find(function(x){return x.id===o.dusId});d.qtySisa-=pcs(o);d.resiSelesai++;
    if(d.resiSelesai===d.resiTotal)msg=d.qtySisa===0?"Paket siap. "+d.id+" kosong, semua isi sesuai.":"Resi di "+d.id+" habis tetapi dus tidak kosong. Periksa paket yang salah isi.";
  }
  return msg;
}
function keluar(o,oleh,at){o.status="keluar";o.t.keluar=at;o.keluarOleh=oleh;S.ev.push({t:at,role:"admin",who:oleh,aksi:"scan",n:1,pcs:0,sec:0})}

/* ---------- rekap ---------- */
function bulanLog(resi){var l=S.logs.find(function(x){return x.resi===resi});return l?ym(l.waktu):null}
function statusOf(total,pct){if(total<S.cfg.minPaket)return"data_kurang";var a=S.cfg.ambang;return pct<a[0]?"baik":pct<a[1]?"perhatian":pct<a[2]?"peringatan":"evaluasi"}
function rekap(per){
  return S.packers.map(function(p){
    var total=S.logs.filter(function(l){return l.kode===p.kode&&ym(l.waktu)===per}).length,e={salah:0,kurang:0,rusak:0};
    S.komplain.forEach(function(k){if(k.kode===p.kode&&(bulanLog(k.resi)||ym(k.tgl))===per)e[k.jenis]++});
    var n=0;Object.keys(e).forEach(function(j){if(S.cfg.hitung[j])n+=e[j]});
    var pct=total?n*100/total:0;
    return{p:p,total:total,e:e,n:n,pct:pct,st:statusOf(total,pct),tl:S.tindak.find(function(t){return t.bulan===per&&t.kode===p.kode})};
  });
}
function periodeList(){var s={};S.logs.forEach(function(l){s[ym(l.waktu)]=1});s[ym(ymd(new Date()))]=1;return Object.keys(s).sort().reverse()}

/* ---------- navigasi ---------- */
var PAGES={atur:["Atur Kirim","Proses Atur Kirim. Setiap resi otomatis dibagi ke packer, admin tidak membagi manual."],cetak:["Cetak Label","Cetak resi dan packing list per packer. Kode packer sudah tercetak di resi."],pick:["Picking","Picker mengambil barang sesuai packing list, lalu menandai selesai."],pack:["Packing","Packer memproses resi miliknya: cek isi, packing, lakban."],scan:["Scan Barang Keluar","Proses terakhir. Hanya resi yang sudah dipacking yang boleh keluar."],dus:["Dus Satuan","Pantau dus besar per SKU: sisa resi dan sisa isi."],pantau:["Pantauan Gudang","Beban kerja dan kinerja admin, picker, dan packer."],log:["Log Kesalahan","Catat komplain salah, kurang, atau rusak berdasarkan kode di resi."],rekap:["Rekap Packer","Jumlah dan persen kesalahan per packer, status, dan tindak lanjut."],set:["Pengaturan Packer","Master packer dan picker, kehadiran, bobot, aturan pembagian, ambang status."],spek:["Catatan Integrasi","Untuk tim dev: skema database dan endpoint yang disarankan."]};
function cnt(st){return S.orders.filter(function(o){return o.status===st}).length}
function renderNav(){
  var NAV=[["f","Pesanan"],["f","Perlu Tindakan","406"],["atur","Atur Kirim","chg",cnt("baru")],["cetak","Cetak Label","chg",cnt("dibagi")],["f","Jemput Ulang"],["scan","Scan","chg",cnt("packed")],["f","Data Dropship","1"],["pick","Picking","new",cnt("dicetak")],["pack","Packing","new",cnt("picked")],["dus","Dus Satuan","new"],["pantau","Pantauan Gudang","new"],["log","Log Kesalahan","new"],["rekap","Rekap Packer","new"],["set","Pengaturan Packer","new"]];
  var h='<button class="nitem" data-act="fake">&#9679; Beranda</button><button class="nitem" data-act="fake">&#9679; Layar Pantau</button><div class="ngrp"><span>Barang Keluar</span><span>&#8963;</span></div>';
  NAV.forEach(function(n){
    var on=UI.tab===n[0]?" on":"",c=n[3]?'<span class="c">'+n[3]+'</span>':n[2]&&n[2].length<=4&&n[2]!=="chg"&&n[2]!=="new"?'<span class="c">'+n[2]+'</span>':"";
    if(n[0]==="f")h+='<button class="nitem cnt" data-act="fake">'+n[1]+(n[2]?'<span class="c">'+n[2]+'</span>':"")+'</button>';
    else h+='<button class="nitem '+n[2]+on+'" data-tab="'+n[0]+'">'+n[1]+c+'<span class="tag">'+(n[2]==="new"?"BARU":"DIUBAH")+'</span></button>';
  });
  h+='<div class="ngrp"><span>Barang Masuk</span><span>&#8963;</span></div>';
  ["Perencanaan PO","Purchase Order","Buat PO","Penerimaan","Quality Control"].forEach(function(x){h+='<button class="nitem" data-act="fake">'+x+'</button>'});
  h+='<button class="nitem dev'+(UI.tab==="spek"?" on":"")+'" data-tab="spek">Catatan integrasi (dev)</button>';
  $("nav").innerHTML=h;
}
function render(){
  renderNav();var pg=PAGES[UI.tab];
  $("crumb").innerHTML='WMS &rsaquo; '+(UI.tab==="spek"?"Dev":"Barang Keluar")+' &rsaquo; <b>'+esc(pg[0])+'</b>';
  $("phead").innerHTML='<h1>'+esc(pg[0])+'</h1><p>'+esc(pg[1])+'</p>';
  var f={atur:vAtur,cetak:vCetak,pick:vPick,pack:vPack,scan:vScan,dus:vDus,pantau:vPantau,log:vLog,rekap:vRekap,set:vSet,spek:vSpek}[UI.tab];
  $("view").innerHTML=f();
  if(UI.tab==="pantau")bindChart();
}
function adminSel(){return'<label class="f" style="margin:0;max-width:200px">Masuk sebagai admin<select data-act="admin">'+S.admins.map(function(a){return'<option'+(a===UI.admin?" selected":"")+'>'+esc(a)+'</option>'}).join("")+'</select></label>'}

/* ---------- Atur Kirim ---------- */
function vAtur(){
  var baru=S.orders.filter(function(o){return o.status==="baru"}),sel=baru.filter(function(o){return!UI.unsel[o.resi]}),sim=simulate(sel);
  var rows=baru.map(function(o){return'<tr><td><input type="checkbox" data-act="selAtur" data-v="'+o.resi+'" '+(UI.unsel[o.resi]?"":"checked")+' aria-label="Pilih '+o.resi+'"></td><td>'+o.resi+'</td><td>'+jBadge(o)+'</td><td class="mut">'+esc(srcOf(o))+'</td><td class="n">'+pcs(o)+'</td></tr>'}).join("");
  var left='<div class="card"><div style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;flex-wrap:wrap"><div><h2>Pesanan siap diatur kirim ('+baru.length+')</h2><span class="mut">Pilih resi lalu proses. Pembagian ke packer berjalan otomatis.</span></div>'+adminSel()+'</div>'
   +(baru.length?'<div class="scroll" style="margin-top:8px;max-height:360px;overflow-y:auto"><table><thead><tr><th></th><th>Resi</th><th>Jalur</th><th>Dus / keranjang</th><th class="n">Pcs</th></tr></thead><tbody>'+rows+'</tbody></table></div><div class="row" style="margin-top:12px"><button class="btn pri" data-act="doAtur" style="flex:0 0 auto">Proses Atur Kirim ('+sel.length+')</button><button class="btn" data-act="selAll" style="flex:0 0 auto">Pilih semua</button></div>':'<p class="mut">Tidak ada pesanan baru. Klik "Reset data contoh" untuk mengulang.</p>')+'</div>';
  var res="";
  if(UI.lastAtur){res='<div class="note b-ok" style="margin-top:14px"><b>'+UI.lastAtur.n+' resi dibagi otomatis.</b> '+Object.keys(UI.lastAtur.tally).sort().map(function(k){return esc(k)+": "+UI.lastAtur.tally[k]}).join(" &middot; ")+'. Lanjut ke <b>Cetak Label</b>.</div>'}
  var A=S.cfg.alokasi,mx=Math.max.apply(null,sim.cand.map(function(p){return sim.loads[p.kode]+sim.add[p.kode]}).concat([1]));
  var prev=sim.cand.length?sim.cand.map(function(p){var b=beban(p.kode),a=sim.add[p.kode];return'<div class="wl"><div class="nm"><b>'+esc(p.kode)+'</b> '+esc(p.nama)+(p.bobot!==1?'<small>bobot '+p.bobot+'</small>':"")+'</div><div class="seg" aria-hidden="true"><i style="width:'+(b*100/mx)+'%;background:var(--st3)"></i><i style="width:'+(a*100/mx)+'%;background:var(--acc)"></i></div><div class="tot">+'+a+'</div></div>'}).join(""):'<div class="note b-bad">Tidak ada packer aktif yang hadir.</div>';
  var right='<div class="card"><h3>Perkiraan pembagian otomatis</h3><div class="leg"><span><b style="background:var(--st3)"></b>Antrean sekarang</span><span><b style="background:var(--acc)"></b>Resi baru</span></div>'+prev+'<p class="hint">Metode: berdasarkan jumlah '+(A.metode==="pcs"?"pcs":"resi")+'. '+(A.hanyaHadir?"Hanya packer yang hadir hari ini. ":"")+'Bobot packer ikut diperhitungkan. Ubah di Pengaturan Packer.</p></div>';
  return'<div class="grid g2"><div>'+left+res+'</div><div>'+right+'</div></div>';
}

/* ---------- Cetak ---------- */
function vCetak(){
  var dib=S.orders.filter(function(o){return o.status==="dibagi"}),by={};dib.forEach(function(o){(by[o.packer]=by[o.packer]||[]).push(o)});
  var cards=Object.keys(by).sort().map(function(k){var l=by[k],sa=l.filter(function(o){return o.tipe==="satuan"}).length;
    return'<div class="card"><div style="display:flex;gap:12px;align-items:center"><div style="font-size:34px;font-weight:800;border:2px solid var(--acc);padding:0 12px">'+esc(k)+'</div><div><b>'+esc(pkName(k))+'</b><div class="mut">'+l.length+' resi ('+sa+' satuan, '+(l.length-sa)+' bundling), '+l.reduce(function(s,o){return s+pcs(o)},0)+' pcs</div></div></div><button class="btn pri" style="margin-top:12px;width:100%" data-act="doCetak" data-v="'+esc(k)+'">Cetak resi + packing list</button></div>'}).join("");
  var h='<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;flex-wrap:wrap;margin-bottom:12px">'+adminSel()+(dib.length?'<button class="btn pri" data-act="doCetak" data-v="">Cetak semua ('+dib.length+' resi)</button>':"")+'</div>';
  h+=cards?'<div class="grid g3">'+cards+'</div>':'<div class="card"><p class="mut" style="margin:0">Tidak ada resi yang menunggu cetak. Proses Atur Kirim dulu, atau reset data contoh.</p></div>';
  if(UI.lastPrint&&UI.lastPrint.length){
    var first=UI.lastPrint[0].list[0];
    h+='<h3 style="margin-top:18px">Hasil cetak (contoh tampilan kertas)</h3><div class="grid g2"><div class="paper"><h4>Contoh label resi</h4><div class="lbl"><div><div style="font-size:11px;color:#555">No. resi</div><b style="font-size:16px">'+esc(first.resi)+'</b><div style="margin-top:8px">'+esc(first.items.map(function(i){return i.nama+" x"+i.qty}).join(", "))+'</div><div style="margin-top:6px;color:#555">Kode packer di pojok kanan atas, tidak perlu ditulis tangan.</div></div><div class="kd">'+esc(first.packer)+'</div></div><div class="bars"></div></div><div class="grid">'
     +UI.lastPrint.map(function(b){var ag=aggItems(b.list);return'<div class="paper"><h4>Packing List '+esc(b.batch)+'</h4><div style="margin-bottom:6px">Packer <b>'+esc(b.kode)+'</b> ('+esc(pkName(b.kode))+') &middot; Picker <b>'+esc(b.picker)+'</b> &middot; '+b.list.length+' resi</div><table><thead><tr><th>SKU</th><th>Produk</th><th class="n">Qty</th><th class="n">Resi</th></tr></thead><tbody>'+ag.map(function(i){return'<tr><td>'+esc(i.sku)+'</td><td>'+esc(i.nama)+'</td><td class="n">'+i.qty+'</td><td class="n">'+i.resi+'</td></tr>'}).join("")+'</tbody></table></div>'}).join("")+'</div></div>';
  }
  var bt={},ks=[];S.orders.forEach(function(o){if(o.batch){if(!bt[o.batch]){bt[o.batch]={b:o.batch,k:o.packer,p:o.picker,n:0,d:0};ks.push(o.batch)}bt[o.batch].n++;if(o.status!=="dicetak")bt[o.batch].d++}});
  if(ks.length)h+='<div class="card" style="margin-top:18px"><h3>Packing list hari ini</h3><div class="scroll"><table><thead><tr><th>No.</th><th>Packer</th><th>Picker</th><th class="n">Resi</th><th>Status</th></tr></thead><tbody>'+ks.map(function(k){var b=bt[k];return'<tr><td>'+esc(b.b)+'</td><td><b>'+esc(b.k)+'</b> '+esc(pkName(b.k))+'</td><td>'+esc(b.p)+'</td><td class="n">'+b.n+'</td><td>'+(b.d===b.n?'<span class="badge b-ok">Picking selesai</span>':'<span class="badge b-info">Menunggu picking</span>')+'</td></tr>'}).join("")+'</tbody></table></div></div>';
  return h;
}

/* ---------- Picking ---------- */
function vPick(){
  var chips=S.pickers.filter(function(p){return p.aktif}).map(function(p){var n=S.orders.filter(function(o){return o.picker===p.nama&&o.status==="dicetak"}).length;return'<button class="chip" data-act="pickPicker" data-v="'+esc(p.nama)+'" aria-pressed="'+(UI.picker===p.nama)+'"><b style="font-size:16px">'+esc(p.nama)+'</b>'+n+' resi antre</button>'}).join("");
  var h='<div class="card"><h3>Pilih nama picker</h3><div class="chips">'+chips+'</div></div>';
  if(!UI.picker)return h;
  var mine=S.orders.filter(function(o){return o.picker===UI.picker&&o.status==="dicetak"}),bt={},ks=[];
  mine.forEach(function(o){if(!bt[o.batch]){bt[o.batch]=[];ks.push(o.batch)}bt[o.batch].push(o)});
  h+='<div style="margin-top:14px" class="grid g2">'+(ks.length?ks.map(function(b){var l=bt[b],ag=aggItems(l);return'<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><h2>'+esc(b)+'</h2><span class="badge b-info">Untuk packer '+esc(l[0].packer)+'</span></div><div class="mut">'+l.length+' resi, '+l.reduce(function(s,o){return s+pcs(o)},0)+' pcs</div><ul class="items">'+ag.map(function(i){return'<li><div>'+esc(i.nama)+'<div class="mut" style="font-size:12px">'+esc(i.sku)+' &middot; '+i.resi+' resi</div></div><span class="q">x'+i.qty+'</span></li>'}).join("")+'</ul><button class="btn pri" data-act="doPick" data-v="'+esc(b)+'">Selesai ambil</button></div>'}).join(""):'<div class="card"><p class="mut" style="margin:0">Tidak ada packing list untuk '+esc(UI.picker)+'. Cetak di menu Cetak Label.</p></div>')+'</div>';
  return h;
}

/* ---------- Packing ---------- */
var STEPS=["Ambil resi","Cek kode label","Cek isi","Packing & lakban","Siap scan keluar"];
function curStep(){var c=UI.cur;if(!c)return 0;if(c.done)return 5;if(c.cekOk)return 3;if(c.labelOk)return 2;return 1}
function vPack(){
  var act=S.packers.filter(function(p){return p.aktif});
  var chips=act.map(function(p){var n=S.orders.filter(function(o){return o.packer===p.kode&&o.status==="picked"}).length;return'<button class="chip" data-act="pickKode" data-v="'+esc(p.kode)+'" aria-pressed="'+(UI.kode===p.kode)+'"><b>'+esc(p.kode)+'</b>'+esc(p.nama)+' &middot; '+n+'</button>'}).join("");
  var mine=UI.kode?S.orders.filter(function(o){return o.packer===UI.kode&&o.status==="picked"}):[],soon=UI.kode?S.orders.filter(function(o){return o.packer===UI.kode&&(o.status==="dicetak"||o.status==="dibagi")}).length:0;
  var q=!UI.kode?'<p class="mut">Pilih kode packer untuk melihat antrean.</p>':mine.length?mine.map(function(o){return'<button data-act="load" data-v="'+o.resi+'">'+jBadge(o)+'<span>'+o.resi+'</span><span class="mut" style="margin-left:auto">'+esc(srcOf(o))+'</span></button>'}).join(""):'<p class="mut">Belum ada resi siap packing.</p>';
  var left='<div class="card"><h2>Packing per resi</h2><p class="mut" style="margin:0 0 12px">Resi sudah dibagi otomatis. Packer hanya memproses resi miliknya.</p><h3>1. Pilih kode packer</h3><div class="chips">'+chips+'</div>'
   +'<div class="row" style="margin-top:14px"><label class="f" style="flex:3 1 220px;margin:0">Scan atau ketik nomor resi<input id="resi" autocomplete="off" placeholder="mis. JP5500000013" value="'+esc(UI.cur?UI.cur.resi:"")+'"></label><button class="btn pri" data-act="scanResi" style="flex:0 0 auto">Ambil resi</button></div>'
   +(UI.flash?'<div class="note b-bad">'+esc(UI.flash)+'</div>':"")+'</div>'+orderCard();
  var right='<div class="card"><h3>Antrean '+(UI.kode?esc(UI.kode)+" ("+mine.length+" siap packing)":"")+'</h3><div class="q-list">'+q+'</div>'+(UI.kode&&soon?'<p class="hint">'+soon+' resi lagi sedang dicetak atau di-picking.</p>':"")+'</div>';
  return'<div class="grid g2"><div class="grid" style="align-content:start">'+left+'</div><div>'+right+'</div></div>';
}
function orderCard(){
  var c=UI.cur;if(!c)return"";
  var o=S.orders.find(function(x){return x.resi===c.resi}),st=curStep();
  var steps='<ol class="steps">'+STEPS.map(function(s,i){return'<li class="'+(i<st?"done":i===st?"now":"")+'">'+(i+1)+'. '+s+'</li>'}).join("")+'</ol>';
  var src=o.tipe==="satuan"?'Satuan: dari dus <b>'+esc(o.dusId)+'</b> di tengah meja':'Bundling: dari keranjang <b>'+esc(o.keranjang)+'</b>';
  var h='<div class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><h2>Resi '+esc(o.resi)+'</h2><span class="mut">'+src+' &middot; picker '+esc(o.picker)+'</span></div><span class="badge '+(c.koreksiMode?"b-warn":c.done?"b-ok":"b-info")+'">'+(c.koreksiMode?"Koreksi":c.done?"Siap scan keluar":"Sedang diproses")+'</span></div>'+steps;
  if(c.done)return h+'<div class="note b-ok"><b>Paket selesai dipacking.</b> Kode '+esc(c.kode)+(c.koreksi?', '+c.koreksi+' kali koreksi':"")+'. Serahkan ke Scan Barang Keluar.</div><button class="btn pri" data-act="next">Resi berikutnya</button></div>';
  h+='<div class="kodebox"><div class="big">'+esc(o.packer)+'</div><div><b>Kode di pojok label harus '+esc(o.packer)+'.</b><br><span style="font-size:13px">Kode tercetak otomatis saat Cetak Label.</span></div></div><label style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><input type="checkbox" style="width:auto" data-act="labelOk" '+(c.labelOk?"checked":"")+'> Kode di label sesuai ('+esc(o.packer)+')</label>';
  h+='<h3 style="margin-top:14px">Isi sesuai resi?</h3><ul class="items">'+o.items.map(function(it,i){return'<li><input type="checkbox" data-act="cek" data-i="'+i+'" '+(c.cek[i]?"checked":"")+' aria-label="'+esc(it.nama)+'"><div>'+esc(it.nama)+'<div class="mut" style="font-size:12px">'+esc(it.sku)+'</div></div><span class="q">x'+it.qty+'</span></li>'}).join("")+'</ul>';
  var all=o.items.every(function(_,i){return c.cek[i]});
  if(c.koreksiMode)h+='<div class="note b-warn"><b>Koreksi barang</b> sesuai resi, lalu cek ulang dari awal.</div><button class="btn pri" data-act="recheck">Sudah dikoreksi, cek ulang</button>';
  else if(!c.cekOk)h+='<div class="row"><button class="btn pri" data-act="ya" '+(all&&c.labelOk?"":"disabled")+'>Ya, isi sesuai</button><button class="btn bad" data-act="tidak">Tidak sesuai</button></div>'+(all&&c.labelOk?"":'<p class="stepnote">Centang kode label dan semua item untuk memilih "Ya".</p>');
  else h+='<div class="note b-ok">Isi sesuai. Lanjut packing dan lakban.</div><button class="btn pri" data-act="selesai">Selesai packing dan lakban</button>';
  return h+'</div>';
}
function doScan(raw){
  var r=(raw||"").trim();UI.flash=null;
  if(!UI.kode){UI.flash="Pilih kode packer dulu.";render();return}
  if(!r){UI.flash="Isi nomor resi.";render();return}
  var o=S.orders.find(function(x){return x.resi===r});UI.cur=null;
  if(!o)UI.flash="Resi "+r+" tidak ditemukan.";
  else if(o.status==="baru")UI.flash="Resi belum diatur kirim.";
  else if(o.packer!==UI.kode)UI.flash="Resi ini dibagi ke packer "+o.packer+" ("+pkName(o.packer)+"). Serahkan ke dia.";
  else if(o.status==="dibagi")UI.flash="Resi belum dicetak oleh admin.";
  else if(o.status==="dicetak")UI.flash="Barang belum selesai di-picking oleh "+o.picker+" (packing list "+o.batch+").";
  else if(o.status==="packed"||o.status==="keluar")UI.flash="Resi sudah dipacking. Satu resi hanya bisa dipacking sekali.";
  else UI.cur={resi:r,kode:UI.kode,labelOk:false,cek:o.items.map(function(){return false}),cekOk:false,koreksiMode:false,koreksi:0,done:false,mulai:Date.now()};
  render();
}
function finishPack(){
  var c=UI.cur,o=S.orders.find(function(x){return x.resi===c.resi});if(o.status!=="picked")return;
  var msg=packOrder(o,c.koreksi,Math.max(1,Math.round((Date.now()-c.mulai)/1000)),nowIso());
  c.done=true;save();render();toast(msg);
}

/* ---------- Scan keluar ---------- */
function vScan(){
  var rdy=S.orders.filter(function(o){return o.status==="packed"}),out=S.orders.filter(function(o){return o.status==="keluar"}).sort(function(a,b){return a.t.keluar<b.t.keluar?1:-1}).slice(0,8);
  var q=rdy.length?rdy.map(function(o){return'<button data-act="loadK" data-v="'+o.resi+'">'+jBadge(o)+'<span>'+o.resi+'</span><span class="mut" style="margin-left:auto">kode '+esc(o.packer)+'</span></button>'}).join(""):'<p class="mut">Belum ada paket yang selesai dipacking.</p>';
  var m=UI.scanMsg;
  var left='<div class="card"><h2>Scan barang keluar</h2><p class="mut" style="margin:0 0 12px">Scan resi di paket. Sistem hanya menerima resi yang sudah dipacking.</p>'+adminSel()
   +'<div class="row" style="margin-top:12px"><label class="f" style="flex:3 1 220px;margin:0">Scan atau ketik nomor resi<input id="resiK" autocomplete="off" placeholder="mis. JP5500000001"></label><button class="btn pri" data-act="scanKeluar" style="flex:0 0 auto">Keluarkan</button></div>'
   +(m?'<div class="note '+(m.ok?"b-ok":"b-bad")+'">'+esc(m.text)+'</div>':"")+'</div>'
   +'<div class="card" style="margin-top:14px"><h3>Terakhir keluar</h3>'+(out.length?'<table><tbody>'+out.map(function(o){return'<tr><td>'+o.resi+'</td><td>kode <b>'+esc(o.packer)+'</b></td><td class="mut">'+o.t.keluar.slice(11,16)+' &middot; '+esc(o.keluarOleh)+'</td></tr>'}).join("")+'</tbody></table>':'<p class="mut" style="margin:0">Belum ada.</p>')+'</div>';
  return'<div class="grid g2"><div>'+left+'</div><div class="card"><h3>Siap keluar ('+rdy.length+')</h3><div class="q-list">'+q+'</div></div></div>';
}
function doScanKeluar(raw){
  var r=(raw||"").trim(),o=S.orders.find(function(x){return x.resi===r});
  if(!r){UI.scanMsg={ok:false,text:"Isi nomor resi."}}
  else if(!o)UI.scanMsg={ok:false,text:"Resi "+r+" tidak ditemukan."};
  else if(o.status==="packed"){keluar(o,UI.admin,nowIso());UI.scanMsg={ok:true,text:"Resi "+r+" keluar. Dipacking oleh kode "+o.packer+" ("+pkName(o.packer)+")."};save()}
  else{var why={baru:"belum diatur kirim",dibagi:"belum dicetak",dicetak:"belum selesai picking",picked:"belum dipacking oleh packer "+o.packer,keluar:"sudah keluar pada "+(o.t.keluar||"").slice(11,16)}[o.status];UI.scanMsg={ok:false,text:"Ditolak: resi "+r+" "+why+"."}}
  render();var i=$("resiK");if(i)i.focus();
}

/* ---------- Dus ---------- */
function vDus(){
  var cards=S.dus.map(function(d){
    var rem=d.resiTotal-d.resiSelesai,fin=rem===0,pct=d.resiTotal?d.resiSelesai*100/d.resiTotal:0,badge,msg;
    if(!fin){badge='<span class="badge b-info">Berjalan</span>';msg='<span class="mut">Sisa '+rem+' resi. Isi dus sekarang '+d.qtySisa+' pcs.</span>'}
    else if(d.qtySisa===0){badge='<span class="badge b-ok">Dus kosong</span>';msg='<span class="mut">Resi habis dan dus kosong. Semua isi sesuai.</span>'}
    else{badge='<span class="badge b-bad">Periksa</span>';msg='<div class="note b-bad" style="margin:6px 0 0">Resi habis tetapi dus '+(d.qtySisa>0?"masih berisi "+d.qtySisa+" pcs":"kurang "+(-d.qtySisa)+" pcs")+'. <b>Periksa paket yang salah isi</b> ('+(d.qtySisa>0?"ada paket yang isinya kurang":"ada paket yang isinya berlebih")+').</div>'}
    return'<div class="card"><div style="display:flex;justify-content:space-between;gap:8px"><h2>'+esc(d.id)+'</h2>'+badge+'</div><div>'+esc(d.nama)+' <span class="mut">'+esc(d.sku)+'</span></div><div class="bar"><i style="width:'+pct+'%"></i></div><div style="font-size:13px">'+d.resiSelesai+' dari '+d.resiTotal+' resi selesai. Isi awal '+d.qtyAwal+' pcs.</div>'+msg+'</div>';
  }).join("");
  return'<p class="mut" style="margin:0 0 12px">Satu dus berisi satu SKU, semua packer mengambil dari dus yang sama. Saat resi habis, dus harus kosong.</p><div class="grid g3">'+cards+'</div>';
}

/* ---------- Pantauan ---------- */
function rangeStart(){var d=new Date();if(UI.range==="7")d.setDate(d.getDate()-6);else if(UI.range==="bulan")d.setDate(1);return ymd(d)}
function inR(iso){return iso.slice(0,10)>=rangeStart()}
function mnt(sec,n){return n?fmt1(sec/n/60)+" mnt":"-"}
function vPantau(){
  var rs=[["hari","Hari ini"],["7","7 hari"],["bulan","Bulan ini"]];
  var h='<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px"><span class="hint">Alur dan beban kerja menampilkan kondisi sekarang. Tabel kinerja mengikuti periode.</span><div class="seg2" role="group" aria-label="Periode">'+rs.map(function(x){return'<button data-act="range" data-v="'+x[0]+'" aria-pressed="'+(UI.range===x[0])+'">'+x[1]+'</button>'}).join("")+'</div></div>';
  var F=[["baru","Menunggu Atur Kirim"],["dibagi","Dibagi, belum cetak"],["dicetak","Di picking"],["picked","Siap packing"],["packed","Siap scan keluar"],["keluar","Sudah keluar"]];
  h+='<h3>Alur resi sekarang</h3><div class="tiles">'+F.map(function(f){return'<div class="tile"><div class="v">'+cnt(f[0])+'</div><div class="l">'+f[1]+'</div></div>'}).join("")+'</div>';
  /* beban */
  var ps=S.packers.filter(function(p){return p.aktif}),rows=ps.map(function(p){var o=S.orders.filter(function(x){return x.packer===p.kode});return{p:p,a:o.filter(function(x){return x.status==="dibagi"}).length,b:o.filter(function(x){return x.status==="dicetak"}).length,c:o.filter(function(x){return x.status==="picked"}).length}});
  var mx=Math.max.apply(null,rows.map(function(r){return r.a+r.b+r.c}).concat([1]));
  var act=rows.filter(function(r){return r.p.hadir}).map(function(r){return{k:r.p.kode,t:r.a+r.b+r.c}}).sort(function(x,y){return y.t-x.t}),warn="";
  if(act.length>1){var hi=act[0],lo=act[act.length-1];warn=(hi.t>=3&&hi.t>=1.5*lo.t)?'<div class="note b-warn" style="margin:8px 0 0"><b>Beban tidak seimbang.</b> Packer '+hi.k+' punya '+hi.t+' resi, packer '+lo.k+' hanya '+lo.t+'. Periksa bobot dan kehadiran.</div>':'<div class="note b-ok" style="margin:8px 0 0">Beban antar packer merata.</div>'}
  h+='<div class="card" style="margin-top:14px"><h3>Beban kerja packer (antrean belum selesai)</h3><div class="leg"><span><b style="background:var(--st1)"></b>Belum cetak</span><span><b style="background:var(--st2)"></b>Di picking</span><span><b style="background:var(--st3)"></b>Siap packing</span></div>'
   +rows.map(function(r){var t=r.a+r.b+r.c;return'<div class="wl"><div class="nm"><b>'+esc(r.p.kode)+'</b> '+esc(r.p.nama)+'<small>'+(r.p.hadir?"hadir":"tidak hadir")+'</small></div><div class="seg" role="img" aria-label="'+esc(r.p.nama)+': '+r.a+' belum cetak, '+r.b+' di picking, '+r.c+' siap packing"><i style="width:'+(r.a*100/mx)+'%;background:var(--st1)"></i><i style="width:'+(r.b*100/mx)+'%;background:var(--st2)"></i><i style="width:'+(r.c*100/mx)+'%;background:var(--st3)"></i></div><div class="tot">'+t+'</div></div>'}).join("")+warn+'</div>';
  /* grafik */
  var D=chartData();
  h+='<div class="card" style="margin-top:14px"><h3>Throughput per jam (hari ini)</h3><div class="leg">'+D.series.map(function(s){return'<span><b style="background:'+s.c+'"></b>'+s.name+'</span>'}).join("")+'</div><div class="chartwrap" id="chw">'+chartSvg(D)+'<div class="tip" id="tip"></div></div>'
   +'<details><summary>Lihat sebagai tabel</summary><div class="scroll"><table><thead><tr><th>Jam</th>'+D.series.map(function(s){return'<th class="n">'+s.name+'</th>'}).join("")+'</tr></thead><tbody>'+D.hrs.map(function(hr,i){return'<tr><td>'+pad(hr)+':00</td>'+D.series.map(function(s){return'<td class="n">'+s.v[i]+'</td>'}).join("")+'</tr>'}).join("")+'</tbody></table></div></details></div>';
  /* admin */
  var ad=S.admins.map(function(nm){var e=S.ev.filter(function(x){return x.role==="admin"&&x.who===nm&&inR(x.t)}),g=function(a){return e.filter(function(x){return x.aksi===a}).reduce(function(s,x){return s+x.n},0)};return{nm:nm,atur:g("atur"),cetak:g("cetak"),scan:g("scan")}});
  h+='<div class="card" style="margin-top:14px"><h3>Admin</h3><div class="scroll"><table><thead><tr><th>Nama</th><th class="n">Atur kirim (resi)</th><th class="n">Cetak resi + packing list</th><th class="n">Scan keluar</th><th class="n">Total</th></tr></thead><tbody>'+ad.map(function(a){return'<tr><td><b>'+esc(a.nm)+'</b></td><td class="n">'+a.atur+'</td><td class="n">'+a.cetak+'</td><td class="n">'+a.scan+'</td><td class="n"><b>'+(a.atur+a.cetak+a.scan)+'</b></td></tr>'}).join("")+'</tbody></table></div></div>';
  /* picker */
  var pk=S.pickers.map(function(p){var e=S.ev.filter(function(x){return x.role==="picker"&&x.who===p.nama&&inR(x.t)}),n=0,pc=0,sec=0;e.forEach(function(x){n+=x.n;pc+=x.pcs;sec+=x.sec});return{p:p,n:n,pc:pc,sec:sec,b:e.length,q:S.orders.filter(function(o){return o.picker===p.nama&&o.status==="dicetak"}).length}});
  h+='<div class="card" style="margin-top:14px"><h3>Picker</h3><div class="scroll"><table><thead><tr><th>Nama</th><th class="n">Packing list</th><th class="n">Resi diambil</th><th class="n">Pcs</th><th class="n">Rata-rata per resi</th><th class="n">Antrean sekarang</th></tr></thead><tbody>'+pk.map(function(r){return'<tr><td><b>'+esc(r.p.nama)+'</b></td><td class="n">'+r.b+'</td><td class="n">'+r.n+'</td><td class="n">'+r.pc+'</td><td class="n">'+mnt(r.sec,r.n)+'</td><td class="n">'+r.q+'</td></tr>'}).join("")+'</tbody></table></div></div>';
  /* packer */
  var pr=S.packers.map(function(p){var l=S.logs.filter(function(x){return x.kode===p.kode&&inR(x.waktu)}),n=l.length,ds=l.reduce(function(s,x){return s+x.detik},0),kr=l.filter(function(x){return x.koreksi>0}).length;
    var er=S.komplain.filter(function(k){if(k.kode!==p.kode||!S.cfg.hitung[k.jenis])return false;var lg=S.logs.find(function(x){return x.resi===k.resi});return lg?inR(lg.waktu):inR(k.tgl)}).length;
    var q=S.orders.filter(function(o){return o.packer===p.kode&&AKTIF.indexOf(o.status)>=0}).length;
    return{p:p,n:n,avg:n?Math.round(ds/n):0,kr:n?kr*100/n:0,er:er,erp:n?er*100/n:0,q:q}});
  h+='<div class="card" style="margin-top:14px"><h3>Packer</h3><div class="scroll"><table><thead><tr><th>Packer</th><th class="n">Paket</th><th class="n">Rata-rata per paket</th><th class="n">Koreksi</th><th class="n">Kesalahan</th><th class="n">Antrean sekarang</th></tr></thead><tbody>'+pr.map(function(r){return'<tr><td><b>'+esc(r.p.kode)+'</b> '+esc(r.p.nama)+'</td><td class="n">'+r.n+'</td><td class="n">'+(r.n?r.avg+" dtk":"-")+'</td><td class="n">'+(r.n?fmtPct(r.kr):"-")+'</td><td class="n">'+r.er+' ('+(r.n?fmtPct(r.erp):"-")+')</td><td class="n">'+r.q+'</td></tr>'}).join("")+'</tbody></table></div><p class="hint">Pantauan membantu membaca beban dan kinerja. Penilaian orang tetap memakai Rekap Packer dengan jumlah paket minimum.</p></div>';
  return h;
}
function chartData(){
  var nh=new Date().getHours(),hmax=Math.max(9,Math.min(17,nh)),hrs=[],today=ymd(new Date());
  for(var h=7;h<=hmax;h++)hrs.push(h);
  var A=hrs.map(function(){return 0}),P=A.slice(),K=A.slice();
  S.ev.forEach(function(e){if(e.t.slice(0,10)!==today)return;var i=+e.t.slice(11,13)-7;if(i<0||i>=hrs.length)return;if(e.role==="admin"&&e.aksi==="cetak")A[i]+=e.n;if(e.role==="picker")P[i]+=e.n});
  S.logs.forEach(function(l){if(l.waktu.slice(0,10)!==today)return;var i=+l.waktu.slice(11,13)-7;if(i>=0&&i<hrs.length)K[i]++});
  return{hrs:hrs,series:[{name:"Admin (cetak resi)",v:A,c:"var(--s1)"},{name:"Picker (resi diambil)",v:P,c:"var(--s2)"},{name:"Packer (paket dipacking)",v:K,c:"var(--s3)"}]};
}
function chartSvg(D){
  var W=660,H=240,L=38,R=40,T=16,B=28,pw=W-L-R,ph=H-T-B,n=D.hrs.length,mx=1;
  D.series.forEach(function(s){s.v.forEach(function(v){if(v>mx)mx=v})});
  var p=Math.pow(10,Math.floor(Math.log(mx)/Math.LN10)),step=p;[1,2,2.5,5,10].some(function(m){step=m*p/ (m===10?1:1);return mx/(m*p)<=4});
  var top=Math.ceil(mx/step)*step;if(top<mx)top=mx;
  CH={W:W,L:L,pw:pw,n:n,D:D,T:T,ph:ph,H:H,B:B,top:top};
  var X=function(i){return L+(n>1?pw*i/(n-1):0)},Y=function(v){return T+ph-ph*v/top};
  var s='<svg id="ch" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Throughput per jam hari ini untuk admin, picker, dan packer">';
  for(var g=0;g<=4;g++){var gv=top*g/4,gy=Y(gv);s+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+gy+'" y2="'+gy+'" stroke="var(--line)" stroke-width="1"/><text x="'+(L-6)+'" y="'+(gy+4)+'" text-anchor="end" font-size="11" fill="var(--mut)">'+Math.round(gv)+'</text>'}
  D.hrs.forEach(function(hr,i){s+='<text x="'+X(i)+'" y="'+(H-8)+'" text-anchor="middle" font-size="11" fill="var(--mut)">'+pad(hr)+'</text>'});
  D.series.forEach(function(sr){s+='<polyline fill="none" stroke="'+sr.c+'" stroke-width="2" stroke-linejoin="round" points="'+sr.v.map(function(v,i){return X(i)+","+Y(v)}).join(" ")+'"/>';
    sr.v.forEach(function(v,i){s+='<circle cx="'+X(i)+'" cy="'+Y(v)+'" r="4" fill="'+sr.c+'" stroke="var(--panel)" stroke-width="2"/>'})});
  var ends=D.series.map(function(sr,k){return{k:k,y:Y(sr.v[n-1])}}).sort(function(a,b){return a.y-b.y});
  for(var j=1;j<ends.length;j++)if(ends[j].y-ends[j-1].y<13)ends[j].y=ends[j-1].y+13;
  ends.forEach(function(e){s+='<text x="'+(W-R+8)+'" y="'+(e.y+4)+'" font-size="11" fill="var(--ink)">'+["Admin","Picker","Packer"][e.k]+'</text>'});
  s+='<line id="chx" x1="0" x2="0" y1="'+T+'" y2="'+(T+ph)+'" stroke="var(--edge)" stroke-width="1" style="display:none"/><rect id="chr" x="'+L+'" y="'+T+'" width="'+pw+'" height="'+ph+'" fill="transparent"/></svg>';
  return s;
}
function bindChart(){
  var svg=$("ch"),r=$("chr"),tip=$("tip"),ln=$("chx");if(!svg||!r||!CH)return;
  function mv(e){var b=svg.getBoundingClientRect(),xv=(e.clientX-b.left)*(CH.W/b.width),i=Math.round((xv-CH.L)/CH.pw*(CH.n-1));i=Math.max(0,Math.min(CH.n-1,i));
    var x=CH.L+(CH.n>1?CH.pw*i/(CH.n-1):0);ln.setAttribute("x1",x);ln.setAttribute("x2",x);ln.style.display="";
    tip.innerHTML='<b style="background:transparent"></b>Jam '+pad(CH.D.hrs[i])+':00<br>'+CH.D.series.map(function(s){return'<b style="background:'+s.c+'"></b>'+s.name+': '+s.v[i]}).join("<br>");
    tip.style.display="block";var px=x*b.width/CH.W,tw=tip.offsetWidth;tip.style.left=Math.max(0,Math.min(b.width-tw,px+12))+"px";tip.style.top="10px"}
  r.addEventListener("pointermove",mv);r.addEventListener("pointerdown",mv);
  r.addEventListener("pointerleave",function(){tip.style.display="none";ln.style.display="none"});
}

/* ---------- Log kesalahan ---------- */
function vLog(){
  var opts='<option value="">Tidak terbaca</option>'+S.packers.map(function(p){return'<option value="'+esc(p.kode)+'">'+esc(p.kode)+' - '+esc(p.nama)+'</option>'}).join("");
  var jopt=Object.keys(JENIS).map(function(j){return'<option value="'+j+'">'+JENIS[j]+'</option>'}).join("");
  var rows=S.komplain.slice().sort(function(a,b){return b.id-a.id}).filter(function(k){return!UI.filterKode||k.kode===UI.filterKode||(UI.filterKode==="?"&&!k.kode)}).slice(0,60).map(function(k){
    return'<tr><td>'+k.tgl+'</td><td>'+esc(k.resi)+'</td><td>'+(k.kode?'<b>'+esc(k.kode)+'</b>':'<span class="badge b-mut">Tidak terbaca</span>')+'</td><td>'+JENIS[k.jenis]+'</td><td>'+esc(k.catatan)+(k.bukti?' <span class="badge b-info">'+esc(k.bukti)+'</span>':"")+'</td><td><button class="btn sm" data-act="delKom" data-v="'+k.id+'">Hapus</button></td></tr>';
  }).join("");
  var fopt='<option value="">Semua kode</option>'+S.packers.map(function(p){return'<option value="'+esc(p.kode)+'"'+(UI.filterKode===p.kode?" selected":"")+'>'+esc(p.kode)+'</option>'}).join("")+'<option value="?"'+(UI.filterKode==="?"?" selected":"")+'>Tidak terbaca</option>';
  return'<div class="grid g2"><div class="card"><h2>Log kesalahan</h2><div class="row" style="margin:8px 0"><label class="f" style="margin:0;max-width:200px">Filter kode<select data-act="filterKode">'+fopt+'</select></label></div><div class="scroll"><table><thead><tr><th>Tanggal</th><th>Resi</th><th>Kode</th><th>Jenis</th><th>Catatan</th><th></th></tr></thead><tbody>'+(rows||'<tr><td colspan="6" class="mut">Belum ada data.</td></tr>')+'</tbody></table></div></div>'
   +'<div class="card"><h2>Catat komplain</h2><p class="mut" style="margin:0 0 10px">Admin melihat kode di foto resi atau paket retur.</p>'
   +'<label class="f">Tanggal<input type="date" id="k-tgl" value="'+ymd(new Date())+'"></label>'
   +'<label class="f">Nomor resi<input id="k-resi" placeholder="Ketik resi, kode terisi otomatis bila ditemukan" autocomplete="off"></label><div id="k-hint" class="stepnote" style="margin:-6px 0 10px"></div>'
   +'<div class="row"><label class="f">Kode di resi<select id="k-kode">'+opts+'</select></label><label class="f">Jenis<select id="k-jenis">'+jopt+'</select></label></div>'
   +'<label class="f">Catatan<textarea id="k-cat" rows="2"></textarea></label><label class="f">Foto resi atau paket retur<input type="file" id="k-file" accept="image/*"></label><button class="btn pri" data-act="addKom">Simpan ke log</button></div></div>';
}

/* ---------- Rekap ---------- */
function vRekap(){
  var pl=periodeList();if(!UI.periode||pl.indexOf(UI.periode)<0)UI.periode=pl[0];
  var R=rekap(UI.periode),sel='<select data-act="periode" style="max-width:180px">'+pl.map(function(p){return'<option'+(p===UI.periode?" selected":"")+'>'+p+'</option>'}).join("")+'</select>';
  var cards=R.map(function(r){var s=STATUS[r.st];return'<div class="card"><div style="display:flex;justify-content:space-between"><b style="font-size:16px">'+esc(r.p.kode)+' &middot; '+esc(r.p.nama)+'</b><span class="badge '+s.c+'">'+s.t+'</span></div><div class="stat" style="margin-top:8px">'+fmtPct(r.pct)+'</div><div class="mut">'+r.n+' kesalahan dari '+r.total+' paket</div></div>'}).join("");
  var tot=R.reduce(function(a,r){a.t+=r.total;a.n+=r.n;return a},{t:0,n:0});
  var rows=R.map(function(r){var s=STATUS[r.st];return'<tr><td><b>'+esc(r.p.kode)+'</b> '+esc(r.p.nama)+'</td><td class="n">'+r.total+'</td><td class="n">'+r.e.salah+'</td><td class="n">'+r.e.kurang+'</td><td class="n">'+r.e.rusak+'</td><td class="n"><b>'+fmtPct(r.pct)+'</b></td><td><span class="badge '+s.c+'">'+s.t+'</span></td><td style="min-width:230px">'+(r.tl?'<span class="badge b-ok">Tercatat</span> '+esc(r.tl.catatan):'<span class="mut">'+s.tl+'</span>')+'</td><td><button class="btn sm" data-act="tl" data-v="'+esc(r.p.kode)+'">Catat tindak lanjut</button></td></tr>'}).join("");
  var nt=S.komplain.filter(function(k){return!k.kode&&(bulanLog(k.resi)||ym(k.tgl))===UI.periode}).length;
  var hit=Object.keys(S.cfg.hitung).filter(function(j){return S.cfg.hitung[j]}).map(function(j){return JENIS[j].toLowerCase()}).join(", ");
  return'<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;flex-wrap:wrap;margin-bottom:12px"><span class="mut">Persen = ('+hit+') / total paket. Bulan mengikuti tanggal packing resi.</span><label class="f" style="margin:0">Periode'+sel+'</label></div><div class="grid g3" style="margin-bottom:14px">'+cards+'</div>'
   +'<div class="card"><div class="scroll"><table><thead><tr><th>Packer</th><th class="n">Paket</th><th class="n">Salah</th><th class="n">Kurang</th><th class="n">Rusak</th><th class="n">Persen</th><th>Status</th><th>Tindak lanjut</th><th></th></tr></thead><tbody>'+rows+'</tbody><tfoot><tr><td><b>Total</b></td><td class="n"><b>'+tot.t+'</b></td><td colspan="3"></td><td class="n"><b>'+fmtPct(tot.t?tot.n*100/tot.t:0)+'</b></td><td colspan="3"></td></tr></tfoot></table></div>'+(nt?'<p class="stepnote">'+nt+' komplain dengan kode tidak terbaca tidak dibebankan ke packer.</p>':"")+'</div><div id="tl-box"></div>';
}
function tlForm(kode){
  var r=rekap(UI.periode).find(function(x){return x.p.kode===kode}),s=STATUS[r.st];
  $("tl-box").innerHTML='<div class="card" style="margin-top:14px"><h2>Tindak lanjut '+esc(kode)+' &middot; '+esc(r.p.nama)+' ('+UI.periode+')</h2><p class="mut" style="margin:0 0 10px">Status <span class="badge '+s.c+'">'+s.t+'</span> dengan '+fmtPct(r.pct)+'. Saran: '+s.tl+'</p><label class="f">Catatan tindak lanjut<textarea id="tl-cat" rows="2">'+esc(r.tl?r.tl.catatan:"")+'</textarea></label><button class="btn pri" data-act="saveTl" data-v="'+esc(kode)+'">Simpan</button> <button class="btn" data-act="cancelTl">Batal</button></div>';
  $("tl-box").scrollIntoView({behavior:"smooth",block:"nearest"});
}

/* ---------- Pengaturan ---------- */
function vSet(){
  var A=S.cfg.alokasi,a=S.cfg.ambang;
  var rows=S.packers.map(function(p){return'<tr><td><b>'+esc(p.kode)+'</b></td><td>'+esc(p.nama)+'</td><td><input type="number" step="0.25" min="0" data-act="bobot" data-v="'+esc(p.kode)+'" value="'+p.bobot+'" aria-label="Bobot '+esc(p.nama)+'"></td><td><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" style="width:auto" data-act="hadir" data-v="'+esc(p.kode)+'" '+(p.hadir?"checked":"")+'> Hadir</label></td><td>'+(p.aktif?'<span class="badge b-ok">Aktif</span>':'<span class="badge b-mut">Nonaktif</span>')+' <button class="btn sm" data-act="togglePk" data-v="'+esc(p.kode)+'">'+(p.aktif?"Nonaktifkan":"Aktifkan")+'</button></td></tr>'}).join("");
  var prow=S.pickers.map(function(p){return'<tr><td>'+esc(p.nama)+'</td><td>'+(p.aktif?'<span class="badge b-ok">Aktif</span>':'<span class="badge b-mut">Nonaktif</span>')+' <button class="btn sm" data-act="togglePick" data-v="'+esc(p.nama)+'">'+(p.aktif?"Nonaktifkan":"Aktifkan")+'</button></td></tr>'}).join("");
  return'<div class="grid g2"><div class="grid" style="align-content:start"><div class="card"><h2>Master packer</h2><p class="mut" style="margin:0 0 8px">Kode tercetak di pojok resi. Bobot 1 = beban normal, 0,5 = setengah. Hanya packer hadir yang menerima resi baru.</p><div class="scroll"><table><thead><tr><th>Kode</th><th>Nama</th><th>Bobot</th><th>Hari ini</th><th>Status</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
   +'<div class="row" style="margin-top:12px"><label class="f" style="margin:0;max-width:110px">Kode<input id="p-kode" maxlength="4"></label><label class="f" style="margin:0">Nama<input id="p-nama"></label><button class="btn pri" data-act="addPk" style="flex:0 0 auto">Tambah packer</button></div></div>'
   +'<div class="card"><h2>Master picker</h2><table><tbody>'+prow+'</tbody></table><div class="row" style="margin-top:12px"><label class="f" style="margin:0">Nama<input id="pk-nama"></label><button class="btn pri" data-act="addPick" style="flex:0 0 auto">Tambah picker</button></div></div></div>'
   +'<div class="grid" style="align-content:start"><div class="card"><h2>Aturan pembagian otomatis</h2><label class="f">Beban dihitung dari<select data-act="metode"><option value="resi"'+(A.metode==="resi"?" selected":"")+'>Jumlah resi</option><option value="pcs"'+(A.metode==="pcs"?" selected":"")+'>Jumlah pcs</option></select></label><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" style="width:auto" data-act="hanyaHadir" '+(A.hanyaHadir?"checked":"")+'> Hanya packer yang hadir hari ini</label><p class="hint">Setiap resi baru masuk ke packer dengan beban terkecil dibagi bobot.</p></div>'
   +'<div class="card"><h2>Ambang status</h2><p class="mut" style="margin:0 0 10px">Persen kesalahan per bulan. Di bawah batas pertama status Baik.</p><div class="row"><label class="f">Perhatian mulai (%)<input type="number" step="0.1" min="0" id="a0" value="'+a[0]+'"></label><label class="f">Peringatan mulai (%)<input type="number" step="0.1" min="0" id="a1" value="'+a[1]+'"></label><label class="f">Evaluasi mulai (%)<input type="number" step="0.1" min="0" id="a2" value="'+a[2]+'"></label></div>'
   +'<label class="f">Minimum paket per bulan untuk dinilai<input type="number" min="0" id="minp" value="'+S.cfg.minPaket+'"></label><h3>Jenis yang dihitung</h3>'+Object.keys(JENIS).map(function(j){return'<label style="display:flex;gap:8px;align-items:center;margin-bottom:6px"><input type="checkbox" style="width:auto" id="h-'+j+'" '+(S.cfg.hitung[j]?"checked":"")+'> '+JENIS[j]+'</label>'}).join("")+'<button class="btn pri" data-act="saveCfg" style="margin-top:8px">Simpan ambang</button></div></div></div>';
}

/* ---------- Spesifikasi ---------- */
var SQL=__SQL__;
function vSpek(){
  var ep=[["POST","/wms/atur-kirim","Atur Kirim + pembagian otomatis (satu transaksi)"],["POST","/wms/resi/:id/pindah-packer","Pindahkan resi (supervisor)"],["GET","/wms/cetak/antrean","Resi dibagi, per packer"],["POST","/wms/cetak","Cetak resi + packing list, tetapkan picker"],["POST","/wms/picking/:batchNo/selesai","Picking selesai"],["GET","/wms/packing/antrean?packer_id=","Antrean packer"],["POST","/wms/packing","Selesai packing"],["POST","/wms/scan-keluar","Scan barang keluar"],["GET","/wms/pantauan?dari=&sampai=","Data pantauan"],["POST","/wms/log-kesalahan","Catat komplain"],["GET","/wms/rekap-packer?periode=YYYY-MM","Rekap + status"],["PUT","/wms/packer-hadir","Kehadiran harian"]];
  return'<div class="grid"><div class="card"><h2>Integrasi ke ERP</h2><ul style="margin:6px 0 0;padding-left:18px"><li>Atur Kirim: tambah pemanggilan pembagian otomatis di transaksi yang sama. Admin tidak memilih packer.</li><li>Cetak Label: resi mencetak kode packer di pojok; packing list per packer dan picker.</li><li>Scan: validasi baru, hanya resi berstatus packed yang boleh keluar.</li><li>Menu baru: Picking, Packing, Dus Satuan, Pantauan Gudang, Log Kesalahan, Rekap Packer, Pengaturan Packer.</li><li>Sumber data pantauan: tabel <code>resi_tugas</code> dan view <code>v_kinerja_*</code>.</li><li>Hak akses: admin, picker, packer, supervisor.</li></ul></div>'
   +'<div class="card"><h2>Endpoint yang disarankan</h2><div class="scroll"><table><tbody>'+ep.map(function(e){return'<tr><td><code>'+e[0]+'</code></td><td><code>'+e[1]+'</code></td><td class="mut">'+e[2]+'</td></tr>'}).join("")+'</tbody></table></div></div>'
   +'<div class="card"><div style="display:flex;justify-content:space-between;align-items:center"><h2>Skema database (PostgreSQL)</h2><button class="btn sm" data-act="copySql">Salin SQL</button></div><pre>'+esc(SQL)+'</pre></div></div>';
}

/* ---------- aksi ---------- */
function onClick(e){
  var t=e.target.closest("[data-tab],[data-act]");if(!t)return;
  if(t.dataset.tab){UI.tab=t.dataset.tab;UI.flash=null;$("app").classList.remove("open");window.scrollTo(0,0);try{history.replaceState(null,"","#"+UI.tab)}catch(x){}render();return}
  var a=t.dataset.act,v=t.dataset.v,c=UI.cur;
  if(t.tagName==="INPUT"||t.tagName==="SELECT")return;
  if(a==="menu"){$("app").classList.toggle("open");return}
  if(a==="theme"){var d=document.documentElement;d.dataset.theme=d.dataset.theme==="light"?"dark":"light";return}
  if(a==="fake"){toast("Menu ERP yang sudah ada, tidak aktif di mockup");return}
  if(a==="reset"){seed();save();UI.cur=null;UI.kode="";UI.picker="";UI.flash=null;UI.lastAtur=null;UI.lastPrint=null;UI.scanMsg=null;UI.unsel={};render();toast("Data contoh direset");return}
  if(a==="selAll"){UI.unsel={};render();return}
  if(a==="doAtur"){var list=S.orders.filter(function(o){return o.status==="baru"&&!UI.unsel[o.resi]});if(!list.length){toast("Pilih resi dulu");return}var res=alokasi(list,UI.admin,nowIso());if(res.err){toast(res.err);return}UI.lastAtur=res;UI.unsel={};save();render();toast(res.n+" resi dibagi otomatis ke packer");return}
  if(a==="doCetak"){var out=cetak(v||null,UI.admin,nowIso());if(!out.length){toast("Tidak ada resi untuk dicetak");return}UI.lastPrint=out;save();render();toast("Resi dan packing list dicetak untuk "+out.length+" packer");return}
  if(a==="pickPicker"){UI.picker=v;render();return}
  if(a==="doPick"){var n=pickSelesai(v,nowIso());save();render();toast(n+" resi selesai di-picking. Siap dipacking.");return}
  if(a==="pickKode"){UI.kode=v;UI.flash=null;UI.cur=null;render();return}
  if(a==="load"){var i=$("resi");if(i)i.value=v;doScan(v);return}
  if(a==="scanResi"){doScan($("resi").value);return}
  if(a==="ya"){c.cekOk=true;render();return}
  if(a==="tidak"){c.koreksiMode=true;c.koreksi++;c.cekOk=false;render();return}
  if(a==="recheck"){var o=S.orders.find(function(x){return x.resi===c.resi});c.koreksiMode=false;c.cek=o.items.map(function(){return false});render();toast("Cek ulang isi barang");return}
  if(a==="selesai"){finishPack();return}
  if(a==="next"){UI.cur=null;UI.flash=null;render();var r=$("resi");if(r)r.focus();return}
  if(a==="loadK"){var k=$("resiK");if(k)k.value=v;doScanKeluar(v);return}
  if(a==="scanKeluar"){doScanKeluar($("resiK").value);return}
  if(a==="range"){UI.range=v;render();return}
  if(a==="delKom"){S.komplain=S.komplain.filter(function(k){return String(k.id)!==v});save();render();return}
  if(a==="addKom"){addKom();return}
  if(a==="tl"){tlForm(v);return}
  if(a==="cancelTl"){$("tl-box").innerHTML="";return}
  if(a==="saveTl"){S.tindak=S.tindak.filter(function(x){return!(x.bulan===UI.periode&&x.kode===v)});var rr=rekap(UI.periode).find(function(x){return x.p.kode===v});S.tindak.push({bulan:UI.periode,kode:v,status:rr.st,catatan:$("tl-cat").value.trim()||STATUS[rr.st].tl,waktu:nowIso()});save();render();toast("Tindak lanjut disimpan");return}
  if(a==="togglePk"){var p=S.packers.find(function(x){return x.kode===v});p.aktif=!p.aktif;save();render();return}
  if(a==="togglePick"){var pp=S.pickers.find(function(x){return x.nama===v});pp.aktif=!pp.aktif;save();render();return}
  if(a==="addPk"){var kk=$("p-kode").value.trim().toUpperCase(),nn=$("p-nama").value.trim();if(!kk||!nn){toast("Isi kode dan nama");return}if(S.packers.some(function(x){return x.kode===kk})){toast("Kode "+kk+" sudah dipakai");return}S.packers.push({kode:kk,nama:nn,aktif:true,hadir:true,bobot:1});save();render();toast("Packer ditambahkan");return}
  if(a==="addPick"){var pn=$("pk-nama").value.trim();if(!pn){toast("Isi nama picker");return}S.pickers.push({nama:pn,aktif:true});save();render();return}
  if(a==="saveCfg"){var x=[+$("a0").value,+$("a1").value,+$("a2").value];if(!(x[0]>=0&&x[0]<x[1]&&x[1]<x[2])){toast("Ambang harus naik: Perhatian < Peringatan < Evaluasi");return}S.cfg.ambang=x;S.cfg.minPaket=Math.max(0,parseInt($("minp").value,10)||0);Object.keys(JENIS).forEach(function(j){S.cfg.hitung[j]=$("h-"+j).checked});save();render();toast("Pengaturan disimpan");return}
  if(a==="copySql"){try{navigator.clipboard.writeText(SQL).then(function(){toast("SQL disalin")},function(){toast("Gagal menyalin, blok teks secara manual")})}catch(x2){toast("Gagal menyalin, blok teks secara manual")}return}
}
function onChange(e){
  var t=e.target,a=t.dataset.act,v=t.dataset.v,c=UI.cur;if(!a)return;
  if(a==="labelOk"){c.labelOk=t.checked;render()}
  else if(a==="cek"){c.cek[+t.dataset.i]=t.checked;render()}
  else if(a==="periode"){UI.periode=t.value;render()}
  else if(a==="filterKode"){UI.filterKode=t.value;render()}
  else if(a==="admin"){UI.admin=t.value}
  else if(a==="selAtur"){if(t.checked)delete UI.unsel[v];else UI.unsel[v]=1;render()}
  else if(a==="bobot"){var p=S.packers.find(function(x){return x.kode===v});p.bobot=Math.max(0,parseFloat(t.value)||0);save();toast("Bobot "+v+": "+p.bobot)}
  else if(a==="hadir"){S.packers.find(function(x){return x.kode===v}).hadir=t.checked;save();toast("Kehadiran diperbarui")}
  else if(a==="metode"){S.cfg.alokasi.metode=t.value;save();toast("Metode pembagian diperbarui")}
  else if(a==="hanyaHadir"){S.cfg.alokasi.hanyaHadir=t.checked;save()}
}
function onInput(e){
  if(e.target.id==="k-resi"){
    var v=e.target.value.trim(),l=S.logs.find(function(x){return x.resi===v}),h=$("k-hint");
    if(l){$("k-kode").value=l.kode;h.textContent="Ditemukan: dipacking oleh kode "+l.kode+" pada "+l.waktu.slice(0,10)+". Cocokkan dengan foto resi."}
    else h.textContent=v?"Resi tidak ada di data packing. Isi kode sesuai foto, atau pilih Tidak terbaca.":"";
  }
}
function addKom(){
  var tgl=$("k-tgl").value,resi=$("k-resi").value.trim();if(!tgl||!resi){toast("Isi tanggal dan nomor resi");return}
  var f=$("k-file").files[0];
  S.komplain.push({id:S.nextKom++,tgl:tgl,resi:resi,kode:$("k-kode").value,jenis:$("k-jenis").value,catatan:$("k-cat").value.trim(),bukti:f?f.name:""});
  save();render();toast("Komplain dicatat. Rekap diperbarui otomatis.");
}
function onKey(e){if(e.key!=="Enter")return;if(e.target.id==="resi"){e.preventDefault();doScan(e.target.value)}else if(e.target.id==="resiK"){e.preventDefault();doScanKeluar(e.target.value)}}

S=load();if(!S)seed();
var hh=location.hash.slice(1);if(PAGES[hh])UI.tab=hh;
document.addEventListener("click",onClick);document.addEventListener("change",onChange);document.addEventListener("input",onInput);document.addEventListener("keydown",onKey);
render();
})();
