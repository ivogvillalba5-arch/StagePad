"use strict";
{
/* ================= MOTOR DE SONIDO ================= */
const SIGS=[[2,4],[3,4],[4,4],[5,4],[6,8],[7,8],[9,8],[12,8]],SUBS=["Negras","Corcheas","Tresillos","Semicorcheas"];
const DO=["Do","Do#","Re","Mib","Mi","Fa","Fa#","Sol","Lab","La","Sib","Si"],CD=["C","C#","D","Eb","E","F","F#","G","Ab","A","Bb","B"];
const TEXN=["Cálido","Etéreo","Cuerdas","Órgano","Brillante","Coro","Profundo","Aire"],ARS=["Piano","Arpa","Campana","Saw"],ARP=["Sube","Baja","Vaivén","Salteado","Propio"],ARV=["Ninguno","Pocos","Muchos"],ARR=["Corcheas","Tresillos","Semicorch."],CHN=["Completo","Abierto","Con novena"],OCN=["Grave","Medio","Agudo"],XF=[["Rápido",.5],["Suave",.75],["Muy suave",1]];
const TPB_N=[1,2,3,4],TPB_D=[1,3,3,6];
const FIELDS=["bpm","sig","comp","sub","key","minor","tex","chord","oct","arp","aSnd","aPat","aRate","aSeq","aVar"];
const lim=(v,a,b,d)=>{v=Math.round(+v);return Number.isFinite(v)?Math.min(b,Math.max(a,v)):d};
const store={get(k,d){try{const v=JSON.parse(localStorage.getItem(k));return v??d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};

/* Arpegio propio: un carácter por paso. Del 0 al 5, qué nota del acorde suena (de grave a aguda); el punto es silencio */
const okSeq=q=>/^[0-5.]{2,16}$/.test(q)&&/\d/.test(q);
const cleanArps=a=>Array.isArray(a)?a.filter(x=>okSeq(x?.s)).slice(0,40).map(x=>({n:String(x.n||"Arpegio").slice(0,24),s:x.s})):[];
/* Mismo formato que las listas exportadas por la versión anterior */
const clean=s=>{const aSeq=okSeq(s?.aSeq)?s.aSeq:"";return{name:String(s?.name||"Sin nombre").slice(0,60),bpm:lim(s?.bpm,30,300,80),sig:SIGS.some(x=>x.join("/")===s?.sig)?s.sig:"4/4",comp:s?.comp==="eighth"?"eighth":"dot",sub:lim(s?.sub,0,3,0),key:lim(s?.key,0,11,0),minor:!!s?.minor,tex:lim(s?.tex,0,7,0),chord:lim(s?.chord,0,2,0),oct:lim(s?.oct,0,2,0),arp:!!s?.arp,aSnd:lim(s?.aSnd,0,3,0),aPat:lim(s?.aPat,0,aSeq?4:3,0),aRate:lim(s?.aRate,0,2,0),aSeq,aVar:lim(s?.aVar,0,2,1)}};
const cleanList=a=>{if(!Array.isArray(a)||!a.length)throw Error("lista");return a.slice(0,200).map(clean)};
const DEMO=[["Apertura (ejemplo)",120,7,0],["Alabanza (ejemplo)",96,2,0],["Adoración (ejemplo)",68,2,1],["Cierre (ejemplo)",74,9,2]].map(([name,bpm,key,tex])=>clean({name,bpm,key,tex}));

const saved=store.get("stagepad_songs",null);
let ask=null;
let songs=Array.isArray(saved)?saved.map(clean):DEMO.map(s=>({...s})),arps=cleanArps(store.get("stagepad_arps",[]));
const S={...DEMO[0],cut:60,mv:35,sp:55,vm:70,vp:65,va:60,metOn:true,padOn:true,split:false,xf:1,cur:0,playing:false};
{const c=store.get("stagepad_cfg",{});for(const k of["cut","mv","sp","vm","vp","va"])S[k]=lim(c[k],0,100,S[k]);S.xf=lim(c.xf,0,2,1);for(const k of["metOn","padOn","split"])if(typeof c[k]==="boolean")S[k]=c[k];S.cur=lim(c.cur,-1,songs.length-1,0)}
const saveSongs=()=>store.set("stagepad_songs",songs);
const saveCfg=()=>{const {cut,mv,sp,vm,vp,va,xf,metOn,padOn,split,cur}=S;store.set("stagepad_cfg",{cut,mv,sp,vm,vp,va,xf,metOn,padOn,split,cur})};
const sigI=()=>SIGS.findIndex(x=>x.join("/")===S.sig);
const isComp=()=>{const [n,d]=SIGS[sigI()];return d===8&&n%3===0};
const cfg=()=>{const [n]=SIGS[sigI()],dot=isComp()&&S.comp==="dot";return{beats:dot?n/3:n,tpb:(dot?TPB_D:TPB_N)[S.sub]}};
const keyTx=s=>`${DO[s.key]} ${s.minor?"menor":"mayor"} (${CD[s.key]}${s.minor?"m":""})`;
const fields=o=>Object.fromEntries(FIELDS.map(k=>[k,o[k]]));
const isDirty=()=>{const s=songs[S.cur];return !!s&&FIELDS.some(k=>s[k]!==S[k])};

/* ---------- sonido ---------- */
let arpBus,arpLp,arpLast=null,arpDel,arpAn,arpT=0,arpI=0,arpSrc=[],arpBuf=[],arpQ=[];
let airBuf,heard=false;
let ctx,metBus,padIn,padBus,metPan,padPan,metAn,padAn,gen,timer,nextT=0,idx=0,queue=[],voice=null,vkey="";
function init(){
  if(ctx){if(ctx.state!=="running")ctx.resume();return}
  ctx=new (window.AudioContext||window.webkitAudioContext)({latencyHint:"balanced"});
  metBus=ctx.createGain();padIn=ctx.createGain();padBus=ctx.createGain();metPan=ctx.createStereoPanner();padPan=ctx.createStereoPanner();
  metAn=ctx.createAnalyser();padAn=ctx.createAnalyser();metAn.fftSize=padAn.fftSize=512;
  const sr=ctx.sampleRate;
  airBuf=ctx.createBuffer(1,sr*4,sr);{const d=airBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1}
  padIn.connect(padBus);
  /* arpegio: notas ya preparadas y un eco a tiempo con el tema. Sale por el lado del pad */
  arpBus=ctx.createGain();arpBus.gain.value=0;arpDel=ctx.createDelay(2);arpAn=ctx.createAnalyser();arpAn.fftSize=512;
  {const fb=ctx.createGain(),wet=ctx.createGain(),tone=ctx.createBiquadFilter();fb.gain.value=.38;wet.gain.value=.42;tone.type="lowpass";tone.frequency.value=1700;arpDel.delayTime.value=eco();
  arpLp=ctx.createBiquadFilter();arpLp.type="lowpass";arpLp.Q.value=.4;arpLp.frequency.value=5000;arpBus.connect(arpLp);arpLp.connect(padPan);arpLp.connect(arpDel);arpDel.connect(tone);tone.connect(fb);fb.connect(arpDel);tone.connect(wet);wet.connect(padPan);arpLp.connect(arpAn)}
  arpBuf=[0,1,2,3].map(pluck);
  metBus.gain.value=0;padBus.gain.value=0;
  metBus.connect(metPan);metPan.connect(ctx.destination);metBus.connect(metAn);
  padBus.connect(padPan);padPan.connect(ctx.destination);padBus.connect(padAn);
  mix();
}
function mix(){
  if(!ctx)return;const t=ctx.currentTime;
  metBus.gain.setTargetAtTime(S.metOn?S.vm/100*.8:0,t,.008);padBus.gain.setTargetAtTime(S.vp/100,t,.03);
  if(voice){const [d,w]=blend();voice.dry.gain.setTargetAtTime(d,t,.2);voice.wet.gain.setTargetAtTime(w,t,.2)}
  arpBus.gain.setTargetAtTime(arpOn()?S.va/100*ARG:0,t,.06);metPan.pan.setTargetAtTime(S.split?-1:0,t,.02);padPan.pan.setTargetAtTime(S.split?1:0,t,.02);
}
/* ---------- arpegio ---------- */
const ARG=.45,arpOn=()=>S.arp&&S.padOn,eco=()=>Math.min(1.9,45/S.bpm);
/* Una nota de cada sonido (Do central), armónico por armónico; el resto se afina cambiando la velocidad.
   Ataque blando, pocos agudos y armónicos que se apagan de a uno, como en un instrumento de verdad */
function pluck(k){
  const sr=24000,n=Math.round(sr*[2,1.7,2,1.5][k]),b=new AudioBuffer({length:n,numberOfChannels:1,sampleRate:sr}),d=b.getChannelData(0),many=(c,f)=>Array.from({length:c},(_,i)=>f(i+1));
  const P=[
    many(12,h=>[h*Math.sqrt(1+.0004*h*h),Math.pow(h,-1.5)*Math.exp(-h/5),1.3+.7*h]),
    many(14,h=>[h,Math.abs(Math.sin(Math.PI*h*.28))*Math.pow(h,-1.2)*Math.exp(-h/6),1.9+.75*h]),
    [[1,1,1.6],[2,.26,2.8],[3,.07,5],[4.2,.03,9]],
    many(26,h=>[h,Math.exp(-h/11)/h,1.7+.42*h])][k],at=[.009,.005,.014,.007][k]; /* saw: el brillo se cierra solo, como un filtro */
  /* voces apenas desafinadas entre sí; la sierra lleva tres, para que suene ancha */
  const DT=k===3?[[1,1],[1.0045,.75],[.9957,.75]]:[[1,1],[1.0011,.6]];
  for(const [h,a,q] of P)for(const [u,g] of DT){const w=2*Math.PI*261.63*h*u/sr,e=Math.exp(-q/sr),c=2*e*Math.cos(w),z=e*e;let y1=0,y0=a*g*e*Math.sin(w);for(let i=1;i<n;i++){d[i]+=y0;const y=c*y0-z*y1;y1=y0;y0=y}}
  let m=0;for(let i=0;i<n;i++){const t=i/sr;d[i]*=(t<at?.5-.5*Math.cos(Math.PI*t/at):1)*Math.min(1,(n-i)/4800);m=Math.max(m,Math.abs(d[i]))}
  for(let i=0;i<n;i++)d[i]*=(k===3?1.05:.8)/m;return b;
}
/* las seis notas del arpegio propio. El acorde abierto no tiene la cuarta: ahí suena la quinta de al lado */
const ownNotes=()=>[0,7,12,[S.minor?15:16,19,14][S.chord],19,24];
function arpNotes(){
  if(S.aPat===4&&S.aSeq){const o=ownNotes();return[...S.aSeq].map(c=>c==="."?null:o[c])}
  const N=[S.minor?[0,7,12,15,19,24]:[0,7,12,16,19,24],[0,7,12,19,24],[0,7,12,14,19,24]][S.chord],L=N.length,up=N.map((_,i)=>i);
  return [up,[...up].reverse(),[...up,...up.slice(1,-1).reverse()],[0,2,1,3,2,4,3,L-1]][S.aPat].map(i=>N[i]);
}
function arpRate(){const c=isComp(),dot=c&&S.comp==="dot";return(dot?[3,3,6]:SIGS[sigI()][1]===8?[1,1.5,2]:[2,3,4])[S.aRate]}
/* Variación: frases de cuatro compases. El primero dice el dibujo tal cual y los otros se van soltando,
   siempre con notas del acorde. El primer paso de cada vuelta no se toca, así se sigue reconociendo */
function arpPick(seq,hard){
  const k=arpI%seq.length,raw=seq[k];
  if(!S.aVar||U.dlg==="arp"||!k)return raw;
  const bar=Math.floor(arpI/(arpRate()*cfg().beats))%4,odds=[[0,.22,.34,.5],[.25,.42,.55,.65]][S.aVar-1][bar]*(hard?.5:1),R=Math.random;
  if(R()>odds)return raw;
  if(raw!==null&&R()<.35)return null;
  if(raw===null&&(S.aVar<2||R()<.5))return null;
  const o=[...new Set(ownNotes())],i=raw===null?2:o.indexOf(raw),near=o.filter((x,j)=>j!==i&&Math.abs(j-i)<=2&&x!==arpLast);
  return near.length?near[Math.floor(R()*near.length)]:raw;
}
/* el brillo y la fuerza suben y bajan despacio, cada uno a su ritmo */
function arpAir(t){
  const p=arpI/(arpRate()*cfg().beats),d=U.dlg==="arp"?0:S.aVar;
  arpLp.frequency.setTargetAtTime(d?2700*Math.pow(2,Math.sin(p*2*Math.PI/7)*[.55,.95][d-1]):5000,t,.3);
  return d?1+Math.sin(p*2*Math.PI/4-1)*[.13,.22][d-1]:1;
}
function arpNote(semi,t,hard,pan,lev=1){
  const n=ctx.createBufferSource(),g=ctx.createGain(),p=ctx.createStereoPanner(),base=48+(S.key>7?S.key-12:S.key); /* una octava grave: arriba suena a alarma */
  n.buffer=arpBuf[S.aSnd];n.playbackRate.value=Math.pow(2,(base+semi-60)/12);g.gain.value=lev*(hard?1:.7+Math.random()*.12)*Math.pow(2,-semi/36);p.pan.value=pan;
  n.connect(g);g.connect(p);p.connect(arpBus);n.start(t);n.onended=()=>p.disconnect();arpSrc.push({n,t});
}
function arpSched(until){
  if(!arpOn()){arpI=-1;return}
  const beat=60/S.bpm,step=beat/arpRate(),seq=arpNotes();
  /* si se enciende con el tema andando, entra justo en el próximo pulso */
  if(arpI<0){arpI=0;const tpb=cfg().tpb,left=(tpb-idx%tpb)%tpb;arpT=nextT+left*beat/tpb}
  if(arpT<ctx.currentTime-.2){const k=Math.ceil((ctx.currentTime+.03-arpT)/step);arpT+=k*step;arpI+=k}
  arpSrc=arpSrc.filter(x=>x.t>ctx.currentTime);
  while(arpT<until){
    const k=arpI%seq.length;arpQ.push({t:arpT,k});
    const hard=arpI%arpRate()===0,x=arpPick(seq,hard),lev=arpAir(arpT);if(x!==null){arpNote(x,arpT,hard,arpI%2?.25:-.25,lev);arpLast=x}
    arpT+=step;arpI++;
  }
}
function arpCut(){for(const x of arpSrc)if(!ctx||x.t>ctx.currentTime)try{x.n.stop()}catch(e){}arpSrc=[];arpQ=[]}
function dropGen(){arpCut();if(gen){gen.gain.value=0;const o=gen;gen=null;setTimeout(()=>o.disconnect(),60)}}
/* click de madera: golpe corto de ruido y un cuerpo afinado que cae apenas */
function click(t,type){
  const [f,v,d]=type===0?[1580,.6,.06]:type===1?[1060,.47,.05]:[820,.17,.035],out=ctx.createGain();out.connect(gen);
  for(const [m,g,k] of[[1,1,1],[2.41,.38,.55]]){const o=ctx.createOscillator(),e=ctx.createGain();o.frequency.setValueAtTime(f*m*1.18,t);o.frequency.exponentialRampToValueAtTime(f*m,t+.008);
    e.gain.setValueAtTime(.0001,t);e.gain.exponentialRampToValueAtTime(v*g,t+.0012);e.gain.exponentialRampToValueAtTime(.0001,t+d*k);o.connect(e);e.connect(out);o.start(t);o.stop(t+d+.02);o.onended=()=>{o.disconnect();e.disconnect()}}
  const n=ctx.createBufferSource(),b=ctx.createBiquadFilter(),e=ctx.createGain();n.buffer=airBuf;b.type="bandpass";b.frequency.value=f*2.2;b.Q.value=1.2;e.gain.setValueAtTime(v*.55,t);e.gain.exponentialRampToValueAtTime(.0001,t+.012);n.connect(b);b.connect(e);e.connect(out);n.start(t,Math.random()*3,.02);n.onended=()=>out.disconnect();
}
function sched(){
  if(!S.playing||!gen)return;
  const {beats,tpb}=cfg(),total=beats*tpb,ahead=document.hidden?1.8:.25;
  if(nextT<ctx.currentTime-.2)nextT=ctx.currentTime+.03;
  while(nextT<ctx.currentTime+ahead){
    idx%=total;const beat=Math.floor(idx/tpb),sub=idx%tpb;
    click(nextT,sub?2:beat?1:0);queue.push({t:nextT,i:idx});
    nextT+=60/S.bpm/tpb;idx++;
  }
  const e=eco();if(Math.abs(arpDel.delayTime.value-e)>.002)arpDel.delayTime.setTargetAtTime(e,ctx.currentTime,.05);
  arpSched(ctx.currentTime+ahead);
}
function restart(){dropGen();gen=ctx.createGain();gen.connect(metBus);idx=0;queue=[];nextT=ctx.currentTime+.05;heard=S.metOn||arpOn();arpI=0;arpT=nextT;sched()}
document.addEventListener("visibilitychange",()=>{sched();if(!document.hidden)wake()});

let lock=null;
async function wake(){try{if(S.playing&&!document.hidden&&(!lock||lock.released))lock=await navigator.wakeLock.request("screen")}catch(e){}}
function play(){init();S.playing=true;restart();clearInterval(timer);timer=setInterval(sched,25);padSync();wake();ui()}
function stop(){S.playing=false;clearInterval(timer);dropGen();queue=[];padSync();paint(-1);try{lock?.release()}catch(e){}lock=null;ui()}
const toggle=()=>S.playing?stop():play();

/* ---------- pad: cada acorde entra y sale con su propia curva ---------- */
/* Cada acorde se calcula una sola vez, fuera de la pantalla, como un bucle sin costura de 5,5 segundos.
   Se arma el espectro (qué frecuencias suenan y cuánto se ensancha cada una, como en un grupo de músicos) y una FFT lo pasa a sonido.
   Mientras suena, el celular solo reproduce: no hay osciladores ni reverb en vivo. */
function padKit(){
  const harm=(n,f)=>Array.from({length:n},(_,i)=>f(i+1)),FORM=[[640,120,1],[1080,150,.62],[2550,260,.26],[3300,320,.16]];
  const HW={sine:()=>[1],soft:()=>harm(22,n=>Math.pow(n,-1.3)*Math.exp(-n/11)),tri:()=>harm(9,n=>n%2?1/(n*n):0),
    bow:()=>harm(28,n=>Math.pow(n,-1.05)*(n===2?1.25:n===5?.7:1)*Math.exp(-n/16)),glass:()=>[1,.04,.2,.02,.06,0,.025],
    reed:()=>[.7,1,.32,.62,0,.24,0,.2,0,0,0,.06],
    vox:f=>harm(Math.min(40,Math.max(6,Math.floor(5200/f))),n=>Math.pow(n,-.55)*(.03+FORM.reduce((a,[c,w,g])=>a+g*Math.exp(-Math.pow((n*f-c)/w,2)),0)))};
  /* capas: onda, múltiplo, nivel · bw: ancho en cents · core: parte que queda firme · lp: brillo propio */
  const TX=[
   {p:[["soft",1,.6],["sine",.5,.36],["soft",2,.16]],bw:13,core:.55,lp:.95},
   {p:[["sine",1,.5],["tri",2,.38],["glass",3,.13],["glass",4,.12]],bw:11,core:.5,lp:1.8},
   {p:[["bow",1,.7],["bow",.5,.26]],bw:20,core:.35,lp:.5,body:[[290,.35],[1150,.3]]},
   {p:[["reed",.5,.8]],bw:5,core:.8,lp:1},
   {p:[["sine",1,.45],["soft",2,.32],["glass",4,.18],["glass",8,.06]],bw:12,core:.5,lp:2.6},
   {p:[["vox",1,.8],["vox",2,.13]],bw:24,core:.35,lp:2.4,air:.03},
   {p:[["sine",.5,.6],["soft",.5,.42],["tri",1,.55]],bw:5,core:.92,lp:.45},
   {p:[["sine",1,.55],["tri",2,.16]],bw:16,core:.45,lp:1.6,air:.3}];
  const N=1<<17,RATE=24000;
  function fft(re,im){
    for(let i=1,j=0;i<N;i++){let b=N>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
    const C=new Float64Array(N/2),Z=new Float64Array(N/2);for(let i=0;i<N/2;i++){C[i]=Math.cos(2*Math.PI*i/N);Z[i]=Math.sin(2*Math.PI*i/N)}
    for(let L=2;L<=N;L<<=1){const h=L>>1,q=N/L;for(let k=0,w=0;k<h;k++,w+=q){const c=C[w],z=Z[w];for(let i=k;i<N;i+=L){const j=i+h,x=re[j]*c-im[j]*z,y=re[j]*z+im[j]*c;re[j]=re[i]-x;im[j]=im[i]-y;re[i]+=x;im[i]+=y}}}
  }
  function render(tex,base,notes,far){
    const tx=TX[tex],H=N/RATE,P=new Float32Array(N/2),K=new Float32Array(N/2),fc=3420*tx.lp;
    const spread=(F,e,bw)=>{const c=F*H,w=Math.max(.8,bw*H),a=Math.max(2,Math.floor(c-3*w)),b=Math.min(N/2-2,Math.ceil(c+3*w)),g=e/(w*1.7725);for(let k=a;k<=b;k++)P[k]+=g*Math.exp(-Math.pow((k-c)/w,2))};
    notes.forEach(([semi,ng],i)=>{
      const f=440*Math.pow(2,(base+semi-69)/12);
      for(const [w,m,g] of tx.p){
        if(m<1&&i&&w!=="reed")continue;
        HW[w](f*m).forEach((v,n)=>{const F=f*m*(n+1);if(!v||F>10500)return;
          let a=v*g*ng;for(const [c,q] of tx.body||[])a*=1+q*Math.exp(-Math.pow(Math.log2(F/c)*1.6,2));if(i>2)a/=Math.sqrt(1+Math.pow(F/2200,4));
          if(far)a*=Math.exp(-F/3200);
          const bw=F*(Math.pow(2,tx.bw*(far?2.2:1)/1200)-1)+(far?.35:0),core=far?(F<200?.88:0):F<200?Math.max(.88,tx.core):tx.core; /* graves firmes, sin vaivén */
          spread(F,a*a*(1-core),bw);if(core){const k=Math.round(F*H);if(k<N/2)K[k]+=a*Math.sqrt(core)}})}
      if(tx.air&&i<3)for(const m of[2,4])spread(f*m,Math.pow(tx.air*ng*(far?.7:1),2),f*m/16);
    });
    /* mismo volumen percibido para todos los sonidos: se pesa como el oído y según el filtro */
    let e=0;const re=new Float32Array(N),im=new Float32Array(N),R=Math.random,T=2*Math.PI;
    for(let k=2;k<N/2-1;k++){const p=P[k]+K[k]*K[k];if(p<1e-12)continue;const F=k/H,w=F*F/(F*F+6400)*(1+.6*F*F/(F*F+2250000))/(1+Math.pow(F/fc,4));e+=p*w;
      const a=Math.sqrt(P[k]),c=K[k],p1=R()*T,wide=Math.min(1,Math.max(0,(F-110)/240)),p2=p1+(R()-.5)*T*wide,q1=R()*T,q2=q1+(R()-.5)*1.7*wide;
      const lr=a*Math.cos(p1)+c*Math.cos(q1),li=a*Math.sin(p1)+c*Math.sin(q1),rr=a*Math.cos(p2)+c*Math.cos(q2),ri=a*Math.sin(p2)+c*Math.sin(q2);
      re[k]=lr-ri;im[k]=li+rr;re[N-k]=lr+ri;im[N-k]=rr-li}
    fft(re,im);const g=.115/Math.sqrt(2*e);for(let i=0;i<N;i++){re[i]*=g;im[i]*=g}
    return[re,im];
  }
  return{HW,TX,N,RATE,render};
}
const {HW,TX,N:PN,RATE}=padKit();
/* se prepara de a uno; primero lo que hace falta ya, después los temas de al lado */
const ready=new Map(),need=[];let busy=null,worker=null;
try{worker=new Worker(URL.createObjectURL(new Blob([`const K=(${padKit})();onmessage=e=>{const {k,a}=e.data,d=K.render(...a,false),w=K.render(...a,true),o=[...d,...w];postMessage({k,o},o.map(x=>x.buffer))}`],{type:"text/javascript"})));worker.onmessage=e=>done(e.data.k,e.data.o);worker.onerror=()=>{worker=null;const b=busy;busy=null;if(b)need.unshift(b);pump()}}catch(e){worker=null}
/* Un mismo bucle sirve para varios tonos: se reproduce apenas más rápido o más lento.
   Por eso alcanza con tres por sonido (Re, Fa# y Sib), y cambiar de tono es inmediato. */
const combo=s=>[s.chord?0:+s.minor,s.tex,s.chord,s.oct].join(),anchor=k=>k<4?2:k<8?6:10,chordKey=s=>s.key+","+combo(s);
function find(s){let b=null;for(const a of[2,6,10]){const k=combo(s)+"|"+a,d=s.key-a;if(ready.has(k)&&Math.abs(d)<8&&(!b||Math.abs(d)<Math.abs(b.d)))b={k,d}}
  if(b){const v=ready.get(b.k);ready.delete(b.k);ready.set(b.k,v);b.v=v}return b}
function done(k,o){const mk=(l,r)=>{const b=new AudioBuffer({length:PN,numberOfChannels:2,sampleRate:RATE});b.copyToChannel(l,0);b.copyToChannel(r,1);return b};
  ready.set(k,[mk(o[0],o[1]),mk(o[2],o[3])]);busy=null;
  for(const x of ready.keys()){if(ready.size<=20)break;ready.delete(x)}
  padSync();pump()}
function pump(){
  if(busy||!need.length)return;const j=need.shift();if(ready.has(j.k))return pump();busy=j;
  if(worker)worker.postMessage(j);else setTimeout(()=>{const K=padKit();done(j.k,[...K.render(...j.a,false),...K.render(...j.a,true)])},0);
}
/* orden: lo que suena, los temas de al lado y después todo lo que se puede tocar desde acá */
function prepare(){
  need.length=0;
  const ask=(s,near)=>{if(!s)return;const a=anchor(s.key),k=combo(s)+"|"+a;if(near?ready.has(k):find(s))return;if(busy?.k===k||need.some(x=>x.k===k))return;need.push({k,a:[s.tex,36+a+12*s.oct,CH[s.chord](s.minor)]})};
  if(!find(S))ask(S);ask(songs[S.cur+1],true);ask(songs[S.cur-1],true);
  TEXN.forEach((_,i)=>ask({...S,tex:i}));ask({...S,minor:!S.minor});for(const i of[0,1,2]){ask({...S,chord:i});ask({...S,oct:i})}
  pump();
}
const blend=()=>[Math.cos(S.sp/100*1.25),Math.sin(S.sp/100*1.25)];
const cutHz=tx=>(180+Math.pow(S.cut/100,2)*9000)*tx.lp;
/* fundido: los dos acordes suenan juntos y el volumen total no baja en el medio */
const UP=Float32Array.from({length:65},(_,i)=>Math.pow(Math.sin(i/64*Math.PI/2),.8)),DN=Float32Array.from({length:65},(_,i)=>i===64?0:Math.pow(Math.cos(i/64*Math.PI/2),.8));
const xfs=()=>XF[S.xf][1];
const CH=[m=>[[0,1],[7,.7],[12,.6],[m?15:16,.45]],()=>[[0,1],[7,.75],[12,.6],[19,.35]],()=>[[0,1],[7,.7],[12,.55],[14,.38],[19,.25]]];
function makeVoice(t,sec,fresh,{v:[near,far],d:shift}){
  const tx=TX[S.tex],srcs=[],gain=v=>{const g=ctx.createGain();g.gain.value=v;return g},[d,w]=blend();
  const dry=gain(d),wet=gain(w),a=gain(0),out=gain(1),end=gain(1),lp=ctx.createBiquadFilter(),mv=gain(S.mv*14),l=ctx.createOscillator();
  lp.type="lowpass";lp.frequency.value=cutHz(tx);lp.Q.value=.5;l.frequency.value=.09;l.connect(mv);mv.connect(lp.detune);l.start(t);srcs.push(l);
  for(const [b,g] of[[near,dry],[far,wet]]){const n=ctx.createBufferSource();n.buffer=b;n.loop=true;n.playbackRate.value=Math.pow(2,shift/12);n.connect(g);g.connect(lp);n.start(t,Math.random()*b.duration);srcs.push(n)}
  a.gain.setValueCurveAtTime(UP,t,sec);lp.connect(a);a.connect(out);out.connect(end);end.connect(padIn);
  if(fresh){lp.detune.setValueAtTime(-700,t);lp.detune.linearRampToValueAtTime(0,t+.9)}
  return{out,end,lp,dry,wet,mv,tx,oscs:srcs};
}
let fading=[];
function stopVoice(v,t,sec){
  v.out.gain.setValueCurveAtTime(DN,t,sec);v.oscs.forEach(o=>o.stop(t+sec+.1));fading.push(v);
  setTimeout(()=>{v.end.disconnect();fading=fading.filter(x=>x!==v)},(sec+.5)*1000);
  /* si tocan muchos cambios seguidos, los más viejos se retiran antes para no exigir de más al celular */
  fading.slice(0,-2).forEach(x=>{if(x.leaving)return;x.leaving=true;x.end.gain.setTargetAtTime(0,t,.09);x.oscs.forEach(o=>o.stop(t+.6))});
}
function padSync(){
  if(!ctx)return;
  const k=chordKey(S),t=ctx.currentTime+.03,old=voice;
  if(!(S.playing&&S.padOn)){if(old){voice=null;vkey="";stopVoice(old,t,1)}return}
  if(old&&vkey===k)return;
  const b=find(S);if(!b)return prepare(); /* sigue sonando el anterior hasta que el nuevo esté listo */
  /* primero se arma el nuevo y recién después empieza a irse el anterior, los dos desde el mismo instante */
  const sec=old?xfs():.6;voice=makeVoice(t,sec,!old,b);vkey=k;if(old)stopVoice(old,t,sec);
}

/* Si el metrónomo todavía no sonó en este tema, entra desde el primer pulso; si solo estaba apagado, sigue en su lugar */
function setMet(on){const was=S.metOn;S.metOn=on;if(on&&!was&&S.playing&&!heard)restart();if(on&&S.playing)heard=true;mix()}
const enc=a=>btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(a)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const dec=s=>JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0))));
function parse(t){t=t.trim();if(t[0]==="[")return cleanList(JSON.parse(t));const m=t.match(/lista=([\w-]+)/);return cleanList(dec(m?m[1]:t))}

