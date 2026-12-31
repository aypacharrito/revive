import {icon} from '../modules/icons.mjs';
import {escapeHTML as esc,bytes} from '../modules/format.mjs';
import {titleBlock,btn,emptyState,selectOptions} from '../modules/shared.mjs';
export function savesView(s){
 const g=s.games.find(g=>g.id===s.selected)||s.games[0];
 if(!g)return titleBlock('Saves')+emptyState('shield','Add a game to back up its saves','',btn('import-exe','Add a game',{kind:'primary',ico:'plus'}));
 const list=s.snapshots||[];
 return titleBlock('Saves')+selectOptions(s.games,g.id)
 +`<section class="card"><div class="card-head"><div class="row-main"><h2>${esc(g.title)}</h2><p class="${g.saveDir&&!g.builtin&&!g.bundled?'path':''}">${g.builtin?'This game saves by itself while you play.':g.bundled?'Save inside the game, like on the console.':esc(g.saveDir||'Choose where this game keeps its saves.')}</p></div>${g.builtin||g.bundled?'':btn('pick-save',g.saveDir?'Change folder':'Choose folder',{ico:'folder',kind:g.saveDir?'':'primary'})}</div>${g.saveDir?`<div class="actions">${btn('backup','Back up now',{ico:'plus',kind:'primary'})}${btn('cloud-upload','Send to cloud',{ico:'cloud'})}${btn('cloud-restore','Get from cloud',{ico:'download'})}</div>`:''}</section>`
 +(list.length?`<section class="card"><h2>Backups</h2><ul class="rows roomy">${list.map(x=>`<li><span class="row-main"><strong>${esc(x.name)}</strong><small>${bytes(x.bytes)}</small></span><button type="button" data-action="restore" data-name="${esc(x.name)}" class="btn">Restore</button></li>`).join('')}</ul></section>`:'');
}
