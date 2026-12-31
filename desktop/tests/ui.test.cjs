'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const initial={native:false,games:[{id:'1',title:'Blur',exe:'C:\\Blur\\Blur.exe',saveDir:null,minutes:7,compatibilityId:'blur'},{id:'2',title:'Sunset Overdrive',exe:'C:\\Sunset\\Game.exe',saveDir:null,minutes:0,compatibilityId:'sunset overdrive'}],selected:'1',sort:'az',filter:'all',search:'',artwork:{},downloads:{},snapshots:[],cloudConfig:{}};
test('library view renders game navigation and filter controls',async()=>{const {libraryView}=await import('../ui/views/library.mjs');const html=libraryView(initial);assert.match(html,/Blur/);assert.match(html,/Sunset Overdrive/);assert.match(html,/data-action="filter"/);assert.match(libraryView({...initial,games:[]}),/data-action="import-exe"/);});
test('game view never describes Sunset Overdrive PC multiplayer as playable',async()=>{const {gameView}=await import('../ui/views/game.mjs');const html=gameView({...initial,selected:'2'});assert.match(html,/PC port omitted multiplayer/);const {propertiesView}=await import('../ui/views/properties.mjs');assert.match(propertiesView({...initial,selected:'2',props:'together'}),/Restoration research/);assert.doesNotMatch(html,/PLAY ONLINE NOW/i);});
test('verified downloads UI requires expected SHA-256',async()=>{const {downloadsView}=await import('../ui/views/downloads.mjs');const html=downloadsView(initial);assert.match(html,/name="sha256"/);assert.match(html,/name="url"/);assert.match(html,/type="submit"/);});
test('multiplayer UI offers local network readiness check',async()=>{const {multiplayerView}=await import('../ui/views/multiplayer.mjs');const html=multiplayerView(initial);assert.match(html,/data-action="network-check"/);assert.match(html,/LAN/);});
test('markup escapes untrusted local game titles',async()=>{const {libraryView}=await import('../ui/views/library.mjs');const html=libraryView({...initial,games:[{...initial.games[0],title:'<img src=x onerror=alert(1)>'}]});assert.doesNotMatch(html,/<img src=x/);assert.match(html,/&lt;img/);});

test('the list on the left holds every game, finds by name and escapes strange names',async()=>{
  const {shelfView}=await import('../ui/views/shelf.mjs');const games=[{id:'a"b',title:'<b>Zed</b>',favorite:true},{id:'2',title:'Game 10',away:true},{id:'3',title:'Game 2'}];
  const html=shelfView({games,view:'game',selected:'3',search:'',runningGames:['2']});assert.doesNotMatch(html,/<b>Zed/);assert.match(html,/data-id="a&quot;b"/);assert.ok(html.indexOf('Game 2')<html.indexOf('Game 10'));assert.ok(html.indexOf('Zed')<html.indexOf('Game 2'));assert.match(html,/Playing/);assert.equal(html.match(/data-id="a&quot;b"/g).length,1);
  const found=shelfView({games,view:'library',search:' GAME 1'});assert.match(found,/Game 10/);assert.doesNotMatch(found,/Game 2/);assert.match(shelfView({games,view:'library',search:'zzz'}),/No games match/);
});
test('the store is empty, and the profile only shows what is true',async()=>{
  const {storeView}=await import('../ui/views/store.mjs');const {profileView}=await import('../ui/views/profile.mjs');assert.match(storeView(),/The store is empty/);
  const html=profileView({games:[{id:'1',title:'Blur',minutes:90,lastPlayedAt:'2026-12-01T10:00:00Z'},{id:'2',title:'New',minutes:0}],social:{configured:false}});assert.match(html,/1h 30m/);assert.match(html,/>2</);assert.doesNotMatch(html,/achievement|friend|Sign in/i);
  assert.match(profileView({games:[],social:{configured:true,signedIn:true,me:{handle:'x<y',display_name:''}}}),/x&lt;y/);
});
test('Properties opens every part for a PC game, a built-in game and one that is only in the cloud',async()=>{
  const {propertiesView,TABS}=await import('../ui/views/properties.mjs');const kinds=[{id:'1',title:'Blur',exe:'C:\\Blur.exe'},{id:'1',title:'Tobu',kind:'emulated',builtin:true,platform:'gb',exe:'C:\\t.gb',saveDir:'C:\\s'},{id:'1',title:'Far',away:true,cloud:{size:5}}];
  for(const game of kinds)for(const [key] of TABS){const html=propertiesView({games:[game],selected:'1',props:key,snapshots:[],myCloud:{state:'signed-out'}});assert.match(html,/close-properties/);assert.doesNotMatch(html,/undefined|null|NaN/,`${game.title} ${key}`);}
});
