import {icon} from '../modules/icons.mjs';
import {escapeHTML as esc} from '../modules/format.mjs';
export const matches=(game,search)=>game.title.toLowerCase().includes(String(search||'').trim().toLowerCase());
const byName=(a,b)=>a.title.localeCompare(b.title,undefined,{numeric:true});
function row(game,s){
 const running=(s.runningGames||[]).includes(game.id),on=s.view==='game'&&s.selected===game.id,picture=s.thumbs?.[game.id];
 const moving=(s.myCloud?.jobs||[]).some(job=>job.id===game.id);
 const note=running?'Playing':moving?'Moving':game.away?'In your cloud':game.available===false?'Missing':'';
 return `<button type="button" class="shelf-row${game.away||game.available===false?' away':''}" data-action="select-game" data-id="${esc(game.id)}" ${on?'aria-current="page"':''} title="${esc(game.title)}"><span class="thumb">${picture?`<img src="${esc(picture)}" alt="">`:icon('gamepad',16)}</span><span class="shelf-name">${esc(game.title)}</span>${running?'<small>Playing</small>':note?`<span class="shelf-mark" role="img" aria-label="${note}">${icon(game.available===false&&!game.away?'alert':'cloud',16)}</span>`:''}</button>`;
}
/** Every game, whatever console it is for, down the left side. */
export function shelfView(s){
 const found=s.games.filter(game=>matches(game,s.search)).sort(byName);
 const link=(view,label,ico)=>`<button type="button" class="shelf-row" data-view="${view}" ${s.view===view?'aria-current="page"':''}><span class="thumb plain">${icon(ico,18)}</span><span class="shelf-name">${label}</span></button>`;
 const top=s.search?'':link('library','Home','grid')+link('catalog','Free games','gamepad');
 const favorites=s.search?[]:found.filter(game=>game.favorite),rest=found.filter(game=>!favorites.includes(game));
 const group=(name,list)=>list.length?`<h2>${name}</h2>${list.map(game=>row(game,s)).join('')}`:'';
 return top+group('Favorites',favorites)+group(s.search?'Found':'Games',rest)+(s.search&&!found.length?'<p class="shelf-none">No games match.</p>':'');
}