/* ================= INTERFAZ EN REACT ================= */
const {useState,useEffect,useRef}=React,html=htm.bind(React.createElement);
const web=self===top&&/^https?:$/.test(location.protocol);
const cx=(...a)=>a.filter(Boolean).join(" ");
const U={dlg:null,edit:-1,toast:null,got:"",page:0,fx:0,midi:"Conectar pedal MIDI"};
let bump=()=>{},cells=[],lit=null,toT;
function ui(){saveCfg();prepare();bump()}
function paint(i){lit?.classList.remove("lit");lit=i<0||!S.metOn?null:cells[i];lit?.classList.add("lit")}
const show=p=>{Object.assign(U,p);bump()};
function toast(t,label,f){clearTimeout(toT);show({toast:{t,label,f,id:performance.now()}});toT=setTimeout(()=>show({toast:null}),f?5000:2500)}

/* ---------- acciones ---------- */
const beat=p=>{Object.assign(S,p);if(S.playing)restart();ui()},pad=p=>{Object.assign(S,p);padSync();mix();ui()},level=p=>{Object.assign(S,p);mix();ui()};
const setBpm=v=>{const o=S.bpm;S.bpm=lim(v,30,300,o);if(o!==S.bpm&&S.playing&&arpOn()){arpCut();arpI=-1}ui()}; /* el arpegio se reengancha al próximo pulso */
const arpSet=p=>{const on=S.arp;Object.assign(S,p);if(!on&&S.arp){heard=true;arpI=-1}mix();ui()},togA=()=>arpSet({arp:!S.arp});
const togM=()=>{setMet(!S.metOn);ui()},togP=()=>pad({padOn:!S.padOn});
let taps=[];const tap=()=>{const n=performance.now();if(n-taps.at(-1)>2000)taps=[];taps.push(n);if(taps.length>8)taps.shift();if(taps.length>1)setBpm(60000*(taps.length-1)/(n-taps[0]))};
const keepOld=()=>{const o=songs.map(s=>({...s})),c=S.cur;return()=>{songs=o;S.cur=c;saveSongs();ui()}};
function load(i){
  const s=songs[i];if(!s)return;
  if(i!==S.cur&&isDirty()){const j=S.cur,n=songs[j].name,f=fields(S);toast(`"${n}" quedó sin guardar.`,"Guardar",()=>{if(songs[j]?.name===n){Object.assign(songs[j],f);saveSongs();ui()}})}
  S.cur=i;Object.assign(S,fields(s));mix();if(S.playing)restart();padSync();ui();
}
const step=d=>load(S.cur<0?0:S.cur+d);
function move(i,d){const j=i+d;if(!songs[j])return;[songs[i],songs[j]]=[songs[j],songs[i]];if(S.cur===i)S.cur=j;else if(S.cur===j)S.cur=i;U.edit=j;saveSongs();ui()}
function remove(i){const u=keepOld(),n=songs[i].name;songs.splice(i,1);if(S.cur===i)S.cur=-1;else if(S.cur>i)S.cur--;saveSongs();U.dlg=null;ui();toast(`Borraste "${n}".`,"Deshacer",u)}
const what=i=>{setMet(i!==1);pad({padOn:i!==2})};

