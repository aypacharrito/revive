'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const zlib=require('node:zlib');
const {readGame,kindOf}=require('../src/core/roms.cjs');
const {platformOf,importConsoleGame,buildLaunch}=require('../src/core/consoles.cjs');
const GOOD=fs.readFileSync(path.join(__dirname,'../free-games/tobu-tobu-girl/tobu.gb'));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'revive-roms-'));process.on('exit',()=>fs.rmSync(dir,{recursive:true,force:true}));
const put=(name,bytes)=>{const file=path.join(dir,name);fs.writeFileSync(file,bytes);return file;};
function zip(files,{method=8,lie=null,flags=0}={}){
  const parts=[],central=[];let at=0;
  for(const [name,data] of files){const packed=method?zlib.deflateRawSync(data):data,n=Buffer.from(name),local=Buffer.alloc(30),entry=Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(method,8);local.writeUInt32LE(packed.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(n.length,26);
    entry.writeUInt32LE(0x02014b50,0);entry.writeUInt16LE(flags,8);entry.writeUInt16LE(method,10);entry.writeUInt32LE(packed.length,20);entry.writeUInt32LE(lie??data.length,24);entry.writeUInt16LE(n.length,28);entry.writeUInt32LE(at,42);
    parts.push(local,n,packed);central.push(entry,n);at+=30+n.length+packed.length;}
  const middle=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(middle.length,12);end.writeUInt32LE(at,16);
  return Buffer.concat([...parts,middle,end]);
}
const calm=error=>/^[A-Z][^{}]{8,110}\.$/.test(error.message)&&!/undefined|NaN|ENOENT|offset|buffer/i.test(error.message);
test('a real game is read, and its name does not matter',()=>{
  const a=readGame(put('a.gb',GOOD)),b=readGame(put('holiday photo.gba',GOOD));
  assert.equal(a.kind,'gb');assert.equal(b.kind,'gb');assert.equal(a.print,b.print);assert.deepEqual(a.bytes,GOOD);
});
test('damaged, renamed, cut, empty and huge files get one calm sentence',()=>{
  const cases={'photo.gb':Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(40000,7)]),'empty.gb':Buffer.alloc(0),'zeros.gb':Buffer.alloc(32768),'ones.gba':Buffer.alloc(40000,255),'half.gb':GOOD.subarray(0,GOOD.length/2-100),'text.gbc':Buffer.from('hello '.repeat(9000)),'huge.gba':Buffer.alloc(33*1024*1024)};
  for(const [name,bytes] of Object.entries(cases))assert.throws(()=>readGame(put(name,bytes)),calm,name);
  assert.throws(()=>readGame(path.join(dir,'gone.gb')),/missing/);assert.throws(()=>readGame(dir),calm);
});
test('a game cut at twenty odd places is refused every time',()=>{for(let i=1;i<=20;i++){const at=Math.floor(GOOD.length*i/21)+i;assert.throws(()=>readGame(put('cut.gb',GOOD.subarray(0,at))),calm,String(at));}});
test('a zip with one game opens without touching the disk',()=>{
  for(const method of [0,8])assert.deepEqual(readGame(put('one.zip',zip([['readme.txt',Buffer.from('hi')],['../../startup/evil.gb',GOOD]],{method}))).bytes,GOOD);
  assert.equal(platformOf(put('two.zip',zip([['x.gb',GOOD]]))),'gb');
  assert.ok(!fs.existsSync(path.join(dir,'../../startup')));
});
test('zips that lie, explode, hide or hold the wrong thing are refused',()=>{
  const cases=[zip([['a.gb',GOOD],['b.gb',GOOD]]),zip([['a.txt',GOOD]]),zip([['a.gb',GOOD]],{flags:1}),zip([['bomb.gb',Buffer.alloc(60*1024*1024)]],{lie:1000}),zip([['big.gba',Buffer.alloc(40*1024*1024)]]),zip([['a.gb',GOOD]]).subarray(0,5000),zip([['a.gb',GOOD]],{lie:0xfffffff0}),zip([['a.gb',GOOD]],{method:8}).fill(0,40,4000)];
  cases.forEach((bytes,i)=>assert.throws(()=>readGame(put('bad.zip',bytes)),calm,`case ${i}`));
});
test('three thousand randomly broken files never crash the check',()=>{
  let seed=20261231;const next=n=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed%n;};
  const packed=zip([['a.gb',GOOD.subarray(0,32768)]]);let opened=0,refused=0;
  for(let i=0;i<3000;i++){
    const bytes=Buffer.from(i%2?packed:GOOD.subarray(0,32768));for(let j=0;j<1+next(12);j++)bytes[i%4<2?next(bytes.length):(i%2?bytes.length-1-next(90):0x100+next(0x50))]=next(256);
    const file=put('fuzz.gb',bytes.subarray(0,next(5)?bytes.length:next(bytes.length)));
    try{readGame(file);opened++;}catch(error){assert.ok(calm(error),`${i}: ${error.stack}`);refused++;}
  }
  assert.ok(opened>100&&refused>100,`${opened} opened, ${refused} refused`);
});
test('Add a game knows the console from the file, and discs are chosen by hand',()=>{
  assert.equal(platformOf('x.GBA'),'gba');assert.equal(platformOf('x.sfc'),'snes');assert.equal(platformOf('x.wbfs'),'wii');
  for(const name of ['x.iso','x.bin','x.exe','x.chd','EBOOT.BIN'])assert.equal(platformOf(name),null,name);
});
test('any Game Boy button takes any Game Boy file',()=>{for(const button of ['gb','gbc','gba'])assert.equal(importConsoleGame(put('any.gb',GOOD),button,[]).game.platform,'gb');assert.throws(()=>importConsoleGame(put('x.sfc',GOOD),'gb',[]),/Unsupported/);});
test('Game Boy games need nothing installed',()=>{
  const {game}=importConsoleGame(put('mine.gba',GOOD),'gba',[]);assert.equal(game.platform,'gb');assert.deepEqual(buildLaunch(game,{}),{builtin:true,engine:'builtin'});
  // A game added when RetroArch was still needed opens the same way.
  assert.equal(buildLaunch({...game,emulatorId:'retroarch'},{emulatorPaths:{retroarch:'/x.exe'}}).builtin,true);
});
test('headers of made-up Advance and Color games are told apart',()=>{
  const color=Buffer.from(GOOD);color[0x143]=0x80;let sum=0;for(let i=0x134;i<0x14d;i++)sum=(sum-color[i]-1)&255;color[0x14d]=sum;assert.equal(kindOf(color),'gbc');
  const advance=Buffer.alloc(4096);advance[0xb2]=0x96;assert.equal(kindOf(advance),'gba');
});
test('the region in a file name stays out of the library',()=>{const named=name=>importConsoleGame(put(name,GOOD),'gb',[]).game.title;assert.equal(named('My_Game (USA) [!].gb'),'My Game');assert.equal(named('(USA).gb'),'(USA)');});
