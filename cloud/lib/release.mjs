// Hands out REVIVE's own installer and updates, only to people on the list. The files stay in GitHub's private releases;
// REVIVE_RELEASES_TOKEN may read that one repository and never leaves the server.
import {fail} from './account.mjs';
const API='https://api.github.com/repos/aypacharrito/revive/releases';
const FILE=/^(?:latest\.yml|REVIVE-Setup-(\d+\.\d+\.\d+)\.exe(?:\.blockmap)?)$/;
const headers=(env,Accept)=>({Accept,'User-Agent':'REVIVE-website','X-GitHub-Api-Version':'2022-11-28',...(env.REVIVE_RELEASES_TOKEN?{Authorization:`Bearer ${env.REVIVE_RELEASES_TOKEN}`}:{})});
async function release(tag,env,request){
 const answer=await request(tag?`${API}/tags/v${tag}`:`${API}/latest`,{headers:headers(env,'application/vnd.github+json'),signal:AbortSignal.timeout(9000)});
 if(answer.status===404)throw fail(404,'This version is not here.');
 if(!answer.ok)throw fail(503,'The download is not available right now. Try again soon.');
 return answer.json();
}
/** A short-lived address for one file of a release. */
async function address(asset,env,request){
 if(!Number.isSafeInteger(asset?.id))throw fail(404,'This file is not here.');
 const answer=await request(`${API}/assets/${asset.id}`,{headers:headers(env,'application/octet-stream'),redirect:'manual',signal:AbortSignal.timeout(9000)});
 await answer.body?.cancel();
 const to=answer.status===302&&URL.parse(answer.headers.get('Location')||'');
 if(!to||to.protocol!=='https:'||!to.hostname.endsWith('.githubusercontent.com'))throw fail(503,'The download is not available right now. Try again soon.');
 return to.href;
}
export async function releaseFile(name,env=process.env,request=fetch){
 const match=FILE.exec(name||'');
 if(!match)throw fail(404,'This file is not here.');
 const found=await release(match[1],env,request);
 return address((found.assets||[]).find(item=>item.name===name),env,request);
}
export async function newestInstaller(env=process.env,request=fetch){
 const found=await release(null,env,request),asset=(found.assets||[]).find(item=>FILE.test(item.name)&&item.name.endsWith('.exe'));
 return {version:FILE.exec(asset?.name||'')?.[1]||'',size:asset?.size||0,url:await address(asset,env,request)};
}
