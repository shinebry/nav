const fs = require('node:fs');
const path = require('node:path');
const {trustedLocalRequest} = require('./local-access');
const {openNativeChat} = require('./matrix-native');
const {bridgeList,bridgeDetails,configureExternal,configureTelegram} = require('./bridge-registry');
const {MatrixError,getMatrix,stopMatrix,changeMatrix,matrixConfig,publicAccount} = require('./matrix-session');
const {roomPlatform,roomMessages,sendRoomAction,normalizedMessage,decode} = require('./matrix-room');

function bridgeScope({accountKey,userId,url}) {
  const configured = process.env.MATRIX_HOMESERVER || 'http://127.0.0.1:8008';
  const allowLocal = url === new URL(configured).origin && userId === (process.env.MATRIX_USER_ID || '@personal:nav.local');
  return {accountKey,allowLocal};
}

function controlDir({stateDir,accountKey}) {
  return path.join(path.dirname(stateDir),'account-'+accountKey);
}
function controlRooms(matrix) {
  const rooms = new Set();
  for (const dir of [controlDir(matrix),matrix.stateDir]) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      if (!/^bridge-room-[a-z]+\.json$/.test(file)) continue;
      try { rooms.add(JSON.parse(fs.readFileSync(path.join(dir,file),'utf8')).room); } catch {}
    }
  }
  return rooms;
}
async function rooms(matrix) {
  const {client,userId,accountKey} = matrix;
  const management = controlRooms(matrix);
  const filter = {room:{timeline:{limit:0},state:{types:['m.room.name','m.room.member','m.bridge','uk.half-shot.bridge','com.beeper.room_features','m.room.power_levels','m.room.create']}}};
  const sync = await client.doRequest('GET','/_matrix/client/v3/sync',{timeout:0,filter:JSON.stringify(filter)},null,15000);
  const result = [];
  for (const [membership,entries] of Object.entries({join:sync.rooms?.join || {},invite:sync.rooms?.invite || {}})) {
    for (const [id,room] of Object.entries(entries)) {
      if (management.has(id)) continue;
      const state = [...(room.state?.events || room.invite_state?.events || []), ...(room.timeline?.events || []).filter(e => typeof e.state_key === 'string')];
      if (state.some(e => e.type === 'm.room.create' && e.content?.type === 'm.space')) continue;
      const name = state.find(e => e.type === 'm.room.name')?.content?.name;
      const {network,platform} = roomPlatform(state);
      const bridge = state.find(e => ['m.bridge','uk.half-shot.bridge'].includes(e.type))?.content;
      const community = typeof bridge?.network?.displayname === 'string' ? bridge.network.displayname : null;
      const others = state.filter(e => e.type === 'm.room.member' && e.state_key !== userId && ['join','invite'].includes(e.content?.membership));
      const count = (room.summary?.['m.joined_member_count'] || 0) + (room.summary?.['m.invited_member_count'] || 0);
      result.push({id,accountID:'matrix',accountKey,title:name || others[0]?.content?.displayname || others[0]?.state_key || 'Matrix conversation',
        network,platform,community,type:(community || count > 2 || others.length > 1) ? 'group' : 'single',isReadOnly:false,invited:membership === 'invite'});
    }
  }
  return result.sort((a,b) => a.title.localeCompare(b.title));
}

const pendingControlRooms = new Map();
async function getControlRoom(matrix, bridge) {
  const {client,stateDir,accountKey} = matrix;
  const key = accountKey + ':' + bridge.id;
  if (pendingControlRooms.has(key)) return pendingControlRooms.get(key);
  const pending = (async () => {
    const bot = bridge.runtime.bot;
    const dir = controlDir(matrix);
    const filename = 'bridge-room-'+bridge.id+'.json';
    const file = path.join(dir,filename);
    const joined = new Set(await client.getJoinedRooms());
    let room;
    for (const candidate of [file,path.join(stateDir,filename)]) {
      try {
        const data = JSON.parse(fs.readFileSync(candidate,'utf8'));
        if ((!data.bot || data.bot === bot) && joined.has(data.room)) { room = data.room; break; }
      } catch {}
    }
    if (!room) {
      room = await client.createRoom({name:bridge.name+' account linking',invite:[bot],is_direct:true,preset:'trusted_private_chat',
        initial_state:[{type:'m.room.encryption',state_key:'',content:{algorithm:'m.megolm.v1.aes-sha2'}}]});
    }
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    fs.writeFileSync(file,JSON.stringify({room,bot}),{mode:0o600});
    for (let i=0;i<30;i++) {
      try { if ((await client.getRoomStateEvent(room,'m.room.member',bot)).membership === 'join') return room; } catch {}
      await new Promise(resolve => setTimeout(resolve,300));
    }
    throw new MatrixError('The bridge bot has not joined. Check that the '+bridge.name+' bridge is running on this homeserver.');
  })();
  pendingControlRooms.set(key,pending);
  try { return await pending; } finally { pendingControlRooms.delete(key); }
}