/* ---------- piezas ---------- */
const Seg=({items,at,on,label,tight})=>html`<div role="group" aria-label=${label} className="shrink-0 flex rounded-md border border-hair divide-x divide-hair overflow-hidden">
  ${items.map((t,i)=>html`<button key=${t} aria-pressed=${i===at} onClick=${()=>on(i)} className=${cx("flex-auto min-w-0 px-1.5 h-11 low:h-10 text-[14px] leading-tight font-medium transition-colors duration-200 wide:low:h-9",tight&&"wide:px-0",i===at?"bg-bone text-ink":"text-ash hover:text-bone hover:bg-bone/5 active:bg-bone/10")}>${t}</button>`)}</div>`;
const Label=({children})=>html`<div className="text-[14px] text-ash mb-1.5">${children}</div>`;
const Fader=({label,value,min=0,max=100,on,aria})=>html`<label className="grid grid-cols-[88px_1fr_44px] items-center gap-3 border-b border-hair last:border-0"><span className="text-[15px] font-medium">${label}</span>
  <input type="range" className="fader" aria-label=${aria||label} min=${min} max=${max} value=${value} style=${{"--v":(value-min)/(max-min)*100+"%"}} onChange=${e=>on(+e.target.value)} onPointerUp=${e=>e.target.blur()}/><span className="font-mono tabular-nums text-[13px] text-right">${value}</span></label>`;
