const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn,execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {once}=require('node:events');

const run=promisify(execFile);

const root=path.resolve(__dirname,'..');
const settings={};
try{Object.assign(settings,require('node:util').parseEnv(require('node:fs').readFileSync(path.join(root,'.env'),'utf8')))}catch(error){if(error.code!=='ENOENT')throw error}
const storage=path.join(root,'.local', 'nav-releases');
const pointer=path.join(storage,'active');
const channel=process.env.NAV_UPDATE_BRANCH||settings.NAV_UPDATE_BRANCH;
const signer=(process.env.NAV_UPDATE_SIGNER||settings.NAV_UPDATE_SIGNER)?.toUpperCase();
const commitPattern=/^[a-f0-9]{40}$/;
let child,active,stopping=false,timer;
const git=(...args)=>run('git',args,{cwd:root,timeout:120000});

async function stop(){
 if(!child||child.exitCode!==null||child.signalCode)return;
 const exited=once(child,'exit');
 child.kill();
 const deadline=setTimeout(()=>child.kill('SIGKILL'),10000);
 try{await exited}finally{clearTimeout(deadline)}
}
function launch(directory,revision){
 child=spawn(process.execPath,['--env-file-if-exists='+path.join(root,'.env'),'server.js'],{
  cwd:directory,stdio:'inherit',env:{...process.env,NAV_RUNNING_REVISION:revision}
 });
 child.envRevision=revision;
 child.on('error',error=>console.error('Nav could not start:',error.message));
}
async function verify(revision){
 const {stdout}=await git('log','-1','--format=%G? %GF',revision);
 const [status,fingerprint]=stdout.trim().split(' ');
 if(status!=='G'||fingerprint?.toUpperCase()!==signer)throw Error('Release signature could not be verified');
}
async function ready(revision){
 const port=process.env.PORT||settings.PORT||'3000';
 for(let i=0;i<30&&!stopping;i++){
  try{
   const response=await fetch('http://127.0.0.1:'+port+'/api/nav-version',{signal:AbortSignal.timeout(500)});
   if(response.ok&&(await response.json()).revision===revision)return true;
  }catch{}
  if(child.exitCode!==null||child.signalCode)return false;
  await new Promise(resolve=>setTimeout(resolve,500));
 }
 return false;
}
async function check(){
 if(stopping)return;
 try{
  await git('fetch','--no-tags','https://github.com/shinebry/nav.git','refs/heads/'+channel);
  const revision=(await git('rev-parse','FETCH_HEAD')).stdout.trim();
  if(revision===active)return;
  if(!commitPattern.test(revision))throw Error('Invalid release commit');
  await git('merge-base','--is-ancestor',active,revision);
  await verify(revision);
  const directory=await fs.mkdtemp(path.join(storage,'release-'));
  const archive=path.join(directory,'release.tar');
  try{
   await git('archive','--output='+archive,revision);
   await run('tar',['-xf',archive,'-C',directory],{timeout:120000});
   await fs.unlink(archive);
   await run('npm',['ci','--omit=dev','--no-audit','--no-fund'],{cwd:directory,timeout:300000});
   await fs.symlink(path.join(root,'.local'),path.join(directory,'.local'),'dir');
   if(stopping)return;
   await stop();
   if(stopping)return;
   launch(directory,revision);
   if(!await ready(revision))throw Error('New release failed its startup check');
   await fs.writeFile(pointer+'.tmp',JSON.stringify({directory,revision}),{mode:0o600});
   await fs.rename(pointer+'.tmp',pointer);
   active=revision;
   currentDirectory=directory;
   console.log('Nav updated to',revision.slice(0,12));
  }catch(error){
   if(child?.spawnargs&&currentDirectory!==directory&&child.envRevision===revision){await stop();if(!stopping)launch(currentDirectory,active)}
   await fs.rm(directory,{recursive:true,force:true});
   throw error;
  }
 }catch(error){
  console.error('Nav update deferred:',error.code||error.message);
 }finally{
  if(!stopping)timer=setTimeout(check,15*60*1000);
 }
}
let currentDirectory=root;
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,async()=>{
 stopping=true;clearTimeout(timer);await stop();process.exit(0);
});
(async()=>{
 if(!channel||!signer||!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(channel))throw Error('Set NAV_UPDATE_BRANCH and NAV_UPDATE_SIGNER for managed updates');
 active=(await git('rev-parse','HEAD')).stdout.trim();
 await fs.mkdir(storage,{recursive:true,mode:0o700});
 try{
  const release=JSON.parse(await fs.readFile(pointer,'utf8'));
  if(!commitPattern.test(release.revision)||path.dirname(release.directory)!==storage||!path.basename(release.directory).startsWith('release-'))throw Error('Invalid release record');
  await fs.access(path.join(release.directory,'server.js'));
  currentDirectory=release.directory;
  active=release.revision;
 }catch(error){if(error.code!=='ENOENT')throw error}
 launch(currentDirectory,active);
 await check();
})().catch(error=>{console.error(error.message);process.exitCode=1});
