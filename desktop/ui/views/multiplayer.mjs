import {icon} from '../modules/icons.mjs';
import {escapeHTML as esc} from '../modules/format.mjs';
import {titleBlock,btn,emptyState,selectOptions} from '../modules/shared.mjs';
import {profile} from '../modules/profiles.mjs';
export function multiplayerView(s){
 const game=s.games.find(g=>g.id===s.selected)||s.games[0],p=profile(game?.compatibilityId||game?.title||'');
 return titleBlock('Multiplayer')
 +(game?`${selectOptions(s.games,game.id)}<section class="card"><h2>${esc(game.title)}</h2><p class="lead">${esc(p.support)} · ${esc(p.players)}</p><p>${esc(p.verdict)}</p><h3>What to try</h3><ol class="steps">${p.next.map(v=>`<li>${esc(v)}</li>`).join('')}</ol>${p.links.map(x=>`<a class="link" target="_blank" rel="noopener noreferrer" href="${esc(x.url)}">${esc(x.label)} ${icon('external',14)}</a>`).join('')}</section>`:emptyState('users','Add a game first','',btn('import-exe','Add a game',{kind:'primary',ico:'plus'})))
 +`<section class="card"><div class="card-head"><div><h2>LAN on this PC</h2><p>Nothing leaves your PC.</p></div>${btn('network-check','Check network')}</div>${s.networkReport?`<ul class="rows">${s.networkReport.adapters.map(x=>`<li><span class="row-main">${esc(x.name)}<small>${x.isPossibleVirtualAdapter?'Possible virtual LAN':'Physical or other'}</small></span><code>${esc(x.address)}</code></li>`).join('')}</ul><p>${esc(s.networkReport.note)}</p>`:''}</section>`;
}
