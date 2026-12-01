(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.MediaMarkers=api;
})(globalThis,()=>{
 function normalize(value){
  const segments=[];
  function add(kind,start,end,duration){
   if(!['intro','credits'].includes(kind)||!Number.isFinite(start)||start<0)return;
   if(end===null?kind!=='credits':!Number.isFinite(end)||end<=start)return;
   segments.push({kind,start,end,...(Number.isFinite(duration)&&duration>0?{duration}:{})});
  }
  const markers=value?.introOutro;
  if(markers?.intro)add('intro',markers.intro.from/1000,markers.intro.to/1000,markers.intro.duration/1000);
  if(Number.isFinite(markers?.outro))add('credits',markers.outro/1000,null);
  for(const entry of Array.isArray(value?.skipSegments)?value.skipSegments:[]){
   const kind=entry?.kind==='outro'?'credits':entry?.kind;
   add(kind,entry?.start,entry?.end??null,entry?.duration);
  }
  return segments;
 }
 function active(groups,time,duration){
  if(!Number.isFinite(duration)||duration<=0)return null;
  for(const group of groups)for(const marker of normalize(group)){
   const end=marker.end??duration;
   if(marker.duration&&Math.abs(marker.duration-duration)>2)continue;
   if(end>duration||time<marker.start||time>=end)continue;
   return {...marker,end};
  }
  return null;
 }
 return {normalize,active};
});
