const test=require('node:test'),assert=require('node:assert/strict');
const {DEFAULT_ORIGIN,currentOrigin,validatePublicConfig,fetchPublicConfig}=require('../src/core/public-config.cjs');
test('clients discover the same fixed REVIVE cloud origin',()=>{
 assert.equal(DEFAULT_ORIGIN,'https://revive.akroven.app');
 const data={network:'REVIVE',version:1,social:{url:'https://project.supabase.co',anonKey:'sb_publishable_TESTKEY_LONG_ENOUGH'}};
 assert.deepEqual(validatePublicConfig(data),{socialUrl:'https://project.supabase.co',socialAnonKey:data.social.anonKey,catalogUrl:DEFAULT_ORIGIN,googleClientId:null});
 assert.equal(validatePublicConfig({...data,googleClientId:'1-a.apps.googleusercontent.com'}).googleClientId,'1-a.apps.googleusercontent.com');assert.equal(validatePublicConfig({...data,googleClientId:'https://evil.example'}).googleClientId,null);
});
test('config host and private keys are rejected',()=>{
 assert.throws(()=>validatePublicConfig({network:'REVIVE',version:1,social:{url:'http://localhost',anonKey:'sb_publishable_long_key_123456789'}}));
 assert.throws(()=>validatePublicConfig({network:'REVIVE',version:1,social:{url:'https://my.supabase.co',anonKey:'service_role_SECRET_123456789'}}));
});
test('universal config cannot be pointed at an arbitrary server',async()=>{
 await assert.rejects(()=>fetchPublicConfig('https://attacker.example',{request:()=>{throw Error('Must not fetch');}}),/Unknown REVIVE/);
});
test('settings saved with an old REVIVE address use the current one',()=>{
 const {catalogOrigin}=require('../src/core/catalog.cjs');
 for(const old of ['https://revive-omega-five.vercel.app','https://revive-omega-five.vercel.app/',' https://REVIVE-pacificalegalinsurance.vercel.app']){
  assert.equal(currentOrigin(old),DEFAULT_ORIGIN);assert.equal(catalogOrigin(old),DEFAULT_ORIGIN);
 }
 assert.equal(catalogOrigin('https://my-own-server.example'),'https://my-own-server.example');
 assert.equal(currentOrigin('https://revive-omega-five.vercel.app.attacker.example'),'https://revive-omega-five.vercel.app.attacker.example');
 assert.equal(currentOrigin(''),'');assert.equal(currentOrigin(undefined),undefined);
});
