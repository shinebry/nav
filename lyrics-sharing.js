(() => {
  function saveImage(title, artist, lines) {
    const canvas=document.createElement('canvas'),width=700,pad=40,lineHeight=32;
    const context=canvas.getContext('2d');
    if(!context)throw Error('Image export is unavailable');
    const wrap=(value,font)=>{
      context.font=font;
      const rows=[];
      let row='';
      for(const word of value.split(/\s+/)){
        if(row&&context.measureText(row+' '+word).width>width-2*pad){rows.push(row);row=''}
        for(const character of word){
          if(context.measureText(row+character).width>width-2*pad){rows.push(row);row=''}
          row+=character;
        }
        if(row)row+=' ';
      }
      rows.push(row.trimEnd());
      return rows;
    };
    const heading=wrap(title,'600 29px system-ui');
    const byline=artist?wrap(artist,'18px system-ui'):[];
    const rows=lines.flatMap(line=>wrap(line,'24px system-ui'));
    canvas.width=width;
    canvas.height=pad*2+heading.length*36+byline.length*24+24+rows.length*lineHeight;
    context.fillStyle='#161719';context.fillRect(0,0,canvas.width,canvas.height);
    context.textBaseline='top';
    let y=pad;
    function paint(text,font,color,leading){
      context.font=font;context.fillStyle=color;
      for(const row of text){context.fillText(row,pad,y);y+=leading}
    }
    paint(heading,'600 29px system-ui','#f6f5f3',36);
    paint(byline,'18px system-ui','#bfc0c3',24);
    y+=24;
    paint(rows,'24px system-ui','#f6f5f3',lineHeight);
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
      if(!blob){reject(Error('Could not create the lyrics image'));return}
      const url=URL.createObjectURL(blob),anchor=document.createElement('a');
      anchor.href=url;
      anchor.download=(title.replace(/[\\/:*?"<>|]/g,'-')||'Selected lyrics')+'.png';
      anchor.click();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
      resolve();
    },'image/png'));
  }
  function bind(root,item,status){
    const toggle=document.getElementById('select-lyric-lines');
    const copy=document.getElementById('copy-lyric-lines');
    const save=document.getElementById('save-lyric-image');
    const chosen=new Set();
    const lines=()=>[...root.querySelectorAll('[data-line]')];
    function update(){
      copy.disabled=save.disabled=chosen.size===0;
    }
    toggle.onclick=()=>{
      const selecting=toggle.getAttribute('aria-pressed')!=='true';
      toggle.setAttribute('aria-pressed',String(selecting));
      copy.hidden=save.hidden=!selecting;
      chosen.clear();
      for(const line of lines()){
        line.querySelector('input')?.remove();
        if(!selecting||!line.textContent.trim())continue;
        const checkbox=document.createElement('input');
        checkbox.type='checkbox';
        checkbox.setAttribute('aria-label','Select line '+(Number(line.dataset.line)+1)+': '+line.textContent);
        checkbox.onchange=()=>{
          if(checkbox.checked)chosen.add(line);
          else chosen.delete(line);
          update();
        };
        line.prepend(checkbox);
      }
      update();
      if(selecting)root.querySelector('input')?.focus();
    };
    const selection=()=>lines().filter(line=>chosen.has(line)).map(line=>line.textContent);
    copy.onclick=async()=>{
      try{await navigator.clipboard.writeText(selection().join('\n'));status.textContent='Selected lines copied'}
      catch{status.textContent='Clipboard unavailable. You can still save an image.'}
    };
    save.onclick=async()=>{
      try{await saveImage(item.title,item.artist,selection());status.textContent='Image ready'}
      catch(error){status.textContent=error.message}
    };
  }
  window.LyricsSharing={bind};
})();
