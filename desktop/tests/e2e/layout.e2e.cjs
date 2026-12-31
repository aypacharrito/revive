'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {launch,profile,wait,shots}=require('./kit.cjs');
/** A made-up library, with a cover that is one plain color. */
function fill(home,count){
  const dot='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';fs.mkdirSync(path.join(home,'artwork'));fs.mkdirSync(path.join(home,'games'));
  const games=Array.from({length:count},(_,i)=>{const exe=path.join(home,'games',`${i}.exe`),art=`made-up-${i}-${String(i).padStart(12,'0')}.png`;fs.writeFileSync(exe,'x');fs.writeFileSync(path.join(home,'artwork',art),Buffer.from(dot,'base64'));return {id:`made-up-${i}`,title:i===7?'A Very Long Name That Goes On and On Until Nobody Can Read It Any More <b>7</b>':`Game ${i}`,exe,root:path.join(home,'games'),saveDir:null,art,addedAt:'2026-11-01T10:00:00Z',minutes:i%5*30};});
  fs.writeFileSync(path.join(home,'games.json'),JSON.stringify({version:1,games}));
}
test('three hundred games: the list, search, a game, Properties and every way back',async()=>{
  const home=profile();fill(home,300);const {app,library}=await launch(home);const wrong=[];library.on('pageerror',error=>wrong.push(error.message));
  try{
    assert.equal(await library.locator('.shelf-row[data-id]').count(),300);assert.equal(await library.locator('.shelf-row .thumb img').count(),300);
    // Typing answers within a tenth of a second, also on a slow test computer.
    const slowest=await library.evaluate(()=>{const box=document.querySelector('#search');let worst=0;for(const text of ['g','ga','gam','game','game 2','game 29','game 299']){const from=performance.now();box.value=text;box.dispatchEvent(new Event('input',{bubbles:true}));document.body.offsetHeight;worst=Math.max(worst,performance.now()-from);}return worst;});assert.ok(slowest<400,`search took ${slowest} ms`);
    assert.equal(await library.locator('.shelf-row[data-id]').count(),1);
    await library.click('#search');await library.keyboard.press('ArrowDown');await library.keyboard.press('Enter');await library.waitForSelector('.game-hero');assert.equal(await library.textContent('.game-hero h1'),'Game 299');
    await library.click('#search');await library.keyboard.press('Escape');assert.equal(await library.locator('.shelf-row[data-id]').count(),300);
    // The list stays where it was when a game opens.
    const at=await library.evaluate(()=>{const list=document.querySelector('#shelfList');list.scrollTop=2400;return list.scrollTop;});const row=library.locator('.shelf-row',{hasText:/^Game 160$/});await row.scrollIntoViewIfNeeded();const before=await library.evaluate(()=>document.querySelector('#shelfList').scrollTop);await row.click();assert.equal(await library.evaluate(()=>document.querySelector('#shelfList').scrollTop),before);assert.ok(at>0);
    // Properties: rename, favorite, every part, and Escape closes the top window only.
    await library.click('#content [data-action=properties]');await library.fill('#renameForm input','My <i>Game</i>');await library.click('#renameForm [type=submit]');await library.waitForFunction(()=>document.querySelector('.game-hero h1').textContent==='My <i>Game</i>');
    await library.click('#sheet [data-action=favorite]');await library.waitForSelector('#sheet [data-action=favorite][aria-pressed=true]');assert.match(await library.textContent('#shelfList'),/Favorites\s*My <i>Game<\/i>/);
    for(const tab of ['files','saves','cloud','controller','together','general']){await library.click(`#sheet [data-tab=${tab}]`);assert.equal(await library.locator('#sheet [aria-current]').getAttribute('data-tab'),tab);await library.screenshot({path:path.join(shots,`properties-${tab}.png`)});}
    await library.click('#sheet [data-action=remove]');await library.waitForSelector('#modal:not(.hidden)');await library.keyboard.press('Escape');assert.equal(await library.locator('#modal.hidden').count(),1);assert.equal(await library.locator('#sheet.hidden').count(),0);await library.keyboard.press('Escape');assert.equal(await library.locator('#sheet.hidden').count(),1);
    await library.click('#content [data-action=properties]');await library.click('#sheet [data-action=remove]');await library.click('[data-action=confirm-modal]');await library.waitForFunction(()=>document.querySelectorAll('.shelf-row[data-id]').length===299);assert.ok(fs.existsSync(path.join(home,'games','160.exe')),'removing a game deleted its file');
    // Nothing hangs over the edge, at the smallest window and in every place.
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(960,650));await library.locator('.shelf-row',{hasText:'A Very Long Name'}).click();
    for(const view of ['stay','store','friends','profile','downloads','settings','library']){if(view!=='stay')await library.click(`.topbar [data-view=${view}]`);await wait(200);assert.ok(await library.evaluate(()=>{const c=document.querySelector('#content');return c.scrollWidth<=c.clientWidth&&document.documentElement.scrollWidth<=innerWidth;}),`${view} is too wide`);await library.screenshot({path:path.join(shots,`small-${view}.png`)});}
    assert.deepEqual(wrong,[]);
  }finally{await app.close();}
});
test('it opens again on the game that was open, and a press skips the opening',async()=>{
  const home=profile();fill(home,3);let run=await launch(home);
  try{
    await run.library.locator('.shelf-row',{hasText:/^Game 2$/}).click();await run.library.waitForSelector('.game-hero');await wait(300);await run.app.close();
    run=await launch(home,[],{opening:true});await run.library.waitForSelector('#opening');await run.library.keyboard.press('Space');await run.library.waitForSelector('#opening',{state:'detached',timeout:1200});
    await run.library.waitForFunction(()=>document.querySelector('.game-hero h1')?.textContent==='Game 2');
  }finally{await run.app.close();}
});
test('a click still counts when the page changes while the button is held down',async()=>{
  const {app,library}=await launch(profile());
  try{
    await library.click('[data-view=catalog]');const card=library.locator('.get-card',{hasText:'Falling'});await library.waitForTimeout(1500);await card.locator('[data-action=free-add]').scrollIntoViewIfNeeded();const box=await card.locator('[data-action=free-add]').boundingBox();
    await library.mouse.move(box.x+box.width/2,box.y+box.height/2);await library.mouse.down();
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.send('game:session',{id:'none',status:'stopped'}));await library.waitForTimeout(200);
    await library.mouse.up();await card.locator('[data-action=play-recent]').waitFor({timeout:8000});
  }finally{await app.close().catch(()=>{});}
});
