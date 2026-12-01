const {createSourceHTTP,fail}=require('./source-http');
const defaultHTTP=createSourceHTTP();
const normalize=value=>String(value||'').normalize('NFKC').trim().toLowerCase();
const mbid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const datePattern=/^\d{4}(?:-\d{2}){0,2}$/;
const date=value=>datePattern.test(value||'')?value:null;
const list=value=>Array.isArray(value)?value:[];
const queryTerm=value=>'"'+String(value).replace(/[\\"]/g,'\\$&')+'"';
const base='https://musicbrainz.org/ws/2/';
const artist=release=>list(release['artist-credit']).map(credit=>(credit.name||credit.artist?.name||'')+(credit.joinphrase||'')).join('');
function chooseLabels(rows,input){
 const exact=list(rows).filter(row=>normalize(row.title)===normalize(input.title)&&normalize(artist(row))===normalize(input.artist));
 let matches=exact.filter(row=>!input.date||row.date?.startsWith(input.date));
 if(input.count)matches=matches.filter(row=>row['track-count']===input.count);
 if(!matches.length)return [];
 const groups=matches.map(row=>[...new Map(list(row['label-info']).flatMap(({label})=>
  label&&mbid.test(label.id)&&label.name?[ [label.id,{id:label.id,name:label.name}] ]:[])).values()]);
 const key=labels=>labels.map(label=>label.id).sort().join(',');
 return groups[0].length&&groups.every(group=>key(group)===key(groups[0]))?groups[0]:[];
}
async function releaseLabels(input,http=defaultHTTP){
 if(!input.title?.trim()||!input.artist?.trim())return {labels:[]};
 const params=new URLSearchParams({query:'release:'+queryTerm(input.title)+' AND artist:'+queryTerm(input.artist)+(date(input.date)?' AND date:'+input.date:''),fmt:'json',limit:'30'});
 const result=await http.json(base+'release?'+params);
 if(Number(result.count)>30)return {labels:[]};
 const labels=chooseLabels(result.releases,{...input,date:date(input.date)});
 return {labels};
}
async function labelReleases(id,offset,http=defaultHTTP){
 if(!mbid.test(id||'')||!Number.isSafeInteger(offset)||offset<0)throw fail('Choose a valid label','invalid-label',400);
 const limit=25;
 const data=await http.json(base+'release?'+new URLSearchParams({label:id,inc:'artist-credits',fmt:'json',limit:String(limit),offset:String(offset)}));
 return {items:list(data.releases).flatMap(row=>mbid.test(row.id)?[{id:row.id,title:row.title,artist:artist(row),artists:list(row['artist-credit']).flatMap(credit=>mbid.test(credit.artist?.id||'')?
   [{id:credit.artist.id,name:credit.artist.name,url:'https://musicbrainz.org/artist/'+credit.artist.id}]:[]),
   date:date(row.date),url:'https://musicbrainz.org/release/'+row.id}]:[]),
  next:offset+limit<Number(data['release-count']||0)?offset+limit:null};
}
module.exports={releaseLabels,labelReleases,chooseLabels};
