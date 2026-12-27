const $=id=>document.getElementById(id), audio=$('audio');let songs=[],current=null,url='',tab='all',db;const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));const cleanFavorites=v=>Array.isArray(v)?[...new Set(v.filter(id=>typeof id==='string'))]:[];let fav=cleanFavorites(load('fav',[])),favoritesDB=null,favoritesReady=false,favoritesLoading=true;const favoritePending=new Set();let queue=load('queue',[]),history=load('history',[]);const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();const status=s=>{$('status').textContent=s;$('status').title=s};function parse(f){let name=f.name.replace(/\.mp3$/i,''),m=name.match(/^\s*(?:himno\s*)?(\d+)\s*[-_. ]*\s*(.*)$/i);return {id:f.name+'|'+f.size,n:m?Number(m[1]):null,title:m&&m[2]?m[2]:name,file:f}}function request(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}function busy(v){for(const id of ['import','filesBtn'])$(id).disabled=v}function storageError(e){return e?.name==='QuotaExceededError'?'Espacio insuficiente. Libera espacio y vuelve a importar.':'No se pudo guardar o abrir la biblioteca. Comprueba los permisos y evita el modo privado.'}// Favoritos independientes de los archivos de audio. Migración sin borrar preferencias ni MP3.
function changeFavorites(transform){
 return new Promise((resolve,reject)=>{
  if(!favoritesDB){reject(new Error('Favoritos no disponibles'));return}
  const tx=favoritesDB.transaction('preferences','readwrite'),store=tx.objectStore('preferences');
  let next;
  tx.oncomplete=()=>resolve(next);
  tx.onabort=()=>reject(tx.error||new Error('Transacción cancelada'));
  tx.onerror=()=>reject(tx.error||new Error('Error guardando favoritos'));
  const req=store.get('ids');
  req.onsuccess=()=>{
   try{
    const saved=req.result===undefined?cleanFavorites(load('fav',[])):cleanFavorites(req.result);
    next=cleanFavorites(transform(saved));
    store.put(next,'ids');
   }catch(e){try{tx.abort()}catch{}reject(e)}
  };
 });
}
async function initFavorites(){
 try{
  const r=indexedDB.open('FelixHimnarioFavoritos',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('preferences');
  favoritesDB=await request(r);
  favoritesDB.onversionchange=()=>{favoritesDB.close();favoritesDB=null;favoritesReady=false;render()};
  fav=await changeFavorites(ids=>ids);
  favoritesReady=true;
  try{save('fav',fav)}catch{}
 }catch(e){favoritesDB=null;favoritesReady=false;console.warn('No se pudieron cargar los favoritos',e)}finally{favoritesLoading=false}
}
async function toggleFavorite(id){
 if(!favoritesReady||favoritePending.has(id))return;
 const adding=!fav.includes(id);
 favoritePending.add(id);render();
 try{
  fav=await changeFavorites(ids=>adding?[...ids,id]:ids.filter(value=>value!==id));
  try{save('fav',fav)}catch{}
  status(adding?'Himno añadido a Favoritos. Quedará guardado.':'Himno eliminado de Favoritos.');
  if(adding)navigator.storage?.persist?.().catch(()=>{});
 }catch(e){status('No se pudo guardar el cambio en Favoritos. Intenta de nuevo.')}
 finally{favoritePending.delete(id);render()}
}
async function init(){busy(true);status('Cargando biblioteca guardada…');let libraryMessage;try{let r=indexedDB.open('FelixHimnario',1);r.onupgradeneeded=()=>r.result.createObjectStore('songs',{keyPath:'id'});db=await request(r);songs=await request(db.transaction('songs').objectStore('songs').getAll());libraryMessage=`${songs.length} himnos guardados en este dispositivo.`}catch(e){db=null;libraryMessage=storageError(e)}finally{await initFavorites();status(libraryMessage+(favoritesReady?'':' No se pudieron abrir los favoritos. Recarga la aplicación.'));render();busy(false)}}function commitSong(song){return new Promise((ok,no)=>{let tx=db.transaction('songs','readwrite');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);tx.onerror=()=>no(tx.error);tx.objectStore('songs').put(song)})}async function add(files){let incoming=[...files].filter(f=>/\.mp3$/i.test(f.name));if(!incoming.length){status('No se encontraron archivos MP3.');return}if(!db){status('Biblioteca no disponible. Recarga la aplicación antes de importar.');return}busy(true);let count=0,failed=0,reason='',map=new Map(songs.map(s=>[s.id,s]));try{for(const f of incoming){try{let song=parse(f);if(map.has(song.id)&&map.get(song.id).file?.size===f.size){count++;continue}song.file=new Blob([await f.arrayBuffer()],{type:'audio/mpeg'});await commitSong(song);map.set(song.id,song);count++}catch(e){failed++;reason=storageError(e);if(e?.name==='QuotaExceededError')break}status(`Guardando himnos: ${count+failed} de ${incoming.length}…`)} }finally{songs=[...map.values()];render();busy(false);status(`${count} MP3 disponibles y guardados. ${songs.length} en biblioteca.`+(count<incoming.length?' '+(incoming.length-count)+' sin guardar. '+reason:''));updateStorage()}}async function updateStorage(){try{let persistent=await navigator.storage?.persisted?.();$('storageInfo').textContent=persistent?'Almacenamiento protegido por el navegador.':'Biblioteca local: conserva los datos del sitio para mantener tus himnos.'}catch{}}$('protectStorage').onclick=async()=>{try{let granted=await navigator.storage?.persist?.();status(granted?'Almacenamiento persistente autorizado.':'El navegador no concedió protección adicional. Los himnos siguen guardados localmente.');updateStorage()}catch{status('Protección adicional no disponible.')}};updateStorage();function ordered(){return [...songs].sort((a,b)=>(a.n??Infinity)-(b.n??Infinity)||a.title.localeCompare(b.title,'es'))}function visible(){let a=ordered();if(tab!=='all'){let ids=tab==='fav'?fav:tab==='queue'?queue:history;a=ids.map(id=>songs.find(s=>s.id===id)).filter(Boolean)}let q=norm($('search').value.trim());return a.filter(s=>!q||norm(`${s.n??''} ${s.title}`).includes(q))}function btn(t,fn){let b=document.createElement('button');b.textContent=t;b.onclick=fn;return b}function flip(arr,id,k){let i=arr.indexOf(id);if(i>=0)arr.splice(i,1);else arr.push(id);save(k,arr);render()}function render(){
 let a=visible();
 for(const button of $('tabs').querySelectorAll('button[data-tab]'))button.setAttribute('aria-pressed',String(button.dataset.tab===tab));
 $('count').textContent=tab==='fav'?`${a.length} visibles · ${fav.length} favoritos guardados`:`${a.length} himnos · ${songs.length} en biblioteca`;
 $('list').replaceChildren();
 for(let s of a){
  let row=document.createElement('div');row.className='item'+(current?.id===s.id?' active':'');
  const selected=fav.includes(s.id),star=btn(selected?'★':'☆',()=>toggleFavorite(s.id));
  star.className='favorite-button';star.setAttribute('aria-pressed',String(selected));
  star.title=selected?'Quitar de Favoritos':'Añadir a Favoritos';
  star.setAttribute('aria-label',star.title+': '+s.title);
  star.disabled=!favoritesReady||favoritePending.has(s.id);
  row.append(btn(`${s.n??'—'} · ${s.title}`,()=>play(s)),star,btn(queue.includes(s.id)?'−':'+',()=>flip(queue,s.id,'queue')));
  $('list').append(row);
 }
 if(!a.length){
  $('list').textContent=tab==='fav'?(fav.length?($('search').value.trim()?'Ningún favorito coincide con la búsqueda.':'Los favoritos están guardados. Importa los MP3 correspondientes para verlos.'):favoritesReady?'Aún no tienes favoritos. Marca la estrella junto al himno para guardarlo.':favoritesLoading?'Cargando favoritos guardados…':'No se pudieron abrir los favoritos. Recarga la aplicación.'):'No hay himnos en esta vista. Importa tus MP3 o cambia la búsqueda.';
 }
}// Nivelación local de audio: no cambia el MP3 ni requiere Internet.
const LEVEL_TARGET = 10 ** (-18 / 20);
const LEVEL_MAX_GAIN = 10 ** (15 / 20);
const levelProfiles = new Map();
let audioContext = null, audioSource = null, levelGain = null, levelLimiter = null;
let autoLevel = load('felixAutoVolume19', true) !== false;
let playRequest = 0, activeProfile = undefined;

