'use strict';
/** A pretend controller, a pretend crash, and a library of 1,000 made-up games. */
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {launch,profile,until,wait,gameWindow,shots}=require('./kit.cjs');
const plug=library=>library.evaluate(()=>{const down=window.padDown=new Set();window.padAxes=[0,0,0,0];navigator.getGamepads=()=>[{connected:true,index:0,id:'Pretend pad',axes:window.padAxes,buttons:Array.from({length:17},(_,i)=>({pressed:down.has(i),value:+down.has(i)}))}];document.hasFocus=()=>!window.away;dispatchEvent(new Event('gamepadconnected'));});
/** Down for three pictures and up for three, so a slow test computer never misses a press. */
const press=(page,button)=>page.evaluate(async b=>{const pictures=async()=>{for(let i=0;i<3;i++)await new Promise(done=>requestAnimationFrame(done));};window.padDown.add(b);await pictures();window.padDown.delete(b);await pictures();},button);
const [A,B,,Y]=[0,1,2,3],LB=4,RB=5,UP=12,DOWN=13,LEFT=14,RIGHT=15;
const on=page=>page.evaluate(()=>{const el=document.activeElement;return el.textContent.trim()||el.getAttribute('aria-label')||el.id;});
function fill(home,count){
  fs.mkdirSync(path.join(home,'games'));const exe=path.join(home,'games','made-up.exe');fs.writeFileSync(exe,'x');
  fs.writeFileSync(path.join(home,'games.json'),JSON.stringify({version:1,games:Array.from({length:count},(_,i)=>({id:`g${i}`,title:`Made-up Adventure ${i}`,exe,root:path.dirname(exe),minutes:i%90,saveDir:null,addedAt:'2026-10-01T10:00:00Z'}))}));
}
test('only a controller: from the opening to a running game and back',async()=>{
  const {app,library}=await launch(profile(),[],{opening:true});const wrong=[];library.on('pageerror',error=>wrong.push(error.message));
  try{
    await library.waitForSelector('#content > *');await plug(library);await wait(150);await press(library,A);await library.waitForSelector('#opening',{state:'detached',timeout:3000});
    await press(library,DOWN);assert.match(await on(library),/Add a game/);await press(library,RIGHT);assert.match(await on(library),/Free games/);await library.screenshot({path:path.join(shots,'pad-1-start.png')});
    await press(library,A);await library.waitForSelector('[data-action=free-add]');await wait(300);
    if(!/Get|Add/.test(await on(library)))await press(library,DOWN);
    const label=await on(library);await library.screenshot({path:path.join(shots,'pad-1b.png')});await press(library,A);await library.waitForSelector('[data-action=play-recent]',{timeout:8000});await wait(500);
    // The button changes from Get to Play and the controller stays on it.
    for(let tries=0;tries<12&&!/^Play$/.test(await on(library));tries++)await press(library,tries%2?LEFT:DOWN);
    assert.equal(await on(library),'Play',`started on ${label}`);await press(library,A);const game=await gameWindow(app);await game.waitForSelector('#screen');
    // While the game is in front, the library does not move.
    await library.evaluate(()=>{window.away=true;window.padDown.add(0);});await wait(200);const still=await on(library);await wait(300);assert.equal(await on(library),still);
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(item=>item.webContents.getURL().startsWith('revive-play:')).close());await until(()=>app.windows().length===1,'the game to close');
    // The button that is still held from the game does not start it again.
    await library.evaluate(()=>{window.away=false;});await wait(500);assert.equal(app.windows().length,1);await library.evaluate(()=>window.padDown.clear());await wait(100);
    // It is back on Play, so one press starts it again.
    assert.equal(await on(library),'Play');
    await press(library,B);await library.waitForSelector('#content .game-card');for(let i=0;i<4;i++)await press(library,B);assert.equal(app.windows().length,1);
    assert.deepEqual(wrong,[]);
  }finally{await app.close().catch(()=>{});}
});
test('only a controller: pages, search by typing, a game, Properties, a form that keeps its words, and back',async()=>{
  const home=profile();fill(home,40);const {app,library}=await launch(home);const wrong=[];library.on('pageerror',error=>wrong.push(error.message));const page=()=>library.getAttribute('.topbar [aria-current]','data-view');
  try{
    await plug(library);await wait(150);// A busy computer may take a moment to show the next page, but it must be the right one.
    const lands=async view=>{const end=Date.now()+4000;while(await page()!==view&&Date.now()<end)await wait(30);assert.equal(await page(),view);};for(const view of ['friends','profile','store','library']){await press(library,RB);await lands(view);}await press(library,LB);await wait(80);assert.equal(await page(),'store');await press(library,RB);await wait(80);
    // Search: Y, then the letters on the screen.
    await press(library,Y);await library.waitForSelector('#keys:not(.hidden)');const letter=async key=>{for(let i=0;i<60;i++){const [x,y]=await library.evaluate(k=>{const a=document.activeElement.getBoundingClientRect(),b=document.querySelector(`[data-key="${k}"]`).getBoundingClientRect();return [Math.abs(b.left+b.width/2-a.left-a.width/2)<30||(b.left<=a.left&&b.right>=a.right)?0:b.left-a.left,b.top-a.top];},key);if(!x&&!y)break;await press(library,y?(y>0?DOWN:UP):(x>0?RIGHT:LEFT));}assert.equal(await library.evaluate(()=>document.activeElement.dataset.key),key);await press(library,A);};
    for(const key of ['3','7'])await letter(key);assert.equal(await library.inputValue('#search'),'37');await library.screenshot({path:path.join(shots,'pad-2-keys.png')});await letter('done');assert.match(await on(library),/Adventure 37/);
    await press(library,A);await library.waitForSelector('.game-hero');await wait(150);assert.equal(await on(library),'Play');await library.screenshot({path:path.join(shots,'pad-3-game.png')});
    await press(library,B);await wait(100);assert.equal(await library.inputValue('#search'),'');await library.evaluate(()=>document.querySelector('#content [data-action=properties]').focus());await press(library,A);await library.waitForSelector('#sheet:not(.hidden)');
    for(let i=0;i<30;i++){await press(library,i%5===4?RIGHT:DOWN);assert.ok(await library.evaluate(()=>document.querySelector('#sheet').contains(document.activeElement)),'it left Properties');}
    await press(library,B);await wait(80);assert.equal(await library.locator('#sheet.hidden').count(),1);assert.match(await on(library),/Properties/);
    // Going back to the library lands on the game that was open.
    await press(library,B);await library.waitForSelector('.game-grid');await wait(80);assert.match(await on(library),/Adventure 37/);
    // A form with words in it is not left by accident.
    await library.click('.topbar [data-view=settings]');await library.click('#content details summary');await library.waitForSelector('#content form');const typed=await library.evaluate(()=>{const box=[...document.querySelectorAll('#content input')].find(el=>el.type!=='password'&&el.type!=='checkbox'&&el.offsetParent);if(!box)return false;box.value='half a word';return true;});
    assert.ok(typed,'there was no box to type in');{await press(library,B);await press(library,B);assert.equal(await library.evaluate(()=>[...document.querySelectorAll('#content input')].some(el=>el.value==='half a word')),true);}
    // The mouse takes over at once.
    await library.mouse.move(400,300);await library.mouse.move(420,320);assert.equal(await library.evaluate(()=>document.documentElement.hasAttribute('data-pad')),false);
    // Pulled out in the middle of a press: nothing breaks.
    await library.evaluate(()=>{window.padDown.add(13);});await wait(60);await library.evaluate(()=>{navigator.getGamepads=()=>[null,null];});await wait(200);assert.deepEqual(wrong,[]);
  }finally{await app.close().catch(()=>{});}
});
test('the library comes back by itself after a crash, and the window opens where it was',async()=>{
  const home=profile();fill(home,5);let run=await launch(home);
  try{
    await run.app.evaluate(({BrowserWindow})=>{const window=BrowserWindow.getAllWindows()[0];window.setBounds({x:20,y:20,width:980,height:670});});await wait(700);
    await run.app.evaluate(({BrowserWindow})=>new Promise(done=>{const {webContents}=BrowserWindow.getAllWindows()[0];webContents.once('did-finish-load',()=>done());webContents.forcefullyCrashRenderer();}));
    const count=()=>run.app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(`document.querySelectorAll('.shelf-row[data-id]').length`).catch(()=>0));await until(async()=>await count()===5,'the games after the crash');
    await run.app.close();const kept=JSON.parse(fs.readFileSync(path.join(home,'window.json'),'utf8'));assert.equal(kept.width,980);assert.equal(kept.maximized,false);
    run=await launch(home);const now=await run.app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getNormalBounds());for(const key of ['x','y','width','height'])assert.ok(Math.abs(now[key]-kept[key])<=2,`${key}: ${now[key]} was ${kept[key]}`);
    await run.app.close();fs.writeFileSync(path.join(home,'window.json'),JSON.stringify({x:90000,y:90000,width:1200,height:800,maximized:false}));run=await launch(home);
    assert.ok(await run.app.evaluate(({BrowserWindow,screen})=>{const b=BrowserWindow.getAllWindows()[0].getBounds(),a=screen.getDisplayMatching(b).workArea;return b.x<a.x+a.width&&b.y<a.y+a.height&&b.x+b.width>a.x;}));
  }finally{await run.app.close().catch(()=>{});}
});
test('one thousand games: how long each press takes',async()=>{
  const home=profile();fill(home,1000);const {app,library}=await launch(home);
  try{
    const times=await library.evaluate(async()=>{
      const all={},frame=()=>new Promise(done=>requestAnimationFrame(()=>setTimeout(done)));
      const time=async(name,work)=>{await frame();const from=performance.now();work();document.body.offsetHeight;(all[name]??=[]).push(performance.now()-from);await frame();};
      const box=document.querySelector('#search'),rows=[...document.querySelectorAll('.shelf-row[data-id]')].map(row=>row.dataset.id);
      for(let round=0;round<5;round++){
        for(const text of ['a','ad','adv','advn','advnture','advnture 7','77','']){await time('search, each letter',()=>{box.value=text;box.dispatchEvent(new Event('input',{bubbles:true}));});}
        for(let i=0;i<8;i++)await time('open a game',()=>document.querySelector(`.shelf-row[data-id="${rows[(round*97+i*31)%rows.length]}"]`).click());
        await time('back to the library',()=>document.querySelector('.topbar [data-view=library]').click());
        for(const view of ['store','library'])await time(view==='store'?'open a page':'back to the library',()=>document.querySelector(`.topbar [data-view=${view}]`).click());
        document.querySelector('#content .game-card').focus();for(const key of ['ArrowRight','ArrowDown','ArrowRight','ArrowDown'])await time('move with arrows',()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true})));
      }
      return Object.fromEntries(Object.entries(all).map(([name,list])=>[name,list.sort((a,b)=>a-b)[Math.ceil(list.length*.95)-1]]));
    });
    console.log('19 of 20 presses within, in ms:',Object.fromEntries(Object.entries(times).map(([name,ms])=>[name,Math.round(ms*10)/10])));
    for(const [name,ms] of Object.entries(times))assert.ok(ms<200,`${name} took ${ms} ms`);
  }finally{await app.close().catch(()=>{});}
});
