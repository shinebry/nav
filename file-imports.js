(function(root){
 // Incremental hashing keeps the read buffer bounded even for large originals.
 const chunkSize=4*1024*1024;
 function create(api){const cache=new WeakMap();let pending=Promise.resolve();
 function hash(blob){if(cache.has(blob))return cache.get(blob);const result=(async()=>{const hasher=await api.createHasher();hasher.init();for(let offset=0;offset<blob.size;offset+=chunkSize)hasher.update(new Uint8Array(await blob.slice(offset,offset+chunkSize).arrayBuffer()));return hasher.digest('hex')})();cache.set(blob,result);result.catch(()=>cache.delete(blob));return result}
 function entries(item){return item.playbackSources?.length?item.playbackSources.filter(source=>source.blob).map(source=>({blob:source.blob,hash:source.contentHash,sourceId:source.id})):(item.blob?[{blob:item.blob,hash:item.contentHash,sourceId:null}]:[])}
 async function find(blob,contentHash){for(const candidate of api.items()){for(const entry of entries(candidate)){if(entry.blob.size!==blob.size)continue;const digest=entry.hash||await hash(entry.blob);let latest=api.items().find(item=>item.id===candidate.id);if(!latest||!entries(latest).some(value=>value.sourceId===entry.sourceId&&value.blob===entry.blob))continue;if(!entry.hash){const next=entry.sourceId?{...latest,playbackSources:latest.playbackSources.map(source=>source.id===entry.sourceId?{...source,contentHash:digest}:source),...(latest.blob===entry.blob?{contentHash:digest}:{})}:{...latest,contentHash:digest};await api.save(next);latest=api.items().find(item=>item.id===candidate.id);if(!latest||!entries(latest).some(value=>value.sourceId===entry.sourceId&&value.blob===entry.blob))continue}if(digest===contentHash)return {item:latest,sourceId:entry.sourceId}}}return null}
 function run(task){const execute=async()=>{const work=async()=>{await api.reload?.();return task()};return api.lock?api.lock(work):work()};const next=pending.catch(()=>{}).then(execute);pending=next.catch(()=>{});return next}
 return {hash,find,run};
 }
 const api={create,chunkSize};if(typeof module==='object'&&module.exports)module.exports=api;else root.FileImports=api;
})(typeof globalThis==='object'?globalThis:this);