const Panel=({id,title,children,area,head})=>html`<section id=${id} aria-label=${title} className=${cx("noscroll snap-start snap-always shrink-0 w-full flex flex-col justify-evenly gap-2 low:gap-1.5 overflow-y-auto wide:w-auto wide:shrink wide:justify-between wide:p-5 wide:low:p-3 wide:border-hair",area)}>
  ${head||html`<h2 className="hidden wide:block font-title font-bold text-[23px] leading-none">${title}</h2>`}${children}</section>`;
const Wave=({i})=>{const y=Array.from({length:49},(_,k)=>TX[i].p.reduce((a,[w,m,g])=>a+g*HW[w](260).reduce((z,h,n)=>z+h*Math.sin(2*Math.PI*(n+1)*m*k/24),0),0)),m=Math.max(...y.map(Math.abs));
  return html`<svg viewBox="0 0 48 20" className="w-11 h-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true"><path d=${"M"+y.map((u,k)=>k+" "+(10-u/m*8).toFixed(1)).join("L")}/></svg>`};

function Line(){
  const box=useRef(),{beats,tpb}=cfg();
  useEffect(()=>{lit=null;cells=[...box.current.querySelectorAll(".cell")]},[beats,tpb]);
  return html`<div ref=${box} aria-hidden="true" className=${cx("flex h-7 low:h-5",beats>8?"gap-1":"gap-2",!S.metOn&&"off")}>${Array.from({length:beats},(_,b)=>html`<div key=${beats+"-"+tpb+"-"+b} className="flex-1 flex gap-px">${Array.from({length:tpb},(_,k)=>html`<i key=${k} className=${cx("cell flex-1",!k&&"head",!k&&!b&&"first")}/>`)}</div>`)}</div>`;
}
const Nudge=({d})=>html`<button aria-label=${(d>0?"Subir ":"Bajar ")+Math.abs(d)} onClick=${()=>setBpm(S.bpm+d)} className="h-12 low:h-10 rounded-md border border-hair font-mono tabular-nums text-[14px] text-ash transition duration-150 hover:text-bone hover:border-bone/40 active:scale-95 active:bg-bone active:text-ink">${d>0?"+":"−"}${Math.abs(d)}</button>`;

