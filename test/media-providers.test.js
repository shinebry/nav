const {test}=require('node:test'),assert=require('node:assert/strict');const model=require('../media-library-model');const provider=require('../media-providers');
test('HTTP add-on URLs preserve configured paths and reject unsafe transports',()=>{assert.equal(provider.transportURL('stremio://example.org/key/manifest.json'),'https://example.org/key/manifest.json');assert.equal(provider.transportURL('http://127.0.0.1:7777/manifest.json'),'http://127.0.0.1:7777/manifest.json');for(const url of ['javascript:alert(1)','http://example.org/manifest.json','https://user:pass@example.org/manifest.json','https://example.org/configure'])assert.throws(()=>provider.transportURL(url))});
test('resource paths match the HTTP protocol and encode IDs/extras',()=>{assert.equal(provider.resourceURL('https://example.org/config/manifest.json','catalog','movie','top',{search:'A & B',skip:100}),'https://example.org/config/catalog/movie/top/search=A%20%26%20B&skip=100.json');assert.equal(provider.resourceURL('https://example.org/manifest.json','stream','series','tt123:1:2'),'https://example.org/stream/series/tt123%3A1%3A2.json');assert.throws(()=>provider.resourceURL('https://example.org/manifest.json','player','movie','tt123'))});
test('advanced manifest resource scopes use their own ID prefixes',()=>{const m=provider.manifest({id:'test',name:'Test',version:'1.0.0',types:['movie','series'],idPrefixes:['tt'],resources:['meta',{name:'stream',types:['movie'],idPrefixes:['custom:']},{name:'subtitles',types:['series']}],catalogs:[]});assert.ok(provider.supports(m,'meta','series','tt123'));assert.ok(!provider.supports(m,'stream','series','custom:1'));assert.ok(provider.supports(m,'stream','movie','custom:1'));assert.ok(provider.supports(m,'subtitles','series','hash'));assert.ok(!provider.supports(m,'meta','movie','custom:1'))});
test('metadata includes cast and episode organization without rendering HTML',()=>{const meta=provider.normalizeMeta({id:'tt123',type:'series',name:'Test',description:'<b>Plain</b>',cast:['Actor One'],links:[{category:'actor',name:'Actor Two'}],videos:[{id:'tt123:2:3',title:'Episode',season:2,episode:3}],poster:'javascript:alert(1)'});assert.equal(meta.poster,null);assert.equal(meta.description,'Plain');assert.deepEqual(meta.cast.map(p=>p.name),['Actor One','Actor Two']);assert.equal(meta.videos[0].season,2)});
test('file inference and exact matching avoid silently identifying ambiguous media',()=>{const info=model.infer('Test.Show.S02E03.1080p.mkv','video/x-matroska');assert.equal(info.type,'series');assert.equal(info.season,2);assert.equal(info.episode,3);assert.equal(info.title,'Test Show');assert.equal(model.uniqueMatch([{title:'Film',year:'2020'}],'Film.2020.mp4','video/mp4').title,'Film');assert.equal(model.uniqueMatch([{title:'Film'},{title:'Film'}],'Film.mp4','video/mp4'),null)});
test('music and episode groups retain ordering and arbitrary collection names',()=>{const rows=[{title:'Second',album:'Album',disc:1,track:2},{title:'First',album:'Album',disc:1,track:1}];assert.deepEqual(model.group(rows,'album')[0].items.map(i=>i.title),['First','Second']);const item=model.record({provider:'addon',addonKey:'key',id:'tt1',type:'series',title:'Show'});assert.equal(item.kind,'show');assert.equal(item.origin,'addon');assert.equal(item.saved,false);assert.equal(item.discoverOnly,true)});

test('subtitle matching uses the standard OpenSubtitles first/last-block hash',async()=>{const bytes=Buffer.alloc(131072);bytes.writeBigUInt64LE(1n,0);bytes.writeBigUInt64LE(2n,65536);assert.equal(await model.subtitleHash(new Blob([bytes])),'0000000000020003');assert.equal(await model.subtitleHash(new Blob(['too small'])),null)});

test('saving the same universal media ID from different add-ons uses one library identity',()=>{const a=model.record({provider:'addon',addonKey:'one',id:'tt123',type:'movie',title:'Film'}),b=model.record({provider:'cinemeta',id:'tt123',type:'movie',title:'Film'});assert.equal(a.id,b.id);assert.equal(model.infer('song.flac','').kind,'music');assert.equal(model.infer('Show.S01E02.mkv','').kind,'show');assert.equal(model.infer('archive.bin','').kind,'other')});

