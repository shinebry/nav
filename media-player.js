(() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const svg = path => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
  const shapes = {more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',lyrics:'<path d="M4 5h16M4 10h12M4 15h16M4 20h9"/>',subtitles:'<rect x="2 4" y="16" width="20" height="16" rx="2"/><path d="M5 14h5m4 0h5M5 17h8m3 0h3"/>',tracks:'<path d="M4 5v14M12 5v14M20 5v14"/><circle cx="4" cy="9" r="2"/><circle cx="12" cy="15" r="2"/><circle cx="20" cy="9" r="2"/>',loop:'<path d="m17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4m14-1v3a2 2 0 0 1-2 2H3"/>',play:'<path d="m9 5 11 7-11 7Z"/>',pause:'<path d="M8 5v14M16 5v14"/>',minus:'<path d="M5 12h14"/>',previous:'<path d="M5 5v14m14-14L8 12l11 7Z"/>',next:'<path d="M19 5v14M5 5l11 7-11 7Z"/>',folder:'<path d="M3 6h7l2 3h9v12H3Z"/>',plus:'<path d="M12 5v14M5 12h14"/>',volume:'<path d="M3 9h4l5-4v14l-5-4H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',video:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m10 8 6 4-6 4Z"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',music:'<path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>'};
  const icon = name => svg(shapes[name] || shapes.music);
  const dock = document.createElement('section');
  dock.id='media-dock';dock.setAttribute('aria-label','Media player');
  dock.innerHTML=`<button id="open-media-library" class="player-library" aria-label="Saved media" title="Saved media">${icon('folder')}</button><div class="player-current"><strong id="player-title"></strong><span id="player-detail"></span></div><div class="player-transport"><button id="player-previous" aria-label="Previous item" disabled>${icon('previous')}</button><button id="player-toggle" aria-label="Play" disabled>${icon('play')}</button><button id="player-next" aria-label="Next item" disabled>${icon('next')}</button></div><div class="player-timeline"><div class="player-seek-row"><time id="player-elapsed">0:00</time><input type="range" id="player-seek" aria-label="Playback position" min="0" max="100" step="0.01" value="0" disabled><time id="player-duration">0:00</time></div></div><div class="player-zoom"><button id="player-zoom-out" aria-label="Zoom timeline out" disabled>${icon('minus')}</button><button id="player-zoom-level" aria-label="Reset timeline zoom" title="Reset zoom">100%</button><button id="player-zoom-in" aria-label="Zoom timeline in" disabled>${icon('plus')}</button></div><div class="player-accessibility"><button id="player-song-video" aria-label="Switch to music video" title="Switch to music video" hidden>Video</button><button id="player-stems" aria-label="Stems" title="Separate and mix stems" hidden>Stems</button><button id="player-music-sources" aria-label="Music sources" title="Music sources" hidden>Sources</button><button id="player-lyrics" aria-label="Show synced lyrics" title="Show synced lyrics" aria-pressed="true" disabled>${icon('lyrics')}</button><button id="player-lyric-timestamps" aria-label="Show lyric timestamps" title="Show lyric timestamps" aria-pressed="false" disabled>◷</button><button id="player-expand-lyrics" aria-label="Expand lyrics" title="Expand lyrics" aria-expanded="false" disabled>⌃</button><button id="player-music-pip" aria-label="Music Picture-in-Picture" title="Music Picture-in-Picture" hidden>${icon('expand')}</button><button id="player-subtitles" aria-label="Subtitles" title="Subtitles" disabled>${icon('subtitles')}</button><button id="player-audio-tracks" aria-label="Audio tracks" title="Audio tracks" disabled>${icon('tracks')}</button></div><div class="player-tools"><button id="player-options" aria-label="Player options" title="Player options">${icon('more')}</button><button id="player-loop" aria-label="Loop" aria-pressed="false" aria-haspopup="dialog" aria-expanded="false" aria-controls="player-loop-menu" title="Loop · Right-click for options">${icon('loop')}<span id="player-loop-count"></span></button><button id="player-mute" aria-label="Mute player">${icon('volume')}</button><input type="range" id="player-volume" aria-label="Player volume" min="0" max="1" step="0.01" value="0.8"><button id="player-video" aria-label="Show video" hidden>${icon('video')}</button><button id="player-import" aria-label="Import media" title="Import media">${icon('plus')}</button></div><input id="library-file-input" type="file" multiple hidden><div id="player-status" role="status"></div>`;
  document.body.append(dock);
  const stage=document.createElement('section');stage.id='video-stage';stage.hidden=true;stage.setAttribute('aria-label','Video player');stage.innerHTML=`<div class="video-stage-actions"><a id="open-youtube-source" hidden target="_blank" rel="noreferrer">Open on YouTube</a><button id="player-cinema" aria-label="Cinema mode" aria-pressed="false" title="Cinema mode">${icon('video')}</button><button id="player-fullscreen" aria-label="Fullscreen">${icon('expand')}</button><button id="close-video" aria-label="Hide video">${icon('close')}</button></div><button id="skip-media-segment" type="button" hidden></button><video id="library-media" playsinline preload="metadata"></video>`;document.body.append(stage);
  const media=stage.querySelector('video');media.volume=.8;
  const cinemaBackdrop=document.createElement('div');
  cinemaBackdrop.className='cinema-backdrop';
  cinemaBackdrop.hidden=true;
  document.body.append(cinemaBackdrop);
  let embeddedVideo,cinema=false;
  function syncCinema(){
   const visible=cinema&&!stage.hidden&&!document.fullscreenElement;
   stage.classList.toggle('cinema-stage',visible);
   cinemaBackdrop.hidden=!visible;
   document.body.classList.toggle('cinema-mode',visible);
   q('player-cinema').setAttribute('aria-pressed',String(cinema));
  }
  new MutationObserver(syncCinema).observe(stage,{attributes:true,attributeFilter:['hidden']});
  function setCinema(enabled){cinema=enabled;syncCinema()}
  function clearEmbed(){
   embeddedVideo?.remove();
   embeddedVideo=null;
   q('open-youtube-source').hidden=true;
   media.hidden=false;
  }
  function showEmbed(id,title,frameURL,providerMusic,original,startAt=0){
   embeddedVideo=document.createElement('iframe');
   embeddedVideo.title=title||'YouTube video';
   embeddedVideo.src=frameURL||'https://www.youtube-nocookie.com/embed/'+encodeURIComponent(id)+'?autoplay=1'+(startAt>0?'&start='+Math.floor(startAt):'');
   if(frameURL){
    const trustedMusic=providerMusic&&MusicLinks.trustedFrame(frameURL);
    embeddedVideo.setAttribute('sandbox','allow-scripts allow-presentation'+(trustedMusic?' allow-same-origin':''));
   }
   embeddedVideo.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
   embeddedVideo.referrerPolicy='strict-origin-when-cross-origin';
   embeddedVideo.allowFullscreen=true;
   const link=q('open-youtube-source');
   link.textContent=frameURL?'Open provider player':'Open on YouTube';
   link.href=original||frameURL||'https://www.youtube.com/watch?v='+encodeURIComponent(id);
   link.hidden=false;
   media.hidden=true;
   stage.append(embeddedVideo);
  }
  let dbPromise,items=[],current=null,url=null,selection=0,kind='all',importKind='auto',importCollection='',timelineZoom=1,windowStart=0,loopSetting=0,lastLoopSetting=Infinity,loopsRemaining=0;
  let activeProviderStream=null,subtitleTrack=null,subtitleChoice=null,queue=[],queueCursor=null,resumeState={positions:{}},speed=1,abRange=null,lastResumeSave=0,loading=false;
  try{const saved=JSON.parse(localStorage.getItem('daily-player-state')||'null');if(saved&&typeof saved.positions==='object')resumeState=saved;const savedQueue=JSON.parse(localStorage.getItem('daily-player-queue')||'[]');if(Array.isArray(savedQueue))queue=savedQueue.filter(e=>e&&typeof e.id==='string'&&typeof e.mediaId==='string')}catch{}
  const q=id=>document.getElementById(id);
  const skipButton=q('skip-media-segment');
  function currentMarker(){
   if(!current||embeddedVideo||!isVideo(current))return null;
   const metadata=current.metadata;
   const episode=metadata?.videos?.find(video=>video.id===(current.mediaVideoId||current.metaId));
   return MediaMarkers.active([activeProviderStream,episode,...(current.mediaVideoId?[]:[metadata])],media.currentTime,media.duration);
  }
  function updateSkip(){
   const marker=currentMarker();
   skipButton.hidden=!marker;
   if(marker)skipButton.textContent=marker.kind==='intro'?'Skip intro':'Skip credits';
  }
  skipButton.onclick=()=>{
   const marker=currentMarker();
   if(marker)media.currentTime=marker.end;
   updateSkip();
  };
  function db(){return dbPromise||(dbPromise=new Promise((resolve,reject)=>{const request=indexedDB.open('daily-media-library',1);request.onupgradeneeded=()=>request.result.createObjectStore('items',{keyPath:'id'});request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)}))}
  async function transaction(mode,operation){const database=await db();return new Promise((resolve,reject)=>{const tx=database.transaction('items',mode);let result;const request=operation(tx.objectStore('items'));if(request)request.onsuccess=()=>result=request.result;tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}
  function status(text){q('player-status').textContent=text}
  const clock=value=>{const seconds=Math.floor(Number.isFinite(value)?value:0);return seconds>=3600?`${Math.floor(seconds/3600)}:${String(Math.floor(seconds/60)%60).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`:`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`};
  const isVideo=item=>item?.mime?.startsWith('video/')||/\.(mp4|mkv|webm|mov|avi|m4v)$/i.test(item?.filename||'');
  async function loadItems(){items=await transaction('readonly',store=>store.getAll());items.sort((a,b)=>a.added-b.added)}
  function update(){q('player-title').textContent=current?.title||'';
  const rights=activeMusicSource?.verifiedRights;
  const license=rights?.recording===activeMusicSource?.sourceURL&&rights?.status==='verified'?rights.name:null;
  const rated=activeMusicSource||current;
  const rating=musicVideoMode?null:(rated?.rating||rated?.metadata?.rating);
  if(rating&&current?.title){const badge=document.createElement('span');badge.className='music-explicit-label';badge.textContent=rating;q('player-title').append(' ',badge)}
  const context=[current?.artist,current?.origin==='preview'?'Preview':'',MusicSourceModel.music(current)?(musicVideoMode?'Video rights unverified':license||'Rights unverified'):''].filter(Boolean);
  q('player-detail').textContent=context.join(' · ');q('player-title').title=current?.title||'';q('player-detail').title=context.join(' · ');const poster=current?.metadata?.poster||current?.poster;q('open-media-library').innerHTML=poster?`<img src="${esc(poster)}" alt="">`:icon(current?(isVideo(current)?'video':'music'):'folder');q('player-toggle').disabled=!current||!!embeddedVideo;q('player-toggle').innerHTML=icon(media.paused?'play':'pause');q('player-toggle').setAttribute('aria-label',media.paused?'Play':'Pause');q('player-previous').disabled=!adjacentMedia(-1);q('player-next').disabled=!adjacentMedia(1);q('player-video').hidden=!embeddedVideo&&!isVideo(current);q('player-elapsed').textContent=clock(media.currentTime);q('player-duration').textContent=clock(media.duration);updateTimeline();updateFeatures();updateSkip()}
  function updateTimeline(){const duration=Number.isFinite(media.duration)?media.duration:0,size=duration/timelineZoom;if(duration&&timelineZoom>1&&(media.currentTime<windowStart||media.currentTime>windowStart+size))windowStart=media.currentTime-size/2;windowStart=Math.max(0,Math.min(windowStart,duration-size));const end=windowStart+size,seek=q('player-seek');seek.disabled=!duration||!!musicVideoMode;seek.min=windowStart;seek.max=end||100;seek.value=Math.max(windowStart,Math.min(media.currentTime||0,end));seek.dataset.offscreen=String(media.currentTime<windowStart||media.currentTime>end);seek.title=timelineZoom>1?`${clock(windowStart)} – ${clock(end)}`:'Playback position';q('player-duration').textContent=clock(timelineZoom>1?end:duration);q('player-duration').title='Visible timeline end';q('player-elapsed').title='Current playback time';q('player-zoom-out').disabled=!duration||timelineZoom<=1;q('player-zoom-in').disabled=!duration||size<=.1;q('player-zoom-level').textContent=Math.round(timelineZoom*100)+'%'}
  function zoomTimeline(direction){const duration=media.duration;if(!Number.isFinite(duration)||!duration)return;const center=media.currentTime>=windowStart&&media.currentTime<=windowStart+duration/timelineZoom?media.currentTime:windowStart+duration/timelineZoom/2;timelineZoom=direction>0?Math.min(timelineZoom*2,Math.max(1,2**Math.ceil(Math.log2(duration/.1)))):Math.max(1,timelineZoom/2);windowStart=Math.max(0,Math.min(center-duration/timelineZoom/2,duration-duration/timelineZoom));updateTimeline()}
  q('player-zoom-level').onclick=()=>{timelineZoom=1;windowStart=0;updateTimeline()};q('player-zoom-in').onclick=()=>zoomTimeline(1);q('player-zoom-out').onclick=()=>zoomTimeline(-1);
  let activeEngineSession=null,activeMusicSource=null,musicVideoMode=null;
  const automaticLyricChecks=new Set();
  function releaseEngine(){musicVideoMode=null;stemPlayer.release();clearEmbed();EnginePlayback.detach();if(activeEngineSession){fetch('/api/media/engine/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:activeEngineSession}),keepalive:true}).catch(()=>{});activeEngineSession=null}}
  window.addEventListener('pagehide',releaseEngine);
  async function selectItem(id,autoplay=true,entryId=null){const request=++selection;let item=items.find(i=>i.id===id);if(!item)return;
  let playbackItem=MusicSourceModel.music(item)?MusicSourceModel.chooseAudio(item,items):item;
  let remote=null;
  if(!playbackItem.blob&&autoplay){
   try{
    remote=await library.preparePlayback(playbackItem);
    if(!remote)return;
    if(request!==selection){
     if(remote.engineSession)fetch('/api/media/engine/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:remote.engineSession})}).catch(()=>{});
     return;
    }
    if(playbackItem.id===item.id)item=remote.item;
    playbackItem=remote.item;
   }catch(error){status(error.message);return}
  }
  activeMusicSource=MusicSourceModel.music(item)?playbackItem:null;
  saveResume();releaseEngine();activeEngineSession=remote?.engineSession||null;loading=true;queueCursor=entryId;abRange=null;media.pause();if(url?.startsWith('blob:'))URL.revokeObjectURL(url);clearSubtitles();subtitleChoice=null;activeProviderStream=remote?.stream||null;current=item;loopsRemaining=loopSetting;timelineZoom=1;windowStart=0;url=playbackItem.blob?URL.createObjectURL(playbackItem.blob):remote?.url||null;
  if(remote?.youtubeId||remote?.frameURL){
   media.removeAttribute('src');media.load();showEmbed(remote.youtubeId,item.title,remote.frameURL,remote.providerMusic,playbackItem.externalUrl);
   loading=false;stage.hidden=false;status('');update();return;
  }
  if(!url){media.removeAttribute('src');media.load();loading=false;stage.hidden=true;status('');update();return}try{await EnginePlayback.attach(media,url,remote?.engineMode,message=>status(message))}catch(error){if(request===selection){loading=false;status(error.message);releaseEngine()}return}if(request!==selection)return;stage.hidden=!isVideo(item);status('');update();if(autoplay&&MusicSourceModel.music(item))findImportedLyrics(item.id).catch(()=>{});if(autoplay){try{await media.play();if(request!==selection)return;update()}catch(error){if(request===selection&&error.name!=='AbortError')status('Cannot play this source in this browser.')}}}

  q('player-toggle').onclick=async()=>{if(!current)return;if(!url&&!embeddedVideo){selectItem(current.id,true,queueCursor);return}if(media.paused){if(media.ended)loopsRemaining=loopSetting;try{await media.play();status('')}catch{status('Cannot play this format in this browser.')}}else media.pause()};
  q('player-previous').onclick=()=>stepMedia(-1);
  q('player-next').onclick=()=>stepMedia(1);
  q('player-seek').oninput=e=>{if(!musicVideoMode&&Number.isFinite(media.duration))media.currentTime=Number(e.target.value)};
  q('player-volume').oninput=e=>{media.volume=Number(e.target.value);media.muted=false;q('player-mute').setAttribute('aria-pressed','false');q('player-mute').setAttribute('aria-label','Mute player')};
  q('player-mute').onclick=()=>{media.muted=!media.muted;q('player-mute').setAttribute('aria-pressed',String(media.muted));q('player-mute').setAttribute('aria-label',media.muted?'Unmute player':'Mute player')};
  q('player-video').onclick=()=>stage.hidden=!stage.hidden;
  q('close-video').onclick=()=>{if(musicVideoMode)switchSongVideo();else stage.hidden=true};
  q('player-cinema').onclick=()=>setCinema(!cinema);
  cinemaBackdrop.onclick=()=>setCinema(false);
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&cinema&&!cinemaBackdrop.hidden&&!document.querySelector('dialog[open]'))setCinema(false)});
  q('player-fullscreen').onclick=async()=>{try{if(!document.fullscreenElement)await stage.requestFullscreen();else await document.exitFullscreen()}catch{status('Fullscreen unavailable.')}};
  for(const event of ['loadedmetadata','durationchange','timeupdate','seeking','seeked','play','pause','ended'])media.addEventListener(event,update);
  media.addEventListener('error',()=>{if(current)status('Cannot play this format in this browser.')});
  // Repetition is opt-in and never advances to another item.
  media.addEventListener('ended',async()=>{if(abRange&&current){media.currentTime=abRange.a;media.play().catch(()=>status('Could not restart playback.'));return}if(!current||!loopSetting||!loopsRemaining)return;const request=selection;if(Number.isFinite(loopsRemaining))loopsRemaining--;media.currentTime=0;try{await media.play()}catch{if(request===selection)status('Could not restart playback.')}});
  const loopMenu=document.createElement('div');loopMenu.id='player-loop-menu';loopMenu.hidden=true;loopMenu.setAttribute('role','dialog');loopMenu.setAttribute('aria-label','Loop options');
  loopMenu.innerHTML=`<div class="loop-presets">${[[0,'Off'],[1,'1'],[2,'2'],[3,'3'],[5,'5'],[10,'10'],['infinite','∞']].map(([value,label])=>`<button type="button" data-loop-value="${value}" aria-pressed="false" ${value==='infinite'?'aria-label="Loop indefinitely"':''}>${label}</button>`).join('')}</div><form id="player-loop-form"><label for="player-loop-custom">Repeats</label><div><input id="player-loop-custom" type="number" min="1" step="1" required aria-label="Custom loop count"><button class="btn">Apply</button></div></form>`;document.body.append(loopMenu);
  function setLoop(value){loopSetting=value;loopsRemaining=value;if(value)lastLoopSetting=value;const button=q('player-loop');button.setAttribute('aria-pressed',String(!!value));button.setAttribute('aria-label',value===Infinity?'Loop indefinitely':value?'Loop: '+value+' repeats':'Loop');button.title=value===Infinity?'Loop indefinitely · Right-click for options':value?'Loop: '+value+' repeats · Right-click for options':'Loop · Right-click for options';q('player-loop-count').textContent=value===Infinity?'∞':value?String(value):'';loopMenu.querySelectorAll('[data-loop-value]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.loopValue==='infinite'?Infinity:Number(b.dataset.loopValue))===value)))}
  function closeLoopMenu(){loopMenu.hidden=true;q('player-loop').setAttribute('aria-expanded','false')}
  function openLoopMenu(){loopMenu.hidden=false;q('player-loop').setAttribute('aria-expanded','true');q('player-loop-custom').value=Number.isFinite(loopSetting)&&loopSetting>0?loopSetting:'';const button=q('player-loop').getBoundingClientRect(),bounds=loopMenu.getBoundingClientRect();loopMenu.style.left=Math.max(16,Math.min(button.left,innerWidth-bounds.width-16))+'px';loopMenu.style.top=Math.max(16,button.top-bounds.height-16)+'px';loopMenu.querySelector('[data-loop-value][aria-pressed="true"]')?.focus()}
  q('player-loop').onclick=()=>{setLoop(loopSetting?0:lastLoopSetting);closeLoopMenu()};q('player-loop').oncontextmenu=e=>{e.preventDefault();openLoopMenu()};q('player-loop').onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();openLoopMenu()}};
  loopMenu.querySelectorAll('[data-loop-value]').forEach(b=>b.onclick=()=>{setLoop(b.dataset.loopValue==='infinite'?Infinity:Number(b.dataset.loopValue));closeLoopMenu();q('player-loop').focus()});
  q('player-loop-form').onsubmit=e=>{e.preventDefault();const input=q('player-loop-custom'),value=Number(input.value);input.setCustomValidity('');if(!Number.isSafeInteger(value)||value<1){input.setCustomValidity('Enter a positive whole number');input.reportValidity();return}setLoop(value);closeLoopMenu();q('player-loop').focus()};q('player-loop-custom').oninput=e=>e.target.setCustomValidity('');
  loopMenu.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();closeLoopMenu();q('player-loop').focus()}};document.addEventListener('pointerdown',e=>{if(!loopMenu.contains(e.target)&&!q('player-loop').contains(e.target))closeLoopMenu()});window.addEventListener('resize',closeLoopMenu);setLoop(0);
  document.addEventListener('fullscreenchange',()=>{media.controls=document.fullscreenElement===stage;syncCinema()});
  async function musicTags(file){
    if(!window.jsmediatags)return {};
    return new Promise(resolve=>{
      const timer=setTimeout(()=>resolve({}),3000);
      const complete=result=>{clearTimeout(timer);resolve(result)};
      try{
        new window.jsmediatags.Reader(file).setTagsToRead(['title','artist','album','USLT']).read({
          onSuccess:({tags})=>complete(tags||{}),onError:()=>complete({})
        });
      }catch{complete({})}
    });
  }
  function fileDuration(file){
    return new Promise(resolve=>{
      const source=URL.createObjectURL(file),probe=document.createElement('audio');
      const timer=setTimeout(()=>finish(),3000);
      function finish(duration){
        clearTimeout(timer);
        probe.onloadedmetadata=null;probe.onerror=null;
        probe.removeAttribute('src');probe.load();URL.revokeObjectURL(source);
        resolve(duration);
      }
      probe.preload='metadata';
      probe.onloadedmetadata=()=>finish(Number.isFinite(probe.duration)?probe.duration:undefined);
      probe.onerror=()=>finish();
      probe.src=source;
    });
  }
  async function importFiles(files,collectionName='',selectedKind='auto'){
    let imported=0;
    for(const file of files){
      try{
        const inferred=LibraryModel.infer(file.name,file.type);
        const kind=selectedKind==='auto'?inferred.kind:selectedKind;
        const tags=kind==='music'?await musicTags(file):{};
        const clean=value=>typeof value==='string'?value.trim():'';
        const [,fileArtist,fileTitle]=/^(.+?)\s+[-–—]\s+(.+)$/.exec(file.name.replace(/\.[^.]+$/,''))||[];
        const artist=clean(tags.artist)||(kind==='music'&&fileTitle?fileArtist:'');
        const title=clean(tags.title)||(kind==='music'&&fileTitle?fileTitle:file.name.replace(/\.[^.]+$/,''));
        const embedded=clean(tags.USLT?.data?.lyrics);
        const record={id:crypto.randomUUID(),filename:file.name,artist,title,album:clean(tags.album),
          series:inferred.series,season:inferred.season,episode:inferred.episode,collections:collectionName?[collectionName]:[],
          saved:true,mime:file.type||'application/octet-stream',size:file.size,kind,added:Date.now(),blob:file,
          ...(embedded?{lyrics:embedded,lyricFileLabel:'Embedded lyrics'}:{}),
        };
        await transaction('readwrite',store=>store.put(record));
        items.push(record);imported++;
        library.enrich(record).catch(()=>{}).then(()=>{if(kind==='music')return findImportedLyrics(record.id)}).catch(()=>{});
      }catch{status('Could not store '+file.name+'. Check available device storage.')}
    }
    if(imported){status(`${imported} imported`);renderLibrary();update()}
  }
  q('library-file-input').onchange=async e=>{const files=[...e.target.files];e.target.value='';const collectionName=importCollection,selectedKind=importKind;importCollection='';importKind='auto';await importFiles(files,collectionName,selectedKind)};
  q('player-import').onclick=()=>{importCollection='';importKind='auto';q('library-file-input').click()};
  q('open-media-library').onclick=openLibrary;
  function openLibrary(){library.open()}
  function renderLibrary(){library.refresh()}
  function editItem(id){library.edit(items.find(item=>item.id===id))}

  window.mediaLibraryReady=loadItems().then(()=>{queue=queue.filter(e=>items.some(i=>i.id===e.mediaId));saveQueue();const id=resumeState.lastId;if(items.some(i=>i.id===id))selectItem(id,false);else update();renderLibrary();window.refreshSavedMedia?.();window.refreshMediaSearch?.()}).catch(()=>status('Media storage unavailable.'));
  window.addEventListener('beforeunload',()=>{if(url)URL.revokeObjectURL(url)});

  const musicMedia=()=>!!current&&!embeddedVideo&&current.origin!=='radio'&&!isVideo(current)&&(current.kind==='music'||current.mime.startsWith('audio/'));
  function updateFeatures(){
  const music=musicMedia();
  const videoButton=q('player-song-video');
  videoButton.hidden=!musicVideoMode&&(!music||!current?.musicVideoId||!url);
  videoButton.textContent=musicVideoMode?'Song':'Video';
  videoButton.setAttribute('aria-label',musicVideoMode?'Switch to song':'Switch to music video');
  q('player-stems').hidden=!music||!activeMusicSource?.blob;
  q('player-music-sources').hidden=!MusicSourceModel.music(current);
  for(const id of ['player-lyrics','player-expand-lyrics','player-lyric-timestamps'])q(id).disabled=!music;
  q('player-music-pip').hidden=!music||!window.documentPictureInPicture;
  lyricPanel.setTrack(music?current:null);q('player-subtitles').disabled=!current||!isVideo(current);const tracks=media.audioTracks;q('player-audio-tracks').disabled=!current||!tracks||tracks.length<2;q('player-audio-tracks').title=!current?'Audio tracks':!tracks?'Audio track selection unavailable in this browser':tracks.length<2?'No alternate audio tracks':'Audio tracks';if(q('player-lyrics-content')&&q('player-lyrics-content').dataset.media===current?.id)drawLyrics();}
  function drawLyrics(){const root=q('player-lyrics-content');if(!root||!current)return;const parsed=MediaText.lyrics(MusicSourceModel.lyrics(current));let active=-1;if(parsed.timed)for(let i=0;i<parsed.lines.length;i++){if(parsed.lines[i].time+(current.lyricsOffset||0)/1000<=media.currentTime)active=i;else break}if(root.dataset.loaded!==current.id||root.lyricText!==MusicSourceModel.lyrics(current)){root.textContent='';parsed.lines.forEach((line,i)=>{const p=document.createElement('p');p.textContent=line.text;p.dataset.line=i;root.append(p)});root.dataset.loaded=current.id;root.lyricText=MusicSourceModel.lyrics(current)}root.querySelectorAll('p').forEach((p,i)=>p.classList.toggle('active',parsed.timed&&i===active));}
  function openLyrics(){if(!musicMedia())return;const id=current.id;modal('Lyrics',`<div id="player-lyrics-content" data-media="${id}"></div><div class="media-feature-actions"><button class="btn" id="find-lyrics" ${current.title&&current.artist&&!MusicSourceModel.timed(current.databaseLyrics)?'':'disabled'}>Find lyrics</button><button class="btn" id="import-lyrics">Import lyrics</button>${MusicSourceModel.lyrics(current)?'<button class="text-action" id="select-lyric-lines" aria-pressed="false">Select lines</button><button class="btn" id="copy-lyric-lines" hidden>Copy</button><button class="btn" id="save-lyric-image" hidden>Save image</button>':''}${current.lyrics?'<button class="text-action" id="remove-lyrics">Remove uploaded lyrics</button>':''}</div><div id="lyrics-lookup-status" role="status"></div><input type="file" id="lyrics-file" accept=".txt,.lrc,text/plain" hidden>`);drawLyrics();if(MusicSourceModel.lyrics(current))LyricsSharing.bind(q('player-lyrics-content'),current,q('lyrics-lookup-status'));q('find-lyrics').onclick=()=>findLyrics(id);q('import-lyrics').onclick=()=>q('lyrics-file').click();q('lyrics-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const text=await file.text(),item=items.find(i=>i.id===id);if(!item)return;item.lyrics=text;item.lyricFileLabel='Uploaded lyrics';await transaction('readwrite',store=>store.put(item));if(current?.id===id)openLyrics()}catch{status('Could not save lyrics.')}};q('remove-lyrics')?.addEventListener('click',async()=>{const item=items.find(i=>i.id===id);if(!item)return;delete item.lyrics;delete item.lyricFileLabel;try{await transaction('readwrite',store=>store.put(item));if(current?.id===id)openLyrics()}catch{status('Could not remove lyrics.')}})};
  const lyricPanel=LyricsPanel.create(dock,media,openLyrics);
  window.bindLyricsSettings=lyricPanel.bindSettings;
  async function requestLyrics(item,duration){
    const response=await fetch('/api/media/music/lyrics',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({title:item.metadata?.title||item.title,artist:item.artist,album:item.album,duration})
    });
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Lyrics lookup failed');
    return result.lyrics;
  }
  async function storeMatchedLyrics(original,lyrics){
    let updated;
    await transaction('readwrite',store=>{
      const request=store.get(original.id);
      request.onsuccess=()=>{
        const latest=request.result;
        if(!latest||MusicSourceModel.timed(latest.databaseLyrics)||latest.title!==original.title||latest.artist!==original.artist||latest.album!==original.album)return;
        updated={...latest,databaseLyrics:lyrics};
        store.put(updated);
      };
    });
    const index=items.findIndex(item=>item.id===original.id);
    if(updated&&index>=0){
      items[index]=updated;
      if(current?.id===updated.id)current=updated;
      update();
      return true;
    }
    return false;
  }
  async function findImportedLyrics(id){
    const item=items.find(entry=>entry.id===id);
    if(!MusicSourceModel.music(item)||automaticLyricChecks.has(id)||MusicSourceModel.timed(item.lyrics)||
       MusicSourceModel.timed(item.databaseLyrics)||!item.artist||!item.title||(!item.blob&&!item.metadata?.duration))return;
    automaticLyricChecks.add(id);
    const duration=item.blob?await fileDuration(item.blob):item.metadata.duration/1000;
    const latest=items.find(entry=>entry.id===id);
    if(latest!==item||MusicSourceModel.timed(latest.lyrics)||MusicSourceModel.timed(latest.databaseLyrics))return;
    const lyrics=await requestLyrics(item,duration);
    if(lyrics&&await storeMatchedLyrics(item,lyrics)&&q('player-lyrics-content')?.dataset.media===id)openLyrics();
  }
  async function findLyrics(id){
    const item=current,button=q('find-lyrics'),message=q('lyrics-lookup-status');
    button.disabled=true;
    message.textContent='Looking up lyrics…';
    try{
      const duration=item.blob?await fileDuration(item.blob):(item.metadata?.duration||item.duration)/1000;
      const lyrics=await requestLyrics(item,duration);
      if(!message.isConnected||current?.id!==id)return;
      if(!lyrics){message.textContent='No matching lyrics found';return}
      if(await storeMatchedLyrics(item,lyrics)&&message.isConnected&&current?.id===id)openLyrics();
    }catch(error){
      if(message.isConnected)message.textContent=error.message;
    }finally{button.disabled=MusicSourceModel.timed(items.find(item=>item.id===id)?.databaseLyrics)}
  }
  function switchSongVideo(){
    if(musicVideoMode){
      const restore=musicVideoMode;
      musicVideoMode=null;
      clearEmbed();
      stage.hidden=true;
      if(restore.playing)media.play().catch(()=>status('Press Play to resume the song'));
    }else{
      if(!MusicSourceModel.music(current)||!/^[-\w]{11}$/.test(current.musicVideoId||'')||!url||embeddedVideo)return;
      musicVideoMode={playing:!media.paused};
      media.pause();
      showEmbed(current.musicVideoId,current.title,null,false,null,media.currentTime);
      stage.hidden=false;
    }
    update();
  }
  q('player-song-video').onclick=switchSongVideo;
  q('player-music-sources').onclick=()=>{
    const item=current,active=activeMusicSource||item;
    if(!MusicSourceModel.music(item))return;
    const choices=MusicSourceModel.choices(item,items),lyrics=MusicSourceModel.lyricOptions(item);
    const album=items.filter(row=>row.saved&&MusicSourceModel.releaseMatch(item,row,'album'));
    const artist=items.filter(row=>row.saved&&MusicSourceModel.releaseMatch(item,row,'artist'));
    const rating=active.rating||active.metadata?.rating||'Explicit status unverified';
    const rights=active.verifiedRights?.recording===active.sourceURL?active.verifiedRights:null;
    modal('Music sources',`<form id="music-source-preferences">
      <p>${esc(rating)}</p>
      <label class="category-field">Audio source<select name="audio"><option value="">Automatic</option>${choices.map(row=>`<option value="${esc(row.id)}" ${row.id===active.id?'selected':''}>${esc(MusicSourceModel.provider(row))} · ${esc(row.blob?row.filename:row.title)}</option>`).join('')}</select></label>
      <label class="category-field">Lyric source<select name="lyrics"><option value="">Automatic · timed first</option>${lyrics.map(option=>`<option value="${option.id}" ${option.id===item.lyricSource?'selected':''}>${esc(option.label)} · ${option.timed?'Timed':'Untimed'}</option>`).join('')}</select></label>
      <label class="category-field">Music video URL<input type="url" name="musicVideo" value="${item.musicVideoId?`https://www.youtube.com/watch?v=${esc(item.musicVideoId)}`:''}" placeholder="YouTube or YouTube Music link"></label>
      <button type="button" id="manage-lyric-sources" class="text-action">Find or import lyrics</button>
      <label class="category-field">Apply to<select name="scope"><option value="track">This track</option>${album.length>1?'<option value="album">Entire saved album</option>':''}${artist.length>1?'<option value="selected">Selected songs by this artist</option>':''}</select></label>
      <div id="music-source-tracks" hidden>${artist.map(row=>`<label><input type="checkbox" name="track" value="${esc(row.id)}"> ${esc(row.title)}${row.album?' · '+esc(row.album):''}</label>`).join('')}</div>
      <div id="music-source-status" role="status"></div><button class="btn">Apply</button>
    </form>
    <section class="music-rights"><h3>Reuse rights</h3><div id="music-rights-status" role="status">${rights?.status==='verified'?`<p>${esc(rights.reuse)} · <a target="_blank" rel="noreferrer" href="${esc(rights.url)}">${esc(rights.name)}</a></p><p>${esc(rights.conditions.join(' · '))}</p><a target="_blank" rel="noreferrer" href="${esc(rights.artist)}">Artist release</a> · <a target="_blank" rel="noreferrer" href="${esc(rights.database)}">Copyright database record</a>`:'Reuse permission unverified'}</div>
    ${active.sourceURL?`<details><summary>Verify license</summary><form id="music-rights-form"><label class="category-field">Artist release URL<input name="artist" type="url" required></label><label class="category-field">Wikimedia Commons file URL<input name="database" type="url" required></label><button class="btn">Verify</button></form></details>`:''}</section>`);
    q('manage-lyric-sources').disabled=!musicMedia();
    q('manage-lyric-sources').onclick=openLyrics;
    const form=q('music-source-preferences');
    form.elements.scope.onchange=()=>q('music-source-tracks').hidden=form.elements.scope.value!=='selected';
    form.onsubmit=async event=>{
      event.preventDefault();
      const info=q('music-source-status'),button=form.querySelector('button[type=submit],button:not([type])');
      const data=new FormData(form),scope=data.get('scope'),audio=choices.find(row=>row.id===data.get('audio'));
      const selected=new Set(data.getAll('track'));
      const video=String(data.get('musicVideo')||'').trim();
      let musicVideoId;
      try{
        musicVideoId=video?MusicLinks.source(video).musicYoutubeId:undefined;
        if(video&&!musicVideoId)throw Error('Use a YouTube or YouTube Music video link');
      }catch(error){info.textContent=error.message;return}
      if(musicVideoId!==item.musicVideoId&&scope!=='track'){
        info.textContent='Apply this music video to this track only';return;
      }
      if(scope==='selected'&&!selected.size){info.textContent='Select at least one song';return}
      const targets=scope==='album'?album:scope==='selected'?artist.filter(row=>selected.has(row.id)):[item];
      const ids=new Set(targets.map(row=>row.id)),changes=[];
      if(button)button.disabled=true;
      try{
        await transaction('readwrite',store=>{
          for(const id of ids){
            const request=store.get(id);
            request.onsuccess=()=>{
              if(!request.result)return;
              const next={...request.result,lyricSource:data.get('lyrics'),
               audioSourceId:id===item.id?audio?.id:undefined,audioProvider:audio?MusicSourceModel.provider(audio):undefined,...(id===item.id?{musicVideoId}:{})};
              changes.push(next);store.put(next);
            };
          }
        });
        for(const row of changes){
          const index=items.findIndex(candidate=>candidate.id===row.id);
          if(index>=0)items[index]=row;
        }
        if(ids.has(current?.id))current=items.find(row=>row.id===current.id)||current;
        const changed=current?.id===item.id&&ids.has(item.id)&&MusicSourceModel.chooseAudio(current,items).id!==active.id;
        update();
        q('modal').close();
        if(changed)await selectItem(item.id,true,queueCursor);
      }catch{if(info.isConnected)info.textContent='Could not save source preferences'}
      finally{if(button)button.disabled=false}
    };
    q('music-rights-form')?.addEventListener('submit',async event=>{
      event.preventDefault();
      const form=event.currentTarget,button=form.querySelector('button'),message=q('music-rights-status');
      const data=new FormData(form);
      button.disabled=true;message.textContent='Checking the artist release and copyright record…';
      try{
        const response=await fetch('/api/media/music/rights',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({recording:active.sourceURL,artist:data.get('artist'),database:data.get('database')})});
        const result=await response.json();
        if(!response.ok)throw Error(result.error);
        if(result.status==='verified'){
          const latest=items.find(row=>row.id===active.id);
          if(!latest||latest.sourceURL!==active.sourceURL)throw Error('The audio source changed');
          await saveLibraryItem({...latest,verifiedRights:result});
          if(message.isConnected&&current?.id===item.id){
            activeMusicSource=items.find(row=>row.id===active.id);
            q('player-music-sources').click();
          }
        }else message.textContent='Reuse permission unverified. '+result.reason;
      }catch(error){if(message.isConnected)message.textContent=error.message}
      finally{button.disabled=false}
    });
  };
  const stemPlayer=StemsPlayer.create(media,async()=>{await ensureAudio();return audioEngine});
  q('player-stems').onclick=()=>{
    const item=activeMusicSource;
    if(!musicMedia()||!item?.blob)return;
    modal('Stems','<div id="stems-controls"></div><details class="stem-equalizer"><summary>Equalizer</summary><div id="stem-equalizer-fields"></div></details>');
    stemPlayer.render(item);
    q('stem-equalizer-fields').innerHTML=audioControlsMarkup(true);
    bindAudioControls(false);
  };
  function clearSubtitles(){if(subtitleTrack){subtitleTrack.mode='hidden';while(subtitleTrack.cues?.length)subtitleTrack.removeCue(subtitleTrack.cues[0]);subtitleTrack.mode='disabled'}}
  function showSubtitles(index){clearSubtitles();for(const track of Array.from(media.textTracks||[]))track.mode='disabled';subtitleChoice=index;if(index===null)return;if(typeof index==='string'&&index.startsWith('embedded:')){const track=media.textTracks[Number(index.split(':')[1])];if(track){track.mode='showing';applySubtitleOffset();styleSubtitleCues()}return}const item=current?.subtitles?.[index];if(!item)return;try{subtitleTrack=subtitleTrack||media.addTextTrack('subtitles','Imported subtitles');for(const cue of MediaText.subtitles(item.text)){const offset=(current.subtitleOffset||0)/1000,start=Math.max(0,cue.start+offset),end=cue.end+offset;if(end>start)subtitleTrack.addCue(new VTTCue(start,end,cue.text))};subtitleTrack.mode='showing';styleSubtitleCues()}catch{status('Could not load subtitles.')}}
  q('player-subtitles').onclick=()=>{if(!current||!isVideo(current))return;const id=current.id,embedded=Array.from(media.textTracks||[]).map((track,i)=>({track,i})).filter(({track})=>track!==subtitleTrack&&['subtitles','captions'].includes(track.kind));modal('Subtitles',`<div class="media-track-list"><button class="btn" data-subtitle="off" aria-pressed="${subtitleChoice===null}">Off</button>${embedded.map(({track,i})=>`<button class="btn" data-subtitle="embedded:${i}" aria-pressed="${subtitleChoice==='embedded:'+i}">${esc(track.label||track.language||'Track '+(i+1))}</button>`).join('')}${(current.subtitles||[]).map((track,i)=>`<button class="btn" data-subtitle="${i}" aria-pressed="${subtitleChoice===i}">${esc(track.name)}</button>`).join('')}</div>${current.metadata?.id||current.origin==='addon'?'<button class="text-action" id="provider-subtitles">Add-on subtitles</button>':''}<button class="text-action" id="import-subtitles">${icon('plus')} Import subtitles</button><input type="file" id="subtitle-file" accept=".vtt,.srt,text/vtt" hidden><div id="subtitle-status" role="status"></div>`);document.querySelectorAll('[data-subtitle]').forEach(b=>b.onclick=()=>{const v=b.dataset.subtitle;showSubtitles(v==='off'?null:v.startsWith('embedded:')?v:Number(v));q('modal').close()});q('provider-subtitles')?.addEventListener('click',openProviderSubtitles);q('import-subtitles').onclick=()=>q('subtitle-file').click();q('subtitle-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const text=await file.text();MediaText.subtitles(text);const item=items.find(i=>i.id===id);if(!item)return;(item.subtitles||=[]).push({name:file.name,text});await transaction('readwrite',store=>store.put(item));if(current?.id===id)q('player-subtitles').click()}catch(e){if(q('subtitle-status'))q('subtitle-status').textContent=e.message==='No valid subtitle cues found'?e.message:'Could not save subtitles.'}}};
  q('player-audio-tracks').onclick=()=>{const tracks=media.audioTracks;if(!current||!tracks||tracks.length<2)return;modal('Audio tracks',`<div class="media-track-list">${Array.from(tracks).map((track,i)=>`<button class="btn" data-audio-track="${i}" aria-pressed="${track.enabled}">${esc(track.label||track.language||'Track '+(i+1))}</button>`).join('')}</div>`);document.querySelectorAll('[data-audio-track]').forEach(button=>button.onclick=()=>{const selected=Number(button.dataset.audioTrack);for(let i=0;i<tracks.length;i++)tracks[i].enabled=i===selected;q('modal').close()})};
  media.audioTracks?.addEventListener('addtrack',updateFeatures);media.audioTracks?.addEventListener('removetrack',updateFeatures);
  function numericEntry(title,value,min,max,apply){modal(title,`<form id="player-number-form"><input type="number" id="player-number" aria-label="${esc(title)}" value="${value}" min="${min}" ${max===undefined?'':`max="${max}"`} step="1" required><button class="btn">Apply</button></form>`);const input=q('player-number');input.focus();input.select();q('player-number-form').onsubmit=e=>{e.preventDefault();const number=Number(input.value);if(!Number.isSafeInteger(number)||number<min||(max!==undefined&&number>max)){input.setCustomValidity('Enter a valid whole number');input.reportValidity();return}try{apply(number);q('modal').close()}catch(error){input.setCustomValidity(error.message||'Value unavailable');input.reportValidity()}};input.oninput=()=>input.setCustomValidity('')}
  q('player-zoom-level').oncontextmenu=e=>{e.preventDefault();numericEntry('Zoom (%)',Math.round(timelineZoom*100),100,undefined,number=>{timelineZoom=number/100;windowStart=Math.max(0,media.currentTime-(media.duration||0)/timelineZoom/2);updateTimeline()})};
  q('player-elapsed').tabIndex=0;q('player-elapsed').setAttribute('role','button');q('player-elapsed').setAttribute('aria-label','Set playback position');q('player-elapsed').onclick=()=>{if(Number.isFinite(media.duration))numericEntry('Position (seconds)',Math.floor(media.currentTime),0,Math.floor(media.duration),number=>media.currentTime=number)};q('player-elapsed').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();q('player-elapsed').click()}};
  q('player-seek').oncontextmenu=e=>{e.preventDefault();q('player-elapsed').click()};
  const editVolume=e=>{e.preventDefault();numericEntry('Volume (%)',Math.round(media.volume*100),0,100,number=>{media.volume=number/100;media.muted=false;q('player-volume').value=media.volume;q('player-mute').setAttribute('aria-pressed','false');q('player-mute').setAttribute('aria-label','Mute player')})};q('player-volume').oncontextmenu=editVolume;q('player-mute').oncontextmenu=editVolume;

  function saveQueue(){try{localStorage.setItem('daily-player-queue',JSON.stringify(queue))}catch{status('Could not save queue.')}}
  function adjacentMedia(direction){if(!current)return null;const index=queue.findIndex(e=>e.id===queueCursor);if(index>=0){const entry=queue[index+direction];return entry&&items.some(i=>i.id===entry.mediaId)?{id:entry.mediaId,entryId:entry.id}:null}const item=items[items.findIndex(i=>i.id===current.id)+direction];return item?{id:item.id,entryId:null}:null}
  function stepMedia(direction){const next=adjacentMedia(direction);if(next)selectItem(next.id,true,next.entryId)}
  function saveResume(){if(window.NavRestoring)return;if(!current||loading||!Number.isFinite(media.currentTime))return;resumeState.lastId=current.id;resumeState.positions[current.id]=media.ended?0:media.currentTime;try{localStorage.setItem('daily-player-state',JSON.stringify(resumeState))}catch{}}
  media.textTracks?.addEventListener('addtrack',event=>{if(event.track.kind==='chapters')event.track.mode='hidden'});
  media.addEventListener('loadedmetadata',()=>{if(!current)return;for(const track of Array.from(media.textTracks||[]))if(track.kind==='chapters')track.mode='hidden';const position=Number(resumeState.positions[current.id]);loading=false;if(Number.isFinite(position)&&position>0&&position<media.duration-.25)media.currentTime=position;try{media.playbackRate=speed}catch{}update()});
  media.addEventListener('timeupdate',()=>{if(abRange&&!media.paused&&(media.currentTime<abRange.a||media.currentTime>=abRange.b)){media.currentTime=abRange.a;return}if(Date.now()-lastResumeSave>1000){lastResumeSave=Date.now();saveResume()}});
  media.addEventListener('pause',saveResume);media.addEventListener('seeked',saveResume);window.addEventListener('pagehide',saveResume);
  function chapterCues(){const tracks=Array.from(media.textTracks||[]).filter(t=>t.kind==='chapters');const cues=tracks.flatMap(t=>Array.from(t.cues||[]).map(c=>({start:c.startTime,end:c.endTime,text:c.text})));return cues.length?cues:(current?.chapters||[])}
  function openChapters(){if(!current)return;modal('Chapters',`<div class="media-track-list">${chapterCues().map((cue,i)=>`<button class="btn" data-chapter="${i}">${esc(clock(cue.start))} · ${esc(cue.text)}</button>`).join('')}</div><button class="text-action" id="import-chapters">Import chapter VTT</button><input type="file" id="chapter-file" accept=".vtt,text/vtt" hidden><div id="chapter-status" role="status"></div>`);const id=current.id;document.querySelectorAll('[data-chapter]').forEach(b=>b.onclick=()=>{media.currentTime=chapterCues()[Number(b.dataset.chapter)].start;q('modal').close()});q('import-chapters').onclick=()=>q('chapter-file').click();q('chapter-file').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;const chapters=MediaText.subtitles(await file.text()),item=items.find(i=>i.id===id);if(!item)return;item.chapters=chapters;await transaction('readwrite',store=>store.put(item));if(current?.id===id)openChapters()}catch{if(q('chapter-status'))q('chapter-status').textContent='Could not read chapter VTT.'}}}
  function openQueue(){modal('Queue',`<div id="player-queue-list">${queue.map((entry,i)=>{const item=items.find(item=>item.id===entry.mediaId);return `<div class="player-queue-row"><button data-queue-play="${entry.id}">${esc(item?.title||'Unavailable')}</button><button data-queue-up="${i}" aria-label="Move ${esc(item?.title)} up" ${i===0?'disabled':''}>↑</button><button data-queue-down="${i}" aria-label="Move ${esc(item?.title)} down" ${i===queue.length-1?'disabled':''}>↓</button><button data-queue-remove="${entry.id}" aria-label="Remove ${esc(item?.title)}">×</button></div>`}).join('')}</div>`);document.querySelectorAll('[data-queue-play]').forEach(b=>b.onclick=()=>{const entry=queue.find(e=>e.id===b.dataset.queuePlay);if(entry){q('modal').close();selectItem(entry.mediaId,true,entry.id)}});for(const direction of ['up','down'])document.querySelectorAll('[data-queue-'+direction+']').forEach(b=>b.onclick=()=>{const i=Number(direction==='up'?b.dataset.queueUp:b.dataset.queueDown),j=i+(direction==='up'?-1:1);[queue[i],queue[j]]=[queue[j],queue[i]];saveQueue();update();openQueue()});document.querySelectorAll('[data-queue-remove]').forEach(b=>b.onclick=()=>{queue=queue.filter(e=>e.id!==b.dataset.queueRemove);if(queueCursor===b.dataset.queueRemove)queueCursor=null;saveQueue();update();openQueue()})}
  function openSpeed(){modal('Playback speed',`<div class="speed-presets">${[50,75,100,125,150,200].map(value=>`<button class="btn" data-speed="${value}" aria-pressed="${Math.round(speed*100)===value}">${value}%</button>`).join('')}</div><form id="speed-form"><label class="category-field">Speed (%)<input id="speed-value" type="number" min="1" step="1" value="${Math.round(speed*100)}" required></label><button class="btn">Apply</button><div id="speed-status" role="status"></div></form>`);function apply(value){try{media.playbackRate=value/100;speed=value/100;q('modal').close()}catch{q('speed-status').textContent='This speed is not supported by the browser.'}}document.querySelectorAll('[data-speed]').forEach(b=>b.onclick=()=>apply(Number(b.dataset.speed)));q('speed-form').onsubmit=e=>{e.preventDefault();const value=Number(q('speed-value').value);if(Number.isSafeInteger(value)&&value>0)apply(value)}}
  function openAB(){modal('A–B loop',`<form id="ab-form"><label class="category-field">A (seconds)<input id="ab-start" type="number" min="0" max="${media.duration}" step="0.01" value="${abRange?.a??Math.floor(media.currentTime)}" required></label><label class="category-field">B (seconds)<input id="ab-end" type="number" min="0" max="${media.duration}" step="0.01" value="${abRange?.b??Math.min(media.duration,Math.floor(media.currentTime)+10)}" required></label><div class="media-feature-actions"><button type="button" class="text-action" id="ab-clear">Off</button><button class="btn">Loop section</button></div><div id="ab-status" role="status"></div></form>`);q('ab-clear').onclick=()=>{abRange=null;q('modal').close()};q('ab-form').onsubmit=e=>{e.preventDefault();const a=Number(q('ab-start').value),b=Number(q('ab-end').value);if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<=a||b>media.duration){q('ab-status').textContent='B must be after A and within the media duration.';return}abRange={a,b};media.currentTime=a;q('modal').close()}}
  function openOffset(type){const id=current.id,key=type==='lyrics'?'lyricsOffset':'subtitleOffset';numericEntry((type==='lyrics'?'Lyrics':'Subtitles')+' offset (ms)',current[key]||0,-Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER,value=>{const item=items.find(i=>i.id===id);if(!item)return;item[key]=value;if(type==='subtitles')applySubtitleOffset();else drawLyrics();transaction('readwrite',store=>store.put(item)).catch(()=>status('Could not save timing offset.'))})}
  let embeddedOffset=new WeakMap();
  function applySubtitleOffset(){if(typeof subtitleChoice==='string'&&subtitleChoice.startsWith('embedded:')){const track=media.textTracks[Number(subtitleChoice.split(':')[1])],offset=(current?.subtitleOffset||0)/1000;for(const cue of Array.from(track?.cues||[])){if(!embeddedOffset.has(cue))embeddedOffset.set(cue,{start:cue.startTime,end:cue.endTime});const original=embeddedOffset.get(cue);cue.endTime=Math.max(.001,original.end+offset);cue.startTime=Math.max(0,Math.min(cue.endTime-.001,original.start+offset))}}else if(subtitleChoice!==null)showSubtitles(subtitleChoice)}
  q('player-options').onclick=()=>{const hasDuration=!!current&&Number.isFinite(media.duration);modal('Player',`<div class="player-options-list"><button id="option-view-song" ${MusicSourceModel.music(current)?'':'hidden'}>View song</button><button id="option-speed" ${current?'':'disabled'}>Playback speed <span>${Math.round(speed*100)}%</span></button><button id="option-ab" ${hasDuration?'':'disabled'}>A–B loop <span>${abRange?clock(abRange.a)+' – '+clock(abRange.b):'Off'}</span></button><button id="option-queue">Queue <span>${queue.length}</span></button><button id="option-chapters" ${current?'':'disabled'}>Chapters <span>${chapterCues().length}</span></button><button id="option-lyrics-offset" ${musicMedia()&&MusicSourceModel.lyrics(current)?'':'disabled'}>Lyrics offset <span>${current?.lyricsOffset||0} ms</span></button><button id="option-subtitle-offset" ${current&&isVideo(current)?'':'disabled'}>Subtitle offset <span>${current?.subtitleOffset||0} ms</span></button><button id="option-pip" ${current&&isVideo(current)&&document.pictureInPictureEnabled&&media.requestPictureInPicture?'':'disabled'}>Picture-in-picture</button><button id="option-subtitle-style" ${current&&isVideo(current)?'':'disabled'}>Subtitle appearance</button><button id="option-audio-controls" ${current&&(window.AudioContext||window.webkitAudioContext)?'':'disabled'}>Audio controls</button><button id="option-media-details" ${current?'':'disabled'}>Media details</button><button id="option-shortcuts">Keyboard shortcuts</button></div>`);q('option-view-song').onclick=()=>library.details(current);q('option-speed').onclick=openSpeed;q('option-ab').onclick=openAB;q('option-queue').onclick=openQueue;q('option-chapters').onclick=openChapters;q('option-lyrics-offset').onclick=()=>openOffset('lyrics');q('option-subtitle-offset').onclick=()=>openOffset('subtitles');q('option-pip').onclick=async()=>{q('modal').close();try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await media.requestPictureInPicture()}catch{status('Picture-in-picture unavailable.')}};q('option-subtitle-style').onclick=openSubtitleAppearance;q('option-audio-controls').onclick=openAudioControls;q('option-media-details').onclick=openMediaDetails;q('option-shortcuts').onclick=()=>modal('Keyboard shortcuts',`<dl class="player-shortcuts"><dt>Space / K</dt><dd>Play / pause</dd><dt>← / →</dt><dd>Seek 5 seconds</dd><dt>↑ / ↓</dt><dd>Volume ±5%</dd><dt>M</dt><dd>Mute</dd><dt>F</dt><dd>Fullscreen video</dd></dl>`)};
  document.addEventListener('keydown',e=>{if(!current||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]')||e.target.closest('input,textarea,select,button,[contenteditable="true"],[role="tab"]'))return;const key=e.key.toLowerCase();if([' ','k','arrowleft','arrowright','arrowup','arrowdown','m','f'].includes(key)){e.preventDefault();if(key===' '||key==='k')q('player-toggle').click();if(key==='arrowleft'||key==='arrowright')media.currentTime=Math.max(0,Math.min(media.duration,media.currentTime+(key==='arrowright'?5:-5)));if(key==='arrowup'||key==='arrowdown'){media.volume=Math.max(0,Math.min(1,media.volume+(key==='arrowup'?.05:-.05)));q('player-volume').value=media.volume}if(key==='m')q('player-mute').click();if(key==='f'&&isVideo(current)){stage.hidden=false;q('player-fullscreen').click()}}});

  const appearanceDefaults={size:22,font:'sans',color:'#ffffff',background:'#000000',opacity:75,position:90};let appearance={...appearanceDefaults},audioSettings=MediaAudio.settings(),audioEngine=null;
  const subtitleFonts={sans:'Arial, sans-serif',serif:'Georgia, serif',mono:'monospace'};
  try{const saved=JSON.parse(localStorage.getItem('daily-subtitle-style')||'null');if(saved)appearance=validateAppearance(saved);audioSettings=MediaAudio.settings(JSON.parse(localStorage.getItem('daily-audio-settings')||'{}'))}catch{}
  const cueStyle=document.createElement('style');cueStyle.id='player-subtitle-style';document.head.append(cueStyle);
  function validateAppearance(value){const result={...appearanceDefaults,...value};for(const [key,min,max]of [['size',1,256],['opacity',0,100],['position',0,100]])if(!Number.isInteger(Number(result[key]))||Number(result[key])<min||Number(result[key])>max)throw Error('Enter a value within the displayed range');else result[key]=Number(result[key]);if(!subtitleFonts[result.font]||!/^#[a-f0-9]{6}$/i.test(result.color)||!/^#[a-f0-9]{6}$/i.test(result.background))throw Error('Choose a font and valid colors');return result}
  function backgroundColor(){const hex=appearance.background;return `rgba(${parseInt(hex.slice(1,3),16)},${parseInt(hex.slice(3,5),16)},${parseInt(hex.slice(5,7),16)},${appearance.opacity/100})`}
  function styleSubtitleCues(){if(!cueStyle)return;cueStyle.textContent=`#library-media::cue{font-size:${appearance.size}px;font-family:${subtitleFonts[appearance.font]};color:${appearance.color};background-color:${backgroundColor()}}`;for(const track of Array.from(media.textTracks||[])){if(!['subtitles','captions'].includes(track.kind)||track.mode==='disabled')continue;for(const cue of Array.from(track.cues||[])){cue.snapToLines=false;cue.line=appearance.position;cue.lineAlign='center'}}}
  styleSubtitleCues();media.textTracks?.addEventListener('change',styleSubtitleCues);
  function openSubtitleAppearance(){modal('Subtitle appearance',`<form id="subtitle-appearance-form"><label class="category-field">Size (px)<input type="number" id="subtitle-size" min="1" max="256" step="1" value="${appearance.size}" required></label><label class="category-field">Font<select id="subtitle-font">${[['sans','Sans serif'],['serif','Serif'],['mono','Monospace']].map(([id,name])=>`<option value="${id}" ${appearance.font===id?'selected':''}>${name}</option>`).join('')}</select></label><div class="media-settings-columns"><label class="category-field">Text color<input type="color" id="subtitle-color" value="${appearance.color}"></label><label class="category-field">Background<input type="color" id="subtitle-background" value="${appearance.background}"></label></div><label class="category-field">Background opacity (%)<input type="number" id="subtitle-opacity" min="0" max="100" value="${appearance.opacity}" required></label><label class="category-field">Vertical position (%)<input type="number" id="subtitle-position" min="0" max="100" value="${appearance.position}" required></label><div id="subtitle-appearance-preview">Subtitle preview</div><div class="media-feature-actions"><button type="button" class="text-action" id="subtitle-style-reset">Reset</button><button class="btn">Apply</button></div><div id="subtitle-style-status" role="status"></div></form>`);const read=()=>validateAppearance({size:Number(q('subtitle-size').value),font:q('subtitle-font').value,color:q('subtitle-color').value,background:q('subtitle-background').value,opacity:Number(q('subtitle-opacity').value),position:Number(q('subtitle-position').value)});const preview=()=>{try{const value=read(),hex=value.background;q('subtitle-appearance-preview').style.cssText=`font-size:${value.size}px;font-family:${subtitleFonts[value.font]};color:${value.color};background-color:rgba(${parseInt(hex.slice(1,3),16)},${parseInt(hex.slice(3,5),16)},${parseInt(hex.slice(5,7),16)},${value.opacity/100})`}catch{}};q('subtitle-appearance-form').oninput=preview;preview();q('subtitle-appearance-form').onsubmit=e=>{e.preventDefault();try{appearance=read();localStorage.setItem('daily-subtitle-style',JSON.stringify(appearance));styleSubtitleCues();q('modal').close()}catch(error){q('subtitle-style-status').textContent=error.message}};q('subtitle-style-reset').onclick=()=>{appearance={...appearanceDefaults};localStorage.removeItem('daily-subtitle-style');styleSubtitleCues();openSubtitleAppearance()}}
  async function ensureAudio(){if(!audioEngine)audioEngine=MediaAudio.create(media);audioEngine.configure(audioSettings);await audioEngine.resume()}
  media.addEventListener('play',()=>{if(audioEngine||Object.values(audioSettings).some(value=>!!value))ensureAudio().catch(()=>status('Could not activate audio controls.'))});
  function audioControlsMarkup(visual=false){
   return `<form id="audio-controls-form"><div class="media-settings-columns ${visual?'stem-equalizer-bands':''}">${[['bass','Bass'],['mid','Mid'],['treble','Treble']].map(([id,label])=>`<label class="category-field">${label}<input id="audio-${id}" type="${visual?'range':'number'}" min="-24" max="24" step="1" value="${audioSettings[id]}" aria-label="${label} equalizer" required><output for="audio-${id}">${audioSettings[id]} dB</output></label>`).join('')}</div>
    <label class="category-field">Balance<input id="audio-balance" type="number" min="-100" max="100" step="1" value="${audioSettings.balance}" required></label>
    <label class="setting-row"><span>Volume leveling</span><input id="audio-leveling" type="checkbox" ${audioSettings.leveling?'checked':''}></label>
    <div class="media-feature-actions"><button type="button" class="text-action" id="audio-reset">Reset</button><button class="btn" id="audio-apply">Apply</button></div>
    <div id="audio-controls-status" role="status"></div></form>`;
  }
  function bindAudioControls(closeOnApply){
   const form=q('audio-controls-form'),button=q('audio-apply'),message=q('audio-controls-status');
   const bands=['bass','mid','treble'];
   function outputs(){
    for(const id of bands)form.querySelector('output[for="audio-'+id+'"]').textContent=form.querySelector('#audio-'+id).value+' dB';
   }
   function read(){return MediaAudio.settings({
    bass:q('audio-bass').value,mid:q('audio-mid').value,treble:q('audio-treble').value,balance:q('audio-balance').value,leveling:q('audio-leveling').checked
   })}
   form.oninput=outputs;
   form.onsubmit=async event=>{
    event.preventDefault();const previous=audioSettings;button.disabled=true;
    try{
     audioSettings=read();await ensureAudio();
     localStorage.setItem('daily-audio-settings',JSON.stringify(audioSettings));
     if(closeOnApply)q('modal').close();
     else message.textContent='Equalizer saved';
    }catch(error){audioSettings=previous;audioEngine?.configure(previous);if(message.isConnected)message.textContent=error.message}
    finally{button.disabled=false}
   };
   q('audio-reset').onclick=()=>{
    audioSettings=MediaAudio.settings();audioEngine?.configure(audioSettings);
    localStorage.removeItem('daily-audio-settings');
    for(const id of [...bands,'balance'])q('audio-'+id).value=audioSettings[id];
    q('audio-leveling').checked=false;outputs();
   };
  }
  function openAudioControls(){modal('Audio controls',audioControlsMarkup());bindAudioControls(true)}
  async function openMediaDetails(){if(!current)return;const item=current,request=selection,bytes=item.blob?.size,duration=media.duration;modal('Media details',`<dl class="media-details" id="media-details"><dt>File</dt><dd>${esc(item.filename)}</dd><dt>Type</dt><dd>${esc(item.mime)}</dd><dt>Size</dt><dd>${bytes===undefined?'Remote source':bytes.toLocaleString()+' bytes'}</dd><dt>Duration</dt><dd>${Number.isFinite(duration)?esc(clock(duration)):'Unavailable'}</dd>${media.videoWidth?`<dt>Resolution</dt><dd>${media.videoWidth} × ${media.videoHeight}</dd>`:''}<dt>Average file bitrate</dt><dd>${bytes!==undefined&&Number.isFinite(duration)&&duration>0?Math.round(bytes*8/duration/1000).toLocaleString()+' kbps':'Unavailable'}</dd><dt>Codec</dt><dd id="media-codec">Reading…</dd><dt>Audio tracks</dt><dd>${media.audioTracks?media.audioTracks.length:'Not exposed by browser'}</dd><dt>Subtitle tracks</dt><dd>${(item.subtitles||[]).length+Array.from(media.textTracks||[]).filter(t=>t!==subtitleTrack&&['subtitles','captions'].includes(t.kind)).length}</dd><dt>Chapters</dt><dd>${chapterCues().length}</dd></dl>`);try{const result=item.blob?await MediaInspect.inspect(item.blob):{codecs:[]};if(request!==selection||!q('media-codec'))return;q('media-codec').textContent=result.codecs.length?result.codecs.join(', '):'Unavailable';const list=q('media-details');for(const [key,label,unit]of [['sampleRate','Sample rate',' Hz'],['channels','Channels',''],['bitDepth','Bit depth',' bits']])if(result[key]){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=result[key].toLocaleString()+unit;list.append(dt,dd)}}catch{if(q('media-codec'))q('media-codec').textContent='Unavailable'}}

  async function saveLibraryItem(item){await transaction('readwrite',store=>store.put(item));const index=items.findIndex(i=>i.id===item.id);if(index>=0)items[index]=item;else items.push(item);if(current?.id===item.id)current=item;update();return item}
  async function removeLibraryItem(id){await transaction('readwrite',store=>store.delete(id));items=items.filter(item=>item.id!==id);queue=queue.filter(entry=>entry.mediaId!==id);saveQueue();delete resumeState.positions[id];if(resumeState.lastId===id)delete resumeState.lastId;if(current?.id===id){++selection;releaseEngine();media.pause();media.removeAttribute('src');media.load();current=null;if(url?.startsWith('blob:'))URL.revokeObjectURL(url);url=null;stage.hidden=true;clearSubtitles();update()}}
  const library=MediaLibraryUI.create({openSources:()=>go('Sources'),getItems:()=>items,focusLibrary:()=>{stage.hidden=true},openSavedPage:()=>{savedViewType='media';go('Saved')},saveItem:saveLibraryItem,removeItem:removeLibraryItem,play:selectItem,queue:id=>{queue.push({id:crypto.randomUUID(),mediaId:id});saveQueue();update()},getProgress:item=>resumeState.positions[item.id]||Math.max(0,...items.filter(i=>i.parentId===item.id).map(i=>resumeState.positions[i.id]||0)),chooseFiles:(type,collectionName='')=>{importKind=type;importCollection=collectionName;q('library-file-input').click()},playEpisode:async(parent,episode)=>{const item=await library.episodeItem(parent,episode);selectItem(item.id)}});
  async function openProviderSubtitles(){if(!current)return;const item=current;modal('Add-on subtitles','<div id="provider-subtitle-status" role="status">Loading…</div><div id="provider-subtitle-list"></div>');const target=q('provider-subtitle-list'),label=q('provider-subtitle-status');try{const tracks=await library.providerSubtitles(item,activeProviderStream);if(!target.isConnected)return;label.textContent=tracks.length?'':'No subtitles available';target.innerHTML=tracks.map((track,i)=>`<button class="btn" data-provider-subtitle="${i}">${esc(track.name)}</button>`).join('');target.querySelectorAll('[data-provider-subtitle]').forEach(button=>button.onclick=async()=>{try{const track=tracks[Number(button.dataset.providerSubtitle)],result=await library.request('subtitle',{key:track.addonKey,url:track.url});MediaText.subtitles(result.text);(item.subtitles||=[]).push({name:track.name,text:result.text});await saveLibraryItem(item);if(current?.id===item.id){showSubtitles(item.subtitles.length-1);q('modal').close()}}catch(error){label.textContent=error.message}})}catch(error){if(label.isConnected)label.textContent=error.message}}
  window.playPublicSourceMedia=async(item,source)=>{const id=String(item.id).startsWith('source-media:')?String(item.id):'source-media:'+item.id,existing=items.find(media=>media.id===id);const record={...existing,id,title:item.title,filename:item.title,artist:source.name,sourceOwnerId:source.id,sourceMediaPage:item.mediaPage||null,sourceTrackId:item.media.id||null,sourceURL:item.media.url,mime:item.media.type||'audio/mpeg',kind:item.media.type?.startsWith('video/')?'movie':'music',origin:'source-direct',saved:existing?.saved||false,discoverOnly:true,collections:existing?.collections||[],added:existing?.added||Date.now()};await saveLibraryItem(record);await selectItem(id,true)};
  window.isPublicSourceItemSaved=item=>items.some(record=>record.saved&&(record.id===SourceItemModel.key(item)||record.externalUrl===item.url));
  window.savePublicSourceItem=async(item,source)=>{await window.mediaLibraryReady;const key=SourceItemModel.key(item),existing=items.find(record=>record.id===key||record.externalUrl===item.url);const record=SourceItemModel.record(item,source,existing);await saveLibraryItem(record);library.refresh();return record};
  window.saveSourcePost=async(variants,source,selected=true)=>{await window.mediaLibraryReady;const first=variants.find(p=>p.media?.url||p.mediaPage)||variants[0],ids=new Set(variants.map(p=>p.id)),existing=items.find(record=>record.id===SourceItemModel.key(first)||record.sourcePostIds?.some(id=>ids.has(id))||variants.some(p=>p.url===record.externalUrl));if(!selected){if(existing)await saveLibraryItem({...existing,saved:false});library.refresh();return}const record=SourceItemModel.record(first,source,existing,variants);await saveLibraryItem(record);library.refresh();return record};
  window.migrateSavedSourcePosts=async()=>{await window.mediaLibraryReady;for(const source of sources){const selected=posts.filter(post=>post.live&&post.source===source.id&&saved.includes(post.id));for(const group of SourceModel.stacks(selected,source.stackOverrides))if(!items.some(record=>record.saved&&record.sourcePostIds?.some(id=>group.variants.some(post=>post.id===id))))await window.saveSourcePost(group.variants,source)}};
  window.openSavedMedia=()=>{savedViewType='media';go('Saved')};
  window.refreshSavedMedia=()=>{if(q('saved-media-view'))library.open()};document.addEventListener('media-saved',window.refreshSavedMedia);
  window.refreshMediaSearch=()=>{const root=q('media-search-results');if(root&&root.dataset.query)library.showSearchResults(root,root.dataset.query,q('media-search-type')?.value||'all')};
  document.addEventListener('media-search',window.refreshMediaSearch);
})();
