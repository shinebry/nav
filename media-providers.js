const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Readable}=require('node:stream');
const {fetch,EnvHttpProxyAgent,Agent}=require('undici');
const {searchCatalog}=require('./catalog');
const MediaText=require('./media-text');
const MusicRights=require('./music-rights');
const MusicReleases=require('./music-releases');
const MusicInsights=require('./music-insights');
const {handleStems,closeStems}=require('./music-stems');
const MediaMarkers=require('./media-markers');
const {companionStream}=require('./stremio-companion');
const {trustedLocalRequest}=require('./local-access');
const {createMediaEngine,torrentDescriptor}=require('./media-engine');
const engine=createMediaEngine({cacheDir:process.env.NAV_MEDIA_CACHE_DIR,torrentOptions:process.env.NAV_TORRENT_LOCAL_ONLY==='1'?{dht:false,tracker:false,lsd:false}:undefined});
const engineSources=new Map();
function engineSource(source){const id=crypto.randomUUID();engineSources.set(id,{source,expires:Date.now()+12*3600000});for(const [key,value]of engineSources)if(value.expires<Date.now())engineSources.delete(key);return id}

const file=process.env.NAV_MEDIA_ADDONS_FILE||path.join(__dirname,'.local/media-addons.json');
const dispatcher=new EnvHttpProxyAgent(),directDispatcher=new Agent();
const fail=(message,status=400)=>Object.assign(new Error(message),{status,public:true});
function records(){try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return []}}
function writeRecords(value){fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});fs.writeFileSync(file,JSON.stringify(value),{mode:0o600})}
const localHost=host=>['localhost','127.0.0.1','[::1]'].includes(host);
function remoteURL(value,allowLocal=false){let u;try{u=new URL(value)}catch{throw fail('Enter a valid HTTP URL')};if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.hash)throw fail('Use an HTTP or HTTPS URL without a username, password, or fragment');if(!allowLocal&&(localHost(u.hostname)||/^(?:0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(u.hostname)||/^\[(?:fc|fd|fe80|::ffff:)/i.test(u.hostname)))throw fail('The provider returned a private-network URL');return u}
function transportURL(value){if(typeof value!=='string')throw fail('Enter an add-on manifest URL');const u=remoteURL(value.trim().replace(/^stremio:/i,'https:'),true);if(u.protocol!=='https:'&&!localHost(u.hostname))throw fail('Remote add-ons must use HTTPS');if(u.pathname.endsWith('/'))u.pathname+='manifest.json';if(!u.pathname.endsWith('/manifest.json'))throw fail('Use the add-on manifest.json URL');return u.href}
function manifest(value){if(!value||!['id','name','version'].every(k=>typeof value[k]==='string')||!Array.isArray(value.resources)||!Array.isArray(value.types)||(value.catalogs!==undefined&&!Array.isArray(value.catalogs)))throw fail('Invalid add-on manifest');return {id:value.id,name:value.name,version:value.version,types:value.types.filter(x=>typeof x==='string'),idPrefixes:(value.idPrefixes||[]).filter(x=>typeof x==='string'),resources:value.resources.filter(r=>typeof r==='string'||r&&typeof r.name==='string'),catalogs:(value.catalogs||[]).filter(c=>c&&typeof c.id==='string'&&typeof c.type==='string').map(c=>({id:c.id,type:c.type,name:c.name||c.id,extra:Array.isArray(c.extra)?c.extra.filter(e=>e&&typeof e.name==='string'):Array.isArray(c.extraSupported)?c.extraSupported.map(name=>({name,isRequired:(c.extraRequired||[]).includes(name)})):[]})),behaviorHints:value.behaviorHints||{}}}
function supports(m,resource,type,id=''){
 return m.resources.some(declaration=>{
  if((typeof declaration==='string'?declaration:declaration.name)!==resource)return false;
  const types=declaration.types||m.types;
  const prefixes=typeof declaration==='string'?m.idPrefixes:(declaration.idPrefixes||[]);
  return types.includes(type)&&(resource==='catalog'||!prefixes?.length||prefixes.some(prefix=>id.startsWith(prefix)));
 });
}
function resourceURL(transport,resource,type,id,extra={}){if(!['catalog','meta','stream','subtitles'].includes(resource))throw fail('Unsupported resource');const u=new URL(transport);const args=Object.entries(extra).filter(([,v])=>v!==undefined&&v!==null&&String(v)!=='').map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(String(v))).join('&');u.pathname=u.pathname.replace(/manifest\.json$/,'')+[resource,type,id].map(encodeURIComponent).join('/')+(args?'/'+args:'')+'.json';return u.href}
async function request(url,headers={}){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);try{return await fetch(url,{dispatcher:localHost(new URL(url).hostname)?directDispatcher:dispatcher,headers,redirect:'manual',signal:controller.signal})}finally{clearTimeout(timer)}}
function redirectHeaders(headers,from,to){
 if(new URL(from).origin===new URL(to).origin)return headers;
 return Object.fromEntries(Object.entries(headers||{}).filter(([name])=>['range','accept','user-agent'].includes(name.toLowerCase())));
}
async function resourceFetch(url,options={}){
 let current=remoteURL(url,!!options.allowLocal).href,headers=options.headers;
 for(let i=0;i<5;i++){
  const response=await request(current,headers);
  if(![301,302,303,307,308].includes(response.status))return Object.assign(response,{resolvedURL:current,resolvedHeaders:headers});
  const next=response.headers.get('location');
  await response.body?.cancel();
  if(!next)throw fail('Provider redirect was incomplete',502);
  const target=remoteURL(new URL(next,current).href,!!options.allowLocal).href;
  headers=redirectHeaders(headers,current,target);
  current=target;
 }
 throw fail('Provider redirected too many times',502);
}
async function json(url,allowLocal=false){const response=await resourceFetch(url,{allowLocal});if(!response.ok){await response.body?.cancel();throw fail('Provider unavailable (HTTP '+response.status+')',502)}const chunks=[];let length=0;for await(const chunk of response.body){length+=chunk.length;if(length>16*1024*1024)throw fail('Provider metadata response is too large',502);chunks.push(chunk)}try{return JSON.parse(Buffer.concat(chunks).toString())}catch{throw fail('Provider returned invalid JSON',502)}}
function addonByKey(key){const addon=records().find(a=>a.key===key);if(!addon)throw fail('Add-on not installed',404);return addon}
function publicAddon(a){return {key:a.key,...a.manifest}}
async function install(url){const transport=transportURL(url),data=manifest(await json(transport,localHost(new URL(transport).hostname)));if(data.behaviorHints.configurationRequired)throw fail('Configure this add-on with its provider, then paste its configured manifest URL',409);const all=records(),existing=all.find(a=>a.manifest.id===data.id&&a.transport===transport),entry={key:existing?.key||crypto.randomUUID(),transport,manifest:data};if(existing)all.splice(all.indexOf(existing),1,entry);else all.push(entry);writeRecords(all);return publicAddon(entry)}
function normalizeMeta(meta){
 if(!meta||typeof meta.id!=='string'||typeof meta.name!=='string')return null;
 const list=value=>Array.isArray(value)?value:[];
 const url=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:null}catch{return null}};
 const cast=list(meta.cast).map(person=>typeof person==='string'?{name:person}:person&&{name:person.name||person.actor,role:person.character||person.role,image:url(person.image)}).filter(p=>p?.name);
 const credits=new Map();
 function addCredit(name,role,link){
  if(typeof name!=='string'||!name.trim())return;
  name=name.trim();
  const key=JSON.stringify([name.toLowerCase(),role]);
  if(!credits.has(key)||link)credits.set(key,{name,role,url:link});
 }
 const roles={director:'Director',writer:'Writer',screenwriter:'Writer',producer:'Producer',composer:'Composer',cinematographer:'Cinematographer',editor:'Editor'};
 for(const [field,role] of Object.entries(roles))for(const name of list(meta[field]))addCredit(name,role,null);
 for(const link of list(meta.links)){
  if(!link?.name)continue;
  const category=String(link.category||'').toLowerCase();
  if(/^(actor|cast|starring)$/.test(category)&&!cast.some(p=>p.name===link.name))cast.push({name:link.name});
  if(Object.hasOwn(roles,category))addCredit(link.name,roles[category],url(link.url));
 }
 return {id:meta.id,type:meta.type||'movie',title:meta.name,skipSegments:MediaMarkers.normalize(meta),poster:url(meta.poster),background:url(meta.background),year:meta.year||meta.releaseInfo||'',description:String(meta.description||'').replace(/<[^>]*>/g,''),cast,credits:[...credits.values()],genres:list(meta.genres),director:list(meta.director),videos:list(meta.videos).filter(v=>v&&typeof v.id==='string').map(v=>({id:v.id,title:v.title||v.name||v.id,season:v.season,episode:v.episode,skipSegments:MediaMarkers.normalize(v),released:v.released,hasInlineStreams:Array.isArray(v.streams),thumbnail:url(v.thumbnail)}))};
}
const inlineStreams=new Map();
async function resource(key,resource,type,id,extra={}){const addon=addonByKey(key),cacheKey=JSON.stringify([key,type,id]);if(resource==='stream'&&inlineStreams.has(cacheKey))return {streams:inlineStreams.get(cacheKey)};if(!supports(addon.manifest,resource,type,id))throw fail('This add-on does not provide that resource',409);if(resource==='catalog'){const catalog=addon.manifest.catalogs.find(c=>c.id===id&&c.type===type);if(!catalog)throw fail('Unknown catalog');for(const rule of catalog.extra||[])if(rule.isRequired&&!extra[rule.name])throw fail('Enter '+rule.name+' for this catalog')}
const data=await json(resourceURL(addon.transport,resource,type,id,extra),localHost(new URL(addon.transport).hostname));const metas=resource==='meta'?[data.meta]:resource==='catalog'?data.metas||[]:[];for(const meta of metas)for(const video of meta?.videos||[])if(Array.isArray(video.streams))inlineStreams.set(JSON.stringify([key,type,video.id]),video.streams);return data}
const playback=new Map();
function playbackTicket(url,addon,headers={}){const allowLocal=!!addon&&localHost(new URL(addon.transport).hostname);remoteURL(url,allowLocal);const safeHeaders={};for(const [name,value]of Object.entries(headers||{}))if(/^[a-z0-9-]+$/i.test(name)&&!['host','connection','content-length','transfer-encoding','proxy-authorization','proxy-connection'].includes(name.toLowerCase())&&typeof value==='string'&&!/[\r\n]/.test(value))safeHeaders[name]=value;const token=crypto.randomUUID();playback.set(token,{url,headers:safeHeaders,allowLocal,expires:Date.now()+12*3600000});for(const [id,ticket]of playback)if(ticket.expires<Date.now())playback.delete(id);return '/api/media/play/'+token}
function streamView(stream,key){
 const addon=addonByKey(key);
 if(!stream||typeof stream!=='object')return {label:'Invalid source',kind:'unsupported',reason:'Invalid stream'};
 const label=stream.name||stream.title||stream.description||'Stream';
 const details=[stream.title,stream.description,stream.behaviorHints?.filename].filter(value=>typeof value==='string'&&value!==label).join('· ');
 const common={label,details,skipSegments:MediaMarkers.normalize({skipSegments:stream.skipSegments||stream.behaviorHints?.skipSegments,introOutro:stream.introOutro||stream.behaviorHints?.introOutro}),subtitles:(Array.isArray(stream.subtitles)?stream.subtitles:[]).filter(s=>s?.url).map(s=>({name:s.lang||s.id||'Subtitles',url:s.url})),videoHash:stream.behaviorHints?.videoHash,videoSize:stream.behaviorHints?.videoSize,addonKey:key,hls:/\.m3u8(?:\?|$)/i.test(stream.url||'')};
 try{if(stream.infoHash||stream.url?.startsWith('magnet:'))return {...common,kind:'engine',engineSource:engineSource({torrent:torrentDescriptor(stream),name:stream.behaviorHints?.filename||label,notWebReady:!!stream.behaviorHints?.notWebReady})};
 const companion=companionStream(stream,process.env.NAV_STREMIO_SERVER_URL);
 if(companion){
  const url=playbackTicket(companion,{transport:companion});
  return {...common,kind:'url',url,engineSource:engineSource({path:url,name:label})};
 }
 if(stream.playerFrameUrl){
  const frameURL=remoteURL(stream.playerFrameUrl).href;
  if(new URL(frameURL).protocol!=='https:')throw fail('Embedded players require HTTPS');
  return {...common,kind:'frame',frameURL};
 }
 if(stream.url){const url=playbackTicket(stream.url,addon,stream.behaviorHints?.proxyHeaders?.request),source=engineSource({path:url,originalURL:stream.url,name:stream.behaviorHints?.filename||label,notWebReady:!!stream.behaviorHints?.notWebReady});return {...common,kind:stream.behaviorHints?.notWebReady&&!common.hls?'engine':'url',url,engineSource:source}}
 if(typeof stream.ytId==='string'&&/^[a-zA-Z0-9_-]{11}$/.test(stream.ytId))return {...common,kind:'youtube',youtubeId:stream.ytId};
 if(stream.externalUrl)return {...common,kind:'external',url:remoteURL(stream.externalUrl,false).href}
 }catch(error){return {...common,kind:'unsupported',reason:error.public||/Stremio streaming server|NZB source|FTP source/.test(error.message)?error.message:'Invalid stream'}}
 return {...common,kind:'unsupported',reason:'This source does not contain a supported stream'}
}