async function linkBridge(matrix,id,action,input = {}) {
  const bridge = bridgeDetails(id,bridgeScope(matrix));
  if (!bridge) throw new MatrixError('Unknown platform',404);
  if (['native','email'].includes(bridge.status)) throw new MatrixError('Use the direct connection for this platform',400);
  if (bridge.needsConfiguration?.length) throw new MatrixError('Configure '+bridge.needsConfiguration.join(' and ')+' first',409);
  if (!bridge.installed) throw new MatrixError('Set up this bridge on your Matrix homeserver first',409);
  if (action === 'bot' && (id !== 'discord' || typeof input.token !== 'string' || input.token.length > 512 ||
      !/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/.test(input.token))) {
    throw new MatrixError('Enter a Discord bot token from the Discord Developer Portal',400);
  }
  if (action === 'guild' && (id !== 'discord' || typeof input.server !== 'string' || !/^\d{16,22}$/.test(input.server))) {
    throw new MatrixError('Enter a Discord server ID from List servers',400);
  }
  const room = await getControlRoom(matrix,bridge);
  let command = action === 'open' ? 'help' : bridge.loginCommand || 'login';
  if (action === 'guilds') {
    if (id !== 'discord') throw new MatrixError('Server listing is available for Discord',400);
    command = 'guilds status';
  }
  if (action === 'guild') command = 'guilds bridge '+input.server;
  if (action === 'bot') {
    const state = await matrix.client.getRoomState(room);
    const participants = state.filter(event => event.type === 'm.room.member' && ['join','invite','knock'].includes(event.content?.membership));
    const encryption = state.find(event => event.type === 'm.room.encryption' && event.state_key === '');
    if (encryption?.content?.algorithm !== 'm.megolm.v1.aes-sha2' || participants.length !== 2 ||
        participants.some(event => ![matrix.userId,bridge.runtime.bot].includes(event.state_key)) ||
        !await matrix.client.crypto.isRoomEncrypted(room)) {
      throw new MatrixError('Discord bot login requires a private encrypted room with only the bridge bot',409);
    }
    command = 'login-token bot '+input.token;
  }
  try { await matrix.client.sendText(room,bridge.runtime.prefix+' '+command); }
  catch { throw new MatrixError('The bridge command status is unknown. Check its conversation before retrying.',503,true); }
  return {id:room,title:bridge.name+' account linking',network:bridge.name,platform:id,management:true,
    type:'single',accountID:'matrix',accountKey:matrix.accountKey,isReadOnly:false};
}

async function bodyJSON(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new MatrixError('Expected a JSON request',415);
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size += chunk.length;
    if (size > 128 * 1024) {
      req.resume();
      throw new MatrixError('Request is too large',413);
    }
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks,size).toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {}
  throw new MatrixError('Invalid request body',400);
}

