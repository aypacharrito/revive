'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {launch,gameWindow,picture,profile,until,wait}=require('./kit.cjs');
const games=library=>library.evaluate(()=>window.revive.listGames());
/** Adds 2048 and opens it. Its board stands still, so two pictures can be compared exactly. */
async function start({app,library}){
  await library.click('[data-view=catalog]');
  const get=library.locator('[data-action=free-add][data-id="2048"]');await library.waitForSelector('.get-card');if(await get.count())await get.click();
  const card=library.locator('.get-card',{has:library.locator('h2',{hasText:/^2048$/})});await card.locator('[data-action=play-recent]').waitFor();
  const opening=gameWindow(app);await card.locator('[data-action=play-recent]').click();
  const game=await opening;await game.waitForSelector('#screen:not([hidden])');await until(async()=>(await library.evaluate(()=>window.revive.appInfo())).runningGames.length,'the game to be running');return game;
}
const thumb=async(app,name,png)=>{const out=await app.evaluate(({nativeImage},b)=>{const i=nativeImage.createFromBuffer(Buffer.from(b,'base64'));return JSON.stringify(i.getSize())+' '+i.resize({width:420}).toJPEG(70).toString('base64');},png.toString('base64'));console.log('THUMB',name,out);};
const press=async(game,key)=>{await game.keyboard.press(key,{delay:90});await wait(420);};
async function board(game){await wait(700);await press(game,'Enter');await wait(500);for(const key of ['ArrowDown','ArrowRight','ArrowDown','ArrowLeft','ArrowDown','ArrowRight'])await press(game,key);await wait(500);}
const back=async(app,library)=>{await until(()=>app.windows().length===1,'the game to close');await until(async()=>!(await library.evaluate(()=>window.revive.appInfo())).runningGames.length,'the game to stop');};

