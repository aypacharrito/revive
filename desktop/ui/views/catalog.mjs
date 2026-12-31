import {icon} from '../modules/icons.mjs';
import {escapeHTML as esc,bytes} from '../modules/format.mjs';
import {titleBlock,emptyState,art,btn} from '../modules/shared.mjs';
/** Games that come with REVIVE. One press adds the game, the same button then plays it. */
function shelf(s){
 return (s.freeGames||[]).map(g=>{
  const running=g.gameId&&(s.runningGames||[]).includes(g.gameId);
  const button=g.gameId?btn('play-recent',running?'Running':'Play',{kind:'primary',ico:'play',attrs:`data-id="${esc(g.gameId)}" ${running?'disabled':''}`}):btn('free-add','Get',{kind:'primary',ico:'plus',attrs:`data-id="${esc(g.id)}"`});
  return `<article class="get-card">${art({title:g.title},'card',g.picture,true)}<h2>${esc(g.title)}</h2><p>${esc(g.about)}</p>${button}<p class="credit">By ${esc(g.maker)}<br>${esc(g.license)} <a class="link" href="${esc(g.source)}" target="_blank" rel="noopener noreferrer">Source ${icon('external',14)}</a></p></article>`;
 }).join('');
}
const online=titles=>`<div class="game-grid">${titles.map(g=>`<article class="get-card">${art({title:g.title})}<h2>${esc(g.title)}</h2>${g.description?`<p>${esc(g.description)}</p>`:''}<p>${bytes(g.bytes)} · ${esc(g.rights.replaceAll('-',' '))}</p><button type="button" class="btn primary" data-action="catalog-download" data-id="${esc(g.id)}">${icon('download',18)}<span>Download</span></button></article>`).join('')}</div>`;
export function catalogView(s){
 const own=shelf(s);
 const titles=s.catalog||[];
 const refresh=`<button type="button" class="btn" data-action="catalog-refresh">${icon('refresh',18)}<span>Refresh catalog</span></button>`;
 const body=own?`<div class="game-grid wide">${own}</div>${s.catalogError?`<p class="note">More free games did not load. ${refresh}</p>`:''}${titles.length&&!s.catalogError?online(titles):''}`:s.catalogError?emptyState('cloud','The catalog did not load',esc(s.catalogError),refresh)
  :titles.length?online(titles)
  :emptyState('cloud','No games here yet','Games appear here once their creators allow it.',refresh);
 return titleBlock('Free games',titles.length&&!s.catalogError?refresh:'')+body+`<p class="note">Every game here is shared with distribution permission. <button type="button" class="link" data-action="support">Support REVIVE</button></p>`;
}
