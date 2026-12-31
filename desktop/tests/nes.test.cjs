'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
const {readGame}=require('../src/core/roms.cjs');const {importConsoleGame,platformOf,buildLaunch}=require('../src/core/consoles.cjs');const {nesGame}=require('./nes-game.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'revive-nes-'));process.on('exit',()=>fs.rmSync(root,{recursive:true,force:true}));
const put=(name,bytes)=>{const file=path.join(root,name);fs.writeFileSync(file,bytes);return file;};
test('an NES game is known by its contents and needs nothing installed',()=>{
  const file=put('My Game (USA).nes',nesGame());assert.equal(readGame(file).kind,'nes');assert.equal(platformOf(file),'nes');
  const {game}=importConsoleGame(put('wrong name.gb',nesGame()),'gb',[]);assert.equal(game.platform,'nes');assert.equal(buildLaunch(game,{}).builtin,true);
});
test('cut, broken and unknown NES games are refused in plain words',()=>{
  const good=nesGame();for(const size of [600,4096,16000,good.length-1])assert.throws(()=>readGame(put('cut.nes',good.subarray(0,size))),/missing/);
  assert.throws(()=>readGame(put('board.nes',nesGame({board:69}))),/not play this NES game yet/);
  const empty=nesGame();empty[4]=0;assert.throws(()=>readGame(put('empty.nes',empty)),/damaged/);
  for(let round=0;round<500;round++){const bytes=nesGame();for(let hit=0;hit<4;hit++)bytes[Math.floor(Math.random()*16)]=Math.random()*256;try{readGame(put('random.nes',bytes));}catch(error){assert.equal(error.constructor.name,'BadGame',error.message);}}
});
test('the engine plays it, both players count, and its save and spot come back',async()=>{
  const {NES}=await import('../node_modules/jsnes/src/index.js');let screen;const open=()=>{const nes=new NES({onFrame:frame=>{screen=frame[30000]&0xffffff;}});nes.loadROM(new Uint8Array(nesGame()));return nes;};
  const run=(nes,count)=>{for(let at=0;at<count;at++)nes.frame();return screen;};
  const nes=open(),start=run(nes,10);nes.buttonDown(1,0);run(nes,4);nes.buttonUp(1,0);const red=run(nes,4);nes.buttonDown(2,0);run(nes,4);nes.buttonUp(2,0);const green=run(nes,4);
  assert.equal(new Set([start,red,green]).size,3);assert.equal(nes.cpu.mem[0x6000],0x2a);
  const other=open();run(other,10);other.fromJSON(JSON.parse(JSON.stringify(nes)));assert.equal(run(other,2),green);
});
test('time is kept on fast and slow screens, and a long wait is not chased',async()=>{
  const {dueFrames}=await import('../player/nes.mjs');
  for(const speed of [144,60,30]){let owed=0,total=0;for(let at=0;at<speed*10;at++){const due=dueFrames(owed,1000/speed);owed=due.owed;total+=due.frames;}assert.ok(Math.abs(total-601)<=1,`${speed}: ${total}`);}
  assert.ok(dueFrames(0,60000).frames<=7);
});
test('two controllers are two players, and one controller shares player one with the keyboard',async()=>{
  const {createControls}=await import('../player/controls.mjs');const log=[],c=createControls({press:(n,p)=>log.push(`+${p}${n}`),release:(n,p)=>log.push(`-${p}${n}`),menu(){}});c.players(2);
  const pad=(index,down=[])=>({connected:true,index,axes:[],buttons:Array.from({length:17},(_,at)=>({pressed:down.includes(at),value:0}))});
  c.key('KeyX',true);c.key('KeyX',false);c.poll([pad(0,[0])]);c.poll([pad(0)]);assert.deepEqual(log.splice(0),['+1A','-1A','+1A','-1A']);
  c.poll([pad(0),pad(1,[0])]);c.poll([pad(0,[0]),pad(1,[0])]);c.poll([pad(0),pad(1)]);assert.deepEqual(log.splice(0),['+2A','+1A','-2A','-1A']);
  // An empty first slot does not turn the only controller into player two.
  c.poll([null,null]);c.poll([null,pad(1,[0])]);assert.deepEqual(log.splice(0),['+1A']);
});
