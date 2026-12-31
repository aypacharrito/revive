import {icon} from '../modules/icons.mjs';
import {escapeHTML as esc,bytes} from '../modules/format.mjs';
import {btn,field} from '../modules/shared.mjs';
import {cloudBody} from './cloud.mjs';
import {reportList} from './diagnostics.mjs';
import {profile} from '../modules/profiles.mjs';
const row=(title,text,control='')=>`<div class="setting"><div class="row-main"><strong>${title}</strong>${text?`<p>${text}</p>`:''}</div>${control}</div>`;
const KEYS={psp:[['Move','Arrows'],['Cross','X'],['Circle','Z'],['Square','A'],['Triangle','S'],['L','Q'],['R','W'],['Stick','I J K L'],['Start','Enter'],['Select','Backspace'],['Back to REVIVE','Esc']],dol:[['Move','Arrows'],['A','X'],['B','Z'],['X','C'],['Y','S'],['Z','D'],['L','Q'],['R','W'],['C stick','I J K L'],['D-pad','T F G H'],['Start','Enter'],['Back to REVIVE','Esc']],gba:[['Move','Arrows'],['A','X'],['B','Z'],['L','A'],['R','S'],['Start','Enter'],['Select','Backspace'],['Menu','Esc']],gb:[['Move','Arrows'],['A','X'],['B','Z'],['Start','Enter'],['Select','Backspace'],['Menu','Esc']]};
const parts={
 general:(g)=>`<form id="renameForm">${field({label:'Name',name:'name',ico:'gamepad',value:g.title,attrs:'maxlength="100" required'})}<div class="actions"><button class="btn primary" type="submit">Save name</button></div></form>
  ${row('Cover','',btn('artwork','Change cover',{ico:'image'}))}${row('Favorite','Favorites are at the top of your list.',`<button type="button" class="btn" data-action="favorite" aria-pressed="${!!g.favorite}">${icon('star',18)}<span>${g.favorite?'Remove':'Add'}</span></button>`)}
  ${g.away?'':`<div class="apart">${row('Remove from library','Its files stay on this PC.',btn('remove','Remove',{kind:'danger'}))}</div>`}`,
 files:(g,s)=>g.away?`<p>This game is only in your cloud. Get it back to see its files.</p>`:`${row('Where it is',`<span class="path">${esc(g.exe)}</span>`,btn('reveal','Open folder',{ico:'folder'}))}
  ${g.kind==='emulated'&&!g.builtin&&!g.bundled?row('Plays with',esc(g.emulatorId||'Nothing set'),btn('consoles','Change')):''}
  ${row('Game not working?','Checks its files for what is missing. Nothing is changed.',btn('inspect','Check files',{ico:'search'}))}${s.report?reportList(s.report):''}`,
 saves:(g,s)=>`${g.builtin?row('Saves','This game saves by itself, and comes back to the same spot.'):g.bundled?row('Saves','Save inside the game, like on the console. REVIVE keeps it on this PC.'):row('Save folder',g.saveDir?`<span class="path">${esc(g.saveDir)}</span>`:'Choose where this game keeps its saves.',btn('pick-save',g.saveDir?'Change':'Choose',{ico:'folder'}))}
  ${g.saveDir?row('Backups','',btn('backup','Back up now',{kind:'primary',ico:'plus'})):''}
  ${(s.snapshots||[]).length?`<ul class="rows">${s.snapshots.map(item=>`<li><span class="row-main">${esc(item.name)}<small>${bytes(item.bytes)}</small></span><button type="button" data-action="restore" data-name="${esc(item.name)}" class="btn">Restore</button></li>`).join('')}</ul>`:''}`,
 cloud:(g,s)=>cloudBody(g,s),
 controller:(g)=>g.builtin||g.bundled?`${row('Controller',g.bundled?'Plug one in and play. Press Start and Back together to leave the game.':'Plug one in and play. Nothing to set up.')}${g.platform==='wii'?row('Wii Remote','Games that also take a GameCube controller are ready. Games that need a Wii Remote are not set up yet.'):''}<h3>Keyboard</h3><dl class="keys">${KEYS[g.platform==='psp'?'psp':g.bundled?'dol':g.platform==='gba'?'gba':'gb'].map(([name,key])=>`<div><dt>${name}</dt><dd>${key}</dd></div>`).join('')}</dl>`:row('Controller','This game uses its own controller settings.'),
 together:(g)=>{const p=profile(g.compatibilityId||g.title);return g.platform==='nes'?row('Two players on this PC','Plug in two controllers. The keyboard also plays as player one.'):g.builtin||g.platform==='psp'?row('One player','Playing with a friend is not ready for this game yet.'):g.bundled?row('Up to four players on this PC','Plug in more controllers. Playing over the internet is not ready yet.'):g.kind==='emulated'?row('Depends on the game',''):`${row(esc(p.support),esc(p.verdict))}<h3>What to try</h3><ol class="steps">${p.next.map(step=>`<li>${esc(step)}</li>`).join('')}</ol>${p.links.map(link=>`<a class="link" target="_blank" rel="noopener noreferrer" href="${esc(link.url)}">${esc(link.label)} ${icon('external',14)}</a>`).join('')}`;}
};
export const TABS=[['general','General','settings'],['files','Files','folder'],['saves','Saves','shield'],['cloud','Cloud','cloud'],['controller','Controller','gamepad'],['together','Play together','users']];
export function propertiesView(s){
 const g=s.games.find(game=>game.id===s.selected);if(!g)return '';
 const tab=parts[s.props]?s.props:'general';
 return `<div class="modal-card props"><nav aria-label="Properties"><h2>${esc(g.title)}</h2>${TABS.map(([key,label,ico])=>`<button type="button" class="shelf-row" data-action="properties" data-tab="${key}" ${key===tab?'aria-current="page"':''}><span class="thumb plain">${icon(ico,18)}</span><span>${label}</span></button>`).join('')}</nav><div class="props-body"><div class="card-head"><h3>${TABS.find(([key])=>key===tab)[1]}</h3><button type="button" class="btn icon-only" data-action="close-properties" aria-label="Close" title="Close">${icon('close',18)}</button></div>${parts[tab](g,s)}</div></div>`;
}
