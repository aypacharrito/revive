'use strict';
/** Revive's real cloud code with its storage kept in memory, so tests never touch a real account. */
const path=require('node:path'),crypto=require('node:crypto'),http=require('node:http'),{pathToFileURL}=require('node:url');
const md5=b=>crypto.createHash('md5').update(b).digest('hex');
async function memoryCloud({limit=1e9,trouble=()=>null}={}){
 const {createMyGames}=await import(pathToFileURL(path.join(__dirname,'../../../cloud/lib/my-games.mjs')));
 const box=new Map(),log=[];
 const s3=Object.fromEntries(['DeleteObjectsCommand','GetObjectCommand','ListObjectsV2Command','PutObjectCommand'].map(name=>[name,class{constructor(input){this.name=name;this.input=input;}}]));
 const client={send:async({name,input})=>{
  if(name==='ListObjectsV2Command')return {Contents:[...box].filter(([k])=>k.startsWith(input.Prefix)).map(([Key,b])=>({Key,Size:b.length,ETag:`"${md5(b)}"`}))};
  if(name==='GetObjectCommand'){const b=box.get(input.Key);if(!b)throw Object.assign(Error('x'),{name:'NoSuchKey'});return {Body:{transformToString:async()=>b.toString()}};}
  if(name==='PutObjectCommand')box.set(input.Key,Buffer.from(input.Body));else for(const {Key} of input.Delete.Objects)box.delete(Key);return {};}};
 const server=createMyGames({s3,store:{client,Bucket:'b'},limit,sign:async(_c,cmd)=>`https://x.r2.cloudflarestorage.com/${cmd.input.Key}`});
 const fetcher=async(url,{method='GET',body,signal}={})=>{signal?.throwIfAborted();const key=url.pathname.slice(1);log.push(`${method} ${key}`);const bad=trouble(method,key,log);if(bad)return bad;
  if(method==='PUT'){box.set(key,Buffer.from(body));return new Response(null,{status:200});}
  const b=box.get(key);return b?new Response(b):new Response(null,{status:404});};
 /** The same over a local port, for the whole app. */
 async function serve(user){
  const slow={ms:0},app=http.createServer(async(req,res)=>{
   const chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks),[,host,...rest]=req.url.split('/'),route='/'+rest.join('/').split('?')[0];
   const json=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
   if(host==='x.r2.cloudflarestorage.com'){await new Promise(d=>setTimeout(d,slow.ms));const answer=await fetcher(new URL('https://x'+route),{method:req.method,body});res.writeHead(answer.status);return res.end(Buffer.from(await answer.arrayBuffer()));}
   if(route==='/api/client-config')return json(200,{network:'REVIVE',version:1,social:{url:'https://sample.supabase.co',anonKey:'sb_publishable_'+'T'.repeat(30)}});
   if(route==='/auth/v1/token')return json(200,{access_token:'A'.repeat(30),refresh_token:'R'.repeat(30),expires_in:3600,user:{id:user,email:'player@example.com'}});
   if(route==='/rest/v1/profiles')return json(200,[{id:user,handle:'player',display_name:'Player'}]);
   if(route==='/api/my-games'){const {action,...v}=JSON.parse(body);if(req.headers.authorization!=='Bearer '+'A'.repeat(30))return json(401,{error:'Sign in first.'});try{return json(200,await server[action](user,v));}catch(e){return json(e.status||503,{error:e.message});}}
   json(200,[]);});
  await new Promise(done=>app.listen(0,'127.0.0.1',done));
  return {port:app.address().port,slow,close:()=>app.close()};
 }
 return {box,log,server,fetcher,serve};
}
module.exports={memoryCloud};