function Stage(){
  const s=songs[S.cur],w=S.metOn?(S.padOn?0:2):S.padOn?1:-1;
  return html`<section aria-label="Tema y tempo" className="grid gap-3 low:gap-2 content-between py-3 low:py-2 border-y border-hair wide:border-0 wide:border-l wide:border-b wide:p-5 wide:low:p-3 wide:[grid-area:s]">
    <div className="flex items-baseline justify-between gap-4"><h1 className="font-title font-extrabold text-[36px] low:text-[31px] leading-[1.15] -my-1 truncate">${s?s.name:"Sin tema elegido"}</h1>
      <span className="font-mono text-[13px] text-live shrink-0">${DO[S.key]}${S.minor?" menor":""} <span className="text-ash">${CD[S.key]}${S.minor?"m":""}</span></span></div>
    <${Line}/>
    <div className="grid grid-cols-[1fr_1fr_2.4fr_1fr_1fr] gap-1.5 items-center"><${Nudge} d=${-5}/><${Nudge} d=${-1}/>
      <div className="text-center"><div className="font-mono font-medium tabular-nums text-[42px] low:text-[35px] leading-none tracking-[-.06em]">${S.bpm}</div><div className="text-[13px] leading-none text-ash mt-1.5">por minuto</div></div>
      <${Nudge} d=${1}/><${Nudge} d=${5}/></div>
    <${Seg} label="Qué suena al tocar Play" items=${["Los dos","Solo pad","Solo metrónomo"]} at=${w} on=${what}/></section>`;
}

function Songs(){
  const box=useRef();
  useEffect(()=>{const b=box.current,c=b?.querySelector("[data-cur]");if(!c)return;const x=c.getBoundingClientRect(),y=b.getBoundingClientRect();
    if(x.right>y.right+2||x.left<y.left-2)b.scrollBy({left:x.left-y.left,behavior:"smooth"});if(x.bottom>y.bottom+2||x.top<y.top-2)b.scrollBy({top:x.top-y.top,behavior:"smooth"})},[S.cur,songs.length]);
  return html`<${Panel} id="temas" title="Lista de temas" area="wide:[grid-area:l] wide:!pl-0">
    ${songs.length?html`<div ref=${box} className="noscroll flex-1 min-h-[116px] grid grid-flow-col gap-x-5 [grid-template-rows:repeat(auto-fill,minmax(54px,1fr))] auto-cols-[minmax(84%,1fr)] overflow-x-auto snap-x wide:flex wide:flex-col wide:overflow-y-auto">
      ${songs.map((s,i)=>{const on=i===S.cur;return html`<div key=${i} data-cur=${on||undefined} className=${cx("group snap-start flex items-stretch border-b border-hair transition-colors max-h-[72px] wide:shrink-0 wide:min-h-[60px]",on?"bg-bone/[.06]":"hover:bg-bone/[.03]")}>
        <button onClick=${()=>load(i)} aria-current=${on||undefined} className="flex-1 min-w-0 flex items-center gap-4 text-left pl-3 active:bg-bone/10 transition-colors">
          <span className=${cx("font-mono tabular-nums text-[13px] w-5 shrink-0",on?"text-live":"text-ash")}>${i+1}</span>
          <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-[16px] leading-tight">${s.name}</span><span className="block text-[14px] text-ash leading-tight mt-0.5">${keyTx(s)}</span></span>
          <span className=${cx("font-mono tabular-nums text-[14px] shrink-0",on?"text-bone":"text-ash")}>${s.bpm}</span></button>
        <button onClick=${()=>show({dlg:"name",edit:i})} aria-label=${"Editar "+s.name} className="w-11 shrink-0 text-ash text-[20px] hover:text-bone transition-colors">⋮</button></div>`})}</div>`
    :html`<p className="flex-1 grid place-content-center text-ash text-center">Todavía no hay temas. Elegí un tono y un tempo, y tocá Agregar.</p>`}
    <div className="shrink-0 grid grid-cols-3 gap-1.5 [&>button]:px-1">${[["Agregar",()=>show({dlg:"name",edit:-1})],["Compartir",()=>songs.length?show({dlg:"share"}):toast("Primero agregá algún tema.")],["Recibir",()=>show({dlg:"recv",got:""})]].map(([t,f])=>html`<${Btn} key=${t} on=${f}>${t}<//>`)}</div><//>`;
}
const Btn=({on,main,type="button",children,disabled,className})=>html`<button type=${type} disabled=${disabled} onClick=${on} className=${cx("h-11 low:h-10 px-3 rounded-md text-[14px] font-medium transition duration-150 active:scale-[.97] disabled:opacity-35",main?"bg-live text-ink hover:brightness-110":"border border-hair hover:border-bone/40 hover:bg-bone/5",className)}>${children}</button>`;

const BLACK=[1,3,6,8,10],COL=[1,2,3,4,5,7,8,9,10,11,12,13];
const Keys=()=>html`<div className="flex-1 grid grid-cols-[repeat(14,minmax(0,1fr))] grid-rows-[58%_42%] min-h-[118px] max-h-[230px]">${DO.map((d,i)=>{const b=BLACK.includes(i),on=S.key===i;return html`<button key=${d} aria-pressed=${on} onClick=${()=>pad({key:i})} style=${{gridColumn:`${COL[i]}/span 2`,gridRow:b?"1":"1/3"}}
  className=${cx("flex flex-col justify-end items-center rounded-b transition-colors duration-200 leading-tight",b?"z-10 mx-[3px] pb-1.5 text-[14px] border border-t-0":"mx-px pb-2 text-[16px]",on?"bg-live text-ink border-live":b?"bg-ink text-bone border-bone/30 hover:bg-deck":"bg-bone text-ink hover:bg-white")}><span className="font-semibold">${d}</span><span className="font-mono text-[13px] opacity-75">${CD[i]}</span></button>`})}</div>`;

const Meter=({k})=>html`<div className="h-[3px] bg-bone/10 mb-2"><i data-vu=${k} className="block h-full bg-bone origin-left" style=${{transform:"scaleX(0)"}}/></div>`;
const Chan=({name,on,tog,value,set,k})=>html`<div><div className="grid grid-cols-[128px_1fr_40px] gap-3 items-center"><button aria-pressed=${on} onClick=${tog} className="h-11 low:h-10 flex items-center gap-2.5 text-[15px] font-medium group"><span className=${cx("w-9 h-5 rounded-full p-0.5 transition-colors duration-200",on?"bg-live":"bg-bone/20")}><span className=${cx("block w-4 h-4 rounded-full bg-ink transition-transform duration-200",on&&"translate-x-4")}/></span>${name}</button>
  <input type="range" className="fader" aria-label=${"Volumen de "+name} min="0" max="100" value=${value} style=${{"--v":value+"%"}} onChange=${e=>set(+e.target.value)} onPointerUp=${e=>e.target.blur()}/><span className="font-mono tabular-nums text-[13px] text-right">${value}</span></div><${Meter} k=${k}/></div>`;

