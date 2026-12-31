<script setup>
import {computed, onMounted, onBeforeUnmount, ref, nextTick, watch} from "vue";
import {backend} from "./backend.js";
import {available, buildStories} from "./yearbook.js";
const props=defineProps({user:String});
const active=ref(false), modal=ref(null), audio=ref(null), slides=ref([]), slide=ref(-1), frame=ref(0);
const failed=ref(false), error=ref(""), loading=ref(false), playing=ref(false), paused=ref(false);
const current=computed(()=>slides.value[slide.value]);
const photo=computed(()=>current.value?.items?.[frame.value]);
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
const introKey="cialdella:2026:intro:"+props.user;
let clock, timer, attempt=0, offered=false, down, resume=false;
function tick(){
  active.value=available(Date.now());
  if(!active.value){if(modal.value?.open)close();if(Date.now()>=Date.parse("2027-01-02T23:00:00Z"))clearInterval(clock);return;}
  if(offered || document.hidden || document.querySelector(".year-intro"))return;
  if(!document.documentElement.hasAttribute("data-newyear-revealed") && new Date().getUTCFullYear()===2026)return;
  offered=true;
  try {if(localStorage.getItem(introKey))return;} catch {}
  nextTick(open);
}
function open(){
  if(!available(Date.now())||!modal.value||modal.value.open)return;
  modal.value.showModal();
  try{localStorage.setItem(introKey,"1");}catch {}
}
function close(){
  attempt++;
  clearTimeout(timer);
  audio.value?.pause();
  if(audio.value)audio.value.currentTime=0;
  modal.value?.close();
  slides.value=[]; slide.value=-1;frame.value=0;error.value="";loading.value=false;
  playing.value=false;resume=false;
}
function sound(){
  const el=audio.value;
  if(!el)return;
  if(!el.paused){el.pause();return;}
  el.play().catch(()=>{playing.value=false;});
}
async function begin(){
  if(!available(Date.now()))return close();
  if(loading.value)return;
  const id=++attempt;
  if(audio.value.paused)sound();
  error.value="";loading.value=true;
  try{
    const data=await backend.yearbook();
    if(attempt!==id)return;
    if(!available(Date.now()))return close();
    slides.value=buildStories(data);
    if(!slides.value.length)error.value="Todavía no hay entradas publicadas de 2026.";
    else {paused.value=reduced.matches;go(0);}
  }catch{if(attempt===id)error.value="No se pudo abrir el diario. Comprueba la conexión y tu sesión.";}
  finally{if(attempt===id){loading.value=false;if(error.value)audio.value?.pause();}}
}
function schedule(){
  clearTimeout(timer);
  if(paused.value||document.hidden||!current.value||current.value.k==="end")return;
  timer=setTimeout(()=>{
    const items=current.value?.items;
    // Sample the whole year during autoplay. The arrows still visit every item.
    if(items && frame.value<items.length-1){
      frame.value=Math.min(items.length-1,frame.value+Math.max(1,Math.ceil((items.length-1)/3)));
      failed.value=false;schedule();
    }
    else go(slide.value+1);
  },current.value.k==="video"?10500:photo.value?4500:7200);
}
function go(i){
  if(i<0||i>=slides.value.length)return;
  slide.value=i;frame.value=0;failed.value=false;schedule();
}
function move(delta){
  const len=current.value.items.length;
  frame.value=(frame.value+delta+len)%len;failed.value=false;schedule();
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
  if(!down || !current.value)return;
  const dx=e.changedTouches[0].clientX-down.clientX;
  const dy=e.changedTouches[0].clientY-down.clientY;
  down=null;
  if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.4)go(slide.value+Math.sign(-dx));
}
watch([slide,frame],()=>{if(modal.value)modal.value.scrollTop=0;});
onMounted(()=>{
  // Keep a tab open across midnight, including a return from the background.
  if(Date.now()<Date.parse("2027-01-02T23:00:00Z"))clock=setInterval(tick,500);
  document.addEventListener("visibilitychange",visibility);
});
onBeforeUnmount(()=>{
  clearInterval(clock);document.removeEventListener("visibilitychange",visibility);close();
});
</script>
<template>
<button class="yr-link" type="button" v-if="active" @click="open">
  <span aria-hidden="true">✳</span><b>Cialdella Wrapped · 2026</b><span>Ver ↗</span>
