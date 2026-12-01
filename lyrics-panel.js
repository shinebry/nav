(() => {
  const key='nav-lyrics-display';
  let prefs={visible:true,timestamps:false,pip:true};
  try{prefs={...prefs,...JSON.parse(localStorage.getItem(key))}}catch{}
  const save=()=>{try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}};
  const languages=[['en','English'],['es','Spanish'],['fr','French'],['de','German'],['pt','Portuguese'],
    ['it','Italian'],['ja','Japanese'],['ko','Korean'],['zh','Chinese'],['ar','Arabic'],['ru','Russian']];
  const clock=time=>Math.floor(time/60)+':'+String(Math.floor(time%60)).padStart(2,'0');
  const template='<span class="nav-lyrics-time"></span><span class="nav-lyrics-text"><span dir="auto"></span><b dir="auto" aria-hidden="true"></b></span>';

  function create(dock,media,openLyrics){
    const panel=document.createElement('div');
    panel.className='nav-dock-lyrics';
    panel.hidden=true;
    panel.innerHTML='<div class="nav-compact-line">'+template+'</div><div class="nav-expanded-lyric-tools" hidden><button class="nav-manage-lyrics" type="button">Select or manage lines</button><button class="nav-open-translation" type="button" aria-expanded="false">Translate</button></div><div class="nav-dock-language" hidden></div><div class="nav-expanded-lines" hidden></div>';
    dock.prepend(panel);
    const compact=panel.querySelector('.nav-compact-line'),list=panel.querySelector('.nav-expanded-lines');
    const tools=panel.querySelector('.nav-expanded-lyric-tools'),manage=panel.querySelector('.nav-manage-lyrics');
    const languageBox=panel.querySelector('.nav-dock-language'),translateButton=panel.querySelector('.nav-open-translation');
    manage.onclick=openLyrics;
    translateButton.onclick=()=>{languageBox.hidden=!languageBox.hidden;translateButton.setAttribute('aria-expanded',String(!languageBox.hidden))};
    const show=dock.querySelector('#player-lyrics'),expand=dock.querySelector('#player-expand-lyrics');
    const stamps=dock.querySelector('#player-lyric-timestamps'),pipButton=dock.querySelector('#player-music-pip');
    let current,expanded=false,pip,parsed,translation,lastId,lastLyrics,listKey='',settingsToggle;
    let frame=0,revision=0,shownIndex=-2;
    const reduce=matchMedia('(prefers-reduced-motion: reduce)');
    function paint(row,line,index,progress,key){
      const text=translation?.lines[index]??line.text,base=row.querySelector('.nav-lyrics-text > span');
      const fill=row.querySelector('b'),time=row.querySelector('.nav-lyrics-time');
      if(row.dataset.line!==key||base.textContent!==text){
        if(row.dataset.line&&row.dataset.line!==key&&!reduce.matches)
          row.animate([{transform:'translateY(6px)',opacity:.75},{transform:'translateY(0)',opacity:1}],{duration:220,easing:'ease-out'});
        row.dataset.line=key;
        base.textContent=fill.textContent=text;
        time.textContent=clock(line.time);
      }
      time.hidden=!prefs.timestamps;
      row.style.setProperty('--lyric-fill',Math.max(0,Math.min(100,progress*100))+'%');
    }
    function render(){
      const lines=parsed?.lines||[];
      const timed=parsed?.timed;
      const offset=(current?.lyricsOffset||0)/1000;
      const position=media.currentTime-offset;
      const active=timed?lines.findLastIndex(line=>line.time<=position):-1;
      const line=lines[active];
      const duration=(lines[active+1]?.time||media.duration-offset)-line?.time;
      const progress=duration>0?(position-line.time)/duration:0;
      const showCompact=prefs.visible&&!!line?.text;
      panel.hidden=!current||!(expanded||showCompact);
      compact.hidden=expanded||!showCompact;
      list.hidden=tools.hidden=!expanded;
      if(!expanded&&!languageBox.hidden){languageBox.hidden=true;translateButton.setAttribute('aria-expanded','false')}
      if(showCompact)paint(compact,line,active,progress,current.id+':'+active);
      show.setAttribute('aria-pressed',String(prefs.visible));
      stamps.setAttribute('aria-pressed',String(prefs.timestamps));
      expand.setAttribute('aria-expanded',String(expanded));
      expand.setAttribute('aria-label',expanded?'Collapse lyrics':'Expand lyrics');
      expand.title=expanded?'Collapse lyrics':'Expand lyrics';
      if(expanded){
        const key=revision+':'+prefs.timestamps;
        if(listKey!==key){
          listKey=key;
          list.replaceChildren();shownIndex=-2;
          lines.forEach((entry,index)=>{
            if(!entry.text.trim())return;
            const row=document.createElement('p');
            const text=translation?.lines[index]??entry.text;
            row.dataset.line=String(index);
            row.textContent=(timed&&prefs.timestamps?clock(entry.time)+'  ':'')+text;
            list.append(row);
          });
          manage.textContent=lines.some(entry=>entry.text.trim())?'Select or manage lines':'Find or import lyrics';
          translateButton.hidden=!lines.some(entry=>entry.text.trim());
        }
        if(shownIndex!==active){
          list.querySelector('.active')?.classList.remove('active');
          list.querySelector('[data-line="'+active+'"]')?.classList.add('active');
          shownIndex=active;
        }
      }
      if(pip&&!pip.window.closed){
        pip.title.textContent=current?.title||'Music';
        pip.toggle.setAttribute('aria-pressed',String(prefs.pip));
        pip.play.textContent=media.paused?'Play':'Pause';
        pip.line.hidden=!prefs.pip||!line?.text;
        if(!pip.line.hidden)paint(pip.line,line,active,progress,current.id+':'+active);
      }
    }
    function tick(){
      frame=0;
      render();
      if(!media.paused&&(prefs.visible||pip))frame=requestAnimationFrame(tick);
    }
    function setTrack(item){
      const selected=MusicSourceModel.lyrics(item);
      if(lastId!==item?.id||lastLyrics!==selected){
        if(lastId!==item?.id)expanded=false;
        lastId=item?.id;lastLyrics=selected;
        parsed=MediaText.lyrics(lastLyrics||'');
        translation=null;revision++;
        listKey='';
      }
      current=item;
      if(!item&&pip){pip.window.close();pip=null}
      render();
      if(!frame&&!media.paused&&(prefs.visible||pip))frame=requestAnimationFrame(tick);
    }
    function setVisible(value){
      prefs.visible=value;
      if(!value)expanded=false;
      if(settingsToggle)settingsToggle.checked=value;
      save();render();
    }
    show.onclick=()=>setVisible(!prefs.visible);
    expand.onclick=()=>{if(current){expanded=!expanded;render()}};
    stamps.onclick=()=>{prefs.timestamps=!prefs.timestamps;save();render()};

    function translationControls(doc,target){
      const row=doc.createElement('div');
      row.className='nav-lyric-language';
      const from=doc.createElement('select'),to=doc.createElement('select'),message=doc.createElement('div');
      from.setAttribute('aria-label','Original language');
      to.setAttribute('aria-label','Translation language');
      for(const [value,label]of languages){
        for(const select of [from,to]){
          const option=doc.createElement('option');
          option.value=value;option.textContent=label;select.append(option);
        }
      }
      to.value='es';
      const button=doc.createElement('button'),original=doc.createElement('button');
      button.textContent='Translate';original.textContent='Original';
      message.setAttribute('role','status');
      row.append(from,to,button,original,message);
      target.append(row);
      original.onclick=()=>{translation=null;revision++;message.textContent='';render()};
      button.onclick=async()=>{
        const identity=lastId,lyrics=lastLyrics,source=parsed?.lines;
        if(!source?.some(line=>line.text.trim())){message.textContent='No lyrics to translate';return}
        if(from.value===to.value){message.textContent='Choose a different language';return}
        const api=doc.defaultView?.Translator||globalThis.Translator;
        if(!api){message.textContent='Translation is unavailable in this browser';return}
        button.disabled=true;message.textContent='Translating…';
        let translator;
        try{
          const language=to.value;
          translator=await api.create({sourceLanguage:from.value,targetLanguage:language});
          const lines=[];
          for(const line of source)lines.push(line.text.trim()?await translator.translate(line.text):'');
          if(lastId===identity&&lastLyrics===lyrics){translation={language,lines};revision++;render();message.textContent=''}
        }catch{message.textContent='Translation could not be loaded'}
        finally{translator?.destroy();button.disabled=false}
      };
    }
    translationControls(document,languageBox);
    pipButton.onclick=async()=>{
      if(!current||!window.documentPictureInPicture)return;
      try{
        const win=await window.documentPictureInPicture.requestWindow({width:390,height:240});
        const doc=win.document;
        doc.body.innerHTML='<style>body{margin:0;background:#171819;color:#eee;font:14px system-ui;padding:14px}button,select{font:inherit;background:#292b2e;color:inherit;border:1px solid #45474b;border-radius:5px;padding:6px}button[aria-pressed=true]{color:#c4d8bb}.tools,.nav-lyric-language{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.nav-pip-line{padding:10px 0;color:#aaa}.nav-lyrics-time{margin-right:8px}.nav-lyrics-text{position:relative}.nav-lyrics-text b{position:absolute;inset:0;color:#eee;font-weight:inherit;clip-path:inset(0 calc(100% - var(--lyric-fill,0%)) 0 0)}</style><strong id="track"></strong><div id="words" class="nav-pip-line"></div><div class="tools"><button id="play">Play</button><button id="toggle" aria-label="Toggle lyrics">≡</button><button id="translate" aria-expanded="false">Translate</button></div><div id="languages" hidden></div>';
        const line=doc.getElementById('words'),play=doc.getElementById('play'),toggle=doc.getElementById('toggle');
        line.innerHTML=template;
        pip={window:win,line,play,toggle,title:doc.getElementById('track')};
        play.onclick=()=>{if(media.paused)media.play().catch(()=>{});else media.pause()};
        toggle.onclick=()=>{prefs.pip=!prefs.pip;save();render()};
        const languageBox=doc.getElementById('languages'),translate=doc.getElementById('translate');
        translationControls(doc,languageBox);
        translate.onclick=()=>{languageBox.hidden=!languageBox.hidden;translate.setAttribute('aria-expanded',String(!languageBox.hidden))};
        win.addEventListener('pagehide',()=>{if(pip?.window===win)pip=null},{once:true});
        render();
      }catch{pipButton.title='Picture-in-Picture could not open'}
    };
    function bindSettings(){
      settingsToggle=document.getElementById('show-synced-lyrics');
      if(settingsToggle){settingsToggle.checked=prefs.visible;settingsToggle.onchange=()=>setVisible(settingsToggle.checked)}
    }
    return {setTrack,bindSettings};
  }
  window.LyricsPanel={create};
})();
