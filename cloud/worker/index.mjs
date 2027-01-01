// Runs REVIVE's website and /api handlers as one Cloudflare Worker.
// The handlers keep their (req,res) shape; this file turns a web Request into that shape and back.
import vercel from '../vercel.json';
import site from '../../vercel.json';
import artwork from '../api/artwork.js';
import catalogDownload from '../api/catalog-download.js';
import catalog from '../api/catalog.js';
import clientConfig from '../api/client-config.js';
import codeReview from '../api/code-review.js';
import diagnose from '../api/diagnose.js';
import donationConfig from '../api/donation-config.js';
import friendCatalog from '../api/friend-catalog.js';
import googleToken from '../api/google-token.js';
import health from '../api/health.js';
import myGames from '../api/my-games.js';
import presence from '../api/presence.js';
import release from '../api/release.js';

export const ROUTES={artwork,'catalog-download':catalogDownload,catalog,'client-config':clientConfig,'code-review':codeReview,
 diagnose,'donation-config':donationConfig,'friend-catalog':friendCatalog,'google-token':googleToken,health,'my-games':myGames,presence,release};
const MAX_BODY=1024*1024;
const json=(status,body,headers={})=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers}});

async function readBody(request){
 if(Number(request.headers.get('Content-Length'))>MAX_BODY)throw Object.assign(Error('Request too large'),{status:413});
 const chunks=[];let size=0;
 if(request.body)for await(const chunk of request.body){size+=chunk.byteLength;if(size>MAX_BODY)throw Object.assign(Error('Request too large'),{status:413});chunks.push(chunk);}
 if(!size)return undefined;
 const text=await new Blob(chunks).text();
 if(!/^application\/json\b/i.test(request.headers.get('Content-Type')||''))return text;
 try{return JSON.parse(text);}catch{throw Object.assign(Error('Invalid JSON'),{status:400});}
}
async function callApi(handler,request,url,path=''){
 let body;
 if(!['GET','HEAD'].includes(request.method))try{body=await readBody(request);}catch(error){return json(error.status||400,{error:error.status?error.message:'Unreadable request'});}
 const req={method:request.method,path,url:url.pathname+url.search,headers:Object.fromEntries(request.headers),query:Object.fromEntries(url.searchParams),body};
 const headers=new Headers();let status=200,reply=null;
 const res={
  setHeader(name,value){headers.set(name,String(value));return res;},
  status(code){status=code;return res;},
  json(value){headers.set('Content-Type','application/json; charset=utf-8');reply=JSON.stringify(value);return res;},
  end(value){reply=value??null;return res;},
 };
 try{await handler(req,res);}catch(error){console.error('REVIVE API error',url.pathname,error?.name||'Error');return json(500,{error:'Something went wrong. Try again.'});}
 return new Response(request.method==='HEAD'?null:reply,{status,headers});
}
const matches=(source,path)=>source==='/(.*)'||source===path||source.endsWith('/(.*)')&&path.startsWith(source.slice(0,-4));
function withSiteHeaders(response,path){
 const out=new Response(response.body,response);
 for(const rule of site.headers)if(matches(rule.source,path))for(const {key,value} of rule.headers)out.headers.set(key,value);
 return out;
}
export default {
 async fetch(request,env){
  // The handlers read their settings from process.env.
  for(const [name,value] of Object.entries(env))if(typeof value==='string')process.env[name]=value;
  const url=new URL(request.url);
  if(url.pathname==='/api'||url.pathname.startsWith('/api/')){
   const [name,...rest]=url.pathname.slice(5).replace(/\/$/,'').split('/'),path=rest.join('/');
   // Only a release has files under its address.
   const response=Object.hasOwn(ROUTES,name)&&(!path||name==='release')?await callApi(ROUTES[name],request,url,path):json(404,{error:'Not found'});
   if(!response.headers.has('X-Content-Type-Options'))response.headers.set('X-Content-Type-Options','nosniff');
   return response;
  }
  let response=await env.ASSETS.fetch(request);
  if(response.status===404&&['GET','HEAD'].includes(request.method)){
   const rule=vercel.rewrites.find(item=>item.source===url.pathname);
   if(rule){await response.body?.cancel();response=await env.ASSETS.fetch(new Request(new URL(rule.destination.replace(/index\.html$/,''),url),request));}
  }
  return withSiteHeaders(response,url.pathname);
 },
};
