<script setup>
import {computed, onMounted, onBeforeUnmount, ref, nextTick, watch} from "vue";
import {backend} from "./backend.js";
import {available, buildStories, canView, readerText, typedRows, typedDuration} from "./yearbook.js";

const props=defineProps({user:String,canOffer:Boolean,firstPage:Boolean});
const emit=defineEmits(["wishlist"]);
const active=ref(false), modal=ref(null), audio=ref(null), slides=ref([]), slide=ref(-1), frame=ref(0);
const failed=ref(false), error=ref(""), loading=ref(false), playing=ref(false), paused=ref(false);
const current=computed(()=>slides.value[slide.value]);
const photo=computed(()=>current.value?.items?.[frame.value]);
const stroke="9,54 46,49 146,29 151,31 112,40 14,64 10,62 62,46 143,22 147,24 104,42 26,68 18,68 86,52 156,39";
const previous=ref("");
const ready=ref(false);
let galleryPreload;
function warmGallery(){
  const reel=slides.value.find(s=>s.k==="photo");
  const item=reel?.items[reel.startIndex];
  if(!item)return;
  const image=new Image();
  galleryPreload=image;
  image.fetchPriority="high";
  image.src=item.url;
  image.decode().catch(()=>{});
}
function photoError(event){
  if(!event.target.isConnected)return;
  const item=photo.value;
  if(item.originalUrl && item.originalUrl!==item.url){
    item.url=item.originalUrl;
    return;
  }
  failed.value=true;
  schedule();
}
function showFrame(index){
  if(current.value.k==="photo"){
    if(ready.value)previous.value=photo.value.url;
    ready.value=false;
  }
  frame.value=index;
  failed.value=false;
  schedule();
}
function photoLoaded(event){
  if(!event.target.isConnected)return;
  ready.value=true;
  schedule();
}
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
// Stagger the first few words, then fill the remaining gaps from the bottom up.
const confetti=ref([]);
function scatterWords(){
  const between=(lo,hi)=>lo+Math.random()*(hi-lo);
  const pieces=[];
  // Grow a tight cluster around the first pair before filling the screen.
  const sizes=[7.8,5.9,6.4,8,5.5,5.1,6.5,5.2,6.9,6.8,5.8,7.4];
  for(const [i,size] of sizes.entries()){
    pieces.push({
      "--r":between(-7,7)+"deg",
      "--size":size+between(-.4,.4),
      "--delay":(.45+i*.85+between(0,.16))+"s",
      "--tone":["var(--rose)","var(--lemon)","var(--ink)","#acf4bd"][i%4]
    });
  }
  for(let row=0;row<28;row++){
    const count=row<4?4:6;
    const slots=Array.from({length:count},(_,i)=>i);
    while(slots.length){
      const col=slots.splice(Math.floor(Math.random()*slots.length),1)[0];
      const i=pieces.length-12;
      pieces.push({
        "--x":((col+between(.18,.82))/count*100)+"%",
        "--y":(row+between(.1,1.2))*3.56+"%",
        "--r":between(-27,27)+"deg",
        "--size":between(3.6,8.2)+"cqw",
        "--delay":(14+Math.min(i,16)*.60+Math.max(0,i-16)*.36+between(0,.3))+"s",
        "--tone":["var(--rose)","var(--lemon)","var(--ink)","#acf4bd"][Math.floor(Math.random()*4)]
      });
    }
  }
  return pieces;
}
const typedMs=ref(0);
let typeTimer=null;
const typed=computed(()=>current.value?.k==="mood"?typedRows(current.value.rows,typedMs.value):[]);
function stopTyping(){clearInterval(typeTimer);typeTimer=null;}
watch(current,(slideNow)=>{
  stopTyping();typedMs.value=0;
  confetti.value=slideNow?.k==="words"?scatterWords():[];
  if(slideNow?.k!=="mood")return;
  if(reduced.matches){typedMs.value=typedDuration(slideNow.rows);return;}
  const start=Date.now();
  typeTimer=setInterval(()=>{
    typedMs.value=Date.now()-start;
    if(typedMs.value>=typedDuration(slideNow.rows))stopTyping();
  },50);
});
const posts=new Map();
const reading=ref(null),reader=ref(null),shown=ref(false),replay=ref(false);
const tiktokSrc=ref(""), audioTime=ref(0), audioDuration=ref(0), audioSrc=ref("");
let audioLoading=null;
function loadAudio(){
  if(audioSrc.value)return Promise.resolve();
  if(audioLoading)return audioLoading;
  // The MP3 ships base64-encoded (text) so it can go through the GitHub snapshot push.
  audioLoading=fetch("assets/contigo.b64").then((r)=>{if(!r.ok)throw new Error("audio");return r.text();}).then((text)=>{
    const bin=atob(text.replace(/\s/g,"")), bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
    audioSrc.value=URL.createObjectURL(new Blob([bytes],{type:"audio/mpeg"}));
  }).catch(()=>{audioLoading=null;});
  return audioLoading;
}
const clockText=(value)=>{const t=Math.max(0,Math.floor(value||0));return Math.floor(t/60)+":"+String(t%60).padStart(2,"0");};
async function loadTiktok(url){
  tiktokSrc.value="";
  try{
    const token=JSON.parse(localStorage.getItem("pocketbase_auth")||"{}").token;
    const alias=new URL(url).pathname.split("/").filter(Boolean).pop();
    if(!token||!/^[\w-]{1,80}$/.test(alias))throw new Error("alias");
    const base="https://cialdella-api.andygarcia.dev/api/tiktok/";
    const response=await fetch(base+alias,{headers:{Authorization:token},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw new Error("ticket");
    const ticket=(await response.text()).trim();
    if(!/^[\w-]{43}$/.test(ticket))throw new Error("ticket");
    if(photo.value?.tiktok===url){failed.value=false;tiktokSrc.value=base+"play/"+ticket;}
  }catch{if(photo.value?.tiktok===url)failed.value=true;}
}
watch(photo,(item)=>{alternate.value=false;if(item?.tiktok&&!item.sources)loadTiktok(item.tiktok);else tiktokSrc.value="";});
const alternate=ref(false);
const mp4=!!document.createElement("video").canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"');
const videoSrc=computed(()=>{
  const item=photo.value;
  if(item?.sources){
    const {webm,mp4:avc}=item.sources;
    return (mp4!==alternate.value?avc:webm)||avc||webm;
  }
  return item?.tiktok?tiktokSrc.value:item?.url;
});
function videoError(e){
  if(!e.target.isConnected)return;
  const sources=photo.value?.sources;
  if(!alternate.value && sources?.mp4 && sources.webm)alternate.value=true;
  else failed.value=true;
}
function retry(){
  failed.value=false;
  alternate.value=false;
  if(photo.value?.tiktok&&!photo.value.sources)loadTiktok(photo.value.tiktok);
}
function seek(event){if(audio.value&&audioDuration.value)audio.value.currentTime=Number(event.target.value);}
let resumeVideo=false;
const testMode=()=>backend.currentUser()?.person_key==="andy" && location.hash==="#wrapped-test";
function eligible(){
  const record=backend.currentUser();
  return record?.id===props.user && canView(record?.person_key,Date.now(),location.hash);
}
const introKey="cialdella:2026:intro:"+props.user;
let clock, timer, attempt=0, offered=false, down, resume=false, shuffled=false;
let waiting=false;
function cancelGreeting(){
  if(!waiting)return;
  waiting=false;
  document.dispatchEvent(new Event("wrapped-cancel"));
}
function reveal(){
  if(!waiting)return;
  waiting=false;
  if(!eligible()||document.hidden||!props.canOffer)return;
  offered=true;
  modal.value?.classList.add("yr-arrive");
  open();
}
function tick(){
  active.value=eligible();
  if(!active.value){cancelGreeting();if(modal.value?.open)close();return;}
  if(document.hidden||!props.canOffer){cancelGreeting();return;}
  if(offered||waiting||modal.value?.open)return;
  if(!testMode()){
    if(backend.currentUser()?.person_key!=="fiona" || !available(Date.now()))return;
    try{if(localStorage.getItem(introKey)){offered=true;replay.value=true;return;}}catch{}
  }
  waiting=true;
  document.dispatchEvent(new Event("wrapped-greeting"));
}
let resumeSong=false;
function open(){
  if(!eligible()||!modal.value||modal.value.open)return;
  modal.value.showModal();shown.value=true;
  if(resumeSong){resumeSong=false;audio.value?.play().catch(()=>{});}
  const portrait=new Image();
  portrait.src="assets/carlota-2026.jpg";
  loadAudio();
  try{localStorage.setItem(introKey,"1");}catch {}
}
function close(){
  modal.value?.classList.remove("yr-arrive");
  attempt++;stopTyping();
  clearTimeout(timer);
  audio.value?.pause();
  if(audio.value)audio.value.currentTime=0;
  reader.value?.close();reading.value=null;resumeVideo=false;
  posts.clear();modal.value?.close();shown.value=false;replay.value=true;
  galleryPreload=null;previous.value="";
  slides.value=[]; slide.value=-1;frame.value=0;error.value="";loading.value=false;
  playing.value=false;resume=false;
}
function goWishlist(){
  // Excursion to the real wishlist section: keep slides/slide so
  // "volver al Wrapped" returns to this exact slide.
  resumeSong=!!audio.value&&!audio.value.paused;
  clearTimeout(timer);audio.value?.pause();
  reader.value?.close();reading.value=null;
  modal.value?.close();shown.value=false;replay.value=true;
  emit("wishlist");
}
defineExpose({open});
function readPost(id){
  const article=posts.get(typeof id==="string"?id:photo.value?.postId||current.value?.postId);
  if(!article || !eligible())return;
  clearTimeout(timer);
  const video=modal.value.querySelector("video");
  resumeVideo=Boolean(video&&!video.paused);
  video?.pause();
  reading.value={title:article.title, text:readerText(article.body||""), images:article.media.filter(m=>m.type==="image")};
  nextTick(()=>{
    if(!reading.value || !reader.value)return;
    reader.value.showModal();
    reader.value.scrollTop=0;
  });
}
function back(){
  reader.value?.close();
  reading.value=null;
  if(resumeVideo)modal.value?.querySelector("video")?.play().catch(()=>{});
  resumeVideo=false;
  schedule();
}
async function sound(){
  const el=audio.value;
  if(!el)return;
  if(!el.paused){el.pause();return;}
  await loadAudio();
  await nextTick();
  el.play().catch(()=>{playing.value=false;});
}
async function begin(){
  if(!eligible())return close();
  if(loading.value)return;
  const id=++attempt;
  if(audio.value.paused)sound();
  error.value="";loading.value=true;
  try{
    const data=await backend.yearbook(backend.currentUser()?.person_key==="andy");
    if(attempt!==id)return;
    if(!eligible())return close();
    slides.value=buildStories(data);
    warmGallery();
    for(const post of data.posts)if(post.status==="published")posts.set(post.id,post);
    if(!slides.value.length)error.value="Todavía no hay entradas publicadas de 2026.";
    else {paused.value=reduced.matches;go(0);}
  }catch{if(attempt===id)error.value="No se pudo abrir el diario. Comprueba la conexión y tu sesión.";}
  finally{if(attempt===id){loading.value=false;if(error.value)audio.value?.pause();}}
}
function schedule(){
  clearTimeout(timer);
  if(reading.value||paused.value||document.hidden||current.value?.k!=="photo"||(!ready.value&&!failed.value))return;
  const items=current.value.items;
  if(items.length<2)return;
  let next=1;
  if(shuffled || frame.value===1){
    next=Math.floor(Math.random()*(items.length-1));
    if(next>=frame.value)next++;
  }
  const preload=new Image();
  preload.src=items[next].url;
  timer=setTimeout(()=>{
    shuffled=true;
    showFrame(next);
  },2000);
}
function again(){
  // Back to slide zero: the cover ("tú y yo wrapped"), not slide one.
  // The song keeps playing; restarting the Wrapped never stops it.
  clearTimeout(timer);
  slide.value=-1;frame.value=0;failed.value=false;error.value="";
}
function go(i){
  if(reading.value||i<0||i>=slides.value.length)return;
  slide.value=i;
  previous.value="";ready.value=false;
  frame.value=current.value.k==="photo" ? current.value.startIndex :
    current.value.k==="video" && current.value.items.length>1 ? 1 : 0;
  shuffled=false;failed.value=false;schedule();
}
function move(delta){
  const len=current.value.items.length;
  clearTimeout(timer);
  shuffled=true;
  showFrame((frame.value+delta+len)%len);
}
function pause(){
  paused.value=!paused.value;
  schedule();
}
function visibility(){
  tick();
  if(document.hidden){resume=playing.value;audio.value?.pause();}
  else if(resume&&modal.value?.open){resume=false;sound();}
  schedule();
}
function swipe(e){
  if(e.target.closest("video,button")){down=null;return;}
  if(reading.value || !down || !current.value)return;
  const dx=e.changedTouches[0].clientX-down.clientX;
  const dy=e.changedTouches[0].clientY-down.clientY;
  down=null;
  if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.4)go(slide.value+Math.sign(-dx));
}
watch([slide,frame],()=>{if(modal.value)modal.value.scrollTop=0;});
function hashChange(){cancelGreeting();offered=false;tick();}
onMounted(()=>{
  // Keep a tab open across midnight, including a return from the background.
  const key=backend.currentUser()?.person_key;
  if(key!=="fiona" && key!=="andy")return;
  try{replay.value=Boolean(localStorage.getItem(introKey));}catch{}
  document.addEventListener("wrapped-reveal",reveal);
  clock=setInterval(tick,500);
  document.addEventListener("visibilitychange",visibility);
  addEventListener("hashchange",hashChange);
  tick();
});
onBeforeUnmount(()=>{
  cancelGreeting();document.removeEventListener("wrapped-reveal",reveal);
  clearInterval(clock);document.removeEventListener("visibilitychange",visibility);
  removeEventListener("hashchange",hashChange);close();
});
</script>
<template>
<article v-if="active && !shown && canOffer && firstPage" class="post-card yr-annual" role="button" tabindex="0" @click="open" @keydown.enter.prevent="open" @keydown.space.prevent="open">
  <div class="date">31 de diciembre de 2026</div>
  <h3>Tú y yo · Wrapped 2026</h3>
  <p class="excerpt">{{replay?"Volver a ver nuestro año":"Ver nuestro año"}} ↗</p>
  <img class="yr-orchid" src="assets/orquidea-2026.png" alt="" width="84" height="84">
</article>
<Teleport to="body">
<dialog v-if="active" class="yr" ref="modal" aria-label="Nuestro 2026" @cancel.prevent="close"
  @keydown.left.prevent="photo?move(-1):go(slide-1)" @keydown.right.prevent="photo?move(1):go(slide+1)"
  @touchstart.passive="down=$event.touches[0]" @touchend.passive="swipe"
  :data-kind="current?.k||'cover'">
  <audio ref="audio" :src="audioSrc||undefined" preload="metadata" loop @playing="playing=true" @pause="playing=false" @timeupdate="audioTime=$event.target.currentTime" @loadedmetadata="audioDuration=$event.target.duration"></audio>
  <div class="yr-shell">
    <header>
      <div class="yr-steps" v-if="current"><i v-for="(_,i) in slides" :key="i" :class="{seen:i<=slide}"></i></div>
      <strong>CIALDELLA <em>’26</em></strong>
      <button v-if="current" type="button" @click="sound" :aria-label="playing?'Silenciar música':'Activar música'" :aria-pressed="playing"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path v-if="playing" d="M16 9q3 3 0 6m3-9q5 6 0 12"/><path v-else d="M17 10l5 5m0-5-5 5"/></svg></button>
      <button v-if="current && current.k!=='end'" type="button" @click="pause" :aria-label="paused?'Reanudar historias':'Pausar historias'"><svg aria-hidden="true" viewBox="0 0 24 24"><path v-if="paused" d="M7 4l12 8-12 8z" fill="currentColor"/><path v-else d="M8 5v14M16 5v14" stroke-width="3.5"/></svg></button>
      <button type="button" @click="close" aria-label="Cerrar resumen"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M6 18L18 6"/></svg></button>
    </header>
    <section v-if="!current" class="yr-cover">
      <div class="yr-disc" aria-hidden="true"><span>♥</span></div>
      <div class="yr-stamp">F + A</div>
      <p class="yr-tag">crónicas de un no ligue</p>
      <h2>tú y yo wrapped<br><em>2026</em></h2>
      <p>desagradablemente intensos desde el día 1</p>
      <p role="alert" v-if="error">{{error}}</p>
    </section>
    <section v-else :key="current.k" class="yr-page" aria-live="polite">
      <p class="yr-tag">{{current.tag}}</p>
      <figure v-if="current.k==='first'" class="yr-cosials">
        <a href="https://carlottacosials.blogspot.com/" target="_blank" rel="noopener noreferrer" aria-label="Blog de Carlota Cosials">
          <img src="assets/carlota-2026.jpg" fetchpriority="high" alt="Carlota Cosials" loading="eager" decoding="async">
          <figcaption>Carlota Cosials · COSIALS ↗</figcaption>
        </a>
      </figure>

      <div v-if="current.k==='cry'" class="yr-scribble" aria-hidden="true">
        <span>999</span>
        <svg viewBox="0 0 196 88" class="yr-ink">
          <polyline :points="stroke" pathLength="1"/>
          <g v-if="!reduced.matches" class="yr-tip">
            <animateMotion :path="'M'+stroke" begin="0.85s" dur="1.15s" fill="freeze"/>
            <g transform="rotate(-47)">
              <polygon points="0,0 15,-5 72,-5 72,5 15,5" fill="#eec38d"/>
              <polygon points="0,0 6,-2 6,2" fill="#282128"/>
              <rect x="15" y="-5" width="55" height="10" fill="#ffb329"/>
              <rect x="15" y="1" width="55" height="4" fill="#bd5a17"/>
              <rect x="15" y="-4" width="55" height="2" fill="#ffe28a"/>
              <rect x="70" y="-5" width="13" height="10" rx="3" fill="#ec6575"/>
              <rect x="68" y="-5" width="7" height="10" fill="#acaabb"/>
              <rect x="68" y="-4" width="7" height="3" fill="#f4ece0"/>
            </g>
          </g>
        </svg>
      </div>
      <h2>{{current.title}}</h2>
      <h3 v-if="current.line">{{current.line}}</h3>
      <div v-if="current.k==='chart'" class="yr-tape-note" aria-hidden="true">a ver si<br>escribimos<br>un poquito más 🙈</div>
      <div v-if="current.k==='likes'" class="yr-postit" aria-hidden="true">otra sección q está cogiendo polvo!! 😤🤐<br>hay que añadir más 👼<br><small>postdata: Fiona, cada vez me gusta más</small></div>
      <div v-if="current.byline" class="yr-authors">
        <div v-for="field in ['words','posts']" :key="field">
          <strong>{{field==='words'?'palabras':'posts'}}</strong>
          <div class="yr-split" aria-hidden="true"><i v-for="a in current.byline" :key="a.name" :style="{flexGrow:a[field]}"></i></div>
          <div class="yr-pair"><span v-for="a in current.byline" :key="a.name">{{a.name}} <b>{{a[field].toLocaleString('es-ES')}}</b></span></div>
        </div>
      </div>
      <div v-if="current.series" class="yr-bars">
        <div v-for="(v,i) in current.series" :key="i"><small>{{v}}</small><b :style="{height:Math.max(2,v/Math.max(...current.series)*78)+'%'}"></b>{{'EFMAMJJASOND'[i]}}</div>
      </div>
      <div v-if="current.k==='song'" class="yr-player">
        <button type="button" @click="sound" :aria-label="playing?'Pausar contigo':'Reproducir contigo'"><svg aria-hidden="true" viewBox="0 0 24 24"><path v-if="playing" d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/><path v-else d="M7 4l13 8-13 8z" fill="currentColor"/></svg></button>
        <div class="yr-player-meta"><strong>contigo · pablopablo</strong><span>banda sonora de nuestro 2026</span>
          <input type="range" min="0" :max="audioDuration||0" step="0.1" :value="audioTime" aria-label="Posición de la canción" @input="seek">
          <small>{{clockText(audioTime)}} / {{clockText(audioDuration)}}</small>
        </div>
      </div>
      <div v-if="current.rows" class="yr-rows" :class="{'yr-topwords':current.k==='mood'}">
        <div v-for="([label,n],i) in current.rows" :key="i" :class="{'yr-pending':current.k==='mood'&&!typed[i]?.started}"><small>0{{i+1}}</small><b v-if="current.k==='mood'" :aria-label="label" :class="{'yr-amor':label.toLowerCase()==='amor' && typed[i]?.done}">{{typed[i]?.text}}<span v-if="label.toLowerCase()==='amor' && typed[i]?.done" class="yr-hearts" aria-hidden="true"><i v-for="j in 3" :key="j">♥</i></span><span v-if="typed[i]?.started&&!typed[i]?.done" class="yr-caret" aria-hidden="true">▌</span></b><b v-else>{{label}}</b><strong :class="{'yr-pending':current.k==='mood'&&!typed[i]?.done}">{{n}}</strong></div>
      </div>
      <p v-if="current.k==='song'" class="yr-song-note">quizás me he saltado alguna 🙈</p>
      <template v-if="photo">
        <figure>
          <div v-if="failed" class="yr-video-link">
            <b>{{current.k==='video'?'Vídeo no disponible':'Foto no disponible'}}</b>
            <button type="button" class="yr-caption" @click="retry">volver a intentar</button>
            <a v-if="photo.tiktok" :href="photo.tiktok" target="_blank" rel="noopener noreferrer">abrir en TikTok ↗</a>
          </div>
          <p v-else-if="photo.tiktok && !photo.sources && !tiktokSrc" class="yr-loading">cargando vídeo…</p>
          <video v-else-if="current.k==='video'" :key="photo.tiktok||photo.url" :src="videoSrc" autoplay muted playsinline controls preload="auto" @error="videoError" @loadeddata="failed=false" @play="e=>{if(!e.target.muted)audio?.pause()}" @volumechange="e=>{if(!e.target.muted)audio?.pause()}"></video>
          <div v-else class="yr-stack">
            <img v-if="previous" :src="previous" alt="">
            <img :key="frame" class="yr-photo-img" :class="{ready}" @load="photoLoaded" :src="photo.url" decoding="async" :alt="photo.caption||photo.title" @error="photoError">
          </div>
          <figcaption><button type="button" class="yr-caption" @click="readPost">{{photo.date}} · {{photo.caption||photo.title}} ↗</button></figcaption>
        </figure>
        <div class="yr-reel" v-if="current.items.length>1">
          <button type="button" @click="move(-1)" aria-label="Archivo anterior"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
          {{frame+1}} / {{current.items.length}}
          <button type="button" @click="move(1)" aria-label="Archivo siguiente"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
        </div>
      </template>
      <div v-if="current.k==='food'||current.k==='wishlist'" class="yr-wish">
        <span>♡ &nbsp; para los dos</span>
        <strong>He añadido una nueva sección ♡</strong>
        <button type="button" class="yr-wish-btn" @click="goWishlist">¿Quieres añadir algo? <span aria-hidden="true">↗</span></button>
      </div>
      <p class="yr-copy" v-if="current.copy">{{current.copy}}</p>
      <div v-if="current.links" class="yr-reads">
        <p class="yr-love">me encanta, me encanta, me encanta <b>tu primer post</b><svg aria-hidden="true" viewBox="0 0 60 44"><path d="M52 4C34 2 14 10 12 30m0 0-7-9m7 9 10-4"/></svg></p>
        <button v-for="link in current.links" :key="link.postId" type="button" class="yr-read" @click="readPost(link.postId)">{{link.label}} ↗</button>
      </div>
      <button v-else-if="current.postId" type="button" class="yr-read" @click="readPost">{{current.link}} ↗</button>
      <div v-if="current.k==='words'" class="yr-opening" :class="{paused}" aria-hidden="true">
        <div v-for="([start,end],row) in [[0,2],[2,5],[5,9],[9,12]]" :key="row">
          <span v-for="(piece,i) in confetti.slice(start,end)" :key="i" :style="piece">tucutú</span>
        </div>
      </div>
    </section>
      <div v-if="current?.k==='words'" class="yr-tucutus" :class="{paused}" aria-hidden="true"><span v-for="(piece,i) in confetti.slice(12)" :key="i" :style="piece">tucutú</span></div>
    <footer>
      <button type="button" v-if="!current" class="yr-primary" :disabled="loading" @click="begin"><svg v-if="!loading&&!error" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 3l15 9-15 9z" fill="currentColor"/></svg>{{loading?'abriendo el diario…':error?'volver a intentar':'dale con música'}}</button>
      <template v-else>
        <button type="button" @click="go(slide-1)" :disabled="!slide" aria-label="Historia anterior"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7"/></svg></button>
        <span>{{slide+1}} / {{slides.length}}</span>
        <button type="button" v-if="current.k==='end'" class="yr-primary" @click="again">otra vez?</button>
        <button type="button" v-else class="yr-primary" @click="go(slide+1)">siguiente <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button>
      </template>
    </footer>
  </div>
</dialog>
<dialog v-if="active && reading" ref="reader" class="yr yr-reader" aria-label="Leer sin salir del Wrapped" @cancel.prevent="back">
  <article>
    <h2>{{reading.title}}</h2>
    <p>{{reading.text}}</p>
    <img v-for="(image,i) in reading.images" :key="i" :src="image.url" :alt="image.caption||''" loading="lazy" decoding="async">
  </article>
  <div class="yr-back"><button class="yr-primary" type="button" @click="back" autofocus>← volver al Wrapped</button></div>
</dialog>
</Teleport>
</template>
<style src="./yearbook.css"></style>
