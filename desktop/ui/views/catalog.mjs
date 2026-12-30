import {icon} from '../modules/icons.mjs';
import {escapeHTML as esc,bytes} from '../modules/format.mjs';
import {titleBlock,emptyState,art} from '../modules/shared.mjs';
export function catalogView(s){
 const titles=s.catalog||[];
 const refresh=`<button type="button" class="btn" data-action="catalog-refresh">${icon('refresh',18)}<span>Refresh catalog</span></button>`;
 const body=s.catalogError?emptyState('cloud','The catalog did not load',esc(s.catalogError),refresh)
  :titles.length?`<div class="game-grid">${titles.map(g=>`<article class="get-card">${art({title:g.title})}<h2>${esc(g.title)}</h2>${g.description?`<p>${esc(g.description)}</p>`:''}<p>${bytes(g.bytes)} · ${esc(g.rights.replaceAll('-',' '))}</p><button type="button" class="btn primary" data-action="catalog-download" data-id="${esc(g.id)}">${icon('download',18)}<span>Download</span></button></article>`).join('')}</div>`
  :emptyState('cloud','No games here yet','Games appear here once their creators allow it.',refresh);
 return titleBlock('Free games',titles.length&&!s.catalogError?refresh:'')+body+`<p class="note">Every game here is shared with distribution permission. <button type="button" class="link" data-action="support">Support REVIVE</button></p>`;
}
