'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launch,profile,until,wait,shots}=require('./kit.cjs'),{memoryCloud}=require('./memory-cloud.cjs');
const ME='12345678-1234-4123-8123-123456789abc';
/** Points the app's own requests at the stand-in cloud on this computer. */
async function open(home,port){
  const run=await launch(home);
  await run.app.evaluate(({safeStorage},port)=>{
    if(process.platform==='linux')safeStorage.setUsePlainTextEncryption(true);
    const real=globalThis.fetch;globalThis.fetch=(url,options)=>{const to=new URL(url);return real(`http://127.0.0.1:${port}/${to.host}${to.pathname}${to.search}`,options);};
  },port);
  return run;
}
const shot=(library,name)=>library.screenshot({path:path.join(shots,`${name}.png`)});
const games=library=>library.evaluate(()=>window.revive.listGames());
async function signIn(library){await library.click('[data-view=friends]');await library.fill('[name=email]','player@example.com');await library.fill('[name=password]','made-up-password');await library.click('#socialAuthForm [value=signin]');await library.waitForSelector('.chat');await until(async()=>(await library.evaluate(()=>window.revive.myCloud())).state==='ready','the cloud');}
const openGame=async(library,name)=>{await library.click('[data-view=library]');await library.click(`.game-card:has-text("${name}")`);await library.waitForSelector('#cloudCard');};
test('a free game goes to the cloud, leaves the PC, comes back and still knows its save',async()=>{
  const store=await memoryCloud(),site=await store.serve(ME),home=profile();let run=await open(home,site.port);
  try{
    let {library}=run;await library.evaluate(()=>window.revive.addFreeGame('libbet'));await wait(300);await openGame(library,'Libbet');await shot(library,'cloud-1-signed-out');assert.match(await library.textContent('#cloudCard'),/Sign in/);
    await signIn(library);await openGame(library,'Libbet');
    const [before]=await games(library),bytes=fs.readFileSync(before.exe);
    await library.click('[data-action=cloud-look]');await library.waitForSelector('.modal-card');assert.match(await library.textContent('.modal-card'),/Only you can see it/);await shot(library,'cloud-2-ask');await library.click('[data-action=cloud-go]');
    await library.waitForSelector('[data-action=cloud-free]');await shot(library,'cloud-3-uploaded');
    // Remove is refused while the game is in the cloud, so nothing disappears by surprise.
    await assert.rejects(library.evaluate(id=>window.revive.removeGame(id),before.id),/Remove it from your cloud first/);
    await library.click('[data-action=cloud-free]');await library.click('[data-action=confirm-modal]');await library.waitForSelector('[data-action=cloud-get]');assert.equal(fs.existsSync(before.exe),false);await shot(library,'cloud-4-away');
    await library.click('[data-view=library]');assert.match(await library.textContent('.game-card'),/In your cloud/);await shot(library,'cloud-5-library');
    await run.app.close();run=await open(home,site.port);library=run.library;await library.evaluate(()=>window.revive.refreshMyCloud());await openGame(library,'Libbet');
    await library.click('[data-action=cloud-get]');await library.waitForSelector('.game-hero [data-action=play]:not([disabled])');const [after]=await games(library);assert.ok(fs.readFileSync(after.exe).equals(bytes));assert.equal(after.id,before.id);
    const playing=run.app.waitForEvent('window');await library.click('.game-hero [data-action=play]');const game=await playing;await game.waitForSelector('#screen:not([hidden])');await wait(800);await game.keyboard.press('Escape');await game.click('#exit');
    await until(()=>[...store.box.keys()].some(key=>key.endsWith('/saves.json')),'the save to reach the cloud');
  }finally{await run.app.close().catch(()=>{});site.close();}
});
test('a big PC game pauses, survives a crash and goes on, and the buttons say what is happening',async()=>{
  const store=await memoryCloud(),site=await store.serve(ME),home=profile(),root=path.join(profile(),'Night Rally');fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'Rally.exe'),'made up');
  for(let n=0;n<6;n++)fs.writeFileSync(path.join(root,'data',`track${n}.pak`),Buffer.alloc(17*1024*1024,n+1));
  site.slow.ms=500;let run=await open(home,site.port);
  try{
    let {library}=run;await signIn(library);await library.evaluate(exe=>window.revive.importCandidate(exe),path.join(root,'Rally.exe'));await run.app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.send('library:changed'));await library.waitForSelector('.game-card',{state:'attached',timeout:3000}).catch(()=>{});await wait(300);await openGame(library,'Rally');
    await library.click('[data-action=cloud-look]');await library.click('[data-action=cloud-go]');await library.waitForFunction(()=>Number(document.querySelector('#cloudCard progress')?.value)>10);await shot(library,'cloud-6-moving');
    await library.click('#cloudCard [data-action=cloud-pause]');await library.waitForSelector('#cloudCard [data-action=cloud-go]');await shot(library,'cloud-7-paused');
    const pid=await run.app.evaluate(()=>process.pid),sent=new Set(store.box.keys());assert.ok(sent.size>0&&![...sent].some(k=>k.endsWith('game.json')));
    await library.click('#cloudCard [data-action=cloud-go]');await library.waitForSelector('#cloudCard progress');process.kill(pid,'SIGKILL');await until(()=>{try{process.kill(pid,0);return false;}catch{return true;}},'Revive to be gone');await wait(500);
    run=await open(home,site.port);library=run.library;const cloud=await library.evaluate(()=>window.revive.refreshMyCloud());assert.match(cloud.state,/^(ready|signed-out)$/,JSON.stringify(cloud));
    // Windows writes the key that protects the sign-in a few seconds after the very first start. Killed before that, Revive asks to sign in again.
    if(cloud.state==='signed-out')await signIn(library);store.log.length=0;site.slow.ms=0;await openGame(library,'Rally');await library.click('#cloudCard [data-action=cloud-look], #cloudCard [data-action=cloud-go]');if(await library.locator('.modal-card [data-action=cloud-go]').count())await library.click('.modal-card [data-action=cloud-go]');
    await library.waitForSelector('[data-action=cloud-free]',{timeout:40000});for(const line of store.log.filter(l=>l.startsWith('PUT')))assert.equal(sent.has(line.slice(4)),false,'a finished part was sent again');
    await library.click('[data-action=cloud-free]');await library.click('[data-action=confirm-modal]');await library.waitForSelector('[data-action=cloud-get]');assert.equal(fs.existsSync(root),false);
    await library.click('[data-action=cloud-get]');await library.waitForSelector('.game-hero [data-action=play]:not([disabled])',{timeout:40000});for(let n=0;n<6;n++)assert.ok(fs.readFileSync(path.join(root,'data',`track${n}.pak`)).equals(Buffer.alloc(17*1024*1024,n+1)));
  }finally{await run.app.close().catch(()=>{});site.close();}
});
