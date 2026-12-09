/* Cuemanager: Körschema Live + Spotify-cues från Cueify.
   Schemat sparas på enheten (localStorage) och kan delas live via Firebase (sync.js). */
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
/* en följande enhet sparar inget: dess eget schema ligger orört tills den slutar följa */
const local=()=>{if(LV.role==='view')return;try{localStorage.setItem('cm1',JSON.stringify(S))}catch(e){$('sync').textContent='Kunde inte spara'}if(LV.role==='ctrl')lvPush()};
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
/* live-läge: off, ctrl (styrdator) eller view (följer) */
let LV={role:'off'};try{Object.assign(LV,JSON.parse(localStorage.getItem('cm_live'))||{})}catch(e){}if(!window.Live||!Live.configured())LV={role:'off'};
const saveLV=()=>{try{localStorage.setItem('cm_live',JSON.stringify(LV))}catch(e){}};

/* Tidsberäkning. Varje punkt har ett planerat klockslag (os), och det gäller alltid: en lång punkt
   före knuffar inte nästa, punkter får pågå samtidigt (t.ex. mingelpiano 18:15–19:00 och
   "Dörrarna öppnas" 18:30). Förskjutningen D (hur tidigt eller sent showen ligger) följer med nedåt:
   startas en punkt med Nästa 5 min för tidigt flyttas alla efterföljande 5 min tidigare, och startar
   en sent flyttas de senare. Håll stoppar nästa punkt tills den släpps. Låsta punkter står kvar på
   sin tid, och efter dem gäller planen igen.
   En punkt med Spotify-styrning startar aldrig av klockan: när dess tid kommer väntar den på GO
   (wait), punkten före fortsätter och väntetiden följer med nedåt som en försening. */
const manual=it=>!!(it&&it.cue&&isCtl(it.cue));
const wrapD=d=>d>720?d-1440:d<-720?d+1440:d;
function sched(){const n=nowM(),r=[],cu=S.items[S.cur],hold=S.hold&&cu&&cu.act!=null;let D=0;S.items.forEach((it,i)=>{let s,base,wait=false;
 const gate=it.act==null&&((i===S.cur+1&&cu&&cu.act!=null&&(S.hold||manual(it)))||(i===S.cur&&manual(it)));
 const held=gate?n:null;
 if(it.act!=null&&i<=S.cur)s=base=it.act;
 else if(it.locked){s=base=it.os;wait=gate&&manual(it)&&n>=s}
 else{s=base=it.os+D;if(held!=null&&held>=s){s=held;wait=manual(it)}}
 const clash=it.locked&&held!=null&&held>it.os+.01?held-it.os:0;
 D=wrapD(s-it.os);
 r.push({s,e:it.fin!=null&&i<S.cur?it.fin:s+it.dur,clash,wait,base})});return r}
/* sorterar punkter som inte startat efter planerad tid (klarar passage över midnatt) */
function arrange(){const from=S.items.findIndex((x,i)=>i>=S.cur&&x.act==null);if(from<0)return;
 const base=S.items[0].os,k=x=>x.os<base-360?x.os+1440:x.os;
 const rest=S.items.slice(from).map((x,j)=>[x,j]).sort((a,b)=>k(a[0])-k(b[0])||a[1]-b[1]).map(a=>a[0]);
 S.items.splice(from,rest.length,...rest)}
/* rullar automatiskt: startar punkter på sin tid och går vidare när nästa punkts tid kommer eller
   när punkten är slut. En punkt som inte är slut fortsätter då samtidigt med nästa.
   Ljud startas aldrig av klockan, bara av en människa (Nästa eller mellanslag). */
function tick(){const n=nowM();let changed=false,g=0;
 while(g++<1000){const it=S.items[S.cur];if(!it)break;const R=sched();
  if(it.act==null){if(manual(it))break;if(n>=R[S.cur].s){it.act=R[S.cur].s;S.log.push({i:S.cur,at:R[S.cur].s});changed=true;continue}break}
  if(S.hold||manual(S.items[S.cur+1]))break;
  if(n>=R[S.cur].e||(S.items[S.cur+1]&&n>=R[S.cur+1].s)){S.cur++;changed=true;continue}
  break}
 if(changed){lastEdit++;local();if(LV.role!=='view')Snd.kick()}}
