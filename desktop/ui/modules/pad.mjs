import {createPadReader,nearest} from './pad-input.mjs';
/** Uses all of Revive with only a controller: move, press, go back, change page, search and type. */
const WHAT='button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),summary,a[href]';
const PAGES=['store','library','friends','profile'];
const LETTERS={abc:['1234567890','qwertyuiop','asdfghjkl','zxcvbnm'],more:['!?#$%&*()','@.-_+=/:;','\'",<>[]{}','~^|\\']};
export function createPad({view,go,back,search,skip,toast}){
 const root=document.documentElement,$=selector=>document.querySelector(selector),reader=createPadReader();
 let running=false,field=null,sheet='abc',big=false;
 const keys=document.createElement('div');keys.id='keys';keys.className='letters hidden';keys.setAttribute('role','dialog');keys.setAttribute('aria-label','Keyboard');document.body.append(keys);
 const hints=document.createElement('div');hints.id='hints';hints.className='hints';hints.setAttribute('aria-hidden','true');document.body.append(hints);
 const top=()=>[keys,$('#modal'),$('#sheet')].find(el=>el&&!el.classList.contains('hidden'))||$('#app');
 const part=el=>el.closest('.topbar,.shelf,#content,#keys,.modal-layer,#updateDock')||top();
 const near=el=>el.closest('.field-box,.select')||el;
 function boxes(){
  const list=[];
  for(const el of top().querySelectorAll(WHAT)){const {left,right,top:above,bottom,width}=near(el).getBoundingClientRect();if(width)list.push({el,left,right,top:above,bottom,part:part(el),seen:bottom>0&&above<innerHeight});}
  return list;
 }
 const usable=el=>el&&el!==document.body&&el.id!=='content'&&top().contains(el)&&el.isConnected&&!el.disabled;
 function show(el){if(!el)return;el.focus({preventScroll:true});near(el).scrollIntoView({block:'nearest',inline:'nearest'});}
 /** Where a person starts on a page: its main button, or the first thing on it. */
 function start(){
  const layer=top(),place=layer.id==='app'?$('#content'):layer;
  show(layer===keys?keys.querySelector('[data-key]'):place.querySelector('.btn.primary:not([disabled])')||place.querySelector(WHAT)||layer.querySelector(WHAT));
 }
 function move(way){
  const now=document.activeElement;if(!usable(now)){start();return;}
  const from=near(now).getBoundingClientRect(),next=nearest({left:from.left,right:from.right,top:from.top,bottom:from.bottom,part:part(now)},boxes().filter(box=>box.el!==now),way);
  if(next)show(next.el);
 }
 function drawKeys(){
  const key=(label,value,extra='')=>`<button type="button" class="key ${extra}" data-key="${value}">${label}</button>`,safe=text=>text.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
  keys.innerHTML=`<p class="letters-text" id="keysText"></p>${LETTERS[sheet].map(row=>`<div class="letters-row">${[...row].map(letter=>{const text=safe(big?letter.toUpperCase():letter);return key(text,text);}).join('')}</div>`).join('')}<div class="letters-row">${key(big?'abc':'ABC','big','wide')}${key(sheet==='abc'?'#+=':'abc','sheet','wide')}${key('Space','space','widest')}${key('Delete','erase','wide')}${key('Done','done','wide primary')}</div>`;
  say();
 }
 function say(){const text=$('#keysText');if(text&&field)text.textContent=field.type==='password'?'•'.repeat(field.value.length):field.value||field.getAttribute('aria-label')||field.closest('label')?.textContent.trim()||'';}
 function openKeys(el){field=el;sheet='abc';big=false;drawKeys();keys.classList.remove('hidden');start();}
 function closeKeys(){keys.classList.add('hidden');const el=field;field=null;if(el?.isConnected)show(el);else start();}
 function write(text){if(!field?.isConnected){closeKeys();return;}field.value=text;field.dispatchEvent(new Event('input',{bubbles:true}));say();}
 function typed(value){
  if(value==='done'){const el=field;closeKeys();if(el?.id==='search'){const first=$('#shelfList [data-id]');if(first)show(first);}return;}
  if(value==='big'||value==='sheet'){if(value==='big')big=!big;else sheet=sheet==='abc'?'more':'abc';drawKeys();show(keys.querySelector(`[data-key=${value}]`));return;}
  if(value==='erase'){write([...field.value].slice(0,-1).join(''));return;}
  const next=field.value+(value==='space'?' ':value);if(field.maxLength<0||next.length<=field.maxLength)write(next);
 }
 keys.addEventListener('click',event=>{const key=event.target.closest('[data-key]');if(key)typed(key.dataset.key);});
 async function press(){
  const el=document.activeElement;if(!usable(el)){start();return;}
  if(el.matches('select')){el.selectedIndex=(el.selectedIndex+1)%el.options.length;const id=el.id;el.dispatchEvent(new Event('change',{bubbles:true}));if(!el.isConnected&&id)show(document.getElementById(id));return;}
  if(el.matches('textarea,input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=range])')){openKeys(el);return;}
  const page=view(),layer=top();el.click();
  // After the page changes, the next press is on the button people came for.
  for(let tries=0;tries<40;tries++){await new Promise(done=>setTimeout(done,16));if(view()!==page||top()!==layer)break;if(tries>4&&usable(document.activeElement))return;}
  if(view()!==page?!usable(document.activeElement)||!$('#content').contains(document.activeElement):top()!==layer&&!usable(document.activeElement))start();
 }
 async function act(name){
  if(skip())return;
  if(['up','down','left','right'].includes(name)){move(name);return;}
  if(name==='press'){await press();return;}
  if(!keys.classList.contains('hidden')){if(name==='back')closeKeys();else if(name==='erase')typed('erase');return;}
  if(name==='back'){
   if(top().id==='app'){const changed=[...document.querySelectorAll('#content input,#content textarea')].find(el=>!['checkbox','radio'].includes(el.type)&&el.value!==el.defaultValue);if(changed&&document.activeElement!==changed){show(changed);toast('Save this or clear it first.');return;}if(changed)return;}
   await back();if(!usable(document.activeElement))start();return;
  }
  if(top().id!=='app')return;
  if(name==='search'){await search();openKeys($('#search'));return;}
  if(name==='before'||name==='after'){const at=PAGES.indexOf(view()),from=at<0?1:at;await go(PAGES[(from+(name==='after'?1:-1)+PAGES.length)%PAGES.length]);start();}
 }
 function hint(pads){
  const pad=pads.find(item=>item?.connected),sony=/054c|playstation|dualsense|dualshock/i.test(pad?.id||''),[a,b,y]=sony?['✕','○','△']:['A','B','Y'];
  const text=`<span><b>${a}</b>Open</span><span><b>${b}</b>Back</span><span><b>${y}</b>Search</span><span><b>${sony?'L1 R1':'LB RB'}</b>Pages</span>`;if(hints.innerHTML!==text)hints.innerHTML=text;
 }
 const using=on=>{if(on!==root.hasAttribute('data-pad'))root.toggleAttribute('data-pad',on);};
 function step(){
  const pads=[...navigator.getGamepads()].filter(pad=>pad?.connected);
  if(!pads.length){running=false;using(false);reader.sleep();if(!keys.classList.contains('hidden'))closeKeys();return;}
  requestAnimationFrame(step);
  // While a game or another program is in front, the controller belongs to that.
  if(!document.hasFocus()){reader.sleep();return;}
  const presses=reader.read(pads);
  if(presses.length){using(true);hint(pads);}
  for(const name of presses)act(name).catch(error=>toast(error.message,'error'));
  const turn=reader.scroll(pads);if(turn){using(true);hint(pads);(top().id==='app'?$('#content'):top().querySelector('.props-body,.modal-card')||top()).scrollTop+=turn*18;}
 }
 const wake=()=>{if(!running){running=true;requestAnimationFrame(step);}};
 addEventListener('gamepadconnected',wake);if([...navigator.getGamepads()].some(Boolean))wake();
 for(const kind of ['pointermove','pointerdown'])addEventListener(kind,event=>{if(kind==='pointerdown'||event.movementX||event.movementY)using(false);},true);
 return {move};
}
