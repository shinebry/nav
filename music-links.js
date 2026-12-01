(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.MusicLinks=api;
})(globalThis,()=>{
 const embedOrigins=new Set(['https://open.spotify.com','https://w.soundcloud.com','https://embed.music.apple.com',
  'https://widget.deezer.com','https://embed.tidal.com']);
 function trustedFrame(value){try{return embedOrigins.has(new URL(value).origin)}catch{return false}}
 function source(value,direct=false){
  const url=new URL(value);
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('Enter a public HTTP or HTTPS music link');
  url.hash='';
  const original=url.href,host=url.hostname.replace(/^www\./,'');
  const field=(value,extra={})=>({externalUrl:original,providerName:value,...extra});
  if(direct||/\.(?:mp3|ogg|oga|opus|aac|m4a|flac|wav|m3u8)$/i.test(url.pathname))return field('Audio stream',{sourceURL:original});
  if(host==='open.spotify.com'){
   const match=/^\/(?:intl-[a-z]{2}\/)?(track|album|playlist|artist|episode|show)\/([a-zA-Z0-9]+)\/?$/.exec(url.pathname);
   if(match)return field('Spotify',{musicFrame:'https://open.spotify.com/embed/'+match[1]+'/'+match[2]});
  }
  if(host==='music.apple.com'&&/^\/[a-z]{2}\/(?:album|playlist)\//i.test(url.pathname)){
   const frame=new URL(original);frame.protocol='https:';frame.host='embed.music.apple.com';
   return field('Apple Music',{musicFrame:frame.href});
  }
  if(host==='deezer.com'){
   const match=/^\/(?:[a-z]{2}\/)?(track|album|playlist)\/(\d+)\/?$/.exec(url.pathname);
   if(match)return field('Deezer',{musicFrame:'https://widget.deezer.com/widget/dark/'+match[1]+'/'+match[2]});
  }
  if(['tidal.com','listen.tidal.com'].includes(host)){
   const match=/^\/(?:browse\/)?track\/(\d+)\/?$/.exec(url.pathname);
   if(match)return field('TIDAL',{musicFrame:'https://embed.tidal.com/tracks/'+match[1]});
  }
  if(host==='soundcloud.com'&&url.pathname.split('/').filter(Boolean).length>=2)
   return field('SoundCloud',{musicFrame:'https://w.soundcloud.com/player/?'+new URLSearchParams({url:original})});
  if(['music.youtube.com','youtube.com','youtu.be'].includes(host)){
   const id=host==='youtu.be'?url.pathname.split('/')[1]:url.searchParams.get('v');
   if(/^[\w-]{11}$/.test(id||''))return field('YouTube Music',{musicYoutubeId:id});
  }
  if(host.endsWith('.bandcamp.com')&&url.pathname.startsWith('/track/'))return field('Bandcamp',{sourceMediaPage:original});
  return field(host);
 }
 return {source,trustedFrame};
});
