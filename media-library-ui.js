(() => {
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const q=id=>document.getElementById(id);
 async function request(route,data){const response=await fetch('/api/media/'+route,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});const result=await response.json();if(!response.ok)throw Error(result.error||'Provider unavailable');return result}
 const supports=(addon,name,type,id='')=>addon.resources.some(resource=>{
  if((typeof resource==='string'?resource:resource.name)!==name)return false;
  const types=resource.types||addon.types,prefixes=typeof resource==='string'?addon.idPrefixes:resource.idPrefixes;
  return types.includes(type)&&(name==='catalog'||!prefixes?.length||prefixes.some(prefix=>id.startsWith(prefix)));
 });
 const art=item=>item.metadata?.poster||item.poster||null;
 window.MediaLibraryUI={create(api){
 let filter='all',search='',grouping='none',sort='added',collection='',automatic=true,enrichmentQueue=Promise.resolve();
 try{automatic=localStorage.getItem('media-auto-metadata')!=='false'}catch{}
 const items=()=>api.getItems();
 document.addEventListener('click',event=>{const options=q('saved-heading-actions')?.querySelector('.library-organization[open]');if(options&&!options.contains(event.target))options.open=false});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!q('modal')?.open){const options=q('saved-heading-actions')?.querySelector('.library-organization[open]');if(options){options.open=false;options.querySelector('summary').focus()}}});

 window.searchSavedCollection=value=>{if(!q('saved-media-view'))return false;search=value;refresh();return true};
 function syncCollectionSearch(){const input=q('search-input');if(!input)return;input.value=search;input.placeholder=collection?'Search this collection':'Search Saved';input.setAttribute('aria-label',input.placeholder);if(!input.dataset.savedSearchBound){input.addEventListener('input',()=>{if(q('saved-media-view')){search=input.value;refresh()}});input.dataset.savedSearchBound='true'}for(const id of ['filters-toggle','reverse'])if(q(id))q(id).hidden=true;if(q('search-filters'))q('search-filters').hidden=true}
 const folderIcon='<svg viewBox="0 -6 64 64" aria-hidden="true"><path d="M5 12V8a4 4 0 0 1 4-4h15l7 8h24a4 4 0 0 1 4 4v27a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V12Z"/><path d="M5 16h54"/></svg>';
 function selectCollection(name){collection=name;filter='all';search='';grouping='none';open()}

 let collectionNames=[],folderParents=new Map(),sourcesParent=null;
 try{const names=JSON.parse(localStorage.getItem('saved-media-collections')||'[]');if(Array.isArray(names))collectionNames=names.filter(n=>typeof n==='string'&&n.trim());const tree=JSON.parse(localStorage.getItem('saved-folder-tree')||'{}');if(Array.isArray(tree.parents))for(const [name,parent]of tree.parents)if(typeof name==='string'&&(parent===null||typeof parent==='string')&&SavedFolderTree.canMove(folderParents,name,parent))folderParents.set(name,parent);if(typeof tree.sourcesParent==='string')sourcesParent=tree.sourcesParent}catch{}
 const collections=()=>[...new Set([...collectionNames,...items().flatMap(i=>i.collections||[])])];
 function parentOf(name){const parent=folderParents.get(name);return collections().includes(parent)?parent:null}
 function storeTree(parents,nextSources=sourcesParent){localStorage.setItem('saved-folder-tree',JSON.stringify({parents:[...parents],sourcesParent:nextSources}));folderParents=parents;sourcesParent=nextSources}
 function rememberCollections(names){const next=[...new Set([...collectionNames,...names])];localStorage.setItem('saved-media-collections',JSON.stringify(next));collectionNames=next}
 function pathLabel(name){return SavedFolderTree.ancestry(folderParents,name).join(' / ')}
 function parentOptions(selected,exclude=null){return '<option value="">Saved</option>'+collections().filter(name=>name!==exclude&&SavedFolderTree.canMove(folderParents,exclude,name)).map(name=>`<option value="${esc(name)}" ${name===selected?'selected':''}>${esc(pathLabel(name))}</option>`).join('')}
 function collectionOptions(){return collections().map(name=>`<option value="${esc(name)}" ${name===collection?'selected':''}>${esc(pathLabel(name))}</option>`).join('')}
 function createCollection(){modal('New collection',`<form id="collection-create"><label class="category-field">Name<input id="collection-name" required autocomplete="off"></label><label class="category-field">Inside<select id="collection-parent">${parentOptions(collection)}</select></label><div id="collection-error" role="status"></div><button class="btn" type="submit">Create</button></form>`);q('collection-create').onsubmit=e=>{e.preventDefault();const name=q('collection-name').value.trim(),parent=q('collection-parent').value||null;if(!name)return;try{if(collections().includes(name)){q('collection-error').textContent='A collection with this name already exists';return}rememberCollections([name]);const next=new Map(folderParents);next.set(name,parent);storeTree(next);selectCollection(name)}catch(error){q('collection-error').textContent='Could not save collection'}}}
 function moveFolder(name,system=false){modal('Move folder',`<form id="folder-move-form"><label class="category-field">Inside<select id="folder-move-parent">${parentOptions(system?sourcesParent:parentOf(name),system?null:name)}</select></label><div id="folder-move-error" role="status"></div><button class="btn">Move</button></form>`);q('folder-move-form').onsubmit=e=>{e.preventDefault();const parent=q('folder-move-parent').value||null;try{if(!system&&!SavedFolderTree.canMove(folderParents,name,parent))return;const next=new Map(folderParents);if(!system)next.set(name,parent);storeTree(next,system?parent:sourcesParent);open()}catch(error){q('folder-move-error').textContent='Could not move folder'}}}
 function refreshFolders(){const root=q('saved-folder-list');if(!root)return;const match=name=>LibraryModel.normalize(name).includes(LibraryModel.normalize(search)),names=collections(),visible=names.filter(name=>search?(!collection||SavedFolderTree.inside(folderParents,name,collection))&&name!==collection:parentOf(name)===(collection||null));
 const entry=(name,index,system=false)=>`<div class="saved-folder-entry" draggable="true" data-folder-index="${index}" data-system-folder="${system}"><button ${system?'id="saved-sources-folder"':`data-saved-collection="${index}"`} class="saved-folder" aria-label="Open ${esc(name)} ${system?'folder':'collection'}">${folderIcon}<span>${esc(name)}</span></button><button class="saved-folder-move" data-move-folder="${index}" data-system-folder="${system}" aria-label="Move ${esc(name)} folder" title="Move folder"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg></button></div>`;
 const sourceLocation=names.includes(sourcesParent)?sourcesParent:null;root.innerHTML=`${(search?(!collection||sourceLocation===collection||SavedFolderTree.inside(folderParents,sourceLocation,collection)):sourceLocation===(collection||null))&&match('Sources')?entry('Sources',-1,true):''}${visible.filter(match).map(name=>entry(name,names.indexOf(name))).join('')}`;
 q('saved-sources-folder')?.addEventListener('click',()=>api.openSources());root.querySelectorAll('[data-saved-collection]').forEach(button=>button.onclick=()=>selectCollection(names[Number(button.dataset.savedCollection)]));root.querySelectorAll('[data-move-folder]').forEach(button=>button.onclick=()=>moveFolder(names[Number(button.dataset.moveFolder)],button.dataset.systemFolder==='true'));
 root.querySelectorAll('.saved-folder-entry').forEach(entry=>{entry.ondragstart=event=>{event.dataTransfer.setData('application/x-saved-folder',JSON.stringify({name:names[Number(entry.dataset.folderIndex)],system:entry.dataset.systemFolder==='true'}));event.dataTransfer.effectAllowed='move'};if(entry.dataset.systemFolder!=='true')bindFolderDrop(entry,names[Number(entry.dataset.folderIndex)])});bindFolderDrop(q('saved-root'),null)
 }
 function bindFolderDrop(target,parent){if(!target)return;target.ondragover=e=>{if([...e.dataTransfer.types].includes('application/x-saved-folder')){e.preventDefault();e.dataTransfer.dropEffect='move'}};target.ondrop=e=>{e.preventDefault();e.stopPropagation();try{const data=JSON.parse(e.dataTransfer.getData('application/x-saved-folder'));if(!data.system&&(!collections().includes(data.name)||!SavedFolderTree.canMove(folderParents,data.name,parent)))return;const next=new Map(folderParents);if(!data.system)next.set(data.name,parent);storeTree(next,data.system?parent:sourcesParent);open()}catch{toast('Could not move folder')}}}
 function breadcrumb(){if(!collection)return '';const path=SavedFolderTree.ancestry(folderParents,collection);return `<div class="saved-path"><button id="saved-root">Saved</button>${path.map((name,index)=>`<span aria-hidden="true">/</span>${index===path.length-1?`<h2>${esc(name)}</h2>`:`<button data-folder-ancestor="${index}">${esc(name)}</button>`}`).join('')}</div>`}

 function addToCollection(){
  const name=collection;if(!name)return;
  const candidates=items().filter(i=>i.saved&&!i.parentId&&!i.discoverOnly&&SourceItemModel.matches(i,search));
  modal(esc(name),`<div class="collection-add-actions"><button class="btn" id="collection-upload">Upload files</button></div><form id="collection-link-form" class="collection-link-form"><label class="category-field">Link<input id="collection-url" type="url" required placeholder="https://…"></label><label class="category-field">Title<input id="collection-link-title" required></label><button class="btn">Add link</button></form><form id="collection-items-form"><div class="collection-item-list">${candidates.map((item,index)=>`<label data-collection-row="${index}"><input type="checkbox" data-collection-item="${index}" ${item.collections?.includes(name)?'checked':''}><span>${esc(item.title)}<small>${esc(item.artist||item.filename||item.kind)}</small></span></label>`).join('')}</div><button class="btn" type="submit">Save</button></form><div id="collection-add-status" role="status"></div>`);
  q('collection-upload').onclick=()=>{q('modal').close();api.chooseFiles('auto',name)};
  q('collection-items-form').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;const changes=[...e.currentTarget.querySelectorAll('[data-collection-item]')].map(input=>({item:candidates[Number(input.dataset.collectionItem)],checked:input.checked}));try{for(const {item,checked}of changes){const latest=items().find(i=>i.id===item.id);if(!latest)continue;const names=new Set(latest.collections||[]);checked?names.add(name):names.delete(name);await save({...latest,collections:[...names]})}open()}catch(error){q('collection-add-status').textContent='Could not save collection';button.disabled=false}};
  q('collection-link-form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button'),url=new URL(q('collection-url').value),title=q('collection-link-title').value.trim();if(!['http:','https:'].includes(url.protocol)||!title){q('collection-add-status').textContent='Use an http or https link';return}button.disabled=true;try{const existing=items().find(i=>i.externalUrl===url.href);await save({...existing,id:existing?.id||crypto.randomUUID(),title,filename:existing?.filename||title,mime:existing?.mime||'application/octet-stream',kind:existing?.kind||'other',origin:existing?.origin||'link',externalUrl:url.href,saved:true,discoverOnly:false,added:existing?.added||Date.now(),collections:[...new Set([...(existing?.collections||[]),name])]});addToCollection()}catch(error){q('collection-add-status').textContent='Could not save link';button.disabled=false}};
 }

 const playable=item=>item.sourceURL||item.sourceMediaPage||item.musicFrame||item.musicYoutubeId?true:item.origin==='preview'?item.hasPreview!==false:!!item.blob||['movie','series','tv','channel','music','song'].includes(item.mediaType);
 async function save(item){if(item.collections?.length)rememberCollections(item.collections);await api.saveItem(item);if(item.sourcePostIds?.length){const ids=new Set(item.sourcePostIds);saved=item.saved?[...new Set([...saved,...ids])]:saved.filter(id=>!ids.has(id));persist()}refresh();document.querySelectorAll('[data-discover-save]').forEach(button=>{if(button.dataset.mediaId===item.id){button.textContent=item.saved?'Saved':'Save';button.disabled=!!item.saved}});return item}
 function open(next){
  api.focusLibrary?.();if(typeof next==='string')filter=next==='saved'?'all':next;
  const target=q('saved-media-view');if(!target){api.openSavedPage();return}q('modal').close();
  q('saved-heading-actions').innerHTML=`<button class="text-action" id="library-new-collection">New collection</button>${collection?'<button class="btn" id="library-add-to-collection">Add items</button>':'<button class="btn" id="library-import">Import files</button>'}<details class="library-organization"><summary aria-label="View options" title="View options"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg><span id="library-filter-summary"></span></summary><div class="library-controls-panel">
  <label>Media type<select id="library-filter" aria-label="Media type">${[['all','All items'],['movie','Movies'],['show','Shows'],['music','Music'],['continue','Continue watching'],['other','Other media']].map(([id,name])=>`<option value="${id}" ${id===filter?'selected':''}>${name}</option>`).join('')}</select></label>
  <label>Group by<select id="library-group" aria-label="Group library">${[['none','No grouping'],['series','Series'],['album','Album'],['artist','Artist']].map(([id,name])=>`<option value="${id}" ${id===grouping?'selected':''}>${name}</option>`).join('')}</select></label>
  <label>Sort by<select id="library-sort" aria-label="Sort library"><option value="added" ${sort==='added'?'selected':''}>Recently added</option><option value="title" ${sort==='title'?'selected':''}>Title</option></select></label>
  <label>Collection<select id="library-collection" aria-label="Collection"><option value="">All Saved</option>${collectionOptions()}</select></label>
  <label>Import as<select id="library-import-type" aria-label="Import as"><option value="auto">Detect type</option><option value="music">Music</option><option value="show">Show</option><option value="movie">Movie</option><option value="other">Other media</option></select></label>
  <label class="library-auto"><input id="library-auto-metadata" type="checkbox" ${automatic?'checked':''}>Automatic metadata</label><button class="text-action" id="library-add-music-link">Add music link</button><button class="text-action" id="library-addons">Add-ons</button>${collection?'<button class="text-action" id="library-import">Import files</button>':''}</div></details>`;
  target.innerHTML=`${breadcrumb()}<div id="saved-folder-list" class="saved-folder-grid"></div><div id="library-items"></div><div id="library-status" role="status"></div>`;
  q('saved-root')?.addEventListener('click',()=>selectCollection(''));const path=SavedFolderTree.ancestry(folderParents,collection);document.querySelectorAll('[data-folder-ancestor]').forEach(button=>button.onclick=()=>selectCollection(path[Number(button.dataset.folderAncestor)]));const pathElement=target.querySelector('.saved-path');if(pathElement)pathElement.scrollLeft=pathElement.scrollWidth;q('library-filter').onchange=e=>{filter=e.target.value;refresh()};q('library-group').onchange=e=>{grouping=e.target.value;refresh()};q('library-sort').onchange=e=>{sort=e.target.value;refresh()};q('library-collection').onchange=e=>selectCollection(e.target.value);q('library-new-collection').onclick=createCollection;q('library-add-to-collection')?.addEventListener('click',addToCollection);q('library-auto-metadata').onchange=e=>{automatic=e.target.checked;localStorage.setItem('media-auto-metadata',String(automatic))};q('library-import').onclick=()=>api.chooseFiles(q('library-import-type').value,collection);q('library-addons').onclick=openAddons;q('library-add-music-link').onclick=addMusicLink;syncCollectionSearch();refresh()
 }

 function refresh(){const root=q('library-items');if(!root)return;refreshFolders();if(q('library-collection'))collection=q('library-collection').value;const count=Number(grouping!=='none')+Number(sort!=='added')+Number(filter!=='all');if(q('library-filter-summary'))q('library-filter-summary').textContent=count?count+' active':'';let visible=items().filter(i=>i.saved&&!i.parentId&&!i.discoverOnly&&(!collection||i.collections?.some(name=>name===collection||search&&SavedFolderTree.inside(folderParents,name,collection)))&&(filter==='all'||filter==='saved'&&i.saved||filter==='continue'&&api.getProgress(i)>0||i.kind===filter)&&SourceItemModel.matches(i,search));visible.sort((a,b)=>sort==='title'?a.title.localeCompare(b.title):b.added-a.added);const groups=grouping==='none'?[{name:'',items:visible}]:LibraryModel.group(visible,grouping);root.innerHTML=!visible.length&& !search&& !collection&&filter==='all'?'':!visible.length?`<div class="empty saved-empty">${search||filter!=='all'?(q('saved-folder-list')?.children.length?'':'No matches'):collection?(q('saved-folder-list')?.children.length?'':'Empty collection'):'Nothing saved'}</div>`:groups.map(group=>`${group.name?`<h3 class="library-group-label">${esc(group.name)}</h3>`:''}<div class="library-grid">${group.items.map(card).join('')}</div>`).join('');bindCards(root);}
 function card(item){if(item.origin==='source-post')return `<article class="library-media-card source-saved-post"><button class="library-item-title" data-library-details="${esc(item.id)}"><strong>${esc(item.title)}</strong><small>${esc(item.artist)}</small></button><div class="library-card-actions"><button class="text-action" data-library-edit="${esc(item.id)}" aria-label="Edit ${esc(item.title)}">Edit</button></div></article>`;const poster=art(item);return `<article class="library-media-card"><button class="library-poster" data-library-details="${esc(item.id)}" aria-label="Details for ${esc(item.title)}">${poster?`<img src="${esc(poster)}" alt="" loading="lazy">`:'<span aria-hidden="true">♪</span>'}</button><button class="library-item-title" data-library-details="${esc(item.id)}"><strong>${esc(item.title)}</strong>${item.artist?`<small>${esc(item.artist)}</small>`:''}</button>${MusicSourceModel.music(item)?popularityMarkup(item.id):''}<div class="library-card-actions"><button class="text-action" data-library-play="${esc(item.id)}" aria-label="Play ${esc(item.title)}" ${playable(item)?'':'disabled'}>${item.origin==='preview'?'Preview':'Play'}</button><button class="text-action" data-library-queue="${esc(item.id)}" ${playable(item)?'':'disabled'} aria-label="Queue ${esc(item.title)}">Queue</button><button class="text-action" data-library-edit="${esc(item.id)}" aria-label="Edit ${esc(item.title)}">Edit</button></div></article>`}
 function bindCards(root){bindPopularity(root,id=>items().find(item=>item.id===id));root.querySelectorAll('[data-library-details]').forEach(b=>b.onclick=()=>details(items().find(i=>i.id===b.dataset.libraryDetails)));root.querySelectorAll('[data-library-play]').forEach(b=>b.onclick=()=>{q('modal').close();api.play(b.dataset.libraryPlay)});root.querySelectorAll('[data-library-queue]').forEach(b=>b.onclick=()=>{api.queue(b.dataset.libraryQueue);b.textContent='Added'});root.querySelectorAll('[data-library-edit]').forEach(b=>b.onclick=()=>edit(items().find(i=>i.id===b.dataset.libraryEdit)))}
 async function edit(item){if(!item)return;if(item.origin==='source-post'){modal('Post',`<form id="library-edit"><label class="category-field">Title<input id="library-title" required value="${esc(item.title)}"></label><label class="category-field">Collections (one per line)<textarea id="library-collections" rows="3">${esc((item.collections||[]).join('\n'))}</textarea></label><div class="library-edit-actions"><button type="button" class="text-action" id="library-remove">Remove</button><button class="btn">Save</button></div></form>`);q('library-edit').onsubmit=async e=>{e.preventDefault();try{await save({...item,title:q('library-title').value.trim()||item.title,collections:[...new Set(q('library-collections').value.split('\n').map(name=>name.trim()).filter(Boolean))]});open()}catch(error){toast(error.message)}};q('library-remove').onclick=async()=>{await api.removeItem(item.id);saved=saved.filter(id=>!item.sourcePostIds?.includes(id));persist();open()};return}modal(item.origin==='source-post'?'Post':'Media',`<form id="library-edit"><label class="category-field">Title<input id="library-title" required value="${esc(item.title)}"></label><label class="category-field">Artist<input id="library-artist" value="${esc(item.artist||'')}"></label><label class="category-field">Album<input id="library-album" value="${esc(item.album||'')}"></label><label class="category-field">Type<select id="library-kind">${[['music','Music'],['show','Show'],['movie','Movie'],['other','Other media']].map(([id,name])=>`<option value="${id}" ${item.kind===id?'selected':''}>${name}</option>`).join('')}</select></label><label class="category-field">Series<input id="library-series" value="${esc(item.series||'')}"></label><div class="media-settings-columns"><label class="category-field">Season<input id="library-season" type="number" min="0" step="1" value="${item.season??''}"></label><label class="category-field">Episode<input id="library-episode" type="number" min="0" step="1" value="${item.episode??''}"></label></div><label class="category-field">Collections (one per line)<textarea id="library-collections" rows="3">${esc((item.collections||[]).join('\n'))}</textarea></label><div class="library-edit-actions">${item.blob?'<a class="text-action" id="library-download">Download</a>':''}<button type="button" class="text-action" id="library-remove">Remove</button><button class="btn">Save</button></div></form>`);if(item.blob){const link=URL.createObjectURL(item.blob);q('library-download').href=link;q('library-download').download=item.filename;q('modal').addEventListener('close',()=>URL.revokeObjectURL(link),{once:true})}q('library-edit').onsubmit=async e=>{e.preventDefault();const next={...item,title:q('library-title').value.trim(),artist:q('library-artist').value.trim(),album:q('library-album').value.trim(),kind:q('library-kind').value,series:q('library-series').value.trim(),season:q('library-season').value===''?null:Number(q('library-season').value),episode:q('library-episode').value===''?null:Number(q('library-episode').value),collections:[...new Set(q('library-collections').value.split('\n').map(c=>c.trim()).filter(Boolean))]};if(!next.title)return;try{await save(next);open()}catch{alertStatus('Could not save media')}};q('library-remove').onclick=async()=>{try{await api.removeItem(item.id);if(item.sourcePostIds?.length){saved=saved.filter(id=>!item.sourcePostIds.includes(id));persist()}open()}catch{alertStatus('Could not remove media')}}}
 function alertStatus(text){if(q('library-status'))q('library-status').textContent=text;else toast(text)}
 async function fullMeta(meta){if(meta.provider==='addon'){const addon=(await request('addons')).items.find(a=>a.key===meta.addonKey);if(!addon||!supports(addon,'meta',meta.type,meta.id))return meta;const data=await request('resource',{key:meta.addonKey,resource:'meta',type:meta.type,id:meta.id});return {...(data.meta||meta),provider:'addon',addonKey:meta.addonKey}}if(['cinemeta','itunes'].includes(meta.provider)){const data=await request('metadata/detail?'+new URLSearchParams({provider:meta.provider,type:meta.type,id:meta.id}));return {...data.meta,provider:meta.provider}}return meta}
 async function applyMetadata(item,meta){const episode=meta.type==='series'&&item.season!==null&&item.season!==undefined?meta.videos?.find(v=>v.season===item.season&&v.episode===item.episode):null;const title=meta.type==='series'&&item.season!==null&&item.season!==undefined?meta.title+' · '+(episode?.title||('S'+item.season+' E'+item.episode)):meta.title||item.title;const next={...item,metadata:meta,title,series:meta.type==='series'?meta.title:item.series,artist:meta.artist||item.artist,album:meta.album||item.album,hasPreview:meta.hasPreview??item.hasPreview,externalUrl:meta.externalUrl||item.externalUrl,metadataStatus:'matched'};await save(next);return next}
 function enrich(item){const result=enrichmentQueue.then(()=>enrichNow(item));enrichmentQueue=result.catch(()=>{});return result}
 async function enrichNow(item){if(!automatic||!item.blob||!['movie','show','music'].includes(item.kind))return;const info=LibraryModel.infer(item.filename,item.mime);try{const data=await request('search?'+new URLSearchParams({type:info.type,q:item.artist&&item.kind==='music'?item.title:info.title}));if(!automatic||items().find(i=>i.id===item.id)!==item)return;const tagged=item.artist&&item.kind==='music';
 const candidates=tagged?data.items.filter(candidate=>
  LibraryModel.normalize(candidate.artist)===LibraryModel.normalize(item.artist)&&
  LibraryModel.normalize(candidate.title)===LibraryModel.normalize(item.title)):data.items;
 const matched=tagged?(candidates.length===1?candidates[0]:null):LibraryModel.uniqueMatch(candidates,item.filename,item.mime);if(matched){const meta=await fullMeta(matched);if(!automatic||items().find(i=>i.id===item.id)!==item)return;await applyMetadata(item,meta)}else{item.metadataStatus=data.items.length?'choose':'not-found';await save(item)}}catch{if(!automatic||items().find(i=>i.id===item.id)!==item)return;item.metadataStatus='unavailable';await save(item)}refresh()}
 function metadataMatcher(item){const info=LibraryModel.infer(item.filename,item.mime);modal('Match metadata',`<form id="library-metadata-search"><select id="library-metadata-type"><option value="movie" ${info.type==='movie'?'selected':''}>Movie</option><option value="series" ${info.type==='series'?'selected':''}>Show</option><option value="music" ${info.type==='music'?'selected':''}>Music</option></select><input id="library-metadata-query" value="${esc(info.title)}" required><button class="btn">Search</button></form><div id="library-metadata-status" role="status"></div><div id="library-metadata-results"></div>`);q('library-metadata-search').onsubmit=async e=>{e.preventDefault();const status=q('library-metadata-status'),root=q('library-metadata-results');status.textContent='Searching…';try{const data=await request('search?'+new URLSearchParams({type:q('library-metadata-type').value,q:q('library-metadata-query').value}));if(!root.isConnected)return;status.textContent=data.items.length?'':'No matches';root.innerHTML=data.items.map((m,i)=>`<button class="metadata-match" data-match="${i}">${m.poster?`<img src="${esc(m.poster)}" alt="">`:''}<span>${esc(m.title)} ${esc(m.year||'')}<small>${esc(m.artist||'')}</small></span></button>`).join('');root.querySelectorAll('[data-match]').forEach(b=>b.onclick=async()=>{try{const next=await applyMetadata(item,await fullMeta(data.items[Number(b.dataset.match)]));details(next)}catch(error){status.textContent=error.message}})}catch(error){if(status.isConnected)status.textContent=error.message}}}
 async function details(item){
 if(!item)return;
 if(item.mediaType==='album'&&/^itunes:album:\d+$/.test(item.metaId||''))return showAlbum(item.metaId.split(':').at(-1));
 if(MusicSourceModel.music(item)&&item.origin!=='source-post')return showSong(item);
 if(item.origin==='source-post'){modal(esc(item.title),`<div class="library-detail-actions">${item.externalUrl?`<a class="btn" href="${esc(item.externalUrl)}" target="_blank" rel="noreferrer">Open original</a>`:''}${item.sourceURL||item.sourceMediaPage?'<button class="btn" id="library-detail-play">Play</button>':''}<button class="text-action" id="library-detail-save">${item.saved?'Unsave':'Save'}</button><button class="text-action" id="library-detail-edit">Edit</button></div>${item.metadata?.description?`<p class="library-description">${esc(item.metadata.description)}</p>`:''}${item.sourcePosts?.length>1?`<details class="source-originals"><summary>Originals · ${item.sourcePosts.length}</summary>${item.sourcePosts.map(post=>`<div class="source-original"><div><strong>${esc(post.platform)}</strong><p>${esc(post.text||post.title||'')}</p></div><a href="${esc(post.url)}" target="_blank" rel="noreferrer">Open original</a></div>`).join('')}</details>`:''}`);q('library-detail-edit').onclick=()=>edit(item);q('library-detail-save').onclick=async e=>{await save({...item,saved:!item.saved});item=items().find(i=>i.id===item.id);e.target.textContent=item.saved?'Unsave':'Save'};if(q('library-detail-play'))q('library-detail-play').onclick=()=>{q('modal').close();api.play(item.id)};return}const meta=item.metadata||{};modal(esc(item.title),`${art(item)?`<img class="media-details-art" src="${esc(art(item))}" alt="">`:''}<div class="library-detail-actions">${item.externalUrl?`<a class="btn" href="${esc(item.externalUrl)}" target="_blank" rel="noreferrer">Open original</a>`:''}<button class="btn" id="library-detail-play" ${playable(item)?'':'disabled'}>${item.origin==='preview'?'Preview':'Play'}</button><button class="text-action" id="library-detail-save">${item.saved?'Unsave':'Save'}</button><button class="text-action" id="library-detail-edit">Edit</button><button class="text-action" id="library-cast" ${['movie','show'].includes(item.kind)||meta.cast?.length||meta.credits?.length?'':'disabled'}>Cast &amp; credits</button><button class="text-action" id="library-soundtrack" ${['movie','show'].includes(item.kind)||item.mediaType==='album'?'':'disabled'}>${item.mediaType==='album'?'Tracks':'Music'}</button><button class="text-action" id="library-match">Match metadata</button></div>${item.sourcePosts?.length>1?`<details class="source-originals"><summary>Originals · ${item.sourcePosts.length}</summary>${item.sourcePosts.map(post=>`<div class="source-original"><div><strong>${esc(post.platform)}</strong><p>${esc(post.text||post.title||'')}</p></div><a href="${esc(post.url)}" target="_blank" rel="noreferrer">Open original</a></div>`).join('')}</details>`:''}${meta.description?`<p class="library-description">${esc(meta.description)}</p>`:''}${item.mediaType==='series'||item.kind==='show'?`<div id="library-episodes"></div>`:''}<div id="library-detail-status" role="status"></div>`);q('library-detail-play').onclick=()=>{q('modal').close();api.play(item.id)};q('library-detail-edit').onclick=()=>edit(item);q('library-detail-save').onclick=async e=>{item.saved=!item.saved;if(item.saved)item.discoverOnly=false;await save(item);e.target.textContent=item.saved?'Unsave':'Save';refresh()};q('library-cast').onclick=async()=>{let selected=item;try{if(meta.id&&['addon','cinemeta'].includes(meta.provider)&&!meta.cast?.length)selected=await applyMetadata(item,await fullMeta(meta));showCast(selected)}catch(error){q('library-detail-status').textContent=error.message}};q('library-soundtrack').onclick=()=>item.mediaType==='album'?showAlbum(item.metaId.split(':').at(-1)):soundtracks(item);q('library-match').onclick=()=>metadataMatcher(item);if(q('library-episodes'))renderEpisodes(item,q('library-episodes'),episode=>{q('modal').close();api.playEpisode(item,episode)})}
 function showCast(item){const cast=item.metadata?.cast||[],credits=item.metadata?.credits||[];modal('Cast & credits',`<div class="cast-list">${cast.map(person=>`<div>${person.image?`<img src="${esc(person.image)}" alt="">`:''}<span>${esc(person.name)}${person.role?`<small>${esc(person.role)}</small>`:''}</span></div>`).join('')}</div>${credits.length?`<div class="cast-list">${credits.map(person=>`<div><span>${person.url?`<a href="${esc(person.url)}" target="_blank" rel="noreferrer">${esc(person.name)}</a>`:esc(person.name)}<small>${esc(person.role)}</small></span></div>`).join('')}</div>`:''}${cast.length||credits.length?'':'<div class="empty">No cast or credits available</div>'}`)}
 function renderEpisodes(item,root,onSelect){const episodes=item.metadata?.videos||[];const seasons=[...new Set(episodes.map(v=>v.season??0))].sort((a,b)=>a-b);root.innerHTML=`${seasons.length?`<select id="media-season" aria-label="Season">${seasons.map(s=>`<option value="${s}">Season ${s}</option>`).join('')}</select>`:''}<div id="media-episode-list"></div>`;const draw=()=>{const selected=Number(q('media-season')?.value||0),list=q('media-episode-list');list.innerHTML=episodes.filter(v=>(v.season??0)===selected).map((v,i)=>`<button class="episode-choice" data-episode="${esc(v.id)}" aria-label="Play ${esc(v.title)}"><span>${v.episode??''}</span>${esc(v.title)}</button>`).join('');list.querySelectorAll('[data-episode]').forEach(b=>b.onclick=()=>onSelect(episodes.find(v=>v.id===b.dataset.episode)))};q('media-season')?.addEventListener('change',draw);draw()}
 async function ensureItem(meta){const record=LibraryModel.record(meta);let item=items().find(i=>i.id===record.id);if(!item){item=record;await save(item)}return item}
 async function showSearchResults(root,query,type='all'){if(!root)return;const requestId=crypto.randomUUID();root.dataset.request=requestId;const cached=items().filter(i=>!i.parentId&&!i.discoverOnly&&SourceItemModel.matches(i,query));root.innerHTML=`${cached.length?`<div class="library-grid">${cached.map(card).join('')}</div>`:''}<div class="media-search-status" role="status">Searching media…</div>`;bindCards(root);try{const data=await request('search?'+new URLSearchParams({q:query,type}));if(!root.isConnected||root.dataset.request!==requestId)return;const local=items().filter(i=>!i.parentId&&!i.discoverOnly&&SourceItemModel.matches(i,query));data.items=data.items.filter((meta,index,list)=>{const id=LibraryModel.record(meta).id;return !local.some(item=>item.id===id)&&list.findIndex(other=>LibraryModel.record(other).id===id)===index});root.innerHTML=`${local.length?`<div class="library-grid">${local.map(card).join('')}</div>`:''}${data.errors.length?`<details class="provider-errors"><summary>Some providers unavailable</summary>${data.errors.map(error=>`<p>${esc(error)}</p>`).join('')}</details>`:''}<div class="media-search-status" role="status">${!data.items.length&&!local.length&&!data.errors.length?'No media found':''}</div><div class="media-discovery-grid">${data.items.map((meta,i)=>`<article><button data-discover="${i}" class="discovery-art" aria-label="Details for ${esc(meta.title)}">${meta.poster?`<img src="${esc(meta.poster)}" alt="" loading="lazy">`:'<span>♪</span>'}</button><button data-discover="${i}" class="discovery-title">${esc(meta.title)}<small>${esc(meta.artist||meta.year||meta.type)}</small></button>${['song','music'].includes(meta.type)?popularityMarkup('search:'+i):''}<button class="text-action" data-discover-save="${i}" data-media-id="${esc(LibraryModel.record(meta).id)}" ${items().some(item=>item.id===LibraryModel.record(meta).id&&item.saved)?'disabled':''}>${items().some(item=>item.id===LibraryModel.record(meta).id&&item.saved)?'Saved':'Save'}</button></article>`).join('')}</div>`;bindCards(root);bindPopularity(root,key=>key.startsWith('search:')?data.items[Number(key.slice(7))]:null);root.querySelectorAll('[data-discover]').forEach(b=>b.onclick=async()=>{try{const meta=await fullMeta(data.items[Number(b.dataset.discover)]);details(await ensureItem(meta))}catch(error){root.querySelector('[role=status]').textContent=error.message}});root.querySelectorAll('[data-discover-save]').forEach(b=>b.onclick=async()=>{try{const item=await ensureItem(data.items[Number(b.dataset.discoverSave)]);item.saved=true;item.discoverOnly=false;await save(item);b.textContent='Saved';b.disabled=true}catch(error){root.querySelector('[role=status]').textContent=error.message}})}catch(error){if(root.isConnected&&root.dataset.request===requestId)root.textContent=error.message}}
 function addMusicLink(){
  modal('Add music link',`<form id="music-link-form">
   <label class="category-field">Music URL<input name="url" type="url" required placeholder="https://…"></label>
   <label class="category-field">Name<input name="name" autocomplete="off"></label><label class="category-field">Artist<input name="artist" autocomplete="off"></label><label class="category-field">Album<input name="album" autocomplete="off"></label>
   <label><input name="direct" type="checkbox">Direct audio stream</label>
   <div id="music-link-status" role="status"></div><button class="btn">Save</button>
  </form>`);
  q('music-link-form').onsubmit=async event=>{
   event.preventDefault();
   const form=event.currentTarget,data=new FormData(form),button=form.querySelector('button'),message=q('music-link-status');
   button.disabled=true;
   try{
    const source=MusicLinks.source(data.get('url'),data.has('direct'));
    const match=items().find(item=>item.origin==='music-link'&&item.externalUrl===source.externalUrl);
    const title=String(data.get('name')).trim()||match?.title||source.providerName;
    const collections=[...new Set([...(match?.collections||[]),...(collection?[collection]:[])])];
    const item={...match,...source,sourceURL:source.sourceURL,sourceMediaPage:source.sourceMediaPage,
     musicFrame:source.musicFrame,musicYoutubeId:source.musicYoutubeId,
     id:match?.id||crypto.randomUUID(),title,filename:title,artist:String(data.get('artist')).trim()||match?.artist||source.providerName,album:String(data.get('album')).trim()||match?.album||'',kind:'music',mime:'audio/*',
     origin:'music-link',added:match?.added||Date.now(),saved:true,collections};
    await save(item);
    refresh();
    details(item);
   }catch(error){message.textContent=error.message}
   finally{button.disabled=false}
  };
 }
 async function openAddons(){modal('Add-ons',`<button class="text-action" id="media-engine-settings">Playback engine</button><form id="install-media-addon"><label class="category-field">Manifest URL<input id="media-addon-url" type="url" placeholder="https://…/manifest.json" required></label><button class="btn">Add</button></form><div id="addon-status" role="status"></div><div id="media-addon-list"></div>`);q('media-engine-settings').onclick=openEngine;const target=q('media-addon-list'),status=q('addon-status');async function load(){try{const data=await request('addons');if(!target.isConnected)return;target.innerHTML=data.items.map((addon,i)=>`<div class="addon-row"><span>${esc(addon.name)}<small>${esc(addon.version)}</small></span><button class="btn" data-browse-addon="${i}" ${addon.catalogs.length?'':'disabled'}>Browse</button><button class="text-action" data-remove-addon="${addon.key}">Remove</button></div>`).join('');target.querySelectorAll('[data-browse-addon]').forEach(b=>b.onclick=()=>browseAddon(data.items[Number(b.dataset.browseAddon)]));target.querySelectorAll('[data-remove-addon]').forEach(b=>b.onclick=async()=>{await request('addons/remove',{key:b.dataset.removeAddon});load()})}catch(error){if(status.isConnected)status.textContent=error.message}}q('install-media-addon').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;status.textContent='Adding…';try{await request('addons',{url:q('media-addon-url').value.trim()});q('media-addon-url').value='';status.textContent='';load()}catch(error){status.textContent=error.message}finally{button.disabled=false}};load()}
 function browseAddon(addon){modal(esc(addon.name),`<form id="addon-catalog-form"><select id="addon-catalog" aria-label="Catalog">${addon.catalogs.map((c,i)=>`<option value="${i}">${esc(c.name)}</option>`).join('')}</select><div id="addon-catalog-extras"></div><button class="btn">Search</button></form><div id="addon-catalog-status" role="status"></div><div id="addon-catalog-items"></div>`);const renderFields=()=>{const catalog=addon.catalogs[Number(q('addon-catalog').value)];q('addon-catalog-extras').innerHTML=(catalog.extra||[]).map((extra,i)=>`<label class="category-field">${esc(extra.name)}${extra.options?`<select data-extra="${i}"><option value=""></option>${extra.options.map(x=>`<option>${esc(x)}</option>`).join('')}</select>`:`<input data-extra="${i}" ${extra.isRequired?'required':''}>`}</label>`).join('')};q('addon-catalog').onchange=renderFields;renderFields();q('addon-catalog-form').onsubmit=async e=>{e.preventDefault();const catalog=addon.catalogs[Number(q('addon-catalog').value)],extra={};q('addon-catalog-extras').querySelectorAll('[data-extra]').forEach(input=>{extra[catalog.extra[Number(input.dataset.extra)].name]=input.value});const status=q('addon-catalog-status'),root=q('addon-catalog-items');status.textContent='Loading…';try{const data=await request('resource',{key:addon.key,resource:'catalog',type:catalog.type,id:catalog.id,extra});if(!root.isConnected)return;status.textContent=data.items.length?'':'No results';root.innerHTML=data.items.map((meta,i)=>`<button class="metadata-match" data-addon-result="${i}">${meta.poster?`<img src="${esc(meta.poster)}" alt="">`:''}<span>${esc(meta.title)}</span></button>`).join('');root.querySelectorAll('[data-addon-result]').forEach(b=>b.onclick=async()=>{try{const meta=await fullMeta({...data.items[Number(b.dataset.addonResult)],provider:'addon',addonKey:addon.key});details(await ensureItem(meta))}catch(error){status.textContent=error.message}})}catch(error){if(status.isConnected)status.textContent=error.message}}}
 async function episodeItem(parent,episode){const id=parent.id+':episode:'+episode.id;let item=items().find(i=>i.id===id);if(!item){item={...parent,id,parentId:parent.id,title:parent.title+' · '+episode.title,series:parent.title,season:episode.season,episode:episode.episode,mediaVideoId:episode.id,added:Date.now()};await save(item)}return item}
 async function preparePlayback(item){
 if(item.origin==='music-link'&&(item.musicFrame||item.musicYoutubeId)){
  const source=MusicLinks.source(item.externalUrl);
  if(!source.musicFrame&&!source.musicYoutubeId)throw Error('This provider link cannot play here');
  return {item,frameURL:source.musicFrame,youtubeId:source.musicYoutubeId,providerMusic:true};
 }
 if(item.sourceMediaPage&&window.SourceFeeds){const data=await SourceFeeds.api('bandcamp-tracks',{url:item.sourceMediaPage}),track=item.sourceTrackId?data.items.find(track=>track.id===item.sourceTrackId):data.items.length===1?data.items[0]:null;if(!track)throw Error('Choose a track from the source album');item={...item,sourceURL:track.url,sourceTrackId:track.id};await save(item)}if(item.sourceURL){const data=await request('public-stream',{url:item.sourceURL,name:item.title,hls:item.origin==='radio'&&item.metadata?.radioHls});return {item,url:data.url,stream:data,engineMode:data.hls?'hls':'direct'}}if(item.origin==='preview'){const data=await request('music/preview',{id:item.musicTrackId});return {item,url:data.url}}if(item.metadata?.provider==='itunes'&&item.mediaType==='music'){const data=await request('music/preview',{id:item.metaId});return {item,url:data.url}}
 return new Promise(resolve=>{let settled=false;const pending=new Set();modal('Sources',`<div id="choose-source-episodes"></div><div id="choose-source-status" role="status"></div><div id="stream-filters"></div><div id="choose-source-list"></div>`);const dialog=q('modal');const close=()=>{if(dialog.open)return;dialog.removeEventListener('close',close);for(const id of pending)request('engine/stop',{id}).catch(()=>{});if(!settled)resolve(null)};dialog.addEventListener('close',close);
 async function play(stream,selected,force=false,fileIdx){const status=q('choose-source-status');if(!status)return;status.textContent=stream.kind==='engine'||force?'Preparing playback…':'';let playback={url:stream.url,youtubeId:stream.youtubeId,frameURL:stream.frameURL,mode:stream.hls?'hls':'direct'},session;try{if(stream.kind==='engine'||force){playback=await request('engine/prepare',{source:stream.engineSource,mode:force?'compatible':'auto',fileIdx});session=playback.id;if(!dialog.open||settled||!status.isConnected){if(session)request('engine/stop',{id:session}).catch(()=>{});return}if(playback.selectionRequired){pending.add(session);status.textContent='Choose a file';const root=q('choose-source-list');root.innerHTML=playback.files.map((file,index)=>`<button class="engine-file-choice" data-engine-file="${index}">${esc(file.name)}</button>`).join('');root.querySelectorAll('[data-engine-file]').forEach(button=>button.onclick=()=>play(stream,selected,force,playback.files[Number(button.dataset.engineFile)].index));return}}
 selected.discoverOnly=false;await save(selected);if(selected.parentId){const parent=items().find(i=>i.id===selected.parentId);if(parent){parent.discoverOnly=false;await save(parent)}}if(!dialog.open||settled||!status.isConnected){if(session)request('engine/stop',{id:session}).catch(()=>{});return}settled=true;dialog.removeEventListener('close',close);for(const id of pending)if(id!==session)request('engine/stop',{id}).catch(()=>{});pending.clear();dialog.close();resolve({item:selected,url:playback.url,engineSession:session,engineMode:playback.mode,youtubeId:playback.youtubeId,frameURL:playback.frameURL,stream})
 }catch(error){if(session)request('engine/stop',{id:session}).catch(()=>{});if(status.isConnected)status.textContent=error.message}}
 let sourceRequest=0;
 async function streams(selected){
  const requestId=++sourceRequest,status=q('choose-source-status'),root=q('choose-source-list'),filters=q('stream-filters');
  root.innerHTML='';filters.innerHTML='';status.textContent='Loading sources…';
  try{
   const data=await request('addons');
   const id=selected.mediaVideoId||selected.metaId||selected.metadata?.id,type=selected.mediaType||selected.metadata?.type||'movie';
   const inline=selected.metadata?.videos?.find(video=>video.id===id&&video.hasInlineStreams);
   const providers=inline?data.items.filter(addon=>addon.key===selected.addonKey):data.items.filter(addon=>supports(addon,'stream',type,id));
   const results=await Promise.allSettled(providers.map(async addon=>{
    if(inline&&supports(addon,'meta',type,selected.metaId))await request('resource',{key:addon.key,resource:'meta',type,id:selected.metaId});
    return {addon,items:(await request('resource',{key:addon.key,resource:'stream',type,id})).items};
   }));
   if(!root.isConnected||requestId!==sourceRequest)return;
   const rows=results.filter(result=>result.status==='fulfilled').flatMap(result=>result.value.items.map(stream=>({...stream,providerName:result.value.addon.name})));
   if(!rows.length){status.textContent=results.some(result=>result.status==='rejected')?'Sources unavailable':'No sources available';return}
   function draw(visible){
    status.textContent=visible.length?visible.length+' of '+rows.length+' sources':'No sources match these filters';
    root.innerHTML=visible.map((stream,i)=>`<div class="stream-choice"><span>${esc(stream.providerName)}<small>${esc(stream.label)}</small>${stream.details?`<small>${esc(stream.details)}</small>`:''}</span>${['url','engine','youtube','frame'].includes(stream.kind)?`<div class="stream-play-actions"><button class="btn" data-source-stream="${i}">Play</button>${stream.kind==='url'&&stream.engineSource?`<button class="text-action" data-convert-stream="${i}">Convert</button>`:''}</div>`:stream.kind==='external'?`<a href="${esc(stream.url)}" target="_blank" rel="noreferrer">Open</a>`:`<small>${esc(stream.reason)}</small>`}</div>`).join('');
    root.querySelectorAll('[data-source-stream]').forEach(button=>button.onclick=()=>play(visible[Number(button.dataset.sourceStream)],selected));
    root.querySelectorAll('[data-convert-stream]').forEach(button=>button.onclick=()=>play(visible[Number(button.dataset.convertStream)],selected,true));
   }
   StreamFilters.bind(filters,rows,draw);
  }catch(error){if(status?.isConnected&&requestId===sourceRequest)status.textContent=error.message}
 }

 if(!item.mediaVideoId&&item.metadata?.videos?.length)renderEpisodes(item,q('choose-source-episodes'),async video=>streams(await episodeItem(item,video)));else streams(item)
 })}
 async function openEngine(){modal('Playback engine','<div id="engine-state" role="status">Checking…</div><div id="engine-sessions"></div>');try{const state=await request('engine/status');if(!q('engine-state'))return;q('engine-state').innerHTML=`<div class="engine-capability"><span>Torrents</span><span>${state.torrent?'Ready':'Unavailable'}</span></div><div class="engine-capability"><span>Video conversion</span><span>${state.conversion?'Ready':'FFmpeg not found'}</span></div>`;q('engine-sessions').innerHTML=state.sessions.map((session,index)=>`<div class="engine-session"><span>${esc(session.name)}<small>${Math.round(session.progress*100)}% · ${session.peers} peers</small></span><button class="text-action" data-stop-engine="${index}">Stop</button></div>`).join('');q('engine-sessions').querySelectorAll('[data-stop-engine]').forEach(button=>button.onclick=async()=>{await request('engine/stop',{id:state.sessions[Number(button.dataset.stopEngine)].id});openEngine()})}catch(error){if(q('engine-state'))q('engine-state').textContent=error.message}}

 async function providerSubtitles(item,stream){const hash=stream?.videoHash||await LibraryModel.subtitleHash(item.blob);const list=(stream?.subtitles||[]).map(s=>({...s,addonKey:stream.addonKey})),addons=(await request('addons')).items,id=item.mediaVideoId||item.metaId||item.metadata?.id,type=item.mediaType||item.metadata?.type;const results=await Promise.allSettled(addons.filter(a=>supports(a,'subtitles',type,id)).map(a=>request('resource',{key:a.key,resource:'subtitles',type,id:hash&&supports(a,'subtitles',type,hash)?hash:id,extra:{videoID:id,videoHash:hash,videoSize:stream?.videoSize||item.blob?.size||item.size,filename:item.filename}})));for(const result of results)if(result.status==='fulfilled')list.push(...result.value.items);return list}
 async function soundtracks(item){const initial=item.metadata?.title||item.title;modal('Music',`<form id="soundtrack-search"><input id="soundtrack-query" value="${esc(initial)}" required aria-label="Soundtrack title"><button class="btn">Search</button></form><div id="soundtrack-status" role="status"></div><div id="soundtrack-results"></div>`);const lookup=async()=>{const status=q('soundtrack-status'),root=q('soundtrack-results');status.textContent='Searching…';try{const data=await request('music/search?'+new URLSearchParams({q:q('soundtrack-query').value}));if(!root.isConnected)return;status.textContent=data.items.length?'':'No soundtrack albums found';root.innerHTML=data.items.map((album,i)=>`<button class="metadata-match" data-soundtrack-album="${i}">${album.poster?`<img src="${esc(album.poster)}" alt="">`:''}<span>${esc(album.title)}<small>${esc(album.artist)} · ${album.count} tracks</small></span></button>`).join('');root.querySelectorAll('[data-soundtrack-album]').forEach(b=>b.onclick=()=>showAlbum(data.items[Number(b.dataset.soundtrackAlbum)].id))}catch(error){if(status.isConnected)status.textContent=error.message}};q('soundtrack-search').onsubmit=e=>{e.preventDefault();lookup()};lookup()}
 const popularityCache=new Map(),insightQueue=[];
 let insightRequests=0;
 function insightInput(item){
  const meta=item.metadata||{};
  return {title:meta.title||item.title,artist:item.artist,album:item.album||meta.album,
   duration:item.duration||meta.duration,mbid:meta.recordingMbid,videoId:item.musicVideoId||item.musicYoutubeId};
 }
 function insightJob(work){
  insightQueue.push(work);
  function next(){
   while(insightRequests<2&&insightQueue.length){
    const job=insightQueue.shift();
    insightRequests++;
    Promise.resolve().then(job).catch(()=>{}).finally(()=>{insightRequests--;next()});
   }
  }
  next();
 }
 function popularityMarkup(index){return `<details class="music-popularity" data-insight="${esc(index)}"><summary aria-label="Popularity and sources">Popularity</summary><div class="music-popularity-data"></div></details>`}
 function bindPopularity(root,lookup){
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);start(entry.target)}
  },{rootMargin:'100px'});
  function start(node){
   if(node.dataset.loaded)return;
   const item=lookup(node.dataset.insight);
   if(!item)return;
   node.dataset.loaded='true';
   if(!item.artist){node.hidden=true;return}
   insightJob(async()=>{
    if(!node.isConnected)return;
    const input=insightInput(item),key=JSON.stringify(input),data=node.querySelector('.music-popularity-data'),summary=node.querySelector('summary');
    let waiting=popularityCache.get(key);
    if(!waiting){
     waiting=request('music/popularity',input).catch(error=>{popularityCache.delete(key);throw error});
     if(popularityCache.size>=150)popularityCache.delete(popularityCache.keys().next().value);
     popularityCache.set(key,waiting);
    }
    try{
     const result=await waiting;
     if(!node.isConnected)return;
     const format=new Intl.NumberFormat(undefined,{notation:'compact',maximumFractionDigits:1});
     summary.textContent=result.estimate===null?'No estimate':'≈'+format.format(result.estimate);
     for(const metric of result.metrics){
      const link=document.createElement('a');
      link.href=metric.url;link.target='_blank';link.rel='noreferrer';
      link.textContent=metric.provider+' · '+Number(metric.count).toLocaleString()+' '+metric.unit;
      data.append(link);
     }
     const note=document.createElement('small');
     note.textContent=result.metrics.length?'Available sources only. Uses the larger scrobble count to limit overlap.':'No matching public counts available';
     data.append(note);
    }catch{if(node.isConnected){summary.textContent='No estimate';data.textContent='Popularity source unavailable'}}
   });
  }
  for(const node of root.querySelectorAll('[data-insight]')){
   node.addEventListener('toggle',()=>{if(node.open){observer.unobserve(node);start(node)}});
   observer.observe(node);
  }
 }
 function showCredits(item,back){
  modal('Credits',`<button id="back-to-credited-song" class="text-action">Back to song</button><div id="music-credits-status" role="status">Looking up credits…</div><div class="music-credits-list"></div>`);
  q('back-to-credited-song').onclick=back;
  const root=document.querySelector('.music-credits-list'),status=q('music-credits-status');
  request('music/credits',insightInput(item)).then(result=>{
   if(!root.isConnected)return;
   const groups=new Map();
   for(const credit of result.credits){
    if(!groups.has(credit.role))groups.set(credit.role,[]);
    groups.get(credit.role).push(credit);
   }
   status.textContent=groups.size?'':'No matching recording credits found';
   for(const [role,credits] of groups){
    const group=document.createElement('section'),heading=document.createElement('h3');
    heading.textContent=role.charAt(0).toUpperCase()+role.slice(1);
    group.append(heading);
    for(const credit of credits){
     const link=document.createElement('a');
     link.href=credit.url;link.target='_blank';link.rel='noreferrer';link.textContent=credit.name;group.append(link);
    }
    root.append(group);
   }
   if(groups.size&&result.recording){
    const source=document.createElement('a');
    source.href=result.recording;source.target='_blank';source.rel='noreferrer';source.textContent='Recording on MusicBrainz';root.append(source);
   }
  }).catch(()=>{if(root.isConnected)status.textContent='Credits lookup unavailable'});
 }
 function releaseDate(value){
  if(!/^\d{4}(?:-\d{2}){0,2}$/.test(value||''))return '';
  if(value.length===4)return value;
  const date=new Date(value);
  return Number.isNaN(date.valueOf())?'':new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',...(value.length===10?{day:'numeric'}:{}),timeZone:'UTC'}).format(date);
 }
 function musicHeader(info,actions){
  return `<div class="music-release-head">${info.poster?`<img src="${esc(info.poster)}" alt="">`:''}<div class="music-release-summary">
    ${info.artist?`<p>${esc(info.artist)}</p>`:''}
    <div class="music-release-facts">${[releaseDate(info.releaseDate),info.count?info.count+' tracks':'',info.rating].filter(Boolean).map(value=>`<span>${esc(value)}</span>`).join('')}</div>
    <div id="music-release-label"></div><div class="library-detail-actions">${actions}</div>
   </div></div>`;
 }
 const labelMatches=new Map();
 async function displayLabels(info,back){
  const root=q('music-release-label');
  if(!root||!info.title||!info.artist)return;
  try{
   const params=new URLSearchParams({title:info.title,artist:info.artist,
    ...(info.releaseDate?{date:info.releaseDate}:{}),...(info.count?{count:info.count}:{})}).toString();
   let result=labelMatches.get(params);
   if(!result){
    result=await request('music/label-match?'+params);
    if(labelMatches.size>=80)labelMatches.delete(labelMatches.keys().next().value);
    labelMatches.set(params,result);
   }
   if(!root.isConnected)return;
   if(!result.labels.length){root.replaceChildren();return}
   root.replaceChildren();
   for(const label of result.labels){
    const button=document.createElement('button');
    button.className='text-action music-label-link';button.textContent=label.name;
    button.setAttribute('aria-label','Releases from '+label.name);
    button.onclick=()=>showLabel(label,back);
    root.append(button);
   }
  }catch{
   if(!root.isConnected)return;
   const retry=document.createElement('button');
   retry.className='text-action';retry.textContent='Retry label lookup';
   retry.onclick=()=>{retry.disabled=true;displayLabels(info,back)};
   root.replaceChildren(retry);
  }
 }
 function showLabel(label,back){
  modal(esc(label.name),`<div class="music-label-controls">
   <button class="text-action" id="back-from-label">Back</button><div aria-label="Label catalog" role="group">
    <button class="text-action" id="label-show-releases" aria-pressed="true">Releases</button>
    <button class="text-action" id="label-show-artists" aria-pressed="false">Artists</button>
   </div></div>
   <ol class="music-label-releases"></ol><div id="music-label-status" role="status"></div><button class="btn" id="more-label-releases" hidden></button>`);
  const root=document.querySelector('.music-label-releases'),status=q('music-label-status'),more=q('more-label-releases');
  const tabs=[q('label-show-releases'),q('label-show-artists')],releases=new Map(),artists=new Map();
  let offset=0,view='releases',loading=false,failed=false;
  q('back-from-label').onclick=back;
  for(const [index,tab] of tabs.entries())tab.onclick=()=>{view=index?'artists':'releases';draw()};
  function draw(){
   tabs.forEach((tab,index)=>tab.setAttribute('aria-pressed',String(index===(view==='artists'?1:0))));
   root.replaceChildren();
   const entries=view==='artists'?[...artists.values()].sort((a,b)=>a.name.localeCompare(b.name)):[...releases.values()];
   for(const item of entries){
    const row=document.createElement('li'),link=document.createElement('a');
    link.href=item.url;link.target='_blank';link.rel='noreferrer';link.textContent=item.title||item.name;row.append(link);
    if(view==='releases'){
     const context=document.createElement('small');
     context.textContent=[item.artist,releaseDate(item.date)].filter(Boolean).join(' · ');row.append(context);
    }
    root.append(row);
   }
   status.textContent=loading?'Loading catalog…':failed?'Catalog unavailable':view==='artists'&&offset!==null?'Artists from '+releases.size+' loaded releases':entries.length?'':'Nothing listed';
   more.hidden=offset===null||loading;
   more.textContent=failed?'Retry':'More '+view;
  }
  async function load(){
   loading=true;failed=false;draw();
   try{
    const data=await request('music/label-releases?'+new URLSearchParams({id:label.id,offset}));
    if(!root.isConnected)return;
    for(const item of data.items){
     releases.set(item.id||item.url+'|'+item.title,item);
     for(const artist of item.artists||[])artists.set(artist.id,artist);
    }
    offset=data.next;
   }catch{failed=true}
   finally{loading=false;if(root.isConnected)draw()}
  }
  more.onclick=load;load();
 }
 function bindReleaseEditions(item){
  const panel=q('song-release-editions');
  if(!panel)return;
  const root=panel.querySelector('ul'),status=panel.querySelector('[role=status]'),more=panel.querySelector('button'),seen=new Set();
  let offset=0,loading=false;
  async function load(){
   if(loading||offset===null)return;
   loading=true;more.disabled=true;status.textContent='Loading editions…';
   try{
    const data=await request('music/editions',{...insightInput(item),offset});
    if(!panel.isConnected)return;
    for(const entry of data.items){
     if(seen.has(entry.id))continue;
     seen.add(entry.id);
     const row=document.createElement('li'),link=document.createElement('a'),meta=document.createElement('small');
     link.href='https://musicbrainz.org/release/'+encodeURIComponent(entry.id);
     link.target='_blank';link.rel='noreferrer';link.textContent=entry.title;
     meta.textContent=[releaseDate(entry.date),entry.kind,entry.country].filter(Boolean).join(' · ');
     row.append(link,meta);root.append(row);
    }
    offset=data.next;more.hidden=offset===null;more.textContent='More editions';
    status.textContent=seen.size?'':'No matching release editions found';
   }catch{
    if(panel.isConnected){status.textContent='Release editions unavailable';more.textContent='Retry';more.hidden=false}
   }finally{loading=false;more.disabled=false}
  }
  panel.addEventListener('toggle',()=>{if(panel.open&&!seen.size&&!loading&&more.hidden)load()});
  more.onclick=load;
 }
 function showSong(item){
  const meta=item.metadata||{},albumId=item.albumId||meta.albumId;
  const info={artist:item.artist,poster:art(item),releaseDate:item.releaseDate||meta.releaseDate||meta.year,rating:item.rating||meta.rating};
  modal(esc(item.title),musicHeader(info,`<button class="btn" id="library-detail-play" ${playable(item)?'':'disabled'}>${item.origin==='preview'?'Preview':'Play'}</button>
    <button class="text-action" id="library-detail-save">${item.saved?'Unsave':'Save'}</button><button class="text-action" id="library-detail-edit">Edit</button>
    ${item.artist?'<button class="text-action" id="view-song-credits">Credits</button>':''}
    ${item.blob?'<button class="text-action" id="match-song-metadata">Match metadata</button>':''}
    ${albumId?`<button class="text-action" id="view-song-album">${esc(item.album||meta.album||'View album')}</button>`:''}
    ${item.externalUrl?`<a class="text-action" href="${esc(item.externalUrl)}" target="_blank" rel="noreferrer">Open original</a>`:''}`)+
    (!albumId&&item.album?`<p class="music-song-album">${esc(item.album)}</p>`:'')+
    (item.artist?'<details id="song-release-editions"><summary>Release editions</summary><ul></ul><p role="status"></p><button class="text-action" hidden>More editions</button></details>':''));
  q('library-detail-play').onclick=async()=>{if(!items().some(row=>row.id===item.id))await save(item);q('modal').close();api.play(item.id)};
  q('library-detail-edit').onclick=async()=>{if(!items().some(row=>row.id===item.id))await save(item);edit(item)};
  q('library-detail-save').onclick=async event=>{item={...item,saved:!item.saved,discoverOnly:false};await save(item);event.target.textContent=item.saved?'Unsave':'Save';refresh()};
  q('match-song-metadata')?.addEventListener('click',()=>metadataMatcher(item));
  bindReleaseEditions(item);
  q('view-song-credits')?.addEventListener('click',()=>showCredits(item,()=>showSong(item)));
  q('view-song-album')?.addEventListener('click',()=>showAlbum(albumId,()=>showSong(item)));
  if(item.album||meta.album)displayLabels({title:item.album||meta.album,artist:info.artist,releaseDate:info.releaseDate},()=>showSong(item));
 }
 function songRecord(track){return {id:'media:music:itunes:'+track.id,filename:track.title,title:track.title,artist:track.artist,album:track.album,albumId:track.albumId,releaseDate:track.releaseDate,disc:track.disc,track:track.track,kind:'music',mime:'audio/mpeg',origin:'preview',hasPreview:track.preview,rating:track.rating,musicTrackId:track.id,duration:track.duration,externalUrl:track.url,poster:track.poster,added:Date.now(),saved:true,collections:[]}}
 function albumTrack(track){
  const record=songRecord(track),existing=items().find(item=>item.id===record.id);
  const metadata={...record,...existing};
  for(const key of ['albumId','releaseDate','rating'])metadata[key]||=record[key];
  return {...metadata,saved:!!existing?.saved};
 }
 async function showAlbum(id,back){
  try{
   const data=await request('music/album?'+new URLSearchParams({id}));
   modal(esc(data.album.title),musicHeader(data.album,`<button class="btn" id="save-soundtrack-album">Save album</button>${back?'<button class="text-action" id="back-to-song">Back to song</button>':''}`)+
    `<ol class="soundtrack-track-list">${data.tracks.map((track,i)=>`<li>
      <span class="music-track-number">${track.track||i+1}</span>
      <button class="text-action music-track-details" data-play-album-track="${i}">${esc(track.title)}<small>${[track.artist,track.rating].filter(Boolean).map(esc).join(' · ')}</small></button>
      ${popularityMarkup(i)}
      <details class="music-track-menu"><summary aria-label="Options for ${esc(track.title)}">⋯</summary>
       <div class="music-track-menu-items"><button class="text-action" data-track-details="${i}">View song</button>
       <button class="text-action" data-save-track="${i}">${albumTrack(track).saved?'Saved':'Save'}</button></div>
      </details>
    </li>`).join('')}</ol><div id="soundtrack-album-status" role="status"></div>`);
   const root=q('modal');
   q('back-to-song')?.addEventListener('click',back);
   displayLabels(data.album,()=>showAlbum(id,back));
   bindPopularity(root,value=>albumTrack(data.tracks[Number(value)]));
   for(const menu of root.querySelectorAll('.soundtrack-track-list details'))menu.addEventListener('toggle',()=>{
    if(menu.open)for(const other of root.querySelectorAll('.soundtrack-track-list details[open]'))if(other!==menu)other.open=false;
   });
   for(const button of root.querySelectorAll('[data-track-details]'))button.onclick=()=>showSong(albumTrack(data.tracks[Number(button.dataset.trackDetails)]));
   for(const button of root.querySelectorAll('[data-save-track]'))button.onclick=async()=>{
    await save({...albumTrack(data.tracks[Number(button.dataset.saveTrack)]),saved:true});
    button.textContent='Saved';
   };
   for(const button of root.querySelectorAll('[data-play-album-track]'))button.onclick=async()=>{
    const record=albumTrack(data.tracks[Number(button.dataset.playAlbumTrack)]);
    if(!record.hasPreview)return showSong(record);
    await save(record);root.close();api.play(record.id);
   };
   q('save-soundtrack-album').onclick=async event=>{
    for(const track of data.tracks)await save({...albumTrack(track),saved:true});
    event.target.textContent='Saved';
   };
  }catch(error){alertStatus(error.message)}
 }

 return {open,refresh,edit,details,enrich,preparePlayback,providerSubtitles,request,showSearchResults,episodeItem,openAddons};
 }};
})();
