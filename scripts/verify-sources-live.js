// Real read-only provider requests; private credentials are never printed or exported.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createSourceService}=require('../source-service'),{createSourceData}=require('../source-data'),{connection}=require('../source-connectors');
const env=process.env;
const youtube='https://www.youtube.com/channel/UCLA_DiR1FfKNvjuUpBHmylQ';
const publicCases=[
 ['RSS','https://github.com/nodejs/node/commits/main.atom','rss'],
 ['Bluesky','https://bsky.app/profile/bsky.app'],
 ['Mastodon','https://mastodon.social/@Mastodon'],
 ['Tumblr','https://www.tumblr.com/staff'],
 ['YouTube videos',env.SOURCE_VERIFY_YOUTUBE_URL||youtube,'youtube'],
 ['YouTube community',env.SOURCE_VERIFY_YOUTUBE_URL||youtube,'community'],
 ['Bandcamp','https://nilsfrahm.bandcamp.com'],
 ['Reddit',env.SOURCE_VERIFY_REDDIT_URL||'https://www.reddit.com/r/programming']
];
const credentialedCases=[
 ['Instagram','instagram','SOURCE_VERIFY_INSTAGRAM_URL'],
 ['Facebook Pages','facebook','SOURCE_VERIFY_FACEBOOK_URL'],
 ['Threads','threads','SOURCE_VERIFY_THREADS_URL','https://www.threads.com/@threads'],
 ['TikTok','tiktok','SOURCE_VERIFY_TIKTOK_URL'],
 ['LinkedIn','linkedin','SOURCE_VERIFY_LINKEDIN_URL'],
 ['Spotify','spotify','SOURCE_VERIFY_SPOTIFY_URL','https://open.spotify.com/artist/'+(env.SOURCE_VERIFY_SPOTIFY_ARTIST||'4dpARuHxo51G3z768sgnrY')],
 ['X','x','SOURCE_VERIFY_X_URL','https://x.com/'+(env.SOURCE_VERIFY_X_USER||'NASA')],
 ['Bandsintown','bandsintown','SOURCE_VERIFY_BANDSINTOWN_URL']
];

(async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'nav-sources-live-'));
 const service=createSourceService({cacheFile:path.join(directory,'cache.json')});
 const configured=service.configuration(),cases=[...publicCases],results=[];
 try{
  for(const [provider,key,variable,fallback] of credentialedCases){
   const url=env[variable]||fallback;
   if(url&&(configured[key]||key==='bandsintown'))cases.push([provider,url]);
   else results.push(configured[key]?{provider,state:'target-required',variable}:{provider,state:'credentials-required'});
  }
  let next=0;
  const workers=Array.from({length:3},async()=>{
   while(next<cases.length){
    const [provider,url,kind]=cases[next++];
    try{
     const {items:[record]}=await service.refresh({sourceId:'live-verification',connections:[connection(url,kind)]});
     const {state,count,code}=record.health;
     results.push({provider,state,count:count||0,...(code?{code}:{})});
    }catch(error){results.push({provider,state:'failed',code:error.code||'unavailable'})}
   }
  });
  workers.push(createSourceData().profile('Q42').then(profile=>{
   results.push({provider:'Wikidata',state:profile.id==='Q42'?'ready':'failed'});
  }).catch(error=>results.push({provider:'Wikidata',state:'failed',code:error.code||'unavailable'})));
  await Promise.all(workers);
  results.push({provider:'Image attribution',state:configured.attribution?'image-required':'credentials-required'});
  results.sort((a,b)=>a.provider.localeCompare(b.provider));
  console.log(JSON.stringify({checkedAt:new Date().toISOString(),results},null,2));
  if(results.some(result=>['error','failed'].includes(result.state)))process.exitCode=1;
 }finally{fs.rmSync(directory,{recursive:true,force:true})}
})().catch(()=>{console.error('Live verification failed');process.exitCode=1});
