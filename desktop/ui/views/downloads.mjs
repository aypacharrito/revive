import {icon} from '../modules/icons.mjs';
import {escapeHTML as esc,bytes} from '../modules/format.mjs';
import {titleBlock,btn,emptyState,field} from '../modules/shared.mjs';
export function downloadsView(s){
 const list=Object.values(s.downloads).reverse();
 const rows=list.map(j=>{
  const busy=['queued','downloading'].includes(j.status),progress=j.total?Math.min(100,100*(j.bytes||0)/j.total):0;
  const eta=j.total&&j.bytesPerSecond?Math.ceil(Math.max(0,j.total-(j.bytes||0))/j.bytesPerSecond):null;
  const text=j.status==='complete'?`${bytes(j.bytes)} · Checked`:j.status==='error'?j.error||'The download failed':j.status==='paused'?`Paused at ${bytes(j.bytes||0)}`:j.status==='cancelled'?'Cancelled':j.status==='interrupted'?'Interrupted':`${bytes(j.bytes||0)}${j.total?` of ${bytes(j.total)}`:''} · ${bytes(j.bytesPerSecond||0)}/s${eta!==null?` · ${eta<60?`${eta} s`:`${Math.ceil(eta/60)} min`} left`:''}`;
  const attrs=`data-id="${esc(j.id)}"`;
  const actions=j.status==='complete'?btn('reveal-download','Show file',{attrs}):busy?(j.resumable?btn('pause-download','Pause',{attrs}):'')+btn('cancel-download','Cancel',{attrs}):btn('retry-download',j.resumable?'Resume':'Try again',{kind:'primary',attrs});
  return `<li class="${j.status==='error'?'failed':''}"><div class="row-main"><strong>${esc(j.name)}</strong><p>${esc(text)}</p>${busy||j.status==='paused'?`<progress value="${progress}" max="100" aria-label="${esc(j.name)} progress"></progress>`:''}</div><div class="actions">${actions}</div></li>`;
 }).join('');
 return titleBlock('Downloads',(list.some(j=>['complete','cancelled'].includes(j.status))?btn('clear-downloads','Clear finished'):'')+btn('open-downloads','Open folder',{ico:'folder'}))
 +(list.length?`<ul class="card rows roomy">${rows}</ul>`:emptyState('download','No downloads','',btn('catalog','Free games',{kind:'primary',ico:'cloud'})))
 +`<details class="card fold"><summary>Download from a link</summary><form id="downloadForm"><div class="fields">${field({label:'Link',name:'url',ico:'link',type:'url',attrs:'required'})}${field({label:'Save as',name:'fileName',ico:'folder',attrs:'required'})}${field({label:'SHA-256 checksum',name:'sha256',ico:'shield',help:'The 64-character code published next to the file.',attrs:'required minlength="64" maxlength="64" pattern="[a-fA-F0-9]{64}" spellcheck="false"'})}</div><div class="actions"><button class="btn primary" type="submit">Download</button></div></form></details>`;
}
