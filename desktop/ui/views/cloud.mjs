import {escapeHTML as esc,bytes} from '../modules/format.mjs';
import {btn} from '../modules/shared.mjs';
// Cloud space is sold in round gigabytes, so it is shown that way.
const room=n=>n>=1e9?`${+(n/1e9).toFixed(1)} GB`:bytes(n);
/** How full the Drive is. Some accounts have no limit. */
export const roomText=c=>c.limit?`${room(c.used)} of ${room(c.limit)} used`:`${room(c.used)} used`;
export const moveOf=(g,s)=>(s.myCloud?.jobs||[]).find(job=>job.id===g.id)||null;
export function moveText(job){
 const done=job.total?Math.min(100,100*job.bytes/job.total):0,left=job.speed&&job.total?Math.ceil((job.total-job.bytes)/job.speed):0;
 const text=job.status==='waiting'?'Waiting for the game before it':job.status==='pausing'?'Pausing':done>=100?'Checking every file':`${bytes(job.bytes)} of ${bytes(job.total)}${left?` · ${left<60?`${left} s`:left<5400?`${Math.ceil(left/60)} min`:`${Math.round(left/3600)} h`} left`:''}`;
 return `<div class="move"><progress value="${done}" max="100" aria-label="${job.kind==='upload'?'Upload':'Download'} progress"></progress><p>${text}</p></div>`;
}
/** One or two words for the bar under the picture. Empty until it is really known. */
export function cloudWord(g,s){
 const job=moveOf(g,s);
 if(job)return job.kind==='upload'?'Uploading':'Downloading';
 return g.away?'Only in your cloud':g.cloud?'Saved in your cloud':s.myCloud?.state==='ready'?'Not uploaded':'';
}
export const cloudCard=(g,s)=>`<section class="card" id="cloudCard"><h2>Your cloud</h2>${cloudBody(g,s)}</section>`;
export function cloudBody(g,s){
 const c=s.myCloud||{state:'unknown'},job=moveOf(g,s),card=(text,actions='',more='')=>`<p>${text}</p>${more}${actions?`<div class="actions">${actions}</div>`:''}`;
 if(job)return card(job.kind==='upload'?'Uploading. You can keep using Revive.':'Coming back to this PC.',btn('cloud-pause','Pause',{attrs:job.status==='pausing'?'disabled':''}),moveText(job));
 const trouble=g.cloudStopped?.message&&!g.away?`<p class="error">${esc(g.cloudStopped.message)}</p>`:'';
 if(s.connectingDrive)return card('Finish in your browser. Pick your Google account and press Allow.',btn('drive-cancel','Cancel'));
 if(c.state==='signed-out')return card(c.message?esc(c.message):'Keep your games and saves in your Google Drive, so they don\u2019t fill up this PC.',btn('drive-connect','Connect Google Drive',{kind:'primary',ico:'cloud'}));
 if(c.state!=='ready')return card(c.state==='unknown'?'Checking your cloud.':esc(c.message||'Your cloud cannot be reached.'),c.state==='unknown'?'':btn('cloud-refresh','Try again',{ico:'refresh'}));
 const space=roomText(c);
 if(g.away)return card(`This game is only in your cloud. ${space}.`,btn('cloud-remove','Delete from cloud',{kind:'danger'}));
 if(g.cloud)return card(`Uploaded and checked. ${space}.`,btn('cloud-free',`Free up ${bytes(g.cloud.size)}`,{kind:'primary',ico:'cloud'})+btn('cloud-look','Upload again')+btn('cloud-remove','Delete from cloud',{kind:'danger'}),trouble);
 return card(`Only you can see it. ${space}.`,btn(g.cloudStopped?'cloud-go':'cloud-look',g.cloudStopped?'Continue upload':'Upload to my cloud',{kind:'primary',ico:'cloud'}),trouble);
}