const Row=({label,children})=>html`<div className="grid grid-cols-[66px_1fr] items-center gap-2 wide:grid-cols-[53px_1fr] wide:gap-1 wide:[&_button]:h-9"><span className="text-[14px] text-ash">${label}</span>${children}</div>`;
/* en la computadora, Efectos y Arpegio comparten lugar */
const Swap=()=>html`<div className="hidden wide:flex gap-5">${["Efectos del pad","Arpegio"].map((t,i)=>html`<button key=${t} aria-pressed=${U.fx===i} onClick=${()=>show({fx:i})} className=${cx("font-title font-bold text-[23px] leading-none transition-colors",U.fx===i?"text-bone":"text-ash/70 hover:text-bone")}>${t}${i&&S.arp?html`<span className="inline-block w-2 h-2 rounded-full bg-live ml-2 align-middle"/>`:""}</button>`)}</div>`;
const PAGES=["Temas","Tono","Sonido","Arpegio","Volumen","Ritmo","Efectos"];
function Deck(){
  const pg=useRef(),tb=useRef(),go=i=>{const c=pg.current.children;pg.current.scrollTo({left:c[i].offsetLeft-c[0].offsetLeft,behavior:"smooth"})};
  goPage=go;
  const onScroll=()=>{const c=pg.current.children,i=Math.round(pg.current.scrollLeft/(c[1].offsetLeft-c[0].offsetLeft||1));if(i!==U.page){show({page:i});const t=tb.current,b=t.children[i];t.scrollTo({left:b.offsetLeft-t.offsetLeft-(t.clientWidth-b.offsetWidth)/2,behavior:"smooth"})}};
  return html`<${React.Fragment}>
  <div ref=${tb} role="tablist" className="noscroll wide:hidden flex -mx-4 px-4 overflow-x-auto shrink-0">${PAGES.map((t,i)=>html`<button key=${t} role="tab" aria-selected=${i===U.page} onClick=${()=>go(i)} className=${cx("relative flex-auto px-3 h-11 low:h-10 text-[15px] font-medium transition-colors after:absolute after:inset-x-3 after:bottom-1 after:h-0.5 after:bg-live after:transition-transform after:duration-300",i===U.page?"text-bone after:scale-x-100":"text-ash hover:text-bone after:scale-x-0")}>${t}</button>`)}</div>
  <div ref=${pg} onScroll=${onScroll} className="noscroll relative flex-1 min-h-[240px] low:min-h-[205px] flex gap-4 -mx-4 px-4 scroll-px-4 overflow-x-auto snap-x snap-mandatory wide:contents">
    <${Songs}/>
    <${Panel} id="tono" title="Tono del pad" area="wide:[grid-area:t] wide:border-l wide:border-b"><${Keys}/><${Seg} label="Modo" items=${["Mayor","Menor"]} at=${+S.minor} on=${i=>pad({minor:!!i})}/><//>
    <${Panel} id="sonido" title="Sonido del pad" area="wide:[grid-area:x] wide:border-l">
      <div className="shrink-0 grid grid-cols-4 gap-px bg-hair border border-hair rounded-md overflow-hidden">${TEXN.map((t,i)=>html`<button key=${t} aria-pressed=${S.tex===i} onClick=${()=>pad({tex:i})} className=${cx("h-[54px] low:h-[46px] wide:h-[48px] wide:low:h-[42px] grid place-items-center content-center gap-1 text-[14px] leading-none font-medium transition-colors duration-200",S.tex===i?"bg-bone text-ink":"bg-ink text-ash hover:text-bone hover:bg-deck")}><${Wave} i=${i}/>${t}</button>`)}</div>
      <div><${Label}>Notas del acorde<//><${Seg} label="Notas del acorde" items=${CHN} at=${S.chord} on=${i=>pad({chord:i})}/></div>
      <div><${Label}>Altura<//><${Seg} label="Altura" items=${OCN} at=${S.oct} on=${i=>pad({oct:i})}/></div><//>
    <${Panel} id="arpegio" title="Arpegio" head=${html`<${Swap}/>`} area=${cx("wide:[grid-area:f] wide:border-l",U.fx!==1&&"wide:hidden")}>
      <${Chan} name="Arpegio" k="a" on=${S.arp} tog=${togA} value=${S.va} set=${v=>level({va:v})}/>
      <${Row} label="Sonido"><${Seg} label="Sonido del arpegio" items=${ARS} at=${S.aSnd} on=${i=>arpSet({aSnd:i,arp:true})}/><//>
      <${Row} label="Dibujo"><${Seg} tight label="Dibujo del arpegio" items=${ARP} at=${S.aPat} on=${i=>i===4?show({dlg:"arp"}):arpSet({aPat:i,arp:true})}/><//>
      <${Row} label="Figura"><${Seg} label="Figura del arpegio" items=${ARR} at=${S.aRate} on=${i=>{arpCut();arpI=-1;arpSet({aRate:i,arp:true})}}/><//>
      <${Row} label="Cambios"><${Seg} label="Cuánto varía el arpegio" items=${ARV} at=${S.aVar} on=${i=>arpSet({aVar:i,arp:true})}/><//><//>
    <${Panel} id="volumen" title="Volumen" area="wide:[grid-area:v] wide:border-l wide:border-b">
      <${Chan} name="Metrónomo" k="m" on=${S.metOn} tog=${togM} value=${S.vm} set=${v=>level({vm:v})}/><${Chan} name="Pad" k="p" on=${S.padOn} tog=${togP} value=${S.vp} set=${v=>level({vp:v})}/>
      <div><${Label}>${S.split?"Izquierda: metrónomo. Derecha: pad.":"Salida de audio"}<//><${Seg} label="Salida de audio" items=${["Todo junto","Separada"]} at=${+S.split} on=${i=>level({split:!!i})}/></div><//>
    <${Panel} id="ritmo" title="Ritmo" area="wide:[grid-area:r] wide:border-l">
      <div className="grid grid-cols-[1fr_auto] gap-4 items-center"><input type="range" className="fader" aria-label="Tempo" min="30" max="300" value=${S.bpm} style=${{"--v":(S.bpm-30)/2.7+"%"}} onChange=${e=>setBpm(e.target.value)} onPointerUp=${e=>e.target.blur()}/><${Btn} on=${tap}>Marcar tempo<//></div>
      <div><${Label}>Compás<//><div className="grid grid-cols-8 gap-px bg-hair border border-hair rounded-md overflow-hidden">${SIGS.map((g,i)=>{const t=g.join("/"),on=S.sig===t;return html`<button key=${t} aria-pressed=${on} onClick=${()=>beat({sig:t})} className=${cx("h-11 low:h-10 font-mono tabular-nums text-[13px] tracking-[-.08em] transition-colors duration-200",on?"bg-bone text-ink":"bg-ink text-ash hover:text-bone hover:bg-deck")}>${t}</button>`})}</div></div>
      ${isComp()&&html`<${Seg} label="Cómo contar" items=${["De a 3 corcheas","Cada corchea"]} at=${S.comp==="dot"?0:1} on=${i=>beat({comp:i?"eighth":"dot"})}/>`}
      <div><${Label}>Golpes por pulso<//><${Seg} label="Golpes por pulso" items=${SUBS} at=${S.sub} on=${i=>beat({sub:i})}/></div><//>
    <${Panel} id="efectos" title="Efectos del pad" head=${html`<${Swap}/>`} area=${cx("wide:[grid-area:f] wide:border-l",U.fx!==0&&"wide:hidden")}>
      <div><${Fader} label="Brillo" value=${S.cut} on=${v=>{S.cut=v;voice?.lp.frequency.setTargetAtTime(cutHz(voice.tx),ctx.currentTime,.15);ui()}}/><${Fader} label="Movimiento" value=${S.mv} on=${v=>{S.mv=v;voice?.mv.gain.setTargetAtTime(v*14,ctx.currentTime,.1);ui()}}/><${Fader} label="Eco de sala" value=${S.sp} on=${v=>level({sp:v})}/></div>
      <div><${Label}>Al pasar de un tono a otro<//><${Seg} label="Transición" items=${XF.map(x=>x[0])} at=${S.xf} on=${i=>{S.xf=i;ui()}}/></div><//>
  </div><//>`;
}
let goPage=()=>{};

function Transport(){
  const pv=songs[S.cur-1],nx=songs[S.cur+1],side="min-w-0 h-[66px] low:h-[54px] rounded-md border border-hair px-3 transition duration-150 enabled:hover:border-bone/40 enabled:hover:bg-bone/5 enabled:active:scale-[.98] disabled:text-ash/60";
  const Side=({t,s,on})=>html`<button className=${side} disabled=${!s} onClick=${on}><span className="block text-[15px] font-medium leading-tight">${t}</span>${s&&html`<span className="block truncate text-[13px] text-ash leading-tight mt-0.5">${s.name}</span>`}</button>`;
  return html`<nav aria-label="Controles" className="sticky bottom-0 z-20 bg-ink grid grid-cols-[1fr_1.25fr_1fr] gap-2 pt-2 pb-3 low:pb-2 wide:border-t wide:border-hair wide:pt-3">
    ${Side({t:"Anterior",s:pv,on:()=>step(-1)})}
    <button id="play" onClick=${toggle} className=${cx("h-[66px] low:h-[54px] rounded-md font-title font-extrabold text-[30px] leading-none transition duration-200 active:scale-[.98]",S.playing?"bg-bone text-ink hover:bg-white":"bg-live text-ink hover:brightness-110")}>${S.playing?"Parar":"Play"}</button>
    ${Side({t:"Siguiente",s:nx,on:()=>step(1)})}</nav>`;
}

function Dialog({title,children,bye=close}){
  const d=useRef();useEffect(()=>{const e=d.current;e.showModal();return()=>e.close()},[]);
  return html`<dialog ref=${d} onCancel=${e=>{e.preventDefault();bye()}} aria-label=${title} className="m-auto w-[min(440px,calc(100vw-32px))] max-h-[calc(100dvh-32px)] overflow-auto bg-deck text-bone border border-bone/20 rounded-lg p-6 low:p-4"><h2 className="font-title font-extrabold text-[32px] leading-none mb-4">${title}</h2>${children}</dialog>`;
}
const close=()=>{store.set("stagepad_seen",true);show({dlg:null})};
const input="w-full bg-ink border border-bone/20 rounded-md px-3 py-3 text-[16px] text-bone placeholder:text-ash focus:border-bone transition-colors";
function Help(){return html`<${Dialog} title="Cómo se usa"><ol className="border-t border-hair">${[["Tema","Elegí uno de la lista. El tono y el tempo se ponen solos."],["Play","Suenan el pad y el metrónomo, o solo uno: lo elegís debajo del tempo."],["Siguiente","Pasa al próximo tema. El pad cambia de tono suavemente."]].map(([a,b])=>html`<li key=${a} className="grid grid-cols-[84px_1fr] gap-3 py-3 border-b border-hair"><b className="font-title font-bold text-[20px] leading-none pt-0.5">${a}</b><span className="text-[15px] leading-snug">${b}</span></li>`)}</ol>
  <p className="text-[14px] text-ash mt-3 wide:hidden">Deslizá al costado para ver más opciones.</p><p className="hidden wide:block text-[14px] text-ash mt-3">Espacio: play o parar. Flechas: cambiar de tema. M: metrónomo. P: pad. A: arpegio. T: marcar tempo.</p>
  <div className="grid gap-2 mt-5"><${Btn} main on=${close}>Entendido<//><${Btn} on=${midi}>${U.midi}<//></div><p className="text-[14px] text-ash text-center mt-4">Hecha en Misiones</p><//>`}
