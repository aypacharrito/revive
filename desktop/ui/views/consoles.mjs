import {icon} from '../modules/icons.mjs';
import {escapeHTML as esc} from '../modules/format.mjs';
import {titleBlock,emptyState} from '../modules/shared.mjs';
const OWN={dolphin:'GameCube and Wii',ppsspp:'PSP'};
export function consolesView(s){
 const engines=s.emulators?.engines||[],gpu=s.gpu||null;
 const refresh=`<button type="button" class="btn" data-action="emulator-refresh">${icon('refresh',18)}<span>Refresh</span></button>`;
 const builtin=engine=>`<article class="card console"><div class="card-head"><div><h2>${esc(OWN[engine.id]||engine.label)}</h2><p><span class="ok">${icon('check',16)}</span> Ready to play</p></div></div>
 <ul class="rows">${engine.systems.map(system=>`<li><span class="row-main">${esc(system.label)}</span><button type="button" class="btn quiet" data-action="console-import" data-platform="${esc(system.id)}">Add game</button></li>`).join('')}</ul>
 <a class="link" href="${esc(engine.url)}" target="_blank" rel="noopener noreferrer">Runs on ${engine.bundled?esc(engine.label):'mGBA by Vicki Pfau and JSNES by Ben Firshman'} ${icon('external',14)}</a></article>`;
 const card=engine=>engine.builtin||engine.bundled?builtin(engine):`<article class="card console"><div class="card-head"><div><h2>${esc(engine.label)}</h2><p>${engine.configured?`<span class="ok">${icon('check',16)}</span> Ready`:'Not connected'}</p></div><button type="button" class="btn ${engine.configured?'':'primary'}" data-action="emulator-config" data-engine="${esc(engine.id)}"><span>${engine.configured?'Change':'Connect'}</span></button></div>
 <ul class="rows">${engine.systems.map(system=>`<li><span class="row-main">${esc(system.label)}${engine.id==='retroarch'&&!system.coreConfigured?'<small>Needs a core</small>':''}</span>${engine.id==='retroarch'?`<button type="button" class="btn quiet" data-action="emulator-core" data-platform="${esc(system.id)}">${system.coreConfigured?'Change core':'Set core'}</button>`:''}<button type="button" class="btn quiet" data-action="console-import" data-platform="${esc(system.id)}">Add game</button></li>`).join('')}</ul>
 <a class="link" href="${esc(engine.url)}" target="_blank" rel="noopener noreferrer">Get ${esc(engine.label)} ${icon('external',14)}</a></article>`;
 return titleBlock('Consoles',engines.length?refresh:'')
 +(engines.length?`<div class="card-grid">${engines.map(card).join('')}</div>`:emptyState('gamepad','Play your console games here','Connect an emulator that is installed on this PC.',refresh))
 +`<section class="card gpu"><div class="row-main"><h2>${esc(gpu?.name||'Graphics card')}</h2><p>REVIVE picks the best picture for this PC each time you play. Nothing to set up.</p></div><button type="button" class="btn" data-action="gpu-refresh"><span>Check</span></button></section>
 <p class="note">Nintendo Switch is not supported. REVIVE does not include games, firmware or keys.</p>`;
}
