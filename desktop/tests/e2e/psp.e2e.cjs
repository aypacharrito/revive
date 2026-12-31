'use strict';
/** Plays a PSP game in the finished Windows app, with real key presses and pictures of the real screen.
 *  The game is our own (tests/psp-test): one color fills the screen, X goes to the next one, and it saves the color. */
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {launch,choose,profile,until,wait}=require('./kit.cjs');
const {running,look,press,front,windows,stop}=require('./screen.cjs');
const NAME='PPSSPPWindows64',GAME=path.join(__dirname,'..','psp-test','revive-test.iso');
/** The color most of the screen has (the rest is black bars on a square screen): red, green, blue or yellow in this game. */
const main=seen=>{const count={};for(const argb of seen){const [r,g,b]=[argb>>16&255,argb>>8&255,argb&255],name=r>150&&g>130&&b<110?'yellow':r>150&&g<90?'red':g>150&&b<110?'green':b>150&&r<90?'blue':'other';count[name]=(count[name]||0)+1;}const [name,times]=Object.entries(count).sort((a,b)=>b[1]-a[1])[0];return times/seen.length>.7?name:`mixed ${JSON.stringify(count)}`;};
test('a PSP game opens from the library, plays full screen, saves, and Esc comes back',{skip:process.platform!=='win32'&&'PPSSPP comes with the Windows app',timeout:240000},async()=>{
  const home=profile(),{app,library}=await launch(home);
  const start=async picture=>{await library.locator('[data-action=play]').first().click();await until(()=>running(NAME)===1,'the game to start',30000);let seen;await until(()=>{seen=main(look(picture));return seen!=='other'&&!seen.startsWith('mixed');},'a picture from the game',60000).catch(error=>{throw Error(`${error.message}: ${seen}\n${windows()}`);});return seen;};
  const leave=async()=>{press(0x1b,0x01);await until(()=>running(NAME)===0,'the game to close with Esc',30000);await library.waitForSelector('[data-action=play]:not([disabled])');};
  try{
    await choose(app,GAME);await library.locator('[data-action=import-exe]').first().click();await library.waitForSelector('.game-hero');
    assert.match(await library.textContent('.game-hero'),/PSP/);assert.doesNotMatch(await library.textContent('#content'),/ppsspp|emulator/i);
    assert.equal(await start('psp-1-open'),'red');await wait(1500);assert.equal(front(),NAME,'the game is not in front');
    press(0x58,0x2d);await wait(1200);const green=main(look('psp-2-next'));
    press(0x27,0x4d,1);await wait(1200);const blue=main(look('psp-3-right'));
    assert.deepEqual([green,blue],['green','blue'],'the keys did not reach the game');
    await leave();
    const [game]=JSON.parse(fs.readFileSync(path.join(home,'games.json'),'utf8')).games||JSON.parse(fs.readFileSync(path.join(home,'games.json'),'utf8'));
    assert.ok(game.lastPlayedAt);assert.equal(fs.readFileSync(path.join(game.saveDir,'REVIVETEST','color.bin'))[0],2,'the save is not in the game’s own folder');
    assert.equal(await start('psp-4-again-open'),'blue','the save did not come back');await leave();
    // Nothing of its own is left where a person would find it.
    assert.equal(fs.existsSync(path.join(process.env.USERPROFILE,'Documents','PPSSPP')),false);
  }finally{stop(NAME);await app.close().catch(()=>{});}
});