function Name(){
  const s=songs[U.edit],[v,set]=useState(s?s.name:"");
  const ok=e=>{e.preventDefault();const n=v.trim();if(s){if(n)s.name=n}else{songs.push(clean({...fields(S),name:n||"Tema "+(songs.length+1)}));S.cur=songs.length-1}saveSongs();U.dlg=null;ui();if(!s)toast(`"${songs[S.cur].name}" quedó en la lista.`)};
  return html`<${Dialog} title=${s?"Editar tema":"Agregar tema"}><form onSubmit=${ok}><input className=${input} autoFocus maxLength="60" aria-label="Nombre del tema" placeholder="Nombre del tema" value=${v} onChange=${e=>set(e.target.value)}/>
    <p className="text-[14px] text-ash mt-2">${s?`Puesto ${U.edit+1} de ${songs.length}.`:`Se guarda en ${keyTx(S)}, a ${S.bpm} por minuto, con el sonido ${TEXN[S.tex]}.`}</p>
    ${s&&html`<div className="grid grid-cols-3 gap-2 mt-4"><${Btn} disabled=${!U.edit} on=${()=>move(U.edit,-1)}>Subir<//><${Btn} disabled=${U.edit===songs.length-1} on=${()=>move(U.edit,1)}>Bajar<//><${Btn} on=${()=>remove(U.edit)}>Borrar<//></div>`}
    <div className="grid grid-cols-2 gap-2 mt-2"><${Btn} on=${close}>Cerrar<//><${Btn} main type="submit">Guardar<//></div></form><//>`;
}
function Share(){
  const t=useRef(),code=(web?location.href.split("#")[0]+"#":"")+"lista="+enc(songs);
  const send=()=>navigator.share({title:"Remanso: lista de temas",url:code}).catch(()=>{}),file=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(songs,null,1)],{type:"application/json"}));a.download="lista-de-temas.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
  const copy=async()=>{try{await navigator.clipboard.writeText(code)}catch(e){t.current.select();if(!document.execCommand("copy"))return}close();toast("Copiado. Ya lo podés pegar en WhatsApp.")};
  return html`<${Dialog} title="Compartir lista"><p className="text-[15px] text-ash mb-3">${web?"Mandá este enlace. Quien lo abra recibe tu lista, con tonos y tempos.":"Mandá este código. La otra persona lo pega en Recibir."}</p><textarea ref=${t} readOnly aria-label="Código de la lista" className=${cx(input,"h-24 resize-none font-mono text-[13px] break-all")} value=${code}/><div className="grid grid-cols-2 gap-2 mt-3">${web&&navigator.share&&html`<${Btn} main className="col-span-2" on=${send}>Enviar<//>`}<${Btn} main=${!(web&&navigator.share)} on=${copy}>Copiar<//>${web&&html`<${Btn} on=${file}>Guardar archivo<//>`}<${Btn} on=${close}>Cerrar<//></div><//>`;
}
function Recv(){
  const [v,set]=useState(U.got),[m,msg]=useState(U.got?"Te compartieron una lista de temas. ¿Qué querés hacer?":"Pegá el código o el enlace que te mandaron."),fl=useRef();
  const take=rep=>{let g;try{g=parse(v)}catch(e){msg("No pude leer esa lista. Fijate de copiarla entera.");return}const u=keepOld();songs=rep?g:songs.concat(g);if(rep)S.cur=-1;saveSongs();U.dlg=null;ui();goPage(0);toast(rep?"Lista reemplazada.":g.length===1?"Se sumó 1 tema.":`Se sumaron ${g.length} temas.`,"Deshacer",u)};
  return html`<${Dialog} title="Recibir lista"><p role="status" className="text-[15px] text-ash mb-3">${m}</p><textarea autoFocus aria-label="Lista recibida" className=${cx(input,"h-24 resize-none break-all")} value=${v} onChange=${e=>set(e.target.value)}/><div className="grid gap-2 mt-3"><${Btn} main on=${()=>take(false)}>Sumar a mi lista<//><${Btn} on=${()=>take(true)}>Reemplazar mi lista<//><${Btn} on=${()=>fl.current.click()}>Abrir un archivo<//><input ref=${fl} type="file" hidden accept=".json,application/json,text/plain" onChange=${async e=>{const f=e.target.files[0];if(f){set(await f.text());msg("Archivo abierto. ¿Qué querés hacer?")}}}/><${Btn} on=${close}>Cancelar<//></div><//>`;
}
/* ---------- arpegio propio: se dibuja en una grilla y se escucha mientras se edita ---------- */
/* arranca desde el dibujo que estaba puesto, para no empezar de cero */
function seed(){
  if(S.aPat===4&&S.aSeq)return S.aSeq;
  const R=S.chord===1?[0,1,2,4,5]:[0,1,2,3,4,5],L=R.length,up=R.map((_,i)=>i);
  return[up,[...up].reverse(),[...up,...up.slice(1,-1).reverse()],[0,2,1,3,2,4,3,L-1]][S.aPat].map(i=>R[i]).join("");
}
const freeName=()=>{let i=1;while(arps.some(x=>x.n==="Arpegio "+i))i++;return"Arpegio "+i};
function Arp(){
  const old=useRef(null),paint=useRef(null);
  old.current??={arp:S.arp,aPat:S.aPat,aSeq:S.aSeq,playing:S.playing};
  const [q,setQ]=useState(()=>[...seed().padEnd(16,".")]),[n,setN]=useState(()=>seed().length),[pg,setPg]=useState(0);
  const [cur,setCur]=useState(()=>S.aPat===4?arps.findIndex(x=>x.s===S.aSeq):-1),[name,setName]=useState(()=>arps[cur]?.n||"");
  const seq=q.slice(0,n).join(""),empty=!okSeq(seq),notes=ownNotes(),rows=S.chord===1?[5,4,2,1,0]:[5,4,3,2,1,0],per=n>8?Math.ceil(n/2):n,page=n>8?pg:0,from=page*per,to=Math.min(n,from+per),rate=arpRate();
  const row=c=>c==="."?-1:S.chord===1&&c==="3"?4:+c;
  /* lo que se dibuja suena al instante; si la grilla queda vacía, silencio */
  useEffect(()=>{S.aSeq=seq;S.aPat=4;S.arp=true;heard=true;mix()},[seq]);
  const put=(k,v)=>setQ(o=>o[k]===v?o:o.map((x,i)=>i===k?v:x));
  const cell=(k,y)=>{const off=row(q[k])===y;put(k,off?".":String(y));if(!off&&!S.playing&&ctx?.state==="running")arpNote(notes[y],ctx.currentTime+.01,true,0);return off};
  const at=e=>{const c=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-k]");return c&&[+c.dataset.k,+c.dataset.y]};
  const down=e=>{const c=at(e);if(!c)return;e.currentTarget.setPointerCapture(e.pointerId);paint.current={erase:cell(...c),last:c.join()}};
  const go=e=>{const p=paint.current,c=p&&at(e);if(!c||c.join()===p.last)return;p.last=c.join();if(p.erase){if(row(q[c[0]])===c[1])put(c[0],".")}else if(row(q[c[0]])!==c[1])cell(...c)};
  const up=()=>{paint.current=null;init()};
  const pick=i=>{const x=arps[i],t=x?x.s:"........";setQ([...t.padEnd(16,".")]);setN(t.length);setPg(0);setCur(x?i:-1);setName(x?x.n:"")};
  const back=()=>{const o=old.current;arpCut();arpI=-1;Object.assign(S,{arp:o.arp,aPat:o.aPat,aSeq:o.aSeq});if(S.playing&&!o.playing)stop();mix();U.dlg=null;ui()};
  const save=e=>{e.preventDefault();if(empty)return;const nm=name.trim()||freeName(),x={n:nm,s:seq},same=arps.findIndex(a=>a.n===nm),i=cur>=0?cur:same;
    if(i>=0)arps[i]=x;else arps.push(x);store.set("stagepad_arps",arps);if(S.playing&&!old.current.playing)stop();U.dlg=null;ui();toast(`"${nm}" quedó en tus arpegios.`)};
  const del=()=>{const o=[...arps],x=arps[cur];arps=arps.filter((_,i)=>i!==cur);store.set("stagepad_arps",arps);back();toast(`Borraste "${x.n}".`,"Deshacer",()=>{arps=o;store.set("stagepad_arps",arps);ui()})};
  const chip=(t,on,f)=>html`<button type="button" key=${t} aria-pressed=${on} onClick=${f} className=${cx("h-10 px-3 shrink-0 rounded-md border text-[14px] font-medium transition-colors",on?"bg-bone text-ink border-bone":"border-hair text-ash hover:text-bone")}>${t}</button>`;
  const sq="w-11 h-11 rounded-md border border-hair text-[20px] leading-none hover:border-bone/40 disabled:opacity-35";
  return html`<${Dialog} title="Tu arpegio" bye=${back}><form onSubmit=${save} className="grid gap-3">
    ${arps.length>0&&html`<div className="noscroll flex gap-1.5 overflow-x-auto" role="group" aria-label="Mis arpegios">${arps.map((x,i)=>chip(x.n,i===cur,()=>pick(i)))}${chip("Nuevo",false,()=>pick(-1))}</div>`}
    <p className="text-[14px] text-ash leading-snug">Dibujá con el dedo. Cada columna es un paso; vacía es silencio.</p>
    <div className="grid grid-cols-[34px_1fr] gap-x-2"><div className="grid gap-[3px]">${rows.map(y=>html`<span key=${y} className="h-9 low:h-8 flex items-center text-[14px] font-medium text-ash">${DO[(S.key+notes[y])%12]}</span>`)}</div>
      <div onPointerDown=${down} onPointerMove=${go} onPointerUp=${up} onPointerCancel=${up} className="touch-none select-none grid gap-[3px]" style=${{gridTemplateColumns:`repeat(${per},minmax(0,1fr))`}}>
        ${rows.map(y=>Array.from({length:to-from},(_,j)=>{const k=from+j,on=row(q[k])===y;return html`<button type="button" key=${k+"-"+y} data-k=${k} data-y=${y} aria-pressed=${on} aria-label=${`Paso ${k+1}, ${DO[(S.key+notes[y])%12]}`} onClick=${e=>{if(e.detail===0){init();cell(k,y)}}} style=${{gridColumn:j+1}} className=${cx("step h-9 low:h-8 rounded",k%rate===0&&"head",on&&"on")}/>`}))}</div></div>
    <div className="flex items-center gap-2"><button type="button" aria-label="Un paso menos" disabled=${n<=2} onClick=${()=>setN(n-1)} className=${sq}>−</button><span className="w-16 text-center text-[14px] font-medium">${n} pasos</span><button type="button" aria-label="Un paso más" disabled=${n>=16} onClick=${()=>setN(n+1)} className=${sq}>+</button>
      ${n>8&&html`<div className="flex-1 min-w-0"><${Seg} label="Parte que se ve" items=${["1 a "+per,per+1===n?"Paso "+n:`${per+1} a ${n}`]} at=${page} on=${setPg}/></div>`}</div>
    <div className="grid grid-cols-2 gap-2"><${Btn} on=${toggle}>${S.playing?"Parar":"Escuchar"}<//><${Btn} on=${()=>setQ(Array(16).fill("."))}>Limpiar<//></div>
    ${!S.padOn&&html`<p className="text-[14px] text-ash leading-snug">El pad está apagado. Encendelo para que suene el arpegio.</p>`}
    <input className=${input} maxLength="24" aria-label="Nombre del arpegio" placeholder="Nombre, por ejemplo Intro" value=${name} onChange=${e=>setName(e.target.value)}/>
    <div className=${cx("grid gap-2",cur>=0?"grid-cols-3":"grid-cols-2")}><${Btn} on=${back}>Cancelar<//>${cur>=0&&html`<${Btn} on=${del}>Borrar<//>`}<${Btn} main type="submit" disabled=${empty}>Guardar<//></div></form><//>`;
}
/* ---------- pedal MIDI: solo pide permiso si lo tocan ---------- */
function onMidi(e){const [st,a,b]=e.data,c=st&0xf0,id=c===0x90&&b>0?a-60:c===0xB0&&b>0?a-20:-1;if(U.dlg==="arp"&&id<2)return;if(id===0)step(-1);else if(id===1)step(1);else if(id===2)toggle()}
async function midi(){try{const a=await navigator.requestMIDIAccess(),hook=()=>{let n=0;a.inputs.forEach(i=>{i.onmidimessage=onMidi;n++});show({midi:n?`Pedal conectado (${n})`:"Listo. Enchufá el pedal"})};hook();a.onstatechange=hook;store.set("stagepad_midi",true)}catch(e){show({midi:"MIDI no disponible acá"})}}

