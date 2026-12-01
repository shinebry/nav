const {test}=require('node:test'),assert=require('node:assert/strict');
const {trustedLocalRequest}=require('../local-access');
const {normalizedMessage,decode}=require('../matrix');
const req=(headers={},remote='127.0.0.1')=>({headers:{host:'127.0.0.1:3000',...headers},socket:{remoteAddress:remote}});
test('private messaging boundary accepts only local same-origin requests',()=>{assert.equal(trustedLocalRequest(req()),true);assert.equal(trustedLocalRequest(req({origin:'http://127.0.0.1:3000'})),true);assert.equal(trustedLocalRequest(req({origin:'https://elsewhere.example'})),false);assert.equal(trustedLocalRequest(req({host:'elsewhere.example'})),false);assert.equal(trustedLocalRequest(req({'sec-fetch-site':'cross-site'})),false);assert.equal(trustedLocalRequest(req({},'192.0.2.1')),false)});
test('Matrix event adapter preserves identity, time and attachment descriptors',()=>{const event={event_id:'$fixture',sender:'@fixture:nav.local',origin_server_ts:1700000000000,type:'m.room.message',content:{msgtype:'m.image',body:'file.png',url:'mxc://nav.local/fixture',info:{mimetype:'image/png'}}};const view=normalizedMessage(event,'@fixture:nav.local');assert.equal(view.id,'$fixture');assert.equal(view.isSender,true);assert.equal(view.hasAttachments,true);assert.equal(view.image,true);assert.equal(view.timestamp,'2023-11-14T22:13:20.000Z')});
test('missing encryption keys produce an explicit state rather than exposing ciphertext',async()=>{const event={type:'m.room.encrypted',content:{ciphertext:'not plaintext'}};const result=await decode({crypto:{decryptRoomEvent:async()=>{throw Error('No key')}}},event,'!fixture:nav.local');assert.equal(result.type,'m.room.message');assert.equal(result.content.body,'Encrypted message — key unavailable');assert.equal(result.content.ciphertext,undefined)});
test('successful decryption returns only the decrypted event',async()=>{const plain={type:'m.room.message',content:{body:'fixture'}};const decoded=await decode({crypto:{decryptRoomEvent:async()=>({raw:plain})}},{type:'m.room.encrypted'},'!fixture:nav.local');assert.deepEqual(decoded,plain)});
test('platform catalog distinguishes packaged, external and unavailable connectors',()=>{const definitions=require('../bridges.json');for(const id of ['matrix','slack','steam','teams','email','discord','instagram','applemessages','bluesky','x','threads','tiktok','messenger','reddit','telegram','signal','googlechat','googlemessages','googlevoice','linkedin','line'])assert.ok(definitions.find(b=>b.id===id),id);assert.equal(definitions.find(b=>b.id==='applemessages').status,'external');assert.match(definitions.find(b=>b.id==='applemessages').reason,/Windows, Linux, or macOS/);assert.equal(definitions.find(b=>b.id==='threads').status,'unavailable');assert.ok(definitions.filter(b=>b.status==='packaged').every(b=>b.version&&b.checksum))});
test('external bridge configuration rejects unknown platforms and invalid bot IDs',()=>{const {configureExternal}=require('../bridge-registry');assert.throws(()=>configureExternal('threads','@bot:nav.local','!x'));assert.throws(()=>configureExternal('line','not-a-matrix-id','!line'));assert.throws(()=>configureExternal('line','@bot:nav.local','!line\nlogin'))});

test('Matrix is native and Slack/Steam reference pinned standalone artifacts',()=>{const d=require('../bridges.json');assert.equal(d.find(b=>b.id==='matrix').status,'native');const slack=d.find(b=>b.id==='slack');assert.equal(slack.repo,'mautrix/slack');assert.ok(require('node:fs').existsSync(require('node:path').join(__dirname,'..',slack.checksum)));const steam=d.find(b=>b.id==='steam');assert.equal(steam.status,'experimental');assert.match(steam.image,/@sha256:[a-f0-9]{64}$/);assert.equal(steam.loginCommand,'login qr');assert.equal(steam.entrypoint,'/app/steam')});

test('Teams has pinned community artifacts for both desktop CPU architectures and email is direct',()=>{const defs=require('../bridges.json'),teams=defs.find(b=>b.id==='teams');assert.equal(teams.community,true);assert.equal(teams.repo,'YourSandwich/mautrix-teams');for(const arch of ['amd64','arm64'])assert.match(teams.binarySha256[arch],/^[a-f0-9]{64}$/);assert.ok(teams.archiveEntry.endsWith('/mautrix-teams'));assert.equal(defs.find(b=>b.id==='email').status,'email')});

test('room actions honor bridge capabilities and Matrix room permissions',()=>{
  const {roomCapabilities}=require('../matrix-room');
  const user='@tester:nav.local';
  const membership={type:'m.room.member',state_key:user,content:{membership:'join'}};
  const bridge={type:'m.bridge',state_key:'bridge',content:{protocol:{id:'telegram',displayname:'Telegram'}}};
  const features={type:'com.beeper.room_features',state_key:'bridge',content:{
    reply:2,edit:2,delete:-1,reaction:2,allowed_reactions:['❤️'],typing_notifications:true,
    file:{'m.image':{mime_types:{'image/*':2},max_size:1000}}
  }};
  const native=roomCapabilities([membership],user);
  assert.ok(native.attachments&&native.reply&&native.edit&&native.remove&&native.react&&native.receipts);
  const bridged=roomCapabilities([membership,bridge,features],user);
  assert.equal(bridged.platform,'telegram');
  assert.equal(bridged.remove,false);
  assert.equal(bridged.receipts,false);
  assert.equal(bridged.file['m.image'].maxSize,1000);
  assert.deepEqual(bridged.allowedReactions,['❤️']);
  assert.ok(bridged.reply&&bridged.typing&&bridged.attachments);
  const power={type:'m.room.power_levels',state_key:'',content:{events_default:50}};
  assert.equal(roomCapabilities([membership,bridge,features,power],user).text,false);
  assert.equal(roomCapabilities([membership,bridge],user).attachments,false);
});

test('the pinned Discord bridge is recognized from its portal metadata',()=>{
  const {roomCapabilities}=require('../matrix-room');
  const user='@tester:nav.local';
  const discord={type:'m.bridge',state_key:'fi.mau.discord://discord/123/456',content:{protocol:{id:'discordgo'}}};
  const actual=roomCapabilities([{type:'m.room.member',state_key:user,content:{membership:'join'}},discord],user);
  assert.equal(actual.platform,'discord');
  assert.equal(actual.maxText,2000);
  assert.ok(actual.reply&&actual.react&&actual.attachments);
});