/* punkter före den pågående som fortfarande pågår, t.ex. mingelmusik som fortsätter under nästa punkt */
const alsoRunning=r=>{const n=nowM();return S.items.map((x,i)=>[x,i]).filter(([x,i])=>i<S.cur&&x.act!=null&&r[i].e>n)};
const label=it=>{for(const c of S.cols){const l=lines(it.c[c.id]);if(l.length)return l[0]}return 'Utan text'};
const cell=v=>{const l=lines(v);return l.length>1?'<ul>'+l.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':esc(l[0]||'')};

/* ---------- ljud: cues från Spotify eller filer i showmappen ---------- */
/* Cue på en punkt: Spotify {uri,start}, fil {src:'fil',path,start,end,vol,fin,fout} eller
   Spotify-styrning {src:'spctl',act:'next'|'pause'|'play'}. Tider i ms. */
const SP=window.Spotify,FM=window.Showmapp;
const isFile=c=>!!c&&c.src==='fil';
const isCtl=c=>!!c&&c.src==='spctl';
const CTL={next:'⏭ Nästa låt (Spotify)',pause:'⏸ Pausa Spotify',play:'▶ Fortsätt Spotify'};
const baseName=p=>String(p||'').split('/').pop();
const Snd=(()=>{
 let cfg={device:'',preload:false,volume:null};try{Object.assign(cfg,JSON.parse(localStorage.getItem('cm_snd'))||{})}catch(e){}
 const saveCfg=()=>{try{localStorage.setItem('cm_snd',JSON.stringify(cfg))}catch(e){}};
 /* cur: det som spelar nu, {kind:'sp',row} eller {kind:'fil',row,el,gain,c} */
 const R={cur:null,prepped:null,note:'',msg:'',pos:0,posAt:0,dur:0,busy:false};
 let queue=Promise.resolve(),endT=null,lastSpace=0,v=0,filePrep=null,AC=null;
 const bump=()=>{v++;render(true)};
 const track=uri=>(S.sp&&S.sp.tracks||[]).find(t=>t.uri===uri);
 const key=i=>{const x=S.items[i];return x&&x.cue?x.id+'|'+JSON.stringify(x.cue):null};
 const played=i=>S.played.includes(S.items[i].id);
 const spReady=()=>SP.loggedIn()&&!!cfg.device&&!!(S.sp&&S.sp.id);
 const ready=()=>spReady()||FM.state==='ready';
 const ctlReady=()=>SP.loggedIn()&&!!cfg.device;
 const cueProblem=c=>isCtl(c)?(ctlReady()?'':'Spotify är inte anslutet eller ingen enhet är vald.'):isFile(c)?(FM.state==='needs-permission'?'Showmappen behöver återanslutas.':FM.state!=='ready'?'Ingen showmapp vald.':!FM.has(c.path)?'Hittar inte '+c.path+' i showmappen.':''):(spReady()?'':'Spotify är inte anslutet.');
 const cueName=c=>{if(isCtl(c))return CTL[c.act]||'Spotify';if(isFile(c))return baseName(c.path);const t=track(c.uri);return t?t.name:'Okänd låt'};
 /* nästa cue som väntar: första ospelade cue från pågående punkt och framåt */
 const armed=()=>{for(let i=Math.max(0,S.cur);i<S.items.length;i++)if(S.items[i].cue&&!played(i))return i;return null};
 const markPlayed=i=>{const id=S.items[i].id;if(!S.played.includes(id)){S.played.push(id);save()}};
 /* allt mot Spotify körs i tur och ordning, så att GO aldrig krockar med en förladdning */
 const run=fn=>queue=queue.then(async()=>{R.busy=true;try{await fn()}catch(e){R.msg=SP.errorText(e)}finally{R.busy=false;bump()}});
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));

 /* ----- filer: spelas i webbläsaren via Web Audio, så att volym och toning blir mjuka ----- */
 const ac=()=>AC||(AC=new (window.AudioContext||window.webkitAudioContext)());
 async function makeEl(c){const f=await FM.file(c.path);if(!f)throw new Error('Hittar inte '+c.path+' i showmappen.');
  const url=URL.createObjectURL(f),el=new Audio();el.preload='auto';el.src=url;
  try{await new Promise((ok,no)=>{el.onloadedmetadata=ok;el.onerror=()=>no(new Error('Kan inte spela '+baseName(c.path)+'. Filformatet stöds inte av webbläsaren.'))});
   el.currentTime=(c.start||0)/1000;if(el.seeking)await new Promise(ok=>el.onseeked=ok)}
  catch(e){URL.revokeObjectURL(url);throw e}
  const g=ac().createGain();g.gain.value=0;ac().createMediaElementSource(el).connect(g).connect(ac().destination);
  return {el,url,gain:g,c}}
 const release=p=>{try{p.el.pause();p.el.removeAttribute('src');p.el.load();p.gain.disconnect()}catch(e){}URL.revokeObjectURL(p.url)};
 function fadeOut(p,ms){if(p.gone)return;p.gone=true;const g=p.gain.gain,t=ac().currentTime;
  g.cancelScheduledValues(t);g.setValueAtTime(g.value,t);g.linearRampToValueAtTime(0,t+Math.max(ms,30)/1000);setTimeout(()=>release(p),Math.max(ms,30)+60)}
 async function playFile(i){const c=S.items[i].cue,k=key(i);let p=filePrep&&filePrep.key===k?filePrep.p:null;filePrep=null;
  if(!p)p=await makeEl(c);
  await ac().resume();
  const g=p.gain.gain,t=ac().currentTime,vol=(c.vol??100)/100;g.cancelScheduledValues(t);
  if(c.fin>0){g.setValueAtTime(0,t);g.linearRampToValueAtTime(vol,t+c.fin/1000)}else g.setValueAtTime(vol,t);
  await p.el.play();
  R.cur={kind:'fil',row:i,...p,ref:p};
  p.el.onended=()=>{if(R.cur&&R.cur.ref===p){R.cur=null;release(p);bump();preload()}}}
 /* stopptid och uttoning mot slutet av filen */
 setInterval(()=>{const q=R.cur;if(!q||q.kind!=='fil'||q.ref.gone)return;const c=q.c,now=q.el.currentTime*1000,end=c.end!=null?c.end:(q.el.duration||0)*1000;
  if(!end)return;const fo=c.fout||0;
  if(now>=end-Math.max(fo,40)){const p=q.ref;R.cur=null;fadeOut(p,Math.max(0,Math.min(fo,end-now)));bump();preload()}},50);
 async function prepFile(i){const k=key(i);if(filePrep&&filePrep.key===k)return;
  if(filePrep){release(filePrep.p);filePrep=null}
  try{const p=await makeEl(S.items[i].cue);if(armed()===i&&!filePrep)filePrep={key:k,p};else release(p)}catch(e){R.msg=e.message;bump()}}

 /* ----- Spotify ----- */
 function setEnd(s){clearTimeout(endT);endT=null;
  if(!s||!s.item||!s.is_playing)return;R.pos=s.progress_ms;R.posAt=Date.now();R.dur=s.item.duration_ms;
  /* i spellistan går Spotify vidare till nästa låt; pausa strax före slutet i stället */
  endT=setTimeout(()=>run(async()=>{await SP.pause(cfg.device);spStopped()}),Math.max(0,R.dur-R.pos-350))}
 function spStopped(){clearTimeout(endT);if(R.cur&&R.cur.kind==='sp'){R.cur=null;preload()}}
 /* tonar ner Spotify på cirka en sekund, pausar och återställer volymen till nästa gång */
 async function spFade(){const s=await SP.state();if(!s||!s.is_playing){spStopped();return}
  const v0=s.device&&s.device.volume_percent>0?s.device.volume_percent:(cfg.volume||100);
  try{for(const f of [.6,.3,.1]){await SP.volume(cfg.device,Math.round(v0*f));await sleep(250)}}catch(e){}
  await SP.pause(cfg.device);try{await SP.volume(cfg.device,v0)}catch(e){}}
 async function playSp(i){const c=S.items[i].cue,k=key(i);
  const go=async()=>{if(R.prepped===k)await SP.resume(cfg.device);else await SP.play(cfg.device,S.sp.id,c.uri,c.start)};
  try{await go()}catch(e){if(e.reason!=='NO_ACTIVE_DEVICE'&&e.status!==404)throw e;await SP.wake(cfg.device);R.prepped=null;await go()}
  R.prepped=null;
  if(await SP.waitUntilPlaying()){R.cur={kind:'sp',row:i};setEnd(await SP.state())}
  else R.msg='Spotify tog emot GO men enheten startade inte. '+SP.IDLE_HINT}
 /* förladdar nästa Spotify-cue pausad på starttiden med volym 0, så att GO bara behöver återuppta */
 function spPreload(){if(!cfg.preload||!spReady())return;run(async()=>{const i=armed();if((R.cur&&R.cur.kind==='sp')||i==null||isFile(S.items[i].cue)||isCtl(S.items[i].cue)||R.prepped===key(i))return;
  const s=await SP.state();const vol=s&&s.device&&s.device.volume_percent>0?s.device.volume_percent:(cfg.volume||100);cfg.volume=vol;saveCfg();
  const c=S.items[i].cue;
  try{await SP.volume(cfg.device,0);await SP.play(cfg.device,S.sp.id,c.uri,c.start);
   if(await SP.waitUntilPlaying()){await SP.pause(cfg.device);await SP.seek(cfg.device,c.start);R.prepped=key(i);R.msg=''}
   else R.msg='Förladdningen misslyckades. '+SP.IDLE_HINT}
  catch(e){R.prepped=null;R.msg='Förladdningen misslyckades, låten startas direkt vid GO ('+SP.errorText(e)+')'}
  finally{try{await SP.volume(cfg.device,vol)}catch(e){}}})}
 /* lägger nästa cue i startläge: filer alltid, Spotify bara med Förladda påslaget */
 function preload(){const i=armed();if(i==null)return;const c=S.items[i].cue;if(isCtl(c)||cueProblem(c))return;
  if(isFile(c))prepFile(i);else spPreload()}

 /* ----- GO: ny cue tar över, det som spelar tonas ut på cirka en sekund ----- */
 function go(i){const c=S.items[i].cue,prob=cueProblem(c);if(prob){R.msg=prob;bump();return}
  R.msg='';markPlayed(i);
  if(isCtl(c)){ctl(c.act);return}const old=R.cur;R.cur=null;
  if(old&&old.kind==='fil')fadeOut(old.ref,1000);
  if(isFile(c)){if(old&&old.kind==='sp'){clearTimeout(endT);run(spFade)}
   playFile(i).catch(e=>{R.msg=e.message}).finally(()=>{bump();preload()})}
  /* Spotify till Spotify byter låt direkt i samma spelare */
  else run(()=>playSp(i))}
 /* Spotify-styrning: rör bara Spotify. Nästa låt och Fortsätt låter Spotify spela vidare genom listan,
    så en tidigare låt-cue släpper sin paus vid låtens slut. Filer som spelar påverkas inte. */
 function ctl(act){if(R.cur&&R.cur.kind==='sp'){clearTimeout(endT);R.cur=null}R.prepped=null;
  run(async()=>{const d=cfg.device,wake=async fn=>{try{await fn()}catch(e){if(e.reason!=='NO_ACTIVE_DEVICE'&&e.status!==404)throw e;await SP.wake(d);await fn()}};
   if(act==='pause'){await SP.pause(d);R.note='⏸ Spotify pausad';return}
   if(act==='next'){await wake(()=>SP.next(d));await sleep(500)}
   const s0=await SP.state();if(!s0||!s0.is_playing)await wake(()=>SP.resume(d));
   if(!await SP.waitUntilPlaying()){R.msg='Spotify tog emot kommandot men enheten spelar inte. '+SP.IDLE_HINT;return}
   const s=await SP.state(),t=s&&s.item;R.note=(act==='next'?'⏭ ':'▶ ')+(t?t.name+(t.artists&&t.artists[0]?' – '+t.artists[0].name:''):'Spotify spelar')}).finally(()=>preload())}
 function stopAll(){const q=R.cur;if(!q)return;R.cur=null;
  if(q.kind==='fil'){fadeOut(q.ref,Math.max(q.c.fout||0,300));bump();preload()}
  else run(async()=>{clearTimeout(endT);await SP.pause(cfg.device);R.cur=null;preload()})}

 /* punkt startad: med Nästa spelas punktens cue direkt, av klockan bara redo */
 function onRowStart(i,manual){if(!manual||!S.items[i]||!S.items[i].cue){kick();return}
  if(R.cur&&R.cur.row===i)return;go(i)}
 /* mellanslag: spelar nästa cue, eller stoppar det som spelar (som GO i Cueify) */
 function space(){const t=Date.now();if(t-lastSpace<600)return;lastSpace=t;
  if(R.cur){stopAll();return}
  const i=armed();if(i==null){R.msg='Inga fler ljud-cues i schemat.';bump();return}
  go(i)}
 function kick(){bump();preload()}
 /* kollar läget i Spotify, t.ex. om någon pausat direkt i appen */
 setInterval(()=>{if(!R.cur||R.cur.kind!=='sp'||R.busy||!spReady())return;SP.state().then(s=>{if(R.busy||!R.cur||R.cur.kind!=='sp')return;if(!s||!s.is_playing){spStopped();bump()}else setEnd(s)}).catch(()=>{})},3000);

 function html(){const parts=[];const i=armed(),q=R.cur;
  if(q&&S.items[q.row]){const c=S.items[q.row].cue;let name,sub,pos,dur;
   if(q.kind==='fil'){name=baseName(c.path);sub='fil';pos=q.el.currentTime*1000;dur=c.end!=null?c.end:(q.el.duration||0)*1000}
   else{const t=track(c.uri);name=t?t.name:'Låt';sub=t?t.artist:'';pos=R.pos+(Date.now()-R.posAt);dur=R.dur}
   parts.push('<div class="snd play"><span class="sl">SPELAR</span><b>'+esc(name)+'</b><span class="sm2">'+esc(sub)+' · '+songTime(Math.min(pos,dur))+' / '+songTime(dur)+'</span><button id="sStop">Stopp (Esc)</button></div>')}
  if(i!=null&&!(q&&q.row===i)){const c=S.items[i].cue,here=i===S.cur,prob=cueProblem(c);
   const prepped=isFile(c)?filePrep&&filePrep.key===key(i):R.prepped===key(i);
   parts.push('<div class="snd ready"><span class="sl">'+(here?'LJUD REDO':'NÄSTA LJUD')+'</span><b>'+(isFile(c)?'♫ ':'')+esc(cueName(c))+'</b><span class="sm2">'+(isCtl(c)?'':'från '+songTime(c.start||0))+(here?'':(isCtl(c)?'':' · ')+esc(label(S.items[i])))+(prepped?' · förladdad':'')+'</span>'+(q?'':'<button id="sGo">'+(here?'▶ Spela (mellanslag)':'▶ Spela nu')+'</button>')+'</div>');
   if(prob)parts.push('<div class="snd"><span class="err">'+esc(prob)+'</span>'+(FM.state==='needs-permission'&&isFile(c)?'<button id="sRe">Återanslut showmappen</button>':'')+'</div>')}
  if(R.note&&!q)parts.push('<div class="snd"><span class="sl">SPOTIFY</span><b>'+esc(R.note)+'</b></div>');
  if(R.msg)parts.push('<div class="snd"><span class="err">'+esc(R.msg)+'</span></div>');
  return parts.join('')}

 return {cfg,saveCfg,R,track,played,ready,armed,spReady,cueProblem,cueName,onRowStart,space,kick,html,ver:()=>v,
  stop:()=>{if(R.cur&&R.cur.kind==='sp')stopAll()},
  clearPrep:()=>{R.prepped=null;R.msg='';if(filePrep){release(filePrep.p);filePrep=null}},say:t=>{R.msg=t;bump()}};
})();