test('crew credits keep distinct roles and merge safe supporting links',()=>{
 const meta=provider.normalizeMeta({id:'tt123',name:'Film',director:['Film Maker'],writer:['Film Maker'],links:[
  {category:'director',name:'Film Maker',url:'https://example.com/film-maker'},
  {category:'producer',name:'Producer',url:'javascript:alert(1)'}
 ]});
 assert.deepEqual(meta.credits,[
  {name:'Film Maker',role:'Director',url:'https://example.com/film-maker'},
  {name:'Film Maker',role:'Writer',url:null},
  {name:'Producer',role:'Producer',url:null}
 ]);
});

test('stream-only manifests can omit catalogs and declare two separate stream scopes',()=>{
 const manifest=provider.manifest({id:'org.fixture.stream',name:'Streams',version:'1.0.0',types:['movie','series'],resources:[
  {name:'stream',types:['movie'],idPrefixes:['tt']},
  {name:'stream',types:['series'],idPrefixes:['series:']}
 ]});
 assert.deepEqual(manifest.catalogs,[]);
 assert.equal(provider.supports(manifest,'stream','series','series:episode'),true);
 assert.equal(provider.supports(manifest,'stream','series','tt123'),false);
});

test('device stream filters use resolution, release quality, title text and in-app support',()=>{
 const {select}=require('../stream-filters');
 const blu={label:'UHD',details:'Blu-ray HEVC',providerName:'A',kind:'engine'};
 const web={label:'1080p WEB-DL',details:'HDR',providerName:'B',kind:'url'};
 const external={label:'2160p Blu-ray HEVC',providerName:'A',kind:'external'};
 assert.deepEqual(select([web,blu,external],{height:'2160',quality:'Blu-ray',text:'hevc',playable:true}),[blu]);
 assert.deepEqual(select([web,blu],{sort:'resolution'}),[blu,web]);
 assert.deepEqual(select([web,blu],{provider:'B'}),[web]);
});

test('skip markers validate time and duration and use the end for unbounded credits',()=>{
 const {active}=require('../media-markers');
 const data=provider.normalizeMeta({id:'tt123',name:'Film',introOutro:{intro:{from:1000,to:5000,duration:30000},outro:25000}});
 assert.equal(active([data],2,30).end,5);
 assert.equal(active([data],2,60),null);
 assert.equal(active([data],26,30).end,30);
 assert.equal(active([{skipSegments:[{kind:'intro',start:3,end:2}]}],3,30),null);
});

test('official companion archive requests use compact URL arrays and preserve the file selector',()=>{
 const {companionStream}=require('../stremio-companion');
 const {decompressFromEncodedURIComponent}=require('lz-string');
 const stream={zipUrls:['https://media.example/a.zip',['https://media.example/b.zip',50]],fileIdx:2,fileMustInclude:['episode']};
 const url=new URL(companionStream(stream,'http://127.0.0.1:11470'));
 assert.equal(url.pathname,'/zip/create');
 assert.deepEqual(JSON.parse(decompressFromEncodedURIComponent(url.searchParams.get('lz'))),{
  urls:[['https://media.example/a.zip'],['https://media.example/b.zip',50]],fileIdx:2,fileMustInclude:['episode']
 });
 assert.throws(()=>companionStream({zipUrls:['http://127.0.0.1/archive.zip']},'http://127.0.0.1:11470'),/public/);
 assert.throws(()=>companionStream(stream,'https://media.example'),/local/);
});

test('saved music links use official embed origins or a deliberate direct stream',()=>{
 const {source,trustedFrame}=require('../music-links');
 assert.equal(source('https://open.spotify.com/track/abcdef').musicFrame,'https://open.spotify.com/embed/track/abcdef');
 assert.equal(source('https://music.apple.com/us/album/test/123?i=456').musicFrame,'https://embed.music.apple.com/us/album/test/123?i=456');
 assert.equal(source('https://www.deezer.com/en/track/123').musicFrame,'https://widget.deezer.com/widget/dark/track/123');
 assert.equal(source('https://tidal.com/browse/track/123').musicFrame,'https://embed.tidal.com/tracks/123');
 assert.equal(source('https://music.youtube.com/watch?v=abcdefghijk').musicYoutubeId,'abcdefghijk');
 assert.equal(source('https://provider.example/listen',true).sourceURL,'https://provider.example/listen');
 assert.equal(source('https://open.spotify.com.example.org/track/abcdef').musicFrame,undefined);
 assert.equal(trustedFrame('https://open.spotify.com.example.org/embed/'),false);
 assert.throws(()=>source('javascript:alert(1)'));
});

test('timed lyrics win by default while uploaded text and explicit preferences remain available',()=>{
 const model=require('../music-source-model');
 const track={lyrics:'My own plain lyrics',databaseLyrics:'[00:01.000]Timed lyrics'};
 assert.equal(model.lyrics(track),track.databaseLyrics);
 assert.equal(model.lyrics({...track,lyricSource:'file'}),track.lyrics);
 assert.equal(model.lyrics({lyrics:'Plain',lyricSource:'database'}),'Plain');
 assert.deepEqual(model.lyricOptions(track).map(row=>[row.id,row.timed]),[['file',false],['database',true]]);
});

