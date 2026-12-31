'use strict';
/** Plays a real GameCube disc in the finished Windows app, with real key presses and pictures of the real screen.
 *  The disc is the 240p Test Suite (GPL, free to share). REVIVE_DISC is its file. */
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {launch,choose,profile,until,wait}=require('./kit.cjs');
const {running,look,colors,changed,press,front,windows,stop}=require('./screen.cjs');
test('a GameCube game opens from the library, plays, and Esc comes back',{skip:process.platform!=='win32'&&'Dolphin comes with the Windows app',timeout:240000},async()=>{
  assert.ok(process.env.REVIVE_DISC&&fs.existsSync(process.env.REVIVE_DISC),'the test disc is missing');
  const home=profile(),{app,library}=await launch(home);
  try{
    await choose(app,process.env.REVIVE_DISC);await library.locator('[data-action=import-exe]').first().click();await library.waitForSelector('.game-hero');
    assert.match(await library.textContent('.game-hero'),/GameCube/);assert.doesNotMatch(await library.textContent('#content'),/dolphin|emulator/i);
    await library.locator('[data-action=play]').first().click();
    await until(()=>running('Dolphin')===1,'the game to start',30000);
    let seen;await until(()=>{seen=look('dolphin-1-open');return colors(seen)>8&&windows().includes('Dolphin');},'a picture from the game',90000).catch(error=>{throw Error(`${error.message}\n${windows()}`);});
    await wait(6000);const menu=look('dolphin-2-menu');console.log(windows());console.log(`In front: ${front()}`);assert.equal(front(),'Dolphin','the game is not in front');
    // G is Down on the D-pad, X is the A button. Both are tried before either is judged, so one run tells everything.
    press(0x47,0x22);await wait(1500);const down=look('dolphin-3-down');
    press(0x58,0x2d);await wait(2500);const inside=look('dolphin-4-inside');
    console.log(`Changed by Down ${changed(menu,down)}, by A ${changed(down,inside)}`);
    press(0x1b,0x01);await until(()=>running('Dolphin')===0,'the game to close with Esc',30000);await wait(1000);look('dolphin-5-back');
    await library.waitForSelector('[data-action=play]:not([disabled])');
    const [game]=JSON.parse(fs.readFileSync(path.join(home,'games.json'),'utf8')).games||JSON.parse(fs.readFileSync(path.join(home,'games.json'),'utf8'));
    assert.ok(changed(menu,down)>0,'Down on the D-pad did nothing');assert.ok(changed(down,inside)>0.02,'the A button did nothing');
    assert.ok(game.lastPlayedAt);assert.ok(fs.existsSync(game.saveDir));
  }finally{stop('Dolphin');await app.close().catch(()=>{});}
});
