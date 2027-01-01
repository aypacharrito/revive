'use strict';
/** The code of Revive's own cloud server (not in use while Google Drive is the cloud) with its storage kept in memory, so tests never touch a real account. */
const path=require('node:path'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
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
 return {box,log,server,fetcher};
}
module.exports={memoryCloud};
