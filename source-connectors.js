const crypto=require('node:crypto'),cheerio=require('cheerio');
const {XMLParser}=require('fast-xml-parser');
const {createSourceHTTP,publicURL,fail}=require('./source-http');
const Model=require('./source-model');
const hash=value=>crypto.createHash('sha256').update(value).digest('hex').slice(0,24);
const list=value=>value===undefined||value===null?[]:Array.isArray(value)?value:[value];
const absoluteURL=(value,base)=>{if(typeof value!=='string'||!value.trim())return null;try{return publicURL(new URL(value,base)).href}catch{return null}};
const clean=value=>cheerio.load(typeof value==='string'?value:String(value?.['#text']||'')).text().replace(/\s+/g,' ').trim();
function kindForURL(input){const url=publicURL(input),host=url.hostname.replace(/^www\./,''),path=url.pathname;if(['youtube.com','m.youtube.com','youtu.be'].includes(host))return 'youtube';if(host==='bsky.app')return 'bluesky';if(host==='open.spotify.com')return 'spotify';if(['x.com','twitter.com'].includes(host))return 'x';if(host.endsWith('.bandcamp.com'))return 'bandcamp';if(host==='bandsintown.com')return 'bandsintown';if(host==='reddit.com')return 'reddit';if(['threads.net','threads.com','instagram.com','facebook.com','m.facebook.com','tiktok.com','linkedin.com','discord.com'].includes(host))return 'link';if(host.endsWith('.tumblr.com')||host==='tumblr.com'&&/^\/[a-z0-9-]+\/?$/i.test(path))return 'tumblr';if(/^\/@[^/]+/.test(path))return 'mastodon';return /\.(?:rss|xml|atom)(?:$|\/)|\/(?:feed|rss)(?:\/|$)/i.test(path)?'rss':'website'}
const names={x:'X',youtube:'YouTube',community:'YouTube community',bluesky:'Bluesky',spotify:'Spotify',bandcamp:'Bandcamp',bandsintown:'Bandsintown',mastodon:'Mastodon',tumblr:'Tumblr',reddit:'Reddit',rss:'RSS',website:'Website',link:'Profile'};
function connection(url,kind=kindForURL(url)){const original=publicURL(url);if(!Object.hasOwn(names,kind))throw fail('Unknown source connection type','invalid-source',400);const normalized=Model.canonical(url);return {id:hash(kind+':'+normalized),url:kind==='website'?original.href:normalized,kind,platform:kind==='link'?({'x.com':'X','twitter.com':'X','instagram.com':'Instagram','facebook.com':'Facebook','m.facebook.com':'Facebook','tiktok.com':'TikTok','threads.net':'Threads','threads.com':'Threads','linkedin.com':'LinkedIn','discord.com':'Discord'}[new URL(normalized).hostname]||new URL(normalized).hostname):names[kind]||kind,enabled:true}}
function post(connection,item){return {...item,id:'feed:'+connection.id+':'+hash(String(item.id||item.url)),connectionId:connection.id,platform:connection.platform,live:true,publishedAt:item.publishedAt&&Number.isFinite(Date.parse(item.publishedAt))?new Date(item.publishedAt).toISOString():null,title:clean(item.title),text:clean(item.text),image:item.image?absoluteURL(item.image,connection.url):null,references:item.references||[]}}
function parseFeed(xml,endpoint,conn){const data=new XMLParser({ignoreAttributes:false,processEntities:false}).parse(xml),feed=data.feed||data.rss?.channel||data['rdf:RDF'];if(!feed)throw fail('No RSS or Atom feed found','not-a-feed');const entries=list(feed.entry||feed.item||data['rdf:RDF']?.item);const items=entries.map(item=>{const links=list(item.link),enclosures=list(item.enclosure),media=enclosures.find(x=>/^(audio|video)\//.test(x['@_type']||'')),url=typeof item.link==='string'?item.link:links.find(x=>!x['@_rel']||x['@_rel']==='alternate')?.['@_href']||media?.['@_url'];if(!url)return null;let original;try{original=publicURL(new URL(url,endpoint)).href}catch{return null}const markup=item['content:encoded']||item.content?.['#text']||item.content||item.description||item.summary||'',body=cheerio.load(typeof markup==='string'?markup:'');const references=body('a[href]').map((_,a)=>({url:absoluteURL(body(a).attr('href'),original),title:body(a).text().trim()})).get().filter(link=>link.url);const enclosure=list(item.enclosure).find(x=>/^image\//.test(x['@_type']||'')),thumbnail=list(item['media:thumbnail'])[0]||list(item['media:content']).find(x=>/^image\//.test(x['@_type']||''));const image=thumbnail?.['@_url']||enclosure?.['@_url']||body('img[src]').first().attr('src');return post(conn,{id:typeof item.guid==='object'?item.guid['#text']:item.guid||item.id||original,url:original,title:item.title,text:typeof markup==='string'?markup:'',publishedAt:item.published||item.pubDate||item.updated||item['dc:date'],image:image?absoluteURL(image,original):null,references,media:media&&absoluteURL(media['@_url'],original)?{url:absoluteURL(media['@_url'],original),type:media['@_type']}:null,kind:media?.['@_type']?.startsWith('audio/')?'music':media?'videos':undefined})}).filter(Boolean);return {name:clean(feed.title),items}}
function jsonDocuments(html){const $=cheerio.load(html),documents=[];$('script[type="application/ld+json"]').each((_,element)=>{try{documents.push(JSON.parse($(element).text()))}catch{}});return documents}
function walk(value,visit){const queue=[value],seen=new Set();while(queue.length){const node=queue.pop();if(!node||typeof node!=='object'||seen.has(node))continue;seen.add(node);visit(node);for(const child of Object.values(node))if(child&&typeof child==='object')queue.push(child)}}
function hasFeed(response){
 return /rss|atom|feed\+json/i.test(response.type||'')||
  /^\s*(?:<\?xml[^>]*>\s*)?<(?:rss|feed|rdf:RDF)\b/i.test(response.text)||
  (/^\s*\{/.test(response.text)&&/jsonfeed\.org\/version/.test(response.text));
}
function parsePublicFeed(response,conn){
 if(/^\s*\{/.test(response.text)){
  let data;
  try{data=JSON.parse(response.text)}catch{}
  if(!/^https:\/\/jsonfeed\.org\/version\/(?:1|1\.1)$/.test(data?.version||'')||!Array.isArray(data.items))
   throw fail('No RSS, Atom, or JSON Feed found','not-a-feed');
  return {name:data.title,items:data.items.flatMap(item=>{
   const url=absoluteURL(item?.url||item?.external_url,response.url);
   if(!item?.id||!url)return [];
   return [post(conn,{id:item.id,url,title:item.title,text:item.content_text||item.content_html||item.summary,publishedAt:item.date_published||item.date_modified,image:item.image})];
  })};
 }
 return parseFeed(response.text,response.url,conn);
}
function websiteUpdates(response,conn){
 if(response.type&&!/html|text\/plain/i.test(response.type))throw fail('This URL did not return a public webpage','unsupported-page');
 const $=cheerio.load(response.text);
 const page=new URL(response.url);
 const host=url=>url.hostname.replace(/^www\./,'');
 const title=$('title').first().text().trim()||page.hostname;
 if(/\/(?:login|signin|sign-in|challenge)(?:\/|$)/i.test(page.pathname)||$('input[type=password]').length||
    /^(?:just a moment|access denied|attention required|verify you are human)\b/i.test(title))
  throw fail('This page requires login or blocks automated access','access-required');
 const items=new Map();
 function add(value,heading,text,date,image){
  if(!value||typeof heading!=='string'||!heading.trim())return;
  const url=absoluteURL(value,page);
  if(!url||host(new URL(url))!==host(page)||Model.canonical(url)===Model.canonical(page.href))return;
  if(!items.has(Model.canonical(url)))items.set(Model.canonical(url),post(conn,{id:Model.canonical(url),url,title:heading,text,publishedAt:date,image}));
 }
 for(const document of jsonDocuments(response.text))walk(document,node=>{
  if(!list(node['@type']).some(type=>['Article','NewsArticle','BlogPosting','TechArticle','SocialMediaPosting'].includes(String(type).split('/').at(-1))))return;
  const image=list(node.image)[0];
  add(node.url||node.mainEntityOfPage?.['@id'],node.headline||node.name,node.description,node.datePublished||node.dateModified,typeof image==='string'?image:image?.url);
 });
 $('article').each((_,element)=>{
  const article=$(element),heading=article.find('h1,h2,h3,h4').first(),date=article.find('time[datetime]').first();
  const link=heading.closest('a[href]').add(heading.find('a[href]')).first();
  if(!date.length||!link.length)return;
  add(link.attr('href'),heading.text(),article.find('p').first().text(),date.attr('datetime'));
 });
 if(items.size)return {name:title,items:[...items.values()],coverage:'website-articles'};
 $('script,style,template,noscript,nav,header,footer,aside,form,dialog,[hidden],[aria-hidden="true"]').remove();
 const main=$('main,[role="main"]').first();
 const content=(main.length?main:$('body')).text().replace(/\s+/g,' ').trim();
 if(!content)throw fail('The page did not return readable public content','unavailable');
 return {name:title,items:[],coverage:'website-changes',snapshot:{
  fingerprint:hash(title+'\n'+content),
  item:{url:page.href,title:'Page updated: '+title,text:content.slice(0,1200)}
 }};
}
function initialYouTube(html){const $=cheerio.load(html);let result;$('script').each((_,element)=>{if(result)return;const script=$(element).text(),match=/(?:var\s+)?ytInitialData\s*=\s*/.exec(script);if(!match)return;const start=script.indexOf('{',match.index+match[0].length);let depth=0,quote=false,escape=false;for(let i=start;i<script.length;i++){const c=script[i];if(quote){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')quote=false}else if(c==='"')quote=true;else if(c==='{')depth++;else if(c==='}'&&!--depth){try{result=JSON.parse(script.slice(start,i+1))}catch{}break}}});if(!result)throw fail('YouTube did not return public channel data','access-required');return result}
function bandsintownArtistId(value){
 try{
  const url=new URL(value,'https://www.bandsintown.com');
  if(url.hostname.replace(/^www\./,'')!=='bandsintown.com')return null;
  return /^\/a\/(\d+)(?:[-/]|$)/.exec(url.pathname)?.[1]||null;
 }catch{return null}
}
function youtubeIdentity(url){
 const link=new URL(url),host=link.hostname.replace(/^www\./,'');
 const id=host==='youtu.be'?link.pathname.split('/')[1]:host==='youtube.com'?link.searchParams.get('v')||/^\/(?:shorts|live)\/([^/]+)/.exec(link.pathname)?.[1]:null;
 return id?'youtube:'+id:null;
 }
function communityPosts(html,channel,conn){const data=initialYouTube(html),items=[],seen=new Set();let candidates=0;walk(data,node=>{const p=node.backstagePostRenderer||node.postRenderer;if(!p?.postId||seen.has(p.postId))return;candidates++;const author=p.authorEndpoint?.browseEndpoint?.browseId||list(p.authorText?.runs).map(r=>r.navigationEndpoint?.browseEndpoint?.browseId).find(Boolean);if(author!==channel)return;seen.add(p.postId);const text=list(p.contentText?.runs).map(r=>r.text||'').join(''),attachment=p.backstageAttachment||{},video=attachment.videoRenderer?.videoId;const image=attachment.backstageImageRenderer?.image?.thumbnails?.at(-1)?.url;const references=list(p.contentText?.runs).filter(r=>r.navigationEndpoint?.urlEndpoint?.url).map(r=>({title:r.text,url:r.navigationEndpoint.urlEndpoint.url}));items.push(post(conn,{id:p.postId,url:'https://www.youtube.com/post/'+p.postId,text,title:'',publishedAt:null,time:p.publishedTimeText?.simpleText||list(p.publishedTimeText?.runs).map(r=>r.text).join(''),image,mediaIdentity:video?'youtube:'+video:null,references,authored:true}))});if(candidates&&!items.length)throw fail('YouTube post authors could not be verified for this channel','identity-unconfirmed');return items}
function createConnectors(options={}){const http=options.http||createSourceHTTP(options),credentials=options.credentials||(()=>process.env);let spotifyToken=null,redditToken=null;
 async function youtubeAPI(resource,params){
  const key=credentials().YOUTUBE_API_KEY;
  if(!key)throw fail('Set up a YouTube Data API key to track videos when the public feed is unavailable','credentials-required',409);
  return http.json('https://www.googleapis.com/youtube/v3/'+resource+'?'+new URLSearchParams(params),{headers:{'X-Goog-Api-Key':key},secret:true});
 }
 async function youtubeUploads(conn,channel,cursor){
  const data=await youtubeAPI('channels',{part:'snippet,contentDetails',id:channel.id});
  const record=list(data.items).find(item=>item.id===channel.id),playlist=record?.contentDetails?.relatedPlaylists?.uploads;
  if(!playlist)throw fail('YouTube did not return uploads for this channel','invalid-profile',404);
  const params={part:'snippet,contentDetails',playlistId:playlist,maxResults:'50'};
  if(cursor)params.pageToken=cursor;
  const page=await youtubeAPI('playlistItems',params);
  const items=list(page.items).flatMap(item=>{
   const snippet=item.snippet,id=item.contentDetails?.videoId;
   if(!id||snippet?.videoOwnerChannelId!==channel.id||!item.contentDetails?.videoPublishedAt)return [];
   return [post(conn,{id:'yt:video:'+id,url:'https://www.youtube.com/watch?v='+encodeURIComponent(id),title:snippet.title,text:snippet.description,image:snippet.thumbnails?.high?.url||snippet.thumbnails?.default?.url,publishedAt:item.contentDetails.videoPublishedAt,kind:'videos',mediaIdentity:'youtube:'+id,authored:true})];
  });
  return {items,name:record.snippet?.title,portrait:record.snippet?.thumbnails?.default?.url,next:page.nextPageToken||null,coverage:'paginated'};
 }
 async function threadsPosts(conn,url,cursor){
  const username=/^\/@([a-zA-Z0-9._]+)\/?$/.exec(url.pathname)?.[1];
  if(!username)throw fail('Use a Threads profile link','invalid-profile',400);
  const access=credentials().THREADS_ACCESS_TOKEN;
  if(!access)throw fail('A Threads token with public profile discovery access is required','credentials-required',409);
  const params={username,fields:'id,username,text,timestamp,permalink,media_type,media_url,thumbnail_url,shortcode',limit:'25'};
  if(cursor)params.after=cursor;
  const result=await http.json('https://graph.threads.net/v1.0/profile_posts?'+new URLSearchParams(params),{headers:{Authorization:'Bearer '+access},secret:true});
  const items=list(result.data).flatMap(item=>{
   if(!item?.id||item.username?.toLowerCase()!==username.toLowerCase())return [];
   const original=absoluteURL(item.permalink,url.href);
   if(!original) return [];
   const target=new URL(original);
   if(target.protocol!=='https:'||!['threads.net','threads.com'].includes(target.hostname.replace(/^www\./,''))||
      !target.pathname.toLowerCase().startsWith('/@'+username.toLowerCase()+'/post/'))return [];
   return [post(conn,{id:item.id,url:original,text:item.text,publishedAt:item.timestamp,image:item.thumbnail_url||(item.media_type==='IMAGE'?item.media_url:null),authored:true})];
  });
  return {items,name:username,next:result.paging?.next?result.paging.cursors?.after||null:null,coverage:'paginated'};
 }
 async function graphFeed(conn,url,cursor){
  const host=url.hostname.replace(/^(?:www|m)\./,'');
  const path=url.pathname.replace(/\/$/,'');
  const keys=credentials();
  let endpoint,params,normalize,access;
  if(cursor&&!/^[a-zA-Z0-9_+=/-]+$/.test(cursor))throw fail('Invalid Meta cursor','invalid-cursor',400);
  if(host==='instagram.com'){
   const username=/^\/([a-zA-Z0-9._]+)$/.exec(path)?.[1];
   if(!username)throw fail('Use an Instagram professional profile link','invalid-profile',400);
   if(!keys.META_ACCESS_TOKEN||!/^\d+$/.test(keys.META_INSTAGRAM_ACCOUNT_ID||''))
    throw fail('Enter a Meta access token and your connected Instagram professional account ID','credentials-required',409);
   endpoint=keys.META_INSTAGRAM_ACCOUNT_ID;
   access=keys.META_ACCESS_TOKEN;
   params={fields:'business_discovery.username('+username+'){username,media.limit(25)'+(cursor?'.after('+cursor+')':'')+'{id,caption,permalink,timestamp,media_type,media_url,thumbnail_url}}'};
   normalize=data=>{
    const profile=data.business_discovery;
    if(profile?.username?.toLowerCase()!==username.toLowerCase())throw fail('Meta could not confirm this Instagram professional account','identity-unconfirmed');
    return {name:profile.username,...profile.media};
   };
  }else{
   const id=path==='/profile.php'?url.searchParams.get('id'):/^\/(\d+)$/.exec(path)?.[1];
   if(!/^\d+$/.test(id||''))throw fail('Use a Facebook Page link containing its numeric Page ID','invalid-profile',400);
   if(!keys.META_FACEBOOK_ACCESS_TOKEN)throw fail('Enter a Meta token with read access to this Facebook Page','credentials-required',409);
   endpoint=id;
   access=keys.META_FACEBOOK_ACCESS_TOKEN;
   params={fields:'id,name,posts.limit(25)'+(cursor?'.after('+cursor+')':'')+'{id,message,created_time,permalink_url,full_picture}'};
   normalize=data=>{
    if(data.id!==id)throw fail('Meta could not confirm this Facebook Page','identity-unconfirmed');
    return {name:data.name,...data.posts};
   };
  }
  const data=normalize(await http.json('https://graph.facebook.com/v24.0/'+endpoint+'?'+new URLSearchParams(params),{headers:{Authorization:'Bearer '+access},secret:true}));
  const items=list(data.data).flatMap(item=>{
   const original=absoluteURL(item.permalink||item.permalink_url,url.href);
   if(!item.id||!original)return [];
   const target=new URL(original);
   if(target.protocol!=='https:'||target.hostname.replace(/^(?:www|m)\./,'')!==host)return [];
   return [post(conn,{id:item.id,url:original,text:item.caption||item.message,publishedAt:item.timestamp||item.created_time,image:item.thumbnail_url||item.full_picture||(item.media_type==='IMAGE'?item.media_url:null),authored:true})];
  });
  return {items,name:data.name,next:data.paging?.next?data.paging.cursors?.after||null:null,coverage:'paginated'};
 }
 async function activityPubPosts(conn,url,cursor){
  const accept={accept:'application/activity+json, application/ld+json; profile="https://www.w3.org/ns/activitystreams"'};
  const actor=await http.json(url.href,accept);
  const actorURL=absoluteURL(actor.id,url),outbox=absoluteURL(actor.outbox,url);
  const advertised=[actor.id,...list(actor.url).map(link=>typeof link==='string'?link:link?.href)];
  if(!actorURL||!outbox||!advertised.some(link=>Model.canonical(link)===Model.canonical(url.href))||
     new URL(outbox).origin!==new URL(actorURL).origin)
   throw fail('The public ActivityPub account could not be confirmed','identity-unconfirmed');
  const actorOrigin=new URL(actorURL).origin;
  async function page(value){
   const candidate=absoluteURL(typeof value==='string'?value:value?.id,actorURL);
   if(!candidate||new URL(candidate).origin!==actorOrigin)throw fail('Invalid ActivityPub outbox link','invalid-source');
   return http.json(candidate,accept);
  }
  const collection=await page(cursor||outbox);
  const entries=collection.first&&!collection.items&&!collection.orderedItems?
   (typeof collection.first==='string'?await page(collection.first):collection.first):collection;
  const audience='https://www.w3.org/ns/activitystreams#Public';
  const items=list(entries.orderedItems||entries.items).flatMap(activity=>{
   const item=activity?.object,id=item?.id;
   if(activity?.type!=='Create'||!['Note','Article','Page','Video','Image'].includes(item?.type)||
      activity.actor!==actor.id||!list(item.attributedTo).includes(actor.id)||!id)return [];
   if(![...list(item.to),...list(item.cc),...list(activity.to),...list(activity.cc)].includes(audience))return [];
   const original=absoluteURL(item.url||id,actorURL);
   if(!original||new URL(original).origin!==actorOrigin)return [];
   return [post(conn,{id,url:original,title:item.name,text:item.content,publishedAt:item.published,image:item.attachment?.find?.(file=>file.type==='Image')?.url,authored:true})];
  });
  const next=absoluteURL(typeof entries.next==='string'?entries.next:entries.next?.id,actorURL);
  return {items,name:actor.name||actor.preferredUsername,next:next&&new URL(next).origin===actorOrigin?next:null,coverage:'paginated'};
 }
 async function redditAccess(){
  const keys=credentials();
  if(keys.REDDIT_ACCESS_TOKEN)return keys.REDDIT_ACCESS_TOKEN;
  const {REDDIT_CLIENT_ID:id,REDDIT_CLIENT_SECRET:secret}=keys;
  if(!id||!secret)throw fail('Reddit OAuth read access is needed when the public feed is unavailable','credentials-required',409);
  const owner=hash(id+':'+secret);
  if(redditToken?.owner===owner&&redditToken.expiry>Date.now())return redditToken.value;
  const response=await http.json('https://www.reddit.com/api/v1/access_token',{secret:true,method:'POST',headers:{
   Authorization:'Basic '+Buffer.from(id+':'+secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'
  },body:'grant_type=client_credentials&scope=read'});
  if(!response.access_token)throw fail('Reddit did not grant OAuth read access','access-required',403);
  redditToken={owner,value:response.access_token,expiry:Date.now()+Math.max(0,Number(response.expires_in)-30)*1000};
  return redditToken.value;
 }
 async function redditPosts(conn,url,cursor){
  const profile=/^\/(?:user|u)\/([a-z0-9_-]+)(?:\/submitted)?\/?$/i.exec(url.pathname);
  const sub=/^\/r\/([a-z0-9_]+)\/?$/i.exec(url.pathname);
  if(!profile&&!sub)throw fail('Use a Reddit user or subreddit link','invalid-profile',400);
  const token=await redditAccess();
  const listing=profile?'/user/'+profile[1]+'/submitted':'/r/'+sub[1]+'/new';
  const query=new URLSearchParams({limit:'50',raw_json:'1'});
  if(cursor)query.set('after',cursor);
  const result=await http.json('https://oauth.reddit.com'+listing+'?'+query,{headers:{Authorization:'Bearer '+token},secret:true});
  const expected=(profile?.[1]||sub[1]).toLowerCase(),data=result.data;
  const items=list(data?.children).flatMap(({data:item})=>{
   const owner=profile?item?.author:item?.subreddit;
   if(owner?.toLowerCase()!==expected||!item.id||!/^\/r\/[^/]+\/comments\//i.test(item.permalink||''))return [];
   return [post(conn,{id:item.id,url:'https://www.reddit.com'+item.permalink,title:item.title,text:item.selftext,
    publishedAt:item.created_utc?new Date(item.created_utc*1000).toISOString():null,authored:!!profile})];
  });
  return {items,next:data?.after||null,coverage:'paginated'};
 }
 async function tiktokPosts(conn,url,cursor){
  const username=/^\/@([a-zA-Z0-9._]+)\/?$/.exec(url.pathname)?.[1];
  if(!username)throw fail('Use a TikTok profile link','invalid-profile',400);
  const token=credentials().TIKTOK_ACCESS_TOKEN;
  if(!token)throw fail('A TikTok token authorized by this creator with profile and video list access is required','credentials-required',409);
  const config={headers:{Authorization:'Bearer '+token},secret:true};
  const profile=await http.json('https://open.tiktokapis.com/v2/user/info/?fields=open_id,username,display_name',config);
  if(profile.data?.user?.username?.toLowerCase()!==username.toLowerCase())
   throw fail('The TikTok token must belong to the account being followed','identity-unconfirmed');
  const request={max_count:20};
  if(cursor){request.cursor=Number(cursor);if(!Number.isSafeInteger(request.cursor)||request.cursor<0)throw fail('Invalid TikTok cursor','invalid-cursor',400)}
  const result=await http.json('https://open.tiktokapis.com/v2/video/list/?fields=id,title,video_description,share_url,cover_image_url,create_time',
   {...config,method:'POST',headers:{...config.headers,'Content-Type':'application/json'},body:JSON.stringify(request)});
  if(result.error?.code&&result.error.code!=='ok')throw fail('TikTok did not grant access to the video list','access-required',403);
  const items=list(result.data?.videos).filter(video=>/^\d+$/.test(video.id||'')).map(video=>post(conn,{
   id:video.id,url:'https://www.tiktok.com/@'+username+'/video/'+video.id,title:video.title,text:video.video_description,
   image:video.cover_image_url,publishedAt:video.create_time?new Date(video.create_time*1000).toISOString():null,kind:'videos',authored:true
  }));
  return {items,name:profile.data.user.display_name,next:result.data?.has_more&&Number.isSafeInteger(result.data.cursor)?String(result.data.cursor):null,coverage:'paginated'};
 }
 async function linkedinPosts(conn,url,cursor){
  const id=/^\/company\/(\d+)\/?$/.exec(url.pathname)?.[1];
  if(!id)throw fail('Use a LinkedIn organization URL with its numeric ID','invalid-profile',400);
  const token=credentials().LINKEDIN_ACCESS_TOKEN;
  if(!token)throw fail('A LinkedIn token with approved organization social read access is required','credentials-required',409);
  const author='urn:li:organization:'+id,params=new URLSearchParams({q:'author',author,count:'20',sortBy:'LAST_MODIFIED'});
  if(cursor){if(!/^\d+$/.test(cursor))throw fail('Invalid LinkedIn cursor','invalid-cursor',400);params.set('start',cursor)}
  const result=await http.json('https://api.linkedin.com/rest/posts?'+params,{secret:true,headers:{
   Authorization:'Bearer '+token,'LinkedIn-Version':credentials().LINKEDIN_API_VERSION||'202601','X-Restli-Protocol-Version':'2.0.0'
  }});
  const items=list(result.elements).filter(item=>item.author===author&&/^urn:li:(?:share|ugcPost):\d+$/.test(item.id||'')).map(item=>post(conn,{
   id:item.id,url:'https://www.linkedin.com/feed/update/'+item.id+'/',text:item.commentary,
   publishedAt:item.publishedAt?new Date(item.publishedAt).toISOString():null,authored:true
  }));
  const paging=result.paging;
  const next=paging?.links?.some(link=>link.rel==='next')&&Number.isSafeInteger(paging.start)&&Number.isSafeInteger(paging.count)?String(paging.start+paging.count):null;
  return {items,next,coverage:'paginated'};
 }
 async function youtubeChannel(url){const path=new URL(url).pathname,known=/^\/channel\/(UC[\w-]{22})(?:\/|$)/.exec(path);if(known)return {id:known[1],url:'https://www.youtube.com/channel/'+known[1]};const handle=/^\/@([\p{L}\p{N}_.-]+)\/?$/u.exec(path)?.[1];
 if(handle&&credentials().YOUTUBE_API_KEY){
  const data=await youtubeAPI('channels',{part:'snippet',forHandle:'@'+handle});
  const channel=list(data.items).length===1?data.items[0]:null;
  if(!/^UC[\w-]{22}$/.test(channel?.id||''))throw fail('Could not identify this YouTube handle','invalid-profile',404);
  return {id:channel.id,url:'https://www.youtube.com/channel/'+channel.id,name:channel.snippet?.title,portrait:channel.snippet?.thumbnails?.default?.url};
 }
 const {text}=await http.load(url).catch(error=>{
  if(handle&&error.code==='network-unavailable')throw fail('Set up a YouTube Data API key to resolve this handle','credentials-required',409);
  throw error;
 }),$=cheerio.load(text);const id=$('meta[itemprop="channelId"]').attr('content')||/"channelId":"(UC[\w-]{22})"/.exec(text)?.[1]||/"externalId":"(UC[\w-]{22})"/.exec(text)?.[1];if(!id)throw fail('Could not identify this YouTube channel','invalid-profile');return {id,url:'https://www.youtube.com/channel/'+id,name:$('meta[property="og:title"]').attr('content')||'',portrait:$('meta[property="og:image"]').attr('content')||null}}
 async function resolve(input){let conn=connection(input),profile={},links=[];if(conn.kind==='youtube'){profile=await youtubeChannel(conn.url);return {name:profile.name,portrait:profile.portrait,connections:[connection(profile.url,'youtube'),connection(profile.url,'community')],links:[]}}
 if(conn.kind==='link'&&['Threads','Instagram','Facebook','TikTok','LinkedIn'].includes(conn.platform))return {connections:[conn],links:[]};
 if(conn.kind==='website'||conn.kind==='bandcamp'||conn.kind==='bandsintown'||conn.kind==='link'){const response=await http.load(conn.url);const $=cheerio.load(response.text);profile={name:$('meta[property="og:title"]').attr('content')||$('meta[property="og:site_name"]').attr('content')||$('title').text(),portrait:$('meta[property="og:image"]').attr('content')};$('a[rel~="me"][href]').each((_,element)=>{try{links.push({url:publicURL(new URL($(element).attr('href'),response.url)).href,evidence:response.url,method:'rel-me'})}catch{}});for(const document of jsonDocuments(response.text))walk(document,node=>{const own=node.url&&Model.canonical(node.url)===Model.canonical(response.url);if(own)for(const url of list(node.sameAs))try{links.push({url:publicURL(url).href,evidence:response.url,method:'same-as'})}catch{}});if(conn.kind==='website'){
 const feeds=$('link[rel~="alternate"]').filter((_,el)=>/(?:rss|atom|feed\+json)/i.test($(el).attr('type')||'')).map((_,el)=>absoluteURL($(el).attr('href'),response.url)).get().filter(Boolean);
 if(hasFeed(response))conn=connection(response.url,'rss');
 else if(feeds.length)return {...profile,connections:[...new Map(feeds.map(url=>{const feed=connection(url,'rss');return [feed.id,feed]})).values()],links};

 }}
 return {...profile,connections:[conn],links}}
 async function token(){const keys=credentials(),owner=hash((keys.SPOTIFY_CLIENT_ID||'')+':'+(keys.SPOTIFY_CLIENT_SECRET||''));if(spotifyToken?.owner===owner&&spotifyToken?.expires>Date.now())return spotifyToken.value;if(!keys.SPOTIFY_CLIENT_ID||!keys.SPOTIFY_CLIENT_SECRET)throw fail('Spotify API credentials are required','credentials-required',409);const data=await http.json('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:keys.SPOTIFY_CLIENT_ID,client_secret:keys.SPOTIFY_CLIENT_SECRET}).toString()});spotifyToken={owner,value:data.access_token,expires:Date.now()+(data.expires_in-30)*1000};return data.access_token}
 async function fetchConnection(conn,cursor){const url=publicURL(conn.url),offset=Number(cursor)||0;
 const socialHost=url.hostname.replace(/^(?:www|m)\./,'');
 if(socialHost==='tiktok.com'&&['link','mastodon'].includes(conn.kind))return tiktokPosts({...conn,platform:'TikTok'},url,cursor);
 if(socialHost==='linkedin.com'&&conn.kind==='link')return linkedinPosts(conn,url,cursor);
 if(conn.kind==='website'||conn.kind==='link'&&kindForURL(conn.url)==='website'){
  const response=await http.load(conn.url);
  const website={...conn,platform:'Website'};
  if(hasFeed(response))return {...parsePublicFeed(response,website),coverage:'recent'};
  return websiteUpdates(response,website);
 }
 if(['link','mastodon'].includes(conn.kind)&&['instagram.com','facebook.com'].includes(socialHost))
  return graphFeed({...conn,platform:socialHost==='instagram.com'?'Instagram':'Facebook'},url,cursor);
 if(['link','mastodon'].includes(conn.kind)&&['threads.net','threads.com'].includes(url.hostname.replace(/^www\./,'')))return threadsPosts({...conn,platform:'Threads'},url,cursor);
 if(conn.kind==='rss'||conn.kind==='tumblr'||conn.kind==='mastodon'||conn.kind==='reddit'){let endpoint=conn.url;if(conn.kind==='tumblr'){
 const blog=url.hostname.replace(/^www\./,'')==='tumblr.com'?/^\/([a-z0-9-]+)\/?$/i.exec(url.pathname)?.[1]:null;
 endpoint=blog?'https://'+blog+'.tumblr.com/rss':new URL('/rss',url).href;
 }if(conn.kind==='mastodon')endpoint=new URL(url.pathname.replace(/\/$/,'')+'.rss',url).href;if(conn.kind==='reddit'&&!/\.rss$/i.test(url.pathname)){
 const profile=/^\/(?:user|u)\/([a-z0-9_-]+)(?:\/submitted)?\/?$/i.exec(url.pathname);
 endpoint=new URL(profile?'/user/'+profile[1]+'/.rss':url.pathname.replace(/\/$/,'')+'/.rss',url).href;
 }
 if(conn.kind==='reddit'&&cursor)return redditPosts(conn,url,cursor);
 if(conn.kind==='mastodon'&&cursor)return activityPubPosts(conn,url,cursor);
 try{
  const response=await http.load(endpoint);
  return {...parsePublicFeed(response,conn),coverage:'recent'};
 }catch(error){
  if(conn.kind==='mastodon')return activityPubPosts(conn,url);
  if(conn.kind==='reddit'&&/^\/(?:r|user|u)\/[a-z0-9_-]+(?:\/submitted)?\/?$/i.test(url.pathname))return redditPosts(conn,url);
  throw error;
 }}
 if(conn.kind==='youtube'||conn.kind==='community'){const channel=await youtubeChannel(conn.url);if(conn.kind==='youtube'){
 if(cursor)return youtubeUploads(conn,channel,cursor);
 let apiError;
 if(credentials().YOUTUBE_API_KEY){
  try{return await youtubeUploads(conn,channel)}catch(error){apiError=error}
 }
 let response;
 try{response=await http.load('https://www.youtube.com/feeds/videos.xml?channel_id='+channel.id)}
 catch(error){
  if(apiError)throw apiError;
  if(['network-unavailable','access-required'].includes(error.code))return youtubeUploads(conn,channel);
  throw error;
 }
 const feed=parsePublicFeed(response,conn);return {...feed,items:feed.items.map(item=>({...item,kind:'videos',mediaIdentity:youtubeIdentity(item.url)})),coverage:'recent'}}let response;try{response=await http.load(channel.url+'/posts')}catch(error){if(error.status!==404)throw error;response=await http.load(channel.url+'/community')}return {items:communityPosts(response.text,channel.id,conn),coverage:'recent'}}
 if(conn.kind==='bluesky'){const actor=url.pathname.split('/').filter(Boolean)[1];if(!actor)throw fail('Use a Bluesky profile link','invalid-profile');const data=await http.json('https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?'+new URLSearchParams({actor,limit:'50',filter:'posts_no_replies',...(cursor?{cursor}:{})}));return {next:data.cursor||null,items:(data.feed||[]).filter(item=>!item.reason&&item.post?.author&&(item.post.author.handle===actor||item.post.author.did===actor)).map(item=>{const p=item.post,r=p.record,external=p.embed?.external;return post(conn,{id:p.uri,url:'https://bsky.app/profile/'+p.author.did+'/post/'+p.uri.split('/').at(-1),text:r.text,publishedAt:r.createdAt,image:p.embed?.images?.[0]?.fullsize,references:external?[{url:external.uri,title:external.title,image:external.thumb}]:[],quoted:!!r.embed?.record,authored:true})})}}
 if(conn.kind==='x'){const username=url.pathname.split('/').filter(Boolean)[0];if(!/^[a-zA-Z0-9_]{1,15}$/.test(username||''))throw fail('Use an X profile link','invalid-profile');const bearer=credentials().X_BEARER_TOKEN;if(!bearer)throw fail('X API credentials are required','credentials-required',409);const headers={Authorization:'Bearer '+bearer},profile=await http.json('https://api.x.com/2/users/by/username/'+encodeURIComponent(username),{headers});if(!profile.data?.id)throw fail('X profile was not found','invalid-profile');const data=await http.json('https://api.x.com/2/users/'+profile.data.id+'/tweets?'+new URLSearchParams({max_results:'100',exclude:'retweets,replies','tweet.fields':'created_at,entities,referenced_tweets','media.fields':'url,preview_image_url,type',expansions:'attachments.media_keys',...(cursor?{pagination_token:cursor}:{})}),{headers});return {name:profile.data.name,next:data.meta?.next_token||null,items:(data.data||[]).map(tweet=>{const media=(data.includes?.media||[]).find(item=>tweet.attachments?.media_keys?.includes(item.media_key));return post(conn,{id:tweet.id,url:'https://x.com/'+username+'/status/'+tweet.id,text:tweet.text,publishedAt:tweet.created_at,image:media?.type==='photo'?media.url:media?.preview_image_url,authored:true,quoted:tweet.referenced_tweets?.some(reference=>reference.type==='quoted'),references:(tweet.entities?.urls||[]).filter(link=>link.expanded_url).map(link=>({url:link.expanded_url,title:link.title||link.display_url||link.expanded_url}))})})}}
 if(conn.kind==='bandcamp'){const response=await http.load(new URL('/music',url).href),$=cheerio.load(response.text),items=[];$('#music-grid li').each((_,element)=>{const a=$(element).find('a[href]').first(),href=a.attr('href');if(!href||!/^\/(album|track)\//.test(href))return;const target=new URL(href,response.url).href;items.push(post(conn,{id:target,url:target,title:$(element).find('.title').text(),text:'',publishedAt:null,kind:'music',image:$(element).find('img').attr('data-original')||$(element).find('img').attr('src'),role:href.startsWith('/album/')?'Album':'Track',mediaPage:target,mediaIdentity:'bandcamp:'+target}))});if(!items.length&&!$('#music-grid').length)throw fail('Bandcamp did not return a public music page','access-required');return {items,coverage:'catalog'}}
 if(conn.kind==='spotify'){const id=/\/artist\/([a-zA-Z0-9]+)/.exec(url.pathname)?.[1];if(!id)throw fail('Use a Spotify artist link','invalid-profile');const access=await token(),data=await http.json('https://api.spotify.com/v1/artists/'+id+'/albums?'+new URLSearchParams({limit:'50',offset:String(offset),include_groups:'album,single,appears_on,compilation'}),{headers:{Authorization:'Bearer '+access}});return {next:data.next?String(offset+50):null,items:(data.items||[]).filter(item=>item.artists?.some(a=>a.id===id)).map(item=>post(conn,{id:item.id,url:item.external_urls?.spotify,title:item.name,text:'',publishedAt:item.release_date?.length===10?item.release_date:null,date:item.release_date,kind:'music',role:item.album_group||item.album_type,image:item.images?.at(-1)?.url,mediaIdentity:'spotify:album:'+item.id}))}}
 if(conn.kind==='bandsintown'){const id=bandsintownArtistId(url.href);if(!id)throw fail('Use a Bandsintown artist link','invalid-profile');if(credentials().BANDSINTOWN_APP_ID){const data=await http.json('https://rest.bandsintown.com/artists/id_'+id+'/events?'+new URLSearchParams({app_id:credentials().BANDSINTOWN_APP_ID,date:'all'}));return {items:(Array.isArray(data)?data:[]).map(event=>post(conn,{id:event.id,url:event.url,title:event.title||event.venue?.name,text:[event.venue?.name,event.venue?.city,event.venue?.country].filter(Boolean).join(' · '),publishedAt:event.datetime,kind:'events',date:event.datetime,mediaIdentity:'bandsintown:event:'+event.id}))}}const response=await http.load(conn.url),items=[];for(const document of jsonDocuments(response.text))walk(document,node=>{if(!list(node['@type']).includes('Event')||!node.url)return;const performers=list(node.performer);if(!performers.some(person=>bandsintownArtistId(person?.url||person?.['@id'])===id))return;items.push(post(conn,{id:node.url,url:node.url,title:node.name,text:node.location?.name,publishedAt:node.startDate,kind:'events',date:node.startDate,image:typeof node.image==='string'?node.image:null}))});if(!items.length)throw fail('Bandsintown events need an API app ID when public event data is unavailable','credentials-required',409);return {items}}
 return {items:[],profileOnly:true};}
 async function bandcampTracks(value){const url=publicURL(value);if(!url.hostname.endsWith('.bandcamp.com')||!/^\/(album|track)\//.test(url.pathname))throw fail('Use a Bandcamp album or track link','invalid-media',400);const response=await http.load(url.href),$=cheerio.load(response.text),raw=$('script[data-tralbum]').first().attr('data-tralbum');let data;try{data=JSON.parse(raw)}catch{throw fail('Bandcamp did not provide public track data','access-required')};return {items:(data.trackinfo||[]).filter(track=>track.file?.['mp3-128']).map(track=>({id:String(track.track_id||track.id),title:clean(track.title),url:absoluteURL(track.file['mp3-128'],url.href),type:'audio/mpeg',duration:track.duration})).filter(track=>track.url)}}
 return {resolve,fetchConnection,http,youtubeChannel,bandcampTracks};
}
module.exports={absoluteURL,createConnectors,connection,kindForURL,parseFeed,communityPosts,initialYouTube,hash};
