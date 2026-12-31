import {escapeHTML as esc} from '../modules/format.mjs';
import {titleBlock,btn,emptyState,selectOptions} from '../modules/shared.mjs';
const label=key=>{const t=String(key).replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ').toLowerCase();return t.charAt(0).toUpperCase()+t.slice(1);};
const plain=value=>Array.isArray(value)?value.map(plain).join('\n')||'None':value&&typeof value==='object'?Object.entries(value).map(([k,v])=>`${label(k)}: ${plain(v)}`).join('\n'):value===true?'Yes':value===false?'No':String(value??'None');
export const reportList=report=>`<dl class="facts">${Object.entries(report).map(([k,v])=>`<dt>${esc(label(k))}</dt><dd>${esc(plain(v))}</dd>`).join('')}</dl>`;
export function diagnosticsView(s){
 const g=s.games.find(g=>g.id===s.selected)||s.games[0];
 return titleBlock('Game check')
 +(g?`${selectOptions(s.games,g.id)}<section class="card"><h2>${esc(g.title)}</h2><p>Looks at the game’s files without changing them.</p><div class="actions">${btn('inspect','Check files',{ico:'search',kind:'primary'})}${btn('ask-ai','Ask AI for help',{ico:'sparkles'})}</div></section>`:emptyState('cpu','Add a game first','',btn('import-exe','Add a game',{kind:'primary',ico:'plus'})))
 +(s.advice?`<section class="card"><h2>What to do</h2><div class="output">${esc(s.advice)}</div></section>`:'')
 +(s.report?`<section class="card"><h2>What was found</h2>${reportList(s.report)}</section>`:'')
 +`<details class="card fold" ${s.sourcePreview||s.review?'open':''}><summary>Review code with AI</summary><p>Choose a folder of your own code. You see the file list before anything is sent. Leave out passwords and keys.</p>${s.sourcePreview?`<p class="lead">${s.sourcePreview.files.length} files, ${s.sourcePreview.totalChars.toLocaleString()} characters</p><ul class="rows">${s.sourcePreview.files.map(f=>`<li><span class="row-main path">${esc(f.path)}</span><small>${f.chars.toLocaleString()}</small></li>`).join('')}</ul>`:''}<div class="actions">${btn('source-select','Choose folder',{ico:'folder'})}${s.sourcePreview?btn('source-review','Send to AI',{kind:'primary',ico:'sparkles'}):''}</div>${s.review?`<div class="output">${esc(s.review)}</div>`:''}</details>`;
}
