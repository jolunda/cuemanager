/* Cuemanager: Körschema Live + Spotify-cues från Cueify.
   Schemat och cue-tiderna sparas bara på den här enheten (localStorage). */
{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nowM=()=>{const d=new Date();return d.getHours()*60+d.getMinutes()+d.getSeconds()/60};
const fmt=m=>{m=Math.round(m);const h=Math.floor(((m%1440)+1440)%1440/60),mi=((m%60)+60)%60;return String(h).padStart(2,'0')+':'+String(mi).padStart(2,'0')};
const mmss=m=>{const s=Math.max(0,Math.round(Math.abs(m)*60));const h=Math.floor(s/3600),mi=Math.floor(s%3600/60),se=s%60;return (h?h+':'+String(mi).padStart(2,'0'):mi)+':'+String(se).padStart(2,'0')};
const sgn=m=>{m=Math.round(m);return m===0?'±0':(m>0?'+':'−')+Math.abs(m)};
const lines=v=>String(v||'').split(/\n/).map(x=>x.replace(/^[•\-–·*]\s*/,'').trim()).filter(Boolean);
const COLC=['#3d8bfd','#f5b301','#2fbf71','#c06cf0','#ff7a45','#8a949c'];
const uid=()=>'c'+Math.random().toString(36).slice(2,8);
const STD=[{id:'p',n:'Händelse'},{id:'ljud',n:'Ljud/Musik'},{id:'ljus',n:'Ljus'},{id:'video',n:'Video'},{id:'tech',n:'Övrigt'}],isStd=id=>STD.some(c=>c.id===id);
const std=X=>{if(!X||!X.cols)return X;const have=new Set(X.cols.map(c=>c.id));X.cols=[...STD.filter(c=>!have.has(c.id)).map(c=>({...c})),...X.cols];X.cols.forEach(c=>{const d=STD.find(z=>z.id===c.id);if(d)c.n=d.n});return X};

/* tider i låtar: "1:23", "1:23.5", "83" och "83.5" (som i Cueify) */
const songMs=t=>{t=String(t??'').trim().replace(',','.');if(!t)return 0;const m=t.match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);return m?Math.round(((+m[1]||0)*60+ +m[2])*1000):null};
const songTime=ms=>{const s=ms/1000,mi=Math.floor(s/60),r=s-mi*60;return Math.abs(r-Math.round(r))<.05?mi+':'+String(Math.round(r)).padStart(2,'0'):mi+':'+r.toFixed(1).padStart(4,'0')};

/* ---------- state ---------- */
const local=()=>{try{localStorage.setItem('cm1',JSON.stringify(S))}catch(e){$('sync').textContent='Kunde inte spara'}};
const save=()=>{S.rev=Date.now();local()};
function sample(){const b=Math.floor(nowM())-8;const L=[
 [30,'Genrep moderatorer\nStåbord på scen till talare','Mygga på båda moderatorerna\nDator med bilder och filmer ansluten'],
 [30,'Dörrarna öppnas, kaffe och mingel\nInget sker på scen','På skärmen: välkomstbild\nBakgrundsmusik låg nivå'],
 [10,'Moderatorer går upp på scenen','Dämpa belysning i salongen\nVisa introfilm'],
 [40,'Huvudtalare','Handmick 1\nTalarens presentation via HDMI 1\nTimerlapp 5 min före slut'],
 [60,'Lunch','Lunchbild på skärmen\nBakgrundsmusik',1],
 [20,'Panelsamtal, 3 deltagare','4 handmickar\nHelscensljus']];
 let t=b;const items=L.map(([d,a,x,l])=>{const o={os:t,dur:d,locked:!!l,act:null,c:{s:a,t:x}};t+=d;return o});items[4].os+=5;items[5].os=items[4].os+60;items[0].act=b;items.forEach((x,i)=>x.id='i'+i);
 return std({orig:Object.fromEntries(items.map(x=>[x.id,{os:x.os,dur:x.dur}])),cols:[{id:'s',n:'På scen'},{id:'t',n:'Vid teknikbordet'}],items,cur:0,log:[{i:0,at:b}],sample:true,played:[]})}
let S;try{S=JSON.parse(localStorage.getItem('cm1'))}catch(e){}
if(!S||!S.items||!S.items.length||!S.cols)S=sample();S=std(S);if(!S.played)S.played=[];
let HID=null;try{HID=JSON.parse(localStorage.getItem('cmhid'))}catch(e){}
if(!HID){HID={};S.cols.forEach(c=>{if(isStd(c.id)&&!S.items.some(x=>String(x.c[c.id]||'').trim()))HID[c.id]=1})}
const saveHid=()=>{try{localStorage.setItem('cmhid',JSON.stringify(HID))}catch(e){}};

function sched(){const n=nowM(),r=[],cu=S.items[S.cur],hold=S.hold&&cu&&cu.act!=null;S.items.forEach((it,i)=>{let s;const pe=i?r[i-1].e:null;
 if(it.act!=null&&i<=S.cur)s=it.act;
 else if(i===0||it.locked)s=it.os;
 else s=pe;
 let real=pe;if(i===S.cur+1&&hold&&pe!=null)real=Math.max(pe,n);
 if(i>S.cur&&!it.locked&&real!=null)s=real;
 let clash=0;if(it.locked&&i>S.cur&&real!=null&&real>it.os+.01)clash=real-it.os;
 r.push({s,e:s+it.dur,clash})});return r}
