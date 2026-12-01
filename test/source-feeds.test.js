const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Model=require('../source-model'),{connection,parseFeed,communityPosts,createConnectors}=require('../source-connectors'),{createSourceService}=require('../source-service'),{publicURL}=require('../source-http');
const rss=`<rss><channel><title>Artist</title><item><guid>one</guid><title>A release</title><link>https://artist.example/post/1</link><pubDate>Mon, 16 Nov 2026 10:00:00 GMT</pubDate><description><![CDATA[<p>A real public update.</p><a href="https://music.example/album">An album</a><a href="javascript:bad">Bad</a><img src="/cover.jpg">]]></description></item></channel></rss>`;
test('RSS is normalized with stable IDs, safe references and exact original links',()=>{const conn=connection('https://artist.example/feed','rss'),feed=parseFeed(rss,conn.url,conn);assert.equal(feed.items.length,1);assert.equal(feed.items[0].url,'https://artist.example/post/1');assert.equal(feed.items[0].publishedAt,'2026-11-16T10:00:00.000Z');assert.equal(feed.items[0].references.length,1);assert.equal(feed.items[0].image,'https://artist.example/cover.jpg');assert.equal(parseFeed(rss,conn.url,conn).items[0].id,feed.items[0].id);assert.throws(()=>publicURL('http://127.0.0.1/private'))});
test('YouTube community parsing retains only the exact channel author and original post URL',()=>{const channel='UC'+'a'.repeat(22),data={contents:[{backstagePostRenderer:{postId:'one',authorEndpoint:{browseEndpoint:{browseId:channel}},contentText:{runs:[{text:'I recommend this album. '},{text:'Album',navigationEndpoint:{urlEndpoint:{url:'https://music.example/album'}}}]}}},{backstagePostRenderer:{postId:'two',authorEndpoint:{browseEndpoint:{browseId:'someone-else'}},contentText:{runs:[{text:'Other person'}]}}}]};const posts=communityPosts('<script>var ytInitialData = '+JSON.stringify(data)+';</script>',channel,connection('https://www.youtube.com/channel/'+channel,'community'));assert.equal(posts.length,1);assert.equal(posts[0].url,'https://www.youtube.com/post/one');assert.equal(posts[0].authored,true);assert.equal(Model.recommendation(posts[0]).evidence.quote,'I recommend this album. Album');assert.throws(()=>communityPosts('<html>Sign in</html>',channel,{}))});
test('Bluesky excludes reposts and retains explicit recommendations with proof',async()=>{const connectors=createConnectors({http:{json:async()=>({feed:[{post:{uri:'at://did:plc:one/app.bsky.feed.post/id',author:{handle:'artist.example',did:'did:plc:one'},record:{text:'I recommend this wonderful album.',createdAt:'2026-11-16T10:00:00Z'},embed:{external:{uri:'https://music.example/a',title:'Album'}}}},{reason:{type:'repost'},post:{}}]} )}});const result=await connectors.fetchConnection(connection('https://bsky.app/profile/artist.example'));assert.equal(result.items.length,1);assert.equal(Model.recommendation(result.items[0]).title,'Album')});
test('Bandcamp uses public album/track entries rather than unrelated page recommendations',async()=>{const connectors=createConnectors({http:{load:async()=>({url:'https://artist.bandcamp.com/music',text:'<ol id="music-grid"><li><a href="/album/one"><span class="title">One</span><img src="https://img.example/a.jpg"></a></li></ol><a href="https://other.bandcamp.com/album/two">Recommended</a>'})}});const result=await connectors.fetchConnection(connection('https://artist.bandcamp.com'));assert.equal(result.items.length,1);assert.equal(result.items[0].title,'One');assert.equal(result.items[0].kind,'music')});
test('Spotify requires credentials and only returns the exact credited artist with paging',async()=>{const http={json:async url=>url.includes('/api/token')?{access_token:'fixture-token',expires_in:3600}:{next:'next',items:[{id:'one',name:'Album',artists:[{id:'artist'}],external_urls:{spotify:'https://open.spotify.com/album/one'},album_type:'album'},{id:'other',artists:[{id:'other'}]}]}};const missing=createConnectors({http,credentials:()=>({})});await assert.rejects(()=>missing.fetchConnection(connection('https://open.spotify.com/artist/artist')),/credentials/);const connected=createConnectors({http,credentials:()=>({SPOTIFY_CLIENT_ID:'fixture-id',SPOTIFY_CLIENT_SECRET:'fixture-secret'})});const result=await connected.fetchConnection(connection('https://open.spotify.com/artist/artist'));assert.equal(result.items.length,1);assert.equal(result.next,'50')});
test('Bandsintown only imports structured events assigned to the exact artist',async()=>{const documents=[{'@type':'Event',name:'Their concert',url:'https://bandsintown.com/e/one',performer:{url:'https://www.bandsintown.com/a/42'},startDate:'2026-12-01T20:00:00Z'},{'@type':'Event',name:'Nearby recommendation',url:'https://bandsintown.com/e/two',performer:{url:'https://www.bandsintown.com/a/420'}}];const connectors=createConnectors({credentials:()=>({}),http:{load:async()=>({text:'<script type="application/ld+json">'+JSON.stringify(documents)+'</script>'})}});const result=await connectors.fetchConnection(connection('https://www.bandsintown.com/a/42'));assert.equal(result.items.length,1);assert.equal(result.items[0].title,'Their concert')});
test('duplicate stacks preserve variants, separate people/time windows, and respect manual splits',()=>{const first={id:'a',source:'person',platform:'Bluesky',text:'The same sufficiently long public update.',title:'',url:'https://bsky.app/post/one',publishedAt:'2026-11-16T10:00:00Z'},second={...first,id:'b',platform:'RSS',url:'https://artist.example/post/two'};assert(Model.duplicate(first,second));assert(!Model.duplicate(first,{...second,source:'other'}));assert(!Model.duplicate(first,{...second,publishedAt:'2025-01-01T00:00:00Z'}));assert.equal(Model.stacks([first,second])[0].variants.length,2);assert.equal(Model.stacks([first,second],{separate:['b']}).length,2);assert.equal(Model.stacks([first,{...second,text:'Different'}],{groups:[['a','b']]}).length,1)});
test('recommendation detection never infers endorsements from praise, reposts or negative advice',()=>{const base={id:'a',authored:true,url:'https://artist.example/post',text:'I recommend this album.',references:[{url:'https://music.example/album',title:'Album'}]};assert(Model.recommendation(base));for(const patch of [{text:'Great album.'},{authored:false},{text:'I recommend avoiding this album.'},{repost:true},{quoted:true}])assert.equal(Model.recommendation({...base,...patch}),null)});
test('refresh replaces changed items, preserves last good results on errors and writes no credential values in status',async t=>{const directory=fs.mkdtempSync(path.join(os.tmpdir(),'nav-sources-test-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));let text='old',unavailable=false;const c=connection('https://artist.example/feed','rss');const service=createSourceService({cacheFile:path.join(directory,'cache.json'),credentialFile:path.join(directory,'credentials.json'),connectors:{fetchConnection:async()=>{if(unavailable)throw Error('unavailable');return {items:[{id:'one',text,url:'https://artist.example/one'}]}}}});await service.refresh({sourceId:'person',connections:[c]});text='new';assert.equal((await service.refresh({sourceId:'person',connections:[c]})).items[0].posts[0].text,'new');unavailable=true;const failed=(await service.refresh({sourceId:'person',connections:[c]})).items[0];assert.equal(failed.posts[0].text,'new');assert.equal(failed.health.state,'error');const configured=service.configure({platform:'spotify',values:{SPOTIFY_CLIENT_ID:'fixture-id',SPOTIFY_CLIENT_SECRET:'fixture-secret'}});assert.equal(configured.spotify,true);assert(!JSON.stringify(configured).includes('fixture-secret'));assert.equal(fs.statSync(path.join(directory,'credentials.json')).mode&0o777,0o600)});
test('name-only discovery is a candidate, not a verified identity match',async t=>{const directory=fs.mkdtempSync(path.join(os.tmpdir(),'nav-identity-test-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));const service=createSourceService({cacheFile:path.join(directory,'cache'),credentialFile:path.join(directory,'keys'),http:{json:async()=>({results:{bindings:[]}})},data:{lookup:async()=>({items:[{id:'Q42',name:'Same name'}]}),entity:async()=>({id:'Q42',claims:{}}),accounts:()=>['https://another-person.example']}});const result=await service.findIdentity(['https://artist.example'],'Same name');assert.equal(result.id,undefined);assert.deepEqual(result.candidates,['Q42'])});
test('YouTube Topic grouping requires matching Wikidata and MusicBrainz channel evidence',async t=>{const directory=fs.mkdtempSync(path.join(os.tmpdir(),'nav-topic-test-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));const url='https://www.youtube.com/channel/UC'+'a'.repeat(22),mbid='12345678-1234-1234-1234-123456789012';let corroborated=true;const service=createSourceService({cacheFile:path.join(directory,'cache'),credentialFile:path.join(directory,'keys'),http:{json:async()=>({relations:corroborated?[{type:'youtube',url:{resource:url}}]:[]})},data:{entity:async()=>({id:'Q42',claims:{P434:[{mainsnak:{datavalue:{value:mbid}}}]}}),accounts:()=>[url],profile:async()=>({id:'Q42'})},connectors:{resolve:async()=>({connections:[connection(url,'youtube'),connection(url,'community')],links:[]}),fetchConnection:async()=>({name:'Artist - Topic',items:[]})}});const first=await service.discover({wikidataId:'Q42',urls:[]});assert(first.connections.find(c=>c.kind==='youtube').verified);corroborated=false;const second=await service.discover({wikidataId:'Q42',urls:[]});assert.equal(second.connections.find(c=>c.kind==='youtube').enabled,false)});
test('large source histories are not truncated and near-matches remain separate',()=>{const rows=Array.from({length:2500},(_,i)=>({id:String(i),source:'one',platform:'RSS',url:'https://artist.example/'+i,text:'A distinct public update number '+i,publishedAt:'2026-11-18T00:00:00Z'}));assert.equal(Model.stacks(rows).length,2500);assert.equal(Model.stacks([{...rows[0],platform:'One'},{...rows[0],id:'other',platform:'Two',url:'https://other.example',text:'A distinct public update number zero'}]).length,2)});
test('X requires an API token and excludes inferred endorsements from quoted posts',async()=>{let calls=0;const http={json:async url=>{calls++;return url.includes('/by/username/')?{data:{id:'42',name:'Artist'}}:{data:[{id:'tweet',text:'I recommend this book.',created_at:'2026-11-18T00:00:00Z',referenced_tweets:[{type:'quoted'}],entities:{urls:[{expanded_url:'https://books.example/one',display_url:'Book'}]}}]}}};const connector=createConnectors({http,credentials:()=>({X_BEARER_TOKEN:'fixture-token'})});const result=await connector.fetchConnection(connection('https://x.com/artist'));assert.equal(calls,2);assert.equal(result.items.length,1);assert.equal(Model.recommendation(result.items[0]),null)});
test('podcast feeds without a separate post page retain their playable enclosure',()=>{const conn=connection('https://podcast.example/feed','rss'),feed=parseFeed('<rss><channel><item><guid>episode</guid><title>Episode</title><enclosure url="https://media.example/episode.mp3" type="audio/mpeg"/></item></channel></rss>',conn.url,conn);assert.equal(feed.items.length,1);assert.equal(feed.items[0].kind,'music');assert.equal(feed.items[0].media.url,'https://media.example/episode.mp3')});
test('Bandcamp playback only exposes public stream files offered by the artist',async()=>{const data={trackinfo:[{track_id:1,title:'Public track',file:{'mp3-128':'https://audio.example/one.mp3'}},{track_id:2,title:'Unavailable track',file:null}]};const html='<script data-tralbum="'+JSON.stringify(data).replace(/"/g,'&quot;')+'"></script>';const connector=createConnectors({http:{load:async()=>({text:html})}});const tracks=await connector.bandcampTracks('https://artist.bandcamp.com/album/one');assert.equal(tracks.items.length,1);assert.equal(tracks.items[0].title,'Public track');await assert.rejects(()=>connector.bandcampTracks('https://another.example/album/one'),/Bandcamp/)});
test('uploaded-image attribution requires credentials and never returns credentials',async t=>{const directory=fs.mkdtempSync(path.join(os.tmpdir(),'nav-attribution-test-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));let uploaded=false;const service=createSourceService({cacheFile:path.join(directory,'cache'),credentialFile:path.join(directory,'keys'),http:{json:async(url,options)=>{uploaded=options.body.get('file').name==='owned.svg';return {header:{status:0},results:[{header:{index_name:'Artwork'},data:{creator:'Creator',ext_urls:['https://artist.example/original','javascript:bad']}}]}}}});const image=new File(['<svg/>'],'owned.svg',{type:'image/svg+xml'});await assert.rejects(()=>service.imageUpload(image),/API key/);service.configure({platform:'attribution',values:{SAUCENAO_API_KEY:'fixture-attribution-key'}});const result=await service.imageUpload(image);assert(uploaded);assert.deepEqual(result.items[0].urls,['https://artist.example/original']);assert(!JSON.stringify(result).includes('fixture-attribution-key'))});

test('conflicting authoritative identities stay separate',async()=>{
 const service=createSourceService({http:{json:async()=>({results:{bindings:[{person:{value:'https://www.wikidata.org/entity/Q43'}}]}})}});
 const result=await service.findIdentity(['https://www.wikidata.org/wiki/Q42','https://open.spotify.com/artist/other']);
 assert.deepEqual(result,{candidates:['Q42','Q43']});
});

test('site discovery offers distinct valid feeds and gives websites without feeds stable connection IDs',async()=>{
 let text='<link rel="alternate" type="application/rss+xml" href="/news"><link rel="alternate" type="application/atom+xml" href="/podcast"><link rel="alternate" type="application/atom+xml" href="/news"><link rel="alternate" type="application/rss+xml" href="file:///etc/passwd">';
 const url='https://artist.example';
 const connectors=createConnectors({http:{load:async()=>({url,text,type:'text/html'})}});
 assert.deepEqual((await connectors.resolve(url)).connections.map(c=>c.url),[url+'/news',url+'/podcast']);
 text='<title>Artist</title>';
 const site=(await connectors.resolve(url)).connections[0];
 assert.equal(site.id,connection(url,'website').id);
 assert.equal(site.kind,'website');
});

test('YouTube Data API resolves handles and pages only exact-channel uploads',async()=>{
 const channel='UC'+'a'.repeat(22),credentials=()=>({YOUTUBE_API_KEY:'test-key'});
 const http={json:async(value,config)=>{
  const url=new URL(value);
  assert.equal(url.hostname,'www.googleapis.com');
  assert.equal(config.headers['X-Goog-Api-Key'],'test-key');
  assert.equal(config.secret,true);
  assert(!value.includes('test-key'));
  if(url.pathname.endsWith('/channels'))return {items:[{id:channel,snippet:{title:'Artist'},contentDetails:{relatedPlaylists:{uploads:'uploads'}}}]};
  assert.equal(url.searchParams.get('pageToken'),'current');
  return {nextPageToken:'next',items:[channel,'other'].map(videoOwnerChannelId=>({
   snippet:{videoOwnerChannelId,title:'Video'},contentDetails:{videoId:videoOwnerChannelId,videoPublishedAt:'2026-11-16T10:00:00Z'}
  }))};
 }};
 const connectors=createConnectors({http,credentials});
 const result=await connectors.resolve('https://www.youtube.com/@artist');
 assert.equal(result.connections[0].url,'https://youtube.com/channel/'+channel);
 const page=await connectors.fetchConnection(result.connections[0],'current');
 assert.equal(page.items.length,1);
 assert.equal(page.items[0].mediaIdentity,'youtube:'+channel);
 assert.equal(page.next,'next');
});

test('Threads profile discovery keeps posts and original links from the requested account',async()=>{
 const url='https://www.threads.net/@artist',conn=connection(url);
 const http={json:async(value,config)=>{
  const endpoint=new URL(value);
  assert.equal(endpoint.pathname,'/v1.0/profile_posts');
  assert.equal(endpoint.searchParams.get('username'),'artist');
  assert.equal(endpoint.searchParams.get('after'),'current');
  assert.equal(config.headers.Authorization,'Bearer test-token');
  return {data:[
   {id:'1',username:'Artist',permalink:'https://www.threads.com/@Artist/post/one',text:'A public post'},
   {id:'2',username:'different',permalink:'https://www.threads.com/@different/post/two'},
   {id:'3',username:'Artist',permalink:'https://www.threads.com/@different/post/three'}
  ],paging:{next:'https://provider.example/next',cursors:{after:'next'}}};
 }};
 const missing=createConnectors({http,credentials:()=>({})});
 await assert.rejects(()=>missing.fetchConnection(conn),error=>error.code==='credentials-required');
 const connectors=createConnectors({http,credentials:()=>({THREADS_ACCESS_TOKEN:'test-token'})});
 const result=await connectors.fetchConnection(conn,'current');
 assert.equal(result.items.length,1);
 assert.equal(result.items[0].platform,'Threads');
 assert.equal(result.items[0].url,'https://www.threads.com/@Artist/post/one');
 assert.equal(result.next,'next');
});

test('Meta connectors require an exact Instagram professional account or numeric Facebook Page',async()=>{
 const connectors=createConnectors({
  credentials:()=>({META_ACCESS_TOKEN:'instagram-token',META_INSTAGRAM_ACCOUNT_ID:'100',META_FACEBOOK_ACCESS_TOKEN:'facebook-token'}),
  http:{json:async(value,config)=>{
   const url=new URL(value);
   assert.equal(url.host,'graph.facebook.com');
   assert.equal(config.secret,true);
   if(url.pathname.endsWith('/100')){
    assert.equal(config.headers.Authorization,'Bearer instagram-token');
    assert.match(url.searchParams.get('fields'),/business_discovery.username\(artist\)/);
    return {business_discovery:{username:'artist',media:{data:[{id:'1',caption:'New post',permalink:'https://www.instagram.com/p/one/'}]}}};
   }
   assert.equal(url.pathname,'/v24.0/200');
   assert.equal(config.headers.Authorization,'Bearer facebook-token');
   return {id:'200',name:'Page',posts:{data:[{id:'200_2',message:'New post',permalink_url:'https://www.facebook.com/200/posts/2'}]}};
  }}
 });
 const instagram=await connectors.fetchConnection(connection('https://instagram.com/artist'));
 const facebook=await connectors.fetchConnection(connection('https://facebook.com/profile.php?id=200'));
 assert.equal(instagram.items[0].platform,'Instagram');
 assert.equal(facebook.items[0].platform,'Facebook');
 await assert.rejects(()=>connectors.fetchConnection(connection('https://facebook.com/page-name')),error=>error.code==='invalid-profile');
});

test('a source server restart resumes followed feeds and ignores removed subscriptions',async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'nav-subscriptions-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const conn=connection('https://artist.example/feed','rss'),calls=[];
 const options={cacheFile:path.join(directory,'cache'),connectors:{fetchConnection:async source=>{
  calls.push(source.id);
  return {items:[]};
 }}};
 const service=createSourceService(options);
 service.subscribe([{id:'followed',connections:[conn]}]);
 const restarted=createSourceService(options);
 await restarted.refreshFollowed();
 assert.deepEqual(calls,[conn.id]);
 await restarted.refreshFollowed();
 assert.equal(calls.length,1);
 const cached=restarted.cached([conn.id]).items[0];
 assert.deepEqual(restarted.cached([conn.id],{[conn.id]:cached.revision}).items,[]);
 restarted.subscribe([]);
 await createSourceService(options).refreshFollowed(Date.now()+20*60*1000);
 assert.equal(calls.length,1);
});

test('page monitoring baselines readable text and reports real changes once across retries and restarts',async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'nav-websites-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const url='https://artist.example/news',conn=connection(url);
 let text='<title>Artist updates</title><nav>Nav</nav><main>First announcement</main>',unavailable=false;
 const http={load:async()=>{if(unavailable)throw Error('unavailable');return {url,text,type:'text/html'}}};
 const options={cacheFile:path.join(directory,'cache'),http};
 let service=createSourceService(options);
 const fetch=async()=> (await service.refresh({sourceId:'artist',connections:[conn]})).items[0];
 assert.deepEqual((await fetch()).posts,[]);
 text=text.replace('Nav','Menu');
 assert.deepEqual((await fetch()).posts,[]);
 unavailable=true;
 await fetch();
 unavailable=false;
 service=createSourceService(options);
 text=text.replace('First','Second');
 let record=await fetch();
 assert.equal(record.posts.length,1);
 assert.equal(record.posts[0].kind,'website-change');
 assert.equal(record.posts[0].text,'Second announcement');
 assert.equal(record.posts[0].url,url);
 assert.equal((await fetch()).posts.length,1);
 text=text.replace('Second','First');
 record=await fetch();
 assert.equal(Model.stacks(record.posts).length,2);
});

test('website tracking imports same-site articles and JSON feeds without mistaking login pages for updates',async()=>{
 const url='https://artist.example/news',conn=connection(url);
 let response={url,type:'text/html',text:`<main><article><h2><a href="/one">First post</a></h2><time datetime="2026-11-30">Today</time></article>
   <article><h2><a href="https://other.example/two">An ad</a></h2><time datetime="2026-11-30">Today</time></article></main>`};
 const connector=createConnectors({http:{load:async()=>response}});
 assert.deepEqual((await connector.fetchConnection(conn)).items.map(post=>post.url),['https://artist.example/one']);
 response={url,type:'application/feed+json',text:JSON.stringify({version:'https://jsonfeed.org/version/1.1',items:[
  {id:'two',url:'/two',title:'Second post',content_text:'New'}
 ]})};
 assert.equal((await connector.fetchConnection(conn)).items[0].url,'https://artist.example/two');
 response={url,type:'text/html',text:'<title>Sign in</title><form><input type="password"></form>'};
 await assert.rejects(()=>connector.fetchConnection(conn),error=>error.code==='access-required');
});

test('Reddit switches from a broken public feed to the official exact-account listing',async()=>{
 const conn=connection('https://www.reddit.com/u/artist'),connectors=createConnectors({
  credentials:()=>({REDDIT_ACCESS_TOKEN:'test-oauth-token'}),
  http:{load:async()=>{throw Error('unavailable')},json:async(value,config)=>{
   const endpoint=new URL(value);
   assert.equal(endpoint.href.startsWith('https://oauth.reddit.com/user/artist/submitted?'),true);
   assert.equal(config.headers.Authorization,'Bearer test-oauth-token');
   return {data:{after:'next',children:['artist','someone-else'].map((author,index)=>({data:{id:String(index),author,permalink:'/r/music/comments/'+index+'/post'}}))}};
  }}
 });
 const page=await connectors.fetchConnection(conn);
 assert.equal(page.items.length,1);
 assert.equal(page.next,'next');
});

test('ActivityPub fallback imports only the exact actor’s public posts',async()=>{
 const url='https://fediverse.example/@artist',actor='https://fediverse.example/users/artist',outbox=actor+'/outbox',conn=connection(url);
 const publicAudience='https://www.w3.org/ns/activitystreams#Public';
 const create=(suffix,author,audience)=>({type:'Create',actor:author,object:{
  type:'Note',id:actor+'/posts/'+suffix,attributedTo:author,to:[audience],content:'Update'
 }});
 const connectors=createConnectors({http:{
  load:async()=>{throw Error('no RSS')},
  json:async uri=>uri===url?{id:actor,url,outbox}:{first:{orderedItems:[
   create('visible',actor,publicAudience),create('private',actor,actor+'/followers'),create('other',actor+'2',publicAudience)
  ]}}
 }});
 const feed=await connectors.fetchConnection(conn);
 assert.deepEqual(feed.items.map(item=>item.url),[actor+'/posts/visible']);
});

test('TikTok and LinkedIn connectors verify their authenticated account or organization',async()=>{
 const connector=createConnectors({
  credentials:()=>({TIKTOK_ACCESS_TOKEN:'creator-token',LINKEDIN_ACCESS_TOKEN:'org-token'}),
  http:{json:async(value,config)=>{
   const url=new URL(value);
   if(url.hostname==='open.tiktokapis.com'){
    assert.equal(config.headers.Authorization,'Bearer creator-token');
    if(url.pathname.includes('/user/info'))return {data:{user:{username:'artist'}}};
    assert.equal(config.method,'POST');
    return {data:{videos:[{id:'123',title:'A video'}]}};
   }
   assert.equal(config.headers.Authorization,'Bearer org-token');
   assert.equal(url.searchParams.get('author'),'urn:li:organization:42');
   return {elements:[{id:'urn:li:share:1',author:'urn:li:organization:42'},{id:'urn:li:share:2',author:'urn:li:organization:43'}]};
  }}
 });
 const tiktok=await connector.fetchConnection(connection('https://www.tiktok.com/@artist'));
 assert.equal(tiktok.items[0].url,'https://www.tiktok.com/@artist/video/123');
 await assert.rejects(()=>connector.fetchConnection(connection('https://www.tiktok.com/@other')),error=>error.code==='identity-unconfirmed');
 const linkedin=await connector.fetchConnection(connection('https://www.linkedin.com/company/42'));
 assert.deepEqual(linkedin.items.map(item=>item.url),['https://www.linkedin.com/feed/update/urn:li:share:1/']);
});

test('Reddit app credentials are exchanged once and reused for authorized refreshes',async()=>{
 let exchanges=0;
 const connector=createConnectors({
  credentials:()=>({REDDIT_CLIENT_ID:'app',REDDIT_CLIENT_SECRET:'secret'}),
  http:{load:async()=>{throw Error('RSS unavailable')},json:async(uri,config)=>{
   if(new URL(uri).hostname==='www.reddit.com'){
    exchanges++;
    assert.equal(config.body,'grant_type=client_credentials&scope=read');
    assert.equal(config.secret,true);
    return {access_token:'issued-token',expires_in:3600};
   }
   assert.equal(config.headers.Authorization,'Bearer issued-token');
   return {data:{children:[]}};
  }}
 });
 const conn=connection('https://www.reddit.com/r/programming');
 await connector.fetchConnection(conn);
 await connector.fetchConnection(conn);
 assert.equal(exchanges,1);
});
