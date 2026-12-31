// Short-lived server state kept as tiny objects in REVIVE's own private R2 bucket:
// who is online (presence/) and how much AI allowance is used (usage/).
// Each player and each counter reuses one fixed key, so nothing piles up.
import {GetObjectCommand,HeadObjectCommand,PutObjectCommand} from '@aws-sdk/client-s3';
import {PRESENCE_SECONDS,presenceKey} from './presence.mjs';

const status=error=>error?.$metadata?.httpStatusCode;
const missing=error=>status(error)===404||['NoSuchKey','NotFound'].includes(error?.name);
// Someone else wrote the same counter first: 412 (changed), 409 (written at the same moment).
const conflict=error=>[409,412].includes(status(error));

export async function markOnline({client,Bucket},userId){
 await client.send(new PutObjectCommand({Bucket,Key:presenceKey(userId),Body:'1',ContentType:'text/plain'}));
}
export async function isOnline({client,Bucket},userId,now=Date.now()){
 try{
  const head=await client.send(new HeadObjectCommand({Bucket,Key:presenceKey(userId)}));
  return now-new Date(head.LastModified).getTime()<PRESENCE_SECONDS*1000;
 }catch(error){if(missing(error))return false;throw error;}
}

// Adds one use to a counter unless it already reached its limit in this time window.
// Conditional writes make this safe when several requests arrive together.
export async function takeOne({client,Bucket},Key,window,limit,{tries=6}={}){
 for(let attempt=0;attempt<tries;attempt++){
  let count=0,condition={IfNoneMatch:'*'};
  try{
   const file=await client.send(new GetObjectCommand({Bucket,Key}));
   const saved=JSON.parse(await file.Body.transformToString());
   condition={IfMatch:file.ETag};
   if(saved.window===window&&Number.isSafeInteger(saved.count)&&saved.count>=0)count=saved.count;
  }catch(error){if(!missing(error))throw error;}
  if(count>=limit)return false;
  try{
   await client.send(new PutObjectCommand({Bucket,Key,Body:JSON.stringify({window,count:count+1}),ContentType:'application/json',...condition}));
   return true;
  }catch(error){if(!conflict(error))throw error;}
  await new Promise(done=>setTimeout(done,20+Math.random()*60*(attempt+1)));
 }
 throw Error('Usage counter is busy');
}
