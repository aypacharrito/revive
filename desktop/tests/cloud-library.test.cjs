'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {memoryCloud}=require('./e2e/memory-cloud.cjs'),{createMyCloud}=require('../src/core/my-cloud.cjs'),{createCloudLibrary,folderName}=require('../src/core/cloud-library.cjs');
const ME='12345678-1234-4123-8123-123456789abc',YOU='12345678-1234-4123-8123-123456789def';
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'revive-lib-'));
/** One PC with its own library. Several can share the same cloud. */
async function pc(store,{who=ME}={}){
 const home=tmp(),it={home,list:[],who,online:true,playing:new Set()};
 const cloud=createMyCloud({api:async(action,v={})=>{if(!it.online)throw Error('Your cloud cannot be reached.');return store.server[action](it.who,JSON.parse(JSON.stringify(v)));},fetcher:store.fetcher,pause:1,limit:()=>1000});
 it.lib=createCloudLibrary({cloud,account:()=>it.who,games:()=>it.list,write:l=>{it.list=JSON.parse(JSON.stringify(l));},gamesFolder:path.join(home,'Revive Games'),backups:path.join(home,'backups'),running:id=>it.playing.has(id)});
 it.add=(id,title='Rally')=>{const root=path.join(home,title),saveDir=path.join(home,title+' saves');fs.mkdirSync(root,{recursive:true});fs.mkdirSync(saveDir,{recursive:true});const exe=path.join(root,'game.exe');fs.writeFileSync(exe,Buffer.alloc(3500,title));fs.writeFileSync(path.join(saveDir,'slot1'),'level 1');it.list=[{id,title,exe,root,saveDir,minutes:3},...it.list];return it.list[0];};
 it.game=id=>it.list.find(g=>g.id===id);it.save=(id,text)=>{const f=path.join(it.game(id).saveDir,'slot1');if(text===undefined)return fs.readFileSync(f,'utf8');fs.writeFileSync(f,text);};
 return it;
}
const A='aaaaaaaa-1111-4111-8111-111111111111',B='bbbbbbbb-1111-4111-8111-111111111111';
test('upload, free up, get back: the game, its save and its play time are all there',async()=>{
 const store=await memoryCloud(),me=await pc(store);me.add(A);await me.lib.refresh();await me.lib.start('upload',A);
 assert.equal(me.game(A).cloud.size,3500);assert.equal(me.lib.status().jobs.length,0);assert.ok(me.lib.status().used>0);
 await me.lib.free(A);assert.equal(me.game(A).away,true);assert.equal(fs.existsSync(me.game(A).exe),false);assert.equal(me.game(A).minutes,3);
 await me.lib.start('download',A);assert.equal(me.game(A).away,false);assert.equal(fs.statSync(me.game(A).exe).size,3500);assert.equal(me.save(A),'level 1');
});
test('another PC sees the game, and a different person never does',async()=>{
 const store=await memoryCloud(),me=await pc(store);me.add(A);await me.lib.start('upload',A);
 const second=await pc(store);await second.lib.refresh();assert.deepEqual(second.list.map(g=>[g.title,g.away]),[['Rally',true]]);
 await second.lib.start('download',A);assert.equal(second.game(A).exe,path.join(second.home,'Revive Games','Rally','game.exe'));
 const you=await pc(store,{who:YOU});await you.lib.refresh();assert.deepEqual(you.list,[]);
 // Signing in as someone else on the same PC does not touch what the first person has here.
 me.who=YOU;await me.lib.refresh();assert.equal(me.list.length,1);assert.equal(me.game(A).cloud.account,ME);await assert.rejects(me.lib.free(A),/Upload this game first/);
});
test('the newest save follows you, and a save played here is never lost',async()=>{
 const store=await memoryCloud(),one=await pc(store),two=await pc(store);one.add(A);await one.lib.start('upload',A);
 await two.lib.refresh();await two.lib.start('download',A);const dir=path.join(two.home,'saves');fs.mkdirSync(dir);two.list=[{...two.game(A),saveDir:dir}];await two.lib.refresh();assert.equal(two.save(A),'level 1');
 two.save(A,'level 9');await two.lib.played(A);await one.lib.refresh();assert.equal(one.save(A),'level 9');assert.equal(fs.readdirSync(path.join(one.home,'backups',A)).length,1,'the old save was not backed up');
 one.save(A,'one played');two.save(A,'two played');await two.lib.played(A);await one.lib.refresh();assert.equal(one.save(A),'one played');
 one.playing.add(A);two.save(A,'two again');await two.lib.played(A);one.list=[{...one.game(A)}];await one.lib.refresh();assert.equal(one.save(A),'one played');
});
test('pausing, losing the internet and starting again never lists a half game or loses one',async()=>{
 const store=await memoryCloud(),me=await pc(store);me.add(A);me.add(B,'Kart');const first=me.lib.start('upload',A),second=me.lib.start('upload',B);
 assert.throws(()=>me.lib.start('upload',A),/already moving/);await assert.rejects(me.lib.free(A),/still moving/);me.lib.pause(A);await first;await second;
 assert.deepEqual(me.game(A).cloudStopped,{kind:'upload',message:''});assert.ok(me.game(B).cloud);assert.equal(me.game(A).cloud,undefined);
 me.online=false;await me.lib.start('upload',A);assert.match(me.game(A).cloudStopped.message,/cannot be reached/);assert.equal(me.lib.status().state,'offline');await assert.rejects(me.lib.free(B),/cannot be reached/);assert.equal(fs.existsSync(me.game(B).exe),true);
 me.online=true;await me.lib.start('upload',A);assert.equal(me.game(A).cloudStopped,null);assert.ok(me.game(A).cloud);
});
test('deleting from the cloud keeps the PC copy, and a cloud-only game goes everywhere',async()=>{
 const store=await memoryCloud(),me=await pc(store),two=await pc(store);me.add(A);me.add(B,'Kart');await me.lib.start('upload',A);await me.lib.start('upload',B);await two.lib.refresh();assert.equal(two.list.length,2);
 await me.lib.remove(A);assert.equal(me.game(A).cloud,null);assert.equal(fs.existsSync(me.game(A).exe),true);await me.lib.free(B);await me.lib.remove(B);assert.equal(me.game(B),undefined);
 await two.lib.refresh();assert.equal(two.list.length,0);assert.equal(store.box.size,0);
});
test('a running game, a neighbour in the same folder and odd names are handled',async()=>{
 const store=await memoryCloud(),me=await pc(store);const g=me.add(A);me.playing.add(A);assert.throws(()=>me.lib.start('upload',A),/Close the game/);me.playing.clear();
 fs.writeFileSync(path.join(g.root,'other.exe'),'x');me.list=[...me.list,{id:B,title:'Other',exe:path.join(g.root,'other.exe'),root:g.root}];assert.throws(()=>me.lib.look(A),/Other is in the same folder/);
 assert.equal(folderName('Blur: The <Game>?..'),'Blur The Game');assert.equal(folderName('...'),'Game');
});