/* rullar automatiskt: startar punkter på sin tid och går vidare när tiden är slut.
   Ljud startas aldrig av klockan, bara av en människa (Nästa eller mellanslag). */
function tick(){const n=nowM();let changed=false,g=0;
 while(g++<1000){const it=S.items[S.cur];if(!it)break;const R=sched()[S.cur];
  if(it.act==null){if(n>=R.s){it.act=R.s;S.log.push({i:S.cur,at:R.s});changed=true;continue}break}
  if(S.hold||n<R.e)break;S.cur++;changed=true}
 if(changed){lastEdit++;local();Snd.kick()}}
const label=it=>{for(const c of S.cols){const l=lines(it.c[c.id]);if(l.length)return l[0]}return 'Utan text'};
const cell=v=>{const l=lines(v);return l.length>1?'<ul>'+l.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':esc(l[0]||'')};

/* ---------- ljud: Spotify-cues kopplade till punkterna ---------- */
const SP=window.Spotify;
const Snd=(()=>{
 let cfg={device:'',preload:false,volume:null};try{Object.assign(cfg,JSON.parse(localStorage.getItem('cm_snd'))||{})}catch(e){}
 const saveCfg=()=>{try{localStorage.setItem('cm_snd',JSON.stringify(cfg))}catch(e){}};
 const R={playing:false,row:null,prepped:null,msg:'',pos:0,posAt:0,dur:0,busy:false};
 let queue=Promise.resolve(),endT=null,lastSpace=0,v=0;
 const bump=()=>{v++;render(true)};
 const track=uri=>(S.sp&&S.sp.tracks||[]).find(t=>t.uri===uri);
 const key=i=>S.items[i]&&S.items[i].cue?S.items[i].id+'|'+S.items[i].cue.uri+'|'+S.items[i].cue.start:null;
 const played=i=>S.played.includes(S.items[i].id);
 const ready=()=>SP.loggedIn()&&!!cfg.device&&!!(S.sp&&S.sp.id);
 /* nästa cue som väntar: första ospelade cue från pågående punkt och framåt */
 const armed=()=>{for(let i=Math.max(0,S.cur);i<S.items.length;i++)if(S.items[i].cue&&!played(i))return i;return null};
 /* allt mot Spotify körs i tur och ordning, så att GO aldrig krockar med en förladdning */
 const run=fn=>queue=queue.then(async()=>{R.busy=true;try{await fn()}catch(e){R.msg=SP.errorText(e)}finally{R.busy=false;bump()}});

 function setEnd(s){clearTimeout(endT);endT=null;
  if(!s||!s.item||!s.is_playing)return;R.pos=s.progress_ms;R.posAt=Date.now();R.dur=s.item.duration_ms;
  /* i spellistan går Spotify vidare till nästa låt; pausa strax före slutet i stället */
  endT=setTimeout(()=>run(async()=>{await SP.pause(cfg.device);stopped()}),Math.max(0,R.dur-R.pos-350))}
 function stopped(){R.playing=false;R.row=null;clearTimeout(endT);preload()}

 async function startRow(i){const it=S.items[i],c=it.cue,k=key(i);
  const go=async()=>{if(R.prepped===k)await SP.resume(cfg.device);else await SP.play(cfg.device,S.sp.id,c.uri,c.start)};
  R.msg='';
  try{await go()}catch(e){if(e.reason!=='NO_ACTIVE_DEVICE'&&e.status!==404)throw e;await SP.wake(cfg.device);R.prepped=null;await go()}
  R.prepped=null;
  if(!S.played.includes(it.id)){S.played.push(it.id);save()}
  if(await SP.waitUntilPlaying()){R.playing=true;R.row=i;setEnd(await SP.state())}
  else R.msg='Spotify tog emot GO men enheten startade inte. '+SP.IDLE_HINT}

 /* förladdar nästa cue pausad på starttiden med volym 0, så att GO bara behöver återuppta */
 function preload(){if(!cfg.preload||!ready())return;run(async()=>{const i=armed();if(R.playing||i==null||R.prepped===key(i))return;
  const s=await SP.state();const vol=s&&s.device&&s.device.volume_percent>0?s.device.volume_percent:(cfg.volume||100);cfg.volume=vol;saveCfg();
  const c=S.items[i].cue;
  try{await SP.volume(cfg.device,0);await SP.play(cfg.device,S.sp.id,c.uri,c.start);
   if(await SP.waitUntilPlaying()){await SP.pause(cfg.device);await SP.seek(cfg.device,c.start);R.prepped=key(i);R.msg=''}
   else R.msg='Förladdningen misslyckades. '+SP.IDLE_HINT}
  catch(e){R.prepped=null;R.msg='Förladdningen misslyckades, låten startas direkt vid GO ('+SP.errorText(e)+')'}
  finally{try{await SP.volume(cfg.device,vol)}catch(e){}}})}

 /* punkt startad: med Nästa spelas punktens cue direkt, av klockan bara redo */
 function onRowStart(i,manual){if(!manual||!S.items[i]||!S.items[i].cue){kick();return}
  if(!ready()){R.msg='Punkten har en ljud-cue men Spotify är inte anslutet.';bump();return}
  if(R.playing&&R.row===i)return;run(()=>startRow(i))}
 /* mellanslag: spelar nästa cue, eller pausar det som spelar (som GO i Cueify) */
 function space(){const t=Date.now();if(t-lastSpace<600)return;lastSpace=t;
  if(!ready()){R.msg='Anslut Spotify först (knappen Spotify).';bump();return}
  if(R.playing){run(async()=>{await SP.pause(cfg.device);stopped()});return}
  const i=armed();if(i==null){R.msg='Inga fler ljud-cues i schemat.';bump();return}
  run(()=>startRow(i))}
 function kick(){bump();if(!R.playing)preload()}
 /* kollar läget i Spotify, t.ex. om någon pausat direkt i appen */
 setInterval(()=>{if(!R.playing||R.busy||!ready())return;SP.state().then(s=>{if(R.busy)return;if(!s||!s.is_playing){stopped();bump()}else setEnd(s)}).catch(()=>{})},3000);

 function html(){const parts=[];const i=armed();
  if(R.playing&&R.row!=null&&S.items[R.row]){const c=S.items[R.row].cue,t=c&&track(c.uri);const pos=R.pos+(Date.now()-R.posAt);
   parts.push('<div class="snd play"><span class="sl">SPELAR</span><b>'+esc(t?t.name:'Låt')+'</b><span class="sm2">'+esc(t?t.artist:'')+' · '+songTime(Math.min(pos,R.dur))+' / '+songTime(R.dur)+'</span><button id="sStop">Paus (mellanslag)</button></div>')}
  else if(i!=null){const c=S.items[i].cue,t=track(c.uri),here=i===S.cur;
   parts.push('<div class="snd ready"><span class="sl">'+(here?'LJUD REDO':'NÄSTA LJUD')+'</span><b>'+esc(t?t.name:'Okänd låt')+'</b><span class="sm2">från '+songTime(c.start)+(here?'':' · '+esc(label(S.items[i])))+(R.prepped===key(i)?' · förladdad':'')+'</span><button id="sGo">▶ Spela (mellanslag)</button></div>')}
  if(R.msg)parts.push('<div class="snd"><span class="err">'+esc(R.msg)+'</span></div>');
  return parts.join('')}

 return {cfg,saveCfg,R,track,played,ready,onRowStart,space,kick,html,preload,ver:()=>v,
  stop:()=>{if(R.playing)run(async()=>{await SP.pause(cfg.device);stopped()})},
  clearPrep:()=>{R.prepped=null;R.msg=''},say:t=>{R.msg=t;bump()}};
})();

/* ---------- render ---------- */
let lastKey='',lastEdit=0,lastCur=-1;
const hasCue=()=>S.items.some(x=>x.cue);
function chip(x){if(!x.cue)return '';const t=Snd.track(x.cue.uri);return '<span class="chip'+(S.played.includes(x.id)?' played':'')+'">♪ '+esc(t?t.name+' – '+t.artist:'Okänd låt')+' · från '+songTime(x.cue.start)+'</span>'}
function render(force){tick();const n=nowM(),r=sched(),c=S.cur,it=S.items[c],R=r[c];
 $('clock').textContent=fmt(Math.floor(n));
 $('snd').outerHTML='<div class="snd-wrap" id="snd">'+Snd.html()+'</div>';
 const nx=it?S.items[c+1]:null,NR=r[c+1];
 if(!it){$('cdLab').textContent='SLUT';$('cd').textContent='–';$('bMain').textContent='Slut';$('prog').style.width='0'}
 else{const started=it.act!=null,left=R.e-n,cd=$('cd');
  $('bHold').setAttribute('aria-pressed',!!S.hold);
  if(!started){$('cdLab').textContent='STARTAR OM';cd.textContent=mmss(Math.max(0,R.s-n));cd.classList.remove('over')}
  else if(left<0){$('cdLab').textContent=S.hold?'HÅLLER · ÖVER TID':'ÖVER TID';cd.textContent='+'+mmss(left);cd.classList.add('over')}
  else{$('cdLab').textContent=S.hold?'HÅLLER · KVAR':'KVAR';cd.textContent=mmss(left);cd.classList.remove('over')}
  $('prog').style.width=started?Math.min(100,Math.max(0,(n-R.s)/Math.max(it.dur,.01)*100))+'%':'0';
  $('bMain').textContent=started?'Nästa ▶':'Starta nu ▶';
  const d=nx?NR.s-nx.os:R.s-it.os,dr=$('drift');dr.textContent=Math.round(d)===0?'I tid':sgn(d)+' min mot plan';dr.className='pill'+(Math.round(d)>0?' late':Math.round(d)<0?' early':'')}
 $('bSp').classList.toggle('on',Snd.ready());
 /* Ljud/Musik visas alltid när någon punkt har en Spotify-cue, eftersom cuen ligger där */
 const vis=S.cols.filter(k=>k.id==='p'||(k.id==='ljud'&&hasCue())||!HID[k.id]);
 const key=JSON.stringify([c,r.map(x=>Math.round(x.s)),lastEdit,vis.map(v=>v.id),it&&it.act!=null,S.hold,Snd.ver()]);
 if(!force&&key===lastKey)return;lastKey=key;
 const cues=x=>{const lc=(S.cols.find(k=>lines(x.c[k.id]).length)||{}).id;const pl=lines(x.c.p).slice(1);return (pl.length?'<div class="cue"><span class="cl">Händelse</span>'+cell(pl.join('\n'))+'</div>':'')+vis.filter(k=>k.id!=='p').map(k=>{const l=lines(x.c[k.id]).slice(k.id===lc?1:0);return l.length?'<div class="cue" style="border-left-color:'+COLC[S.cols.indexOf(k)%COLC.length]+'"><span class="cl">'+esc(k.n)+'</span>'+cell(l.join('\n'))+'</div>':''}).join('')};
 if(it){const started=it.act!=null;$('nowLab').textContent=!started?'VÄNTAR':S.hold?'NU · HÅLLER':'NU';$('nowTime').textContent=fmt(R.s)+'–'+fmt(R.e)+' · '+it.dur+' min'+(it.locked?' 🔒':'');$('nowT').textContent=label(it);$('nowCues').innerHTML=cues(it)}
 else{$('nowLab').textContent='NU';$('nowTime').textContent='';$('nowT').textContent='Schemat är slut';$('nowCues').innerHTML=''}
 $('tbl').innerHTML='<thead><tr class="hrow"><th class="tc">Tid</th>'+vis.map(k=>'<th style="box-shadow:inset 0 -3px '+COLC[S.cols.indexOf(k)%COLC.length]+'">'+esc(k.n)+'</th>').join('')+'</tr></thead><tbody>'+
  S.items.map((x,i)=>{const q=r[i],mv=Math.round(q.s-x.os);return '<tr class="'+(i<c?'done':'')+(i===c?' cur':'')+(i===c+1?' nx':'')+'" data-i="'+i+'"><td class="tc" data-l="Tid">'+(i===c+1?'<span class="nl">NÄSTA</span>':'')+'<span class="t">'+fmt(q.s)+'</span>'+(mv&&i>=c?'<span class="sm">plan '+fmt(x.os)+'</span>':'')+'<span class="sm">'+x.dur+' min'+(x.locked?' 🔒':'')+'</span>'+(q.clash?'<span class="sm warn">krock '+Math.round(q.clash)+'</span>':'')+'</td>'+vis.map(k=>'<td data-l="'+esc(k.n)+'">'+(k.id==='ljud'?chip(x):'')+cell(x.c[k.id])+'</td>').join('')+'</tr>'}).join('')+'</tbody>';
 $('notes').classList.toggle('hide',!S.notes);$('notesL').innerHTML=lines(S.notes).map(x=>'<li>'+esc(x)+'</li>').join('');
 $('msg').textContent=S.sample?'Exempelschema med påhittat innehåll.':'';
 if(c!==lastCur){lastCur=c;const row=$('tbl').querySelector('tr.cur');if(row){const wr=document.querySelector('.sched .wrap');setTimeout(()=>{try{wr.scrollTo({top:Math.max(0,row.offsetTop-$('tbl').tHead.offsetHeight-6),behavior:'smooth'})}catch(e){}},50)}}
}
const ch=()=>{lastEdit++;save();render(true)};

/* ---------- körning ---------- */
const nowR=()=>Math.round(nowM()*10)/10;
$('bMain').onclick=()=>{const it=S.items[S.cur];if(!it)return;const n=nowR();S.hold=false;
 if(it.act==null){it.act=n;S.log.push({i:S.cur,at:n})}else{S.cur++;const nx=S.items[S.cur];if(nx){nx.act=n;S.log.push({i:S.cur,at:n})}}ch();Snd.onRowStart(S.cur,true)};
$('bBack').onclick=()=>{if(S.cur<=0)return;if(S.items[S.cur])S.items[S.cur].act=null;S.cur--;S.hold=true;
 /* punkterna efter den vi backar till får sina cues tillbaka */
 const ids=new Set(S.items.slice(S.cur+1).map(x=>x.id));S.played=S.played.filter(id=>!ids.has(id));Snd.clearPrep();ch();Snd.kick()};
$('bHold').onclick=()=>{S.hold=!S.hold;ch()};
$('bShift').onclick=e=>two(e.target,'Flyttar alla tider – tryck igen',()=>{const d=Math.round(nowM())-S.items[0].os;S.items.forEach(x=>{x.os+=d;x.act=null});S.cur=0;S.log=[];S.played=[];S.hold=false;lastCur=-1;Snd.clearPrep();ch();Snd.kick()});
document.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{const it=S.items[S.cur];if(!it)return;it.dur=Math.max(0,it.dur+ +b.dataset.d);ch()});
$('bReset').onclick=e=>two(e.target,'Säker? Tryck igen',()=>{S.items.forEach(x=>{const o=S.orig&&S.orig[x.id];if(o){x.os=o.os;x.dur=o.dur}x.act=null});S.cur=0;S.log=[];S.played=[];S.hold=false;lastCur=-1;Snd.clearPrep();ch();Snd.kick()});
$('bLog').onclick=async()=>{const r=sched();const txt=S.items.map((x,i)=>{const a=S.log.filter(l=>l.i===i).pop();return 'Plan '+fmt(x.os)+' · '+(a?'Start '+fmt(a.at)+' ('+sgn(a.at-x.os)+' min)':'Ej startad, beräknad '+fmt(r[i].s))+' · '+label(x)}).join('\n');try{await navigator.clipboard.writeText(txt);$('msg').textContent='Loggen är kopierad.'}catch(e){$('msg').textContent='Kunde inte kopiera automatiskt.'}};
let wl=null;$('bWake').onclick=async()=>{try{if(wl){await wl.release();wl=null}else{wl=await navigator.wakeLock.request('screen');wl.addEventListener('release',()=>{wl=null;$('bWake').textContent='Skärm vaken'})}$('bWake').textContent=wl?'Skärm vaken ✓':'Skärm vaken'}catch(e){$('bWake').textContent='Ej möjligt här'}};
/* knapparna i ljudraden ritas om varje sekund, så klicken fångas på panelen */
document.querySelector('.nowp').addEventListener('click',e=>{if(e.target.closest('#sGo,#sStop'))Snd.space()});
const modalOpen=()=>!!document.querySelector('.modal.on')||!$('impWrap').classList.contains('hide');
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){document.querySelectorAll('.modal.on').forEach(m=>m.classList.remove('on'));return}
 if(e.code!=='Space'||e.repeat||modalOpen()||(e.target.closest&&e.target.closest('input,textarea,select')))return;
 e.preventDefault();Snd.space()});

