// A person's own games, kept for them alone in REVIVE's private bucket.
// Everything lives under private/<account>/<game>/. A game is cut into parts named after their contents, so an upload
// that stopped goes on where it left off, and only the account that is signed in can ever be given a link.
import {ID_PATTERN} from './presence.mjs';
export const PART_LIMIT=64*1024*1024,ROOT='private/',MAX_PARTS=8000,LINK_SECONDS=3600;
const HASH=/^[0-9a-f]{64}$/,MD5=/^[0-9a-f]{32}$/,SAVES_KEPT=5;
export const fail=(status,message)=>Object.assign(Error(message),{status});
export function limitBytes(env=process.env){const gb=Number(env.PRIVATE_CLOUD_GB??100);return Number.isFinite(gb)&&gb>0?gb*1e9:0;}
/** Storage is paid for by the owner, so only the accounts named on the server may use it. */
export function allowed(user,env=process.env){
 const names=String(env.PRIVATE_CLOUD_ACCOUNTS||'').split(',').map(item=>item.trim().toLowerCase()).filter(Boolean);
 return names.includes(user.id.toLowerCase())||Boolean(user.email&&user.confirmed&&names.includes(user.email.toLowerCase()));
}
export function cleanPart(part){
 if(!HASH.test(part?.sha256||'')||!MD5.test(part?.md5||'')||!Number.isSafeInteger(part?.size)||part.size<1||part.size>PART_LIMIT)throw fail(400,'Invalid part');
 return {sha256:part.sha256,md5:part.md5,size:part.size};
}
const text=(value,max)=>typeof value==='string'&&value.length<=max?value:null;
const folderOf=(user,id)=>{if(!ID_PATTERN.test(user)||!ID_PATTERN.test(id||''))throw fail(400,'Invalid game');return `${ROOT}${user}/${id.toLowerCase()}/`;};
const partKey=(folder,part)=>`${folder}parts/${part.sha256}-${part.size}`;
const sum=items=>items.reduce((total,item)=>total+item.size,0);