/* ---------- render ---------- */
let lastKey='',lastEdit=0,lastCur=-1;
const hasCue=()=>S.items.some(x=>x.cue);
function chip(x){const c=x.cue;if(!c)return '';const pl=S.played.includes(x.id)?' played':'';
 if(isCtl(c))return '<span class="chip ctl'+pl+'">'+esc(CTL[c.act]||'Spotify')+'</span>';
 if(isFile(c)){const miss=FM.state==='ready'&&!FM.has(c.path);
  return '<span class="chip fil'+pl+(miss?' miss':'')+'">♫ '+esc(baseName(c.path))+' · från '+songTime(c.start||0)+(c.end!=null?' till '+songTime(c.end):'')+(miss?' · saknas i showmappen':'')+'</span>'}
 const t=Snd.track(c.uri);return '<span class="chip'+pl+'">♪ '+esc(t?t.name+' – '+t.artist:'Okänd låt')+' · från '+songTime(c.start)+'</span>'}
function render(force){tick();const n=nowM(),r=sched(),c=S.cur,it=S.items[c],R=r[c];
 $('clock').textContent=fmt(Math.floor(n));
 $('snd').outerHTML='<div class="snd-wrap" id="snd">'+Snd.html()+'</div>';
 const nx=it?S.items[c+1]:null,NR=r[c+1];
 if(!it){$('cdLab').textContent='SLUT';$('cd').textContent='–';$('bMain').textContent='Slut';$('prog').style.width='0'}
 else{const started=it.act!=null,left=R.e-n,cd=$('cd');
  $('bHold').setAttribute('aria-pressed',!!S.hold);
  if(!started&&R.wait){$('cdLab').textContent='VÄNTAR PÅ GO';cd.textContent='+'+mmss(n-R.base);cd.classList.add('over')}
  else if(!started){$('cdLab').textContent=manual(it)?'GO OM':'STARTAR OM';cd.textContent=mmss(Math.max(0,R.s-n));cd.classList.remove('over')}
  else if(left<0){$('cdLab').textContent=S.hold?'HÅLLER · ÖVER TID':'ÖVER TID';cd.textContent='+'+mmss(left);cd.classList.add('over')}
  else{$('cdLab').textContent=S.hold?'HÅLLER · KVAR':'KVAR';cd.textContent=mmss(left);cd.classList.remove('over')}
  $('prog').style.width=started?Math.min(100,Math.max(0,(n-R.s)/Math.max(it.dur,.01)*100))+'%':'0';
  $('bMain').textContent=started?'Nästa ▶':'Starta nu ▶';$('bMain').title='Mellanslag';
  const d=nx?NR.s-nx.os:R.s-it.os,dr=$('drift');dr.textContent=Math.round(d)===0?'I tid':sgn(d)+' min mot plan';dr.className='pill'+(Math.round(d)>0?' late':Math.round(d)<0?' early':'')}
 $('bSp').classList.toggle('on',Snd.ready());document.body.classList.toggle('sndon',!!Snd.R.cur);
 /* Ljud/Musik visas alltid när någon punkt har en Spotify-cue, eftersom cuen ligger där */
 const vis=S.cols.filter(k=>k.id==='p'||(k.id==='ljud'&&hasCue())||!HID[k.id]);
 const also=alsoRunning(r);$('also').innerHTML=also.map(([x,i])=>'<span>Pågår också: <b>'+esc(label(x))+'</b> till '+fmt(r[i].e)+'</span>').join('');
 const key=JSON.stringify([c,also.map(a=>a[1]),r.map(x=>Math.round(x.s)+(x.wait?'w':'')),lastEdit,vis.map(v=>v.id),it&&it.act!=null,S.hold,Snd.ver()]);
 if(!force&&key===lastKey)return;lastKey=key;
 const cues=x=>{const lc=(S.cols.find(k=>lines(x.c[k.id]).length)||{}).id;const pl=lines(x.c.p).slice(1);return (pl.length?'<div class="cue"><span class="cl">Händelse</span>'+cell(pl.join('\n'))+'</div>':'')+vis.filter(k=>k.id!=='p').map(k=>{const l=lines(x.c[k.id]).slice(k.id===lc?1:0);return l.length?'<div class="cue" style="border-left-color:'+COLC[S.cols.indexOf(k)%COLC.length]+'"><span class="cl">'+esc(k.n)+'</span>'+cell(l.join('\n'))+'</div>':''}).join('')};
 if(it){const started=it.act!=null;$('nowLab').textContent=!started?(R.wait?'VÄNTAR PÅ GO':'VÄNTAR'):S.hold?'NU · HÅLLER':r[c+1]&&r[c+1].wait?'NU · NÄSTA VÄNTAR PÅ GO':'NU';$('nowTime').textContent=fmt(R.s)+'–'+fmt(R.e)+' · '+it.dur+' min'+(it.locked?' 🔒':'');$('nowT').textContent=label(it);$('nowCues').innerHTML=cues(it)}
 else{$('nowLab').textContent='NU';$('nowTime').textContent='';$('nowT').textContent='Schemat är slut';$('nowCues').innerHTML=''}
 const wr=document.querySelector('.sched .wrap'),st=wr.scrollTop;
 $('tbl').innerHTML='<thead><tr class="hrow"><th class="tc">Tid</th>'+vis.map(k=>'<th style="box-shadow:inset 0 -3px '+COLC[S.cols.indexOf(k)%COLC.length]+'">'+esc(k.n)+'</th>').join('')+'</tr></thead><tbody>'+
  S.items.map((x,i)=>{const q=r[i],mv=Math.round(q.s-x.os);const run=i<c&&x.act!=null&&q.e>n;return '<tr class="'+(i<c?(run?'run':'done'):'')+(i===c?' cur':'')+(i===c+1?' nx':'')+'" data-i="'+i+'"><td class="tc" data-l="Tid">'+(i===c+1?(q.wait?'<span class="nl wt">VÄNTAR PÅ GO</span>':'<span class="nl">NÄSTA</span>'):i===c&&q.wait?'<span class="nl wt">VÄNTAR PÅ GO</span>':'')+(run?'<span class="nl rl">PÅGÅR</span>':'')+'<span class="t">'+fmt(q.s)+'</span>'+(mv&&i>=c?'<span class="sm">plan '+fmt(x.os)+'</span>':'')+'<span class="sm">'+x.dur+' min'+(x.locked?' 🔒':'')+'</span>'+(manual(x)&&x.act==null?'<span class="sm go">startas med GO</span>':'')+(q.clash?'<span class="sm warn">krock '+Math.round(q.clash)+'</span>':'')+'</td>'+vis.map(k=>'<td data-l="'+esc(k.n)+'">'+(k.id==='ljud'?chip(x):'')+cell(x.c[k.id])+'</td>').join('')+'</tr>'}).join('')+'</tbody>';
 $('notes').classList.toggle('hide',!S.notes);$('notesL').innerHTML=lines(S.notes).map(x=>'<li>'+esc(x)+'</li>').join('');
 /* exempeltexten styrs här; andra meddelanden (t.ex. efter import) får stå kvar */
 const SAMPLE='Exempelschema med påhittat innehåll.';if(S.sample)$('msg').textContent=SAMPLE;else if($('msg').textContent===SAMPLE)$('msg').textContent='';
 /* omritningen ska inte flytta schemat; byts punkt rullas den fram */
 wr.scrollTop=st;if(c!==lastCur){lastCur=c;showCur()}
}
const ch=()=>{lastEdit++;save();render(true)};
/* lägger pågående punkt överst i schemat, under rubrikraden, så att den och nästa punkt syns.
   Pågår en tidigare punkt samtidigt (t.ex. mingelmusik) och får plats, visas den också. */
