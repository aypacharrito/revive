'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {launch,gameWindow,picture,choose,profile,until,wait}=require('./kit.cjs');const {nesGame}=require('../nes-game.cjs');
const running=library=>library.evaluate(()=>window.revive.appInfo()).then(info=>info.runningGames.length);
async function play({app,library},button){const opening=gameWindow(app);await button.click();const game=await opening;await game.waitForSelector('#screen:not([hidden])');await until(()=>running(library),'the game to be running');return game;}
const back=async(app,library)=>{await until(()=>app.windows().length===1,'the game to close');await until(async()=>!await running(library),'the game to stop');};
const tap=async(game,key)=>{await game.keyboard.press(key,{delay:90});await wait(350);};
// The middle of the screen: old televisions hid the edges, so games leave them empty.
const color=shot=>{const at=(120*256+128)*3;return `${shot[at]},${shot[at+1]},${shot[at+2]}`;};
test('an NES game saves by itself, and two controllers are two players',async()=>{
  const home=profile(),file=path.join(profile(),'My NES Game (USA).nes');fs.writeFileSync(file,nesGame());let run=await launch(home);
  try{
    await choose(run.app,file);await run.library.locator('[data-action=import-exe]').first().click();await run.library.waitForSelector('.game-hero');assert.match(await run.library.textContent('.game-hero'),/My NES Game/);
    let game=await play(run,run.library.locator('[data-action=play]').first());await wait(500);const start=color(await picture(run.app,'nes-1'));
    await tap(game,'KeyX');const red=color(await picture(run.app,'nes-2'));assert.notEqual(red,start,'the keyboard did nothing');
    await game.evaluate(()=>{window.down=[new Set(),new Set()];navigator.getGamepads=()=>window.down.map((held,index)=>({connected:true,index,axes:[0,0],buttons:Array.from({length:17},(_,at)=>({pressed:held.has(at),value:held.has(at)?1:0}))}));});await wait(300);
    const pad=async(who,at)=>{await game.evaluate(([w,v])=>window.down[w].add(v),[who,at]);await wait(110);await game.evaluate(([w,v])=>window.down[w].delete(v),[who,at]);await wait(350);};
    await pad(1,0);const green=color(await picture(run.app,'nes-3'));assert.ok(green!==red&&green!==start,'player two did nothing');await pad(0,0);assert.equal(color(await picture(run.app)),red);await pad(1,0);
    await tap(game,'Escape');await game.click('#restart');await wait(700);assert.equal(color(await picture(run.app)),green,'starting again lost the save');
    // Closing all of Revive keeps the newest color.
    await run.app.close();run=await launch(home);await run.library.locator('.shelf-row',{hasText:'My NES Game'}).first().click();game=await play(run,run.library.locator('[data-action=play]').first());await wait(500);assert.equal(color(await picture(run.app)),green);
    const [entry]=await run.library.evaluate(()=>window.revive.listGames());assert.equal(fs.readFileSync(path.join(entry.saveDir,'game.sav'))[0],0x2a);
    await game.keyboard.press('Escape');await game.click('#exit');await back(run.app,run.library);
  }finally{await run.app.close().catch(()=>{});}
});
test('the free NES game plays, and the menu stops it',async()=>{
  const run=await launch(profile()),{app,library}=run;
  try{
    await library.click('[data-view=catalog]');const card=library.locator('.get-card',{hasText:'Falling'});await card.locator('[data-action=free-add]').click();await card.locator('[data-action=play-recent]').waitFor();
    const game=await play(run,card.locator('[data-action=play-recent]'));await wait(900);const title=await picture(app,'nes-falling-1');assert.ok(new Set(title).size>4);
    await tap(game,'Enter');await wait(1500);const one=await picture(app,'nes-falling-2');assert.ok(!one.equals(title),'Start did nothing');await wait(600);assert.ok(!(await picture(app)).equals(one),'nothing moves');
    await tap(game,'Escape');await wait(200);const still=await picture(app);await wait(700);assert.ok((await picture(app)).equals(still),'the menu did not stop the game');
    await game.click('#exit');await back(app,library);
  }finally{await app.close().catch(()=>{});}
});
