'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {createSaveStore,oldSavePlaces}=require('../src/core/game-saves.cjs');
const {list,shelf,addFreeGame}=require('../src/core/free-games.cjs');
const {readGame}=require('../src/core/roms.cjs');
const P='a'.repeat(64),make=(engine='one')=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'revive-saves-'));return {root,store:createSaveStore(root,engine)};};
const bytes=(n,v)=>new Uint8Array(n).fill(v);
test('a save and the exact spot come back together',()=>{const {store}=make();store.store(P,{save:bytes(8192,1),spot:bytes(300,2)});const back=store.load(P);assert.deepEqual([...back.save.subarray(0,3)],[1,1,1]);assert.equal(back.spot.length,300);});
test('a spot is never used with another save, another version or damaged data',()=>{
  const {root,store}=make();store.store(P,{save:bytes(8192,1),spot:bytes(300,2)});store.opened(P);
  const folder=store.folderOf(P);assert.equal(createSaveStore(root,'two').load(P).spot,null);
  fs.writeFileSync(path.join(folder,'game.sav'),bytes(8192,9));let back=store.load(P);assert.equal(back.spot,null);assert.equal(back.save[0],9);
  fs.writeFileSync(path.join(folder,'resume.json'),'{"engine":');back=store.load(P);assert.equal(back.spot,null);assert.equal(back.save[0],9);
});
test('a spot that did not open last time is skipped, then works again after a new save',()=>{const {store}=make();store.store(P,{save:bytes(512,1),spot:bytes(30,2)});assert.ok(store.load(P).spot);assert.equal(store.load(P).spot,null);store.opened(P);assert.ok(store.load(P).spot);});
test('losing power halfway keeps the old save',()=>{const {store}=make();store.store(P,{save:bytes(512,1)});const file=path.join(store.folderOf(P),'game.sav');fs.writeFileSync(`${file}.new`,bytes(100,7));assert.equal(store.load(P).save[0],1);store.store(P,{save:bytes(512,3)});assert.equal(store.load(P).save[0],3);assert.ok(!fs.existsSync(`${file}.new`));});
test('a save that cannot be written says so and leaves the old one',()=>{const {store}=make();store.store(P,{save:bytes(512,1)});fs.mkdirSync(path.join(store.folderOf(P),'game.sav.new'));assert.throws(()=>store.store(P,{save:bytes(512,2)}));assert.equal(store.load(P).save[0],1);});
test('nothing, too much or a made-up game name is refused',()=>{const {store}=make();store.store(P,{save:bytes(512,1)});store.store(P,{save:null,spot:null});store.store(P,{save:bytes(0,0)});assert.equal(store.load(P).save[0],1);assert.throws(()=>store.store(P,{save:bytes(2*1024*1024,1)}),/too big/);assert.throws(()=>store.store('../../x',{save:bytes(1,1)}),/Unknown/);});
test('a RetroArch save is copied in once and the original stays',()=>{
  const {root,store}=make(),arch=path.join(root,'RetroArch');fs.mkdirSync(path.join(arch,'saves','mGBA'),{recursive:true});const old=path.join(arch,'saves','mGBA','My Game.srm');fs.writeFileSync(old,bytes(8192,5));
  const places=oldSavePlaces(path.join(root,'games','My Game.gba'),path.join(arch,'retroarch.exe'));assert.equal(store.adopt(P,places),old);assert.equal(store.load(P).save[0],5);assert.ok(fs.existsSync(old));
  store.store(P,{save:bytes(8192,6)});assert.equal(store.adopt(P,places),null);assert.equal(store.load(P).save[0],6);assert.equal(fs.readFileSync(old)[0],5);
});
test('every free game has a maker, a licence, a source, a picture and the right contents',()=>{
  const {root}=make();let library=[];assert.ok(list().length>=3);
  for(const item of list()){for(const part of ['title','maker','license','source','about','sha256'])assert.ok(item[part],`${item.id} ${part}`);assert.match(item.source,/^https:\/\//);assert.doesNotMatch(item.license,/NC|non-?commercial/i);
    const added=addFreeGame(item.id,root,library);library=added.games;assert.equal(added.existed,false);assert.equal(readGame(added.game.exe).kind,item.platform);assert.equal(added.game.title,item.title);assert.ok(fs.existsSync(path.join(added.game.root,'LICENSE.txt')));assert.ok(fs.existsSync(path.join(added.game.root,'cover.png')));
    const again=addFreeGame(item.id,root,library);assert.equal(again.existed,true);assert.equal(again.games.length,library.length);}
  assert.ok(shelf(library).every(item=>item.gameId&&item.picture));assert.ok(shelf([]).every(item=>!item.gameId));
});
test('a free game that was changed is not added',()=>{const {root}=make(),fake=path.join(root,'fake');fs.cpSync(path.join(__dirname,'../free-games'),fake,{recursive:true});fs.appendFileSync(path.join(fake,'2048','2048.gb'),'x');assert.throws(()=>addFreeGame('2048',path.join(root,'out'),[],fake),/damaged/);assert.throws(()=>addFreeGame('../x',root,[],fake),/not in the free games/);});

test('a file that Windows holds for a moment is still saved, and a real refusal is still told',()=>{
  const {steadyRename}=require('../src/core/steady-rename.cjs');const held=code=>Object.assign(Error(code),{code});let tries=0;
  steadyRename('a','b',{rename:()=>{if(++tries<4)throw held('EPERM');}});assert.equal(tries,4);
  assert.throws(()=>steadyRename('a','b',{rename:()=>{throw held('EACCES');},limit:60}),/EACCES/);
  tries=0;assert.throws(()=>steadyRename('a','b',{rename:()=>{tries++;throw held('ENOENT');}}),/ENOENT/);assert.equal(tries,1);
});
