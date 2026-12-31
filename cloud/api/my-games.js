import {DeleteObjectsCommand,GetObjectCommand,ListObjectsV2Command,PutObjectCommand} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
import {r2Config} from '../lib/r2.mjs';
import {createMyGames,allowed,limitBytes} from '../lib/my-games.mjs';
const ACTIONS=['list','have','room','upload','finish','download','part','save','remove'];
async function account(req){
 const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key||new URL(url).protocol!=='https:')throw Object.assign(Error('Your cloud is not set up yet.'),{status:503});
 const auth=String(req.headers.authorization||'');
 if(!/^Bearer [A-Za-z0-9._~+/=-]{20,9000}$/.test(auth))throw Object.assign(Error('Sign in first.'),{status:401});
 const answer=await fetch(`${new URL(url).origin}/auth/v1/user`,{headers:{apikey:key,Authorization:auth},signal:AbortSignal.timeout(9000),redirect:'manual'});
 if(!answer.ok)throw Object.assign(Error('Sign in first.'),{status:401});
 const user=await answer.json();
 if(!/^[0-9a-f-]{36}$/i.test(user?.id||''))throw Object.assign(Error('Sign in first.'),{status:401});
 return {id:user.id.toLowerCase(),email:typeof user.email==='string'?user.email:'',confirmed:Boolean(user.email_confirmed_at)};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'POST required'});
 try{
  const user=await account(req);
  if(!allowed(user))return res.status(403).json({error:'This account has no private cloud.'});
  let store;try{store=r2Config();}catch{return res.status(503).json({error:'Your cloud is not set up yet.'});}
  const {action,...values}=req.body&&typeof req.body==='object'?req.body:{};
  if(!ACTIONS.includes(action))return res.status(400).json({error:'Unknown action'});
  return res.status(200).json(await createMyGames({store,sign:getSignedUrl,limit:limitBytes(),s3:{DeleteObjectsCommand,GetObjectCommand,ListObjectsV2Command,PutObjectCommand}})[action](user.id,values));
 }catch(error){
  if(!error.status)console.error('REVIVE cloud error',error?.name||'Error');
  return res.status(error.status||503).json({error:error.status?error.message:'Your cloud did not answer. Try again.'});
 }
}
