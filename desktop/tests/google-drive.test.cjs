'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createMyCloud}=require('../src/core/my-cloud.cjs'),{createGoogleDrive,driveLink}=require('../src/core/google-drive.cjs'),{createCloudLibrary}=require('../src/core/cloud-library.cjs'),{createGoogleAccount,createExchange,SCOPE}=require('../src/core/google-account.cjs'),{pretendDrive}=require('./e2e/pretend-drive.cjs');
const A='aaaaaaaa-1111-4111-8111-111111111111',B='bbbbbbbb-1111-4111-8111-111111111111';
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'revive-drive-'));
const busy=(status,reason)=>new Response(JSON.stringify({error:{errors:[{reason}]}}),{status});
/** One PC with its own library and its own connection to the same Drive. */
function pc(drive,{chunk=1000}={}){
 const home=tmp(),it={home,list:[],who:'drive:one',online:true,playing:new Set()};
 it.drive=createGoogleDrive({token:async()=>drive.key(),pause:1,request:(...a)=>it.online?drive.request(...a):Promise.reject(Error('no internet'))});
 it.cloud=createMyCloud({...it.drive,pause:1,limit:()=>chunk});
 it.lib=createCloudLibrary({cloud:it.cloud,account:()=>it.who,games:()=>it.list,write:l=>{it.list=JSON.parse(JSON.stringify(l));},gamesFolder:path.join(home,'Revive Games'),backups:path.join(home,'backups'),saveDirOf:g=>g.saveDir||path.join(home,g.title+' saves'),running:id=>it.playing.has(id)});
 it.add=(id,title='Rally')=>{const root=path.join(home,title),saveDir=path.join(home,title+' saves');fs.mkdirSync(root,{recursive:true});fs.mkdirSync(saveDir,{recursive:true});const exe=path.join(root,'game.exe');fs.writeFileSync(exe,crypto.randomBytes(3500));fs.writeFileSync(path.join(saveDir,'slot1'),'level 1');it.list=[{id,title,exe,root,saveDir,minutes:3},...it.list];return it.list[0];};
 it.game=id=>it.list.find(g=>g.id===id);it.save=text=>{const f=path.join(home,'Rally saves','slot1');if(text===undefined)return fs.readFileSync(f,'utf8');fs.writeFileSync(f,text);};
 return it;
}
const untouched=drive=>assert.equal(drive.files.get('own-1').bytes.toString(),'private');
test('a game goes to Drive, leaves the PC, and another PC gets it with its save',async()=>{
 const drive=pretendDrive({pageSize:2}),one=pc(drive),two=pc(drive),bytes=fs.readFileSync(one.add(A).exe);await one.lib.start('upload',A);
 assert.equal(one.game(A).cloudStopped,null);assert.equal(drive.kind('folder').length,1);assert.equal(drive.kind('game').length,1);assert.equal(drive.kind('save').length,1);assert.equal(one.lib.status().limit,1e9);
 for(const f of [...drive.kind('game'),...drive.kind('part'),...drive.kind('save')])assert.deepEqual(f.parents,[drive.kind('folder')[0].id]);
 await one.lib.free(A);assert.equal(fs.existsSync(one.game(A).exe),false);await one.lib.start('download',A);assert.ok(fs.readFileSync(one.game(A).exe).equals(bytes));
 await two.lib.refresh();assert.equal(two.game(A).away,true);await two.lib.start('download',A);assert.ok(fs.readFileSync(two.game(A).exe).equals(bytes));assert.equal(two.save(),'level 1');untouched(drive);
});
test('two PCs never write over each other\u2019s saves',async()=>{
 const drive=pretendDrive(),one=pc(drive),two=pc(drive);one.add(A);await one.lib.start('upload',A);await two.lib.refresh();await two.lib.start('download',A);
 one.save('one played');two.save('two played');await Promise.all([one.lib.played(A),two.lib.played(A)]);assert.equal(drive.kind('save').length,3,'a save was lost');
 const zlib=require('node:zlib'),all=drive.kind('save').map(f=>Buffer.from(JSON.parse(zlib.gunzipSync(f.bytes)).files[0].data||JSON.parse(zlib.gunzipSync(f.bytes)).files[0].content||'','base64').toString());for(const text of ['level 1','one played','two played'])assert.ok(all.includes(text),all.join());
 await one.lib.refresh();await two.lib.refresh();assert.equal(one.save(),two.save());
 const lost=one.save()==='one played'?two:one,name=lost===two?'two played':'one played';const kept=fs.readdirSync(path.join(lost.home,'backups',A));assert.equal(kept.length,1,`${name} has no backup on its own PC`);
 // A save made without internet goes up later. It is not replaced by the older one in the cloud.
 one.save('on a plane');one.online=false;await one.lib.played(A);await one.lib.refresh();one.online=true;await one.lib.refresh();assert.equal(one.save(),'on a plane');await two.lib.refresh();assert.equal(two.save(),'on a plane');
 for(let n=0;n<9;n++){one.save('level '+(n+20));await one.lib.played(A);}assert.equal(drive.kind('save').length,5);await two.lib.refresh();assert.equal(two.save(),'level 28');
});
test('Google being busy, late or out of keys changes nothing for the person',async()=>{
 const seen=new Set();let sent=0;const drive=pretendDrive({trouble:(m,p,u)=>{if(m==='PUT'&&sent++%3===2)return busy(503,'backendError');const k=m==='PUT'?'PUT':m+p+u.search;if(seen.has(k))return null;seen.add(k);return [busy(403,'userRateLimitExceeded'),busy(429,'rateLimitExceeded'),busy(503,'backendError'),busy(401,'authError')][seen.size%4];}}),one=pc(drive);one.add(A);
 await one.lib.start('upload',A);assert.equal(one.game(A).cloudStopped,null);assert.ok(one.game(A).cloud);assert.ok(seen.size>8);
 // Search that has not caught up: what was just made is still counted, and the game does not vanish from the library.
 const slow=pretendDrive({late:()=>true}),me=pc(slow);me.add(A);await me.lib.start('upload',A);assert.equal(me.game(A).cloudStopped,null);assert.ok(me.game(A).cloud);assert.equal(slow.kind('folder').length,1);
 await me.lib.free(A);await me.lib.refresh();assert.equal(me.game(A).away,true);assert.equal(slow.kind('save').length,1);
});
test('half an answer never empties the library',async()=>{
 const drive=pretendDrive(),one=pc(drive);one.add(A);await one.lib.start('upload',A);await one.lib.free(A);
 const fresh=createGoogleDrive({token:async()=>drive.key(),pause:1,request:drive.request}),real=drive.request;
 const cut=createGoogleDrive({token:async()=>drive.key(),pause:1,request:async(...a)=>{const r=await real(...a);if(!String(a[0]).includes('?q='))return r;return new Response(JSON.stringify({incompleteSearch:true,files:[]}),{status:200});}});
 await assert.rejects(cut.api('list'),/fully/);assert.equal((await fresh.api('list')).games.length,1);
});
test('a stopped upload sends only the rest, and no part is kept twice',async()=>{
 const drive=pretendDrive(),one=pc(drive),game=one.add(A),stop=new AbortController();fs.writeFileSync(path.join(game.root,'big.pak'),crypto.randomBytes(9000));
 await assert.rejects(one.cloud.upload(game,{signal:stop.signal,onProgress:p=>{if(p.bytes>4000)stop.abort();}}));assert.equal((await one.cloud.list()).games.length,0,'a half game was listed');
 const first=new Set(drive.kind('part').map(f=>f.appProperties.part));assert.ok(first.size>2);await one.cloud.upload(game);
 const names=drive.kind('part').map(f=>f.appProperties.part);assert.equal(new Set(names).size,names.length);for(const name of first)assert.ok(names.includes(name));
 const puts=()=>drive.log.filter(l=>l.startsWith('PUT')).length,n=puts();await one.cloud.upload(game);assert.equal(puts(),n);assert.equal(drive.kind('game').length,1);
 // An answer that got lost makes Google keep the part twice. The extra one goes away at the end.
 const extra=drive.kind('part')[0];drive.add({name:extra.name,appProperties:extra.appProperties},extra.bytes);fs.appendFileSync(path.join(game.root,'big.pak'),'more');await one.cloud.upload(game);const after=drive.kind('part').map(f=>f.appProperties.part);assert.equal(new Set(after).size,after.length);
});
test('nothing leaves the PC unless Drive really has it',async()=>{
 const drive=pretendDrive(),one=pc(drive);one.add(A);await one.lib.start('upload',A);const [part]=drive.kind('part').filter(f=>f.bytes.length===1000),good=part.bytes;
 part.bytes=Buffer.alloc(1000);await assert.rejects(one.lib.free(A),/did not arrive/);part.bytes=good;part.trashed=true;await assert.rejects(one.lib.free(A),/did not arrive/);part.trashed=false;
 drive.kind('folder')[0].trashed=true;await assert.rejects(one.lib.free(A),/not in your cloud/);assert.ok(fs.existsSync(one.game(A).exe));
 // The person deleted the folder in Drive. A new upload makes a new one.
 await one.lib.start('upload',A);assert.equal(one.game(A).cloudStopped,null);assert.equal(drive.kind('folder').length,2);await one.lib.free(A);assert.equal(one.game(A).away,true);
});
test('a full Drive says so before sending, and a Drive without a limit works',async()=>{
 const full=pretendDrive({limit:2000}),one=pc(full);one.add(A);await one.lib.start('upload',A);assert.match(one.game(A).cloudStopped.message,/Drive is full/);assert.equal(full.log.filter(l=>l.startsWith('PUT')).length,0);
 const late=pretendDrive(),two=pc(late);two.add(A);late.trouble=m=>m==='PUT'?busy(403,'storageQuotaExceeded'):null;await two.lib.start('upload',A);assert.match(two.game(A).cloudStopped.message,/Drive is full/);assert.ok(late.log.filter(l=>l.startsWith('PUT')).length<=3,'kept trying');
 const free=pretendDrive({limit:0}),three=pc(free);three.add(A);await three.lib.start('upload',A);assert.equal(three.game(A).cloudStopped,null);assert.equal(three.lib.status().limit,null);
});
test('deleting removes that game only',async()=>{
 const drive=pretendDrive(),one=pc(drive);one.add(A);one.add(B,'Kart');await one.lib.start('upload',A);await one.lib.start('upload',B);await one.lib.remove(A);
 assert.ok([...drive.files.values()].every(f=>f.appProperties?.game!==A));assert.equal(drive.kind('game').length,1);assert.equal(one.game(A).cloud,null);assert.ok(fs.existsSync(one.game(A).exe));untouched(drive);
 drive.kind('game')[0].bytes=Buffer.from('{"broken');const two=pc(drive);await two.lib.refresh();assert.equal(two.lib.status().state,'ready');assert.equal(two.list.length,0);
});
test('a game in another Google account says so',async()=>{
 const drive=pretendDrive(),one=pc(drive);one.add(A);await one.lib.start('upload',A);await one.lib.free(A);one.who='drive:two';assert.throws(()=>one.lib.start('download',A),/different Google Drive/);
});
test('the key goes to Google and nowhere else',()=>{for(const url of ['http://www.googleapis.com/a','https://evil.example/a','https://www.googleapis.com.evil.example/','https://a:b@www.googleapis.com/','https://www.googleapis.com:444/'])assert.throws(()=>driveLink(url),/unknown address/);assert.ok(driveLink('https://www.googleapis.com/drive/v3/files'));});