/* aviso: se descarta deslizándolo a cualquier costado o hacia abajo, o con la cruz */
function Toast({t,label,f}){
  const box=useRef(),p=useRef(null),bye=()=>{clearTimeout(toT);show({toast:null})};
  const at=(x,y,o)=>{const e=box.current;e.style.transform=`translate(${x}px,${y}px)`;e.style.opacity=o};
  const down=e=>{if(e.target.closest("button"))return;clearTimeout(toT);p.current={x:e.clientX,y:e.clientY};box.current.style.transition="none";e.currentTarget.setPointerCapture(e.pointerId)};
  const go=e=>{if(!p.current)return;const x=e.clientX-p.current.x,y=Math.max(0,e.clientY-p.current.y);at(x,y,Math.max(.25,1-Math.hypot(x,y)/260))};
  const up=e=>{if(!p.current)return;const x=e.clientX-p.current.x,y=e.clientY-p.current.y;p.current=null;box.current.style.transition="transform .18s ease-out,opacity .18s ease-out";
    if(Math.abs(x)>56||y>36){at(Math.abs(x)>y?Math.sign(x)*innerWidth:0,Math.abs(x)>y?0:120,0);setTimeout(bye,170)}else{at(0,0,1);toT=setTimeout(bye,3000)}};
  return html`<div className="fixed z-30 bottom-24 inset-x-4 flex justify-center pointer-events-none"><div ref=${box} role="status" onPointerDown=${down} onPointerMove=${go} onPointerUp=${up} onPointerCancel=${up} className="pointer-events-auto touch-none select-none cursor-grab max-w-full flex items-center gap-2 bg-bone text-ink rounded-md pl-4 pr-1.5 py-1.5 text-[15px] font-medium">
    <span className="py-1.5 leading-snug">${t}</span>${f&&html`<button className="h-10 px-3 shrink-0 rounded bg-ink/10 hover:bg-ink/20 transition-colors" onClick=${()=>{bye();f()}}>${label}</button>`}<button aria-label="Cerrar aviso" onClick=${bye} className="w-10 h-10 shrink-0 rounded text-[20px] leading-none hover:bg-ink/10 transition-colors">×</button></div></div>`;
}

function App(){
  const [,f]=useState(0);bump=()=>f(n=>n+1);const dirty=isDirty(),D={help:Help,name:Name,share:Share,recv:Recv,arp:Arp}[U.dlg];
  return html`<div className="min-h-[100dvh] flex flex-col max-w-[680px] mx-auto px-4 wide:max-w-[1480px] wide:h-[100dvh] wide:min-h-[640px]">
    <header className="flex items-center gap-2 h-14 low:h-12 shrink-0"><div className="font-title font-extrabold text-[27px] leading-none mr-auto">Remanso</div>
      ${dirty&&html`<${React.Fragment}><${Btn} on=${()=>load(S.cur)}>Deshacer<//><${Btn} main on=${()=>{Object.assign(songs[S.cur],fields(S));saveSongs();ui();toast("Cambios guardados.")}}>Guardar<//><//>`}
      ${ask&&!dirty&&html`<${Btn} on=${async()=>{const a=ask;ask=null;a.prompt();await a.userChoice;ui()}}>Instalar<//>`}
      <button aria-label="Cómo se usa" onClick=${()=>show({dlg:"help"})} className="w-11 h-11 low:w-10 low:h-10 rounded-full border border-hair text-ash hover:text-bone hover:border-bone/40 transition-colors">?</button></header>
    <main className="flex-1 min-h-0 flex flex-col gap-1 wide:grid wide:gap-0 wide:border-t wide:border-hair wide:grid-cols-[290px_repeat(3,minmax(0,1fr))] wide:grid-rows-[minmax(0,1fr)_minmax(0,1.22fr)] wide:[grid-template-areas:'l_s_t_v'_'l_r_x_f']"><${Stage}/><${Deck}/></main>
    <${Transport}/>
    ${U.toast&&html`<${Toast} key=${U.toast.id} ...${U.toast}/>`}
    ${D&&html`<${D} key=${U.dlg}/>`}</div>`;
}

/* ---------- pulso y medidores: directo al DOM, sin redibujar React ---------- */
const lv={m:0,p:0,a:0},buf=new Float32Array(512);
function loop(){
  if(S.playing&&ctx){let last=null;const now=ctx.currentTime-(ctx.outputLatency||0);while(queue.length&&queue[0].t<=now)last=queue.shift();if(last)paint(last.i);
    let a=null;while(arpQ.length&&arpQ[0].t<=now)a=arpQ.shift();if(a&&U.dlg==="arp"){document.querySelectorAll(".step.now").forEach(e=>e.classList.remove("now"));document.querySelectorAll(`.step[data-k="${a.k}"]`).forEach(e=>e.classList.add("now"))}}
  for(const [k,an] of[["m",metAn],["p",padAn],["a",arpAn]]){let l=0;if(an){an.getFloatTimeDomainData(buf);let s=0;for(const x of buf)s+=x*x;l=Math.min(1,Math.sqrt(s/buf.length)*4)}lv[k]=Math.max(l,lv[k]*.9);const e=document.querySelector(`[data-vu=${k}]`);if(e)e.style.transform=`scaleX(${lv[k].toFixed(3)})`}
  requestAnimationFrame(loop);
}
document.addEventListener("click",e=>{if(e.detail>0)e.target.closest("button")?.blur()});
document.addEventListener("keydown",e=>{
  const t=e.target,k=e.key.toLowerCase();
  if(e.ctrlKey||e.metaKey||e.altKey||U.dlg||/^(INPUT|TEXTAREA)$/.test(t.tagName))return;
  if(k===" "){if(t.tagName==="BUTTON")return;e.preventDefault();if(!e.repeat)toggle()}
  else if(k==="arrowleft"||k==="arrowup"){e.preventDefault();if(!e.repeat)step(-1)}else if(k==="arrowright"||k==="arrowdown"){e.preventDefault();if(!e.repeat)step(1)}
  else if(e.repeat)return;else if(k==="m")togM();else if(k==="p")togP();else if(k==="a")togA();else if(k==="t")tap();
});
if(songs[S.cur])Object.assign(S,fields(songs[S.cur]));
function fromLink(){if(!location.hash.startsWith("#lista="))return false;U.got=location.hash.slice(1);U.dlg="recv";history.replaceState(null,"",location.pathname);return true}
if(!fromLink()&&!store.get("stagepad_seen",false))U.dlg="help";
addEventListener("hashchange",()=>{if(fromLink())bump()});
addEventListener("beforeinstallprompt",e=>{e.preventDefault();ask=e;bump()});addEventListener("appinstalled",()=>{ask=null;bump()});
if(web&&store.get("stagepad_midi",false))midi();
if(web&&"serviceWorker"in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});
prepare();
ReactDOM.createRoot(document.getElementById("root")).render(html`<${App}/>`);
requestAnimationFrame(loop);
}
