const bridges = require('./bridges.json');
const {EncryptedRoomEvent} = require('matrix-bot-sdk');
const {MatrixError} = require('./matrix-session');

const bridgeTypes = ['m.bridge', 'uk.half-shot.bridge'];
const aliases = {discordgo:'discord', meta:'messenger', facebook:'messenger', twitter:'x', gmessages:'googlemessages', gvoice:'googlevoice', imessage:'applemessages', msteams:'teams', linkedin:'linkedin'};
const encryptionAlgorithm = 'm.megolm.v1.aes-sha2';
const attachmentTypes = ['m.image', 'm.video', 'm.audio', 'm.file'];
const maxUpload = 25 * 1024 * 1024;

// The pinned Discord bridge predates room feature events. Its portals identify
// themselves with discordgo bridge metadata and implement these Matrix actions.
const discordFeatures = {
  reply:2, edit:2, delete:2, reaction:2, max_text_length:2000,
  typing_notifications:true, read_receipts:true,
  file:Object.fromEntries(attachmentTypes.map(type => [type,{mime_types:{'*/*':2}}]))
};
function roomPlatform(state) {
  const event = state.find(e => bridgeTypes.includes(e.type) && e.content?.protocol);
  const advertised = state.find(e => e.type === 'com.beeper.room_features' && (e.state_key === event?.state_key || e.state_key === ''))?.content;
  const discordPortal = event?.content.protocol.id === 'discordgo' && event.state_key?.startsWith('fi.mau.discord://discord/');
  const features = advertised || (discordPortal ? discordFeatures : null);
  if (!event && !features) return {network:'Matrix', platform:'matrix', features:null};
  const protocol = event?.content.protocol || {};
  const candidates = [protocol.id, protocol.displayname].filter(value => typeof value === 'string');
  for (const value of candidates) {
    const name = value.toLowerCase().split(/[.:/]/).pop().replace(/[^a-z0-9]/g, '');
    const id = aliases[name] || name;
    const definition = bridges.find(b => b.id === id || b.name.toLowerCase().replace(/[^a-z0-9]/g, '') === id);
    if (definition) return {network:definition.name, platform:definition.id, features};
  }
  return {network:protocol.displayname || protocol.id || 'Bridged chat', platform:'bridge', features};
}

function roomCapabilities(state, userId) {
  const {network, platform, features} = roomPlatform(state);
  const native = platform === 'matrix';
  const power = state.find(e => e.type === 'm.room.power_levels' && e.state_key === '')?.content || {};
  const encryption = state.find(e => e.type === 'm.room.encryption' && e.state_key === '')?.content;
  const member = state.find(e => e.type === 'm.room.member' && e.state_key === userId)?.content?.membership;
  const userLevel = power.users?.[userId] ?? power.users_default ?? 0;
  const canSend = (type) => member === 'join' && userLevel >= (power.events?.[type] ?? power.events_default ?? 0);
  const text = (!encryption || encryption.algorithm === encryptionAlgorithm) && canSend(encryption ? 'm.room.encrypted' : 'm.room.message');
  const file = native ? null : Object.fromEntries(attachmentTypes.filter(type => Object.values(features?.file?.[type]?.mime_types || {}).some(level => level >= 1)).map(type => {
    const rule = features.file[type];
    return [type, {mimeTypes:rule.mime_types, maxSize:rule.max_size > 0 ? rule.max_size : null}];
  }));
  const maxText = features?.max_text_length > 0 ? features.max_text_length : null;
  const maxAge = name => Number.isFinite(features?.[name]) ? features[name] : null;
  return {
    network, platform, text, maxText,
    attachments:text && (native || Object.keys(file).length > 0), file,
    reply:text && (native || features?.reply >= 1),
    edit:text && (native || features?.edit >= 1), editMaxAge:maxAge('edit_max_age'),
    remove:member === 'join' && canSend('m.room.redaction') && (native || features?.delete >= 1), deleteMaxAge:maxAge('delete_max_age'),
    react:text && (encryption || canSend('m.reaction')) && (native || features?.reaction >= 1),
    allowedReactions:Array.isArray(features?.allowed_reactions) ? features.allowed_reactions.filter(key => typeof key === 'string') : null,
    typing:text && (native || features?.typing_notifications === true),
    receipts:member === 'join' && (native || features?.read_receipts === true)
  };
}

