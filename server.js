const {handleAppUpdates}=require('./app-updates');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {searchCatalog}=require('./catalog');
const {handleMatrix,stopMatrix}=require('./matrix');
const {handleEmail}=require('./email');
const {handleSources,startSourcePolling}=require('./source-service');
const {handleMediaProviders,closeMediaEngine}=require('./media-providers');
const root=__dirname,types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.gif':'image/gif'};
const server=http.createServer(async(req,res)=>{let url;try{url=new URL(req.url,'http://localhost')}catch{res.writeHead(400);return res.end('Invalid request')}
if(await handleMatrix(req,res,url))return;
if(await handleEmail(req,res,url))return;
if(await handleMediaProviders(req,res,url))return;
if(await handleSources(req,res,url))return;
if(await handleAppUpdates(req,res,url))return;
if(url.pathname==='/api/nav-version'&&req.method==='GET'){
 res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
 return res.end(JSON.stringify({revision:process.env.NAV_RUNNING_REVISION||null}));
}
if(url.pathname==='/api/catalog'){try{const result=await searchCatalog(url.searchParams.get('type'),url.searchParams.get('q'));res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(result))}catch(e){res.writeHead(e.status||503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.status?e.message:'Database unavailable. Try again when network access is available.'}))}return}
let p;try{p=path.join(root,decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname))}catch{res.writeHead(400);return res.end('Invalid path')}if(!p.startsWith(root+path.sep)||path.relative(root,p).split(path.sep).some(part=>part.startsWith('.'))){res.writeHead(403);return res.end()}
fs.readFile(p,(err,data)=>{res.writeHead(err?404:200,{'Content-Type':types[path.extname(p)]||'text/plain','Cache-Control':'no-cache'});res.end(err?'Not found':data)})}).listen(process.env.PORT||3000,process.env.NAV_HOST||(process.env.MATRIX_ACCESS_TOKEN?'127.0.0.1':'0.0.0.0'),()=>console.log('App running on port '+(process.env.PORT||3000)));

const stopSourcePolling=startSourcePolling();
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{stopSourcePolling();stopMatrix();server.close();closeMediaEngine().finally(()=>process.exit(0))});