/* ---------- redigera punkt ---------- */
let ei=-1;const two=(b,txt,fn)=>{if(b.dataset.arm){fn();return}b.dataset.arm=1;const o=b.textContent;b.textContent=txt;setTimeout(()=>{delete b.dataset.arm;b.textContent=o},3000)};
let edStart=0;function openEd(i){ei=i;const x=S.items[i],q=sched()[i];edStart=Math.round(q.s);$('eS').value=fmt(q.s);$('ePlan').textContent=Math.round(q.s)!==Math.round(x.os)?'Kundens plan: '+fmt(x.os):'';$('eD').value=x.dur;$('eL').checked=!!x.locked;
 const tr=(S.sp&&S.sp.tracks)||[],cu=x.cue;
 $('eTr').innerHTML='<option value="">Ingen</option>'+(cu&&!tr.some(t=>t.uri===cu.uri)?'<option value="'+esc(cu.uri)+'">(låt utanför spellistan)</option>':'')+tr.map((t,k)=>'<option value="'+esc(t.uri)+'">'+(k+1)+'. '+esc(t.name)+' – '+esc(t.artist)+' ('+songTime(t.ms)+')</option>').join('');
 $('eTr').value=cu?cu.uri:'';$('eSt').value=cu?songTime(cu.start):'0:00';
 $('eCueMsg').textContent=tr.length?'':'Hämta en spellista under Spotify för att välja låtar.';$('eTr').disabled=!tr.length&&!cu;
 $('eCols').innerHTML=S.cols.map(k=>'<div style="margin-bottom:10px"><label for="e_'+k.id+'">'+esc(k.n)+' (en rad per punkt)</label><textarea id="e_'+k.id+'"></textarea></div>').join('');
 S.cols.forEach(k=>$('e_'+k.id).value=x.c[k.id]||'');$('mEd').classList.add('on')}