function showCur(){const wr=document.querySelector('.sched .wrap'),tb=$('tbl');if(!wr||!tb)return;
 const row=tb.querySelector('tr.cur')||tb.querySelector('tbody tr:last-child');if(!row)return;
 const th=tb.tHead,hh=th&&getComputedStyle(th).display!=='none'?th.offsetHeight:0,W=wr.getBoundingClientRect();
 const at=el=>el.getBoundingClientRect().top-W.top+wr.scrollTop-hh;
 let top=at(row)-6;const run=tb.querySelector('tr.run'),nx=row.nextElementSibling;
 if(run){const rt=at(run)-6,need=(nx||row).getBoundingClientRect().bottom-run.getBoundingClientRect().top;if(need<=wr.clientHeight-hh)top=rt}
 wr.scrollTop=Math.max(0,top)}
addEventListener('resize',()=>showCur());

/* ---------- körning ---------- */
const nowR=()=>Math.round(nowM()*10)/10;
$('bMain').onclick=()=>{const it=S.items[S.cur];if(!it)return;const n=nowR();S.hold=false;
 if(it.act==null){it.act=n;S.log.push({i:S.cur,at:n})}else{it.fin=n;/* Nästa betyder att punkten är klar */S.cur++;const nx=S.items[S.cur];if(nx){nx.act=n;S.log.push({i:S.cur,at:n})}}ch();Snd.onRowStart(S.cur,true)};
$('bBack').onclick=()=>{if(S.cur<=0)return;if(S.items[S.cur])S.items[S.cur].act=null;S.cur--;delete S.items[S.cur].fin;S.hold=true;
 /* punkterna efter den vi backar till får sina cues tillbaka */
 const ids=new Set(S.items.slice(S.cur+1).map(x=>x.id));S.played=S.played.filter(id=>!ids.has(id));Snd.clearPrep();ch();Snd.kick()};
