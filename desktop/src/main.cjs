'use strict';
const { app, BrowserWindow, ipcMain, dialog, nativeTheme, safeStorage, screen, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { Worker } = require('node:worker_threads');
const crypto = require('node:crypto');
const { readLibrary, writeLibrary, importExecutable, candidateExecutables, inspectGame } = require('./core/library.cjs');
const { createSnapshot, listSnapshots, restoreSnapshot, unpackSaveDirectory } = require('./core/backups.cjs');
const { validateEndpoint, uploadLatest, downloadLatest } = require('./core/cloud.cjs');
const { profileFor } = require('./core/profiles.cjs');
const { importArtwork, artworkData } = require('./core/artwork.cjs');
const { createCoverService } = require('./core/covers.cjs');
const { validateDownload } = require('./core/verified-download.cjs');
const { createDownloadManager } = require('./core/download-jobs.cjs');
const { collectCode } = require('./core/source-review.cjs');
const { networkReadiness } = require('./core/network.cjs');
const { ENGINES, SYSTEMS, CONSOLE_ENDINGS, platformOf, importConsoleGame, buildLaunch, status: emulatorStatus } = require('./core/consoles.cjs');
const { shelf: freeShelf, addFreeGame } = require('./core/free-games.cjs');
const { createPlayerHost, registerScheme } = require('./player.cjs');
const { createMyCloud } = require('./core/my-cloud.cjs');
const { createGoogleDrive } = require('./core/google-drive.cjs');
const { createGoogleAccount, createExchange } = require('./core/google-account.cjs');
const { createCloudLibrary } = require('./core/cloud-library.cjs');
const { readGame } = require('./core/roms.cjs');
const OWN = { dolphin: require('./core/dolphin.cjs'), ppsspp: require('./core/ppsspp.cjs') };
const graphics = require('./core/graphics.cjs');
const { SMALLEST, fitPlace, readPlace, keepPlace, createCrashGuard, overall } = require('./core/window-place.cjs');
const { createUpdateService } = require('./update-service.cjs');
const social = require('./core/social.cjs');
const {DEFAULT_ORIGIN,currentOrigin,fetchPublicConfig}=require('./core/public-config.cjs');
const {catalogOrigin,supportLink,validateCatalogResponse}=require('./core/catalog.cjs');
// Honor Chromium's standard profile switch for isolated QA runs and separate libraries.
const profileDirectory = app.commandLine.getSwitchValue('user-data-dir');
if (profileDirectory) app.setPath('userData', path.resolve(profileDirectory));
registerScheme();
let win;
let updates;
let downloads;
let covers;
let player;
let mine;
let google = null, drive = null;
let leaving = false;
const gameSessions = new Set();
const runningGames = new Set();
let reviewPreview = null;
const stateEvent = (channel, payload) => { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); };
const resolveFiles = () => ({
  library: path.join(app.getPath('userData'), 'games.json'),
  settings: path.join(app.getPath('userData'), 'settings.json'),
  window: path.join(app.getPath('userData'), 'window.json'),
  backups: path.join(app.getPath('userData'), 'backups'),
  artwork: path.join(app.getPath('userData'), 'artwork'),
  downloadHistory: path.join(app.getPath('userData'), 'downloads.json'),
  saves: path.join(app.getPath('userData'), 'saves'),
  freeGames: path.join(app.getPath('userData'), 'free-games'),
  downloads: path.join(app.getPath('downloads'), 'REVIVE')
});
const listGames = () => readLibrary(resolveFiles().library);
function selectedGame(id) {
  const game = listGames().find(g => g.id === id);
  if (!game) throw new Error('This game is not in your library.');
  return game;
}
function setGame(id, update) {
  const games = listGames().map(g => g.id === id ? { ...g, ...update } : g);
  writeLibrary(resolveFiles().library, games);
  return games.find(g => g.id === id);
}
function writeSettings(next) {
  fs.mkdirSync(path.dirname(resolveFiles().settings), { recursive: true });
  fs.writeFileSync(resolveFiles().settings, JSON.stringify(next, null, 2), { mode: 0o600 });
}
/** Adds a PC game or a console game, whichever the file is. */
function addGame(file) {
  const platform = platformOf(file);
  if (!platform && !/\.exe$/i.test(file)) throw Error('Several consoles use this kind of file. Open Consoles and press Add game next to the right one.');
  const result = platform ? importConsoleGame(file, platform, listGames()) : importExecutable(file, listGames());
  if (!result.existed) { writeLibrary(resolveFiles().library, result.games); covers.run(); }
  return result.game;
}
function sessionStarted(id, token) {
  runningGames.add(id); gameSessions.add(token);
  setGame(id, { lastPlayedAt: new Date().toISOString() });
  stateEvent('game:session', { id, status: 'playing' });
}
function sessionEnded(id, token, started) {
  gameSessions.delete(token); runningGames.delete(id);
  stateEvent('game:session', { id, status: 'stopped' });
  const current = listGames().find(g => g.id === id);
  if (current) setGame(id, { minutes: (current.minutes || 0) + Math.round((Date.now() - started) / 6000) / 10 });
  stateEvent('library:changed');
  mine?.played(id);
}
function requireSecretSafe() {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('OS credential encryption is not available. Cloud passwords and tokens cannot be saved safely on this machine.');
}
function encryptedSave(value) {
  requireSecretSafe();
  return safeStorage.encryptString(value).toString('base64');
}
function encryptedLoad(value) {
  if (!value) return '';
  requireSecretSafe();
  return safeStorage.decryptString(Buffer.from(value, 'base64'));
}
function settings() {
  try { return JSON.parse(fs.readFileSync(resolveFiles().settings, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
}
function settingsPublic() {
  const s = settings();
  return { cloudUrl: s.cloudUrl || '', cloudUser: s.cloudUser || '', cloudReady: !!s.cloudSecret, driveEmail: s.drive?.email || '', aiUrl: currentOrigin(s.aiUrl) || '', aiReady: !!s.aiSecret, socialUrl: s.socialUrl || '', socialKeyReady: !!s.socialAnonKey, catalogUrl:currentOrigin(s.catalogUrl)||DEFAULT_ORIGIN, supportUrl:s.supportUrl||'', networkAuto:true };
}
function storeSettings(partial) {
  const old = settings();
  const next = { ...old };
  if ('catalogUrl' in partial)next.catalogUrl=catalogOrigin(partial.catalogUrl);
  if ('supportUrl' in partial)next.supportUrl=supportLink(partial.supportUrl);
  if ('cloudUrl' in partial) { if (partial.cloudUrl) validateEndpoint(partial.cloudUrl); next.cloudUrl = (partial.cloudUrl || '').trim(); }
  if ('cloudUser' in partial) next.cloudUser = (partial.cloudUser || '').trim();
  if ('cloudPassword' in partial && partial.cloudPassword) next.cloudSecret = encryptedSave(partial.cloudPassword);
  if ('aiUrl' in partial) { if (partial.aiUrl) validateEndpoint(partial.aiUrl); next.aiUrl = (partial.aiUrl || '').replace(/\/$/, ''); }
  if ('aiToken' in partial && partial.aiToken) next.aiSecret = encryptedSave(partial.aiToken);
  if ('socialUrl' in partial || 'socialAnonKey' in partial) {
    const url = (partial.socialUrl || next.socialUrl || '').trim();
    const key = (partial.socialAnonKey || next.socialAnonKey || '').trim();
    if (url || key) { const valid = social.validateSocialConfig({url,anonKey:key}); next.socialUrl=valid.url; next.socialAnonKey=valid.anonKey; }
  }
  fs.mkdirSync(path.dirname(resolveFiles().settings), { recursive: true });
  fs.writeFileSync(resolveFiles().settings, JSON.stringify(next, null, 2), { mode: 0o600 });
  return settingsPublic();
}
function cloudSettings() {
  const s = settings();
  if (!s.cloudUrl || !s.cloudUser || !s.cloudSecret) throw new Error('Configure WebDAV folder URL, username and password in Settings first.');
  return { url: s.cloudUrl, user: s.cloudUser, password: encryptedLoad(s.cloudSecret) };
}
let publicConfigCache=null;
async function publicConfig() {
 if(!publicConfigCache || Date.now()-publicConfigCache.at>300000)publicConfigCache={value:await fetchPublicConfig(),at:Date.now()};
 return publicConfigCache.value;
}
async function socialConfig() {
 const s=settings();
 // Advanced users may explicitly use a different public Supabase project.
 if(s.socialUrl && s.socialAnonKey)return social.validateSocialConfig({url:s.socialUrl,anonKey:s.socialAnonKey});
 const config=await publicConfig();
 return social.validateSocialConfig({url:config.socialUrl,anonKey:config.socialAnonKey});
}
function currentSocialSession() {
 const s=settings();
 if(!s.socialSession) throw Error('Sign in from Friends & Chat first.');
 return JSON.parse(encryptedLoad(s.socialSession));
}
function saveSocialSession(session) {
 const next=settings();next.socialSession=encryptedSave(JSON.stringify(session));
 fs.mkdirSync(path.dirname(resolveFiles().settings),{recursive:true});fs.writeFileSync(resolveFiles().settings,JSON.stringify(next,null,2),{mode:0o600});
}
async function socialAuth() {
 const c=await socialConfig();let session=currentSocialSession();
 if(Date.now() > session.expiresAt-60000) {
  const next=await social.refreshToken(c,session.refresh_token);
  session={access_token:next.access_token,refresh_token:next.refresh_token,user:next.user,expiresAt:Date.now()+next.expires_in*1000};
  saveSocialSession(session);
 }
 return {config:c,session};
}
function inspectAsync(game) {
  if (game.kind === 'emulated') {
    const found=fs.existsSync(game.exe);
    return Promise.resolve({title:game.title,exe:path.basename(game.exe),root:game.root,saveDir:game.saveDir,fileCount:found?1:0,observedBytes:found?fs.statSync(game.exe).size:0,extensions:{[path.extname(game.exe).toLowerCase()]:found?1:0},warnings:[...(!found?['Game image file missing.']:[]),...(!game.saveDir?['Save directory not selected.']:[])],notableFiles:[],exeSha256:null,notes:'Console image metadata only; REVIVE did not execute, decrypt or modify it. Large console files are not automatically hashed.'});
  }
  return new Promise((resolve,reject)=>{
    const worker=new Worker(path.join(__dirname,'workers/inspect.cjs'),{workerData:game});
    const timeout=setTimeout(()=>{worker.terminate();reject(Error('Game scan exceeded the 90-second time limit.'));},90000);
    worker.once('message',data=>{clearTimeout(timeout);data.ok?resolve(data.report):reject(Error(data.error));});
    worker.once('error',error=>{clearTimeout(timeout);reject(error);});
    worker.once('exit',code=>{if(code!==0){clearTimeout(timeout);reject(Error(`Game scan worker exited (${code}).`));}});
  });
}
/** Folders that hold many things. A game found loose in one is never taken whole. */
const sharedFolders = () => [...['home', 'desktop', 'documents', 'downloads', 'appData', 'userData', 'temp'].map(name => app.getPath(name)), ...['ProgramFiles', 'ProgramFiles(x86)', 'ProgramData', 'SystemRoot', 'PUBLIC', 'LOCALAPPDATA'].map(name => process.env[name])].filter(Boolean);
/** Where this account's updates are, once the site has said that it may have them. */
async function signedInFeed() {
  const { session } = await socialAuth(), url = `${catalogOrigin(settings().catalogUrl || DEFAULT_ORIGIN)}/api/release/`;
  const answer = await fetch(`${url}latest.yml`, { headers: { Authorization: `Bearer ${session.access_token}` }, redirect: 'manual', signal: AbortSignal.timeout(9000) });
  return answer.status === 302 ? { url, token: session.access_token } : null;
}
/** The emulators that came with REVIVE. A copy built without one asks for an installed one instead. */
const ownProgram = id => OWN[id]?.programIn(app.isPackaged ? process.resourcesPath : path.join(__dirname, '..')) || null;
/** The built-in emulator that plays this game, or nothing. */
const ownFor = game => { const id = game.kind === 'emulated' && SYSTEMS[game.platform]?.engine, exe = id && ownProgram(id); return exe ? { ...OWN[id], exe } : null; };
/** What this PC can show, read again each time: the card and the screen may not be the same as yesterday. */
const lookAtPc = () => { const { size, scaleFactor } = screen.getPrimaryDisplay(); return graphics.look({ gpuInfo: () => app.getGPUInfo('basic'), height: Math.round(size.height * scaleFactor) }); };
const discSaves = () => path.join(app.getPath('userData'), 'saves');
/** The connected Google account. Its key is encrypted on this PC; the address and the id are not secret. */
const keepDrive = account => { const next = settings(); if (account) next.drive = { id: account.id, email: account.email, secret: encryptedSave(account.refresh) }; else delete next.drive; fs.mkdirSync(path.dirname(resolveFiles().settings), { recursive: true }); fs.writeFileSync(resolveFiles().settings, JSON.stringify(next, null, 2), { mode: 0o600 }); };
const readDrive = () => { const { drive } = settings(); if (!drive?.id) return null; let refresh = ''; try { refresh = encryptedLoad(drive.secret); } catch { /* another Windows account or PC cannot open it: connect again */ } return { id: drive.id, email: drive.email, refresh }; };
const driveAccount = () => settings().drive?.id || null;
function startCloud() {
  google = createGoogleAccount({ clientId: async () => (await publicConfig()).googleClientId, exchange: createExchange({ origin: DEFAULT_ORIGIN }), load: readDrive, save: keepDrive, openBrowser: url => shell.openExternal(url) });
  drive = createGoogleDrive({ token: fresh => google.token(fresh) });
  const shared = sharedFolders();
  mine = createCloudLibrary({
    cloud: createMyCloud({ ...drive, shared }),
    account: driveAccount, games: listGames, write: list => writeLibrary(resolveFiles().library, list), shared,
    gamesFolder: path.join(app.getPath('home'), 'Revive Games'), backups: resolveFiles().backups, running: id => runningGames.has(id),
    // A built-in game always keeps its save in the same place, even before it was ever opened on this PC.
    saveDirOf: game => { const own = ownFor(game); if (own) { try { return own.savesOf(discSaves(), game); } catch { return game.saveDir; } } if (SYSTEMS[game.platform]?.engine !== 'builtin') return game.saveDir; try { return player.saveFolder(readGame(game.exe).print); } catch { return game.saveDir; } },
    emit: state => stateEvent('mine:changed', state), changed: () => { stateEvent('library:changed'); covers?.run(); }
  });
}
/** A running game would write its own save over the restored one. */
const closedFirst = id => { if (runningGames.has(id)) throw Error('Close the game first.'); };
function register() {
  // Only the library window may ask for these. A game window has its own short list in player.cjs.
  const handle = (channel, answer) => ipcMain.handle(channel, (event, ...values) => { if (!win || event.sender !== win.webContents) throw Error('Not allowed.'); return answer(event, ...values); });
  handle('mine:status', () => mine.status());
  handle('drive:connect', async () => {
    requireSecretSafe();
    if (mine.status().jobs.length) throw Error('A game is still moving. Wait or pause it first.');
    try { await google.connect(); } catch (error) { if (error.stopped) return null; throw error; }
    drive.forget();
    if (win?.isMinimized()) win.restore(); win?.focus();
    return mine.refresh();
  });
  handle('drive:cancel', () => google.cancel());
  handle('drive:disconnect', () => {
    if (mine.status().jobs.length) throw Error('A game is still moving. Wait or pause it first.');
    google.disconnect(); drive.forget(); return mine.refresh();
  });
  handle('mine:refresh', () => mine.refresh());
  handle('mine:look', (_e, id) => mine.look(id));
  handle('mine:folder', async (_e, id) => {
    const game = selectedGame(id), choice = await dialog.showOpenDialog(win, { title: 'Choose the game’s whole folder', defaultPath: game.root, properties: ['openDirectory'] });
    return choice.canceled ? null : mine.chooseFolder(id, choice.filePaths[0]);
  });
  handle('mine:upload', (_e, id) => { mine.start('upload', id); return mine.status(); });
  handle('mine:get', (_e, id) => { mine.start('download', id); return mine.status(); });
  handle('mine:pause', (_e, id) => mine.pause(id));
  handle('mine:free', (_e, id) => mine.free(id));
  handle('mine:remove', (_e, id) => mine.remove(id));
  handle('app:info', () => ({ version: app.getVersion(), runningGames: [...runningGames] }));
  handle('download:list', () => downloads.list());
  handle('download:pause', (_e, id) => downloads.pause(id));
  handle('download:retry', (_e, id) => downloads.retry(id));
  handle('download:clearFinished', () => downloads.clearFinished());
  handle('download:reveal', (_e, id) => shell.showItemInFolder(downloads.reveal(id)));
  handle('updates:status', () => updates.status());
  handle('updates:check', () => updates.check());
  handle('updates:install', () => updates.installNow());
  handle('cloud:connectionStatus',async()=>{
    const st=settings(),origin=catalogOrigin(st.catalogUrl||DEFAULT_ORIGIN);
    if(!origin)return {configured:false,services:{}};
    try {const response=await fetch(`${origin}/api/health`,{signal:AbortSignal.timeout(9000),redirect:'error'});
      if(!response.ok)throw Error(`HTTP ${response.status}`);
      const data=await response.json();return {configured:true,...data};
    }catch(error){return {configured:true,error:'Cloud endpoint unreachable: '+error.message,services:{}};}
  });
  handle('social:presence',async(_event,friendIds)=>{
    const st=settings(),origin=catalogOrigin(st.catalogUrl||DEFAULT_ORIGIN);
    if(!origin)return {configured:false,online:{}};
    const {session}=await socialAuth();
    const headers={Authorization:`Bearer ${session.access_token}`};
    const ping=await fetch(`${origin}/api/presence`,{method:'POST',headers,signal:AbortSignal.timeout(9000),redirect:'error'});
    if(!ping.ok)throw Error('Online status is unavailable right now.');
    const clean=Array.isArray(friendIds)?friendIds.filter(x=>/^[a-f0-9-]{36}$/i.test(x)).slice(0,30):[];
    if(!clean.length)return {configured:true,online:{}};
    const query=new URLSearchParams({users:clean.join(',')});
    const result=await fetch(`${origin}/api/presence?${query}`,{headers,signal:AbortSignal.timeout(9000),redirect:'error'});
    if(!result.ok)throw Error('Friend online-status check failed.');
    const data=await result.json();return {configured:true,online:data.online||{}};
  });
  handle('social:signup',async(_e,email,password)=>social.signUp(await socialConfig(),email,password).then(x=>({needsVerification:!x?.access_token})));
  handle('social:signin',async(_e,email,password)=>{
    const r=await social.signIn(await socialConfig(),email,password);
    if(!r?.access_token || !r?.user?.id)throw Error('Sign in did not return a valid account. Verify your email.');
    saveSocialSession({access_token:r.access_token,refresh_token:r.refresh_token,user:r.user,expiresAt:Date.now()+r.expires_in*1000});
    void updates.check();
    return {id:r.user.id,email:r.user.email};
  });
  handle('social:signout',()=>{
    const s=settings();delete s.socialSession;
    fs.writeFileSync(resolveFiles().settings,JSON.stringify(s,null,2),{mode:0o600});return true;
  });
  handle('social:status',async()=>{
    const s=settings();try{await socialConfig();}catch(err){return {configured:false,signedIn:false,error:err.message};}
    if(!s.socialSession)return {configured:true,signedIn:false};
    try {const {config,session}=await socialAuth();const data=await social.snapshot(config,session.access_token,session.user.id);return {...data,configured:true,signedIn:true,id:session.user.id,email:session.user.email};}
    catch(err){return {configured:true,signedIn:false,error:err.message};}
  });
  handle('social:profile',async(_e,handle,display)=>{
    const {config,session}=await socialAuth();return social.updateProfile(config,session.access_token,session.user.id,handle,display);
  });
  handle('social:invite',async(_e,handle)=>{const {config,session}=await socialAuth();return social.invite(config,session.access_token,handle);});
  handle('social:respond',async(_e,id,accept)=>{const {config,session}=await socialAuth();return social.respond(config,session.access_token,id,accept);});
  handle('social:messages',async(_e,friendId)=>{const {config,session}=await socialAuth();return social.messages(config,session.access_token,session.user.id,friendId);});
  handle('social:send',async(_e,friendId,body)=>{const {config,session}=await socialAuth();return social.send(config,session.access_token,session.user.id,friendId,body);});
  handle('library:list', () => listGames().map(game => ({ ...game, available: fs.existsSync(game.exe), platformLabel: SYSTEMS[game.platform]?.label || null, builtin: SYSTEMS[game.platform]?.engine === 'builtin', bundled: !!ownFor(game) })));
  handle('free:list', () => freeShelf(listGames()));
  handle('free:add', (_e, id) => {
    const result = addFreeGame(id, resolveFiles().freeGames, listGames());
    if (!result.existed) { writeLibrary(resolveFiles().library, result.games); covers.run(); }
    return result.game;
  });
  handle('emulation:status',()=>({engines:emulatorStatus(settings(),undefined,Object.keys(OWN).filter(ownProgram)),systems:SYSTEMS}));
  handle('emulation:gpu', async () => { const pc = await lookAtPc(); return { name: graphics.nameOf(pc.card), power: pc.power }; });
  handle('emulation:chooseEngine',async(_e,id)=>{
    if(!Object.hasOwn(ENGINES,id))throw Error('Invalid emulator engine.');
    const chosen=await dialog.showOpenDialog(win,{title:`Select your installed ${ENGINES[id].label} executable`,properties:['openFile'],filters:[{name:'Windows application',extensions:['exe']}]});
    if(chosen.canceled)return null;
    const exe=fs.realpathSync(chosen.filePaths[0]);if(path.extname(exe).toLowerCase()!=='.exe'||!fs.statSync(exe).isFile())throw Error('Select a Windows .exe emulator application.');
    const next=settings();next.emulatorPaths={...(next.emulatorPaths||{}),[id]:exe};
    fs.mkdirSync(path.dirname(resolveFiles().settings),{recursive:true});fs.writeFileSync(resolveFiles().settings,JSON.stringify(next,null,2),{mode:0o600});
    return {id,path:exe};
  });
  handle('emulation:chooseCore',async(_e,system)=>{
    if(!Object.hasOwn(SYSTEMS,system)||SYSTEMS[system].engine!=='retroarch')throw Error('A RetroArch platform is required.');
    const chosen=await dialog.showOpenDialog(win,{title:`Choose installed Libretro core for ${SYSTEMS[system].label}`,properties:['openFile'],filters:[{name:'Windows Libretro core',extensions:['dll']}]});
    if(chosen.canceled)return null;
    const core=fs.realpathSync(chosen.filePaths[0]);if(path.extname(core).toLowerCase()!=='.dll'||!fs.statSync(core).isFile())throw Error('Select a .dll RetroArch core.');
    const next=settings();next.retroCores={...(next.retroCores||{}),[system]:core};fs.mkdirSync(path.dirname(resolveFiles().settings),{recursive:true});fs.writeFileSync(resolveFiles().settings,JSON.stringify(next,null,2),{mode:0o600});
    return {system,path:core};
  });
  handle('emulation:import',async(_e,platform)=>{
    if(!Object.hasOwn(SYSTEMS,platform))throw Error('Unsupported console.');
    const system=SYSTEMS[platform];
    const chosen=await dialog.showOpenDialog(win,{title:`Import your own ${system.label} game file`,properties:['openFile'],filters:[{name:`${system.label} content`,extensions:system.engine==='builtin'?['gb','gbc','gba','nes','zip']:system.ext}]});
    if(chosen.canceled)return null;
    const result=importConsoleGame(chosen.filePaths[0],platform,listGames());
    if(!result.existed){writeLibrary(resolveFiles().library,result.games);covers.run();}
    return result.game;
  });
  handle('multiplayer:networkCheck',()=>networkReadiness());
  handle('library:profile', (_e, id) => { const g=selectedGame(id);return profileFor(g.compatibilityId||g.title); });
  handle('library:favorite', (_e, id) => { const g=selectedGame(id); return setGame(id,{favorite:!g.favorite}); });
  handle('library:artwork', async (_e,id) => {
    selectedGame(id);
    const selection=await dialog.showOpenDialog(win,{title:'Choose custom game artwork',properties:['openFile'],filters:[{name:'Image',extensions:['png','jpg','jpeg','webp']}]});
    if(selection.canceled)return null;
    const art=importArtwork(selection.filePaths[0],id,resolveFiles().artwork);
    return setGame(id,{art});
  });
  handle('library:artworkData',(_e,id) => { const g=selectedGame(id);return g.art?artworkData(g.art,resolveFiles().artwork):null; });
  handle('catalog:list',async()=>{
    const origin=catalogOrigin(settings().catalogUrl||DEFAULT_ORIGIN);
    if(!origin)throw Error('REVIVE cloud library is not reachable yet.');
    const response=await fetch(`${origin}/api/catalog`,{signal:AbortSignal.timeout(15000),redirect:'error'});
    const body=await response.json();if(!response.ok)throw Error(body.error||`Catalog HTTP ${response.status}`);
    return validateCatalogResponse(body);
  });
  handle('catalog:download', (_event, id) => downloads.startCatalog(id));
  handle('support:open',async()=>{
    const url=supportLink(settings().supportUrl);if(!url)throw Error('Configure your Stripe Payment Link in Settings.');
    await shell.openExternal(url);return true;
  });
  handle('download:start', (_e, parameters) => downloads.start(parameters));
  handle('download:cancel', (_e, id) => downloads.cancel(id));
  handle('download:folder',()=>{fs.mkdirSync(resolveFiles().downloads,{recursive:true});return shell.openPath(resolveFiles().downloads);});
  handle('source:select', async()=>{
    const choice=await dialog.showOpenDialog(win,{title:'Choose REVIVE source directory (only text files will be previewed)',properties:['openDirectory']});
    if(choice.canceled)return null;
    reviewPreview=collectCode(choice.filePaths[0]);
    return {files:reviewPreview.files.map(f=>({path:f.path,chars:f.content.length})),totalChars:reviewPreview.totalChars,warning:reviewPreview.warning};
  });
  handle('source:review', async()=>{
    if(!reviewPreview?.files?.length)throw Error('Choose a source folder to review first.');
    const s=settings();if(!s.aiUrl||!s.aiSecret)throw Error('Add your REVIVE server address and owner token in Settings first.');
    const response=await fetch(`${currentOrigin(s.aiUrl)}/api/code-review`,{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${encryptedLoad(s.aiSecret)}`},body:JSON.stringify({files:reviewPreview.files}),signal:AbortSignal.timeout(60000),redirect:'error'});
    const data=await response.json();if(!response.ok)throw Error(data.error||`AI HTTP ${response.status}`);
    return data.review;
  });
  handle('library:chooseExe', async () => {
    const choice = await dialog.showOpenDialog(win, { title: 'Choose a game', properties: ['openFile'], filters: [{ name: 'Games', extensions: ['exe', ...CONSOLE_ENDINGS] }] });
    return choice.canceled ? null : addGame(choice.filePaths[0]);
  });
  handle('library:scanFolder', async () => {
    const choice = await dialog.showOpenDialog(win, { title: 'Scan your installed game folder', properties: ['openDirectory'] });
    if (choice.canceled) return [];
    return candidateExecutables(choice.filePaths[0], 3, CONSOLE_ENDINGS.filter(ext => ext !== 'zip')).filter(file => /\.exe$/i.test(file) || platformOf(file)).map(exe => ({ exe, name: path.basename(exe) }));
  });
  handle('library:addCandidate', (_e, file) => addGame(file));
  handle('library:remove', (_e, id) => {
    if (selectedGame(id).cloud?.account && selectedGame(id).cloud.account === driveAccount()) throw Error('This game is in your cloud. Remove it from your cloud first.');
    writeLibrary(resolveFiles().library, listGames().filter(g => g.id !== id));
    return true; // removes launcher entry only, never game files
  });
  handle('library:rename', (_e, id, title) => {
    if (typeof title !== 'string' || !title.trim() || title.length > 100) throw new Error('Enter a game name (1–100 characters).');
    selectedGame(id);
    const renamed = setGame(id, { title: title.trim() });
    covers.run();
    return renamed;
  });
  handle('library:inspect', (_e, id) => inspectAsync(selectedGame(id)));
  handle('library:reveal', (_e, id) => shell.showItemInFolder(selectedGame(id).exe));
  handle('library:play', async (_e, id) => {
    const game = selectedGame(id);
    if (runningGames.has(id)) throw Error('This game is already running.');
    if (game.away) throw Error('This game is in your cloud. Get it back first.');
    if (mine.busy(id)) throw Error('This game is still moving. Wait or pause it first.');
    if (!fs.existsSync(game.exe)) throw new Error('Game file missing. Please import again.');
    const own = ownFor(game);
    let launch = own ? null : game.kind === 'emulated' ? buildLaunch(game, settings()) : { command: game.exe, args: [], cwd: path.dirname(game.exe) };
    runningGames.add(id);
    stateEvent('game:session', { id, status: 'starting' });
    const notStarted = error => { runningGames.delete(id); stateEvent('game:session', { id, status: 'failed' }); throw error; };
    if (launch?.builtin) return player.play(game).catch(notStarted);
    try {
      const pc = await lookAtPc();
      if (own) { launch = own.launchWith(own.exe, own.prepare(discSaves(), game, pc), game, pc); setGame(id, { saveDir: own.savesOf(discSaves(), game) }); }
      if (pc.several) await graphics.useStrongCard(launch.command);
    } catch (error) { notStarted(error); }
    const started = Date.now();
    const child = spawn(launch.command, launch.args, { cwd: launch.cwd, shell: false, windowsHide: false, stdio: 'ignore' });
    await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); }).catch(notStarted);
    child.once('exit', () => { sessionEnded(id, child.pid, started); if (launch.own && win && !win.isDestroyed()) win.focus(); });
    sessionStarted(id, child.pid);
    return true;
  });
  handle('save:chooseDirectory', async (_e, id) => {
    if (SYSTEMS[selectedGame(id).platform]?.engine === 'builtin' || ownFor(selectedGame(id))) throw Error('This game saves by itself.');
    const choice = await dialog.showOpenDialog(win, { title: 'Select this game’s save data directory', properties: ['openDirectory'] });
    if (choice.canceled) return null;
    return setGame(id, { saveDir: fs.realpathSync(choice.filePaths[0]) });
  });
  handle('save:list', (_e, id) => listSnapshots(selectedGame(id), resolveFiles().backups));
  handle('save:backup', (_e, id) => createSnapshot(selectedGame(id), resolveFiles().backups));
  handle('save:restore', (_e, id, name) => { closedFirst(id); return restoreSnapshot(selectedGame(id), resolveFiles().backups, name); });
  handle('cloud:upload', async (_e, id) => {
    const game = selectedGame(id);
    const snapshot = createSnapshot(game, resolveFiles().backups);
    return uploadLatest(cloudSettings(), id, snapshot.file);
  });
  handle('cloud:restore', async (_e, id) => {
    closedFirst(id);
    const game = selectedGame(id);
    if (!game.saveDir || !fs.existsSync(game.saveDir)) throw new Error('Set an existing save directory before restoring.');
    const buf = await downloadLatest(cloudSettings(), id);
    // Save fetched blob to locally tracked snapshot; restore creates a safety backup first.
    const folder = path.join(resolveFiles().backups, id);
    fs.mkdirSync(folder, { recursive: true });
    const filename = `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}.revive`;
    fs.writeFileSync(path.join(folder, filename), buf, { flag: 'wx' });
    return restoreSnapshot(game, resolveFiles().backups, filename);
  });
  handle('settings:get', settingsPublic);
  handle('settings:save', (_e, partial) => storeSettings(partial));
  handle('ai:diagnose', async (_e, id) => {
    const game = selectedGame(id);
    const s = settings();
    if (!s.aiUrl || !s.aiSecret) throw new Error('Configure your REVIVE cloud API URL and owner token in Settings.');
    const report = await inspectAsync(game);
    const response = await fetch(`${currentOrigin(s.aiUrl)}/api/diagnose`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${encryptedLoad(s.aiSecret)}` }, body: JSON.stringify({ report }), signal: AbortSignal.timeout(40000), redirect: 'error' });
    let json = {};
    try { json = await response.json(); } catch {}
    if (!response.ok) throw new Error(json.error || `AI server HTTP ${response.status}`);
    return json.advice || 'No advice returned.';
  });
}
const primaryInstance = app.requestSingleInstanceLock();
if (!primaryInstance) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
if (primaryInstance) app.whenReady().then(() => {
  downloads = createDownloadManager({
    file: resolveFiles().downloadHistory, folder: resolveFiles().downloads,
    emit: payload => { stateEvent('download:changed', payload); if (downloads && win && !win.isDestroyed()) win.setProgressBar(overall(downloads.list())); },
    resolveCatalog: async id => {
      const origin = catalogOrigin(settings().catalogUrl || DEFAULT_ORIGIN);
      const response = await fetch(`${origin}/api/catalog-download?id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15000), redirect: 'error' });
      const item = await response.json();
      if (!response.ok) throw Error(item.error || `Catalog HTTP ${response.status}`);
      return validateDownload(item, { allowSignedR2: true });
    }
  });
  updates = createUpdateService({ app, sessions:gameSessions, signedInFeed, emit: state => stateEvent('updates:state', state) });
  covers = createCoverService({ list: listGames, update: setGame, root: () => resolveFiles().artwork, changed: () => stateEvent('library:changed') });
  const starts = new Map();
  player = createPlayerHost({
    saveRoot: resolveFiles().saves,
    preferences: { read: settings, write: change => writeSettings({ ...settings(), ...change }) },
    retroarch: () => settings().emulatorPaths?.retroarch || null,
    onStart: (game, { saveDir }) => { starts.set(game.id, Date.now()); setGame(game.id, { saveDir }); sessionStarted(game.id, `player:${game.id}`); },
    onStop: (game, error) => {
      sessionEnded(game.id, `player:${game.id}`, starts.get(game.id));
      if (error) stateEvent('game:trouble', error.message);
      if (!leaving && win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
    }
  });
  startCloud();
  register();
  const titleBar = () => nativeTheme.shouldUseDarkColors ? {color:'#0c1325',symbolColor:'#f4f6fb',height:55} : {color:'#e0e8f6',symbolColor:'#0f1930',height:55};
  nativeTheme.on('updated', () => { if (win && !win.isDestroyed() && process.platform !== 'darwin') win.setTitleBarOverlay(titleBar()); });
  const main = screen.getPrimaryDisplay(), { maximized, ...place } = fitPlace(readPlace(resolveFiles().window), [main, ...screen.getAllDisplays().filter(item => item.id !== main.id)].map(item => item.workArea));
  win = new BrowserWindow({ ...place, minWidth: SMALLEST.width, minHeight: SMALLEST.height, backgroundColor: nativeTheme.shouldUseDarkColors ? '#111a30' : '#edf2fb', title: 'REVIVE', autoHideMenuBar: true, titleBarStyle: 'hidden', titleBarOverlay: titleBar(), webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  if (maximized) win.maximize();
  keepPlace(win, resolveFiles().window);
  const mayReopen = createCrashGuard();
  win.webContents.on('render-process-gone', async (_event, details) => {
    if (leaving || details.reason === 'clean-exit' || win.isDestroyed()) return;
    if (!mayReopen()) {
      const { response } = await dialog.showMessageBox(win, { type: 'error', message: 'REVIVE keeps closing its library.', detail: 'Your games and saves are safe.', buttons: ['Try again', 'Close REVIVE'], defaultId: 0, cancelId: 1, noLink: true });
      if (response) { app.quit(); return; }
    }
    if (!win.isDestroyed()) win.webContents.reload();
  });
  win.webContents.setWindowOpenHandler(({url})=>{
    try{const parsed=new URL(url);if(parsed.protocol==='https:'&&['www.nexusmods.com','www.xbox.com','steamdb.info','www.retroarch.com','retroarch.com','www.duckstation.org','duckstation.org','pcsx2.net','www.pcsx2.net','rpcs3.net','www.rpcs3.net','xemu.app','www.xemu.app','dolphin-emu.org','www.dolphin-emu.org','buy.stripe.com','donate.stripe.com','github.com','mgba.io','www.ppsspp.org'].includes(parsed.hostname))shell.openExternal(url);}catch{}
    return {action:'deny'};
  });
  win.webContents.on('will-navigate',(event)=>event.preventDefault());
  win.loadFile(path.join(__dirname, '../ui/index.html'));
  win.webContents.once('did-finish-load', () => { updates.start(); covers.run(); mine.refresh().catch(() => {}); });
});
// A game that is open saves before Revive leaves.
app.on('before-quit', event => {
  leaving = true;
  // The page and the sorting someone chose a second ago are kept too.
  if (win && !win.isDestroyed()) win.webContents.session.flushStorageData();
  if (!player?.count()) return;
  event.preventDefault();
  player.closeAll().then(() => app.quit());
});
app.on('will-quit', () => { updates?.stop(); downloads?.shutdown(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
