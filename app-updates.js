const {execFile,spawn}=require('node:child_process');
const {promisify}=require('node:util');
const {trustedLocalRequest}=require('./local-access');
const {version}=require('./package.json');
const run=promisify(execFile);
const appId=/^[a-zA-Z][\w-]*(?:\.[a-zA-Z0-9_][\w-]*){2,}$/;
const installScopes=new Set(['user','system']);
const pending=new Set();

async function installed(){
 const {stdout}=await run('flatpak',['list','--app','--columns=application,name,installation'],{timeout:10000});
 return stdout.trim().split('\n').flatMap(row=>{
  const [id,name,scope]=row.split('\t');
  return appId.test(id)&&installScopes.has(scope)?[{id,name:name||id,scope}]:[];
 });
}
async function handleAppUpdates(req,res,url){
 if(!url.pathname.startsWith('/api/apps/'))return false;
 const reply=(status,data)=>{
  res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
 };
 if(!trustedLocalRequest(req)){reply(403,{error:'App management is available on the local desktop'});return true}
 try{
  if(req.method==='GET'&&url.pathname==='/api/apps/installed'){
   reply(200,{apps:await installed(),version});
  }else if(req.method==='POST'&&['/api/apps/update','/api/apps/launch'].includes(url.pathname)){
   if(req.headers['content-type']!=='application/json'){reply(415,{error:'Expected JSON'});return true}
   let body='';
   for await(const chunk of req){body+=chunk;if(body.length>2048){reply(413,{error:'Request too large'});return true}}
   let input;
   try{input=JSON.parse(body)}catch{reply(400,{error:'Invalid request'});return true}
   const app=(await installed()).find(entry=>entry.id===input?.id&&entry.scope===input?.scope);
   if(!app){reply(404,{error:'Installed app not found'});return true}
   const key=app.scope+':'+app.id;
   if(pending.has(key)){reply(409,{error:'This app is currently updating'});return true}
   if(url.pathname.endsWith('/update')){
    pending.add(key);
    try{await run('flatpak',['update','--noninteractive','--'+app.scope,app.id],{timeout:20*60*1000,maxBuffer:2*1024*1024})}
    finally{pending.delete(key)}
   }else{
    const program=spawn('flatpak',['run','--'+app.scope,app.id],{stdio:'ignore',detached:true});
    await new Promise((resolve,reject)=>{program.once('spawn',resolve);program.once('error',reject)});
    program.unref();
   }
   reply(200,{ok:true});
  }else reply(404,{error:'Unknown app action'});
 }catch(error){
  if(error.code==='ENOENT')reply(503,{version,error:'Flatpak is unavailable on this desktop'});
  else reply(502,{error:'The desktop app manager could not complete this action'});
 }
 return true;
}
module.exports={handleAppUpdates};
