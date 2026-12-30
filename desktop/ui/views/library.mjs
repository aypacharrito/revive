import {icon} from '../modules/icons.mjs';
import {escapeHTML as esc,dateLabel,duration} from '../modules/format.mjs';
import {btn,titleBlock,emptyState,gameCard,art,tone} from '../modules/shared.mjs';
export function libraryView(s){
 const total=s.games.length,platform=s.platform||'all';
 const add=btn('scan-folder','Scan a folder',{ico:'folder'})+btn('import-exe','Add a game',{ico:'plus',kind:'primary'});
 if(!total)return titleBlock('Library')+emptyState('gamepad','Add your first game','Choose a game that is already on this PC.',add+btn('consoles','Add a console game',{ico:'gamepad'}));
 const running=g=>(s.runningGames||[]).includes(g.id);
 const last=s.games.filter(g=>g.lastPlayedAt&&g.available!==false).sort((a,b)=>String(b.lastPlayedAt).localeCompare(String(a.lastPlayedAt)))[0];
 const plain=!s.search&&s.filter==='all'&&platform==='all';
 const list=s.games.filter(g=>g.title.toLowerCase().includes(s.search.toLowerCase()))
  .filter(g=>s.filter==='favorites'?g.favorite:s.filter==='recent'?Boolean(g.lastPlayedAt):true)
  .filter(g=>platform==='pc'?g.kind!=='emulated':platform==='console'?g.kind==='emulated':true)
  .sort((a,b)=>s.sort==='az'?a.title.localeCompare(b.title):s.sort==='recent'?String(b.lastPlayedAt||'').localeCompare(String(a.lastPlayedAt||'')):s.sort==='playtime'?(b.minutes||0)-(a.minutes||0):String(b.addedAt||'').localeCompare(String(a.addedAt||'')));
 const hero=last&&plain?`<section class="resume ${s.artwork[last.id]?'':`plain tone-${tone(last.title)}`}" aria-label="Continue playing">${s.artwork[last.id]?art(last,'resume',s.artwork[last.id]):''}<div class="resume-copy"><h2>${esc(last.title)}</h2><p>Last played ${dateLabel(last.lastPlayedAt)}${last.minutes?` · ${duration(last.minutes)}`:''}</p><div class="actions">${btn('play-recent',running(last)?'Running':'Play',{kind:'primary',ico:'play',attrs:`data-id="${esc(last.id)}" ${running(last)?'disabled':''}`})}${btn('select-game','Details',{attrs:`data-id="${esc(last.id)}"`})}</div></div></section>`:'';
 const select=(id,label,options,value)=>`<label class="select"><select id="${id}" aria-label="${label}">${options.map(([key,text])=>`<option value="${key}" ${value===key?'selected':''}>${text}</option>`).join('')}</select>${icon('sliders',16)}</label>`;
 const tools=`<div class="toolbar"><div class="tabs">${[['all','All'],['favorites','Favorites'],['recent','Played']].map(([key,label])=>`<button type="button" class="tab" data-action="filter" data-filter="${key}" aria-pressed="${s.filter===key}">${label}</button>`).join('')}</div><label class="field-box search">${icon('search',18)}<input id="search" type="search" aria-label="Search games" value="${esc(s.search)}"></label>${select('platform','Platform',[['all','All platforms'],['pc','PC'],['console','Consoles']],platform)}${select('sort','Sort',[['added','Newest first'],['az','A to Z'],['recent','Last played'],['playtime','Most played']],s.sort)}</div>`;
 const grid=list.length?`<div class="game-grid">${list.map(g=>gameCard(g,s)).join('')}</div>`:emptyState('search','No games match','',btn('clear-filters','Show all games'));
 return titleBlock('Library',add)+hero+tools+grid;
}
