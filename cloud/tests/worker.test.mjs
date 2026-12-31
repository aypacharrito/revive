// Runs the built Worker in Cloudflare's own runtime. Storage, accounts, GitHub and OpenAI are local stand-ins.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {Miniflare,Response} from 'miniflare';

const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const me='12345678-1234-4123-8123-123456789abc',friend='12345678-1234-4123-8123-123456789def',stranger='12345678-1234-4123-8123-123456789aaa';
const tokens={['A'.repeat(30)]:me,['B'.repeat(30)]:friend};
const as=id=>({Authorization:'Bearer '+Object.keys(tokens).find(key=>tokens[key]===id)});
const secrets={OPENAI_API_KEY:'sk-SECRETVALUE',R2_ACCOUNT_ID:'a'.repeat(32),R2_ACCESS_KEY_ID:'keyid',R2_SECRET_ACCESS_KEY:'SECRETVALUE',R2_BUCKET:'games',
 SUPABASE_URL:'https://sample.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_TESTKEY_LONG_ENOUGH',REVIVE_OWNER_TOKEN:'OWNER-SECRETVALUE-123456789',REVIVE_AI_REQUESTS_PER_HOUR:'3',REVIVE_COVERS_PER_HOUR:'2'};
const bucket=new Map(),outside=[];
let storageDown=false;
const put=(key,body,at=Date.now())=>bucket.set(key,{body,at,etag:`"${createHash('md5').update(body).digest('hex')}"`});
const xml=(status,body)=>new Response(body,{status,headers:{'Content-Type':'application/xml'}});

async function outboundService(request){
 const url=new URL(request.url);outside.push(`${request.method} ${url.host}${url.pathname}`);
 if(url.host.endsWith('.r2.cloudflarestorage.com')){
  if(storageDown)return xml(403,'<Error><Code>AccessDenied</Code></Error>');
  assert.match(request.headers.get('authorization')||'',/^AWS4-HMAC-SHA256 Credential=keyid\//);
  const key=decodeURIComponent(url.host.startsWith('games.')?url.pathname.slice(1):url.pathname.replace(/^\/games\/?/,''));
  if(request.method==='GET'&&url.searchParams.has('list-type')){
   const keys=[...bucket.keys()].filter(item=>item.startsWith(url.searchParams.get('prefix')));
   return xml(200,`<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>${keys.map(item=>`<Contents><Key>${item}</Key></Contents>`).join('')}</ListBucketResult>`);
  }
  const saved=bucket.get(key);
  if(request.method==='PUT'){
   const body=await request.text(),match=request.headers.get('if-match'),none=request.headers.get('if-none-match');
   const now=bucket.get(key);
   if(none==='*'&&now||match&&now?.etag!==match)return xml(412,'<Error><Code>PreconditionFailed</Code></Error>');
   put(key,body);return new Response(null,{status:200,headers:{ETag:bucket.get(key).etag}});
  }
  if(!saved)return xml(404,request.method==='HEAD'?null:'<Error><Code>NoSuchKey</Code></Error>');
  return new Response(request.method==='HEAD'?null:saved.body,{status:200,headers:{ETag:saved.etag,'Last-Modified':new Date(saved.at).toUTCString(),'Content-Length':String(saved.size??Buffer.byteLength(saved.body))}});
 }
 if(url.host==='sample.supabase.co'){
  if(request.headers.get('authorization')==='Bearer '+'R'.repeat(30))return new Response(null,{status:302,headers:{Location:'https://attacker.example/'}});
  const id=tokens[(request.headers.get('authorization')||'').slice(7)];
  if(!id)return Response.json({},{status:401});
  if(url.pathname==='/auth/v1/user')return Response.json({id});
  if(url.pathname==='/rest/v1/friend_requests')return Response.json([{sender_id:me,recipient_id:friend,status:'accepted'},{sender_id:stranger,recipient_id:me,status:'pending'}]);
 }
 if(url.host==='api.github.com')return Response.json([{tag_name:'v1',assets:[{name:'REVIVE-Setup-1.4.0.exe',size:9e7,browser_download_url:'https://github.com/aypacharrito/revive/releases/download/v1/REVIVE-Setup-1.4.0.exe'}]}]);
 if(url.host==='api.openai.com'){
  assert.equal(request.headers.get('authorization'),'Bearer sk-SECRETVALUE');
  if(url.pathname==='/v1/images/generations')return Response.json({data:[{b64_json:'QUJD'}]});
  return Response.json({id:'r',object:'response',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'Looks fine',annotations:[]}]}]});
 }
 return new Response('unexpected',{status:599});
}
let mf,bare;
const start=bindings=>new Miniflare({modules:[{type:'ESModule',path:path.join(root,'dist/index.js')}],modulesRoot:path.join(root,'dist'),bindings,outboundService,
 compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,
 assets:{directory:path.join(root,'public'),binding:'ASSETS',routerConfig:{invoke_user_worker_ahead_of_assets:true,has_user_worker:true}}});