/* släpps Håll när nästa punkt redan borde ha startat, startar den nu; förseningen följer med nedåt */
$('bHold').onclick=()=>{if(S.hold){const it=S.items[S.cur],nx=S.items[S.cur+1],n=nowR();
  if(it&&it.act!=null&&nx&&nx.act==null&&!manual(nx)&&sched()[S.cur+1].s<=nowM()+.01){S.cur++;nx.act=n;S.log.push({i:S.cur,at:n})}}
 S.hold=!S.hold;ch()};
$('bShift').onclick=e=>two(e.target,'Flyttar alla tider – tryck igen',()=>{const d=Math.round(nowM())-S.items[0].os;S.items.forEach(x=>{x.os+=d;x.act=null;delete x.fin});S.cur=0;S.log=[];S.played=[];S.hold=false;lastCur=-1;Snd.clearPrep();ch();Snd.kick()});
document.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{const it=S.items[S.cur];if(!it)return;it.dur=Math.max(0,it.dur+ +b.dataset.d);ch()});
/* tillbaka till plan: importerade punkter får kundens tider, egna punkter behåller sin planerade tid */
$('bReset').onclick=e=>two(e.target,'Säker? Tryck igen',()=>{S.items.forEach(x=>{const o=S.orig&&S.orig[x.id];if(o){x.os=o.os;x.dur=o.dur}x.act=null;delete x.fin});S.cur=0;arrange();S.log=[];S.played=[];S.hold=false;lastCur=-1;Snd.clearPrep();ch();Snd.kick()});
$('bLog').onclick=async()=>{const r=sched();const txt=S.items.map((x,i)=>{const a=S.log.filter(l=>l.i===i).pop();return 'Plan '+fmt(x.os)+' · '+(a?'Start '+fmt(a.at)+' ('+sgn(a.at-x.os)+' min)':'Ej startad, beräknad '+fmt(r[i].s))+' · '+label(x)}).join('\n');try{await navigator.clipboard.writeText(txt);$('msg').textContent='Loggen är kopierad.'}catch(e){$('msg').textContent='Kunde inte kopiera automatiskt.'}};
let wl=null;$('bWake').onclick=async()=>{try{if(wl){await wl.release();wl=null}else{wl=await navigator.wakeLock.request('screen');wl.addEventListener('release',()=>{wl=null;$('bWake').textContent='Skärm vaken'})}$('bWake').textContent=wl?'Skärm vaken ✓':'Skärm vaken'}catch(e){$('bWake').textContent='Ej möjligt här'}};
/* knapparna i ljudraden ritas om varje sekund, så klicken fångas på panelen */
document.querySelector('.nowp').addEventListener('click',e=>{if(e.target.closest('#sGo,#sStop'))Snd.space();if(e.target.closest('#sRe'))fmReconnect()});
const modalOpen=()=>!!document.querySelector('.modal.on')||!$('impWrap').classList.contains('hide');
document.addEventListener('keydown',e=>{
 /* Esc stänger en öppen ruta, annars stoppas ljud som spelar */
 if(e.key==='Escape'){if(modalOpen()){stopPrev();document.querySelectorAll('.modal.on').forEach(m=>m.classList.remove('on'))}else if(Snd.R.cur)Snd.space();return}
 /* snabbknappar: mellanslag följer schemat. Har pågående punkt en cue som inte spelats (t.ex. när
    klockan startade punkten) spelas den; annars är mellanslag Nästa, som startar nästa punkts cue.
    Mellanslag hoppar aldrig fram till en cue på en senare punkt. H = Håll, ← = föregående punkt. */
 if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||modalOpen()||(e.target.closest&&e.target.closest('input,textarea,select')))return;
 const k=e.code==='Space'?'space':e.code==='KeyH'?'hold':e.code==='ArrowLeft'?'back':'';if(!k)return;
 if(LV.role==='view'){if(k==='space'&&Snd.R.cur){e.preventDefault();Snd.space()}return}
 if(k==='space'&&Snd.armed()===S.cur&&S.items[S.cur]&&S.items[S.cur].act!=null){e.preventDefault();Snd.onRowStart(S.cur,true);return}
 e.preventDefault();$(k==='space'?'bMain':k==='hold'?'bHold':'bBack').click()});

/* ---------- redigera punkt ---------- */
let ei=-1;const two=(b,txt,fn)=>{if(b.dataset.arm){fn();return}b.dataset.arm=1;const o=b.textContent;b.textContent=txt;setTimeout(()=>{delete b.dataset.arm;b.textContent=o},3000)};
/* startad punkt: fältet är den verkliga starttiden. Annars är det den planerade tiden, och
   beräknad tid (med förskjutning) visas under. */
let edStart=0,edStarted=false;function openEd(i){ei=i;const x=S.items[i],q=sched()[i];edStarted=x.act!=null&&i<=S.cur;
 edStart=Math.round(edStarted?x.act:x.os);$('eS').value=fmt(edStart);$('eSL').textContent=edStarted?'Startade':'Planerad start';
 $('ePlan').textContent=edStarted?(Math.round(x.act)!==Math.round(x.os)?'Planerad: '+fmt(x.os):''):(Math.round(q.s)!==Math.round(x.os)?'Beräknad just nu: '+fmt(q.s):'');$('eD').value=x.dur;$('eL').checked=!!x.locked;
 fillCue(x.cue);
 $('eCols').innerHTML=S.cols.map(k=>'<div style="margin-bottom:10px"><label for="e_'+k.id+'">'+esc(k.n)+' (en rad per punkt)</label><textarea id="e_'+k.id+'"></textarea></div>').join('');
 S.cols.forEach(k=>$('e_'+k.id).value=x.c[k.id]||'');$('mEd').classList.add('on')}
const secTxt=ms=>ms?String(ms/1000).replace('.',','):'';
const secs=v=>{v=String(v??'').trim().replace(',','.');if(!v)return 0;const n=+v;return isFinite(n)&&n>=0?Math.round(n*1000):null};
function fillCue(cu){const tr=(S.sp&&S.sp.tracks)||[],sp=cu&&!isFile(cu)&&!isCtl(cu)?cu:null,fc=isFile(cu)?cu:null;
 $('eTr').innerHTML=(sp&&!tr.some(t=>t.uri===sp.uri)?'<option value="'+esc(sp.uri)+'">(låt utanför spellistan)</option>':'')+tr.map((t,k)=>'<option value="'+esc(t.uri)+'">'+(k+1)+'. '+esc(t.name)+' – '+esc(t.artist)+' ('+songTime(t.ms)+')</option>').join('');
 $('eTr').value=sp?sp.uri:(tr[0]?tr[0].uri:'');$('eSt').value=sp?songTime(sp.start):'0:00';
 const fl=FM.list();
 $('eFile').innerHTML=(fc&&!fl.includes(fc.path)?'<option value="'+esc(fc.path)+'">'+esc(fc.path)+' (saknas)</option>':'')+fl.map(p=>'<option value="'+esc(p)+'">'+esc(p)+'</option>').join('');
 $('eFile').value=fc?fc.path:(fl[0]||'');
 $('eFS').value=fc?songTime(fc.start||0):'0:00';$('eFE').value=fc&&fc.end!=null?songTime(fc.end):'';$('eFV').value=fc?(fc.vol??100):100;
 $('eFI').value=fc?secTxt(fc.fin):'';$('eFO').value=fc?secTxt(fc.fout):'';
 $('eCtl').value=isCtl(cu)?cu.act:'next';
 setSrc(cu?(isCtl(cu)?'ctl':isFile(cu)?'fil':'sp'):'')}