async function handleMatrix(req,res,url) {
  if (!url.pathname.startsWith('/api/matrix/')) return false;
  const reply = (status,data) => {
    res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(JSON.stringify(data));
  };
  if (!trustedLocalRequest(req)) {
    reply(403,{error:'Messaging access is restricted to this computer'});
    return true;
  }
  const route = url.pathname.slice('/api/matrix/'.length);
  const method = req.method;
  try {
    if (route === 'status' && method === 'GET') {
      const config = matrixConfig();
      reply(200,{configured:!!config,homeserver:config?.url,localOnly:true});
    } else if (route === 'session' && method === 'POST') {
      reply(200,publicAccount(await changeMatrix(await bodyJSON(req))));
    } else if (route === 'session' && method === 'DELETE') {
      await bodyJSON(req);
      await changeMatrix(null);
      reply(200,{configured:false});
    } else if (route === 'accounts' && method === 'GET') {
      reply(200,{items:[publicAccount(await getMatrix())]});
    } else if (route === 'bridges' && method === 'GET') {
      const matrix = matrixConfig() ? await getMatrix().catch(() => null) : null;
      const items = bridgeList(matrix ? bridgeScope(matrix) : {allowLocal:true});
      reply(200,{connected:!!matrix,items:items.map(item => item.id === 'matrix' ? {...item,installed:!!matrix} : item)});
    } else {
      const matrix = await getMatrix();
      const expectedAccount = req.headers['x-nav-matrix-account'] || url.searchParams.get('accountKey');
      if (expectedAccount && matrix.accountKey !== expectedAccount) throw new MatrixError('This chat belongs to a different Matrix account',409);
      const bridgeAction = route.match(/^bridges\/([a-z]+)\/(link|open|guilds|guild|bot|configure|credentials)$/);
      if (bridgeAction && method === 'POST') {
        const [,id,action] = bridgeAction;
        const input = await bodyJSON(req);
        const scope = bridgeScope(matrix);
        if (action === 'credentials') {
          if (id !== 'telegram' || !scope.allowLocal) throw new MatrixError('Configure credentials on the bridge host',400);
          try { reply(200,configureTelegram(input.apiID,input.apiHash)); }
          catch (error) { throw new MatrixError(error.message,400); }
        } else if (action === 'configure') {
          try { configureExternal(id,input.bot,input.prefix,scope); reply(200,{configured:true}); }
          catch (error) { throw new MatrixError(error.message,400); }
        } else reply(200,await linkBridge(matrix,id,action,input));
      } else if (route === 'link/whatsapp' && method === 'POST') {
        await bodyJSON(req);
        reply(200,await linkBridge(matrix,'whatsapp','link'));
      } else if (route === 'chats' && method === 'GET') {
        const q = (url.searchParams.get('q') || '').toLowerCase();
        const platform = url.searchParams.get('platform');
        reply(200,{items:(await rooms(matrix)).filter(room => (!platform || room.platform === platform) &&
          (!q || (room.title+' '+room.network).toLowerCase().includes(q))),hasMore:false,cursor:null});
      } else if (route === 'conversations' && method === 'POST') {
        const data = await bodyJSON(req);
        try { reply(200,{...await openNativeChat(matrix,data),accountKey:matrix.accountKey}); }
        catch (error) {
          if (error.status) throw new MatrixError(error.message,error.status);
          throw new MatrixError('Could not open this Matrix conversation. Check membership and homeserver federation.');
        }
      } else if (route === 'join' && method === 'POST') {
        const data = await bodyJSON(req);
        if (typeof data.room !== 'string') throw new MatrixError('Choose a room',400);
        await matrix.client.joinRoom(data.room);
        reply(200,{joined:true});
      } else if (['messages','attachment'].includes(route)) {
        const room = url.searchParams.get('chat');
        if (!room) throw new MatrixError('Choose a conversation',400);
        if (route === 'messages' && method === 'GET') reply(200,await roomMessages(matrix,room,url.searchParams.get('cursor')));
        else if (method === 'POST') {
          const input = route === 'attachment' ? {action:'attachment'} : await bodyJSON(req);
          reply(200,await sendRoomAction(matrix,room,{action:'send',...input},req,url));
        } else reply(405,{error:'Unsupported chat request'});
      } else if (route === 'media' && method === 'GET') {
        const room = url.searchParams.get('room'), id = url.searchParams.get('event');
        if (!room || !id) throw new MatrixError('Choose an attachment',400);
        const {client} = matrix;
        const event = await decode(client,await client.getEvent(room,id),room);
        const c = event.content || {};
        if (event.type !== 'm.room.message' || (!c.file && !c.url)) throw new MatrixError('No attachment on this message',404);
        const result = c.file ? {data:await client.crypto.decryptMedia(c.file),contentType:c.info?.mimetype} : await client.downloadContent(c.url);
        const image = ['image/png','image/jpeg','image/gif','image/webp'].includes(result.contentType);
        res.writeHead(200,{'Content-Type':image ? result.contentType : 'application/octet-stream',
          'Content-Disposition':(image ? 'inline' : 'attachment')+"; filename*=UTF-8''"+encodeURIComponent(String(c.filename || c.body || 'attachment').toWellFormed()),
          'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
        res.end(result.data);
      } else reply(404,{error:'Unknown messaging action'});
    }
  } catch (error) {
    const status = error instanceof MatrixError ? error.status : error.statusCode === 403 ? 403 : 503;
    reply(status,{error:error instanceof MatrixError ? error.message :
      status === 403 ? 'This account cannot access that conversation' : 'Matrix request failed. Check the homeserver and bridge.',
      deliveryUnknown:!!error.deliveryUnknown});
  }
  return true;
}

module.exports = {handleMatrix,getMatrix,stopMatrix,decode,normalizedMessage};