const cinemeta='https://v3-cinemeta.strem.io/manifest.json';
function songMetadata(track){
 let externalUrl=null;
 try{externalUrl=remoteURL(track.trackViewUrl).href}catch{}
 return {id:String(track.trackId),type:'music',title:track.trackName,artist:track.artistName,album:track.collectionName,poster:track.artworkUrl100?.replace('100x100','600x600'),year:track.releaseDate?.slice(0,4),releaseDate:track.releaseDate?.slice(0,10),albumId:track.collectionId?String(track.collectionId):null,duration:track.trackTimeMillis,hasPreview:!!track.previewUrl,rating:track.trackExplicitness==='explicit'?'Explicit':track.trackExplicitness==='cleaned'?'Clean version':null,externalUrl,provider:'itunes'};
}
async function metadataSearch(type,query){
 if(!['movie','series','music'].includes(type))throw fail('Choose a media type');
 if(!query?.trim())throw fail('Enter a title');
 if(type==='music'){
  const data=await json('https://itunes.apple.com/search?'+new URLSearchParams({term:query,entity:'song',limit:'20'}));
  return (data.results||[]).filter(track=>track.trackId&&track.trackName).map(songMetadata);
 }
 const data=await json(resourceURL(cinemeta,'catalog',type,'top',{search:query}));
 return (data.metas||[]).map(normalizeMeta).filter(Boolean).map(meta=>({...meta,provider:'cinemeta'}));
}
async function metadataDetail(provider,type,id){
 if(provider==='cinemeta'&&['movie','series'].includes(type)){
  const data=await json(resourceURL(cinemeta,'meta',type,id)),meta=normalizeMeta(data.meta);
  if(meta)return meta;
 }else if(provider==='itunes'&&type==='music'){
  if(!/^\d+$/.test(id||''))throw fail('Choose a track');
  const data=await json('https://itunes.apple.com/lookup?'+new URLSearchParams({id}));
  const track=data.results?.find(item=>String(item.trackId)===id&&item.trackName);
  if(track)return {...songMetadata(track),cast:[],videos:[]};
 }else throw fail('Unknown metadata provider');
 throw fail('Metadata not found',404);
}
async function lookupLyrics(input){
 const params=new URLSearchParams();
 for(const [name,value] of [['track_name',input.title],['artist_name',input.artist],['album_name',input.album]]){
  if(typeof value==='string'&&value.trim())params.set(name,value.trim());
 }
 if(!params.has('track_name')||!params.has('artist_name'))throw fail('A track title and artist are required');
 if(Number.isFinite(input.duration)&&input.duration>0)params.set('duration',String(Math.round(input.duration)));
 const response=await resourceFetch('https://lrclib.net/api/get?'+params,{headers:{'User-Agent':'NavPersonal/0.1'}});
 if(response.status===404){await response.body?.cancel();return {lyrics:null}}
 if(!response.ok){await response.body?.cancel();throw fail('Lyrics provider unavailable',502)}
 const track=await response.json();
 const normalize=value=>String(value||'').normalize('NFKC').trim().toLowerCase();
 if((params.has('duration')&&Math.abs(Number(track.duration)-Number(params.get('duration')))>3)||normalize(track.trackName)!==normalize(input.title)||normalize(track.artistName)!==normalize(input.artist)||(params.has('album_name')&&normalize(track.albumName)!==normalize(input.album)))return {lyrics:null};
 const lyrics=[track.syncedLyrics,track.plainLyrics].find(value=>typeof value==='string'&&value.trim());
 if(lyrics&&lyrics===track.syncedLyrics&&params.has('duration')){
  const last=MediaText.lyrics(lyrics).lines.at(-1);
  if(last?.time>Number(params.get('duration'))+3)return {lyrics:null};
 }
 return {lyrics:lyrics||null};
}
const musicTrack=x=>({id:String(x.trackId),title:x.trackName,artist:x.artistName,album:x.collectionName,albumId:String(x.collectionId),disc:x.discNumber,track:x.trackNumber,duration:x.trackTimeMillis,releaseDate:x.releaseDate?.slice(0,10),poster:x.artworkUrl100?.replace('100x100','600x600'),preview:!!x.previewUrl,rating:x.trackExplicitness==='explicit'?'Explicit':x.trackExplicitness==='cleaned'?'Clean version':null,url:x.trackViewUrl});
async function soundtrackSearch(query){if(!query?.trim())throw fail('Enter a title');const data=await json('https://itunes.apple.com/search?'+new URLSearchParams({term:query+' soundtrack',entity:'album',limit:'20'}));return (data.results||[]).filter(x=>x.collectionId).map(x=>({id:String(x.collectionId),title:x.collectionName,artist:x.artistName,poster:x.artworkUrl100?.replace('100x100','600x600'),count:x.trackCount,year:x.releaseDate?.slice(0,4)}))}
async function albumTracks(id){if(!/^\d+$/.test(id||''))throw fail('Choose an album');const data=await json('https://itunes.apple.com/lookup?'+new URLSearchParams({id,entity:'song',limit:'200'})),album=data.results?.find(x=>x.wrapperType==='collection');if(!album)throw fail('Album unavailable',404);const tracks=(data.results||[]).filter(x=>x.wrapperType==='track'&&x.trackId).map(musicTrack).sort((a,b)=>(a.disc-b.disc)||(a.track-b.track));return {album:{id,title:album.collectionName,artist:album.artistName,count:album.trackCount,releaseDate:album.releaseDate?.slice(0,10),poster:album.artworkUrl100?.replace('100x100','600x600')},tracks,complete:tracks.length===album.trackCount}}
async function previewTrack(id){if(!/^\d+$/.test(id||''))throw fail('Choose a track');const data=await json('https://itunes.apple.com/lookup?'+new URLSearchParams({id})),track=data.results?.find(x=>x.trackId);if(!track?.previewUrl)throw fail('No preview available',404);return {url:playbackTicket(track.previewUrl,null),track:musicTrack(track)}}
async function radioSearch(query,college=false){
 const params=new URLSearchParams({name:query,hidebroken:'true',order:'votes',reverse:'true',limit:'30'});
 const endpoint='https://de1.api.radio-browser.info/json/stations/search?';
 let stations;
 if(college){
  const responses=await Promise.allSettled(['college','university','student-managed','campus radio'].map(tag=>json(endpoint+new URLSearchParams({...Object.fromEntries(params),tagList:tag}))));
  const lists=responses.filter(result=>result.status==='fulfilled').map(result=>result.value);
  if(!lists.length)throw fail('Radio directory unavailable',502);
  stations=[...new Map(lists.flat().filter(station=>station?.stationuuid).map(station=>[station.stationuuid,station])).values()];
 }else stations=await json(endpoint+params);
 return (Array.isArray(stations)?stations:[]).flatMap(station=>{
  if(!station?.name?.trim()||!station.stationuuid)return [];
  let stream,externalUrl,poster;
  try{stream=remoteURL(station.url_resolved||station.url).href}catch{return []}
  try{externalUrl=remoteURL(station.homepage).href}catch{}
  try{poster=remoteURL(station.favicon).href}catch{}
  return [{id:station.stationuuid,type:'radio',provider:'radio-browser',title:station.name.trim(),artist:station.country||station.state||'',
   stream,radioHls:!!station.hls,externalUrl,poster,description:[station.codec,station.bitrate?station.bitrate+' kbps':null,station.tags].filter(Boolean).join(' · ')}];
 });
}
async function globalSearch(query,type='all'){if(!query?.trim())throw fail('Enter a search');const jobs=[],labels=[];
 if(['all','radio','college-radio'].includes(type)){labels.push('Radio Browser');jobs.push(radioSearch(query,type==='college-radio'))}
 for(const kind of ['movie','series','music'])if(type==='all'||type===kind){labels.push(kind==='music'?'Apple Music':'Cinemeta '+kind);jobs.push(metadataSearch(kind,query))}for(const kind of ['album','artist','book','game'])if(type==='all'||type===kind){labels.push(kind==='book'?'Open Library':kind==='game'?'Steam':'Apple '+kind);jobs.push(searchCatalog(kind,query).then(data=>data.items.map(x=>({id:x.id,type:kind,title:x.title,artist:x.creator,poster:x.image,year:x.year,externalUrl:x.url,provider:'catalog'}))))}for(const addon of records())for(const catalog of addon.manifest.catalogs){if(type!=='all'&&catalog.type!==type)continue;if(!catalog.extra?.some(e=>e.name==='search')||catalog.extra.some(e=>e.isRequired&&e.name!=='search')||!supports(addon.manifest,'catalog',catalog.type,catalog.id))continue;labels.push(addon.manifest.name);jobs.push(resource(addon.key,'catalog',catalog.type,catalog.id,{search:query}).then(data=>(data.metas||[]).map(normalizeMeta).filter(Boolean).map(meta=>({...meta,provider:'addon',addonKey:addon.key}))))}const results=await Promise.allSettled(jobs),items=[],errors=[];results.forEach((result,i)=>{if(result.status==='fulfilled')items.push(...result.value);else errors.push(result.reason?.public&&result.reason.status===400?labels[i]+': '+result.reason.message:labels[i]+' unavailable')});return {items:[...new Map(items.map(item=>[item.type+':'+item.id,item])).values()],errors}}
