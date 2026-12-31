'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const os=require('node:os');const zlib=require('node:zlib');
const {discKind}=require('../src/core/discs.cjs');const {importConsoleGame,platformOf,status,CONSOLE_ENDINGS}=require('../src/core/consoles.cjs');
const psp=require('../src/core/ppsspp.cjs');const {createSnapshot,restoreSnapshot}=require('../src/core/backups.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'revive-psp-'));process.on('exit',()=>fs.rmSync(root,{recursive:true,force:true}));
const put=(name,bytes)=>{const file=path.join(root,name);fs.writeFileSync(file,bytes);return file;};
const ISO=path.join(__dirname,'psp-test','revive-test.iso'),bytes=fs.readFileSync(ISO);
const cso=(iso,{plain=false,align=0}={})=>{
  const count=iso.length/2048,head=Buffer.alloc(24),index=Buffer.alloc((count+1)*4),parts=[];head.write('CISO',0,'latin1');head.writeUInt32LE(24,4);head.writeUInt32LE(iso.length,8);head.writeUInt32LE(2048,16);head[20]=1;head[21]=align;
  let at=Math.ceil((24+index.length)/2**align)*2**align;const first=Buffer.alloc(at-24-index.length);
  for(let i=0;i<count;i++){const block=iso.subarray(i*2048,i*2048+2048),packed=plain?block:zlib.deflateRawSync(block),fill=Buffer.alloc((2**align-packed.length%2**align)%2**align);index.writeUInt32LE((at/2**align+(plain?0x80000000:0))>>>0,i*4);parts.push(packed,fill);at+=packed.length+fill.length;}
  index.writeUInt32LE(at/2**align,count*4);return Buffer.concat([head,index,first,...parts]);
};
const pbp=category=>{const names=Buffer.from('CATEGORY\0\0\0\0'),card=Buffer.alloc(36);card.write('\0PSF',0,'latin1');card.writeUInt32LE(0x101,4);card.writeUInt32LE(36,8);card.writeUInt32LE(36+names.length,12);card.writeUInt32LE(1,16);const all=Buffer.concat([card,names,Buffer.from(`${category}\0\0`)]),head=Buffer.alloc(40);head.write('\0PBP',0,'latin1');for(let i=0;i<8;i++)head.writeUInt32LE(i?40+all.length:40,8+i*4);return Buffer.concat([head,all]);};
test('knows a PSP game in every kind of file, whatever its name',()=>{
  const files={'a.iso':bytes,'b.cso':cso(bytes),'c.cso':cso(bytes,{plain:true}),'d.cso':cso(bytes,{align:3}),'e.pbp':pbp('EG'),'f.pbp':pbp('MG')};
  for(const [name,content] of Object.entries(files)){const file=put(name,content);assert.equal(discKind(file),'psp',name);assert.equal(platformOf(file),'psp',name);}
  assert.equal(platformOf(put('old.pbp',pbp('ME'))),'ps1');
  const other=Buffer.from(bytes);other.write('PLAYSTATION'.padEnd(32),0x8008,'latin1');assert.equal(platformOf(put('other.iso',other)),null);assert.equal(platformOf(put('other.cso',cso(other))),'ps2');
  for(const ending of ['iso','cso','pbp'])assert.ok(CONSOLE_ENDINGS.includes(ending),ending);
});
test('damaged and hostile files are refused, never read past their end',()=>{
  const whole=cso(bytes),card=pbp('EG');
  for(let cut=0;cut<200;cut+=3)for(const content of [whole.subarray(0,cut),card.subarray(0,cut)])assert.notEqual(discKind(put('cut.cso',content)),undefined);
  for(let round=0;round<400;round++){const base=Buffer.from(round%2?whole.subarray(0,9000):card);for(let i=0;i<6;i++)base[4+Math.floor(Math.random()*Math.min(200,base.length-4))]=Math.floor(Math.random()*256);const kind=discKind(put('bad.cso',base));assert.ok([null,'psp','ps1'].includes(kind));}
  const bomb=Buffer.from(whole);bomb.writeUInt32LE(0xffffffff,16);assert.equal(discKind(put('bomb.cso',bomb)),null);
  assert.throws(()=>importConsoleGame(put('broken.iso',Buffer.alloc(40000)),'psp',[]),/not a PSP game/);
});
test('a PSP game goes in from any console button, once',()=>{
  const file=put('My_Game (USA).iso',bytes),{game,games}=importConsoleGame(file,'ps2',[]);assert.equal(game.platform,'psp');assert.equal(game.title,'My Game');assert.equal(importConsoleGame(file,'psp',games).existed,true);
  const card=status({},()=>false,['ppsspp']).find(engine=>engine.id==='ppsspp');assert.equal(card.configured,true);assert.equal(card.bundled,true);
});
test('each PC gets its own picture, and what the person changed stays',()=>{
  const game={platform:'psp',exe:put('one.iso',bytes)},home=psp.prepare(root,game,{psp:{scale:4}}),ini=path.join(home,'PSP','SYSTEM','ppsspp.ini'),keys=path.join(home,'PSP','SYSTEM','controls.ini'),read=()=>fs.readFileSync(ini,'utf8');
  assert.match(read(),/InternalResolution = 4\n/);assert.match(read(),/GraphicsBackend = 2 \(DIRECT3D11\)/);assert.match(read(),/FirstRun = False/);
  fs.writeFileSync(ini,'\uFEFF[General]\r\nFirstRun = True\r\nLanguage = es_ES\r\n[Sound]\r\nInternalResolution = 99\r\n[Graphics]\r\nInternalResolution = 4\r\nFrameSkip = 0');fs.writeFileSync(keys,'mine');
  psp.prepare(root,game,{psp:{scale:8,vulkan:true}});const text=read();
  assert.match(text,/\[Graphics\][^[]*InternalResolution = 8/);assert.match(text,/\[Sound\]\nInternalResolution = 99/);assert.match(text,/Language = es_ES/);assert.match(text,/FirstRun = False/);assert.equal(text.match(/FirstRun/g).length,1);assert.equal(fs.readFileSync(keys,'utf8'),'mine');
  assert.match(text,/GraphicsBackend = 3 \(VULKAN\)/);psp.prepare(root,game,{psp:{scale:8,vulkan:true}});assert.equal(read(),text);
});
test('one button never leaves the game by accident, and every button has a key',()=>{
  assert.deepEqual(psp.CONTROLS.Pause,['1-111','20-108:20-109']);const uses=Object.values(psp.CONTROLS).flat();assert.equal(new Set(uses).size,uses.length);
  for(const [name,list] of Object.entries(psp.CONTROLS))assert.ok(list.some(use=>use.startsWith('1-'))&&list.some(use=>use.startsWith('20-')),name);
});
test('its saves are its own, and a backup brings them back',()=>{
  const game={id:'p',platform:'psp',exe:put('two.iso',bytes)};psp.prepare(root,game);const saves=psp.savesOf(root,game),file=path.join(saves,'REVIVETEST','color.bin');fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'2');
  const shot=createSnapshot({...game,saveDir:saves},path.join(root,'backups'));fs.writeFileSync(file,'9');restoreSnapshot({...game,saveDir:saves},path.join(root,'backups'),path.basename(shot.file));assert.equal(fs.readFileSync(file,'utf8'),'2');
  const {args}=psp.launchWith('C:\\R\\P.exe','C:\\home',{exe:'C:\\g\\--x.iso'});assert.equal(args.at(-1),'C:\\g\\--x.iso');assert.ok(args.includes('--memstick=C:\\home'));assert.equal(psp.programIn(root),null);
});