function getAudioContext(){
 if(audioContext && audioContext.state !== 'closed') return audioContext;
 const AudioCtx = window.AudioContext || window.webkitAudioContext;
 if(!AudioCtx)return null;
 try { audioContext = new AudioCtx(); return audioContext; }
 catch { return null; }
}
function measurePCM(buffer){
 const n = buffer.length, sr = buffer.sampleRate, channels = buffer.numberOfChannels;
 if(!n || !channels || !sr)return null;
 const samples = Array.from({length:channels},(_,c)=>buffer.getChannelData(c));
 const block = Math.max(1,Math.round(sr*.4));
 let peak = 0, energies = [];
 for(let i=0;i<n;i+=block){
  const end=Math.min(n,i+block); let sum=0, count=0;
  for(const channel of samples){
   for(let j=i;j<end;j++){
    const v=channel[j],abs=Math.abs(v);
    if(abs>peak)peak=abs;
    if((j-i)%4===0){sum+=v*v;count++}
   }
  }
  if(count)energies.push(sum/count);
 }
 const maxEnergy=energies.reduce((a,b)=>Math.max(a,b),0);
 if(!Number.isFinite(maxEnergy)||maxEnergy<1e-12||!Number.isFinite(peak)||peak<=0)return null;
 // Ignorar silencios e introducciones muy suaves; nivel representativo de los pasajes cantados.
 const gate=Math.max(maxEnergy*.01,Math.min(10**(-5.5),maxEnergy*.5));
 const active=energies.filter(v=>v>=gate).sort((a,b)=>a-b);
 if(!active.length)return null;
 const rms=Math.sqrt(active[Math.floor((active.length-1)*.72)]);
 const desired=LEVEL_TARGET/Math.max(rms,1e-6);
 // Hasta +15 dB, con margen de picos para evitar saturación digital.
 const gain=Math.min(LEVEL_MAX_GAIN,Math.max(.35,desired),.92/peak);
 return {rms,peak,gain,db:20*Math.log10(rms)};
}
function profileFor(song){
 if(levelProfiles.has(song.id))return levelProfiles.get(song.id);
 const task=(async()=>{
  const ctx=getAudioContext();
  if(!ctx||!song.file||song.file.size>64*1024*1024)return null;
  try{return measurePCM(await ctx.decodeAudioData(await song.file.arrayBuffer()))}
  catch{return null}
 })();
 levelProfiles.set(song.id,task);
 return task;
}
function writeGain(value,immediate=false){
 if(!levelGain||!audioContext)return;
 const now=audioContext.currentTime;
 levelGain.gain.cancelScheduledValues(now);
 if(immediate)levelGain.gain.setValueAtTime(value,now);
 else levelGain.gain.setTargetAtTime(value,now,.16);
}
function levelLabel(text,title=text){
 const e=$('levelState');e.textContent=text;e.title=title;
}
function refreshLevel(){
 if(!autoLevel){writeGain(1);levelLabel('Volumen original','Nivelación automática desactivada');return}
 if(!current){levelLabel('Volumen automático','Ajusta la intensidad de cada MP3 al reproducirlo');return}
 if(activeProfile===undefined){writeGain(1);levelLabel('Ajustando volumen…','Analizando el MP3 localmente');return}
 if(!activeProfile||!levelGain||audioContext?.state!=='running'){
  writeGain(1);levelLabel('Volumen original','No se pudo aplicar la nivelación; el MP3 se reproduce sin cambios');return
 }
 const gain=activeProfile.gain;
 writeGain(gain);
 const db=20*Math.log10(gain);
 levelLabel(Math.abs(db)<1?'Nivel normal':('Nivelado '+(db>=0?'+':'')+db.toFixed(0)+' dB'),'Nivelación automática activa · ajuste '+(db>=0?'+':'')+db.toFixed(1)+' dB · el volumen del reproductor sigue siendo manual');
}
function connectLevelGraph(){
 if(audioSource)return !!levelGain;
 const ctx=audioContext;
 if(!ctx||ctx.state!=='running')return false;
 let g,lim;
 try{
  g=ctx.createGain();g.gain.value=1;
  lim=ctx.createDynamicsCompressor();lim.threshold.value=-1;lim.knee.value=1;lim.ratio.value=16;lim.attack.value=.003;lim.release.value=.15;
  g.connect(lim);lim.connect(ctx.destination);
  audioSource=ctx.createMediaElementSource(audio);
  audioSource.connect(g);levelGain=g;levelLimiter=lim;
  return true;
 }catch{
  // Si el navegador no admite la gráfica, mantener la salida nativa o su conexión directa.
  if(audioSource){try{audioSource.connect(ctx.destination)}catch{}}
  try{g?.disconnect();lim?.disconnect()}catch{}
  levelGain=null;return false;
 }
}
function resumeLevelAudio(){
 const ctx=(autoLevel||audioSource)?getAudioContext():null;
 if(!ctx)return;
 const ready=()=>{if(ctx.state==='running'&&autoLevel)connectLevelGraph();refreshLevel()};
 if(ctx.state==='running')ready();
 else ctx.resume().then(ready).catch(()=>refreshLevel());
}
function analyzeActive(song,requestId){
 if(!autoLevel)return;
 profileFor(song).then(profile=>{
  if(current?.id!==song.id||requestId!==playRequest)return;
  activeProfile=profile;refreshLevel();
 });
}
async function chooseNumberAudio(candidates,requestId){
 // Con varias grabaciones, priorizar la más cercana al nivel normal.
 // Medir solo las alternativas de este número, una por vez, sin tocar la biblioteca.
 getAudioContext();
 resumeLevelAudio();
 const readings=[];
 for(const song of candidates){
  const profile=await profileFor(song);
  if(requestId!==playRequest)return null;
  readings.push({song,profile});
 }
 const measured=readings.filter(r=>r.profile);
 if(!measured.length)return {song:candidates[0],profile:null};
 measured.sort((a,b)=>{
  const score=r=>Math.abs(r.profile.db+18)*1.0+(r.profile.peak>=.999?2:0);
  return score(a)-score(b);
 });
 return measured[0];
}