const closeEd=()=>$('mEd').classList.remove('on');
$('tbl').onclick=e=>{const tr=e.target.closest('tr[data-i]');if(tr)openEd(+tr.dataset.i)};
$('eCancel').onclick=closeEd;$('mEd').onclick=e=>{if(e.target.id==='mEd')closeEd()};
$('eSave').onclick=()=>{const x=S.items[ei],p=parseT($('eS').value);
 const uri=$('eTr').value;let cue=null;
 if(uri){const st=songMs($('eSt').value),t=Snd.track(uri);
  if(st==null){$('eCueMsg').textContent='"'+$('eSt').value+'" är ingen giltig tid. Skriv t.ex. 1:23 eller 1:23.5.';return}
  if(t&&st>=t.ms){$('eCueMsg').textContent='Starttiden är efter låtens slut ('+songTime(t.ms)+').';return}
  cue={uri,start:st}}
 const changed=JSON.stringify(cue)!==JSON.stringify(x.cue||null);if(cue)x.cue=cue;else delete x.cue;
 if(changed){S.played=S.played.filter(id=>id!==x.id);Snd.clearPrep()}
 x.dur=Math.max(0,+$('eD').value||0);x.locked=$('eL').checked;
 if(p!=null&&(p!==edStart||x.locked)){if(x.act!=null&&ei<=S.cur)x.act=p;else if(ei===0||x.locked)x.os=p;else{const pr=S.items[ei-1],ps=sched()[ei-1].s;pr.dur=Math.max(0,Math.round(p-ps));x.os=p}}
 S.cols.forEach(k=>x.c[k.id]=$('e_'+k.id).value);S.sample=false;closeEd();ch();if(changed)Snd.kick()};