async function body(req){const chunks=[];for await(const part of req)chunks.push(part);try{return JSON.parse(Buffer.concat(chunks))}catch{throw fail('Invalid JSON')}}
async function handleMediaProviders(req,res,url){if(!url.pathname.startsWith('/api/media/'))return false;const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data))};if(!trustedLocalRequest(req)){reply(403,{error:'Media provider access is restricted to this computer'});return true}const route=url.pathname.slice(11);try{
if(await handleStems(req,res,route,reply))return true;
if(route==='engine/status'&&req.method==='GET'){reply(200,await engine.status());return true}
if(route==='engine/prepare'&&req.method==='POST'){const input=await body(req),entry=engineSources.get(input.source);if(!entry||entry.expires<Date.now())throw fail('Source link expired. Open the source again.',410);const base='http://127.0.0.1:'+new URL('http://'+req.headers.host).port;reply(200,await engine.prepare({...entry.source,url:entry.source.path?base+entry.source.path:undefined},base,{fileIdx:input.fileIdx,mode:input.mode}));return true}
if(route==='engine/stop'&&req.method==='POST'){const input=await body(req);await engine.stop(input.id);reply(200,{stopped:true});return true}
if(await engine.handle(req,res,route))return true;
if(route==='public-stream'&&req.method==='POST'){const input=await body(req),url=remoteURL(input.url,false).href,play=playbackTicket(url,null),source=engineSource({path:play,originalURL:url,name:input.name||'Source media'});reply(200,{url:play,engineSource:source,hls:input.hls===true||/\.m3u8(?:\?|$)/i.test(url)});return true}
if(route==='search'&&req.method==='GET'){reply(200,await globalSearch(url.searchParams.get('q'),url.searchParams.get('type')||'all'));return true}
if(route==='addons'&&req.method==='GET'){reply(200,{items:records().map(publicAddon)});return true}
if(route==='addons'&&req.method==='POST'){const input=await body(req);reply(200,await install(input.url));return true}
if(route==='addons/remove'&&req.method==='POST'){const input=await body(req);writeRecords(records().filter(a=>a.key!==input.key));reply(200,{removed:true});return true}
if(route==='resource'&&req.method==='POST'){const input=await body(req),data=await resource(input.key,input.resource,input.type,input.id,input.extra||{});if(input.resource==='catalog')reply(200,{items:(data.metas||[]).map(normalizeMeta).filter(Boolean)});else if(input.resource==='meta')reply(200,{meta:normalizeMeta(data.meta)});else if(input.resource==='stream')reply(200,{items:(data.streams||[]).map(s=>streamView(s,input.key))});else reply(200,{items:(data.subtitles||[]).filter(s=>s?.url).map(s=>({id:s.id,name:s.lang||s.id||'Subtitles',url:s.url,addonKey:input.key}))});return true}
if(route==='subtitle'&&req.method==='POST'){const input=await body(req),addon=addonByKey(input.key),response=await resourceFetch(input.url,{allowLocal:localHost(new URL(addon.transport).hostname)});if(!response.ok)throw fail('Subtitle unavailable',502);reply(200,{text:await response.text()});return true}
if(route==='metadata/search'&&req.method==='GET'){reply(200,{items:await metadataSearch(url.searchParams.get('type'),url.searchParams.get('q'))});return true}
if(route==='metadata/detail'&&req.method==='GET'){reply(200,{meta:await metadataDetail(url.searchParams.get('provider'),url.searchParams.get('type'),url.searchParams.get('id'))});return true}
if(route==='music/rights'&&req.method==='POST'){
 const input=await body(req);
 const links=Object.fromEntries(['recording','artist','database'].map(name=>[name,remoteURL(input[name]).href]));
 reply(200,await MusicRights.verify(links,async url=>{
  const response=await resourceFetch(url);
  if(!response.ok){await response.body?.cancel();throw fail('Artist release page unavailable',502)}
  const chunks=[];let size=0;
  for await(const chunk of response.body){size+=chunk.length;if(size>1024*1024)throw fail('Artist release page is too large',502);chunks.push(chunk)}
  return {resolvedURL:response.resolvedURL,text:async()=>Buffer.concat(chunks).toString()};
 },json));
 return true;
}
if(route==='music/lyrics'&&req.method==='POST'){reply(200,await lookupLyrics(await body(req)));return true}
if(['music/popularity','music/credits','music/editions'].includes(route)&&req.method==='POST'){
 const input=await body(req);
 const track={title:String(input.title||'').slice(0,300),artist:String(input.artist||'').slice(0,300),
  album:String(input.album||'').slice(0,300),duration:Number(input.duration)||0,mbid:input.mbid,videoId:input.videoId};
 reply(200,await (route==='music/popularity'?MusicInsights.popularity(track):route==='music/credits'?MusicInsights.credits(track):MusicInsights.editions(track,Number(input.offset||0))));return true;
}
if(route==='music/label-match'&&req.method==='GET'){
 reply(200,await MusicReleases.releaseLabels({title:url.searchParams.get('title'),artist:url.searchParams.get('artist'),date:url.searchParams.get('date'),count:Number(url.searchParams.get('count'))||undefined}));return true;
}
if(route==='music/label-releases'&&req.method==='GET'){
 reply(200,await MusicReleases.labelReleases(url.searchParams.get('id'),Number(url.searchParams.get('offset')||0)));return true;
}
if(route==='music/search'&&req.method==='GET'){reply(200,{items:await soundtrackSearch(url.searchParams.get('q'))});return true}
if(route==='music/album'&&req.method==='GET'){reply(200,await albumTracks(url.searchParams.get('id')));return true}
if(route==='music/preview'&&req.method==='POST'){const input=await body(req);reply(200,await previewTrack(input.id));return true}
if(route.startsWith('play/')&&['GET','HEAD'].includes(req.method)){const ticket=playback.get(route.slice(5));if(!ticket||ticket.expires<Date.now())throw fail('Stream link expired. Open the source again.',410);const headers={...ticket.headers};if(req.headers.range)headers.Range=req.headers.range;const response=await resourceFetch(ticket.url,{allowLocal:ticket.allowLocal,headers});if(!response.ok&&response.status!==416){await response.body?.cancel();throw fail('Stream unavailable (HTTP '+response.status+')',502)}if(response.ok&&(/mpegurl/i.test(response.headers.get('content-type')||'')||/\.m3u8(?:\?|$)/i.test(ticket.url))){const text=await response.text(),base='http://'+req.headers.host;const link=value=>{
 const target=new URL(value,response.resolvedURL).href;
 const inherited=redirectHeaders(response.resolvedHeaders,response.resolvedURL,target);
 const headers=Object.fromEntries(Object.entries(inherited||{}).filter(([name])=>name.toLowerCase()!=='range'));
 return base+playbackTicket(target,ticket.allowLocal?{transport:'http://127.0.0.1/manifest.json'}:null,headers);
 };const manifest=text.split(/\r?\n/).map(line=>line.startsWith('#')?line.replace(/URI="([^"]+)"/g,(_,value)=>'URI="'+link(value)+'"'):line.trim()?link(line.trim()):line).join('\n');res.writeHead(200,{'Content-Type':'application/vnd.apple.mpegurl','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:manifest);return true}const output={'Content-Type':response.headers.get('content-type')||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'"};for(const key of ['content-range','content-length','accept-ranges'])if(response.headers.has(key)&&!(key==='content-length'&&response.headers.get('content-encoding')))output[key]=response.headers.get(key);res.writeHead(response.status,output);if(req.method==='HEAD'){await response.body?.cancel();res.end();return true}const stream=Readable.fromWeb(response.body);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);return true}
reply(404,{error:'Unknown media action'})
}catch(error){if(!res.headersSent)reply(error.status||502,{error:(error.public||error.status===503||error.status===409)?error.message:'Provider request failed. Check its availability and network access.'});else res.destroy()}return true}
module.exports={mediaEngine:engine,closeMediaEngine:()=>Promise.allSettled([engine.close(),closeStems()]),handleMediaProviders,transportURL,manifest,supports,resourceURL,normalizeMeta,streamView,metadataSearch,metadataDetail,soundtrackSearch,albumTracks};