async function play(s,requestId=++playRequest,profile=undefined){
 if(!s||requestId!==playRequest)return;
 audio.pause();
 if(url)URL.revokeObjectURL(url);
 current=s;activeProfile=profile;
 writeGain(1,true);
 url=URL.createObjectURL(s.file);audio.src=url;
 $('now').textContent=`${s.n??''} · ${s.title}`;$('now').title=$('now').textContent;
 resumeLevelAudio();refreshLevel();
 // La grabación comienza inmediatamente; el ajuste llega en cuanto termina el análisis.
 if(profile===undefined)analyzeActive(s,requestId);
 try{
  await audio.play();
  if(requestId!==playRequest)return;
  history=[s.id,...history.filter(i=>i!==s.id)].slice(0,100);
  try{save('history',history)}catch{}
  render();
 }catch(e){if(requestId===playRequest)status('No se pudo reproducir este MP3. Selecciona otra grabación o pulsa Reproducir.')}
}
async function number(playNow){
 const n=$('number').value.trim();if(!n)return;
 const a=ordered().filter(s=>s.n===Number(n));tab='all';$('search').value='';render();
 if(!a.length){status('No se encontró ese número.');return}
 if(!playNow){
  $('search').value=String(Number(n));render();
  status(a.length===1?a[0].title:'Hay '+a.length+' archivos con ese número.');return
 }
 if(a.length===1){play(a[0]);return}
 const requestId=++playRequest;
 $('search').value=String(Number(n));render();
 status('Comparando el volumen de '+a.length+' grabaciones…');
 const best=await chooseNumberAudio(a,requestId);
 if(!best||requestId!==playRequest)return;
 status(best.profile?'Grabación seleccionada por nivel de audio. Las demás siguen en la lista.':'No se pudo medir el audio; se reproduce una grabación disponible.');
 play(best.song,requestId,best.profile);
}
for(let k of ['1','2','3','4','5','6','7','8','9','C','0','⌫'])$('keys').append(btn(k,()=>{$('number').value=k==='C'?'':k==='⌫'?$('number').value.slice(0,-1):($('number').value+k).slice(0,6);$('number').focus({preventScroll:true})}));$('number').oninput=()=>{$('number').value=$('number').value.replace(/\D/g,'')};$('number').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(!e.repeat)number(true)}else if(e.key==='Delete'){e.preventDefault();$('number').value=''}};$('find').onclick=()=>number(false);$('playNum').onclick=()=>number(true);$('search').oninput=render;$('tabs').onclick=e=>{if(e.target.dataset.tab){if(tab!==e.target.dataset.tab)$('search').value='';tab=e.target.dataset.tab;render()}};$('import').onclick=()=>$('folder').click();$('filesBtn').onclick=()=>$('files').click();for(let id of ['folder','files'])$(id).onchange=e=>{add(e.target.files);e.target.value=''};function step(d){let a=tab==='queue'?queue.map(id=>songs.find(s=>s.id===id)).filter(Boolean):ordered();let i=a.findIndex(s=>s.id===current?.id);if(a[i+d])play(a[i+d])}$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);$('toggle').onclick=()=>{if(current){if(audio.paused){resumeLevelAudio();if(autoLevel&&activeProfile===undefined)analyzeActive(current,playRequest);audio.play().catch(()=>status('No se pudo reproducir.'))}else audio.pause()}};$('stop').onclick=()=>{playRequest++;audio.pause();if(current)try{audio.currentTime=0}catch{}};audio.addEventListener('play',resumeLevelAudio);$('repeat').onclick=()=>{audio.loop=!audio.loop;$('repeat').textContent='Repetir: '+(audio.loop?'sí':'no')};audio.onended=()=>{audio.pause();audio.currentTime=0;status('Himno finalizado. Selecciona el siguiente cuando desees.')};const themes=['navy','light','dark','green','purple','wine','teal','ocean','royal','olive','coffee','gold','rose','sky','cream','slate'];function applyTheme(t){if(!themes.includes(t))t='navy';document.body.dataset.theme=t;$('theme').value=t;try{save('theme',t)}catch{}document.querySelector('meta[name="theme-color"]').content=getComputedStyle(document.body).getPropertyValue('--bg').trim()}$('theme').onchange=()=>applyTheme($('theme').value);applyTheme(load('theme',load('light',false)?'light':'navy'));const sizes=[12,14,16,18,20,22,24,28,32];function applySize(v){v=Number(v);if(!sizes.includes(v))v=16;document.documentElement.style.setProperty('--font-size',v+'px');$('fontSize').value=String(v);try{save('fontSize',v)}catch{}}$('fontSize').onchange=()=>applySize($('fontSize').value);applySize(load('fontSize',16));$('full').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.().catch(()=>status('Pantalla completa no disponible.'))};document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||$('settingsDialog')?.open||e.ctrlKey||e.altKey||e.metaKey)return;
 const target=e.target;
 // Los atajos funcionan aunque el foco esté sobre la lista o un botón;
 // no interfieren con el buscador ni otros campos de texto.
 if(target?.isContentEditable||['INPUT','SELECT','TEXTAREA','AUDIO'].includes(target?.tagName))return;
 if(e.key==='Backspace'||e.key==='Delete'){
  e.preventDefault();$('number').value=e.key==='Delete'?'':$('number').value.slice(0,-1);return;
 }
 if(/^\d$/.test(e.key)){e.preventDefault();$('number').value=($('number').value+e.key).slice(0,6)}
 else if(e.key==='Enter'&&$('number').value){e.preventDefault();if(!e.repeat)number(true)}
 else if(e.code==='Space'&&target?.tagName!=='BUTTON'){e.preventDefault();$('toggle').click()}
});init();if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('sw.js').catch(()=>{});