$('eDel').onclick=e=>two(e.target,'Säker? Tryck igen',()=>{S.items.splice(ei,1);if(S.cur>=S.items.length)S.cur=Math.max(0,S.items.length-1);closeEd();ch();Snd.kick()});
const addAfter=i=>{const p=S.items[i],q=p?sched()[i]:null;S.items.splice(i+1,0,{id:uid(),os:q?Math.round(q.e):Math.floor(nowM()),dur:10,locked:false,act:null,c:{}});ch();openEd(i+1)};
$('eAfter').onclick=()=>{closeEd();addAfter(ei)};$('bAdd').onclick=()=>addAfter(S.items.length-1);

/* ---------- kolumner ---------- */
function colList(){$('colList').innerHTML='<div class="colrow"><input type="checkbox" checked disabled aria-label="Tid visas alltid"><b>Tid</b><span class="note">alltid</span><span></span></div>'+S.cols.map((k,i)=>'<div class="colrow" data-id="'+k.id+'"><input type="checkbox" aria-label="Visa '+esc(k.n)+'" '+(k.id==='p'||(k.id==='ljud'&&hasCue())?'checked disabled':HID[k.id]?'':'checked')+'>'+(isStd(k.id)?'<b>'+esc(k.n)+'</b>':'<input type="text" value="'+esc(k.n)+'" aria-label="Namn">')+'<button data-a="up" aria-label="Flytta upp" '+(i?'':'disabled')+'>↑</button>'+(isStd(k.id)?'<span></span>':'<button data-a="del">Ta bort</button>')+'</div>').join('')}
$('bCols').onclick=()=>{colList();$('mCols').classList.add('on')};
$('colList').onchange=e=>{const row=e.target.closest('.colrow');if(!row)return;const id=row.dataset.id,k=S.cols.find(c=>c.id===id);
 if(e.target.type==='checkbox'){if(e.target.checked)delete HID[id];else HID[id]=1;saveHid();render(true)}else{k.n=e.target.value.trim()||'Kolumn';ch()}};