let config;
test.before(()=>{execFileSync(process.execPath,['scripts/build-worker.mjs'],{cwd:root});config=JSON.parse(readFileSync(path.join(root,'dist/wrangler.json')));mf=start(secrets);bare=start({});});
test.after(async()=>{await mf?.dispose();await bare?.dispose();});
const call=(route,init,app=mf)=>app.dispatchFetch('https://revive.akroven.app'+route,init);
const post=(route,body,headers={})=>call(route,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});

test('website, /download and its headers are served',async()=>{
 const home=await call('/');assert.equal(home.status,200);
 assert.equal(await home.text(),readFileSync(path.join(root,'public/index.html'),'utf8'));
 assert.equal(home.headers.get('x-content-type-options'),'nosniff');
 assert.match(home.headers.get('content-security-policy'),/frame-ancestors 'self'/);
 const download=await call('/download');assert.equal(download.status,200);assert.match(await download.text(),/id="installer-link"/);
 assert.equal((await call('/no-such-page')).status,404);
});
test('only the known API routes answer',async()=>{
 for(const route of ['/api','/api/','/api/nope','/api/constructor','/api/../lib/r2.mjs','/api/__proto__'])assert.equal((await call(route)).status,404,route);
 for(const [route,method] of [['health','POST'],['client-config','POST'],['catalog','POST'],['diagnose','GET'],['artwork','GET'],['code-review','GET'],['presence','DELETE']])
  assert.equal((await call('/api/'+route,{method})).status,405,route);
});
test('health and client settings never reveal secrets',async()=>{
 const health=await call('/api/health'),text=await health.text();
 assert.deepEqual(JSON.parse(text).services,{r2:true,presence:true,supabase:true,ai:true});assert.equal(text.includes('SECRETVALUE'),false);
 const settings=await call('/api/client-config'),body=await settings.text();
 assert.equal(settings.headers.get('access-control-allow-origin'),'*');assert.equal(body.includes('SECRETVALUE'),false);
 const data=JSON.parse(body);assert.equal(data.catalogUrl,'https://revive.akroven.app');assert.equal(data.social.url,'https://sample.supabase.co');
});
test('a new site without settings stays up and says what is missing',async()=>{
 assert.equal((await call('/',{},bare)).status,200);
 assert.deepEqual((await (await call('/api/health',{},bare)).json()).services,{r2:false,presence:false,supabase:false,ai:false});
 assert.equal((await (await call('/api/client-config',{},bare)).json()).social,null);
 for(const route of ['catalog','presence','friend-catalog'])assert.equal((await call('/api/'+route,{},bare)).status,503,route);
});
test('online status is shown to accepted friends only and expires',async()=>{
 assert.equal((await call('/api/presence',{method:'POST'})).status,401);
 assert.equal((await call('/api/presence',{method:'POST',headers:{Authorization:'Bearer '+'Z'.repeat(30)}})).status,401);
 const ask=async()=>(await (await call(`/api/presence?users=${friend},${stranger}`,{headers:as(me)})).json()).online;
 assert.deepEqual(await ask(),{[friend]:false});
 const mark=await call('/api/presence',{method:'POST',headers:as(friend)});assert.deepEqual(await mark.json(),{ok:true,expiresIn:110});
 assert.deepEqual(await ask(),{[friend]:true});
 put(`presence/${friend}`,'1',Date.now()-130000);assert.deepEqual(await ask(),{[friend]:false});
});
test('a redirecting account server is refused and never followed',async()=>{
 const headers={Authorization:'Bearer '+'R'.repeat(30)};
 assert.equal((await call('/api/presence',{method:'POST',headers})).status,401);assert.equal((await call('/api/friend-catalog',{headers})).status,401);
 assert.equal(outside.some(line=>line.includes('attacker')),false);
});
test('storage trouble is reported, not shown as offline or unlimited',async()=>{
 storageDown=true;
 try{
  assert.equal((await call(`/api/presence?users=${friend}`,{headers:as(me)})).status,503);
  outside.length=0;assert.notEqual((await post('/api/diagnose',{report:{title:'Blur'}},as(friend))).status,200);
  assert.equal(outside.some(line=>line.includes('openai')),false);
 }finally{storageDown=false;}
});
test('game catalog lists published games and signs a private download link',async()=>{
 const sha256='c'.repeat(64),objectKey=`packages/tiny-game/${sha256}/tiny.zip`;
 put('catalog/tiny-game.json',JSON.stringify({id:'tiny-game',title:'Tiny',filename:'tiny.zip',sha256,bytes:3,rights:'original',objectKey}));
 put('catalog/broken.json','{oops');put(objectKey,'abc');
 const {games}=await (await call('/api/catalog')).json();assert.deepEqual(games.map(game=>game.id),['tiny-game']);assert.equal('objectKey' in games[0],false);
 const link=await (await call('/api/catalog-download?id=tiny-game')).json();
 assert.match(link.url,/^https:\/\/.*r2\.cloudflarestorage\.com\/.*X-Amz-Signature=/);assert.equal(link.url.includes('SECRETVALUE'),false);
 assert.equal((await call('/api/catalog-download?id=../x')).status,400);assert.equal((await call('/api/catalog-download?id=missing-game')).status,404);
});
test('private games reach their owner’s friends only',async()=>{
 const id=`f-${me.replaceAll('-','')}-shared`,sha256='d'.repeat(64),objectKey=`friend-packages/${me}/${id}/${sha256}/shared.zip`;
 put(`friend-catalog/${me}/${id}.json`,JSON.stringify({id,title:'Shared',filename:'shared.zip',sha256,bytes:3,visibility:'friends',ownerId:me,objectKey}));put(objectKey,'abc');
 assert.equal((await call('/api/friend-catalog')).status,401);
 assert.deepEqual((await (await call('/api/friend-catalog',{headers:as(friend)})).json()).games.map(game=>game.id),[id]);
 assert.equal((await call('/api/catalog-download?id='+id)).status,401);
 assert.equal((await call('/api/catalog-download?id='+id,{headers:as(friend)})).status,200);
});
test('AI help keeps its hourly limit, even for requests at the same moment',async()=>{
 const results=await Promise.all(Array.from({length:6},()=>post('/api/diagnose',{report:{title:'Blur'}},as(me)).then(r=>r.status)));
 assert.equal(results.filter(status=>status===200).length<=3,true);
 for(let i=0;i<4;i++)await post('/api/diagnose',{report:{title:'Blur'}},as(me));
 assert.equal((await post('/api/diagnose',{report:{title:'Blur'}},as(me))).status,429);
 assert.equal(JSON.parse(bucket.get(`usage/ai/user/${me}.json`).body).count,3);
 assert.equal((await post('/api/diagnose',{report:{title:'Blur'}})).status,401);
 const other=await post('/api/diagnose',{report:{title:'Blur'}},as(friend));assert.equal(other.status,200);assert.equal((await other.json()).advice,'Looks fine');
});
test('covers have their own limit',async()=>{
 const cover=()=>post('/api/artwork',{title:'Blur'},as(me));
 assert.deepEqual(await (await cover()).json(),{image:'QUJD',source:'AI generated cover'});assert.equal((await cover()).status,200);assert.equal((await cover()).status,429);
 assert.equal((await post('/api/artwork',{title:''},as(me))).status,400);
});
test('source review needs the owner token',async()=>{
 const files=[{path:'a.js',content:'1'}];
 assert.equal((await post('/api/code-review',{files})).status,401);
 const ok=await post('/api/code-review',{files},{Authorization:'Bearer '+secrets.REVIVE_OWNER_TOKEN});assert.equal(ok.status,200);assert.equal((await ok.json()).review,'Looks fine');
});
test('bad or huge requests are refused',async()=>{
 assert.equal((await call('/api/diagnose',{method:'POST',headers:{'Content-Type':'application/json',...as(me)},body:'{oops'})).status,400);
 assert.equal((await call('/api/diagnose',{method:'POST',headers:as(me),body:'x'.repeat(1100000)})).status,413);
});
test('installer comes from GitHub, donations stay off until set, and Vercel and Upstash are never contacted',async()=>{
 assert.equal((await (await call('/api/installer')).json()).release.tag_name,'v1');
 assert.deepEqual(await (await call('/api/donation-config')).json(),{enabled:false,url:''});
 assert.equal(outside.some(line=>/vercel|upstash/i.test(line)),false);
 assert.doesNotMatch(readFileSync(path.join(root,'dist/index.js'),'utf8'),/vercel\.app|upstash/i);
});
