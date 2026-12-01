const cheerio=require('cheerio');

function license(value){
 try{
  const url=new URL(value);
  if(url.hostname.replace(/^www\./,'')!=='creativecommons.org')return null;
  const match=/^\/(?:licenses\/(by(?:-nc)?(?:-sa|-nd)?)|publicdomain\/(zero))\/(\d\.\d)\/?$/.exec(url.pathname);
  if(!match)return null;
  const code=match[1]||match[2];
  return {name:(code==='zero'?'CC0':'CC '+code.toUpperCase())+' '+match[3],code,
   url:'https://creativecommons.org'+url.pathname.replace(/\/?$/,'/'),
   reuse:code.includes('-nc')?'Noncommercial reuse only':'Commercial reuse permitted',
   conditions:[code!=='zero'?'Attribution required':'',code.includes('-sa')?'Share adaptations under the same license':'',code.includes('-nd')?'Only unmodified sharing is permitted':''].filter(Boolean)};
 }catch{return null}
}
const canonical=value=>{try{const url=new URL(value);url.hash='';return url.href.replace(/\/$/,'')}catch{return ''}};
const message=(reason)=>({status:'unverified',reason});
async function verify({recording,artist,database},request,json){
 const wiki=new URL(database);
 if(wiki.origin!=='https://commons.wikimedia.org'||!/^\/wiki\/File:/i.test(wiki.pathname))
  return message('Enter a Wikimedia Commons file page for this recording');
 const title=decodeURIComponent(wiki.pathname.slice('/wiki/'.length));
 const data=await json('https://commons.wikimedia.org/w/api.php?'+new URLSearchParams({
  action:'query',format:'json',prop:'imageinfo',iiprop:'url|mime|extmetadata',titles:title,redirects:'1'
 }));
 const info=Object.values(data.query?.pages||{})[0]?.imageinfo?.[0];
 if(!info?.mime?.startsWith('audio/')||canonical(info.url)!==canonical(recording))
  return message('The database file does not match the current audio URL');
 const metadata=info.extmetadata||{},listed=license(metadata.LicenseUrl?.value);
 if(!listed)return message('The database does not supply a recognized Creative Commons license');
 const credited=cheerio.load([metadata.Artist?.value,metadata.Credit?.value].filter(Boolean).join(' '));
 if(!credited('a[href]').toArray().some(anchor=>canonical(credited(anchor).attr('href'))===canonical(artist)))
  return message('The database does not link this recording to that artist release page');
 const response=await request(artist);
 const page=cheerio.load(await response.text());
 const stated=page('[rel~="license"][href]').toArray().some(anchor=>{
  try{return license(new URL(page(anchor).attr('href'),response.resolvedURL||artist).href)?.url===listed.url}catch{return false}
 });
 const linksRecording=page('a[href],audio[src],source[src]').toArray().some(node=>{
  try{
   const target=canonical(new URL(page(node).attr('href')||page(node).attr('src'),response.resolvedURL||artist).href);
   return [canonical(recording),canonical(wiki.href),canonical(info.descriptionurl)].filter(Boolean).includes(target);
  }catch{return false}
 });
 return stated&&linksRecording?{status:'verified',...listed,recording,artist,database:wiki.href}:message('The artist page does not confirm the same recording and license');
}
module.exports={license,verify};
