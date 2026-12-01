const fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {createSourceHTTP,publicURL,fail}=require('./source-http');
const {createConnectors,connection,hash}=require('./source-connectors');
const {createSourceData,handleSources:handleProfileData}=require('./source-data');
const Model=require('./source-model');
const {trustedLocalRequest}=require('./local-access');
function same(a,b){
 const left=Model.canonical(a).replace(/^http:/,'https:');
 return !!left&&left===Model.canonical(b).replace(/^http:/,'https:');
}
const list=value=>Array.isArray(value)?value:[];
const refreshInterval=15*60*1000;
async function mapLimit(items,limit,fn){const results=new Array(items.length);let next=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){const index=next++;results[index]=await fn(items[index],index)}}));return results}
function mergeItems(previous,current,append=false){const values=new Map([...previous,...current].map(item=>[item.id,item]));return [...new Set((append?[...previous,...current]:[...current,...previous]).map(item=>item.id))].map(id=>values.get(id))}
function createSourceService(options={}){
 const http=options.http||createSourceHTTP(options),credentialFile=options.credentialFile||path.join(__dirname,'.local/source-credentials.json');let savedKeys={};try{savedKeys=JSON.parse(fs.readFileSync(credentialFile,'utf8'))}catch{}const credentials=()=>({...process.env,...savedKeys});const connectors=options.connectors||createConnectors({http,credentials}),data=options.data||createSourceData({http}),file=options.cacheFile||path.join(__dirname,'.local/source-cache.json');let cacheGeneration=0,cache=Object.create(null);for(const candidate of [file,file+'.bak']){try{const value=JSON.parse(fs.readFileSync(candidate,'utf8'));if(!value||typeof value!=='object'||Array.isArray(value))continue;cache=Object.assign(Object.create(null),value);break}catch{}}
 const subscriptionFile=file+'.subscriptions';
 const refreshJobs=new Map();
 let subscriptions=[],scheduled;
 try{
  subscriptions=normalizeSubscriptions(JSON.parse(fs.readFileSync(subscriptionFile,'utf8')));
 }catch{}
 function checkedConnection(original){
  publicURL(original?.url);
  const conn=connection(original.url,original.kind);
  if(!original.id||original.id===conn.id)return conn;
  if(original.kind==='link'){
   const legacy=connection(original.url);
   if(legacy.kind==='website'&&legacy.id===original.id)return legacy;
  }
  throw fail('Connection ID changed','invalid-source',400);
 }
 function normalizeSubscriptions(input){
  if(!Array.isArray(input))throw fail('Expected a list of followed sources','invalid-source',400);
  const sources=new Map();
  for(const source of input){
   if(typeof source?.id!=='string'||!source.id||sources.has(source.id)||!Array.isArray(source.connections))
    throw fail('Invalid followed source','invalid-source',400);
   const connections=new Map();
   for(const original of source.connections){
    const conn=checkedConnection(original);
    if(conn.kind==='link'&&!['Threads','Instagram','Facebook','TikTok','LinkedIn'].includes(conn.platform)&&
       connection(conn.url).kind!=='website')continue;
    connections.set(conn.id,conn);
   }
   sources.set(source.id,{id:source.id,connections:[...connections.values()]});
  }
  return [...sources.values()];
 }
 function subscribe(input){
  const next=normalizeSubscriptions(input);
  if(JSON.stringify(next)===JSON.stringify(subscriptions))return {updated:false};
  fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
  fs.writeFileSync(subscriptionFile+'.tmp',JSON.stringify(next),{mode:0o600});
  fs.renameSync(subscriptionFile+'.tmp',subscriptionFile);
  subscriptions=next;
  return {updated:true};
 }
 async function refreshFollowed(now=Date.now()){
  if(scheduled)return scheduled;
  const due=new Map();
  for(const source of subscriptions)for(const conn of source.connections){
   const last=Date.parse(cache[conn.id]?.health?.checkedAt);
   if(!Number.isFinite(last)||now-last>=refreshInterval)due.set(conn.id,{sourceId:source.id,conn});
  }
  scheduled=mapLimit([...due.values()],3,async ({sourceId,conn})=>{
   if(!subscriptions.some(source=>source.id===sourceId&&source.connections.some(current=>current.id===conn.id)))return;
   await refresh({sourceId,connections:[conn]});
  }).finally(()=>{scheduled=null});
  return scheduled;
 }
 function save(){fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});const temporary=file+'.tmp';fs.writeFileSync(temporary,JSON.stringify(cache),{mode:0o600});if(fs.existsSync(file)){try{JSON.parse(fs.readFileSync(file,'utf8'));fs.copyFileSync(file,file+'.bak');fs.chmodSync(file+'.bak',0o600)}catch(error){if(!(error instanceof SyntaxError))throw error}}fs.renameSync(temporary,file)}
 function backup(){return {items:Object.values(cache)}}
 function restore(records,dryRun=false){if(!Array.isArray(records))throw fail('Invalid source backup','invalid-backup',400);const next=Object.create(null);for(const record of records){if(!record||typeof record.connectionId!=='string'||!record.connectionId||Object.hasOwn(next,record.connectionId)||!Array.isArray(record.posts)||!record.health||!['ready','error','profile-only','unchecked'].includes(record.health.state))throw fail('Invalid source cache record','invalid-backup',400);for(const post of record.posts){if(typeof post.id!=='string'||post.connectionId!==record.connectionId||typeof post.platform!=='string')throw fail('Invalid cached post','invalid-backup',400);if(post.url)publicURL(post.url)}next[record.connectionId]=record}if(dryRun)return {valid:true};const previous=cache;cache=next;try{save()}catch(error){cache=previous;throw error}cacheGeneration++;return {restored:records.length}}
 function cached(ids,known){
  return {items:ids.map(id=>cache[id]).filter(record=>record&&(!known||known[record.connectionId]!==(record.revision||record.health?.checkedAt)))};
 }
 async function connect(url){
  const primary=connection(url),evidence=[{url:primary.url,method:'provided-link'}];
  try{
   const resolved=await connectors.resolve(url);
   return {...resolved,connections:resolved.connections.map(conn=>({...conn,evidence}))};
  }catch(error){
   const connections=[{...primary,evidence,health:{state:'error',message:error.message,code:error.code||'unavailable'}}];
   if(primary.kind==='youtube'&&/^\/@[^/]+$/.test(new URL(primary.url).pathname))
    connections.push({...connection(primary.url,'community'),evidence});
   return {connections,errors:[error.message]};
  }
 }
 async function accountLinks(entity){const links=data.accounts(entity).map(url=>({url,method:'wikidata',evidence:'https://www.wikidata.org/wiki/'+entity.id}));const properties=Object.entries(entity.claims||{}).filter(([,claims])=>claims.some(c=>c.mainsnak?.datatype==='external-id')).map(([id])=>id);for(let offset=0;offset<properties.length;offset+=50){let result;try{result=await http.json('https://www.wikidata.org/w/api.php?'+new URLSearchParams({action:'wbgetentities',ids:properties.slice(offset,offset+50).join('|'),props:'claims',format:'json'}))}catch{continue}for(const property of properties.slice(offset,offset+50)){const formatter=result.entities?.[property]?.claims?.P1630?.find(c=>typeof c.mainsnak?.datavalue?.value==='string')?.mainsnak.datavalue.value;if(!formatter?.includes('$1'))continue;for(const claim of entity.claims[property]){const id=claim.mainsnak?.datavalue?.value;if(claim.rank==='deprecated'||typeof id!=='string')continue;try{const url=publicURL(formatter.replace('$1',encodeURIComponent(id))).href,host=new URL(url).hostname;if(/(?:^|\.)(?:youtube\.com|instagram\.com|facebook\.com|twitter\.com|x\.com|bsky\.app|bandcamp\.com|spotify\.com|soundcloud\.com|tumblr\.com|twitch\.tv|tiktok\.com|threads\.net|threads\.com|bandsintown\.com|patreon\.com|flickr\.com|reddit\.com|linkedin\.com|vimeo\.com|openlibrary\.org|musicbrainz\.org)$/.test(host))links.push({url,method:'wikidata',evidence:'https://www.wikidata.org/wiki/'+entity.id+'#'+property})}catch{}}}}
 return [...new Map(links.map(link=>[Model.canonical(link.url),link])).values()]}
 async function findIdentity(urls,name){const matches=new Set(),queryFor=(property,value)=>`SELECT DISTINCT ?person WHERE { ?person wdt:${property} ${JSON.stringify(value)} } LIMIT 5`;for(const raw of urls){const url=publicURL(raw),direct=['wikidata.org','www.wikidata.org'].includes(url.hostname)&&/^\/wiki\/(Q[1-9]\d*)$/.exec(url.pathname);if(direct){matches.add(direct[1]);continue;}const host=url.hostname.replace(/^www\./,''),segments=url.pathname.split('/').filter(Boolean);let property,value;if(host==='youtube.com'&&segments[0]==='channel'){property='P2397';value=segments[1]}else if(['x.com','twitter.com'].includes(host)){property='P2002';value=segments[0]}else if(host==='instagram.com'){property='P2003';value=segments[0]}else if(host==='open.spotify.com'&&segments[0]==='artist'){property='P1902';value=segments[1]}let query;if(property&&value)query=queryFor(property,value);else if(!['youtube.com','youtu.be'].includes(host))query=`SELECT DISTINCT ?person ?site WHERE { ?person wdt:P856 ?site . FILTER(CONTAINS(LCASE(STR(?site)), ${JSON.stringify(host.toLowerCase())})) } LIMIT 20`;if(query)try{const result=await http.json('https://query.wikidata.org/sparql?'+new URLSearchParams({format:'json',query}));for(const row of result.results?.bindings||[])if(!row.site||same(row.site.value,url.href)){const id=/\/entity\/(Q[1-9]\d*)$/.exec(row.person?.value||'')?.[1];if(id)matches.add(id)}}catch{}}
 if(matches.size===1)return {id:[...matches][0],method:'matching-account'};if(matches.size>1)return {candidates:[...matches]};if(name){const candidates=await data.lookup(name);const supporting=await mapLimit(urls.length?candidates.items:[],3,async candidate=>{
  try{const entity=await data.entity(candidate.id),links=await accountLinks(entity);return links.some(link=>urls.some(url=>same(url,link.url)))?candidate.id:null}catch{return null}
 });for(const id of supporting.filter(Boolean))matches.add(id);if(matches.size===1)return {id:[...matches][0],method:'matching-account'};return {candidates:matches.size?[...matches]:candidates.items.map(item=>item.id)}}return {candidates:[]}}
 async function discover(input){
 const urls=list(input.urls).map(url=>publicURL(url).href),errors=[],links=[];
 const supplied=await mapLimit(urls,3,async url=>{
  try{return {url,...await connectors.resolve(url)}}catch(error){errors.push(error.message);return {url}}
 });
 const identityUrls=[...new Set([...urls,...supplied.flatMap(result=>list(result.connections).filter(c=>c.kind==='youtube').map(c=>c.url))])];
 let identity=input.wikidataId?{id:input.wikidataId,method:'confirmed-profile'}:null;
 if(!identity)try{identity=await findIdentity(identityUrls,input.name)}catch(error){errors.push(error.message)}
 if(list(input.excludedIdentityIds).includes(identity?.id))identity={candidates:[]};
 let entity,profile;
 if(identity?.id)try{
  entity=await data.entity(identity.id);
  links.push(...await accountLinks(entity));
  profile=await data.profile(identity.id,entity);
 }catch(error){errors.push(error.message)}
 const connections=[];
 function add(c,evidence,verified){
  const existing=connections.find(item=>item.id===c.id);
  if(existing){
   if(!existing.evidence.some(item=>item.url===evidence.url&&item.method===evidence.method))existing.evidence.push(evidence);
   existing.verified||=verified;
  }else connections.push({...c,evidence:[evidence],verified,enabled:true});
 }
 for(const result of supplied){
  links.push(...list(result.links));
  for(const c of list(result.connections))add(c,{url:result.url,method:'provided-link'},false);
 }
 for(const link of links){
  if(['musicbrainz.org','openlibrary.org'].includes(new URL(link.url).hostname))continue;
  const initial=connection(link.url);
  let resolved=[initial];
  if(['website','youtube'].includes(initial.kind))try{
   const match=supplied.find(result=>result.connections&&same(result.url,link.url));
   resolved=(match||await connectors.resolve(link.url)).connections;
  }catch{}
  for(const c of resolved)add(c,{url:link.evidence,method:link.method},['wikidata','rel-me','same-as'].includes(link.method));
 }
 // Topic channels need two structured identity records, never a name resemblance.
 const mbid=entity?.claims?.P434?.find(c=>c.rank!=='deprecated')?.mainsnak?.datavalue?.value;let relations;
 for(const c of connections.filter(c=>c.kind==='youtube')){try{const feed=await connectors.fetchConnection(c);if(!/\s-\sTopic$/i.test(feed.name||''))continue;let corroborated=false;if(mbid){relations||=http.json('https://musicbrainz.org/ws/2/artist/'+encodeURIComponent(mbid)+'?inc=url-rels&fmt=json');corroborated=list((await relations).relations).some(relation=>relation.type==='youtube'&&same(relation.url?.resource,c.url))}const verified=c.evidence.some(e=>e.method==='wikidata')&&corroborated;c.topic=true;c.verified=verified;c.enabled=verified;for(const sibling of connections.filter(s=>s.kind==='community'&&same(s.url,c.url))){sibling.enabled=verified;sibling.topic=true;sibling.verified=verified}if(verified)c.evidence.push({url:'https://musicbrainz.org/artist/'+mbid,method:'musicbrainz-corroboration'})}catch{const supplied=c.evidence.some(e=>e.method==='provided-link');c.enabled=supplied;c.verified=false;c.health={state:'identity-unconfirmed',message:'Channel identity needs confirmation'};for(const sibling of connections.filter(s=>s.kind==='community'&&same(s.url,c.url))){sibling.enabled=supplied;sibling.verified=false;sibling.health=c.health}}}
 
 const onlyYouTube=urls.length&&urls.every(url=>['youtube.com','www.youtube.com','youtu.be'].includes(new URL(url).hostname)),uncertainPrimary=onlyYouTube&&!input.wikidataId&&connections.some(c=>c.kind==='youtube'&&(c.enabled===false||c.health?.state==='identity-unconfirmed')&&identityUrls.some(url=>same(url,c.url)));const accepted=uncertainPrimary?null:identity?.id;return {wikidataId:accepted||null,profile:accepted?profile:undefined,candidates:uncertainPrimary&&identity?.id?[identity.id]:identity?.candidates||[],connections:uncertainPrimary?connections.filter(c=>identityUrls.some(url=>same(url,c.url))):connections,errors}}
 async function refresh(input){
  const generation=cacheGeneration,source=input.sourceId;
  if(typeof source!=='string'||!source)throw fail('Source is required','invalid-source',400);
  const connections=list(input.connections).filter(conn=>conn?.enabled!==false);
  const results=await mapLimit(connections,3,async original=>{
   const conn=checkedConnection(original);
   const cursor=input.cursors?.[conn.id];
   const key=JSON.stringify([generation,conn.id,cursor||null]);
   if(refreshJobs.has(key))return refreshJobs.get(key);
   const job=refreshConnection(conn,source,cursor,generation);
   refreshJobs.set(key,job);
   try{return await job}finally{refreshJobs.delete(key)}
  });
  if(generation===cacheGeneration&&results.some(Boolean))save();
  return {items:results.filter(Boolean)};
 }
 async function refreshConnection(conn,source,cursor,generation){
  try{
   const response=await connectors.fetchConnection(conn,cursor);
   if(generation!==cacheGeneration)return null;
   const now=new Date().toISOString(),previous=cache[conn.id];
   const newItems=response.items.map(item=>({...item,source}));
   const fingerprint=response.snapshot?.fingerprint;
   if(fingerprint&&previous?.websiteFingerprint&&fingerprint!==previous.websiteFingerprint){
    newItems.push({...response.snapshot.item,id:'feed:'+conn.id+':'+randomUUID(),source,connectionId:conn.id,
     platform:'Website',live:true,kind:'website-change',publishedAt:now,references:[]});
   }
   const items=mergeItems(previous?.posts||[],newItems,!!cursor);
   const next=!cursor&&previous?.posts?.length>newItems.length?previous.next:response.next||null;
   return cache[conn.id]={connectionId:conn.id,sourceId:source,posts:items,next,revision:randomUUID(),
    websiteFingerprint:fingerprint,profile:{name:response.name||null,portrait:response.portrait||null},
    health:{lastSuccess:now,state:response.profileOnly?'profile-only':'ready',checkedAt:now,count:newItems.length,coverage:response.coverage||null},
    recommendations:items.filter(post=>post.authored).map(Model.recommendation).filter(Boolean)};
  }catch(error){
   if(generation!==cacheGeneration)return null;
   const previous=cache[conn.id];
   return cache[conn.id]={...previous,connectionId:conn.id,sourceId:source,revision:randomUUID(),posts:previous?.posts||[],
    next:previous?.next||null,recommendations:previous?.recommendations||[],health:{state:'error',code:error.code||'unavailable',
     message:error.public?error.message:'Provider unavailable',checkedAt:new Date().toISOString(),lastSuccess:previous?.health?.lastSuccess||null}};
  }
 }
 function imageMatches(data){
  if(Number(data.header?.status)<0)throw fail('Image attribution provider rejected the search','attribution-unavailable');
  return {items:list(data.results).map(result=>{
   const details=result.data||{},urls=[...list(details.ext_urls),details.source].flatMap(value=>{
    try{return [publicURL(value).href]}catch{return []}
   });
   const creator=[details.creator||details.member_name||details.author_name||details.artist].flat().filter(Boolean).join(', ');
   return {title:details.title||details.source||result.header?.index_name,creator,similarity:result.header?.similarity,urls:[...new Set(urls)]};
  })};
 }
 async function imageSearch(input){
  const url=publicURL(input.url).href,key=credentials().SAUCENAO_API_KEY;
  if(!key)return {external:true,links:[{name:'Google Lens',url:'https://lens.google.com/uploadbyurl?url='+encodeURIComponent(url)},{name:'TinEye',url:'https://tineye.com/search?url='+encodeURIComponent(url)}]};
  const params=new URLSearchParams({output_type:'2',api_key:key,url,numres:'12'});
  return imageMatches(await http.json('https://saucenao.com/search.php?'+params,{secret:true}));
 }
 async function imageUpload(file){
  const key=credentials().SAUCENAO_API_KEY;
  if(!key)throw fail('An attribution API key is required for uploaded images','credentials-required',409);
  if(!file||typeof file.arrayBuffer!=='function'||!file.type?.startsWith('image/'))throw fail('Choose an image','invalid-image',400);
  const form=new FormData();
  form.set('api_key',key);form.set('output_type','2');form.set('numres','12');form.set('file',file,file.name||'image');
  return imageMatches(await http.json('https://saucenao.com/search.php',{method:'POST',body:form,secret:true}));
 }
 function configuration(){const keys=credentials();return {reddit:!!(keys.REDDIT_ACCESS_TOKEN||keys.REDDIT_CLIENT_ID&&keys.REDDIT_CLIENT_SECRET),tiktok:!!keys.TIKTOK_ACCESS_TOKEN,linkedin:!!keys.LINKEDIN_ACCESS_TOKEN,instagram:!!(keys.META_ACCESS_TOKEN&&keys.META_INSTAGRAM_ACCOUNT_ID),facebook:!!keys.META_FACEBOOK_ACCESS_TOKEN,youtube:!!keys.YOUTUBE_API_KEY,threads:!!keys.THREADS_ACCESS_TOKEN,x:!!keys.X_BEARER_TOKEN,spotify:!!(keys.SPOTIFY_CLIENT_ID&&keys.SPOTIFY_CLIENT_SECRET),bandsintown:!!keys.BANDSINTOWN_APP_ID,attribution:!!keys.SAUCENAO_API_KEY}}
 function configure(input){const fields={reddit:['REDDIT_CLIENT_ID','REDDIT_CLIENT_SECRET'],tiktok:['TIKTOK_ACCESS_TOKEN'],linkedin:['LINKEDIN_ACCESS_TOKEN'],instagram:['META_ACCESS_TOKEN','META_INSTAGRAM_ACCOUNT_ID'],facebook:['META_FACEBOOK_ACCESS_TOKEN'],youtube:['YOUTUBE_API_KEY'],threads:['THREADS_ACCESS_TOKEN'],x:['X_BEARER_TOKEN'],spotify:['SPOTIFY_CLIENT_ID','SPOTIFY_CLIENT_SECRET'],bandsintown:['BANDSINTOWN_APP_ID'],attribution:['SAUCENAO_API_KEY']}[input.platform];if(!Array.isArray(fields))throw fail('Unknown source provider','invalid-provider',400);const next={...savedKeys};for(const name of fields){const value=input.values?.[name];if(value===undefined||value==='')continue;if(typeof value!=='string'||/[\r\n]/.test(value))throw fail('Invalid provider credential','invalid-credential',400);next[name]=value.trim()}if(!fields.every(name=>next[name]||process.env[name]))throw fail('Enter the required provider credentials','credentials-required',400);fs.mkdirSync(path.dirname(credentialFile),{recursive:true,mode:0o700});fs.writeFileSync(credentialFile,JSON.stringify(next),{mode:0o600});savedKeys=next;return configuration()}
 return {connect,discover,refresh,refreshFollowed,subscribe,cached,backup,restore,imageSearch,imageUpload,bandcampTracks:connectors.bandcampTracks,accountLinks,findIdentity,configuration,configure};
}
const service=createSourceService({cacheFile:process.env.NAV_SOURCES_CACHE_FILE,credentialFile:process.env.NAV_SOURCE_CREDENTIAL_FILE});
async function body(req,unbounded=false){let text='';for await(const chunk of req){text+=chunk;if(!unbounded&&text.length>8*1024*1024)throw fail('Source request too large','invalid-request',413)}try{return JSON.parse(text)}catch{throw fail('Invalid source request','invalid-request',400)}}
async function handleSources(req,res,url){if(!url.pathname.startsWith('/api/sources/'))return false;const route=url.pathname.slice(13);if(!['connect','discover','refresh','cache','image-search','capabilities','configuration','bandcamp-tracks','backup','subscriptions'].includes(route))return handleProfileData(req,res,url);const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))};if(!trustedLocalRequest(req)){reply(403,{error:'Source access is restricted to this computer'});return true}try{if(route==='image-search'&&req.method==='POST'&&/multipart\/form-data/i.test(req.headers['content-type']||'')){const request=new Request('http://localhost/api/sources/image-search',{method:'POST',headers:{'Content-Type':req.headers['content-type']},body:require('node:stream').Readable.toWeb(req),duplex:'half'}),form=await request.formData();reply(200,await service.imageUpload(form.get('image')));return true}if(route==='backup'&&req.method==='GET')reply(200,service.backup());else if(route==='cache'&&req.method==='GET')reply(200,service.cached(JSON.parse(url.searchParams.get('ids')||'[]')));else if(['capabilities','configuration'].includes(route)&&req.method==='GET')reply(200,service.configuration());else if(req.method==='POST'){const input=await body(req,route==='backup');if(route==='backup')reply(200,service.restore(input.items,input.validateOnly===true));else if(route==='bandcamp-tracks')reply(200,await service.bandcampTracks(input.url));else if(route==='configuration')reply(200,service.configure(input));else if(route==='connect')reply(200,await service.connect(input.url));else if(route==='discover')reply(200,await service.discover(input));else if(route==='refresh')reply(200,await service.refresh(input));else if(route==='image-search')reply(200,await service.imageSearch(input));else if(route==='subscriptions')reply(200,service.subscribe(input.sources));else if(route==='cache')reply(200,service.cached(list(input.ids),input.known));else throw fail('Unknown source action','invalid-request',404)}else throw fail('Unsupported method','invalid-request',405)}catch(error){reply(error.status||502,{error:error.public?error.message:'Source request failed',code:error.code||'unavailable'})}return true}
function startSourcePolling(){
 const run=()=>service.refreshFollowed().catch(error=>console.error('Could not refresh followed sources:',error.code||error.name));
 const timer=setInterval(run,60*1000);
 timer.unref();
 run();
 return ()=>clearInterval(timer);
}
module.exports={createSourceService,handleSources,startSourcePolling,mergeItems};
