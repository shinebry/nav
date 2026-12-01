(() => {
 const labels={vocals:'Vocals',drums:'Drums',bass:'Bass',other:'Other instruments'};
 function create(media,getAudio){
  let job,mixer,enabled=false,started;
  function stopNodes(){
   if(!mixer)return;
   for(const stem of mixer.stems){
    if(stem.node){try{stem.node.stop()}catch{}stem.node.disconnect();stem.node=null}
   }
   started=null;
  }
  function levels(){
   if(!mixer)return;
   const volume=media.muted?0:media.volume;
   for(const stem of mixer.stems)stem.gain.gain.setTargetAtTime(stem.mute?0:stem.value*volume,mixer.audio.context.currentTime,.015);
  }
  function sync(){
   if(!mixer||!enabled)return;
   stopNodes();
   if(media.paused||media.seeking||media.ended||media.readyState<2)return;
   const {context}=mixer.audio,when=context.currentTime+.025,position=media.currentTime+.025*media.playbackRate;
   for(const stem of mixer.stems){
    if(position>=stem.buffer.duration)continue;
    const node=context.createBufferSource();
    node.buffer=stem.buffer;
    node.playbackRate.value=media.playbackRate;
    node.connect(stem.gain);
    node.start(when,position);
    stem.node=node;
   }
   started={when,position,rate:media.playbackRate};
  }
  function toggle(value){
   if(!mixer)return;
   enabled=value;
   if(!value)stopNodes();
   mixer.audio.setMixed(value);
   if(value){levels();sync()}
  }
  for(const event of ['playing','seeked','ratechange'])media.addEventListener(event,sync);
  for(const event of ['pause','seeking','waiting','ended'])media.addEventListener(event,stopNodes);
  media.addEventListener('volumechange',levels);
  media.addEventListener('timeupdate',()=>{
   if(!started||!enabled||media.paused)return;
   const estimate=started.position+(mixer.audio.context.currentTime-started.when)*started.rate;
   if(Math.abs(estimate-media.currentTime)>.12)sync();
  });
  function release(){
   if(job){job.controller.abort();if(job.id)fetch('/api/media/stems/'+job.id,{method:'DELETE',keepalive:true}).catch(()=>{});job=null}
   if(mixer){
    toggle(false);
    for(const stem of mixer.stems){stem.gain.disconnect();stem.analyser.disconnect()}
    mixer=null;
   }
  }
  async function json(response){
   const value=await response.json();
   if(!response.ok)throw Error(value.error||'Stems could not be loaded');
   return value;
  }
  async function prepare(item){
   const task={controller:new AbortController(),track:item.id};
   job=task;
   const signal=task.controller.signal;
   const draw=()=>{if(document.getElementById('stems-controls'))render(item)};
   draw();
   try{
    const audio=await getAudio();
    const ext=/\.([a-z0-9]+)$/i.exec(item.filename||'')?.[1]||'';
    const begin=await json(await fetch('/api/media/stems',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Audio-Extension':ext},body:item.blob,signal}));
    task.id=begin.id;
    while(!signal.aborted){
     const result=await json(await fetch('/api/media/stems/'+task.id,{cache:'no-store',signal}));
     if(result.state==='error')throw Error(result.error||'Separation failed');
     if(result.state==='ready'){
      const stems=[];
      for(const name of result.stems){
       const response=await fetch('/api/media/stems/'+task.id+'/'+name,{signal});
       if(!response.ok)throw Error('Could not load '+labels[name]);
       const buffer=await audio.context.decodeAudioData(await response.arrayBuffer());
       const gain=audio.context.createGain(),analyser=audio.context.createAnalyser();
       analyser.fftSize=256;
       gain.connect(analyser);
       stems.push({name,buffer,gain,analyser,samples:new Float32Array(256),value:1,mute:false,node:null});
      }
      if(job!==task||signal.aborted)return;
      for(const stem of stems)stem.analyser.connect(audio.mix);
      mixer={audio,stems,track:item.id};
      toggle(true);
      job=null;
      draw();
      return;
     }
     await new Promise(resolve=>setTimeout(resolve,1000));
    }
   }catch(error){
    if(job===task){job=null;draw();const status=document.getElementById('stems-status');if(status)status.textContent=error.message}
   }finally{
    if(task.id)fetch('/api/media/stems/'+task.id,{method:'DELETE'}).catch(()=>{});
   }
  }
  function render(item){
   const root=document.getElementById('stems-controls');
   if(!root)return;
   root.innerHTML='<div id="stems-status" role="status"></div>';
   const status=root.firstElementChild;
   const button=(text,action)=>{
    const control=document.createElement('button');
    control.className='btn';control.textContent=text;control.onclick=action;root.append(control);
    return control;
   };
   if(job?.track===item.id){status.textContent='Separating the track…';button('Cancel',()=>{release();render(item)});return}
   if(mixer?.track!==item.id){button('Separate track',()=>prepare(item));return}
   const mixed=button(enabled?'Use original audio':'Use stems',async()=>{
    try{await mixer.audio.resume();toggle(!enabled);render(item)}
    catch{status.textContent='Could not switch the audio mix'}
   });
   mixed.setAttribute('aria-pressed',String(enabled));
   for(const stem of mixer.stems){
    const row=document.createElement('div');
    row.className='stem-mixer-row';
    const meter=document.createElement('meter');meter.min=0;meter.max=1;meter.value=0;meter.setAttribute('aria-label',labels[stem.name]+' signal level');
    const label=document.createElement('label'),slider=document.createElement('input'),value=document.createElement('output'),mute=document.createElement('button');
    label.textContent=labels[stem.name];
    slider.type='range';slider.min='0';slider.max='200';slider.value=String(stem.value*100);
    slider.setAttribute('aria-label',labels[stem.name]+' volume');
    value.textContent=slider.value+'%';
    slider.oninput=()=>{stem.value=Number(slider.value)/100;value.textContent=slider.value+'%';levels()};
    mute.className='text-action';
    const update=()=>{mute.textContent=stem.mute?'Unmute':'Mute';mute.setAttribute('aria-pressed',String(stem.mute));mute.setAttribute('aria-label',(stem.mute?'Unmute ':'Mute ')+labels[stem.name])};
    mute.onclick=()=>{stem.mute=!stem.mute;update();levels()};
    update();
    label.append(slider,meter);row.append(label,value,mute);root.append(row);
    function signal(){
     if(!meter.isConnected||!mixer)return;
     stem.analyser.getFloatTimeDomainData(stem.samples);
     const rms=Math.sqrt(stem.samples.reduce((sum,sample)=>sum+sample*sample,0)/stem.samples.length);
     meter.value=enabled&&!media.paused&&!stem.mute?Math.min(1,Math.sqrt(rms)*2):0;
     requestAnimationFrame(signal);
    }
    requestAnimationFrame(signal);
   }
  }
  return {render,release};
 }
 window.StemsPlayer={create};
})();
