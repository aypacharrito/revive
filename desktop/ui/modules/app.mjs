import {replaceIcons} from './icons.mjs';
import {updateDock} from './updates.mjs';
import {escapeHTML as esc,bytes} from './format.mjs';
import {libraryView} from '../views/library.mjs';
import {gameView} from '../views/game.mjs';
import {multiplayerView} from '../views/multiplayer.mjs';
import {friendsView} from '../views/friends.mjs';
import {catalogView} from '../views/catalog.mjs';
import {supportView} from '../views/support.mjs';
import {consolesView} from '../views/consoles.mjs';
import {downloadsView} from '../views/downloads.mjs';
import {savesView} from '../views/saves.mjs';
import {diagnosticsView} from '../views/diagnostics.mjs';
import {settingsView} from '../views/settings.mjs';
import {shelfView} from '../views/shelf.mjs';
import {storeView} from '../views/store.mjs';
import {profileView} from '../views/profile.mjs';
import {propertiesView} from '../views/properties.mjs';
import {createOpening} from './opening.mjs';
import {createPad} from './pad.mjs';
const opening=createOpening();
const native=window.revive||null;
const $=selector=>document.querySelector(selector);
const previewGames=[{id:'demo-blur',title:'Blur',exe:'C:\\Games\\Blur\\Blur.exe',root:'C:\\Games\\Blur',minutes:169,saveDir:null,favorite:true,lastPlayedAt:'2026-10-08T17:30:00',addedAt:'2026-10-06T12:00:00'},{id:'demo-sunset',title:'Sunset Overdrive',exe:'C:\\Games\\Sunset Overdrive\\Sunset.exe',root:'C:\\Games\\Sunset Overdrive',minutes:62,saveDir:null,addedAt:'2026-10-07T12:00:00'},{id:'demo-arcade',title:'Midnight Rally',exe:'C:\\Games\\NextGame\\Game.exe',root:'C:\\Games\\NextGame',minutes:0,saveDir:null,addedAt:'2026-10-08T12:00:00'},{id:'demo-5',title:'Harbor Lights',exe:'C:\\Games\\Harbor Lights\\Game.exe',root:'C:\\Games\\Harbor Lights',minutes:410,saveDir:null,addedAt:'2026-10-05T12:00:00'},{id:'demo-4',title:'Star Courier',exe:'C:\\Games\\Star Courier\\Game.exe',root:'C:\\Games\\Star Courier',minutes:38,saveDir:null,kind:'emulated',platform:'PlayStation 2',addedAt:'2026-10-04T12:00:00'},{id:'demo-3',title:'Pixel Kart',exe:'C:\\Games\\Pixel Kart\\Game.exe',root:'C:\\Games\\Pixel Kart',minutes:95,saveDir:null,kind:'emulated',platform:'Game Boy Advance',addedAt:'2026-10-03T12:00:00'},{id:'demo-2',title:'Iron Valley',exe:'C:\\Games\\Iron Valley\\Game.exe',root:'C:\\Games\\Iron Valley',minutes:0,saveDir:null,addedAt:'2026-10-02T12:00:00'}];
const s={native:!!native,version:'1.7.0',games:[],view:'library',selected:null,search:'',filter:'all',sort:'added',platform:'all',artwork:{},wholeArt:{},thumbs:{},props:null,downloads:{},snapshots:[],report:null,advice:'',review:null,sourcePreview:null,networkReport:null,cloudConfig:{},running:null,runningGames:[],work:false,emulators:null,gpu:null,update:{phase:'development',version:'1.7.0',enabled:false},social:null,socialFriend:null,socialMessages:[],socialPresence:{},presenceCheckedAt:0,connectionStatus:null,catalog:[],catalogError:'',freeGames:[],myCloud:{state:'unknown',jobs:[]}};
try{const saved=JSON.parse(localStorage.getItem('revive.library.preferences')||'{}');if(['added','az','recent','playtime'].includes(saved.sort))s.sort=saved.sort;if(['all','pc','console'].includes(saved.platform))s.platform=saved.platform;}catch{}
function saveLibraryPreferences(){try{localStorage.setItem('revive.library.preferences',JSON.stringify({sort:s.sort,platform:s.platform}));}catch{}}
const pages={store:storeView,profile:profileView,library:libraryView,game:gameView,consoles:consolesView,friends:friendsView,catalog:catalogView,support:supportView,multiplayer:multiplayerView,downloads:downloadsView,saves:savesView,diagnostics:diagnosticsView,settings:settingsView};
function toast(message,kind='success'){
 const holder=$('#toast-stack'),element=document.createElement('div');element.className=`toast-item ${kind}`;element.setAttribute('role','status');const copy=document.createElement('span');copy.textContent=message;element.append(copy);holder.append(element);requestAnimationFrame(()=>element.classList.add('visible'));setTimeout(()=>{element.classList.remove('visible');setTimeout(()=>element.remove(),280)},4800);
}
async function call(method,...args){if(!native||typeof native[method]!=='function')throw Error('This works in the REVIVE app for Windows.');try{return await native[method](...args);}catch(error){throw Error(String(error?.message||error).replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/,''));}}
function selectGame(){return s.games.find(g=>g.id===s.selected)||null;}
/** Covers come in as text. Pictures made from them once are much lighter to draw again and again. */
async function readCover(id){
 const text=await native.artworkData(id);if(!text)return;
 const [head,data]=text.split(','),raw=atob(data),whole=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)whole[i]=raw.charCodeAt(i);
 const cover=new Blob([whole],{type:head.slice(5).split(';')[0]}),picture=await createImageBitmap(cover);
 const small=document.createElement('canvas');small.width=small.height=72;const scale=Math.max(72/picture.width,72/picture.height),w=picture.width*scale,h=picture.height*scale;
 const pen=small.getContext('2d');pen.imageSmoothingQuality='high';pen.drawImage(picture,(72-w)/2,(72-h)/2,w,h);
 const thumb=await new Promise(done=>small.toBlob(done,'image/webp',.9));
 for(const old of [s.artwork[id],s.thumbs[id]])if(old)URL.revokeObjectURL(old);
 // Square and wide box art is shown whole instead of being cut to a tall cover.
 s.wholeArt[id]=picture.width/picture.height>.82;s.artwork[id]=URL.createObjectURL(cover);s.thumbs[id]=URL.createObjectURL(thumb);picture.close();
}
async function refreshLibrary({background=false,onCover=()=>{}}={}){
 s.games=native?await native.listGames():previewGames;
 if(!selectGame())s.selected=s.games[0]?.id||null;
 const missing=native?s.games.filter(game=>game.art&&!s.artwork[game.id]):[];let done=0;
 const next=async()=>{for(let game;(game=missing.shift());){try{await readCover(game.id);}catch{/* a damaged cover stays empty */}onCover(++done,done+missing.length);}};
 await Promise.all([next(),next(),next(),next()]);
 if(!background||(['library','game','profile'].includes(s.view)&&!document.activeElement?.closest('#profileForm')))render({retainScroll:background});else renderShelf();
}
let shelfNow='',sheetNow='';
/** The list on the left. It is only drawn again when something in it changed. Which row is open is marked without drawing it again. */
function renderShelf(){
 const list=$('#shelfList'),markup=shelfView(s);
 if(markup!==shelfNow){
  const held=list.contains(document.activeElement)?document.activeElement.dataset:null;
  shelfNow=markup;list.innerHTML=markup;
  if(held)list.querySelector(held.id?`[data-id="${CSS.escape(held.id)}"]`:`[data-view="${held.view}"]`)?.focus({preventScroll:true});
 }
 const open=list.querySelector(s.view==='game'?`[data-id="${CSS.escape(s.selected||'')}"]`:`[data-view="${s.view}"]`),before=list.querySelector('[aria-current]');
 if(open!==before){before?.removeAttribute('aria-current');open?.setAttribute('aria-current','page');}
}
function renderSheet(){
 const sheet=$('#sheet'),markup=s.props&&selectGame()?propertiesView(s):'';if(markup===sheetNow)return;
 const typing=sheet.querySelector('input[name=name]')?.value,scroll=sheet.querySelector('.props-body')?.scrollTop||0,before=sheet.querySelector('[aria-current]')?.dataset.tab,held=document.activeElement?.closest?.('#sheet [data-action]')?.dataset;
 sheetNow=markup;sheet.innerHTML=markup;sheet.classList.toggle('hidden',!markup);
 if(!markup)return;
 const same=before===s.props,name=sheet.querySelector('input[name=name]');
 if(same){sheet.querySelector('.props-body').scrollTop=scroll;if(name&&typing!==undefined)name.value=typing;}
 (held&&sheet.querySelector(`[data-action="${held.action}"]${held.tab?`[data-tab="${held.tab}"]`:''}`)||sheet.querySelector('[aria-current]'))?.focus({preventScroll:true});
}
function closeSheet(){s.props=null;s.report=null;renderSheet();$('#content [data-action=properties]')?.focus({preventScroll:true});}
const TOP={library:['game','catalog']};
/** While a button is held down the page waits, or the button would be swapped for a new one and the click would be lost. */
let pressed=false,waiting=null;
addEventListener('pointerdown',()=>{pressed=true;},true);
const letGo=()=>setTimeout(()=>{pressed=false;const next=waiting;waiting=null;if(next)render(next);});
addEventListener('pointerup',letGo,true);addEventListener('pointercancel',letGo,true);
// Only when the whole window loses focus: pressing a button also takes focus from the one before it.
addEventListener('blur',letGo);
addEventListener('click',()=>{pressed=false;},true);
// A Play button rests while its game runs. It gets its place back when the game ends.
let drawn='',resting='';
/** The same button on the page after it is drawn again. */
function mark(el){
 if(el.id)return `#${CSS.escape(el.id)}`;
 const names=['action','view','id','filter','tab'].filter(name=>el.dataset[name]!==undefined);
 return names.length?names.map(name=>`[data-${name}="${CSS.escape(el.dataset[name])}"]`).join(''):'';
}
function render({retainScroll=false}={}){
 if(pressed){waiting={retainScroll:retainScroll&&(waiting?.retainScroll??true)};return;}
 const content=$('#content'),scroll=content.scrollTop;
 document.querySelectorAll('.topbar .navlink').forEach(el=>{const on=el.dataset.view===s.view||(TOP[el.dataset.view]||[]).includes(s.view);el.classList.toggle('active',on);if(on)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
 $('#app').classList.toggle('with-shelf',['library','game','catalog'].includes(s.view));
 const held=drawn!==s.view?'':content.contains(document.activeElement)&&document.activeElement!==content?mark(document.activeElement):document.activeElement===document.body?resting:'';drawn=s.view;resting='';
 content.innerHTML=(pages[s.view]||libraryView)(s);
 if(held){const again=content.querySelector(held);if(again?.disabled)resting=held;else again?.focus({preventScroll:true});}
 content.scrollTop=retainScroll?scroll:0;
 renderShelf();renderSheet();
 $('#downloadCount').textContent=Object.values(s.downloads).filter(j=>['queued','downloading'].includes(j.status)).length||'';
 $('#updateDock').innerHTML=updateDock(s.update);
}
async function setView(view,{retainScroll=false}={}){
 if(!pages[view])return;
 s.view=view;if(s.props){s.props=null;s.report=null;}
 if(['library','game'].includes(view))try{localStorage.setItem('revive.place',JSON.stringify({view,id:s.selected}));}catch{}
 if(view==='downloads'&&native){const list=await call('listDownloads');s.downloads=Object.fromEntries(list.map(job=>[job.id,job]));}
 if(view==='settings'){s.cloudConfig=native?await call('settings'):{};s.connectionStatus=native?await call('connectionStatus'):null;}
 if(view==='catalog'&&native){s.freeGames=await call('freeGames');if(s.view==='catalog')render({retainScroll});try{s.catalog=await call('catalogList');s.catalogError='';}catch(error){s.catalogError=error.message;s.catalog=[];}}
 if(view==='consoles'&&native){[s.emulators,s.gpu]=await Promise.all([call('emulatorStatus'),call('gpuStatus')]);}
 if(view==='saves')await refreshBackups();
 if(['friends','profile'].includes(view)&&native){if(view==='profile')render({retainScroll});try{await refreshFriends({repaint:false});}catch(error){if(view==='friends')throw error;}if(s.view!==view)return;}
 render({retainScroll});
}
async function refreshBackups(){const g=selectGame();s.snapshots=g&&native?await call('listBackups',g.id):[];}
async function refreshFriends({repaint=true}={}){
 if(!native)return;
 const next=await call('socialStatus');s.social=next;try{const name=next.signedIn?next.me?.display_name||next.me?.handle||'':'';if(name)localStorage.setItem('revive.name',name);else if(next.configured&&!next.signedIn)localStorage.removeItem('revive.name');}catch{}
 if(next.friends?.length && (!s.socialFriend||!next.friends.some(x=>x.other.id===s.socialFriend)))s.socialFriend=next.friends[0].other.id;
 if(!next.signedIn){s.socialFriend=null;s.socialPresence={};s.presenceCheckedAt=0;}
 if(next.signedIn && Date.now()-s.presenceCheckedAt>45000) {
  s.presenceCheckedAt=Date.now();
  try{const presence=await call('socialPresence',(next.friends||[]).map(x=>x.other.id));s.socialPresence=presence.online||{};}
  catch{ s.socialPresence={}; } // Social remains usable if online status is not connected.
 }
 if(next.signedIn&&s.socialFriend)s.socialMessages=await call('socialMessages',s.socialFriend);
 if(repaint&&s.view==='profile')render({retainScroll:true});
 if(repaint&&s.view==='friends') {render({retainScroll:true});const sc=$('#messageScroll');if(sc)sc.scrollTop=sc.scrollHeight;}
}
function showModal(markup){const el=$('#modal');el.innerHTML=`<div class="modal-card">${markup}</div>`;el.classList.remove('hidden');const b=el.querySelector('button');b?.focus();}
function uploadSheet(look){
 const pc=selectGame()?.kind!=='emulated';
 showModal(`<div class="modal-head"><h2>Upload ${esc(look.title)}?</h2><p>${bytes(look.size)} in ${look.files} ${look.files===1?'file':'files'}. Only you can see it.</p><p class="path">${esc(look.folder)}</p></div><div class="modal-footer">${pc?'<button type="button" class="btn" data-action="cloud-folder">Wrong folder?</button>':''}<button type="button" class="btn" data-action="close-modal">Cancel</button><button type="button" class="btn primary" data-action="cloud-go">Upload</button></div>`);
}
function closeModal(){$('#modal').classList.add('hidden');$('#modal').innerHTML='';}
function confirmAction(title,description,handler,button='Continue'){
 showModal(`<div class="modal-head"><h2>${esc(title)}</h2><p>${esc(description)}</p></div><div class="modal-footer"><button class="btn" data-action="close-modal">Cancel</button><button class="btn primary" data-action="confirm-modal">${esc(button)}</button></div>`);
 s.modalAction=handler;
}
async function performAction(e){
 const target=e.target.closest('[data-action],[data-view]');if(!target)return;
 if(target.dataset.view){await setView(target.dataset.view);return;}
 const action=target.dataset.action,g=selectGame(),id=g?.id;
 try{
  switch(action){
   case 'cloud-health':s.connectionStatus=await call('connectionStatus');render({retainScroll:true});toast('Connections checked.');return;
   case 'catalog-refresh': await setView('catalog',{retainScroll:true});toast('Catalog is up to date.');return;
   case 'catalog-download':{const job=await call('catalogDownload',target.dataset.id);s.downloads[job.id]={...job,...s.downloads[job.id]};await setView('downloads');toast('Download started.');return;}
   case 'free-add':{const game=await call('addFreeGame',target.dataset.id);s.freeGames=await call('freeGames');s.selected=game.id;await refreshLibrary({background:true});render({retainScroll:true});toast(`${game.title} is in your library.`);return;}
   case 'support-open': await call('openSupport');return;
   case 'update-check':s.update=await call('checkUpdates');render({retainScroll:true});return;
   case 'update-restart':await call('installUpdate');return;
   case 'library':case 'catalog':case 'support':case 'consoles':case 'friends':case 'multiplayer':case 'downloads':case 'saves':case 'diagnostics':case 'settings': await setView(action);return;
   case 'focus-search':await setView('library');$('#search')?.focus();return;
   case 'filter':s.filter=target.dataset.filter;render({retainScroll:true});return;
   case 'clear-filters':s.search='';$('#search').value='';s.filter='all';s.platform='all';saveLibraryPreferences();render({retainScroll:true});return;
   case 'properties':if(!g)return;s.props=target.dataset.tab||s.props||'general';if(s.props==='saves')await refreshBackups();renderSheet();return;
   case 'close-properties':closeSheet();return;
   case 'select-game':s.selected=target.dataset.id;s.report=null;await setView('game');return;
   case 'select-tool-game':s.selected=target.dataset.id;s.report=null;s.advice='';await refreshBackups();render({retainScroll:true});return;
   case 'close-modal':closeModal();return;
   case 'confirm-modal':{const fn=s.modalAction;closeModal();s.modalAction=null;await fn?.();return;}
   case 'friends-refresh':await refreshFriends();toast('Friends are up to date.');return;
   case 'select-friend':s.socialFriend=target.dataset.id;s.socialMessages=await call('socialMessages',s.socialFriend);render({retainScroll:true});{const sc=$('#messageScroll');if(sc)sc.scrollTop=sc.scrollHeight;}return;
   case 'friend-accept':await call('socialRespond',target.dataset.request,true);await refreshFriends();toast('Friend request accepted.');return;
   case 'friend-decline':await call('socialRespond',target.dataset.request,false);await refreshFriends();toast('Request declined.');return;
   case 'social-signout':await call('socialSignOut');s.socialFriend=null;s.socialMessages=[];await refreshFriends();toast('Signed out.');return;
   case 'emulator-refresh':s.emulators=await call('emulatorStatus');render({retainScroll:true});return;
   case 'gpu-refresh':s.gpu=await call('gpuStatus');render({retainScroll:true});toast('Graphics card checked.');return;
   case 'emulator-config':{const id=target.dataset.engine;const r=await call('configureEmulator',id);if(r){s.emulators=await call('emulatorStatus');render({retainScroll:true});toast(`Emulator connected.`);}return;}
   case 'emulator-core':{const id=target.dataset.platform;const r=await call('configureCore',id);if(r){s.emulators=await call('emulatorStatus');render({retainScroll:true});toast(`Core set.`);}return;}
   case 'console-import':{const platform=target.dataset.platform;const game=await call('importConsole',platform);if(game){s.selected=game.id;await refreshLibrary();await setView('game');toast(`${game.title} added.`);}return;}
   case 'import-exe':{
    const game=await call('importExe');if(game){s.selected=game.id;await refreshLibrary();await setView('game');toast(`${game.title} added.`)}return;
   }
   case 'scan-folder':{
    const list=await call('scanFolder');s.candidates=list;
    showModal(`<div class="modal-head"><h2>Choose a game</h2></div><div class="candidate-list">${list.length?list.map((x,i)=>`<div class="candidate"><div><strong>${esc(x.name)}</strong><p>${esc(x.exe)}</p></div><button class="btn primary" data-action="import-candidate" data-index="${i}">Add</button></div>`).join(''):'<p>No games found in that folder.</p>'}</div><div class="modal-footer"><button class="btn" data-action="close-modal">Close</button></div>`);return;
   }
   case 'import-candidate':{const candidate=s.candidates?.[Number(target.dataset.index)];if(!candidate)return;const game=await call('importCandidate',candidate.exe);closeModal();s.selected=game.id;await refreshLibrary();await setView('game');toast(`${game.title} added.`);return;}
   case 'play':case 'play-recent':await call('launchGame',action==='play-recent'?target.dataset.id:id);await refreshLibrary({background:true});return;
   case 'drive-connect':{if(s.connectingDrive)return;s.connectingDrive=true;render({retainScroll:true});try{const done=await call('connectDrive');if(done){s.myCloud=done;toast('Google Drive connected.');}}finally{s.connectingDrive=false;if(s.view==='settings')s.cloudConfig=await call('settings');await refreshLibrary({background:true});render({retainScroll:true});}return;}
   case 'drive-cancel':await call('cancelDrive');return;
   case 'drive-disconnect':confirmAction('Disconnect Google Drive?','Your games stay in your Drive and on this PC. Connect again any time.',async()=>{s.myCloud=await call('disconnectDrive');s.cloudConfig=await call('settings');await refreshLibrary({background:true});render({retainScroll:true});toast('Disconnected.');},'Disconnect');return;
   case 'cloud-refresh':s.myCloud=await call('refreshMyCloud');render({retainScroll:true});return;
   case 'cloud-look':uploadSheet(await call('lookAtUpload',id));return;
   case 'cloud-folder':{const found=await call('chooseGameFolder',id);if(found)uploadSheet(found);return;}
   case 'cloud-go':closeModal();s.myCloud=await call('uploadGame',id);render({retainScroll:true});return;
   case 'cloud-get':s.myCloud=await call('getGameBack',id);render({retainScroll:true});return;
   case 'cloud-pause':await call('pauseMove',id);return;
   case 'cloud-free':confirmAction(`Free up ${bytes(g.cloud.size)}?`,`${g.title} leaves this PC and stays in your cloud. Get it back any time.`,async()=>{toast('Checking the cloud copy first.');const size=await call('freeSpace',id);await refreshLibrary({background:true});render({retainScroll:true});toast(`${bytes(size)} freed.`);},'Free up space');return;
   case 'cloud-remove':confirmAction('Delete from your cloud?',g.away?`This is the only copy of ${g.title}. It cannot be undone.`:`${g.title} stays on this PC. The cloud copy and its cloud saves are deleted.`,async()=>{await call('removeFromCloud',id);await refreshLibrary({background:true});if(g.away)await setView('library');else render({retainScroll:true});toast('Deleted from your cloud.');},'Delete');return;
   case 'favorite':await call('toggleFavorite',id);await refreshLibrary({background:true});return;
   case 'artwork':{const updated=await call('selectArtwork',id);if(updated){await readCover(id);await refreshLibrary({background:true});toast('Cover saved.');}return;}
   case 'reveal':await call('reveal',id);return;
   case 'remove':confirmAction('Remove this game?',`${g.title} leaves your library. Its files stay on your PC.`,async()=>{closeSheet();await call('removeGame',id);await refreshLibrary({background:true});await setView('library');toast('Game removed.');},'Remove');return;
   case 'pick-save':{const updated=await call('pickSaveDir',id);if(updated){await refreshLibrary({background:true});await refreshBackups();render({retainScroll:true});toast('Save folder set.');}return;}
   case 'backup':{const result=await call('backup',id);await refreshBackups();render({retainScroll:true});toast(`Backed up (${Math.round(result.bytes/1024)} KB)`);return;}
   case 'restore':{const snapshot=target.dataset.name;confirmAction('Restore this backup?', 'Close the game first. Your current save is backed up before it is replaced.',async()=>{const count=await call('restore',id,snapshot);await refreshBackups();render({retainScroll:true});toast(`Restored ${count} save files.`)},'Restore');return;}
   case 'cloud-upload':{const result=await call('cloudUpload',id);await refreshBackups();render({retainScroll:true});toast(`Sent to cloud (${Math.round(result.bytes/1024)} KB).`);return;}
   case 'cloud-restore':confirmAction('Restore from cloud?', 'Close the game first. Your current save is backed up before it is replaced.',async()=>{const n=await call('cloudRestore',id);await refreshBackups();render({retainScroll:true});toast(`Restored ${n} files from cloud.`)},'Restore');return;
   case 'inspect':s.report=await call('inspectGame',id);s.advice=null;if(s.props)renderSheet();else await setView('diagnostics',{retainScroll:true});toast('Files checked.');return;
   case 'ask-ai':toast('Asking AI…');s.advice=await call('aiDiagnose',id);s.report=s.report||await call('inspectGame',id);await setView('diagnostics',{retainScroll:true});toast('AI answered.');return;
   case 'source-select':s.sourcePreview=await call('selectSource');s.review=null;render({retainScroll:true});return;
   case 'source-review':if(!s.sourcePreview)return;confirmAction('Send this code to AI?',`Send ${s.sourcePreview.files.length} text files to AI? Passwords and keys may not all be caught, so check the folder first.`,async()=>{s.review=await call('reviewSource');render({retainScroll:true});toast('Review ready.');},'Send');return;
   case 'network-check':s.networkReport=await call('checkNetwork');render({retainScroll:true});toast('Network checked.');return;
   case 'open-downloads':await call('openDownloads');return;
   case 'cancel-download':await call('cancelDownload',target.dataset.id);return;
   case 'pause-download':await call('pauseDownload',target.dataset.id);return;
   case 'retry-download':{const job=await call('retryDownload',target.dataset.id);s.downloads[job.id]={...job,...s.downloads[job.id]};render({retainScroll:true});return;}
   case 'reveal-download':await call('revealDownload',target.dataset.id);return;
   case 'clear-downloads':{const jobs=await call('clearFinishedDownloads');s.downloads=Object.fromEntries(jobs.map(job=>[job.id,job]));render({retainScroll:true});toast('Cleared. Your files are still saved.');return;}
  }
 }catch(err){toast(err?.message||String(err),'error');}
}
document.addEventListener('click',e=>{performAction(e).catch(err=>toast(err.message||String(err),'error'));});
// While someone types, the best results show at once and a long list follows a moment later.
let rest=0;
document.addEventListener('input',e=>{if(e.target.id==='search'){s.search=e.target.value;s.few=true;const draw=()=>{if(s.view==='library')render({retainScroll:true});else renderShelf();};draw();s.few=false;clearTimeout(rest);rest=setTimeout(draw,150);}});
document.addEventListener('change',e=>{if(['sort','platform'].includes(e.target.id)){s[e.target.id]=e.target.value;saveLibraryPreferences();render({retainScroll:true});}});
document.addEventListener('submit',async e=>{
 const id=e.target.id;if(!['cloudForm','aiForm','downloadForm','renameForm','socialSettingsForm','catalogSettingsForm','socialAuthForm','friendInviteForm','messageForm','profileForm'].includes(id))return;e.preventDefault();const body=Object.fromEntries(new FormData(e.target).entries());
 const submitter=e.submitter?.value;
 try{
  if(id==='socialAuthForm'){
   if(submitter==='signup'){const response=await call('socialSignUp',body.email,body.password);toast(response.needsVerification?'Account created. Check your email, then sign in.':'Account created. Sign in to continue.');}
   else {await call('socialSignIn',body.email,body.password);await refreshFriends();toast('Signed in.');}
   return;
  }
  if(id==='friendInviteForm'){await call('socialInvite',body.handle.replace(/^@/,''));await refreshFriends();toast('Request sent.');return;}
  if(id==='messageForm'){if(!s.socialFriend)return;await call('socialSend',s.socialFriend,body.body);s.socialMessages=await call('socialMessages',s.socialFriend);render({retainScroll:true});const sc=$('#messageScroll');if(sc)sc.scrollTop=sc.scrollHeight;return;}
  if(id==='profileForm'){await call('socialProfile',body.handle,body.display);await refreshFriends();toast('Profile saved.');return;}
  if(id==='renameForm'){const g=selectGame();await call('renameGame',g.id,body.name);closeModal();await refreshLibrary({background:true});toast('Name saved.');return;}
  if(id==='downloadForm'){const job=await call('startDownload',body);s.downloads[job.id]={...job,...s.downloads[job.id]};await setView('downloads',{retainScroll:true});toast('Download started.');return;}
  s.cloudConfig=await call('saveSettings',body);toast('Saved.');render({retainScroll:true});
 }catch(err){toast(err?.message||String(err),'error')}
});
document.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setView('library').then(()=>$('#search')?.focus());return;}
 if(e.key==='Escape'){if(!$('#modal').classList.contains('hidden'))closeModal();else if(s.props)closeSheet();else if(s.search){s.search='';$('#search').value='';if(s.view==='library')render();else renderShelf();}}
 if(['ArrowDown','ArrowUp'].includes(e.key)&&e.target.closest?.('#shelf')){const rows=[...document.querySelectorAll('#search,#shelfList button')],next=rows[rows.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)];if(next){e.preventDefault();next.focus();}}
 if(e.altKey&&e.key==='ArrowLeft'){e.preventDefault();setView('library');}
 if(e.ctrlKey&&['1','2','3','4','5'].includes(e.key)){e.preventDefault();setView(({1:'store',2:'library',3:'friends',4:'profile',5:'downloads'})[e.key]);}
});
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')closeModal();});
$('#sheet').addEventListener('click',e=>{if(e.target.id==='sheet')closeSheet();});
// A window over the page keeps the Tab key inside it.
document.addEventListener('keydown',e=>{const top=[$('#modal'),$('#sheet')].find(el=>!el.classList.contains('hidden'));if(e.key!=='Tab'||!top)return;const all=[...top.querySelectorAll('button:not([disabled]),input,a[href],select')];if(!all.length)return;const first=all[0],last=all.at(-1);if(!top.contains(document.activeElement)){e.preventDefault();first.focus();}else if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
if(native){
 native.onUpdateState(data=>{const old=s.update?.phase;s.update=data;$('#updateDock').innerHTML=updateDock(data);if(s.view==='settings')render({retainScroll:true});if(data.phase==='ready'&&old!=='ready')toast('Update ready. It installs when you close REVIVE.');});
 native.updateStatus().then(data=>{s.update=data;$('#updateDock').innerHTML=updateDock(data);if(s.view==='settings')render({retainScroll:true});}).catch(err=>console.warn('Update status unavailable',err));
 native.onMyCloud(state=>{s.myCloud=state;if(s.view==='game')render({retainScroll:true});else renderShelf();});
 native.myCloud().then(state=>{s.myCloud=state;}).catch(()=>{});
 native.onLibraryChanged(()=>refreshLibrary({background:true}).catch(err=>toast(err.message,'error')));
 native.onGameSession(data=>{s.runningGames=s.runningGames.filter(id=>id!==data.id);if(['starting','playing'].includes(data.status))s.runningGames.push(data.id);s.running=s.runningGames[0]||null;if(['game','library','catalog'].includes(s.view))render({retainScroll:true});else renderShelf();});
 native.onGameTrouble(message=>toast(message,'error'));
 native.onDownloadChanged(data=>{s.downloads[data.id]={...(s.downloads[data.id]||{}),...data};$('#downloadCount').textContent=Object.values(s.downloads).filter(j=>['queued','downloading'].includes(j.status)).length||'';if(s.view==='downloads'&&!document.activeElement?.closest('#downloadForm'))render({retainScroll:true});if(data.status==='complete')toast(`${data.name} downloaded.`);if(data.status==='error')toast(`${data.name}: ${data.error}`,'error');});
}
const pad=createPad({view:()=>s.view,go:setView,skip:()=>opening.skip(),toast,search:async()=>{if(!['library','game','catalog'].includes(s.view))await setView('library');},back:async()=>{
 if(!$('#modal').classList.contains('hidden')){closeModal();return;}
 if(s.props){closeSheet();return;}
 if(s.search){s.search='';$('#search').value='';if(s.view==='library')render();else renderShelf();return;}
 if(s.view==='library')return;
 const id=s.view==='game'?s.selected:null;await setView('library');
 const card=id&&$(`#content .game-card[data-id="${CSS.escape(id)}"]`);if(card){card.focus({preventScroll:true});card.scrollIntoView({block:'nearest'});}
}});
// The arrow keys move the same way, except where they already have a job.
document.addEventListener('keydown',e=>{const way=({ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'})[e.key];if(!way||e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||!e.target.closest?.('button,summary,a'))return;e.preventDefault();pad.move(way);});
replaceIcons();
async function initialize(){if(native){const [info,jobs]=await Promise.all([call('appInfo'),call('listDownloads')]);s.version=info.version;s.runningGames=info.runningGames;s.downloads={...Object.fromEntries(jobs.map(job=>[job.id,job])),...s.downloads};}
 try{opening.name(localStorage.getItem('revive.name')||'');}catch{}
 // With few covers of their own, the free games that come with Revive fill the opening.
 const own=()=>s.games.map(game=>s.artwork[game.id]);let free=[];
 if(native)call('freeGames').then(list=>{free=(s.freeGames=list).map(game=>game.picture);if(own().filter(Boolean).length<8)opening.pictures([...own(),...free]);}).catch(()=>{});
 await refreshLibrary({background:true,onCover:(done,total)=>{opening.progress(done,total);if(done===total||done%12===0)opening.pictures([...own(),...(done<8?free:[])]);}});
 try{const place=JSON.parse(localStorage.getItem('revive.place')||'null');if(place?.view==='game'&&s.view==='library'&&s.games.some(game=>game.id===place.id)){s.selected=place.id;s.view='game';render();}}catch{}
 opening.progress(1,1);
}
initialize().catch(err=>toast(err.message,'error')).finally(()=>opening.done());

// Social beta refreshes only while the Friends screen is active; don't interrupt draft messages.
setInterval(async()=>{if(!native||s.view!=='friends'||document.activeElement?.closest('#messageForm,#friendInviteForm,#socialAuthForm'))return;try{await refreshFriends();}catch(e){console.warn('REVIVE social refresh:',e.message);}},10000);

// Keep online presence refreshed while the application is open, not only on Friends & Chat.
// A failed or unconfigured cloud provider never prevents local games from working.
if(native){
 const presenceHeartbeat=async()=>{
   try{const state=await call('socialStatus');if(state?.signedIn)await call('socialPresence',[]);}catch{}
 };
 setTimeout(presenceHeartbeat,3000);
 setInterval(presenceHeartbeat,70000);
}