function person(drive,options={}){
 const it={kept:null,opened:[]};
 it.account=createGoogleAccount({clientId:async()=>drive.CLIENT,exchange:createExchange({origin:'https://revive.akroven.app',request:drive.request}),request:drive.request,load:()=>it.kept,save:v=>{it.kept=v;},openBrowser:async url=>{it.opened.push(url);if(options.browse)return options.browse(url);await drive.allow(url,options);},patience:options.patience||4000});
 return it;
}
test('connecting asks for Revive\u2019s own files only and keeps working after the key runs out',async()=>{
 const drive=pretendDrive(),me=person(drive);assert.deepEqual(await me.account.connect(),{id:'drive:00000000000000000001',email:'player@example.com'});
 const ask=drive.lastAsk.searchParams;assert.equal(ask.get('scope'),SCOPE);assert.equal(ask.get('code_challenge_method'),'S256');assert.match(ask.get('redirect_uri'),/^http:\/\/127\.0\.0\.1:\d+$/);assert.doesNotMatch(JSON.stringify(me.account.account()),/refresh/);
 const before=drive.asked.length;await Promise.all([me.account.token(true),me.account.token(true),me.account.token(true)]);assert.equal(drive.asked.length,before+1);
 drive.refreshes.clear();await assert.rejects(me.account.token(true),{status:401,message:'Connect Google Drive again.'});assert.ok(me.kept,'losing the key once must not forget whose games these are');
 me.account.disconnect();assert.equal(me.account.account(),null);await assert.rejects(me.account.token(),{status:401});
});
test('saying no, an unticked box, a stranger\u2019s answer and giving up all end cleanly',async()=>{
 const drive=pretendDrive();await assert.rejects(person(drive,{refuse:true}).account.connect(),/was not connected/);
 await assert.rejects(person(pretendDrive({scope:'openid'})).account.connect(),/box ticked/);
 await assert.rejects(person(drive,{browse:async()=>{},patience:30}).account.connect(),/too long/);
 const me=person(drive,{browse:async url=>{const back=new URL(new URL(url).searchParams.get('redirect_uri'));for(const q of ['?code=stolen&state=guess','?code=stolen','favicon.ico'])assert.equal((await fetch(new URL(q,back))).status,404);await drive.allow(url);}});assert.ok((await me.account.connect()).id);
 const two=person(drive,{browse:async()=>{}}),first=two.account.connect(),stopped=assert.rejects(first,{stopped:true});await new Promise(d=>setTimeout(d,50));two.account.cancel();await stopped;assert.equal(two.kept,null);
});