$('colList').onclick=e=>{const b=e.target.closest('button');if(!b)return;const id=b.closest('.colrow').dataset.id,i=S.cols.findIndex(c=>c.id===id);
 if(b.dataset.a==='up'&&i>0){S.cols.splice(i-1,0,S.cols.splice(i,1)[0]);ch();colList()}
 if(b.dataset.a==='del')two(b,'Raderar text – tryck igen',()=>{S.cols.splice(i,1);S.items.forEach(x=>delete x.c[id]);ch();colList()})};
$('cAdd').onclick=()=>{S.cols.push({id:uid(),n:'Ny kolumn'});ch();colList();const ins=$('colList').querySelectorAll('input[type=text]');ins[ins.length-1].select()};
$('cDone').onclick=()=>$('mCols').classList.remove('on');$('mCols').onclick=e=>{if(e.target.id==='mCols')$('mCols').classList.remove('on')};

/* ---------- Spotify-inställningar ---------- */
let devs=[];
async function spView(){const inn=SP.loggedIn();$('spLogin').classList.toggle('hide',inn);$('spMain').classList.toggle('hide',!inn);
 $('spRedir').textContent=SP.redirectUri();$('spCidWrap').classList.toggle('hide',!!(window.CM_CONFIG&&CM_CONFIG.spotifyClientId));$('spCid').value=SP.clientId();
 $('spList').textContent=S.sp?'Hämtad: '+S.sp.name+' ('+S.sp.tracks.length+' spelbara låtar)':'Ingen spellista hämtad.';$('spPre').checked=!!Snd.cfg.preload;
 if(!inn)return;
 try{const me=await SP.me();$('spUser').textContent=me.display_name||me.id}catch(e){$('spMsg').textContent=SP.errorText(e);if(!SP.loggedIn())spView();return}
 await loadDevs()}
async function loadDevs(){try{devs=await SP.devices()}catch(e){$('spMsg').textContent=SP.errorText(e);devs=[]}
 const cur=Snd.cfg.device;
 $('spDev').innerHTML=devs.length?devs.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name)+' ('+esc(d.type)+')'+(d.is_active?' · aktiv':'')+'</option>').join(''):'<option value="">Ingen enhet – öppna Spotify på datorn eller högtalaren</option>';
 const pick=devs.find(d=>d.id===cur)||devs.find(d=>d.is_active)||devs[0];
 if(pick){$('spDev').value=pick.id;if(pick.id!==cur)selDev(pick.id)}else{$('spPre').disabled=true}}
function selDev(id){const d=devs.find(x=>x.id===id);Snd.cfg.device=id;if(d&&d.volume_percent>0)Snd.cfg.volume=d.volume_percent;Snd.saveCfg();Snd.clearPrep();
 const vol=!d||d.supports_volume!==false;$('spPre').disabled=!vol;if(!vol&&Snd.cfg.preload){Snd.cfg.preload=false;$('spPre').checked=false;Snd.saveCfg()}
 /* väcker enheten så att första GO inte fastnar på "ingen aktiv enhet" */
 if(id)SP.wake(id).catch(()=>{});render(true)}
