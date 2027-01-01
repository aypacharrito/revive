import test from 'node:test';import assert from 'node:assert/strict';
import {googleToken,googleClientId} from '../lib/google-token.mjs';
import {publicConfig} from '../lib/public-config.mjs';
const env={GOOGLE_CLIENT_ID:'123-abc.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'made-up-secret'};
const code={code:'4/abcdef',code_verifier:'v'.repeat(43),redirect_uri:'http://127.0.0.1:50000'};
const google=(status,body,seen=[])=>async(url,options)=>{seen.push([String(url),Object.fromEntries(options.body)]);return new Response(JSON.stringify(body),{status});};
test('the secret is added here and never comes back out',async()=>{
 const seen=[],answer=await googleToken(code,env,google(200,{access_token:'a',refresh_token:'r',expires_in:3599,scope:'s',id_token:'x'},seen));
 assert.deepEqual(answer,{access_token:'a',refresh_token:'r',expires_in:3599,scope:'s'});
 assert.equal(seen[0][0],'https://oauth2.googleapis.com/token');assert.equal(seen[0][1].client_secret,'made-up-secret');assert.equal(seen[0][1].grant_type,'authorization_code');
 const again=[];await googleToken({refresh_token:'1//refresh-me'},env,google(200,{access_token:'a'},again));assert.deepEqual(again[0][1],{client_id:env.GOOGLE_CLIENT_ID,client_secret:'made-up-secret',grant_type:'refresh_token',refresh_token:'1//refresh-me'});
});
test('odd requests never reach Google',async()=>{
 const never=()=>{throw Error('asked Google');};
 for(const body of [undefined,{},'x',{...code,redirect_uri:'https://evil.example'},{...code,redirect_uri:'http://127.0.0.1:50000@evil.example'},{...code,code_verifier:'short'},{refresh_token:5},{refresh_token:'a b'.repeat(9)}])await assert.rejects(googleToken(body,env,never),{status:400});
 await assert.rejects(googleToken(code,{},never),{status:503});
});
test('an ended sign-in says connect again; other trouble does not',async()=>{
 await assert.rejects(googleToken({refresh_token:'1//refresh-me'},env,google(400,{error:'invalid_grant'})),{status:401});
 await assert.rejects(googleToken({refresh_token:'1//refresh-me'},env,google(401,{error:'invalid_client'})),{status:502});
});
test('the app gets the public ID only',()=>{
 const text=JSON.stringify(publicConfig(env));assert.match(text,/123-abc/);assert.doesNotMatch(text,/made-up-secret/);
 assert.equal(googleClientId({GOOGLE_CLIENT_ID:'nonsense'}),null);assert.equal(publicConfig({}).googleClientId,null);
});