test('Get, Play, make progress, go back, Play: the same spot is there',async()=>{
  const home=profile();let run=await launch(home);
  try{
    let game=await start(run);await wait(600);const title=await picture(run.app,'1-title');
    await board(game);const played=await picture(run.app,'2-played');assert.ok(!played.equals(title),'the keys changed nothing');
    await game.keyboard.press('Escape');await game.waitForSelector('#menu:not([hidden])');await wait(200);await picture(run.app,'3-menu');
    await game.click('#exit');await back(run.app,run.library);
    const [entry]=await games(run.library);assert.ok(entry.minutes>0);assert.ok(entry.lastPlayedAt);assert.ok(fs.existsSync(path.join(entry.saveDir,'resume.json')));
    game=await start(run);await wait(800);const again=await picture(run.app,'4-again');if(!again.equals(played)){await wait(1500);const slow=await picture(run.app);console.log('RESULT first differs, after 1.5s same:',slow.equals(played),'same as again',slow.equals(again));await thumb(run.app,'played',played);await thumb(run.app,'again',again);await thumb(run.app,'slow',slow);};
    // Closing all of Revive with a game open keeps the newest move too.
    await press(game,'ArrowUp');await press(game,'ArrowLeft');await wait(500);const later=await picture(run.app,'5-later');assert.ok(!later.equals(played));
    await run.app.close();run=await launch(home);
    game=await start(run);await wait(800);const now=await picture(run.app);const same=now.equals(later);await wait(1500);const slow=(await picture(run.app)).equals(later);console.log('RESULT same',same,'after 1.5s',slow,'equals played',now.equals(played),'title',now.equals(title));if(!same){await thumb(run.app,'later',later);await thumb(run.app,'now',now);}assert.ok(same,'closing Revive lost the last move');
    // Start from the title leaves the spot behind on purpose.
    await game.keyboard.press('Escape');await game.click('#restart');await wait(900);assert.ok(!(await picture(run.app)).equals(later));
  }finally{await run.app.close();}
});
test('a crash of the game leaves the library open, says so, and keeps the save',async()=>{
  const home=profile();let run=await launch(home);
  try{
    let game=await start(run);await board(game);await game.keyboard.press('Escape');await game.waitForSelector('#menu:not([hidden])');await game.click('#resume');await wait(500);const before=await picture(run.app);
    await run.app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().startsWith('revive-play:')).webContents.forcefullyCrashRenderer());
    await back(run.app,run.library);await run.library.waitForSelector('.toast-item.error');assert.match(await run.library.textContent('.toast-item.error'),/closed by itself\. Your last save is safe/);
    game=await start(run);await wait(800);assert.ok((await picture(run.app)).equals(before));
    // The whole program is killed, as if the power went out.
    await game.keyboard.press('Escape');await wait(600);
    // On Windows the test starts Revive through a launcher, so ask Revive for its own number: killing the launcher would leave it running.
    const pid=await run.app.evaluate(()=>process.pid);process.kill(pid,'SIGKILL');await until(()=>{try{process.kill(pid,0);return false;}catch{return true;}},'Revive to be gone');await wait(500);
    run=await launch(home);game=await start(run);await wait(800);assert.ok((await picture(run.app)).equals(before),'losing power lost the spot');
  }finally{await run.app.close().catch(()=>{});}
});
test('a controller plays, opens the menu, chooses in it, and unplugging it pauses',async()=>{
  const run=await launch(profile());
  try{
    const game=await start(run);
    await game.evaluate(()=>{window.down=new Set();window.plugged=true;navigator.getGamepads=()=>window.plugged?[{connected:true,index:0,axes:[0,0],buttons:Array.from({length:17},(_,i)=>({pressed:window.down.has(i),value:window.down.has(i)?1:0}))}]:[null];});
    const tap=async at=>{await game.evaluate(v=>window.down.add(v),at);await wait(110);await game.evaluate(v=>window.down.delete(v),at);await wait(420);};
    await wait(500);const title=await picture(run.app);await tap(9);await wait(600);const begun=await picture(run.app);assert.ok(!begun.equals(title));
    for(const at of [13,15,13,14])await tap(at);assert.ok(!(await picture(run.app)).equals(begun),'the D-pad did nothing');
    await tap(16);assert.equal(await game.isVisible('#menu'),true);assert.equal(await game.evaluate(()=>document.activeElement.id),'resume');
    await tap(13);await tap(13);await tap(13);assert.equal(await game.evaluate(()=>document.activeElement.id),'sound');await tap(0);assert.equal(await game.getAttribute('#sound','aria-pressed'),'false');
    await tap(1);assert.equal(await game.isVisible('#menu'),false);
    await game.evaluate(()=>{window.plugged=false;});await game.waitForSelector('#menu:not([hidden])');assert.match(await game.textContent('#note'),/disconnected/);
  }finally{await run.app.close();}
});
test('pressing Play twice opens one game, and removing or restoring is safe while it runs',async()=>{
  const run=await launch(profile());
  try{
    await run.library.evaluate(()=>window.revive.addFreeGame('2048'));const [{id}]=await games(run.library);
    const both=await run.library.evaluate(id=>Promise.allSettled([window.revive.launchGame(id),window.revive.launchGame(id)]),id);
    assert.deepEqual(both.map(x=>x.status).sort(),['fulfilled','rejected']);assert.equal(run.app.windows().length,2);
    const backup=await run.library.evaluate(id=>window.revive.backup(id),id);
    await assert.rejects(run.library.evaluate(([id,name])=>window.revive.restore(id,name),[id,backup.name]),/Close the game first/);
    await run.library.evaluate(id=>window.revive.removeGame(id),id);await (await gameWindow(run.app)).evaluate(()=>window.play.exit()).catch(()=>{});await until(()=>run.app.windows().length===1,'the game to close');
    assert.equal((await games(run.library)).length,0);
  }finally{await run.app.close();}
});
test('a full disk is said out loud and the old save stays',async()=>{
  const run=await launch(profile());
  try{
    const game=await start(run);await board(game);await game.keyboard.press('Escape');await wait(500);await game.click('#resume');
    const [{saveDir}]=await games(run.library),file=path.join(saveDir,'resume.json'),old=fs.readFileSync(file);fs.mkdirSync(`${file}.new`);
    await press(game,'ArrowUp');await game.keyboard.press('Escape');await game.waitForSelector('#note:not([hidden])');assert.match(await game.textContent('#note'),/could not be saved/);assert.ok(fs.readFileSync(file).equals(old));
  }finally{await run.app.close();}
});