$('bSp').onclick=()=>{$('spMsg').textContent='';$('mSp').classList.add('on');spView()};
$('spDone').onclick=()=>{$('mSp').classList.remove('on');Snd.kick()};$('mSp').onclick=e=>{if(e.target.id==='mSp'){$('mSp').classList.remove('on');Snd.kick()}};
$('spIn').onclick=async()=>{const v=$('spCid').value.trim();if(v)SP.setClientId(v);try{await SP.login()}catch(e){$('spMsg').textContent=e.message}};
$('spOut').onclick=()=>{Snd.stop();SP.logout();spView();render(true)};
$('spDevR').onclick=loadDevs;$('spDev').onchange=e=>selDev(e.target.value);
$('spPre').onchange=e=>{Snd.cfg.preload=e.target.checked;Snd.saveCfg();Snd.clearPrep()};
$('spLoad').onclick=async()=>{const id=SP.playlistId($('spLink').value),m=$('spMsg');if(!id){m.textContent='Känner inte igen länken som en Spotify-spellista.';return}
 m.textContent='Hämtar spellistan …';
 try{S.sp=await SP.loadPlaylist(id);m.textContent=S.sp.tracks.length?'Klart. Tryck på en punkt i schemat för att ge den en låt.':'Spellistan innehåller inga spelbara låtar.';Snd.clearPrep();ch();spView()}
 catch(e){m.textContent=e.status===403?'Spotify låter bara appen läsa spellistor som du själv äger eller samarbetar på. Gör en egen kopia: markera alla låtar i spellistan (Ctrl+A), högerklicka och välj Lägg till i spellista → Ny spellista. Använd länken till kopian.':'Kunde inte hämta spellistan: '+SP.errorText(e)}};

/* ---------- import ---------- */
$('bImp').onclick=()=>tab(1);$('bBackRun').onclick=()=>tab(0);
function tab(k){$('app').classList.toggle('hide',!!k);$('impWrap').classList.toggle('hide',!k);try{window.scrollTo(0,0)}catch(e){}}
function parseT(v){if(v==null||v==='')return null;if(typeof v==='number')return v>0&&v<1?Math.round(v*1440):null;const m=String(v).match(/(\d{1,2})[:.](\d{2})/);if(!m)return null;const h=+m[1],mi=+m[2];return h<24&&mi<60?h*60+mi:null}
const PK=[['ljud','Ljud/Musik'],['ljus','Ljus'],['video','Video'],['tech','Övrigt']];
let PICK={ljud:1,ljus:1,video:1,tech:0};try{Object.assign(PICK,JSON.parse(localStorage.getItem('cmpick'))||{})}catch(e){}
$('picks').innerHTML='<label class="fix"><input type="checkbox" checked disabled>Tid</label><label class="fix"><input type="checkbox" checked disabled>Händelse</label>'+PK.map(([k,l])=>'<label><input type="checkbox" data-k="'+k+'"'+(PICK[k]?' checked':'')+'>'+l+'</label>').join('');
$('picks').onchange=e=>{const k=e.target.dataset.k;if(!k)return;PICK[k]=e.target.checked?1:0;try{localStorage.setItem('cmpick',JSON.stringify(PICK))}catch(x){}};
/* fil -> text */
$('file').onchange=async e=>{const f=e.target.files[0];if(!f)return;$('fileMsg').textContent='Läser '+f.name+' …';
 try{const buf=await f.arrayBuffer();let out=[];
  if(/\.docx$/i.test(f.name)){if(!window.mammoth)throw Error('Word-läsaren laddades inte');const {value}=await mammoth.convertToHtml({arrayBuffer:buf});const doc=new DOMParser().parseFromString(value,'text/html');
   const txt=el=>{const parts=[...el.querySelectorAll('p,li')].filter(x=>!x.querySelector('p,li')).map(x=>x.textContent.trim()).filter(Boolean);return parts.length?parts.join(' / '):el.textContent.trim()};
   [...doc.body.children].forEach(el=>{if(el.tagName==='TABLE')[...el.rows].forEach(rw=>out.push([...rw.cells].map(txt).join(' | ')));else if(el.textContent.trim())out.push(...(el.tagName==='UL'||el.tagName==='OL'?[...el.children].map(li=>'• '+li.textContent.trim()):[el.textContent.trim()]))})}
  else{if(!window.XLSX)throw Error('Excel-läsaren laddades inte');const wb=XLSX.read(buf,{type:'array'});out=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:''}).map(rw=>rw.map(c=>String(c).trim()).join(' | ')).filter(l=>l.replace(/[\s|]/g,''))}
  $('paste').value=out.join('\n');$('fileMsg').textContent=f.name+' är inläst. Välj kolumner och tryck Skapa schema.'
 }catch(err){$('fileMsg').textContent='Kunde inte läsa filen: '+err.message+'. Kopiera texten och klistra in i stället.'}};
