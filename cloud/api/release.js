import {account,named} from '../lib/account.mjs';
import {newestInstaller,releaseFile} from '../lib/release.mjs';
// /api/release/installer answers the website. /api/release/<file> is where installed copies look for updates.
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(!['GET','HEAD'].includes(req.method))return res.status(405).json({error:'GET required'});
 try{
  if(!named(await account(req),process.env.REVIVE_PEOPLE,process.env.PRIVATE_CLOUD_ACCOUNTS))return res.status(403).json({error:'This account can’t download REVIVE yet. Ask the person who runs it to add your email.'});
  if(req.path==='installer')return res.status(200).json(await newestInstaller());
  res.setHeader('Location',await releaseFile(req.path));
  return res.status(302).end();
 }catch(error){
  if(!error.status)console.error('REVIVE release error',error?.name||'Error');
  return res.status(error.status||503).json({error:error.status?error.message:'The download is not available right now. Try again soon.'});
 }
}