$('import').addEventListener('click',()=>{navigator.storage?.persist?.().catch(()=>{})});$('filesBtn').addEventListener('click',()=>{navigator.storage?.persist?.().catch(()=>{})});

// Fondo local comprimido, independiente de la biblioteca MP3.
function showWallpaper(){const data=load('wallpaper',null);document.body.classList.toggle('has-wallpaper',!!data);if(data)document.body.style.setProperty('--wallpaper',`url("${data}")`);else document.body.style.removeProperty('--wallpaper');$('wallClear').disabled=!data;}
function wallOpacity(v){v=Math.max(0,Math.min(35,Number(v)||0));document.body.style.setProperty('--wall-transparency',v+'%');$('wallOpacity').value=v;try{save('wallOpacity',v)}catch{}}
$('wallOpacity').oninput=e=>wallOpacity(e.target.value);wallOpacity(load('wallOpacity',12));showWallpaper();
$('wallPick').onclick=()=>$('wallFile').click();$('wallClear').onclick=()=>{localStorage.removeItem('wallpaper');showWallpaper();status('Imagen de fondo eliminada.')};
$('wallFile').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;const objectURL=URL.createObjectURL(file);try{const img=new Image();img.src=objectURL;await img.decode();const scale=Math.min(1,1600/Math.max(img.width,img.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);save('wallpaper',canvas.toDataURL('image/jpeg',.75));showWallpaper();status('Imagen de fondo guardada en este dispositivo.')}catch{status('No se pudo guardar la imagen. Prueba otra imagen JPG o PNG o libera espacio.')}finally{URL.revokeObjectURL(objectURL)}};

// Ajustes compactos: el reproductor y la biblioteca permanecen en una sola pantalla.
$('autoLevel').checked=autoLevel;
$('autoLevel').onchange=()=>{
 autoLevel=$('autoLevel').checked;
 try{save('felixAutoVolume19',autoLevel)}catch{}
 if(autoLevel&&current){resumeLevelAudio();activeProfile=undefined;analyzeActive(current,playRequest)}
 refreshLevel();
};
refreshLevel();
const settingsDialog=$('settingsDialog');
$('settingsOpen').onclick=()=>settingsDialog.showModal();
$('settingsClose').onclick=()=>settingsDialog.close();
settingsDialog.addEventListener('click',e=>{if(e.target===settingsDialog){const r=settingsDialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)settingsDialog.close()}});
