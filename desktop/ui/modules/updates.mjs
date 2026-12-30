import {icon} from './icons.mjs';
import {escapeHTML as esc} from './format.mjs';
const fmtSize=n=>!n?'':n>1e6?`${(n/1e6).toFixed(1)} MB/s`:`${Math.round(n/1024)} KB/s`;
const statusText={
 development:['Automatic updates are off','They turn on in the installed app.'],
 checking:['Checking for updates',''],
 current:['REVIVE is up to date',''],
 available:['New version found','Getting it ready.'],
 downloading:['Updating REVIVE','You can keep playing.'],
 ready:['Update ready','It installs when you close REVIVE.'],
 error:['Could not check for updates','REVIVE still works offline.']
};
export function renderUpdateStatus(state,detailed=false){
 const v=state||{phase:'development'};
 const phase=statusText[v.phase]?v.phase:'development';
 const [name,detail]=statusText[phase];
 const active=['checking','available','downloading'].includes(phase);
 const pct=Math.min(100,Math.max(0,Math.round(Number(v.progress?.percent)||0)));
 const note=phase==='error'?(v.message||detail):detail;
 return `<div class="updater" role="status" aria-live="polite"><div class="row-main"><strong>${esc(name)}${v.version&&phase==='ready'?` ${esc(v.version)}`:''}</strong>${note?`<p>${esc(note)}</p>`:''}${phase==='downloading'?`<progress value="${pct}" max="100" aria-label="Update download progress"></progress><p>${pct}%${v.progress?.bytesPerSecond?` · ${esc(fmtSize(v.progress.bytesPerSecond))}`:''}</p>`:''}</div>${detailed?`<div class="actions">${phase==='ready'?`<button class="btn primary" type="button" data-action="update-restart">Restart and install</button>`:`<button class="btn" type="button" data-action="update-check" ${active||!v.enabled?'disabled':''}>${icon('refresh',18)}<span>Check now</span></button>`}</div>`:''}</div>`;
}
export function updateDock(state){
 if(!state||!['available','downloading','ready'].includes(state.phase))return '';
 return `<div class="update-dock">${renderUpdateStatus(state)}</div>`;
}
