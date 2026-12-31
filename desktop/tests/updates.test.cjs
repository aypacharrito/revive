'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeProgress, transition, isSafeRestart } = require('../src/core/update-policy.cjs');
test('update percent is bounded and supports unknown lengths', () => {
  assert.deepEqual(normalizeProgress({transferred:75,total:100,bytesPerSecond:20}), {percent:75,transferred:75,total:100,bytesPerSecond:20});
  assert.equal(normalizeProgress({percent:230}).percent,100);
  assert.equal(normalizeProgress({percent:-30}).percent,0);
});
test('downloaded state records version and ready-to-install status', () => {
  const initial = {phase:'current',version:'0.4.0',progress:null};
  const checking=transition(initial,'checking');
  const available=transition(checking,'available',{version:'0.5.0'});
  const transferring=transition(available,'downloading',{transferred:1024,total:2048});
  const ready=transition(transferring,'ready',{version:'0.5.0'});
  assert.equal(ready.phase,'ready');assert.equal(ready.version,'0.5.0');assert.equal(ready.progress.percent,100);
});
test('errors are bounded and do not embed multiline log floods', () => {
  assert.equal(transition({phase:'checking'},'error',{message:'x'.repeat(800)}).message.length,220);
});
test('never restart into installation while a game is still running', () => {
  assert.equal(isSafeRestart(1,'ready'),false);
  assert.equal(isSafeRestart(0,'downloading'),false);
  assert.equal(isSafeRestart(0,'ready'),true);
});
test('packaged updates use explicitly configured GitHub owner and NSIS per-user installer', () => {
  const pkg=require('../package.json');
  assert.deepEqual(pkg.build.publish[0],{provider:'github',owner:'aypacharrito',repo:'revive',releaseType:'release'});
  assert.equal(pkg.build.nsis.perMachine,false);
  assert.equal(pkg.build.nsis.oneClick,true);
  assert.equal(pkg.dependencies['electron-updater'] !== undefined,true);
});
test('preload exposes update status, check and restart methods', () => {
  const fs=require('node:fs');const preload=fs.readFileSync(require('node:path').join(__dirname,'../src/preload.cjs'),'utf8');
  for(const name of ['updateStatus','checkUpdates','installUpdate','onUpdateState'])assert.match(preload,new RegExp(name+':'));
});

const {EventEmitter} = require('node:events');
const {createUpdateService} = require('../src/update-service.cjs');
test('simulated packaged app downloads update and defers install while game is running',async()=>{
  const updater=new EventEmitter();const events=[];const sessions=new Set([123]);
  updater.checkForUpdates=async()=>{
    updater.emit('checking-for-update');
    updater.emit('update-available',{version:'0.4.1'});
    updater.emit('download-progress',{transferred:75,total:100,bytesPerSecond:200});
    updater.emit('update-downloaded',{version:'0.4.1'});
  };
  let installations=0;updater.quitAndInstall=()=>{installations++};
  const service=createUpdateService({app:{isPackaged:true,getVersion:()=> '0.4.0'},platform:'win32',injectedUpdater:updater,emit:s=>events.push(s),sessions});
  await service.check();
  assert.equal(service.status().phase,'ready');
  assert.equal(service.status().progress.percent,100);
  assert.deepEqual(events.map(x=>x.phase),['checking','available','downloading','ready']);
  assert.throws(()=>service.installNow(),/Close your running games/);
  assert.equal(installations,0);
  sessions.clear();
  service.stop();
});
test('source mode has no automatic network or installation attempts',async()=>{
  const svc=createUpdateService({app:{isPackaged:false,getVersion:()=> '0.4.0'},platform:'win32',emit:()=>{throw Error('unexpected')},sessions:new Set()});
  await svc.check();
  svc.start();
  assert.equal(svc.status().phase,'development');
  assert.throws(()=>svc.installNow(),/No fully downloaded/);
  svc.stop();
});
test('a signed-in person gets updates with their sign-in, and signing out goes back without it',async()=>{
  const updater=new EventEmitter(),feeds=[];let feed={url:'https://revive.akroven.app/api/release/',token:'T'};updater.setFeedURL=value=>feeds.push(value);updater.checkForUpdates=async()=>{};
  const service=createUpdateService({app:{isPackaged:true,getVersion:()=>'1.0.0'},platform:'win32',injectedUpdater:updater,emit(){},sessions:new Set(),signedInFeed:async()=>{if(feed instanceof Error)throw feed;return feed;}});
  await service.check();assert.deepEqual(feeds,[{provider:'generic',url:feed.url}]);assert.deepEqual(updater.requestHeaders,{Authorization:'Bearer T'});
  feed=Error('offline');await service.check();assert.equal(feeds[1].provider,'github');assert.equal(updater.requestHeaders,null);
  await service.check();assert.equal(feeds.length,2);
});
test('without a sign-in the feed that came with the app stays',async()=>{
  const updater=new EventEmitter();updater.setFeedURL=()=>assert.fail('the feed changed');let checks=0;updater.checkForUpdates=async()=>{checks++;};
  await createUpdateService({app:{isPackaged:true,getVersion:()=>'1.0.0'},platform:'win32',injectedUpdater:updater,emit(){},sessions:new Set()}).check();assert.equal(checks,1);
});
test('the sign-in is dropped when the site points to another host',()=>{
  const {HttpExecutor}=require('builder-util-runtime');const next=HttpExecutor.prepareRedirectUrlOptions('https://release-assets.githubusercontent.com/file?x=1',{protocol:'https:',hostname:'revive.akroven.app',path:'/api/release/latest.yml',headers:{authorization:'Bearer T',Authorization:'Bearer T'}});
  assert.equal(next.hostname,'release-assets.githubusercontent.com');assert.equal(Object.keys(next.headers||{}).some(name=>/authorization/i.test(name)),false);
});
