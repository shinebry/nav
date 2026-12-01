const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {MatrixClient, SimpleFsStorageProvider, RustSdkCryptoStorageProvider, LogService} = require('matrix-bot-sdk');
const {StoreType} = require('@matrix-org/matrix-sdk-crypto-nodejs');

LogService.setLogger({trace(){},debug(){},info(){},warn(){},error(){}});

class MatrixError extends Error {
  constructor(message, status = 503, unknown = false) {
    super(message);
    this.status = status;
    this.deliveryUnknown = unknown;
  }
}

class NavMatrixClient extends MatrixClient {
  typing = new Map();
  receipts = new Map();

  async processSync(raw, emit) {
    await super.processSync(raw, emit);
    for (const room of Object.keys(raw?.rooms?.leave || {})) {
      this.typing.delete(room);
      this.receipts.delete(room);
    }
    for (const [room, entry] of Object.entries(raw?.rooms?.join || {})) {
      for (const event of entry.ephemeral?.events || []) {
        if (event.type === 'm.typing') this.typing.set(room, {users: event.content?.user_ids || [], expires: Date.now() + 30000});
        if (event.type !== 'm.receipt') continue;
        const receipts = this.receipts.get(room) || new Map();
        for (const [id, kinds] of Object.entries(event.content || {})) {
          for (const [user, info] of Object.entries(kinds?.['m.read'] || {})) {
            if (!info.thread_id || info.thread_id === 'main') receipts.set(user, id);
          }
        }
        this.receipts.set(room, receipts);
      }
    }
    this.synced = true;
  }
}

