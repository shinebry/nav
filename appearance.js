(() => {
 const storageKey='nav-device-appearance';
 const defaults={mode:'dark',start:'#334070',end:'#522f59'};
 let settings={...defaults};
 try{settings={...defaults,...JSON.parse(localStorage.getItem(storageKey))}}catch{}
 const modes=['dark','light','gradient'];
 const hex=/^#[0-9a-f]{6}$/i;
 function apply(){
  const root=document.documentElement;
  root.dataset.theme=modes.includes(settings.mode)?settings.mode:defaults.mode;
  for(const name of ['start','end'])root.style.setProperty('--theme-'+name,hex.test(settings[name])?settings[name]:defaults[name]);
 }
 function bind(){
  const form=document.querySelector('#appearance-controls');
  if(!form)return;
  const mode=form.querySelector('select'),start=form.querySelector('#theme-start'),end=form.querySelector('#theme-end'),colors=form.querySelector('#theme-colors');
  mode.value=document.documentElement.dataset.theme;
  start.value=hex.test(settings.start)?settings.start:defaults.start;
  end.value=hex.test(settings.end)?settings.end:defaults.end;
  colors.hidden=mode.value!=='gradient';
  form.oninput=()=>{
   settings={mode:mode.value,start:start.value,end:end.value};
   try{localStorage.setItem(storageKey,JSON.stringify(settings))}catch{}
   apply();colors.hidden=mode.value!=='gradient';
  };
 }
 apply();
 window.NavAppearance={bind};
})();
