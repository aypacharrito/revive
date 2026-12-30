import {icon} from './icons.mjs';
import {escapeHTML as esc,duration,dateLabel} from './format.mjs';
export const btn=(action,label,{kind='',ico='',attrs=''}={})=>`<button type="button" class="btn ${kind}" data-action="${action}" ${attrs}>${ico?icon(ico,18):''}<span>${label}</span></button>`;
export const titleBlock=(title,extra='')=>`<header class="page-title"><h1>${title}</h1>${extra?`<div class="page-actions">${extra}</div>`:''}</header>`;
export const emptyState=(ico,title,desc,action='')=>`<div class="empty-state"><span class="empty-icon">${icon(ico,32)}</span><h2>${title}</h2>${desc?`<p>${desc}</p>`:''}${action?`<div class="actions">${action}</div>`:''}</div>`;
export const field=({label,name,ico,type='text',value='',help='',attrs=''})=>`<label class="field"><span class="field-label">${label}</span><span class="field-box">${icon(ico,18)}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></span>${help?`<small>${help}</small>`:''}</label>`;
export const tone=title=>[...String(title)].reduce((sum,ch)=>(sum*31+ch.codePointAt(0))%997,7)%6;
export function art(game,kind='card',image=null){
 const safeImage=typeof image==='string'&&/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(image)?image:null;
 return `<span class="art art-${kind} tone-${tone(game.title)}">${safeImage?`<img src="${safeImage}" alt="">`:`<span class="art-title" aria-hidden="true">${esc(game.title)}</span>`}</span>`;
}
export function gameCard(game,state){
 const artwork=state.artwork?.[game.id]||null;
 const status=game.available===false?'Missing from this PC':game.kind==='emulated'?esc(game.platform||'Console'):'PC';
 return `<button type="button" class="game-card" data-action="select-game" data-id="${esc(game.id)}">${art(game,'card',artwork)}<span class="game-name">${game.favorite?`<span class="fav" aria-label="Favorite">${icon('star',14)}</span>`:''}${esc(game.title)}</span><span class="game-meta">${status}${game.minutes?` · ${duration(game.minutes)}`:''}</span></button>`;
}
export const selectOptions=(games,selected)=>games.length<2?'':`<div class="choices">${games.map(g=>`<button type="button" class="choice" aria-pressed="${g.id===selected}" data-action="select-tool-game" data-id="${esc(g.id)}">${esc(g.title)}</button>`).join('')}</div>`;
export {dateLabel};
