'use strict';
/** A pretend Google Drive kept in memory. It follows Google's rules that matter here: names may repeat, search can be
 *  late, an app sees only its own files, keys run out, and Google may be busy. No test ever touches a real Drive. */
const crypto=require('node:crypto'),http=require('node:http');
const md5=b=>crypto.createHash('md5').update(b).digest('hex');
const CLIENT='123-pretend.apps.googleusercontent.com',SCOPE='https://www.googleapis.com/auth/drive.file';
function pretendDrive({limit=1e9,pageSize=1000,trouble=()=>null,late=()=>false,scope=SCOPE,email='player@example.com',permissionId='00000000000000000001'}={}){
 const files=new Map(),sessions=new Map(),codes=new Map(),keys=new Set(),refreshes=new Set(),log=[];let clock=Date.parse('2027-01-01'),n=0;
 const it={files,log,limit,keys,refreshes,trouble,late,email,permissionId,scope,asked:[]};
 // Things the person already had. Revive must not see or change them.
 files.set('own-1',{id:'own-1',name:'Taxes.pdf',bytes:Buffer.from('private'),mine:true});
 const add=(meta,bytes)=>{const text=JSON.stringify(meta.appProperties||{});for(const [k,v] of Object.entries(meta.appProperties||{}))if(Buffer.byteLength(k+v)>124)throw Error('label too long '+text);
  const file={id:`f${String(++n).padStart(6,'0')}`,name:meta.name,mimeType:meta.mimeType,parents:meta.parents||['root'],appProperties:{...meta.appProperties},createdTime:new Date(clock+=1000).toISOString(),trashed:false,bytes};files.set(file.id,file);return file;};
 const trashed=file=>file.trashed||file.parents?.some(p=>files.get(p)&&trashed(files.get(p)));
 const show=f=>({id:f.id,name:f.name,createdTime:f.createdTime,trashed:!!trashed(f),appProperties:f.appProperties,...(f.bytes?{size:String(f.bytes.length),md5Checksum:md5(f.bytes)}:{})});
 const matches=(q,f)=>Function('has','trashed',`return ${q.replace(/appProperties has \{ key='([\w-]+)' and value='([\w-]+)' \}/g,'has("$1","$2")').replace(/trashed = false/g,'!trashed').replace(/\band\b/g,'&&').replace(/\bor\b/g,'||')}`)((k,v)=>f.appProperties?.[k]===v,trashed(f));
 const used=()=>[...files.values()].reduce((a,f)=>a+(f.bytes?.length||0),0);
 const json=(status,value,headers)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json',...headers}}),no=(status,reason)=>json(status,{error:{code:status,errors:[{reason}]}});
 const give=()=>{const access_token='key-'+crypto.randomBytes(12).toString('hex');keys.add(access_token);return {access_token,expires_in:3600,scope:it.scope};};
 async function request(link,{method='GET',headers={},body,signal}={}){
  signal?.throwIfAborted();const url=new URL(link),path=url.pathname,head=new Headers(headers),raw=body===undefined?Buffer.alloc(0):Buffer.from(body);
  if(path==='/api/google-token'){const ask=JSON.parse(raw);it.asked.push(ask);
   if(ask.refresh_token)return refreshes.has(ask.refresh_token)?json(200,give()):json(401,{error:'Connect Google Drive again.'});
   const want=codes.get(ask.code);codes.delete(ask.code);if(!want||want.challenge!==crypto.createHash('sha256').update(ask.code_verifier).digest('base64url')||want.back!==ask.redirect_uri)return json(401,{error:'Connect Google Drive again.'});
   const refresh_token='refresh-'+crypto.randomBytes(12).toString('hex');refreshes.add(refresh_token);return json(200,{...give(),refresh_token});}
  if(url.hostname!=='www.googleapis.com')return json(404,{});
  const bad=it.trouble(method,path,url,log);log.push(`${method} ${path}`);if(bad)return bad;
  if(!keys.has((head.get('authorization')||'').replace('Bearer ','')))return no(401,'authError');
  if(path==='/drive/v3/about')return json(200,url.searchParams.get('fields').startsWith('user')?{user:{permissionId:it.permissionId,emailAddress:it.email}}:{storageQuota:{...(it.limit?{limit:String(it.limit)}:{}),usage:String(used())}});
  if(path==='/upload/drive/v3/files'){
   if(method==='PUT'){const meta=sessions.get(url.searchParams.get('upload_id'));if(!meta)return no(404,'notFound');if(raw.length!==meta.length)return no(400,'badRequest');if(it.limit&&used()+raw.length>it.limit)return no(403,'storageQuotaExceeded');sessions.delete(url.searchParams.get('upload_id'));return json(200,show(add(meta.about,raw)));}
   if(url.searchParams.get('uploadType')==='resumable'){const about=JSON.parse(raw);if(about.parents?.some(p=>p!=='root'&&!files.has(p)))return no(404,'notFound');const id=crypto.randomUUID();sessions.set(id,{about,length:Number(head.get('x-upload-content-length'))});return new Response(null,{status:200,headers:{location:`https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=${id}`}});}
   const edge=/boundary=(\S+)/.exec(head.get('content-type'))[1],[,a,b]=raw.toString().split(`--${edge}`).map(x=>x.slice(x.indexOf('\r\n\r\n')+4).replace(/\r\n$/,''));return json(200,show(add(JSON.parse(a),Buffer.from(b))));}
  if(path==='/drive/v3/files'){
   if(method==='POST')return json(200,show(add(JSON.parse(raw),null)));
   const all=[...files.values()].filter(f=>!f.mine&&!it.late(f)&&matches(url.searchParams.get('q'),f)),at=Number(url.searchParams.get('pageToken')||0);return json(200,{incompleteSearch:false,files:all.slice(at,at+pageSize).map(show),...(at+pageSize<all.length?{nextPageToken:String(at+pageSize)}:{})});}
  const file=files.get(path.split('/').pop());if(!file||file.mine)return no(404,'notFound');
  if(method==='DELETE'){files.delete(file.id);return new Response(null,{status:204});}
  if(method==='PATCH'){Object.assign(file.appProperties,JSON.parse(raw).appProperties);return json(200,show(file));}
  return url.searchParams.get('alt')==='media'?new Response(file.bytes):json(200,show(file));
 }
 /** What a person does in the browser: pick the account and press Allow. */
 async function allow(link,{refuse=false}={}){const url=new URL(link),get=k=>url.searchParams.get(k),back=new URL(get('redirect_uri'));it.lastAsk=url;back.searchParams.set('state',get('state'));if(refuse)back.searchParams.set('error','access_denied');else{const code='4/'+crypto.randomBytes(12).toString('hex');codes.set(code,{challenge:get('code_challenge'),back:get('redirect_uri')});back.searchParams.set('code',code);}return fetch(back);}
 const kind=k=>[...files.values()].filter(f=>f.appProperties?.kind===k);
 /** The same over a local port, for the whole app. */
 async function serve(){
  const slow={ms:0},app=http.createServer(async(req,res)=>{const chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks),[,host,...rest]=req.url.split('/');
   if(host==='allow'){await allow(body.toString());return res.end('ok');}
   if('/'+rest.join('/')==='/api/client-config'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({network:'REVIVE',version:1,googleClientId:CLIENT,social:{url:'https://sample.supabase.co',anonKey:'sb_publishable_'+'T'.repeat(30)}}));}
   if(req.method==='PUT'||req.url.includes('alt=media'))await new Promise(d=>setTimeout(d,slow.ms));
   const answer=await request(`https://${host}/${rest.join('/')}`,{method:req.method,headers:req.headers,...(body.length?{body}:{})});res.writeHead(answer.status,Object.fromEntries(answer.headers));res.end(Buffer.from(await answer.arrayBuffer()));});
  await new Promise(done=>app.listen(0,'127.0.0.1',done));return {port:app.address().port,slow,close:()=>{app.close();app.closeAllConnections();}};
 }
 /** A key that already works, for tests that are not about connecting. */
 const key=()=>give().access_token;
 return Object.assign(it,{request,allow,serve,kind,key,add,used,CLIENT});
}
module.exports={pretendDrive};