function setSrc(s){document.querySelectorAll('input[name=eSrc]').forEach(r=>r.checked=r.value===s);$('eSpF').classList.toggle('hide',s!=='sp');$('eFilF').classList.toggle('hide',s!=='fil');$('eCtlF').classList.toggle('hide',s!=='ctl');
 $('eCueMsg').textContent=s==='ctl'?'Styr Spotify på vald enhet utan att byta spellista. Nästa låt fungerar som ⏭ i Spotify-appen och spelar sedan vidare genom listan.':s==='sp'&&!((S.sp&&S.sp.tracks)||[]).length?'Hämta en spellista under Ljud → Spotify för att välja låtar.':
  s==='fil'&&FM.state==='needs-permission'?'Showmappen behöver återanslutas under Ljud.':s==='fil'&&FM.state!=='ready'?'Välj en showmapp under Ljud för att välja filer.':s==='fil'&&!FM.list().length?'Showmappen innehåller inga ljudfiler.':''}
document.querySelectorAll('input[name=eSrc]').forEach(r=>r.onchange=()=>{stopPrev();setSrc(r.value)});
/* provlyssning i redigeringsrutan, för att hitta rätt starttid */
let prev=null,prevT=null;
function stopPrev(){if(prev){prev.pause();URL.revokeObjectURL(prev.src);prev=null}clearInterval(prevT);$('ePrev').textContent='▶ Provlyssna';$('ePos').textContent=''}
$('ePrev').onclick=async()=>{if(prev){stopPrev();return}const path=$('eFile').value;if(!path)return;
 try{const f=await FM.file(path);if(!f)throw new Error('Hittar inte filen i showmappen.');
  const el=new Audio(URL.createObjectURL(f)),vv=$('eFV').value===''?100:+$('eFV').value;el.volume=Math.min(1,Math.max(0,vv/100));
  await new Promise((ok,no)=>{el.onloadedmetadata=ok;el.onerror=()=>no(new Error('Filformatet stöds inte av webbläsaren.'))});
  el.currentTime=(songMs($('eFS').value)||0)/1000;prev=el;await el.play();$('ePrev').textContent='■ Stoppa';
  const upd=()=>{if(prev===el)$('ePos').textContent=songTime(el.currentTime*1000)+' / '+songTime(el.duration*1000)};upd();prevT=setInterval(upd,200);el.onended=stopPrev}
 catch(e){stopPrev();$('eCueMsg').textContent=e.message}};
$('eSet').onclick=()=>{if(!prev){$('eCueMsg').textContent='Starta provlyssningen och tryck här på rätt ställe i filen.';return}$('eFS').value=songTime(Math.round(prev.currentTime*10)*100);$('eCueMsg').textContent=''};
$('eFile').onchange=stopPrev;
const closeEd=()=>{stopPrev();$('mEd').classList.remove('on')};
$('tbl').onclick=e=>{if(LV.role==='view')return;const tr=e.target.closest('tr[data-i]');if(tr)openEd(+tr.dataset.i)};
$('eCancel').onclick=closeEd;$('mEd').onclick=e=>{if(e.target.id==='mEd')closeEd()};
function readCue(){const bad=t=>{$('eCueMsg').textContent=t;return false};const src=(document.querySelector('input[name=eSrc]:checked')||{}).value||'';
 if(src==='ctl')return {src:'spctl',act:$('eCtl').value};
 if(src==='sp'){const uri=$('eTr').value;if(!uri)return bad('Välj en låt.');const st=songMs($('eSt').value),t=Snd.track(uri);
  if(st==null)return bad('"'+$('eSt').value+'" är ingen giltig tid. Skriv t.ex. 1:23 eller 1:23.5.');
  if(t&&st>=t.ms)return bad('Starttiden är efter låtens slut ('+songTime(t.ms)+').');
  return {uri,start:st}}
 if(src==='fil'){const path=$('eFile').value;if(!path)return bad('Välj en fil.');
  const st=songMs($('eFS').value),et=$('eFE').value.trim(),en=et?songMs(et):null,fi=secs($('eFI').value),fo=secs($('eFO').value),vo=$('eFV').value===''?100:Math.round(+$('eFV').value);
  if(st==null)return bad('Starttiden "'+$('eFS').value+'" är ingen giltig tid. Skriv t.ex. 0:14 eller 0:14.5.');
  if(et&&en==null)return bad('Stopptiden "'+et+'" är ingen giltig tid.');
  if(en!=null&&en<=st)return bad('Stopptiden måste vara efter starttiden.');
  if(fi==null||fo==null)return bad('Toning anges i sekunder, t.ex. 2 eller 1,5.');
  if(!(vo>=0&&vo<=100))return bad('Volymen ska vara mellan 0 och 100 %.');
  return {src:'fil',path,start:st,end:en,vol:vo,fin:fi,fout:fo}}
 return null}
$('eSave').onclick=()=>{const x=S.items[ei],p=parseT($('eS').value);
 const cue=readCue();if(cue===false)return;
 const changed=JSON.stringify(cue)!==JSON.stringify(x.cue||null);if(cue)x.cue=cue;else delete x.cue;
 if(changed){S.played=S.played.filter(id=>id!==x.id);Snd.clearPrep()}
 x.dur=Math.max(0,+$('eD').value||0);x.locked=$('eL').checked;
 /* en ny tid ändrar bara den här punkten; den sorteras in på rätt plats efter planerad tid */
 if(p!=null&&p!==edStart){if(edStarted)x.act=p;else x.os=p}
 if(!edStarted)arrange();
 S.cols.forEach(k=>x.c[k.id]=$('e_'+k.id).value);S.sample=false;closeEd();ch();if(changed)Snd.kick()};
$('eDel').onclick=e=>two(e.target,'Säker? Tryck igen',()=>{S.items.splice(ei,1);if(S.cur>=S.items.length)S.cur=Math.max(0,S.items.length-1);closeEd();ch();Snd.kick()});
/* ny punkt planeras där punkten före slutar enligt plan; den sorteras om när tiden sparas */
const addAfter=i=>{const p=S.items[i];S.items.splice(i+1,0,{id:uid(),os:p?Math.round((p.act!=null&&i<=S.cur?sched()[i].e:p.os+p.dur)%1440):Math.floor(nowM()),dur:10,locked:false,act:null,c:{}});ch();openEd(i+1)};
$('eAfter').onclick=()=>{closeEd();addAfter(ei)};$('bAdd').onclick=()=>addAfter(S.items.length-1);

/* ---------- kolumner ---------- */
function colList(){const ro=LV.role==='view';$('colList').innerHTML='<div class="colrow"><input type="checkbox" checked disabled aria-label="Tid visas alltid"><b>Tid</b><span class="note">alltid</span><span></span></div>'+S.cols.map((k,i)=>'<div class="colrow" data-id="'+k.id+'"><input type="checkbox" aria-label="Visa '+esc(k.n)+'" '+(k.id==='p'||(k.id==='ljud'&&hasCue())?'checked disabled':HID[k.id]?'':'checked')+'>'+(ro||isStd(k.id)?'<b>'+esc(k.n)+'</b>':'<input type="text" value="'+esc(k.n)+'" aria-label="Namn">')+(ro?'<span></span><span></span>':'<button data-a="up" aria-label="Flytta upp" '+(i?'':'disabled')+'>↑</button>'+(isStd(k.id)?'<span></span>':'<button data-a="del">Ta bort</button>'))+'</div>').join('')}
$('bCols').onclick=()=>{colList();$('mCols').classList.add('on')};
$('colList').onchange=e=>{const row=e.target.closest('.colrow');if(!row)return;const id=row.dataset.id,k=S.cols.find(c=>c.id===id);
 if(e.target.type==='checkbox'){if(e.target.checked)delete HID[id];else HID[id]=1;saveHid();render(true)}else{k.n=e.target.value.trim()||'Kolumn';ch()}};
