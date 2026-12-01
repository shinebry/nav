const {createSourceHTTP}=require('./source-http');
const http=createSourceHTTP();
const cached=new Map();
let mbQueue=Promise.resolve(),lastMb=0;
const norm=value=>String(value||'').normalize('NFKC').trim().toLowerCase();
const list=value=>Array.isArray(value)?value:[];
const mbid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const q=value=>'"'+String(value||'').replace(/[\\"]/g,'\\$&')+'"';
const mb='https://musicbrainz.org/ws/2/';
const artist=row=>list(row['artist-credit']).map(credit=>(credit.name||credit.artist?.name||'')+(credit.joinphrase||'')).join('');
function mbJSON(path){
 const result=mbQueue.then(async()=>{
  const wait=1100-(Date.now()-lastMb);
  if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
  lastMb=Date.now();
  return http.json(mb+path);
 });
 mbQueue=result.catch(()=>{});
 return result;
}
function memo(key,fn){
 const hit=cached.get(key);
 if(hit?.until>Date.now())return hit.result;
 const result=Promise.resolve().then(fn).catch(error=>{cached.delete(key);throw error});
 if(cached.size>=250)cached.delete(cached.keys().next().value);
 cached.set(key,{until:Date.now()+30*60*1000,result});
 return result;
}
function chooseRecording(rows,input){
 const exact=list(rows).filter(row=>norm(row.title)===norm(input.title)&&norm(artist(row))===norm(input.artist)&&mbid.test(row.id||'')&&
  (!input.album||list(row.releases).some(release=>norm(release.title)===norm(input.album)))&&
  (!input.duration||Number.isFinite(row.length)&&Math.abs(row.length-input.duration)<=3000));
 return exact.length===1?exact[0]:null;
}
async function recording(input){
 if(mbid.test(input.mbid||''))return input.mbid;
 if(!input.title||!input.artist)return null;
 const key='recording:'+JSON.stringify([input.title,input.artist,input.album||'',input.duration||0]);
 return memo(key,async()=>{
  const query='recording:'+q(input.title)+' AND artist:'+q(input.artist)+(input.album?' AND release:'+q(input.album):'');
  const response=await mbJSON('recording?'+new URLSearchParams({query,fmt:'json',limit:'25'}));
  return Number(response.count)>25?null:chooseRecording(response.recordings,input)?.id||null;
 });
}
function metric(provider,count,unit,url){
 if(count===null||count===undefined||count==='')return null;
 const number=Number(count);
 return Number.isSafeInteger(number)&&number>=0?{provider,count:number,unit,url}:null;
}
async function popularity(input){
 const results=await Promise.allSettled([
  (async()=>{
   const id=await recording(input);
   if(!id)return null;
   const data=await http.json('https://api.listenbrainz.org/1/popularity/recording',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({recording_mbids:[id]})});
   const row=list(data).find(entry=>entry.recording_mbid===id);
   return metric('ListenBrainz',row?.total_listen_count,'scrobbles','https://musicbrainz.org/recording/'+id);
  })(),
  (async()=>{
   if(!process.env.LASTFM_API_KEY||!input.title||!input.artist)return null;
   const params=new URLSearchParams({method:'track.getInfo',track:input.title,artist:input.artist,autocorrect:'0',format:'json',api_key:process.env.LASTFM_API_KEY});
   const {track}=await http.json('https://ws.audioscrobbler.com/2.0/?'+params,{secret:true});
   if(norm(track?.name)!==norm(input.title)||norm(track?.artist?.name)!==norm(input.artist))return null;
   return metric('Last.fm',track.playcount,'scrobbles','https://www.last.fm/music/'+encodeURIComponent(input.artist)+'/_/'+encodeURIComponent(input.title));
  })(),
  (async()=>{
   if(!process.env.YOUTUBE_API_KEY||!/^[-\w]{11}$/.test(input.videoId||''))return null;
   const data=await http.json('https://www.googleapis.com/youtube/v3/videos?'+new URLSearchParams({part:'statistics',id:input.videoId}),{headers:{'X-Goog-Api-Key':process.env.YOUTUBE_API_KEY},secret:true});
   const video=list(data.items).find(item=>item.id===input.videoId);
   return metric('YouTube',video?.statistics?.viewCount,'views','https://www.youtube.com/watch?v='+input.videoId);
  })()
 ]);
 const metrics=results.flatMap(result=>result.status==='fulfilled'&&result.value?[result.value]:[]);
 // A single listening session may be logged by both scrobblers.
 const total=Math.max(0,...metrics.filter(row=>row.unit==='scrobbles').map(row=>row.count))+metrics.filter(row=>row.unit==='views').reduce((sum,row)=>sum+row.count,0);
 return {estimate:metrics.length?total:null,metrics};
}
function creditsFrom(relations){
 const credits=[];
 for(const relation of list(relations)){
  const person=relation.artist;
  if(!person?.name||!mbid.test(person.id||''))continue;
  const attributes=list(relation.attributes);
  const role=relation.type+(attributes.length?' · '+attributes.join(', '):'');
  credits.push({name:person.name,role,url:'https://musicbrainz.org/artist/'+person.id});
 }
 return [...new Map(credits.map(row=>[row.url+'|'+row.role,row])).values()];
}
async function credits(input){
 const id=await recording(input);
 if(!id)return {credits:[]};
 return memo('credits:'+id,async()=>{
  const data=await mbJSON('recording/'+id+'?inc=artist-rels+work-rels&fmt=json');
  const works=[...new Set(list(data.relations).map(relation=>relation.work?.id).filter(value=>mbid.test(value||'')))].slice(0,4);
  const output=creditsFrom(data.relations);
  for(const work of works){
   try{output.push(...creditsFrom((await mbJSON('work/'+work+'?inc=artist-rels&fmt=json')).relations))}catch{}
  }
  return {credits:[...new Map(output.map(row=>[row.url+'|'+row.role,row])).values()],recording:'https://musicbrainz.org/recording/'+id};
 });
}
function releaseEditions(rows){
 const result=new Map();
 for(const row of list(rows)){
  if(!row?.title||!mbid.test(row.id||''))continue;
  const group=row['release-group']||{};
  const tags=[group['primary-type'],...list(group['secondary-types']),row.disambiguation].filter(Boolean);
  const kind=[...new Set(tags)].join(' · ');
  result.set(row.id,{id:row.id,title:row.title,date:row.date||null,kind,country:row.country||null,url:'https://musicbrainz.org/release/'+row.id});
 }
 return [...result.values()].sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||a.title.localeCompare(b.title));
}
async function editions(input,offset=0){
 if(!Number.isSafeInteger(offset)||offset<0)throw Error('Invalid release page');
 const id=await recording(input);
 if(!id)return {items:[],next:null};
 const limit=25;
 return memo('editions:'+id+':'+offset,async()=>{
  const data=await mbJSON('release?'+new URLSearchParams({recording:id,inc:'release-groups',fmt:'json',limit:String(limit),offset:String(offset)}));
  return {items:releaseEditions(data.releases),next:offset+limit<Number(data['release-count']||0)?offset+limit:null};
 });
}
module.exports={popularity,credits,chooseRecording,creditsFrom,metric,editions,releaseEditions};
