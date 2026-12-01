const {compressToEncodedURIComponent}=require('lz-string');
const {publicURL}=require('./source-http');

const archiveTypes={'rarUrls':'rar','zipUrls':'zip','7zipUrls':'7zip','tgzUrls':'tgz','tarUrls':'tar'};

function companionStream(stream,base){
 const archive=Object.keys(archiveTypes).find(key=>Array.isArray(stream[key])&&stream[key].length);
 const nzb=stream.nzbUrl||stream.nzbUrls?.length;
 const ftp=/^ftps?:\/\//i.test(stream.url||'');
 if(!archive&&!nzb&&!ftp)return null;
 if(!base)throw Error('This source needs the Stremio streaming server on the Nav host');
 const server=new URL(base);
 if(server.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(server.hostname)||server.username||server.password||server.search||server.hash||server.pathname!=='/')
  throw Error('Use a local HTTP Stremio streaming server URL');
 const endpoint=(path,data)=>{
  const result=new URL(path,server);
  result.searchParams.set('lz',compressToEncodedURIComponent(JSON.stringify(data)));
  return result.href;
 };
 function sourceURL(value,protocols){
  const url=new URL(value);
  if(!protocols.includes(url.protocol)||url.hash)throw Error('Unsupported source URL');
  publicURL('https://'+url.host);
  if(['http:','https:'].includes(url.protocol)&&(url.username||url.password))throw Error('Invalid source URL credentials');
  if(!/^ftps?:$/.test(url.protocol))return url.href;
  const filename=url.pathname.split('/').filter(Boolean).at(-1);
  if(!filename)throw Error('FTP source needs a filename');
  return endpoint('ftp/'+encodeURIComponent(filename),{ftpUrl:url.href});
 }
 const fileProtocols=['https:','http:','ftp:','ftps:'];
 if(ftp)return sourceURL(stream.url,fileProtocols);
 if(archive){
  const urls=stream[archive].map(entry=>{
   const [value,bytes]=Array.isArray(entry)?entry:[entry];
   const url=sourceURL(value,fileProtocols);
   return Number.isSafeInteger(bytes)&&bytes>=0?[url,bytes]:[url];
  });
  return endpoint(archiveTypes[archive]+'/create',{urls,
   ...(Number.isInteger(stream.fileIdx)&&stream.fileIdx>=0&&stream.fileIdx<=65535?{fileIdx:stream.fileIdx}:{}),
   ...(Array.isArray(stream.fileMustInclude)?{fileMustInclude:stream.fileMustInclude.filter(value=>typeof value==='string')}:{}),
  });
 }
 const servers=Array.isArray(stream.servers)?stream.servers:[];
 if(!servers.length)throw Error('NZB source requires a Usenet server');
 return endpoint('nzb/create',{
  ...(stream.nzbUrl?{nzbUrl:sourceURL(stream.nzbUrl,fileProtocols)}:{}),
  nzbUrls:(Array.isArray(stream.nzbUrls)?stream.nzbUrls:[]).map(url=>sourceURL(url,fileProtocols)),
  servers:servers.map(url=>sourceURL(url,['nntp:','nntps:','news:','snews:','http:','https:']))
 });
}
module.exports={companionStream};
