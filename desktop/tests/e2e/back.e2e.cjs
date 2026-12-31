'use strict';
/** Go back 5 seconds, in both built-in engines, seen in the picture. */
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {launch,gameWindow,picture,choose,profile,until,wait,shots}=require('./kit.cjs');const {nesGame}=require('../nes-game.cjs');
const press=async(game,key)=>{await game.keyboard.press(key,{delay:90});await wait(380);};
const goBack=async game=>{await game.keyboard.press('Escape');await game.waitForSelector('#menu:not([hidden])');await game.screenshot({path:path.join(shots,'back-menu.png')});await game.click('#back');await wait(400);};
const cost=async game=>game.evaluate(()=>new Promise(done=>{let worst=0,last=performance.now(),frames=0;const tick=now=>{worst=Math.max(worst,now-last);last=now;if(++frames<180)requestAnimationFrame(tick);else done(Math.round(worst));};requestAnimationFrame(tick);}));
test('Game Boy: a bad move is undone, the game goes on, and the spot is kept',async()=>{
  const home=profile();const run=await launch(home),{app,library}=run;
  try{
    await library.click('[data-view=catalog]');const card=library.locator('.get-card',{has:library.locator('h2',{hasText:/^2048$/})});await card.locator('[data-action=free-add]').click();await card.locator('[data-action=play-recent]').waitFor();
    const opening=gameWindow(app);await card.locator('[data-action=play-recent]').click();let game=await opening;await game.waitForSelector('#screen:not([hidden])');await wait(700);
    await press(game,'Enter');await wait(500);for(const key of ['ArrowDown','ArrowRight','ArrowDown','ArrowLeft'])await press(game,key);await wait(6500);const good=await picture(app);
    for(const key of ['ArrowUp','ArrowRight','ArrowUp'])await press(game,key);await wait(400);const bad=await picture(app);assert.ok(!bad.equals(good),'the moves changed nothing');
    await goBack(game);assert.ok((await picture(app,'back-gb')).equals(good),'it did not go back');
    console.log('longest gap between two pictures, in ms:',await cost(game));
    await press(game,'ArrowUp');await wait(300);assert.ok(!(await picture(app)).equals(good),'the game stopped after going back');await wait(300);const last=await picture(app);
    await game.keyboard.press('Escape');await game.click('#exit');await until(()=>app.windows().length===1,'the game to close');
    const again=gameWindow(app);await card.locator('[data-action=play-recent]').click();game=await again;await game.waitForSelector('#screen:not([hidden])');await wait(800);assert.ok((await picture(app)).equals(last));
    // The first menu after opening has nothing to go back to, and the arrows step over it.
  }finally{await app.close().catch(()=>{});}
});
test('NES: going back works twice in a row, and starting again forgets it',async()=>{
  const home=profile(),file=path.join(profile(),'My NES Game (USA).nes');fs.writeFileSync(file,nesGame());const {app,library}=await launch(home);const middle=shot=>{const at=(120*256+128)*3;return shot.subarray(at,at+3).join();};
  try{
    await choose(app,file);await library.locator('[data-action=import-exe]').first().click();await library.waitForSelector('.game-hero');const opening=gameWindow(app);await library.locator('[data-action=play]').first().click();const game=await opening;await game.waitForSelector('#screen:not([hidden])');
    const start=middle(await picture(app));await wait(6500);await press(game,'KeyX');const red=middle(await picture(app));assert.notEqual(red,start);
    console.log('longest gap between two pictures, in ms:',await cost(game));await goBack(game);await goBack(game);assert.equal(middle(await picture(app)),start);await press(game,'KeyX');assert.equal(middle(await picture(app)),red);
    await game.keyboard.press('Escape');await game.click('#restart');await wait(100);await game.keyboard.press('Escape');await game.waitForSelector('#menu:not([hidden])');
    // One moment is kept each second, so there may already be one from after the restart. It must never be from before it.
    const none=await game.isDisabled('#back');await game.keyboard.press('ArrowDown');assert.equal(await game.evaluate(()=>document.activeElement.id),none?'restart':'back');
    if(none)await game.keyboard.press('Escape');else await game.click('#back');await wait(1300);await goBack(game);assert.equal(middle(await picture(app)),start,'it went back to before the restart');
  }finally{await app.close().catch(()=>{});}
});