/** `s3` holds the storage commands, so this file runs without any package. */
export function createMyGames({store,sign,limit,s3}){
 const {DeleteObjectsCommand,GetObjectCommand,ListObjectsV2Command,PutObjectCommand}=s3;
 async function listAll({client,Bucket},Prefix){
  const found=[];let ContinuationToken;
  do{const page=await client.send(new ListObjectsV2Command({Bucket,Prefix,ContinuationToken}));found.push(...page.Contents||[]);ContinuationToken=page.IsTruncated?page.NextContinuationToken:undefined;}while(ContinuationToken);
  return found.map(item=>({key:item.Key,size:Number(item.Size)||0,etag:String(item.ETag||'').replace(/"/g,'')}));
 }
 const readJson=async({client,Bucket},Key)=>{try{return JSON.parse(await (await client.send(new GetObjectCommand({Bucket,Key}))).Body.transformToString());}catch(error){if(error?.$metadata?.httpStatusCode===404||error?.name==='NoSuchKey')return null;throw error;}};
 const writeJson=({client,Bucket},Key,value)=>client.send(new PutObjectCommand({Bucket,Key,Body:JSON.stringify(value),ContentType:'application/json'}));
 async function removeKeys({client,Bucket},keys){
  for(let at=0;at<keys.length;at+=1000){const result=await client.send(new DeleteObjectsCommand({Bucket,Delete:{Quiet:true,Objects:keys.slice(at,at+1000).map(Key=>({Key}))}}));if(result.Errors?.length)throw Error('Some parts could not be removed');}
 }
 const usage=async()=>sum(await listAll(store,ROOT));
 const inPlace=(objects,folder,parts)=>{const have=new Map(objects.map(item=>[item.key,item]));return parts.filter(part=>{const item=have.get(partKey(folder,part));return !(item&&item.size===part.size&&item.etag===part.md5);});};
 // Nothing that a finished game or a kept save still needs is ever swept.
 async function sweep(folder,game,saves){
  const needed=new Set([...(game?[game.index,...game.parts]:[]),...saves].map(part=>partKey(folder,part)));
  await removeKeys(store,(await listAll(store,`${folder}parts/`)).map(item=>item.key).filter(key=>!needed.has(key)));
 }
 return {
  async list(user){
   const all=await listAll(store,`${ROOT}${user}/`),names=all.filter(item=>item.key.endsWith('/game.json')).map(item=>item.key);
   const games=(await Promise.all(names.map(async key=>{const game=await readJson(store,key);if(!game)return null;const saves=await readJson(store,key.replace(/game\.json$/,'saves.json'));return {...game,parts:game.parts.length,saves:saves?.list||[]};}))).filter(Boolean);
   return {games,used:await usage(),limit};
  },
  /** Which parts are there already, so a stopped upload sends only the rest. */
  async have(user,{id}){const folder=folderOf(user,id);return {parts:(await listAll(store,`${folder}parts/`)).map(item=>({name:item.key.slice(folder.length+6),md5:item.etag}))};},
  async room(user,{id,size}){
   if(!Number.isSafeInteger(size)||size<1)throw fail(400,'Invalid size');
   const own=sum(await listAll(store,folderOf(user,id))),used=await usage();
   if(used-own+size>limit)throw fail(413,'Your cloud is full. Remove a game from it first.');
   return {used,limit};
  },
  async upload(user,{id,part}){
   const clean=cleanPart(part),folder=folderOf(user,id);
   const url=await sign(store.client,new PutObjectCommand({Bucket:store.Bucket,Key:partKey(folder,clean),ContentLength:clean.size,ContentMD5:Buffer.from(clean.md5,'hex').toString('base64')}),{expiresIn:LINK_SECONDS,unhoistableHeaders:new Set(['content-md5']),signableHeaders:new Set(['host','content-length','content-md5'])});
   return {url};
  },
  async finish(user,{id,game}){
   const folder=folderOf(user,id),title=text(game?.title,100);
   if(!title||!Array.isArray(game.parts)||!game.parts.length||game.parts.length>MAX_PARTS)throw fail(400,'Invalid game');
   const index=cleanPart(game.index),parts=game.parts.map(cleanPart);
   const missing=inPlace(await listAll(store,`${folder}parts/`),folder,[index,...parts]);
   // Two PCs can upload at once, so the space is counted again before the game is kept.
   if(await usage()>limit)throw fail(413,'Your cloud is full. Remove a game from it first.');
   if(missing.length)throw Object.assign(fail(409,'Some of this game did not arrive. Upload it again to finish.'),{missing:missing.length});
   const saved={id:id.toLowerCase(),title,kind:game.kind==='emulated'?'emulated':'pc',platform:text(game.platform,20),compatibilityId:text(game.compatibilityId,60),entry:text(game.entry,800),files:Number(game.files)||0,size:sum(parts),index,parts,updatedAt:new Date().toISOString()};
   await writeJson(store,`${folder}game.json`,saved);
   await sweep(folder,saved,(await readJson(store,`${folder}saves.json`))?.list||[]);
   return {...saved,parts:parts.length};
  },
  async download(user,{id,save}){
   const folder=folderOf(user,id),game=await readJson(store,`${folder}game.json`);
   if(!game)throw fail(404,'This game is not in your cloud.');
   if(save){const item=((await readJson(store,`${folder}saves.json`))?.list||[]).find(entry=>entry.sha256===save);if(!item)throw fail(404,'This save is not in your cloud.');return {part:item,url:await this.link(folder,item)};}
   return {game,url:await this.link(folder,game.index)};
  },
  link:(folder,part)=>sign(store.client,new GetObjectCommand({Bucket:store.Bucket,Key:partKey(folder,part)}),{expiresIn:LINK_SECONDS}),
  async part(user,{id,part}){return {url:await this.link(folderOf(user,id),cleanPart(part))};},
  async save(user,{id,part}){
   const folder=folderOf(user,id),clean=cleanPart(part);
   const game=await readJson(store,`${folder}game.json`);if(!game)throw fail(404,'This game is not in your cloud.');
   if(inPlace(await listAll(store,`${folder}parts/`),folder,[clean]).length)throw fail(409,'The save did not arrive. It will be sent again.');
   const old=(await readJson(store,`${folder}saves.json`))?.list||[];
   const list=[{...clean,at:new Date().toISOString()},...old.filter(item=>item.sha256!==clean.sha256)].slice(0,SAVES_KEPT);
   await writeJson(store,`${folder}saves.json`,{list});
   return {list};
  },
  async remove(user,{id}){
   const folder=folderOf(user,id),keys=(await listAll(store,folder)).map(item=>item.key);
   // The list entry goes first: if this stops halfway, a half-removed game is never offered.
   const first=keys.filter(key=>key.endsWith('/game.json'));await removeKeys(store,first);await removeKeys(store,keys.filter(key=>!first.includes(key)));
   return {removed:true};
  }
 };
}
