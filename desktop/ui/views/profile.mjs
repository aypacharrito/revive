import {icon} from '../modules/icons.mjs';
import {escapeHTML as esc,duration,dateLabel} from '../modules/format.mjs';
import {field,art} from '../modules/shared.mjs';
export function profileView(s){
 const social=s.social||{},me=social.signedIn?social.me:null,name=me?.display_name||me?.handle||'You';
 const played=s.games.filter(game=>game.minutes>0),minutes=played.reduce((sum,game)=>sum+game.minutes,0);
 const most=[...played].sort((a,b)=>b.minutes-a.minutes).slice(0,5),last=s.games.filter(game=>game.lastPlayedAt).sort((a,b)=>String(b.lastPlayedAt).localeCompare(String(a.lastPlayedAt)))[0];
 const facts=[[s.games.length,s.games.length===1?'Game':'Games'],[duration(minutes),'Played'],...(last?[[dateLabel(last.lastPlayedAt),'Last played']]:[])];
 const account=social.signedIn?`<form class="card" id="profileForm"><h2>Your name</h2><div class="fields">${field({label:'Name',name:'display',ico:'users',value:me?.display_name||'',attrs:'maxlength="48"'})}${field({label:'Username',name:'handle',ico:'users',value:me?.handle||'',attrs:'required maxlength="23"'})}</div><div class="actions"><button class="btn primary" type="submit">Save</button><button type="button" class="btn" data-action="social-signout">Sign out</button></div></form>`
  :social.configured?`<section class="card"><h2>Your account</h2><p>Sign in for your private cloud and your friends.</p><div class="actions"><button type="button" class="btn primary" data-view="friends">Sign in</button></div></section>`:'';
 return `<header class="profile-head page-title"><span class="avatar big" aria-hidden="true">${me?esc(name[0].toUpperCase()):icon('users',36)}</span><div class="row-main"><h1>${esc(name)}</h1>${me?.handle&&me.display_name?`<p>@${esc(me.handle)}</p>`:''}</div></header>
 <dl class="numbers">${facts.map(([value,label])=>`<div><dd>${esc(value)}</dd><dt>${label}</dt></div>`).join('')}</dl>
 ${most.length?`<section class="card"><h2>Most played</h2><div class="most">${most.map(game=>`<button type="button" class="most-row" data-action="select-game" data-id="${esc(game.id)}">${art(game,'small',s.artwork?.[game.id],s.wholeArt?.[game.id])}<span class="row-main"><strong>${esc(game.title)}</strong><progress max="${most[0].minutes}" value="${game.minutes}" aria-hidden="true"></progress></span><span>${duration(game.minutes)}</span></button>`).join('')}</div></section>`:''}${account}`;
}
