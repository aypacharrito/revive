'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createMyCloud,contentsOf,cuts,safeName,checkIndex,storageLink}=require('../src/core/my-cloud.cjs');
const md5=b=>crypto.createHash('md5').update(b).digest('hex');
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'revive-cloud-'));
/** The real server code, with storage kept in memory. */
async function world({limit=1e9,chunk=1000,trouble=()=>null}={}){
 const {createMyGames}=await import('../../cloud/lib/my-games.mjs');
 const box=new Map(),log=[];
 const client={send:async c=>{const {input}=c,kind=c.constructor.name;
  if(kind==='ListObjectsV2Command')return {Contents:[...box].filter(([k])=>k.startsWith(input.Prefix)).map(([Key,b])=>({Key,Size:b.length,ETag:`"${md5(b)}"`}))};
  if(kind==='GetObjectCommand'){const b=box.get(input.Key);if(!b)throw Object.assign(Error('x'),{name:'NoSuchKey'});return {Body:{transformToString:async()=>b.toString()}};}
  if(kind==='PutObjectCommand'){box.set(input.Key,Buffer.from(input.Body));return {};}
  if(kind==='DeleteObjectsCommand'){for(const {Key} of input.Delete.Objects)box.delete(Key);return {};}throw Error(kind);}};
 const command=name=>({[name]:class{constructor(input){this.input=input;}}})[name],s3=Object.fromEntries(['DeleteObjectsCommand','GetObjectCommand','ListObjectsV2Command','PutObjectCommand'].map(n=>[n,command(n)]));
 const server=createMyGames({s3,store:{client,Bucket:'b'},limit,sign:async(_c,cmd)=>`https://x.r2.cloudflarestorage.com/${cmd.input.Key}`});
 const user='12345678-1234-4123-8123-123456789abc';
 const fetcher=async(url,{method='GET',body,signal})=>{signal?.throwIfAborted();const key=url.pathname.slice(1);log.push(`${method} ${key}`);const bad=trouble(method,key,log);if(bad)return bad;
  if(method==='PUT'){box.set(key,Buffer.from(body));return new Response(null,{status:200});}
  const b=box.get(key);return b?new Response(b):new Response(null,{status:404});};
 const cloud=createMyCloud({api:async(action,v={})=>server[action](user,JSON.parse(JSON.stringify(v))),fetcher,pause:1,limit:()=>chunk});
 return {cloud,box,log,puts:()=>log.filter(l=>l.startsWith('PUT')).length};
}
const ID='aaaaaaaa-1111-4111-8111-111111111111';
function pcGame(files){const root=path.join(tmp(),'My Game');for(const [name,data] of Object.entries(files)){const f=path.join(root,name);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,data);}return {id:ID,title:'My Game',exe:path.join(root,'game.exe'),root};}
const sample=()=>pcGame({'game.exe':crypto.randomBytes(300),'data/big.bin':crypto.randomBytes(5300),'data/empty.txt':'',...Object.fromEntries(Array.from({length:40},(_,i)=>[`levels/${String(i).padStart(2,'0')}.dat`,crypto.randomBytes(90)]))});
const all=root=>Object.fromEntries(contentsOf({kind:'pc',exe:path.join(root,'game.exe'),root}).files.map(f=>[f.path,[f.time,md5(fs.readFileSync(path.join(root,f.path)))]]));
test('a game goes up, leaves the PC and comes back exactly the same',async()=>{
 const w=await world(),game=sample(),before=all(game.root);fs.mkdirSync(path.join(game.root,'empty folder'));let last;
 const info=await w.cloud.upload(game,{onProgress:p=>{last=p;}});assert.equal(last.bytes,last.total);assert.equal(info.size,last.total);
 assert.equal(await w.cloud.free(game),info.size);assert.equal(fs.existsSync(game.root),false);assert.deepEqual(fs.readdirSync(path.dirname(game.root)),[]);
 const back=await w.cloud.download(ID,game.root);assert.equal(back.exe,game.exe);assert.deepEqual(all(game.root),before);assert.equal(fs.existsSync(path.join(game.root,'empty folder')),true);assert.deepEqual(fs.readdirSync(path.dirname(game.root)),['My Game']);
});
test('a stopped upload sends only the rest, and a changed file sends only a little',async()=>{
 const w=await world(),game=sample(),stop=new AbortController();
 await assert.rejects(w.cloud.upload(game,{signal:stop.signal,onProgress:p=>{if(p.bytes>3000)stop.abort();}}));
 const first=w.puts();assert.ok(first>2);assert.equal((await w.cloud.list()).games.length,0,'a half game was listed');
 await w.cloud.upload(game);const total=w.puts();await w.cloud.upload(game);assert.equal(w.puts(),total,'sent something twice');
 const unique=new Set(w.log.filter(l=>l.startsWith('PUT')));assert.ok(total-unique.size<=3);
 fs.appendFileSync(path.join(game.root,'levels/00.dat'),'more');await w.cloud.upload(game);assert.ok(w.puts()-total<=5,`${w.puts()-total} parts sent for one small change`);
});
test('a stopped download goes on, and a part damaged on the disk is fetched again',async()=>{
 const w=await world(),game=sample();const before=all(game.root);await w.cloud.upload(game);const target=path.join(tmp(),'Back'),stop=new AbortController();
 await assert.rejects(w.cloud.download(ID,target,{signal:stop.signal,onProgress:p=>{if(p.bytes>3000)stop.abort();}}));assert.equal(fs.existsSync(target),false);
 const gets=w.log.length;fs.writeFileSync(path.join(target+'.revive-part','data/big.bin'),Buffer.alloc(5300));
 await w.cloud.download(ID,target);assert.deepEqual(all(target),before);assert.ok(w.log.length>gets);assert.equal(fs.existsSync(target+'.revive-part'),false);
 await assert.rejects(w.cloud.download(ID,target),/already a folder/);
});
test('nothing leaves the PC unless the cloud has these exact files',async()=>{
 const w=await world(),game=sample();await assert.rejects(w.cloud.free(game),/not in your cloud/);await w.cloud.upload(game);
 const extra=path.join(game.root,'save.dat');fs.writeFileSync(extra,'my save');await assert.rejects(w.cloud.free(game),/changed since/);fs.rmSync(extra);
 const key=[...w.box.keys()].find(k=>k.endsWith('-1000')),good=w.box.get(key);
 w.box.delete(key);await assert.rejects(w.cloud.free(game),/did not arrive/);
 w.box.set(key,Buffer.alloc(1000));await assert.rejects(w.cloud.free(game),/did not arrive/);
 assert.equal(fs.existsSync(game.exe),true);w.box.set(key,good);await w.cloud.free(game);assert.equal(fs.existsSync(game.root),false);
});
test('a dropped connection is tried again; a damaged or strange answer never lands',async()=>{
 let drops=0;const w=await world({trouble:()=>++drops%3===0?new Response(null,{status:500}):null}),game=sample(),before=all(game.root);
 await w.cloud.upload(game);const target=path.join(tmp(),'Back');await w.cloud.download(ID,target);assert.deepEqual(all(target),before);
 const x=await world({trouble:(m,k)=>m==='GET'&&k.endsWith('-1000')?new Response(Buffer.alloc(1000)):null});await x.cloud.upload(game);const bad=path.join(tmp(),'Bad');
 await assert.rejects(x.cloud.download(ID,bad),/damaged/);assert.equal(fs.existsSync(bad),false);
 for(const url of ['http://x.r2.cloudflarestorage.com/a','https://evil.example/a','https://r2.cloudflarestorage.com.evil.example/','https://a:b@x.r2.cloudflarestorage.com/'])assert.throws(()=>storageLink(url),/unknown address/);
});
test('a full cloud says so before sending anything',async()=>{const w=await world({limit:2000});await assert.rejects(w.cloud.upload(sample()),/cloud is full/);assert.equal(w.puts(),0);});
test('a cloud copy cannot write outside its folder',()=>{
 for(const name of ['../x','/x','C:/x','a/../../x','a\\..\\x','con','a/NUL.txt','x:stream','a//b','a.','a ','','a\0b','what?'])assert.equal(safeName(name),false,JSON.stringify(name));
 assert.equal(safeName('data/Level 1 (USA).dat'),true);const f=p=>({path:p,size:1,time:1});
 for(const index of [null,{version:1,files:[],dirs:[]},{version:1,files:[f('../a')],dirs:[]},{version:1,files:[f('a'),f('A')],dirs:[]},{version:1,files:[f('a')],dirs:['../b']},{version:1,files:[{path:'a',size:-1,time:1}],dirs:[]}])assert.throws(()=>checkIndex(index),/damaged/);
});
test('shared folders, links and loose games are refused',()=>{
 const game=pcGame({'game.exe':'x'});assert.throws(()=>contentsOf(game,[game.root]),/shared folder/);assert.throws(()=>contentsOf({...game,root:path.parse(game.root).root}),/shared folder/);
 assert.throws(()=>contentsOf({...game,root:tmp()}),/has the game in it/);assert.throws(()=>contentsOf({...game,exe:game.exe+'x'}),/not on this PC/);
 fs.symlinkSync(os.tmpdir(),path.join(game.root,'link'));assert.throws(()=>contentsOf(game),/linked folders/);
});
test('a console game brings its own files and leaves its neighbours alone',async()=>{
 const dir=tmp();fs.writeFileSync(path.join(dir,'Disc.cue'),'FILE "Disc 1.bin" BINARY\n  TRACK 01 MODE1/2352\nFILE "Disc 2.bin" BINARY\n');for(const n of ['Disc 1.bin','Disc 2.bin','Other.bin'])fs.writeFileSync(path.join(dir,n),n);
 const game={id:ID,title:'Disc',kind:'emulated',platform:'psx',exe:path.join(dir,'Disc.cue'),root:dir},w=await world();
 assert.deepEqual(contentsOf(game).files.map(f=>f.path),['Disc 1.bin','Disc 2.bin','Disc.cue']);await w.cloud.upload(game);await w.cloud.free(game);assert.deepEqual(fs.readdirSync(dir),['Other.bin']);
 fs.writeFileSync(path.join(dir,'Bad.cue'),'FILE "../../secret" BINARY');assert.throws(()=>contentsOf({...game,exe:path.join(dir,'Bad.cue')}),/outside its folder/);
});
test('saves go up and come back; the cuts cover every byte once',async()=>{
 const w=await world(),game=sample();await w.cloud.upload(game);const kept=await w.cloud.sendSave(ID,Buffer.from('level 3'));assert.equal((await w.cloud.readSave(ID,kept)).toString(),'level 3');
 for(let n=0;n<300;n++){const files=Array.from({length:1+n%30},(_,i)=>({path:`f${n}-${i}`,size:crypto.randomInt(0,400)}));let at=0;for(const c of cuts(files,100)){assert.equal(c.start,at);assert.ok(c.size>0&&c.size<=100);at+=c.size;}assert.equal(at,files.reduce((a,f)=>a+f.size,0));}
});
