'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {fitPlace,readPlace,createCrashGuard,overall}=require('../src/core/window-place.cjs');
const TITLES=['The Legend of Zelda: Ocarina of Time','Pokémon Emerald','Super Smash Bros. Melee','Super Smash Bros. Brawl','Super Mario Bros. 3','Mario Kart: Double Dash!!','Blur','Final Fantasy VII','Final Fantasy VIII','Metroid Prime','Sonic Adventure 2','Kirby’s Adventure','Castlevania','Tetris','Halo 2','Halo 3','Grand Theft Auto: San Andreas','Sunset Overdrive','Donkey Kong Country','Animal Crossing','Resident Evil 4','F-Zero GX','Luigi\'s Mansion','Wii Sports','Rock & Roll Racing'].map((title,id)=>({id,title}));
test('twenty-six searches with slips, short names and other spellings find the right game first',async()=>{
  const {find}=await import('../ui/modules/search.mjs');
  for(const [typed,title] of [['zeda','The Legend of Zelda: Ocarina of Time'],['zelad','The Legend of Zelda: Ocarina of Time'],['ocarna','The Legend of Zelda: Ocarina of Time'],['pokemon','Pokémon Emerald'],['pokmon','Pokémon Emerald'],['emrald','Pokémon Emerald'],['melee','Super Smash Bros. Melee'],['smash meele','Super Smash Bros. Melee'],['smashbros melee','Super Smash Bros. Melee'],['ssbm','Super Smash Bros. Melee'],['brwal','Super Smash Bros. Brawl'],['mario kart','Mario Kart: Double Dash!!'],['kart mario','Mario Kart: Double Dash!!'],['blurr','Blur'],['final fantasy 7','Final Fantasy VII'],['final fantasy viii','Final Fantasy VIII'],['metriod','Metroid Prime'],['sonic adventrue','Sonic Adventure 2'],['kirbys','Kirby’s Adventure'],['castlevnia','Castlevania'],['tertis','Tetris'],['gta','Grand Theft Auto: San Andreas'],['sunst overdrve','Sunset Overdrive'],['donky kong','Donkey Kong Country'],['fzero','F-Zero GX'],['rock and roll','Rock & Roll Racing']])assert.equal(find(TITLES,typed)[0]?.title,title,typed);
});
test('search does not guess when something fits, never mixes up numbers, and says nothing for nonsense',async()=>{
  const {find}=await import('../ui/modules/search.mjs');const names=text=>find(TITLES,text).map(game=>game.title);
  assert.deepEqual(names('halo 3'),['Halo 3']);assert.deepEqual(names('halo 5'),[]);assert.deepEqual(names('xyzzy'),[]);assert.deepEqual(names('!!!'),[]);assert.equal(names('').length,TITLES.length);assert.equal(names('  ').length,TITLES.length);
  assert.deepEqual(names('blur'),['Blur']);assert.deepEqual(names('mario').sort(),['Mario Kart: Double Dash!!','Super Mario Bros. 3']);assert.equal(find([{title:'ゼルダの伝説'}],'ゼルダ').length,1);assert.equal(find([{title:'x'.repeat(5000)}],'blur').length,0);
});
const pad=(buttons=[],axes=[0,0,0,0])=>({connected:true,buttons:Array.from({length:17},(_,i)=>({pressed:buttons.includes(i),value:+buttons.includes(i)})),axes});
test('a controller: one press counts once, a held direction repeats, a drifting stick does nothing',async()=>{
  const {createPadReader}=await import('../ui/modules/pad-input.mjs');let time=0;const reader=createPadReader(()=>time),read=(...pads)=>reader.read(pads);
  assert.deepEqual(read(pad()),[]);assert.deepEqual(read(pad([0])),['press']);assert.deepEqual(read(pad([0])),[]);time=5000;assert.deepEqual(read(pad([0])),[]);read(pad());
  assert.deepEqual(read(pad([13])),['down']);time+=200;assert.deepEqual(read(pad([13])),[]);time+=200;assert.deepEqual(read(pad([13])),['down']);time+=50;assert.deepEqual(read(pad([13])),[]);time+=50;assert.deepEqual(read(pad([13])),['down']);read(pad());
  for(const drift of [.1,.3,.55])assert.deepEqual(read(pad([],[drift,-drift,0,0])),[]);assert.deepEqual(read(pad([],[.9,.5,0,0])),['right']);assert.deepEqual(read(pad([],[.5,0,0,0])),[]);
  read(pad());assert.deepEqual(read(pad(),pad([1])),['back']);assert.deepEqual(read(null,{connected:false},pad()),[]);
  assert.equal(reader.scroll([pad([],[0,0,0,.1])]),0);assert.equal(reader.scroll([pad([],[0,0,0,.8])]),.8);
});
test('a button still held from a game does nothing in the library until it is let go',async()=>{
  const {createPadReader}=await import('../ui/modules/pad-input.mjs');let time=0;const reader=createPadReader(()=>time);reader.read([pad()]);reader.sleep();
  assert.deepEqual(reader.read([pad([0,13])]),[]);time=9999;assert.deepEqual(reader.read([pad([0,13])]),[]);reader.read([pad()]);assert.deepEqual(reader.read([pad([0])]),['press']);
});
test('a direction leads to the nearest thing, and the same part of the page comes first',async()=>{
  const {nearest}=await import('../ui/modules/pad-input.mjs');const box=(name,left,top,part='page',seen=true)=>({name,left,top,right:left+100,bottom:top+100,part,seen});
  const grid=[box('a',300,100),box('b',420,100),box('c',300,220),box('d',420,220),box('shelf',0,110,'shelf'),box('top',300,-20,'bar'),box('above',300,-200)];const go=(from,way)=>nearest(grid.find(item=>item.name===from),grid.filter(item=>item.name!==from),way)?.name;
  assert.equal(go('a','right'),'b');assert.equal(go('a','down'),'c');assert.equal(go('d','left'),'c');assert.equal(go('d','up'),'b');assert.equal(go('a','left'),'shelf');assert.equal(go('shelf','right'),'a');assert.equal(go('a','up'),'above');assert.equal(go('b','right'),undefined);
});
const BIG={x:0,y:0,width:1920,height:1040},SIDE={x:1920,y:0,width:2560,height:1400};
test('the window opens where it was, and on a real screen when that one is gone',()=>{
  const saved={x:2200,y:80,width:1500,height:950,maximized:false};assert.deepEqual(fitPlace(saved,[BIG,SIDE]),saved);
  const moved=fitPlace(saved,[BIG]);assert.ok(moved.x>=0&&moved.x+moved.width<=1920&&moved.y>=0&&moved.y+moved.height<=1040);
  assert.deepEqual(fitPlace({x:-200,y:900,width:5000,height:5000,maximized:true},[BIG]),{x:0,y:0,width:1920,height:1040,maximized:true});
  for(const bad of [null,undefined,{},{x:'1'},{x:NaN,y:0,width:1000,height:700},{x:0,y:0,width:1,height:1},{x:1e9,y:0,width:1000,height:700},[]]){const place=fitPlace(bad,[BIG]);assert.equal(place.width,1440);assert.equal(place.x,undefined);}
  const small=fitPlace({x:0,y:0,width:1400,height:900},[{x:0,y:0,width:800,height:600}]);assert.equal(small.width,960);assert.equal(small.x,0);
});
test('a damaged window file is ignored',()=>{const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'revive-place-')),'window.json');assert.equal(readPlace(file),null);fs.writeFileSync(file,'{"x":1');assert.equal(readPlace(file),null);});
test('the library starts again twice, then it asks',()=>{let time=0;const may=createCrashGuard(()=>time);assert.equal(may(),true);time=1000;assert.equal(may(),true);time=2000;assert.equal(may(),false);time=100000;assert.equal(may(),true);});
test('the taskbar shows all downloads as one',()=>{assert.equal(overall([]),-1);assert.equal(overall([{status:'complete',bytes:5,total:5},{status:'paused',bytes:1,total:9}]),-1);assert.equal(overall([{status:'queued',bytes:0,total:null}]),2);assert.equal(overall([{status:'downloading',bytes:50,total:100},{status:'downloading',bytes:0,total:100},{status:'complete',bytes:9,total:9}]),.25);});