async function decode(client, event, room) {
  if (event.type !== 'm.room.encrypted' || event.unsigned?.redacted_because) return event;
  try { return (await client.crypto.decryptRoomEvent(new EncryptedRoomEvent(event), room)).raw; }
  catch { return {...event, type:'m.room.message', content:{msgtype:'m.notice', body:'Encrypted message — key unavailable'}, unavailable:true}; }
}
function normalizedMessage(event, userId) {
  const c = event.content || {};
  const file = c.file || c.url;
  return {
    id:event.event_id, text:c.body || '', isSender:event.sender === userId, senderName:event.sender,senderId:event.sender,msgtype:c.msgtype,
    timestamp:new Date(event.origin_server_ts || Date.now()).toISOString(), sortKey:String(event.origin_server_ts || 0),
    encryptedUnavailable:!!event.unavailable, hasAttachments:!!file, image:c.msgtype === 'm.image',
    fileName:c.filename || c.body || 'Attachment', mime:c.info?.mimetype || 'application/octet-stream',
    replyTo:c['m.relates_to']?.['m.in_reply_to']?.event_id || null, editedTimestamp:null
  };
}

async function roomMessages({client, userId, accountKey}, id, cursor) {
  const [state, response] = await Promise.all([
    client.getRoomState(id),
    client.doRequest('GET','/_matrix/client/v3/rooms/'+encodeURIComponent(id)+'/messages',{dir:'b',limit:50,...(cursor ? {from:cursor} : {})},null,15000)
  ]);
  const capabilities = roomCapabilities(state,userId);
  const bridgeBot = state.find(e => bridgeTypes.includes(e.type))?.content?.bridgebot;
  const events = await Promise.all((response.chunk || []).map(event => decode(client,event,id)));
  const items = [], updates = [];
  for (const event of events) {
    const {type,content:c = {},event_id,sender,origin_server_ts} = event;
    if (event.unsigned?.redacted_because) {
      updates.push({kind:'remove',id:event_id,target:event_id});
      continue;
    }
    const relation = c['m.relates_to'];
    if (type === 'm.room.message' && relation?.rel_type === 'm.replace') {
      const text = c['m.new_content']?.body;
      if (typeof text === 'string') updates.push({kind:'edit',id:event_id,target:relation.event_id,sender,text,time:origin_server_ts});
    } else if (type === 'm.room.message' && typeof c.body === 'string' && !/^\S+\s+login-token\s+(bot|user|oauth)\s+/i.test(c.body)) {
      items.push(normalizedMessage(event,userId));
    } else if (type === 'm.reaction' && relation?.rel_type === 'm.annotation' && typeof relation.key === 'string') {
      updates.push({kind:'reaction',id:event_id,target:relation.event_id,key:relation.key,own:sender === userId,sender});
    } else if (type === 'm.room.redaction' && (event.redacts || c.redacts)) {
      updates.push({kind:'remove',id:event_id,target:event.redacts || c.redacts});
    }
  }
  const typing = client.typing.get(id);
  const users = new Map(state.filter(e => e.type === 'm.room.member').map(e => [e.state_key, e.content?.displayname || e.state_key]));
  for (const item of items) item.senderName = users.get(item.senderName) || item.senderName;
  return {
    accountKey, items, updates, capabilities, cursor:response.end || null,
    hasMore:!!response.end && response.end !== cursor && events.length > 0,
    typing:capabilities.typing && typing?.expires > Date.now() ? typing.users.filter(user => user !== userId).map(user => users.get(user) || user) : [],
    receipts:capabilities.receipts ? [...(client.receipts.get(id) || [])].filter(([user]) => user !== userId && user !== bridgeBot).map(([user,event]) => ({user:users.get(user) || user,event})) : []
  };
}

function eventID(input) {
  if (typeof input !== 'string' || !/^\$[^\s]{1,512}$/.test(input)) throw new MatrixError('Choose a message',400);
  return input;
}
function requireCapability(enabled) {
  if (!enabled) throw new MatrixError('This conversation does not support that action', 409);
}
function messageText(value, limit) {
  if (typeof value !== 'string' || !value.trim()) throw new MatrixError('Enter a message',400);
  if (limit && [...value].length > limit) throw new MatrixError('This conversation limits messages to '+limit+' characters',400);
  return value;
}
function canChangeMessage(event, userId, maxAge) {
  return event.sender === userId && event.type === 'm.room.message' && !event.unavailable &&
    !event.unsigned?.redacted_because && (!maxAge || Date.now() - event.origin_server_ts <= maxAge * 1000);
}

