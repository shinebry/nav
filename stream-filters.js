(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.StreamFilters=api;
})(globalThis,()=>{
 const key='nav-device-stream-filters';
 const resolutions=['2160','1440','1080','720','576','480'];
 const qualities={
  'Blu-ray':/blu[ ._-]?ray|\bbdrip\b|\bremux\b/i,
  'Web':/\bweb(?:[ ._-]?(?:dl|rip))?\b|\bhdtv\b/i,
  'DVD':/\bdvd(?:rip)?\b/i,
  'CAM':/\b(?:cam|hdcam|telesync)\b/i
 };
 function describe(row){
  const text=[row.label,row.details].filter(Boolean).join(' ');
  const height=/(?:\b(2160|1440|1080|720|576|480)p\b|\b(4k|uhd)\b|[x×](2160|1440|1080|720|576|480)\b)/i.exec(text);
  return {row,text,height:height?.[1]||height?.[3]||(height?.[2]?'2160':''),quality:Object.keys(qualities).find(name=>qualities[name].test(text))||''};
 }
 function select(rows,prefs){
  const search=String(prefs.text||'').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered=rows.map(describe).filter(({row,text,height,quality})=>
   (!prefs.height||height===prefs.height)&&(!prefs.quality||quality===prefs.quality)&&
   (!prefs.provider||row.providerName===prefs.provider)&&(!prefs.playable||['url','engine','youtube','frame'].includes(row.kind))&&
   search.every(word=>(row.providerName+' '+text).toLowerCase().includes(word)));
  if(prefs.sort==='resolution')filtered.sort((a,b)=>Number(b.height)-Number(a.height));
  return filtered.map(item=>item.row);
 }
 function bind(root,rows,draw){
  let prefs={};
  try{prefs=JSON.parse(localStorage.getItem(key))||{}}catch{}
  const defaults={height:'',quality:'',provider:'',text:'',playable:false,sort:''};
  prefs={...defaults,...prefs};
  root.className='stream-filters';
  root.innerHTML='<label>Find streams<input type="search" name="text" placeholder="HDR, HEVC, audio language…"></label><label>Resolution<select name="height" aria-label="Resolution"></select></label><label>Quality<select name="quality" aria-label="Quality"></select></label><label>Add-on<select name="provider" aria-label="Add-on"></select></label><label>Sort<select name="sort" aria-label="Sort"></select></label><label class="stream-filter-check"><input type="checkbox" name="playable">In-app sources only</label><button type="button" class="text-action">Reset filters</button>';
  const field=name=>root.querySelector('[name="'+name+'"]');
  const choices={height:[['','Any'],...resolutions.map(value=>[value,value+'p'])],
   quality:[['','Any'],...Object.keys(qualities).map(value=>[value,value])],
   provider:[['','All'],...[...new Set(rows.map(row=>row.providerName))].sort().map(value=>[value,value])],
   sort:[['','Add-on order'],['resolution','Highest resolution']]};
  for(const [name,options] of Object.entries(choices)){
   if(prefs[name]&&!options.some(([value])=>value===prefs[name]))options.push([prefs[name],prefs[name]+' (unavailable)']);
   for(const [value,label] of options)field(name).add(new Option(label,value));
  }
  function populate(){for(const name of Object.keys(defaults)){if(name==='playable')field(name).checked=!!prefs[name];else field(name).value=prefs[name]}}
  function apply(){try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}draw(select(rows,prefs))}
  root.oninput=event=>{
   const {name,value,checked}=event.target;
   if(!Object.hasOwn(defaults,name))return;
   prefs[name]=name==='playable'?checked:value;
   apply();
  };
  root.querySelector('button').onclick=()=>{prefs={...defaults};populate();apply()};
  populate();draw(select(rows,prefs));
 }
 return {describe,select,bind};
});
