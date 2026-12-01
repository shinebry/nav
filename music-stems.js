const fs=require('node:fs');
const fsp=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {pipeline}=require('node:stream/promises');
const {spawn,execFile}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');

const names=['vocals','drums','bass','other'];
const localDemucs=path.join(__dirname,'.local','demucs','bin','demucs');
const command=process.env.NAV_DEMUCS_PATH||(fs.existsSync(localDemucs)?localDemucs:'demucs');
const modelCache=process.env.TORCH_HOME||path.join(__dirname,'.local','demucs-models');
let active;
const jobs=new Map();

function available(){
 return new Promise(resolve=>execFile(command,['--help'],{timeout:15000},error=>resolve(!error)));
}

async function remove(job){
 if(jobs.get(job.id)!==job)return;
 jobs.delete(job.id);
 clearTimeout(job.timeout);
 if(job.process&&job.process.exitCode===null&&!job.process.signalCode){
  job.process.kill('SIGKILL');
  await once(job.process,'close').catch(()=>{});
 }
 if(active===job)active=null;
 await fsp.rm(job.directory,{recursive:true,force:true});
}

async function start(req){
 if(active)throw Object.assign(Error('Another track is being separated'),{status:409});
 const job={id:randomUUID(),state:'uploading'};
 active=job;
 try{
  if(!await available())throw Object.assign(Error('Install Demucs on the Nav server to separate tracks'),{status:503});
  job.directory=await fsp.mkdtemp(path.join(os.tmpdir(),'nav-music-stems-'));
  jobs.set(job.id,job);
  const extension=String(req.headers['x-audio-extension']||'');
  const input=path.join(job.directory,'track.'+(/^(mp3|m4a|wav|flac|ogg|opus|aac|aiff|wma|webm)$/i.test(extension)?extension:'audio'));
  await pipeline(req,fs.createWriteStream(input,{mode:0o600}));
  job.state='processing';
  const output=path.join(job.directory,'htdemucs','track');
  const process=spawn(command,['-n','htdemucs','-d','cpu','--shifts','0','--out',job.directory,input],{stdio:'ignore',env:{
   ...global.process.env,TORCH_HOME:modelCache,OMP_NUM_THREADS:global.process.env.NAV_DEMUCS_THREADS||'2',MKL_NUM_THREADS:global.process.env.NAV_DEMUCS_THREADS||'2'
  }});
  job.process=process;job.output=output;
  job.timeout=setTimeout(()=>{process.kill('SIGKILL');job.message='Separation timed out'},45*60*1000);
  job.timeout.unref();
  process.on('error',()=>{job.message='Demucs could not start'});
  process.on('close',async code=>{
   if(jobs.get(job.id)!==job)return;
   clearTimeout(job.timeout);
   if(active===job)active=null;
   try{
    if(code!==0)throw Error();
    await Promise.all(names.map(name=>fsp.access(path.join(output,name+'.wav'))));
    job.state='ready';
   }catch{job.state='error';job.message||='Demucs could not separate this track. Check the file and Demucs model setup.'}
   await fsp.rm(input,{force:true}).catch(()=>{});
   job.timeout=setTimeout(()=>remove(job).catch(()=>{}),15*60*1000);
   job.timeout.unref();
  });
  return {id:job.id,state:job.state};
 }catch(error){
  if(job.directory)await remove(job);
  if(active===job)active=null;
  throw error;
 }
}

async function handleStems(req,res,route,reply){
 if(route==='stems'&&req.method==='POST'){reply(202,await start(req));return true}
 const match=/^stems\/([a-f0-9-]{36})(?:\/(vocals|drums|bass|other))?$/.exec(route);
 if(!match)return false;
 const [,id,name]=match,job=jobs.get(id);
 if(!job){reply(404,{error:'Stem session expired'});return true}
 if(req.method==='DELETE'&&!name){await remove(job);reply(200,{ok:true});return true}
 if(req.method==='GET'&&!name){reply(200,{state:job.state,error:job.message,stems:job.state==='ready'?names:undefined});return true}
 if(req.method==='GET'&&name&&job.state==='ready'){
  const file=path.join(job.output,name+'.wav'),{size}=await fsp.stat(file);
  res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':size,'Cache-Control':'no-store'});
  await pipeline(fs.createReadStream(file),res).catch(()=>{});
  return true;
 }
 reply(409,{error:'Stems are still being prepared'});
 return true;
}

module.exports={handleStems,closeStems:()=>Promise.allSettled([...jobs.values()].map(remove))};
