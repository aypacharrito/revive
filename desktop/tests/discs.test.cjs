'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
const {kindOfDisc,discKind,discPrint}=require('../src/core/discs.cjs');
const {importConsoleGame,platformOf,status,CONSOLE_ENDINGS}=require('../src/core/consoles.cjs');
const dolphin=require('../src/core/dolphin.cjs');
const {createSnapshot,restoreSnapshot}=require('../src/core/backups.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'revive-discs-'));process.on('exit',()=>fs.rmSync(root,{recursive:true,force:true}));
const disc=(kind,at=0)=>{const bytes=Buffer.alloc(16384);if(kind==='wii')bytes.writeUInt32BE(0x5d1c9ea3,at+0x18);else bytes.writeUInt32BE(0xc2339f3d,at+0x1c);return bytes;};
const packed=(mark,type)=>{const bytes=Buffer.alloc(8192);bytes.write(mark,0,'latin1');bytes.writeUInt32BE(type,0x48);return bytes;};
const gcz=type=>{const bytes=Buffer.alloc(8192);bytes.writeUInt32LE(0xb10bc001,0);bytes.writeUInt32LE(type,4);return bytes;};
const wbfs=()=>{const bytes=disc('wii',512);bytes.write('WBFS',0,'latin1');bytes[8]=9;return bytes;};
const put=(name,bytes)=>{const file=path.join(root,name);fs.writeFileSync(file,bytes);return file;};
test('knows a GameCube disc from a Wii disc in every kind of file',()=>{
  for(const [bytes,kind] of [[disc('gamecube'),'gamecube'],[disc('wii'),'wii'],[packed('RVZ\x01',1),'gamecube'],[packed('RVZ\x01',2),'wii'],[packed('WIA\x01',1),'gamecube'],[gcz(0),'gamecube'],[gcz(1),'wii'],[wbfs(),'wii']])assert.equal(kindOfDisc(bytes),kind);
});
test('a damaged, empty or other file is never taken for a disc',()=>{
  for(const bytes of [Buffer.alloc(0),Buffer.alloc(16),Buffer.alloc(8192),packed('RVZ\x01',9),gcz(77),Buffer.from('WBFS'.padEnd(200,'\xff'),'latin1')])assert.equal(kindOfDisc(bytes),null);
  assert.equal(discKind(path.join(root,'not here.iso')),null);assert.equal(discKind(root),null);
  assert.throws(()=>importConsoleGame(put('broken.iso',Buffer.alloc(8192)),'gamecube',[]),/damaged/);
  for(let round=0;round<300;round++)kindOfDisc(require('node:crypto').randomBytes(round*3));
});
test('a disc goes in without choosing its console, and a wrong choice is put right',()=>{
  const cube=put('My_Game (USA).nkit.iso',disc('gamecube')),wii=put('Other.iso',disc('wii'));
  assert.equal(platformOf(cube),'gamecube');assert.equal(platformOf(wii),'wii');assert.equal(platformOf(put('ps.iso',Buffer.alloc(9000))),null);
  const {game,games}=importConsoleGame(cube,'wii',[]);assert.equal(game.platform,'gamecube');assert.equal(game.title,'My Game');assert.equal(importConsoleGame(cube,'gamecube',games).existed,true);
  for(const ending of ['iso','rvz','wbfs','gcm'])assert.ok(CONSOLE_ENDINGS.includes(ending),ending);
});
test('every game has its own saves, which stay with it when the file is moved or renamed',()=>{
  const one={platform:'gamecube',exe:put('one.iso',disc('gamecube'))},moved={platform:'gamecube',exe:put('renamed.iso',disc('gamecube'))},different=disc('gamecube');different[0]=7;const two={platform:'gamecube',exe:put('two.iso',different)};
  assert.equal(discPrint(one.exe),discPrint(moved.exe));assert.equal(dolphin.savesOf(root,one),dolphin.savesOf(root,moved));assert.notEqual(dolphin.savesOf(root,one),dolphin.savesOf(root,two));
  const home=dolphin.prepare(root,one),pad=path.join(home,'Config','GCPadNew.ini');assert.match(fs.readFileSync(pad,'utf8'),/`X` \| `XInput\/0\/Gamepad:Button A`/);
  fs.writeFileSync(pad,'mine');dolphin.prepare(root,one);assert.equal(fs.readFileSync(pad,'utf8'),'mine');
  const saves=dolphin.savesOf(root,one),card=path.join(saves,'USA','Card A');fs.mkdirSync(card,{recursive:true});fs.writeFileSync(path.join(card,'a.gci'),'progress');
  const game={id:'g',saveDir:saves},shot=createSnapshot(game,path.join(root,'backups'));fs.writeFileSync(path.join(card,'a.gci'),'lost');restoreSnapshot(game,path.join(root,'backups'),path.basename(shot.file));assert.equal(fs.readFileSync(path.join(card,'a.gci'),'utf8'),'progress');
});
test('the game opens alone, full screen, with no questions, and its name can not become an option',()=>{
  const game={platform:'wii',exe:'C:\\games\\--config bad.iso'},{command,args}=dolphin.launchWith('C:\\R\\Dolphin.exe','C:\\home',game);
  assert.equal(command,'C:\\R\\Dolphin.exe');assert.equal(args[0],'--batch');assert.deepEqual(args.slice(-2),['--exec',game.exe]);assert.ok(args.includes('Dolphin.Analytics.Enabled=False'));assert.ok(args.includes('Dolphin.Interface.ConfirmStop=False'));
  assert.equal(dolphin.programIn(root),null);assert.equal(dolphin.programIn(undefined),null);
  const card=status({},()=>false,['dolphin']).find(engine=>engine.id==='dolphin');assert.equal(card.configured,true);assert.equal(card.bundled,true);assert.equal(status({},()=>false).find(engine=>engine.id==='dolphin').configured,false);
});
