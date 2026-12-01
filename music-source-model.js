(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./media-text'):root.MediaText);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.MusicSourceModel=api;
})(globalThis,MediaText=>{
 const normalize=value=>String(value||'').normalize('NFKC').trim().toLowerCase();
 const timed=text=>!!text&&MediaText.lyrics(text).timed;
 function lyricOptions(item){
  return [['file',item.lyrics,item.lyricFileLabel||'Saved lyrics'],['database',item.databaseLyrics,'LRCLIB']]
   .flatMap(([id,text,label])=>typeof text==='string'&&text.trim()?[{id,text,label,timed:timed(text)}]:[]);
 }
 function lyrics(item){
  if(!item)return '';
  const choices=lyricOptions(item);
  return (choices.find(choice=>choice.id===item.lyricSource)||choices.find(choice=>choice.timed)||choices[0])?.text||'';
 }
 const music=item=>item?.kind==='music'&&item.origin!=='radio'&&!['artist','album'].includes(item.mediaType);
 function releaseMatch(a,b,scope){
  return music(a)&&music(b)&&!!normalize(a.artist)&&normalize(a.artist)===normalize(b.artist)&&
   (scope!=='album'||!!normalize(a.album)&&normalize(a.album)===normalize(b.album));
 }
 function provider(item){
  if(item.blob)return 'Local file';
  if(item.providerName)return item.providerName;
  if(item.origin==='preview'||item.metadata?.provider==='itunes')return 'Apple Music preview';
  return item.origin==='addon'?'Add-ons':item.sourceURL?'Direct audio':'Other source';
 }
 function playable(item){return !!(item.blob||item.musicFrame||item.musicYoutubeId||item.sourceURL||item.sourceMediaPage||
  item.origin==='preview'&&item.hasPreview!==false||item.origin==='addon')}
 function choices(item,items){
  return [item,...items.filter(row=>row.id!==item.id&&releaseMatch(item,row,'artist')&&normalize(row.title)===normalize(item.title)&&(!normalize(item.album)||!normalize(row.album)||normalize(item.album)===normalize(row.album)))]
   .filter(playable);
 }
 function chooseAudio(item,items){
  const options=choices(item,items);
  return options.find(row=>row.id===item.audioSourceId)||options.find(row=>provider(row)===item.audioProvider)||item;
 }
 return {timed,lyricOptions,lyrics,music,releaseMatch,provider,choices,chooseAudio};
});
