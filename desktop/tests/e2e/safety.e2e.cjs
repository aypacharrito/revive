'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const http=require('node:http');const path=require('node:path');
const {launch,gameWindow,picture,choose,profile,until,wait,shots,DESKTOP}=require('./kit.cjs');
test('Add a game takes a game or a calm refusal, and every page still opens',async()=>{
  const home=profile(),{app,library}=await launch(home);
  try{
    const good=fs.readFileSync(path.join(DESKTOP,'free-games/tobu-tobu-girl/tobu.gb')),own=path.join(home,'My Own Game (USA).gb');fs.writeFileSync(own,good);
    const bad={'photo.gb':Buffer.from('89504e470d0a1a0a'.repeat(5000),'hex'),'half.gb':good.subarray(0,99999),'empty.gba':Buffer.alloc(0),'bad.zip':Buffer.from('PK\x03\x04'+'x'.repeat(4000)),'disc.iso':Buffer.alloc(4096)};
    await library.click('[data-view=library]');
    for(const [name,bytes] of Object.entries(bad)){
      const file=path.join(home,name);fs.writeFileSync(file,bytes);await choose(app,file);await library.locator('[data-action=import-exe]').first().click();
      const toast=library.locator('.toast-item.error').last();await toast.waitFor();const words=await toast.textContent();assert.match(words,/^[A-Z][^{}:]+\.$/,name);assert.doesNotMatch(words,/invoking|Error|ENOENT/);
      await library.evaluate(()=>document.querySelector('#toast-stack').replaceChildren());
    }
    assert.equal((await library.evaluate(()=>window.revive.listGames())).length,0);
    await choose(app,null);await library.locator('[data-action=import-exe]').first().click();await wait(200);assert.equal(await library.locator('.toast-item').count(),0);
    await choose(app,own);await library.locator('[data-action=import-exe]').first().click();await library.waitForSelector('.game-hero');assert.match(await library.textContent('.game-hero'),/Game Boy/);assert.doesNotMatch(await library.textContent('#content'),/emulator|core|builtin/i);
    const opening=gameWindow(app);await library.click('[data-action=play]');const game=await opening;await game.waitForSelector('#screen:not([hidden])');await wait(400);await game.evaluate(()=>window.play.exit()).catch(()=>{});await until(()=>app.windows().length===1,'close');
    assert.ok(fs.readFileSync(own).equals(good),'the person\'s own file was changed');
    fs.rmSync(own);await library.click('[data-view=library]');await wait(200);await library.evaluate(()=>window.revive.listGames().then(([g])=>window.revive.launchGame(g.id))).then(()=>assert.fail('a missing file opened'),error=>assert.match(error.message,/missing/i));
    for(const view of ['library','catalog','store','friends','profile','downloads','settings','consoles','multiplayer','diagnostics','saves']){if(['consoles','multiplayer','diagnostics','saves'].includes(view))await library.click('[data-view=settings]');await library.click(`[data-view=${view}]`);await wait(250);await library.screenshot({path:path.join(shots,`page-${view}.png`)});}
  }finally{await app.close();}
});
test('a game window cannot reach the internet, the PC or the library',async()=>{
  let hits=0;const server=http.createServer((_q,a)=>{hits++;a.setHeader('Access-Control-Allow-Origin','*');a.end('hi');}).listen(0,'127.0.0.1');await new Promise(d=>server.once('listening',d));const url=`http://127.0.0.1:${server.address().port}/`;
  const home=profile(),{app,library}=await launch(home);
  try{
    await library.evaluate(()=>window.revive.addFreeGame('libbet').then(g=>window.revive.launchGame(g.id)));const game=await gameWindow(app);
    const tried=await game.evaluate(async url=>{const get=u=>fetch(u,{mode:'no-cors'}).then(()=>'got it',()=>'blocked');new Image().src=url;try{new WebSocket(url.replace('http','ws'));}catch{}navigator.sendBeacon?.(url);window.open(url);
      return {web:await get(url),file:await get('file:///etc/passwd'),engine:await fetch('/engine/mgba.wasm').then(r=>r.ok),other:await fetch('/../package.json').then(r=>r.status),node:typeof require+typeof process,library:typeof window.revive,play:Object.keys(window.play).sort().join()};},url);
    await wait(500);assert.deepEqual([tried.web,tried.file,tried.engine,tried.other,tried.node,tried.library],['blocked','blocked',true,404,'undefinedundefined','undefined']);assert.equal(tried.play,'boot,exit,failed,flushed,fullscreen,onFlush,onScreen,ready,save,sound');
    // The wall around the window holds by itself too, without the page's own rules.
    assert.equal(await app.evaluate(({session},url)=>session.fromPartition('revive-player').fetch(url).then(()=>'got it',()=>'blocked'),url),'blocked');assert.equal(hits,0);
    // The same try from an ordinary window gets through, so the test above means something.
    assert.equal(await app.evaluate(({session},url)=>session.fromPartition('plain').fetch(url).then(r=>r.text()),url),'hi');assert.equal(hits,1);
    // A game window that asks the library's questions gets no answer.
    const asked=await app.evaluate(async({BrowserWindow,ipcMain})=>{const w=BrowserWindow.getAllWindows().find(x=>x.webContents.getURL().startsWith('revive-play:')),answer=ipcMain._invokeHandlers?.get('library:list');if(!answer)return 'no handler';try{await answer({sender:w.webContents});return 'answered';}catch(error){return error.message;}});assert.equal(asked,'Not allowed.');
    const boxed=await app.evaluate(({BrowserWindow})=>{const p=BrowserWindow.getAllWindows().find(x=>x.webContents.getURL().startsWith('revive-play:')).webContents.getLastWebPreferences();return [p.sandbox,p.contextIsolation,p.nodeIntegration];});assert.deepEqual(boxed,[true,true,false]);
  }finally{await app.close();server.close();}
});
test('people who played in RetroArch keep their save',async()=>{
  const home=profile(),games=path.join(home,'games');fs.mkdirSync(games);const file=path.join(games,'Old Friend.gb'),save=Buffer.alloc(8192,0x5a);fs.copyFileSync(path.join(DESKTOP,'free-games/tobu-tobu-girl/tobu.gb'),file);fs.writeFileSync(path.join(games,'Old Friend.srm'),save);
  fs.writeFileSync(path.join(home,'games.json'),JSON.stringify({version:1,games:[{id:'old-game-1',title:'Old Friend',kind:'emulated',platform:'gb',emulatorId:'retroarch',exe:file,root:games,saveDir:null,addedAt:'2026-10-01T00:00:00Z',minutes:12}]}));
  const {app,library}=await launch(home);
  try{await library.evaluate(()=>window.revive.launchGame('old-game-1'));const [g]=await library.evaluate(()=>window.revive.listGames());assert.ok(fs.existsSync(path.join(g.saveDir,'game.sav')));assert.ok(fs.readFileSync(path.join(games,'Old Friend.srm')).equals(save));assert.equal(g.minutes,12);await picture(app,'old-friend');}finally{await app.close();}
});
