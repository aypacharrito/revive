import {escapeHTML as esc} from '../modules/format.mjs';
import {titleBlock,field,btn} from '../modules/shared.mjs';
import {renderUpdateStatus} from '../modules/updates.mjs';
const save='<div class="actions"><button type="submit" class="btn primary">Save</button></div>';
export function settingsView(s){
 const c=s.cloudConfig||{},services=s.connectionStatus?.services||{};
 return titleBlock('Settings')+`<div class="settings">
 <section class="card"><h2>Updates</h2>${renderUpdateStatus(s.update,true)}</section>
 <section class="card"><h2>Tools</h2><ul class="rows">${[['consoles','Consoles'],['multiplayer','Network check'],['diagnostics','Game check'],['saves','All backups']].map(([view,label])=>`<li><span class="row-main">${label}</span><button type="button" class="btn quiet" data-view="${view}">Open</button></li>`).join('')}</ul></section>
 <form class="card" id="cloudForm"><h2>Cloud saves</h2><p>Use any storage that supports WebDAV. Your password is encrypted on this PC.</p>${field({label:'Folder address',name:'cloudUrl',ico:'link',type:'url',value:c.cloudUrl||''})}${field({label:'Username',name:'cloudUser',ico:'users',value:c.cloudUser||'',attrs:'autocomplete="username"'})}${field({label:'App password',name:'cloudPassword',ico:'lock',type:'password',help:c.cloudReady?'Saved. Leave empty to keep it.':'',attrs:'autocomplete="new-password"'})}${save}</form>
 <details class="card fold"><summary>Server settings</summary><p>REVIVE connects on its own. Change these only if you run your own server.</p>
  <div class="card-head"><h3>Connections</h3>${btn('cloud-health','Check')}</div><ul class="rows">${[['supabase','Friends'],['presence','Online status'],['r2','Free games'],['ai','AI help']].map(([key,label])=>`<li><span class="row-main">${label}</span><small>${services[key]?'Connected':'Not connected'}</small></li>`).join('')}</ul>${s.connectionStatus?.error?`<p class="error">${esc(s.connectionStatus.error)}</p>`:''}
  <form id="aiForm"><h3>AI help</h3>${field({label:'Server address',name:'aiUrl',ico:'link',type:'url',value:c.aiUrl||''})}${field({label:'Owner token',name:'aiToken',ico:'lock',type:'password',help:c.aiReady?'Saved. Leave empty to keep it.':'Keep this private. Do not share it with friends.',attrs:'autocomplete="new-password"'})}${save}</form>
  <form id="socialSettingsForm"><h3>Friends</h3>${field({label:'Supabase address',name:'socialUrl',ico:'link',type:'url',value:c.socialUrl||''})}${field({label:'Publishable key',name:'socialAnonKey',ico:'lock',help:c.socialKeyReady?'Saved. Leave empty to keep it.':'Never use a secret or service key here.'})}${save}</form>
  <form id="catalogSettingsForm"><h3>Free games</h3>${field({label:'Server address',name:'catalogUrl',ico:'link',type:'url',value:c.catalogUrl||''})}${field({label:'Stripe link for contributions',name:'supportUrl',ico:'link',type:'url',value:c.supportUrl||''})}${save}</form></details>
 <p class="note">REVIVE ${esc(s.version||'')} <button type="button" class="link" data-action="support">Support REVIVE</button></p></div>`;
}
