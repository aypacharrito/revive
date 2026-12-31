import {icon} from '../modules/icons.mjs';
import {escapeHTML as esc,duration,dateLabel,bytes as size} from '../modules/format.mjs';
import {btn,art} from '../modules/shared.mjs';
import {cloudCard,cloudWord,moveOf,moveText} from './cloud.mjs';
import {profile} from '../modules/profiles.mjs';
export function gameView(s){
 const g=s.games.find(v=>v.id===s.selected);if(!g)return '';
 const p=profile(g.compatibilityId||g.title),emulated=g.kind==='emulated',active=(s.runningGames||[]).includes(g.id)||s.running===g.id;
 const away=!!g.away,move=moveOf(g,s),missing=!away&&g.available===false,cloud=cloudWord(g,s);
 const main=away?(move?btn('cloud-pause','Pause',{kind:'big',ico:'cloud'}):btn('cloud-get',g.cloudStopped?'Continue download':'Install',{kind:'primary big',ico:'download'})):btn('play',active?'Playing':'Play',{kind:'primary big',ico:'play',attrs:active||move||missing?'disabled':''});
 const facts=[['Last played',g.lastPlayedAt?dateLabel(g.lastPlayedAt):'Never'],['Playtime',g.minutes?duration(g.minutes):'None yet'],...(cloud?[['Cloud',cloud]]:[]),['Plays on',emulated?g.platformLabel||g.platform||'Console':'PC']];
 const tool=(action,ico,label,attrs='')=>`<button type="button" class="btn icon-only" data-action="${action}" aria-label="${label}" title="${label}" ${attrs}>${icon(ico,18)}</button>`;
 return `<section class="game-hero"><div class="hero-picture">${art(g,'wide',s.artwork[g.id],true)}<h1 title="${esc(g.title)}">${esc(g.title)}</h1></div>
 <div class="playbar">${main}<dl>${facts.map(([name,value])=>`<div><dt>${name}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl><div class="actions">${tool('favorite','star','Favorite',`aria-pressed="${!!g.favorite}"`)}${tool('properties','settings','Properties')}</div></div>
 ${away&&move?`<div class="playbar-note">${moveText(move)}</div>`:''}${away&&g.cloudStopped?.message?`<p class="error playbar-note">${esc(g.cloudStopped.message)}</p>`:''}${missing?`<p class="error playbar-note">The game file is not where it was. Put it back, or remove the game in Properties.</p>`:''}</section>
 <div class="columns">${cloudCard(g,s)}<div class="stack">
  ${away?`<section class="card"><h2>Size</h2><p>${size(g.cloud?.size||0)}</p></section>`:`<section class="card"><h2>Saves</h2><p>${g.builtin?'This game saves by itself, and comes back to the same spot.':g.bundled?'Save inside the game before you press Esc.':g.saveDir?'Back them up any time.':'Choose where this game keeps its saves to back them up.'}</p><div class="actions">${(g.builtin||g.bundled)&&!g.saveDir?'':btn('properties',g.saveDir?'Backups':'Set up saves',{ico:'shield',attrs:'data-tab="saves"'})}</div></section>`}
  <section class="card"><h2>Play together</h2><p>${g.platform==='nes'?'Two players on this PC, if the game has it.':g.builtin||g.platform==='psp'?'Playing with a friend is not ready for this game yet.':g.bundled?'Up to four players on this PC.':emulated?'Depends on the game.':esc(p.verdict)}</p>${g.builtin||emulated?'':`<div class="actions">${btn('properties','What to try',{ico:'users',attrs:'data-tab="together"'})}</div>`}</section>
 </div></div>`;
}
