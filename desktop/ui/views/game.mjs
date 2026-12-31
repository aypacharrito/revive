import {icon} from '../modules/icons.mjs';
import {escapeHTML as esc,duration,dateLabel,bytes as size} from '../modules/format.mjs';
import {btn,art} from '../modules/shared.mjs';
import {cloudCard,moveOf,moveText} from './cloud.mjs';
import {profile} from '../modules/profiles.mjs';
export function gameView(s){
 const g=s.games.find(v=>v.id===s.selected);if(!g)return '';
 const p=profile(g.compatibilityId||g.title),emulated=g.kind==='emulated',active=(s.runningGames||[]).includes(g.id)||s.running===g.id;
 const away=!!g.away,move=moveOf(g,s);
 const facts=[away?`In your cloud · ${size(g.cloud?.size||0)}`:'',g.lastPlayedAt?`Last played ${dateLabel(g.lastPlayedAt)}`:'Never played',g.minutes?duration(g.minutes):'',emulated?esc(g.platformLabel||g.platform||''):''].filter(Boolean).join(' · ');
 return `<button type="button" class="btn quiet back" data-action="library">${icon('back',18)}<span>Library</span></button>
 <section class="game-hero">${art(g,'hero',s.artwork[g.id],s.wholeArt?.[g.id])}<div class="resume-copy"><h1>${esc(g.title)}</h1><p>${facts}</p><div class="actions">${away?(move?btn('cloud-pause','Pause',{ico:'cloud'}):btn('cloud-get',g.cloudStopped?'Continue download':'Get it back',{kind:'primary',ico:'download'})):btn('play',active?'Running':'Play',{kind:'primary',ico:'play',attrs:active||move?'disabled':''})}<button type="button" class="btn icon-only" data-action="favorite" aria-pressed="${!!g.favorite}" aria-label="Favorite" title="Favorite">${icon('star',18)}</button><button type="button" class="btn icon-only" data-action="artwork" aria-label="Change cover" title="Change cover">${icon('image',18)}</button></div>${away&&move?moveText(move):''}${away&&g.cloudStopped?.message?`<p class="error">${esc(g.cloudStopped.message)}</p>`:''}</div></section>
 <div class="columns"><div class="stack">
  <section class="card"><h2>Multiplayer</h2><p class="lead">${g.builtin?'One player':emulated?'Depends on the emulator':esc(p.support)}</p><p>${g.builtin?'Playing with a friend is not ready for this game yet.':emulated?'Online play depends on the emulator, its core and the game.':esc(p.verdict)}</p><div class="actions">${g.builtin?'':btn('multiplayer','What to try',{ico:'users'})}${p.links.map(l=>`<a class="link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ${icon('external',14)}</a>`).join('')}</div></section>
  ${away?'':`<section class="card"><h2>Game not working?</h2><p>Check its files for what is missing.</p><div class="actions">${btn('diagnostics','Check this game',{ico:'cpu'})}</div></section>`}
 </div><div class="stack">
  ${cloudCard(g,s)}
  ${away?'':`<section class="card"><h2>Saves</h2><p>${g.saveDir&&!g.builtin?`<span class="path">${esc(g.saveDir)}</span>`:g.builtin?'This game saves by itself.':'Choose where this game keeps its saves to back them up.'}</p><div class="actions">${g.saveDir?btn('saves','Backups',{ico:'shield'}):''}${g.builtin?'':btn('pick-save',g.saveDir?'Change folder':'Choose folder',{ico:'folder'})}</div></section>
  <section class="card"><h2>Files</h2><p class="path">${esc(g.exe)}</p>${emulated&&!g.builtin?`<p>${esc(g.emulatorId||'No emulator set')}</p>`:''}<div class="actions">${btn('reveal','Open folder',{ico:'folder'})}${emulated&&!g.builtin?btn('consoles','Emulator',{ico:'gamepad'}):''}${btn('rename','Rename')}${btn('remove','Remove',{kind:'danger'})}</div></section>`}
 </div></div>`;
}