async function attachment(client, room, req, url, capabilities) {
  requireCapability(capabilities.attachments);
  const name = (url.searchParams.get('name') || 'Attachment').replace(/[\x00-\x1f\x7f/\\]/g,'_').slice(0,255);
  const mime = (req.headers['content-type'] || '').split(';')[0].toLowerCase();
  if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(mime)) throw new MatrixError('Choose a file with a valid content type',400);
  const category = mime.split('/')[0];
  const preferred = ['image','video','audio'].includes(category) ? 'm.'+category : 'm.file';
  const supports = rule => (rule?.mimeTypes[mime] ?? rule?.mimeTypes[category+'/*'] ?? rule?.mimeTypes['*/*']) >= 1;
  const type = !capabilities.file || supports(capabilities.file[preferred]) ? preferred : 'm.file';
  const rule = capabilities.file?.[type];
  requireCapability(!capabilities.file || supports(rule));
  const limit = Math.min(maxUpload,rule?.maxSize || maxUpload);
  if (Number(req.headers['content-length']) > limit) {
    req.resume();
    throw new MatrixError('This file exceeds the attachment size limit',413);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw new MatrixError('This file exceeds the attachment size limit',413);
    }
    chunks.push(chunk);
  }
  if (!size) throw new MatrixError('Choose a non-empty file',400);
  const buffer = Buffer.concat(chunks,size);
  const content = {msgtype:type,body:name,filename:name,info:{size,mimetype:mime}};
  if (await client.crypto.isRoomEncrypted(room)) {
    const encrypted = await client.crypto.encryptMedia(buffer);
    content.file = {...encrypted.file,url:await client.uploadContent(encrypted.buffer,'application/octet-stream')};
  } else {
    content.url = await client.uploadContent(buffer,mime,name);
  }
  return content;
}

async function sendRoomAction({client,userId},room,input,req,url) {
  const capabilities = roomCapabilities(await client.getRoomState(room),userId);
  let send;
  switch (input.action) {
    case 'send': {
      requireCapability(capabilities.text);
      const content = {msgtype:'m.text',body:messageText(input.text,capabilities.maxText)};
      if (input.replyTo) {
        requireCapability(capabilities.reply);
        await client.getEvent(room,eventID(input.replyTo));
        content['m.relates_to'] = {'m.in_reply_to':{event_id:input.replyTo}};
      }
      send = () => client.sendMessage(room,content);
      break;
    }
    case 'edit': {
      requireCapability(capabilities.edit);
      const id = eventID(input.event);
      const event = await decode(client,await client.getEvent(room,id),room);
      requireCapability(canChangeMessage(event,userId,capabilities.editMaxAge) && event.content.msgtype === 'm.text');
      const body = messageText(input.text,capabilities.maxText);
      send = () => client.sendMessage(room,{msgtype:'m.text',body:'* '+body,'m.new_content':{msgtype:'m.text',body},'m.relates_to':{rel_type:'m.replace',event_id:id}});
      break;
    }
    case 'react': {
      requireCapability(capabilities.react);
      const id = eventID(input.event);
      if (typeof input.key !== 'string' || !input.key.trim() || input.key.length > 64 ||
          (capabilities.allowedReactions?.length && !capabilities.allowedReactions.includes(input.key))) throw new MatrixError('Choose a supported reaction',400);
      await client.getEvent(room,id);
      send = () => client.sendEvent(room,'m.reaction',{'m.relates_to':{rel_type:'m.annotation',event_id:id,key:input.key}});
      break;
    }
    case 'remove': {
      const id = eventID(input.event);
      const event = await decode(client,await client.getEvent(room,id),room);
      const ownReaction = capabilities.react && event.type === 'm.reaction' && event.sender === userId;
      requireCapability(ownReaction || (capabilities.remove && canChangeMessage(event,userId,capabilities.deleteMaxAge)));
      send = () => client.redactEvent(room,id);
      break;
    }
    case 'typing':
      requireCapability(capabilities.typing);
      await client.setTyping(room,input.typing === true,5000);
      return {};
    case 'read':
      requireCapability(capabilities.receipts);
      await client.sendReadReceipt(room,eventID(input.event));
      return {};
    case 'attachment': {
      const content = await attachment(client,room,req,url,capabilities);
      send = () => client.sendMessage(room,content);
      break;
    }
    default:
      throw new MatrixError('Unknown chat action',400);
  }
  try { return {eventID:await send(),chatID:room,accepted:true}; }
  catch (error) {
    if (error.statusCode === 403 || error.body?.errcode === 'M_FORBIDDEN') throw new MatrixError('The homeserver rejected this action',403);
    throw new MatrixError('Delivery unknown. Check the conversation before retrying.',503,true);
  }
}

module.exports = {roomPlatform, roomCapabilities, roomMessages, sendRoomAction, normalizedMessage, decode};
