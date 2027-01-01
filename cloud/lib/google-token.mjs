// Google gives REVIVE a client secret that must not travel inside the app. The app sends what Google gave the person,
// this adds the secret and passes Google's answer on. Nothing is kept or written down here.
import {fail} from './account.mjs';
export const googleClientId=(env=process.env)=>/^[\w-]+\.apps\.googleusercontent\.com$/.test(String(env.GOOGLE_CLIENT_ID||'').trim())?env.GOOGLE_CLIENT_ID.trim():null;
const text=(value,pattern)=>{if(typeof value!=='string'||!pattern.test(value))throw fail(400,'Invalid request');return value;};
export async function googleToken(body,env=process.env,request=fetch){
 const client_id=googleClientId(env),client_secret=String(env.GOOGLE_CLIENT_SECRET||'').trim();
 if(!client_id||!client_secret)throw fail(503,'Google Drive is not set up yet.');
 const ask=body?.refresh_token!==undefined
  ?{grant_type:'refresh_token',refresh_token:text(body.refresh_token,/^[\x21-\x7e]{10,2048}$/)}
  :{grant_type:'authorization_code',code:text(body?.code,/^[\x21-\x7e]{4,2048}$/),code_verifier:text(body.code_verifier,/^[\w.~-]{43,128}$/),redirect_uri:text(body.redirect_uri,/^http:\/\/127\.0\.0\.1:\d{2,5}$/)};
 const answer=await request('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id,client_secret,...ask}),signal:AbortSignal.timeout(15000),redirect:'manual'});
 const got=await answer.json().catch(()=>({}));
 if(answer.ok&&got.access_token)return {access_token:got.access_token,expires_in:Number(got.expires_in)||3600,scope:String(got.scope||''),...(got.refresh_token?{refresh_token:got.refresh_token}:{})};
 if(got.error==='invalid_grant')throw fail(401,'Connect Google Drive again.');
 // The name of the problem is safe to log. What was sent is not.
 console.error('Google sign-in error',answer.status,String(got.error||'').slice(0,60));
 throw fail(502,'Google did not answer. Try again soon.');
}