</button>
<Teleport to="body">
<dialog v-if="active" class="yr" ref="modal" aria-label="Nuestro 2026" @cancel.prevent="close"
  @keydown.left.prevent="go(slide-1)" @keydown.right.prevent="go(slide+1)"
  @touchstart.passive="down=$event.touches[0]" @touchend.passive="swipe"
  :data-kind="current?.k||'cover'">
  <audio ref="audio" src="assets/tucu-2026.mp3" preload="none" loop @playing="playing=true" @pause="playing=false"></audio>
  <div class="yr-shell">
    <header>
      <div class="yr-steps" v-if="current"><i v-for="(_,i) in slides" :key="i" :class="{seen:i<=slide}"></i></div>
      <strong>CIALDELLA <em>’26</em></strong>
      <button v-if="current" type="button" @click="sound" :aria-label="playing?'Silenciar música':'Activar música'" :aria-pressed="playing">{{playing?'♫':'♫ ×'}}</button>
      <button v-if="current && current.k!=='end'" type="button" @click="pause" :aria-label="paused?'Reanudar historias':'Pausar historias'">{{paused?'▶':'Ⅱ'}}</button>
      <button type="button" @click="close" aria-label="Cerrar resumen">✕</button>
    </header>
    <section v-if="!current" class="yr-cover">
      <div class="yr-disc" aria-hidden="true"><span>♥</span></div>
      <div class="yr-stamp">F + A</div>
      <p class="yr-tag">Crónicas de un no ligue</p>
      <h2>Nuestro<br><em>2026</em></h2>
      <p>Dos personas. Un diario.</p>
      <p role="alert" v-if="error">{{error}}</p>
    </section>
    <section v-else :key="current.k" class="yr-page" aria-live="polite">
      <p class="yr-tag">{{current.tag}}</p>
      <h2>{{current.title}}</h2>
      <h3 v-if="current.line">{{current.line}}</h3>
      <div v-if="current.series" class="yr-bars">
        <div v-for="(v,i) in current.series" :key="i"><small>{{v}}</small><b :style="{height:Math.max(2,v/Math.max(...current.series)*78)+'%'}"></b>{{'EFMAMJJASOND'[i]}}</div>
      </div>
      <div v-if="current.rows" class="yr-rows">
        <div v-for="([label,n],i) in current.rows" :key="i"><small>0{{i+1}}</small><b>{{label}}</b><strong>{{n}}</strong></div>
      </div>
      <template v-if="photo">
        <figure :key="frame">
          <p v-if="failed">Este archivo no se pudo abrir.</p>
          <video v-else-if="current.k==='video'" :src="photo.url" muted playsinline :autoplay="!paused" controls @error="failed=true" @play="e=>{if(!e.target.muted)audio?.pause()}" @volumechange="e=>{if(!e.target.muted)audio?.pause()}"></video>
          <img v-else :src="photo.url" decoding="async" :alt="photo.caption||photo.title" @error="failed=true">
          <figcaption>{{photo.date}} · {{photo.caption||photo.title}}</figcaption>
        </figure>
        <div class="yr-reel" v-if="current.items.length>1">
          <button type="button" @click="move(-1)" aria-label="Archivo anterior">‹</button>
          {{frame+1}} / {{current.items.length}}
          <button type="button" @click="move(1)" aria-label="Archivo siguiente">›</button>
        </div>
      </template>
      <p class="yr-copy" v-if="current.copy">{{current.copy}}</p>
    </section>
    <footer>
      <button type="button" v-if="!current" class="yr-primary" :disabled="loading" @click="begin">{{loading?'Abriendo el diario…':error?'Volver a intentar':'▶  Empezar con música'}}</button>
      <template v-else>
        <button type="button" @click="go(slide-1)" :disabled="!slide" aria-label="Historia anterior">←</button>
        <span>{{slide+1}} / {{slides.length}}</span>
        <button type="button" v-if="current.k==='end'" class="yr-primary" @click="go(0)">Otra vez ↻</button>
        <button type="button" v-else class="yr-primary" @click="go(slide+1)">Siguiente →</button>
      </template>
    </footer>
  </div>
</dialog>
</Teleport>
</template>
<style src="./yearbook.css"></style>