$('colList').onclick=e=>{const b=e.target.closest('button');if(!b||LV.role==='view')return;const id=b.closest('.colrow').dataset.id,i=S.cols.findIndex(c=>c.id===id);
 if(b.dataset.a==='up'&&i>0){S.cols.splice(i-1,0,S.cols.splice(i,1)[0]);ch();colList()}
 if(b.dataset.a==='del')two(b,'Raderar text – tryck igen',()=>{S.cols.splice(i,1);S.items.forEach(x=>delete x.c[id]);ch();colList()})};
$('cAdd').onclick=()=>{if(LV.role==='view')return;S.cols.push({id:uid(),n:'Ny kolumn'});ch();colList();const ins=$('colList').querySelectorAll('input[type=text]');ins[ins.length-1].select()};
$('cDone').onclick=()=>$('mCols').classList.remove('on');$('mCols').onclick=e=>{if(e.target.id==='mCols')$('mCols').classList.remove('on')};

/* ---------- showmapp och kontroll ---------- */
function fmView(){const st=FM.state;
 $('fmStat').innerHTML=!FM.supported?'<span class="warn">Webbläsaren kan inte öppna mappar. Använd Chrome eller Edge.</span>':st==='ready'?'<b>'+esc(FM.name)+'</b> · '+FM.list().length+' ljudfiler':st==='needs-permission'?'<b>'+esc(FM.name)+'</b> · behöver återanslutas':'Ingen showmapp vald.';
 $('fmRe').classList.toggle('hide',st!=='needs-permission');$('fmPick').textContent=st==='none'?'Välj showmapp':'Byt showmapp';$('fmPick').disabled=!FM.supported;
 ['fmScan','fmSave','fmLoad'].forEach(id=>$(id).disabled=st!=='ready')}
async function fmDo(fn,okMsg){try{await fn();$('fmMsg').textContent=typeof okMsg==='function'?okMsg():okMsg||''}catch(e){if(e.name!=='AbortError')$('fmMsg').textContent=e.message}
 fmView();Snd.clearPrep();render(true);Snd.kick()}
async function fmReconnect(){await fmDo(()=>FM.reconnect())}
$('fmPick').onclick=()=>fmDo(()=>FM.pick());$('fmRe').onclick=fmReconnect;
$('fmScan').onclick=()=>fmDo(()=>FM.rescan(),'Filerna är inlästa.');
$('fmSave').onclick=()=>fmDo(()=>FM.saveShow({app:'cuemanager',ver:1,saved:new Date().toISOString(),show:S}),()=>'Schemat är sparat som '+FM.SHOW+' i '+FM.name+'.');
$('fmLoad').onclick=e=>two(e.target,'Ersätter schemat – tryck igen',()=>fmDo(async()=>{const d=await FM.loadShow();if(!d||!d.show||!d.show.items||!d.show.cols)throw new Error('Hittar ingen '+FM.SHOW+' i showmappen.');
 S=std(d.show);if(!S.played)S.played=[];lastCur=-1;save()},'Schemat är öppnat från showmappen.'));