test('album playback choices select the same provider only for matching recordings',()=>{
 const model=require('../music-source-model');
 const track={id:'local',kind:'music',title:'Song',artist:'Artist',album:'Album',blob:true,audioProvider:'Spotify'};
 const provider={...track,id:'spotify',blob:false,providerName:'Spotify',musicFrame:'https://open.spotify.com/embed/track/example'};
 assert.equal(model.chooseAudio(track,[provider]).id,'spotify');
 assert.equal(model.chooseAudio(track,[{...provider,album:'Different'}]).id,'local');
 assert.equal(model.releaseMatch(track,{...provider,title:'Another Song'},'album'),true);
});

test('reuse rights require the exact audio, a matching database license and an artist release statement',async()=>{
 const {verify,license}=require('../music-rights');
 const recording='https://upload.wikimedia.org/example.ogg',artist='https://artist.example/song',database='https://commons.wikimedia.org/wiki/File:Example.ogg';
 const chosen='https://creativecommons.org/licenses/by-nc/4.0/';
 const input={recording,artist,database};
 const json=async()=>({query:{pages:{1:{imageinfo:[{url:recording,mime:'audio/ogg',descriptionurl:database,extmetadata:{
  Artist:{value:'<a href="'+artist+'">Artist</a>'},LicenseUrl:{value:chosen}
 }}]}}}});
 const page=async()=>({text:async()=>'<a rel="license" href="'+chosen+'">License</a><audio src="'+recording+'"></audio>'});
 assert.equal((await verify(input,page,json)).reuse,'Noncommercial reuse only');
 assert.equal((await verify({...input,recording:recording+'?other'},page,json)).status,'unverified');
 assert.equal((await verify(input,async()=>({text:async()=>'<audio src="'+recording+'"></audio>'}),json)).status,'unverified');
 assert.equal(license('https://creativecommons.org/licenses/by/4.0/').reuse,'Commercial reuse permitted');
 assert.equal(license('https://example.org/licenses/by/4.0/'),null);
});

test('release labels require exact edition metadata and reject conflicting records',()=>{
 const {chooseLabels}=require('../music-releases');
 const label={id:'11111111-1111-4111-8111-111111111111',name:'North Window Records'};
 const other={id:'22222222-2222-4222-8222-222222222222',name:'Other label'};
 const release=(candidate,date='2025-05-16',artist='Mira Vale')=>({title:'Evening Lines',date,'track-count':3,
  'artist-credit':[{name:artist}],'label-info':[{label:candidate}]});
 const search={title:'Evening Lines',artist:'Mira Vale',date:'2025-05-16',count:3};
 assert.deepEqual(chooseLabels([release(label),release(other,'2024-01-01'),release(other,undefined,'Different Artist')],search),[label]);
 assert.deepEqual(chooseLabels([release(label),release(other)],search),[]);
 assert.deepEqual(chooseLabels([release(label)],{...search,count:4}),[]);
});

test('music insights reject ambiguous recordings and preserve distinct roles and metrics',()=>{
 const {chooseRecording,creditsFrom,metric}=require('../music-insights');
 const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
 const recording=(id,length)=>({id,title:'Song',length,'artist-credit':[{name:'Artist'}],releases:[{title:'Album'}]});
 const input={title:'Song',artist:'Artist',album:'Album',duration:180000};
 assert.equal(chooseRecording([recording(a,180010),recording(b,215000)],input).id,a);
 assert.equal(chooseRecording([recording(a,180010),recording(b,180000)],input),null);
 const person={id:a,name:'Artist'};
 assert.deepEqual(creditsFrom([{artist:person,type:'composer'},{artist:person,type:'composer'},{artist:person,type:'instrument',attributes:['bass']}]).map(row=>row.role),['composer','instrument · bass']);
 assert.equal(metric('ListenBrainz',null,'scrobbles',''),null);
});

test('song release editions preserve distinct releases, dates, and catalog types',()=>{
 const {releaseEditions}=require('../music-insights');
 const first={id:'11111111-1111-4111-8111-111111111111',title:'A song',date:'2004','release-group':{'primary-type':'Single'}};
 const next={id:'22222222-2222-4222-8222-222222222222',title:'A song (remaster)',date:'2010',disambiguation:'Deluxe edition','release-group':{'primary-type':'Album','secondary-types':['Compilation']}};
 assert.deepEqual(releaseEditions([next,first,first,{id:'invalid',title:'Invalid'}]).map(row=>[row.title,row.kind]),[
  ['A song','Single'],['A song (remaster)','Album · Compilation · Deluxe edition']
 ]);
});