let session, starting, changing;
const dataDir = () => path.resolve(process.env.MATRIX_DATA_DIR || path.join(__dirname, '.local/matrix-client'));
const sessionFile = () => path.join(dataDir(), 'account.json');
function homeserver(input) {
  let url;
  try { url = new URL(input.trim()); } catch { throw new MatrixError('Enter a Matrix homeserver URL', 400); }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))) {
    throw new MatrixError('Use an HTTPS homeserver URL. Local homeservers can use HTTP.', 400);
  }
  return url.origin;
}
function matrixConfig() {
  try { return JSON.parse(fs.readFileSync(sessionFile(), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw new MatrixError('Could not read the saved Matrix connection'); }
  return process.env.MATRIX_ACCESS_TOKEN ? {
    url: homeserver(process.env.MATRIX_HOMESERVER || 'http://127.0.0.1:8008'),
    token: process.env.MATRIX_ACCESS_TOKEN
  } : null;
}
function saveConfig(config) {
  fs.mkdirSync(dataDir(), {recursive:true, mode:0o700});
  const temp = sessionFile() + '.' + crypto.randomUUID();
  try {
    fs.writeFileSync(temp, JSON.stringify(config), {mode:0o600, flag:'wx'});
    fs.renameSync(temp, sessionFile());
  } finally { fs.rmSync(temp, {force:true}); }
}
async function requestLogin(url, username, password) {
  let response;
  try {
    response = await fetch(url + '/_matrix/client/v3/login', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        type:'m.login.password', identifier:{type:'m.id.user', user:username},
        password, initial_device_display_name:'Nav'
      })
    });
  } catch { throw new MatrixError('Could not reach the homeserver. Check its URL and network connection.'); }
  const data = await response.json().catch(() => ({}));
  if (response.status === 429) throw new MatrixError('Too many login attempts. Wait a moment and try again.', 429);
  if (data.errcode === 'M_UNRECOGNIZED' || response.status === 404) {
    throw new MatrixError('This homeserver does not offer password login. Use a dedicated Matrix device token.', 400);
  }
  if (!response.ok || typeof data.access_token !== 'string') throw new MatrixError('Matrix sign-in was rejected. Check your credentials and homeserver.', 401);
  return data.access_token;
}
async function startMatrix(config) {
  fs.mkdirSync(dataDir(), {recursive:true, mode:0o700});
  const probe = new MatrixClient(config.url, config.token);
  let identity;
  try { identity = await probe.doRequest('GET', '/_matrix/client/v3/account/whoami', null, null, 15000); }
  catch { throw new MatrixError('Could not verify this Matrix session. Check the homeserver or sign in again.', 401); }
  if (!identity.device_id || !identity.user_id) throw new MatrixError('Use a Matrix device token with encryption support', 400);
  const accountKey = crypto.createHash('sha256').update(config.url + '\0' + identity.user_id).digest('hex').slice(0, 24);
  const stateDir = path.join(dataDir(), crypto.createHash('sha256').update(config.url + '\0' + identity.user_id + '\0' + identity.device_id).digest('hex').slice(0,24));
  if (session?.stateDir === stateDir) {
    if (session.token === config.token) return session;
    throw new MatrixError('Sign in with a new Matrix device when changing tokens', 409);
  }
  fs.mkdirSync(stateDir, {recursive:true, mode:0o700});
  const metadataFile = path.join(stateDir, 'crypto', 'bot-sdk.json');
  const legacy = path.join(dataDir(), 'crypto');
  if (!fs.existsSync(path.join(stateDir, 'crypto')) && fs.existsSync(path.join(legacy, 'bot-sdk.json'))) {
    const metadata = JSON.parse(fs.readFileSync(path.join(legacy, 'bot-sdk.json')));
    if (metadata.deviceId === identity.device_id) {
      fs.renameSync(legacy, path.join(stateDir,'crypto'));
      const sync = path.join(dataDir(),'sync.json');
      if (fs.existsSync(sync)) fs.renameSync(sync,path.join(stateDir,'sync.json'));
    }
  }
  if (!fs.existsSync(metadataFile)) {
    const keys = await probe.doRequest('POST','/_matrix/client/v3/keys/query',null,{device_keys:{[identity.user_id]:[identity.device_id]}},15000);
    if (keys.device_keys?.[identity.user_id]?.[identity.device_id]) {
      throw new MatrixError('This device already has encryption keys. Restore its Nav crypto store or use a new Matrix device.', 409);
    }
  }
  const client = new NavMatrixClient(config.url, config.token, new SimpleFsStorageProvider(path.join(stateDir,'sync.json')), new RustSdkCryptoStorageProvider(path.join(stateDir,'crypto'), StoreType.Sqlite));
  let failure;
  client.start().catch(error => { failure = error; });
  const deadline = Date.now() + 30000;
  try {
    while (!client.crypto.isReady || !client.synced) {
      if (failure || Date.now() >= deadline) throw new MatrixError('The homeserver did not finish initializing encryption and sync');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return {client, userId:identity.user_id, stateDir, accountKey, url:config.url, token:config.token};
  } catch (error) {
    client.stop();
    throw error;
  }
}
async function getMatrix() {
  if (changing) throw new MatrixError('Matrix sign-in is in progress', 409);
  if (session) return session;
  if (!starting) {
    const config = matrixConfig();
    if (!config) throw new MatrixError('Sign in to Matrix in Settings → Messaging', 401);
    starting = startMatrix(config).then(next => session = next).finally(() => { starting = null; });
  }
  return starting;
}
async function changeMatrix(input) {
  if (changing) throw new MatrixError('Matrix sign-in is in progress', 409);
  changing = true;
  try {
    await starting?.catch(() => {});
    if (input === null) {
      saveConfig(null);
      stopMatrix();
      return null;
    }
    const url = homeserver(input?.homeserver);
    const username = typeof input.username === 'string' ? input.username.trim() : '';
    const token = typeof input.token === 'string' ? input.token.trim() : '';
    const usesPassword = !token;
    if (usesPassword && (!username || typeof input.password !== 'string' || !input.password)) throw new MatrixError('Enter your Matrix username and password', 400);
    const config = {url, token:token || await requestLogin(url, username, input.password)};
    let next;
    try {
      next = await startMatrix(config);
      saveConfig(config);
    } catch (error) {
      if (next && next !== session) next.client.stop();
      if (usesPassword) await new MatrixClient(url,config.token).doRequest('POST','/_matrix/client/v3/logout',null,{},3000).catch(() => {});
      throw error;
    }
    if (session && session !== next) session.client.stop();
    session = next;
    return next;
  } finally { changing = false; }
}
function stopMatrix() {
  session?.client.stop();
  session = null;
}
function publicAccount({client, userId, accountKey, url}) {
  return {accountID:'matrix', accountKey, network:'Matrix', status:'connected', userId, homeserver:url, encrypted:client.crypto.isReady};
}
module.exports = {MatrixError, getMatrix, stopMatrix, changeMatrix, matrixConfig, publicAccount};
