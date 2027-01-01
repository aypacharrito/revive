import {googleToken} from '../lib/google-token.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({error:'POST required'});
 try{return res.status(200).json(await googleToken(req.body));}
 catch(error){return res.status(error.status||503).json({error:error.status?error.message:'Google did not answer. Try again soon.'});}
}