/* bygg schema av {items:[{tid,slut,handelse,ljud,ljus,video,ovrigt}],notes} */
const KEY={ljud:'ljud',ljus:'ljus',video:'video',tech:'ovrigt'};
function build(res,picks){const arr=v=>Array.isArray(v)?v.map(x=>String(x).trim()).filter(Boolean):String(v||'').split('\n').map(x=>x.trim()).filter(Boolean);
 const out=[];(res.items||[]).forEach(it=>{const os=parseT(it.tid);if(os==null)return;const last=out[out.length-1];if(last&&os<last.os&&!(last.os>=22*60&&os<4*60))return;
  const o={os,end:parseT(it.slut),dur:0,locked:/lunch|middag|sändning|live/i.test(String(it.handelse||'')),act:null,c:{p:String(it.handelse||'').trim()||'Utan rubrik'}};
  picks.forEach(k=>{const l=arr(it[KEY[k]]);if(l.length)o.c[k]=l.join('\n')});out.push(o)});
 if(!out.length)return false;
 out.forEach((x,i)=>{x.dur=Math.max(0,Math.round(x.end!=null&&x.end>x.os?x.end-x.os:(out[i+1]?out[i+1].os-x.os:15)));delete x.end;x.id='i'+i});
 /* spellistan följer med till nya schemat, cues sätts om per punkt */
 S=std({cols:STD.map(c=>({...c})),items:out,cur:0,log:[],played:[],sample:false,notes:arr(res.notes).join('\n'),hold:false,sp:S.sp,orig:Object.fromEntries(out.map(x=>[x.id,{os:x.os,dur:x.dur}]))});
 HID={};STD.forEach(c=>{if(c.id!=='p'&&!picks.includes(c.id))HID[c.id]=1});saveHid();lastCur=-1;Snd.clearPrep();save();tab(0);render(true);return true}
/* tolkning med nyckelord */
const CL=[['ljud',/låt|musik|spotify|ljud|mick|mygg|handmik|headset|spellista|spelas|outro|dj\b/i],['ljus',/ljus|belysning|strålkastare|coldspark|cold spark|rök|smoke|släck|disco|spot\b/i],['video',/bild|video|film|projektor|skärm|slide|tv-/i]];
function textRows(t){const out=[];t.split(/\r?\n/).filter(l=>l.trim()).forEach(l=>{l=l.trim();
 const m=l.match(/^(?:(?:ca|kl|cirka)\.?\s*)?(\d{1,2}[:.]\d{2}(?:\s*[-–]\s*\d{1,2}[:.]\d{2})?)(?!\d)[\s|]*(.*)$/i);
 if(m&&!/^(sek|s\b|min)/i.test(m[2])){out.push([m[1],m[2].replace(/^[\s\-–:|]+/,'')]);return}
 const p=out[out.length-1];
 if(p&&p[0]===''&&!/:$/.test(l)&&(/^[a-zåäö0-9(]/.test(l)||/[-–,+]$/.test(p[1]))){p[1]+=' '+l;return}
 out.push(['',l])});return out}
function keywordParse(text){const items=[],notes=[];let refm=false;
 textRows(text).forEach(([t,rest])=>{const parts=rest.split(/\s*\|\s*|\t|\s\/\s/).map(x=>x.trim()).filter(Boolean);const s=parseT(t);
  if(s==null&&items.length&&/^[A-ZÅÄÖ][A-ZÅÄÖ ,&\/]{4,}:?$/.test(rest))refm=true;
  if(s==null||refm){if(refm||!items.length){if(rest)notes.push(rest);return}items[items.length-1]._x.push(...parts);return}
  const end=String(t).match(/[-–]\s*(\d{1,2}[:.]\d{2})/);items.push({tid:t,slut:end?end[1]:null,handelse:parts[0]||'',_x:parts.slice(1)})});
 items.forEach(it=>{it.ljud=[];it.ljus=[];it.video=[];it.ovrigt=[];it._x.forEach(line=>line.split(/(?<=[.!?])\s+/).forEach(sen=>{sen=sen.replace(/^[•\-–]\s*/,'').trim();if(!sen)return;const ks=CL.filter(([,re])=>re.test(sen)).map(([k])=>k);(ks.length?ks:['ovrigt']).forEach(k=>it[k].push(sen))}));delete it._x});
 return{items,notes}}
$('bCreate').onclick=()=>{const text=$('paste').value.trim(),msg=$('aiMsg');if(!text){msg.textContent='Klistra in ett schema först.';return}
 const picks=PK.map(([k])=>k).filter(k=>PICK[k]);
 if(build(keywordParse(text),picks))$('msg').textContent='Schemat är skapat med '+S.items.length+' punkter. Kontrollera kolumnerna – tryck på en rad för att rätta.';
 else msg.textContent='Hittade inga klockslag i texten.'};

/* ---------- start ---------- */
render(true);setInterval(()=>render(false),1000);
SP.handleRedirect().then(r=>{if(!r)return;$('mSp').classList.add('on');spView().then(()=>{if(r!=='ok')$('spMsg').textContent=r});render(true)});
}