/* går igenom alla cues: att filer finns och går att spela, att låtar finns i spellistan */
$('ckRun').onclick=async()=>{const L=$('ckList');L.innerHTML='<li>Kontrollerar …</li>';const r=sched(),out=[];let n=0;
 for(const [i,x] of S.items.entries()){const c=x.cue;if(!c)continue;n++;let p=Snd.cueProblem(c);
  if(!p&&isFile(c)){let url='';try{const f=await FM.file(c.path),el=new Audio(url=URL.createObjectURL(f));
    await new Promise((ok,no)=>{el.onloadedmetadata=ok;el.onerror=no});const d=el.duration*1000;
    if((c.start||0)>=d)p='Starttiden är efter filens slut ('+songTime(d)+').';else if(c.end!=null&&c.end>d)p='Stopptiden är efter filens slut ('+songTime(d)+').'}
   catch(e){p=baseName(c.path)+' går inte att spela i webbläsaren.'}finally{if(url)URL.revokeObjectURL(url)}}
  if(!p&&!isFile(c)&&!isCtl(c)&&!Snd.track(c.uri))p='Låten finns inte i den hämtade spellistan.';
  if(p)out.push('<li class="bad">'+esc(fmt(r[i].s)+' '+label(x)+': '+p)+'</li>')}
 L.innerHTML=!n?'<li class="ok">Schemat har inga ljud-cues.</li>':out.length?out.join(''):'<li class="ok">✓ Alla '+n+' cues är redo.</li>'};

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
$('bSp').onclick=()=>{$('spMsg').textContent='';$('fmMsg').textContent='';$('ckList').innerHTML='';fmView();$('mSp').classList.add('on');spView()};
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
/* export från Körschema Live: schemat är redan tolkat av Claude och tas in som det är */
function fromExport(text){if(!/^\s*\{/.test(text))return false;let d;try{d=JSON.parse(text)}catch(e){return 'Texten börjar som en export men är inte komplett. Kopiera hela exporten igen.'}
 const sh=d&&d.show;if(!sh||!Array.isArray(sh.items)||!Array.isArray(sh.cols))return 'Texten är inte en export från Körschema Live.';
 const str=o=>Object.fromEntries(Object.entries(o&&typeof o==='object'?o:{}).map(([k,v])=>[k,String(v??'')]));const seen=new Set();
 const items=sh.items.filter(x=>x&&Number.isFinite(+x.os)).map((x,i)=>{let id=String(x.id||'i'+i);if(seen.has(id))id=uid();seen.add(id);
  return {id,os:Math.round(+x.os),dur:Math.max(0,Math.round(+x.dur||0)),locked:!!x.locked,act:null,c:str(x.c)}});
 if(!items.length)return 'Exporten innehåller inga programpunkter.';
 S=std({cols:sh.cols.filter(c=>c&&c.id).map(c=>({id:String(c.id),n:String(c.n||'Kolumn')})),items,cur:0,log:[],played:[],sample:false,notes:String(sh.notes||''),hold:false,sp:S.sp,
  orig:Object.fromEntries(items.map(x=>[x.id,{os:x.os,dur:x.dur}]))});
 HID={};S.cols.forEach(c=>{if(isStd(c.id)&&c.id!=='p'&&!S.items.some(x=>String(x.c[c.id]||'').trim()))HID[c.id]=1});saveHid();
 lastCur=-1;Snd.clearPrep();save();tab(0);render(true);return true}
$('bCreate').onclick=()=>{const text=$('paste').value.trim(),msg=$('aiMsg');if(!text){msg.textContent='Klistra in ett schema först.';return}
 const ex=fromExport(text);
 if(ex===true){$('msg').textContent='Schemat från Körschema Live är inläst med '+S.items.length+' punkter. Lägg till ljud-cues genom att trycka på en rad.';return}
 if(ex){msg.textContent=ex;return}
 const picks=PK.map(([k])=>k).filter(k=>PICK[k]);
 if(build(keywordParse(text),picks))$('msg').textContent='Schemat är skapat med '+S.items.length+' punkter. Kontrollera kolumnerna – tryck på en rad för att rätta.';
 else msg.textContent='Hittade inga klockslag i texten.'};

/* ---------- start ---------- */
/* ---------- live-delning ---------- */
let SID='';try{SID=sessionStorage.getItem('cm_sid')||''}catch(e){}if(!SID){SID=Math.random().toString(36).slice(2,10);try{sessionStorage.setItem('cm_sid',SID)}catch(e){}}
/* bara fliken som tog styrningen styr; andra flikar och en omstartad webbläsare följer och kan ta över utan att skriva nyckeln */
if(LV.role==='ctrl'&&LV.sid!==SID){LV.role='view';saveLV()}
let lvUnsub=null,lvConn=false,lvOnline=null,lvTimer=null,lvLast='',lvFirst=false,lvGot=false,lvErr='';
const lvLink=()=>location.origin+location.pathname+'?live='+LV.code;
function lvPill(){const p=$('sync');document.body.classList.toggle('viewer',LV.role==='view');
 if(LV.role==='off'){p.textContent='Sparas på enheten';p.className='pill';return}
 const off=lvErr||lvOnline===false;p.textContent=(LV.role==='ctrl'?'Live ':'Följer ')+LV.code+(lvErr?' · fel':lvOnline===false?' · offline':LV.role==='view'&&!lvGot?' · ansluter':'');p.className='pill live'+(off?' late':'')}
function lvPush(now){clearTimeout(lvTimer);lvTimer=setTimeout(lvSend,now?0:250)}
async function lvSend(){if(LV.role!=='ctrl')return;const body=JSON.stringify(S);if(body===lvLast)return;lvLast=body;
 try{const B=await Live.backend();await B.write(LV.code,LV.key,JSON.stringify({by:SID,at:Date.now(),S}));lvErr=''}
 catch(e){lvLast='';lvErr=Live.errorText(e);$('lvMsg').textContent=lvErr}lvPill()}
async function lvWatch(){if(lvUnsub){lvUnsub();lvUnsub=null}lvGot=false;lvErr='';lvPill();
 let B;try{B=await Live.backend()}catch(e){lvErr=Live.errorText(e);$('lvMsg').textContent=lvErr;lvPill();return}
 if(!lvConn){lvConn=true;B.connected(c=>{lvOnline=c;lvPill()})}
 lvUnsub=B.watch(LV.code,v=>{
  if(LV.role==='ctrl'){
   /* första svaret är det som redan låg där; därefter betyder en annan avsändare att någon tagit över */
   if(lvFirst){lvFirst=false;return}
   let d;try{d=JSON.parse(v)}catch(e){return}if(!d||d.by===SID)return;
   LV.role='view';saveLV();$('msg').textContent='En annan enhet har tagit över styrningen. Den här enheten följer nu.'}
  if(LV.role!=='view')return;
  if(v==null){lvErr='Hittar ingen show med koden '+LV.code+'.';$('lvMsg').textContent=lvErr;lvPill();return}
  let d;try{d=JSON.parse(v)}catch(e){return}if(!d||!d.S||!d.S.items)return;
  S=std(d.S);if(!S.played)S.played=[];lvGot=true;lvErr='';lastEdit++;lvPill();render(true);if($('mLive').classList.contains('on'))lvView()},
  e=>{lvErr=Live.errorText(e);$('lvMsg').textContent=lvErr;lvPill()})}
function lvView(){const r=LV.role;$('lvOff').classList.toggle('hide',r!=='off');$('lvCtrl').classList.toggle('hide',r!=='ctrl');$('lvView').classList.toggle('hide',r!=='view');
 $('lvSetup').classList.toggle('hide',Live.configured());if(!Live.configured())$('lvOff').classList.add('hide');
 if(r==='ctrl'){$('lvC1').textContent=LV.code;$('lvLink').textContent=lvLink();$('lvKey').textContent=LV.key}
 if(r==='view'){$('lvC2').textContent=LV.code;$('lvKeyIn').placeholder=LV.key?'Nyckeln finns på enheten – tryck Ta över':'Styrnyckel'}}
const lvBusy=async(b,fn)=>{b.disabled=true;$('lvMsg').textContent='';try{await fn()}catch(e){$('lvMsg').textContent=Live.errorText(e)}finally{b.disabled=false}lvView();lvPill()};
$('bLive').onclick=()=>{$('lvMsg').textContent=lvErr;lvView();$('mLive').classList.add('on')};
$('lvDone').onclick=()=>$('mLive').classList.remove('on');
$('lvShare').onclick=e=>lvBusy(e.target,async()=>{const B=await Live.backend(),code=Live.newCode(),key=Live.newKey();await B.claim(code,key);
 LV={role:'ctrl',code,key,sid:SID};lvFirst=true;lvLast='';saveLV();await lvSend();if(lvErr)throw new Error(lvErr);lvWatch()});
const lvFollow=code=>{code=Live.norm(code);if(code.length<6)throw new Error('Showkoden har sex tecken.');
 LV={role:'view',code,key:LV.code===code?LV.key:undefined};saveLV();stopPrev();document.querySelectorAll('.modal.on').forEach(m=>m.id!=='mLive'&&m.classList.remove('on'));tab(0);lvWatch()};
$('lvFollow').onclick=e=>lvBusy(e.target,async()=>lvFollow($('lvCode').value));
$('lvTake').onclick=e=>lvBusy(e.target,async()=>{const key=Live.norm($('lvKeyIn').value)||LV.key;if(!key)throw new Error('Skriv in styrnyckeln.');if(!lvGot)throw new Error('Vänta tills schemat har kommit.');
 const B=await Live.backend();await B.write(LV.code,key,JSON.stringify({by:SID,at:Date.now(),S}));
 LV={role:'ctrl',code:LV.code,key,sid:SID};lvFirst=true;lvLast=JSON.stringify(S);saveLV();local();lvWatch();$('lvKeyIn').value='';$('msg').textContent='Den här enheten styr nu showen '+LV.code+'.'});
$('lvStop').onclick=e=>two(e.target,'Sluta dela? Tryck igen',()=>{if(lvUnsub){lvUnsub();lvUnsub=null}LV={role:'off'};saveLV();lvView();lvPill()});
$('lvLeave').onclick=()=>{if(lvUnsub){lvUnsub();lvUnsub=null}LV={role:'off'};saveLV();location.replace(location.pathname)};
$('lvCopy').onclick=async()=>{try{await navigator.clipboard.writeText(lvLink());$('lvMsg').textContent='Länken är kopierad.'}catch(e){$('lvMsg').textContent='Kopiera länken för hand.'}};
{const q=new URLSearchParams(location.search).get('live');if(q){history.replaceState(null,'',location.pathname);
 if(!Live.configured())$('msg').textContent='Länken gäller live-delning, men Firebase är inte inställt i config.js.';
 else if(!(LV.role==='ctrl'&&LV.code===Live.norm(q))&&!(LV.role==='view'&&LV.code===Live.norm(q)))try{lvFollow(q)}catch(e){}}}
if(LV.role!=='off'&&LV.code&&!lvUnsub){if(LV.role==='ctrl'){lvFirst=true;lvPush(true)}lvWatch()}
lvPill();
render(true);setInterval(()=>render(false),1000);
FM.restore().catch(()=>{}).finally(()=>{render(true);Snd.kick()});
SP.handleRedirect().then(r=>{if(!r)return;$('mSp').classList.add('on');spView().then(()=>{if(r!=='ok')$('spMsg').textContent=r});render(true)});
}
